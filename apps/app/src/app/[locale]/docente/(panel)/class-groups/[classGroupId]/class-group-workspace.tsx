'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Wand2 } from 'lucide-react'
import { Link, useRouter } from '@/i18n/navigation'
import type {
  TeachingClassGroup,
  TeachingGrade,
  TeachingGradeSheet,
  TeachingStudent,
} from '@/lib/docente/teaching'
import type { GradeAssessment } from '@ooc/domain/assessment'
import {
  courseAssessment,
  examDraftOf,
  frozenAssessment,
  NOT_SAT,
  parseExamDraft,
  participationOf,
  previewExamGrade,
  type ExamDraft,
} from '@/lib/exam-scores'
import { ExamScoresFields, examReasonText } from '@/components/grades/exam-scores-fields'
import { registerIsTeachers, type GradeRegister } from '@/lib/docente/grade-register'
import { editGrade, submitGradeRegister, type RegisterWriteResult } from '@/lib/docente/grade-register-client'
import { GradeRegisterSummary } from '@/components/grades/grade-register-summary'
import {
  mergePendingGrades,
  postGrades,
  readPendingGrades,
  writePendingGrades,
  type PendingGrade,
} from '@/lib/docente/grade-outbox'
import { formatDateRange, formatDateStart, formatNumber, type Locale } from '@/lib/format'
import { downloadCsv } from '@/lib/backoffice/csv'
import { gradeReportCsv } from '@/lib/backoffice/grade-report'
import { EmptyState, StatusBadge, TableShell, tdClass, thClass } from '@/components/backoffice/ui'
import { BoIcon } from '@/components/backoffice/icons'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { HelpHint } from '@/components/backoffice/help-hint'
import { ClassResources } from '../class-resources'
import { DA_MARK, gradeSheet, isDa, parseGrade, type GradeSheetRow } from '@/lib/grade-sheet'
import { BatchGrades, type BatchEntry } from '../batch-grades'
import { CopyButton } from '../copy-code-button'
import { TeacherHero } from '@/components/docente/teacher-hero'
import { ClassDoors } from '@/components/docente/class-doors'
import { ClassWhenLabel } from '@/components/docente/class-when'
import { classDoors } from '@/lib/docente/class-doors'
import { classWhen, nextClass } from '@/lib/docente/schedule'
import { agendaClassGroup } from '@/lib/agenda'
import { slotsLabel } from '@/lib/backoffice/schedule'
import { isoToLimaDate } from '@/lib/backoffice/lima-date'
import { parseClassLink } from '@/lib/backoffice/class-links'
import { ClassNotices } from '../class-notices'

/**
 * Which of the class group's tools are on the air. Each one is a feature flag
 * (`teacher.grades`, `teacher.class_links`, `teacher.notices`). Grades are
 * posted to the API since OOC-38; notices still write only on this screen and
 * stay off in production — nothing "saved only here" may reach a teacher
 * (OOC-82). The class links read the API since OOC-98.
 */
type ClassTab = 'grades' | 'material' | 'notices'

export interface WorkspaceTools {
  grades: boolean
  classLinks: boolean
  notices: boolean
  /** `teacher.class_tools`: the door to the class tools prototype (30/11/2026). */
  classTools: boolean
}

/**
 * One of the teacher's class groups: what it is and when it meets, and who is
 * in it — read from `apps/api`, scoped by the session (CLAUDE.md §8). Names,
 * never personal data: no document, no contact, no payment.
 *
 * Behind the flags, the tools from PR #136 keep their screen for us: the
 * grade sheet (final exam grade, DA, batch, observations, the CSV report) and
 * the notices. Their writes are screen state until their tickets give them a
 * usecase that compares the authenticated `teacher_id` with the class group
 * (OOC-38, OOC-102). The class's links are read-only and real: the Classroom
 * (OOC-98); the module material waits for OOC-100.
 *
 * Moving students on to the next module is not here (30/11/2026): it is the
 * backoffice's, in the class group's page — the teacher posts the grades.
 */
export function ClassGroupWorkspace({
  group,
  students,
  teacherName,
  tools,
  passingGrade,
  submissionHours,
  grades,
  register,
  today,
  nowMinutes,
}: {
  /** Today in Lima, `YYYY-MM-DD`, and minutes since midnight — read on the server (`lib/docente/schedule.ts`). */
  today: string
  nowMinutes: number
  group: TeachingClassGroup
  students: TeachingStudent[]
  teacherName: string
  tools: WorkspaceTools
  /** Minimum final grade, from `platform_settings` (OOC-41). Null when the grade sheet is off or the read failed. */
  passingGrade: number | null
  /** Hours to send the register after the module ends, from `platform_settings` (OOC-180). Null when unread. */
  submissionHours: number | null
  /**
   * The grades already posted (OOC-38), with how the course grades (OOC-181).
   * Null when the sheet is off or the read failed.
   */
  grades: TeachingGradeSheet | null
  /** The run's open grade register (OOC-180). Null when the sheet is off or the read failed. */
  register: GradeRegister | null
}) {
  const t = useTranslations('bo')
  const locale = useLocale() as Locale
  const router = useRouter()

  /* Without the posted grades the sheet cannot tell an empty cell from a
     final one — it is not drawn at all rather than drawn wrong. */
  const grading = tools.grades && passingGrade !== null && grades !== null
  const gradesUnavailable = tools.grades && !grading
  const gradingOpen = group.status === 'in_progress' || group.status === 'finished'
  /* The teacher posts and changes grades while the register is theirs — not
     sent, or returned (OOC-180). An unread register leaves the API to say no. */
  const editable = register === null || registerIsTeachers(register.status)

  /* What this device confirmed and the API has not acknowledged yet. Read
     from storage after mount — the server render cannot see it. */
  const [pending, setPending] = useState<PendingGrade[]>([])
  /* Posted from here and acknowledged, until the refreshed read brings them. */
  const [acknowledged, setAcknowledged] = useState<TeachingGrade[]>([])
  const [sync, setSync] = useState<'idle' | 'sending' | 'offline'>('idle')
  const [notice, setNotice] = useState<string | null>(null)
  const flushing = useRef(false)

  const agenda = agendaClassGroup(group)
  const moment = agenda && group.status === 'in_progress' ? nextClass([agenda], today, nowMinutes) : null
  const hasCourseMaterial = group.courseMaterialUrls.some(
    (url, index) => parseClassLink(url, 'drive') && !(group.moduleMaterialUrl && index + 1 === group.module),
  )
  const tabs: ClassTab[] = [
    'grades',
    ...(tools.classLinks && hasCourseMaterial ? (['material'] as const) : []),
    ...(tools.notices ? (['notices'] as const) : []),
  ]
  const [tab, setTab] = useState<ClassTab>('grades')

  const [editing, setEditing] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')
  /* Posting is final: the dialog asks once more before it writes. */
  const [confirmingGrade, setConfirmingGrade] = useState(false)
  const [posted, setPosted] = useState<string | null>(null)
  const [batchOpen, setBatchOpen] = useState(false)
  /** Changing a posted grade (OOC-180) rather than adding one. */
  const [changing, setChanging] = useState(false)
  const [saving, setSaving] = useState(false)
  const [submitOpen, setSubmitOpen] = useState(false)
  /* By exam (OOC-181): the dialog's exam cells, and the scheme they follow —
     the course's for a new grade, the one frozen on it for a change. */
  const [examDraft, setExamDraft] = useState<ExamDraft>({})
  const [editAssessment, setEditAssessment] = useState<GradeAssessment | null>(null)

  /* How the course grades today: one column per exam, or a single final grade. */
  const assessment = grades ? courseAssessment(grades) : null
  const schemes = grades?.schemes ?? []

  const sheet: GradeSheetRow[] =
    grading && passingGrade !== null
      ? gradeSheet(students, [...(grades?.grades ?? []), ...acknowledged], pending, passingGrade)
      : gradeSheet(students, [], [], 0)

  /**
   * Sends everything waiting on the device, once at a time. Kept on no
   * answer; dropped — and the sheet re-read — on any answer, because then the
   * API holds the truth: posted, or refused for a reason the teacher is told.
   */
  const flush = useCallback(async () => {
    const queue = readPendingGrades(group.id)
    if (queue.length === 0 || flushing.current) return
    flushing.current = true
    setSync('sending')
    const result = await postGrades(group.id, queue)
    flushing.current = false

    if (result === 'offline') {
      setSync('offline')
      return
    }

    writePendingGrades(group.id, [])
    setPending([])
    setSync('idle')
    if (result === 'posted' || result === 'finished') {
      const now = new Date().toISOString()
      setAcknowledged((current) => [
        ...current,
        ...queue.map((entry) => ({
          enrollmentId: entry.enrollmentId,
          grade: entry.grade === 'da' ? null : entry.grade,
          didNotSit: entry.grade === 'da',
          recordedAt: now,
          correctedAt: null,
          changedBy: null,
          official: false,
          exams: entry.exams ?? null,
        })),
      ])
      setNotice(null)
      setPosted(
        result === 'finished'
          ? t('class_group_grades.teacher_finished')
          : queue.length === 1
            ? t('class_list.posted_toast')
            : t('class_list.batch_posted', { count: queue.length }),
      )
    } else {
      setNotice(result === 'conflict' ? t('class_group.grades_conflict') : t('class_group.grades_refused'))
    }
    router.refresh()
  }, [group.id, router, t])

  /* Whatever a previous visit left unsent goes out on arrival, again when the
     browser says the connection is back, and every 20 s while it is not —
     a 3G phone often says it is online and still drops the request. */
  useEffect(() => {
    if (!grading) return
    const stored = readPendingGrades(group.id)
    if (stored.length > 0) {
      setPending(stored)
      void flush()
    }
    const onOnline = () => void flush()
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [grading, group.id, flush])

  useEffect(() => {
    if (sync !== 'offline') return
    const timer = window.setInterval(() => void flush(), 20_000)
    return () => window.clearInterval(timer)
  }, [sync, flush])

  function enqueue(entries: PendingGrade[]) {
    if (entries.length === 0) return
    const next = mergePendingGrades(readPendingGrades(group.id), entries)
    writePendingGrades(group.id, next)
    setPending(next)
    void flush()
  }

  /* One grade per student: the final exam's, which is the module's grade
     (`docs/REGRAS-NEGOCIO.md` §3). A cell offers "add" while empty and
     "change" once posted — both only while the register is the teacher's
     (OOC-180), in a running or finished group. */
  const canAdd = (row: GradeSheetRow) => gradingOpen && editable && row.sync === null
  const canChange = (row: GradeSheetRow) =>
    gradingOpen && editable && row.sync === 'posted' && (row.finalGrade !== null || row.gradeStatus === 'auto_failed')

  function registerError(result: RegisterWriteResult): string {
    return t(`grade_register.errors.${result === 'done' ? 'failed' : result}`)
  }

  async function changeGrade() {
    if (!editing || saving) return
    setSaving(true)
    const scores = editAssessment ? parseExamDraft(editAssessment.scheme, examDraft) : null
    const result = await editGrade(
      group.id,
      editing,
      scores ? { exams: scores } : isDa(editValue) ? 'da' : (parseGrade(editValue) as number),
    )
    setSaving(false)
    setEditing(null)
    setConfirmingGrade(false)
    if (result === 'done') {
      setNotice(null)
      setPosted(t('grade_register.edited_toast'))
    } else {
      setNotice(registerError(result))
    }
    router.refresh()
  }

  async function sendToReview() {
    if (saving) return
    setSaving(true)
    const result = await submitGradeRegister(group.id)
    setSaving(false)
    setSubmitOpen(false)
    if (result === 'done') {
      setNotice(null)
      setPosted(t('grade_register.submitted_toast'))
    } else {
      setNotice(registerError(result))
    }
    router.refresh()
  }

  const editingRow = editing ? (sheet.find((row) => row.enrollmentId === editing) ?? null) : null
  /* By exam, the grade the dialog would write — computed as the API will. */
  const examResult = editAssessment ? previewExamGrade(editAssessment, examDraft) : null
  const editValid =
    editing !== null && (editAssessment ? examResult !== null : parseGrade(editValue) !== null)
  /* What the confirmation shows: the typed grade, or the one the exams make. */
  const confirmDa = editAssessment ? examResult?.value.kind === 'did_not_sit' : isDa(editValue)
  const confirmScore = editAssessment
    ? examResult?.value.kind === 'score'
      ? examResult.value.score
      : null
    : parseGrade(editValue)

  function openDialog(row: GradeSheetRow, change: boolean) {
    const frozen = change ? frozenAssessment(row.exams, schemes) : assessment
    setEditing(row.enrollmentId)
    setEditAssessment(frozen)
    setExamDraft(change && row.exams ? examDraftOf(row.exams.scores) : {})
    setEditValue(change && !frozen ? (row.gradeStatus === 'auto_failed' ? DA_MARK : String(row.finalGrade ?? '')) : '')
    setChanging(change)
    setConfirmingGrade(false)
  }

  function postGrade() {
    if (passingGrade === null || !editing || !(editValid || (!editAssessment && isDa(editValue)))) return
    if (changing) {
      void changeGrade()
      return
    }
    const scores = editAssessment ? parseExamDraft(editAssessment.scheme, examDraft) : null
    if (editAssessment && scores && examResult) {
      enqueue([
        {
          enrollmentId: editing,
          grade: examResult.value.kind === 'score' ? examResult.value.score : 'da',
          exams: { schemeId: editAssessment.scheme.id, intensive: editAssessment.intensive, scores },
        },
      ])
    } else {
      enqueue([{ enrollmentId: editing, grade: isDa(editValue) ? 'da' : (parseGrade(editValue) as number) }])
    }
    setEditing(null)
    setConfirmingGrade(false)
  }

  const batchRows = sheet.filter(canAdd)

  function postBatch(entries: BatchEntry[]) {
    enqueue(entries.map((entry) => ({ enrollmentId: entry.enrollmentId, grade: entry.grade, exams: entry.exams })))
  }

  const editDisplay = confirmDa ? DA_MARK : confirmScore !== null ? formatNumber(confirmScore, locale) : ''

  function downloadReport() {
    const csv = gradeReportCsv(sheet, {
      student: t('grade_report.col_student'),
      grade: t('grade_report.col_exam'),
      status: t('grade_report.col_status'),
      statusOf: (status) => t(`grade_status.${status}`),
    })
    downloadCsv(t('grade_report.file_name', { code: group.code }), csv)
  }

  /* By exam (OOC-181): one column per exam of the course's scheme, then P,
     then the final grade the API computed. */
  const examColumns = grading && assessment ? assessment.scheme.exams : []
  const columns = grading
    ? [
        t('grade_report.col_student'),
        ...examColumns.map((exam) => exam.label),
        ...(assessment ? [t('exam_grades.participation')] : []),
        assessment ? t('exam_grades.final') : t('grade_report.col_exam'),
      ]
    : [t('grade_report.col_student')]
  const finalColumn = columns.length - 1
  const examColumnHint = (index: number) =>
    index === 1 && assessment ? (
      <HelpHint what={t('help.exam_scores_what')} how={t('help.exam_scores_how')} />
    ) : index === finalColumn - 1 && assessment ? (
      <HelpHint what={t('help.exam_participation_what')} />
    ) : null

  return (
    <div className="flex flex-col gap-5">
      <Link
        href="/docente/class-groups"
        className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-muted-foreground transition hover:text-ink"
      >
        <BoIcon name="arrow-left" size={16} />
        {t('class_list.back')}
      </Link>

      {/* 1 — The class header (redesign of 30/11/2026): when the next class
          is, what it is, and its doors — the same navy block as the home and
          the calendar's dialog. */}
      <TeacherHero
        as="h1"
        label={
          moment ? (
            <>
              {t(moment.state === 'now' ? 'teacher_ui.now' : 'teacher_ui.next')}
              {moment.state === 'next' && (
                <>
                  {' · '}
                  <ClassWhenLabel when={classWhen(moment, today, nowMinutes)} />
                </>
              )}
            </>
          ) : (
            t(`class_group_status.${group.status}`)
          )
        }
        title={`${group.courseName} · ${
          group.module === null ? t('teacher_ui.full_course') : t('teacher_ui.module', { number: group.module })
        }`}
        subtitle={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
            <span className="inline-flex items-center gap-1">
              {group.code}
              <CopyButton value={group.code} tone="dark" />
            </span>
            <span aria-hidden="true">·</span>
            <span>{slotsLabel(group.slots, t)}</span>
            {group.startsOn && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {group.endsOn
                    ? formatDateRange(isoToLimaDate(group.startsOn), isoToLimaDate(group.endsOn), locale)
                    : t('class_groups.dates_from', { start: formatDateStart(isoToLimaDate(group.startsOn), locale) })}
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>{t('teacher_ui.students', { count: group.students })}</span>
          </span>
        }
        actions={
          <>
            {/* A finished class group keeps its doors: its final grade is
                posted after the last class, and the Classroom is still where
                the class lives. The page is the class, so no button to it. */}
            {tools.classLinks && (
              <ClassDoors
                tone="dark"
                doors={classDoors({
                  meetUrl: group.meetUrl,
                  classroomLinks: group.classroomLinks,
                  materialUrl: group.moduleMaterialUrl,
                  module: group.module,
                  classPath: null,
                })}
              />
            )}
            {tools.classTools && group.status === 'in_progress' && (
              <Link
                href={`/docente/tools?class=${encodeURIComponent(group.id)}`}
                className="inline-flex min-h-tap items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 text-sm font-semibold text-white transition hover:bg-white/20 sm:min-h-0 sm:py-2"
              >
                <Wand2 className="size-[15px]" aria-hidden="true" />
                {t('class_tools.open_from_class')}
              </Link>
            )}
            {grading && group.status === 'finished' && (
              <button
                type="button"
                onClick={downloadReport}
                disabled={sheet.length === 0}
                className="inline-flex min-h-tap items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 text-sm font-semibold text-white transition hover:bg-white/20 disabled:cursor-default disabled:opacity-50 sm:min-h-0 sm:py-2"
              >
                <BoIcon name="download" size={15} />
                {t('grade_report.download')}
              </button>
            )}
          </>
        }
      />

      {/* Tabs: the grades first — they have a deadline — then the course's
          material and the notices, when there is something in them. */}
      {tabs.length > 1 && (
        <div role="tablist" className="-mb-2 flex gap-5 border-b border-line">
          {tabs.map((option) => (
            <button
              key={option}
              type="button"
              role="tab"
              aria-selected={tab === option}
              onClick={() => setTab(option)}
              className={`-mb-px min-h-tap border-b-2 text-sm font-semibold transition sm:min-h-0 sm:py-2.5 ${
                tab === option
                  ? 'border-brand-blue text-brand-blue'
                  : 'border-transparent text-muted-foreground hover:text-ink'
              }`}
            >
              {option === 'grades'
                ? grading && register
                  ? t('class_tabs.grades_count', { graded: register.graded, total: register.total })
                  : t('class_tabs.grades')
                : t(`class_tabs.${option}`)}
            </button>
          ))}
        </div>
      )}

      {tab === 'material' && (
        <section className="rounded-2xl border border-line bg-white px-5 py-4">
          <ClassResources
            classroomLinks={group.classroomLinks}
            meetUrl={group.meetUrl}
            module={group.module}
            moduleMaterialsUrl={group.moduleMaterialUrl}
            courseMaterialUrls={group.courseMaterialUrls}
            onlyCourseMaterial
          />
        </section>
      )}

      {/* 2 — Students: names; with the grade sheet on, a sheet. */}
      {tab === 'grades' && (
      <section className="overflow-hidden rounded-2xl border border-line bg-white">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
            <BoIcon name="students" size={16} className="text-brand-blue" />
            {t('class_list.students_title', { count: students.length })}
          </h2>
          {grading && batchRows.length > 0 && (
            <button
              type="button"
              onClick={() => setBatchOpen(true)}
              className="inline-flex min-h-tap items-center gap-1.5 rounded-lg bg-brand-blue px-3.5 text-sm font-semibold text-white transition hover:bg-brand-blue-deep sm:min-h-0 sm:py-2"
            >
              <BoIcon name="edit" size={15} />
              {t('class_list.batch_open')}
            </button>
          )}
        </header>

        {grading && register && (
          <div className="flex flex-col gap-3 border-b border-line bg-sky-soft/40 px-5 py-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex flex-col gap-1.5">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t('grade_register.title')}
                <HelpHint what={t('help.teach_register_what')} how={t('help.teach_register_how')} />
              </p>
              <div className="flex items-start gap-1.5">
                <GradeRegisterSummary register={register} />
                {submissionHours !== null && (
                  <span className="mt-1">
                    <HelpHint
                      what={t('help.teach_register_deadline_what', { hours: submissionHours })}
                      how={t('help.teach_register_deadline_how')}
                    />
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">{t(`grade_register.teacher_${register.status}`)}</p>
            </div>
            {gradingOpen && registerIsTeachers(register.status) && (
              <button
                type="button"
                onClick={() => setSubmitOpen(true)}
                disabled={register.graded === 0 || register.graded < register.total || pending.length > 0}
                className="inline-flex min-h-tap shrink-0 items-center gap-1.5 self-start rounded-lg bg-brand-blue px-3.5 text-sm font-semibold text-white transition hover:bg-brand-blue-deep disabled:cursor-default disabled:opacity-50 sm:min-h-0 sm:py-2"
              >
                <BoIcon name="check" size={15} />
                {t('grade_register.submit')}
              </button>
            )}
          </div>
        )}
        {grading && !gradingOpen && (
          <p className="border-b border-line px-5 py-2.5 text-xs text-muted-foreground">
            {t('teacher_groups.not_started')}
          </p>
        )}
        {gradesUnavailable && (
          <p className="flex items-start gap-2 border-b border-red-200 bg-red-50 px-5 py-2 text-xs text-red-800">
            <BoIcon name="alert" size={14} className="mt-0.5 shrink-0" />
            {t('class_group.grades_load_error')}
          </p>
        )}
        {grading && pending.length > 0 && (
          <p
            role="status"
            className="flex flex-wrap items-center gap-2 border-b border-amber-200 bg-amber-50 px-5 py-2 text-xs text-amber-800"
          >
            <BoIcon name={sync === 'sending' ? 'spinner' : 'clock'} size={14} className="shrink-0" />
            <span className="flex-1">
              {sync === 'sending'
                ? t('class_group.grades_sending', { count: pending.length })
                : t('class_group.grades_pending_offline', { count: pending.length })}
            </span>
            {sync === 'offline' && (
              <button
                type="button"
                onClick={() => void flush()}
                className="inline-flex min-h-tap items-center gap-1 font-semibold text-amber-900 underline-offset-2 hover:underline sm:min-h-0"
              >
                <BoIcon name="refresh" size={13} />
                {t('class_group.grades_retry')}
              </button>
            )}
          </p>
        )}
        {grading && notice && (
          <p role="alert" className="flex items-start gap-2 border-b border-red-200 bg-red-50 px-5 py-2 text-xs text-red-800">
            <BoIcon name="alert" size={14} className="mt-0.5 shrink-0" />
            {notice}
          </p>
        )}

        {students.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon="students"
              title={t('class_group.empty_roster_title')}
              body={t('class_group.empty_roster_body')}
            />
          </div>
        ) : (
          <TableShell columns={columns}>
            <thead>
              <tr>
                {columns.map((label, index) => (
                  <th key={`${index}-${label}`} className={thClass}>
                    {index > 0 && index === finalColumn && passingGrade !== null ? (
                      <span className="inline-flex items-center gap-1.5">
                        {label}
                        <HelpHint
                          what={
                            assessment
                              ? t('help.teach_exam_grade_what', { grade: formatNumber(passingGrade, locale) })
                              : t('help.teach_grade_what', { grade: formatNumber(passingGrade, locale) })
                          }
                          how={t('help.teach_grade_how')}
                        />
                      </span>
                    ) : examColumnHint(index) ? (
                      <span className="inline-flex items-center gap-1.5">
                        {label}
                        {examColumnHint(index)}
                      </span>
                    ) : (
                      label
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sheet.map((row) => (
                <tr key={row.enrollmentId}>
                  <td className={tdClass}>
                    <span className="font-semibold text-ink">{row.fullName}</span>
                  </td>
                  {examColumns.map((exam) => {
                    const score = row.exams?.schemeId === assessment?.scheme.id ? row.exams?.scores[exam.key] : undefined
                    return (
                      <td key={exam.key} className={`${tdClass} tabular-nums`}>
                        {score === undefined ? (
                          <span className="text-muted-foreground">—</span>
                        ) : score === NOT_SAT ? (
                          <span className="text-xs font-semibold text-red-700">{t('exam_grades.not_sat_short')}</span>
                        ) : (
                          formatNumber(score, locale)
                        )}
                      </td>
                    )
                  })}
                  {assessment && (
                    <td className={`${tdClass} tabular-nums`}>
                      {row.exams?.schemeId === assessment.scheme.id ? (
                        formatNumber(participationOf(assessment, row.exams.scores), locale)
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                  )}
                  {grading && passingGrade !== null && (
                    <td className={tdClass}>
                      <span className="inline-flex items-center gap-1.5">
                        {row.gradeStatus === 'auto_failed' ? (
                          <span className="font-semibold text-red-700">{DA_MARK}</span>
                        ) : row.finalGrade !== null ? (
                          <span
                            className={`font-semibold tabular-nums ${
                              row.finalGrade >= passingGrade ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {formatNumber(row.finalGrade, locale)}
                          </span>
                        ) : canAdd(row) ? (
                          <AddGradeButton
                            label={t('class_list.add_grade')}
                            onClick={() => openDialog(row, false)}
                          />
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                        {canChange(row) && (
                          <button
                            type="button"
                            onClick={() => openDialog(row, true)}
                            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold text-brand-blue transition hover:bg-sky-soft"
                          >
                            <BoIcon name="edit" size={12} />
                            {t('grade_register.edit')}
                          </button>
                        )}
                        {/* The supervision corrected it (OOC-102), or the teacher changed it (OOC-180). */}
                        {row.corrected && (
                          <span className="rounded-full bg-sky px-2 py-0.5 text-[11px] font-semibold text-brand-blue-deep">
                            {row.changedBy === 'teacher'
                              ? t('grade_register.edited_badge')
                              : t('class_group_grades.teacher_corrected')}
                          </span>
                        )}
                        {/* Confirmed here, not yet acknowledged by the API. */}
                        {row.sync === 'pending' && (
                          <span title={t('class_group.grade_pending_sync')} className="text-amber-600">
                            <BoIcon name="clock" size={13} />
                            <span className="sr-only">{t('class_group.grade_pending_sync')}</span>
                          </span>
                        )}
                      </span>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </TableShell>
        )}
      </section>

      )}

      {/* 3 — Notices: their own card, with the history of what was sent. */}
      {tab === 'notices' && tools.notices && (
        <ClassNotices key={`notices-${group.id}`} initialNotices={[]} teacherName={teacherName} canPost />
      )}

      {grading && passingGrade !== null && (
        <>
          {/* Posting one grade. The dialog is the confirmation: it says, before
              the click, that a posted grade cannot be changed. */}
          <Dialog open={editing !== null} onOpenChange={(next) => !next && setEditing(null)}>
            <DialogContent closeLabel={t('agenda.close')} className={editAssessment ? 'sm:max-w-md' : 'sm:max-w-sm'}>
              {editingRow && (
                <form
                  onSubmit={(event) => {
                    event.preventDefault()
                    if (editValid) setConfirmingGrade(true)
                  }}
                  className="flex flex-col gap-1"
                >
                  <DialogHeader>
                    <DialogTitle>
                      {changing
                        ? t('grade_register.edit_title')
                        : confirmingGrade
                          ? t('class_list.confirm_grade_title')
                          : t('class_list.add_grade_title')}
                    </DialogTitle>
                    <DialogDescription>
                      {t('class_list.student_label', { name: editingRow.fullName })}
                    </DialogDescription>
                  </DialogHeader>
                  {confirmingGrade ? (
                    <>
                      <div className="flex flex-col items-center gap-3 px-4 pb-1 pt-2 text-center">
                        <span
                          className={`grid min-w-24 place-items-center rounded-2xl px-5 py-4 text-4xl font-bold tabular-nums ${
                            isDa(editValue) ? 'bg-red-50 text-red-700' : 'bg-sky text-brand-blue-deep'
                          }`}
                        >
                          {editDisplay}
                        </span>
                        <StatusBadge
                          tone={confirmDa ? 'danger' : (confirmScore ?? 0) >= passingGrade ? 'success' : 'danger'}
                          label={
                            confirmDa
                              ? t(editAssessment ? 'exam_grades.did_not_sit' : 'class_list.did_not_sit')
                              : (confirmScore ?? 0) >= passingGrade
                                ? t('grade_status.approved')
                                : t('grade_status.failed')
                          }
                        />
                        {examResult && (
                          <p className="text-xs text-muted-foreground">
                            {t('exam_grades.participation')}{' '}
                            <span className="font-semibold tabular-nums text-ink">
                              {formatNumber(examResult.participation, locale)}
                            </span>
                            {' · '}
                            {examReasonText(t, examResult.reason)}
                          </p>
                        )}
                        <p className="flex items-center gap-1.5 text-xs text-amber-700">
                          <BoIcon name="alert" size={13} className="shrink-0" />
                          {changing ? t('grade_register.edit_warning') : t('class_list.final_warning')}
                        </p>
                      </div>
                      <DialogFooter className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmingGrade(false)}
                          className="rounded-lg border border-line px-3.5 py-2 text-sm font-semibold text-muted-foreground transition hover:text-ink"
                        >
                          {t('class_list.back_to_edit')}
                        </button>
                        <button
                          type="button"
                          onClick={postGrade}
                          disabled={saving}
                          className="rounded-lg bg-brand-blue px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-brand-blue-deep disabled:opacity-50"
                        >
                          {t('class_list.confirm_cta')}
                        </button>
                      </DialogFooter>
                    </>
                  ) : editAssessment ? (
                    <>
                      <div className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto px-4 pt-2">
                        <ExamScoresFields
                          assessment={editAssessment}
                          draft={examDraft}
                          onChange={setExamDraft}
                          passingGrade={passingGrade}
                        />
                        <p className="flex w-full items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                          <BoIcon name="alert" size={14} className="mt-0.5 shrink-0" />
                          {changing ? t('grade_register.edit_warning') : t('class_list.final_warning')}
                        </p>
                      </div>
                      <DialogFooter className="sm:flex-row sm:justify-end">
                        <button
                          type="button"
                          onClick={() => setEditing(null)}
                          className="rounded-lg border border-line px-3.5 py-2 text-sm font-semibold text-muted-foreground transition hover:text-ink"
                        >
                          {t('class_list.cancel')}
                        </button>
                        <button
                          type="submit"
                          disabled={!editValid}
                          className="rounded-lg bg-brand-blue px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-brand-blue-deep disabled:cursor-default disabled:opacity-50"
                        >
                          {t('class_list.post')}
                        </button>
                      </DialogFooter>
                    </>
                  ) : (
                    <>
                      <div className="flex flex-col items-center gap-3 px-4 pt-2">
                        <input
                          autoFocus
                          type="text"
                          inputMode="decimal"
                          maxLength={5}
                          value={editValue}
                          onChange={(event) => setEditValue(event.target.value)}
                          aria-label={t('grade_report.col_exam')}
                          placeholder={t('class_list.placeholder_grade')}
                          className="w-32 rounded-lg border border-line bg-white px-3 py-2.5 text-center text-xl font-semibold tabular-nums text-ink outline-none transition placeholder:text-sm placeholder:font-normal placeholder:text-muted-foreground/60 focus:border-brand-blue focus:ring-2 focus:ring-brand-blue/15"
                        />
                        {/* DA — the final exam not sat — is a button, not a code
                            the teacher has to know to type. */}
                        <button
                          type="button"
                          onClick={() => {
                            setEditValue(DA_MARK)
                            setConfirmingGrade(true)
                          }}
                          className="rounded-full border border-line px-3 py-1 text-xs font-semibold text-muted-foreground transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                        >
                          {t('class_list.did_not_sit')}
                        </button>
                        <p className="flex w-full items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                          <BoIcon name="alert" size={14} className="mt-0.5 shrink-0" />
                          {changing ? t('grade_register.edit_warning') : t('class_list.final_warning')}
                        </p>
                      </div>
                      <DialogFooter className="sm:flex-row sm:justify-end">
                        <button
                          type="button"
                          onClick={() => setEditing(null)}
                          className="rounded-lg border border-line px-3.5 py-2 text-sm font-semibold text-muted-foreground transition hover:text-ink"
                        >
                          {t('class_list.cancel')}
                        </button>
                        <button
                          type="submit"
                          disabled={!editValid}
                          className="rounded-lg bg-brand-blue px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-brand-blue-deep disabled:cursor-default disabled:opacity-50"
                        >
                          {t('class_list.post')}
                        </button>
                      </DialogFooter>
                    </>
                  )}
                </form>
              )}
            </DialogContent>
          </Dialog>

          <BatchGrades
            key={batchOpen ? 'open' : 'closed'}
            classGroupId={group.id}
            open={batchOpen}
            onOpenChange={setBatchOpen}
            students={batchRows}
            assessment={assessment}
            passingGrade={passingGrade}
            onPost={postBatch}
          />

          {register && (
            <Dialog open={submitOpen} onOpenChange={(next) => !saving && setSubmitOpen(next)}>
              <DialogContent closeLabel={t('agenda.close')} className="sm:max-w-md">
                <DialogHeader>
                  <DialogTitle>{t('grade_register.submit_title')}</DialogTitle>
                  <DialogDescription>{t('grade_register.submit_body')}</DialogDescription>
                </DialogHeader>
                <DialogFooter className="sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={() => setSubmitOpen(false)}
                    disabled={saving}
                    className="rounded-lg border border-line px-3.5 py-2 text-sm font-semibold text-muted-foreground transition hover:text-ink"
                  >
                    {t('class_list.cancel')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void sendToReview()}
                    disabled={saving}
                    className="rounded-lg bg-brand-blue px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-brand-blue-deep disabled:opacity-50"
                  >
                    {t('grade_register.submit')}
                  </button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}

          <PostedOverlay message={posted} onDone={() => setPosted(null)} />
        </>
      )}
    </div>
  )
}

/** The empty cell's door: "add" a grade, never a raw input that looks editable. */
function AddGradeButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 rounded-lg border border-dashed border-brand-blue/50 px-2.5 py-1 text-xs font-semibold text-brand-blue transition hover:border-brand-blue hover:bg-sky-soft"
    >
      <BoIcon name="plus" size={13} />
      {label}
    </button>
  )
}

/**
 * "Grade posted", over the whole screen for about a second. A posted grade is
 * final, so the confirmation that it went through is not a corner toast that
 * can be missed.
 */
function PostedOverlay({ message, onDone }: { message: string | null; onDone: () => void }) {
  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(onDone, 1100)
    return () => window.clearTimeout(timer)
  }, [message, onDone])

  if (!message) return null
  return (
    <div
      role="status"
      aria-live="polite"
      onClick={onDone}
      className="fixed inset-0 z-[60] grid place-items-center bg-ink/30 backdrop-blur-sm animate-in fade-in-0"
    >
      <div className="flex flex-col items-center gap-3 rounded-2xl bg-white px-10 py-8 shadow-xl animate-in zoom-in-95">
        <span className="grid size-16 place-items-center rounded-full bg-emerald-100 text-emerald-600">
          <BoIcon name="check" size={32} />
        </span>
        <p className="text-base font-semibold text-ink">{message}</p>
      </div>
    </div>
  )
}
