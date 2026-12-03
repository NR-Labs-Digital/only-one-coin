'use client'

import { useLocale, useTranslations } from 'next-intl'
import type {
  AssessmentExam,
  AssessmentScheme,
  ExamGradeReason,
  ExamScores,
  GradeAssessment,
} from '@ooc/domain/assessment'
import { examCellInvalid, NOT_SAT, previewExamGrade, type ExamDraft } from '@/lib/exam-scores'
import { DA_MARK } from '@/lib/grade-sheet'
import { formatNumber, type Locale } from '@/lib/format'
import { HelpHint } from '@/components/backoffice/help-hint'

type Translate = ReturnType<typeof useTranslations<'bo'>>

/** Why the final grade is what it is, in the reader's language (OOC-181). */
export function examReasonText(t: Translate, reason: ExamGradeReason): string {
  switch (reason.kind) {
    case 'none_sat':
      return t('exam_grades.reason_none_sat')
    case 'did_not_sit':
      return reason.finalMissed > 0
        ? t('exam_grades.reason_final_missed', { count: reason.finalMissed })
        : t('exam_grades.reason_regular_missed', { count: reason.regularMissed })
    case 'computed':
      return reason.missed > 0
        ? t('exam_grades.reason_computed_missed', { count: reason.missed })
        : t('exam_grades.reason_computed')
  }
}

const cellClass = (invalid: boolean) =>
  `w-16 rounded-lg border bg-white px-2 py-1.5 text-center text-sm tabular-nums text-ink outline-none transition focus:ring-2 disabled:bg-slate-50 disabled:text-slate-400 ${
    invalid
      ? 'border-red-400 focus:border-red-500 focus:ring-red-500/15'
      : 'border-line focus:border-brand-blue focus:ring-brand-blue/15'
  }`

/**
 * One exam's cell: the score typed (0 to the exam's highest), or *No rindió*
 * — a button, like DA on a single grade, never a code to type. Shared by the
 * one-student form and the batch table.
 */
export function ExamCell({
  exam,
  value,
  onChange,
  studentName,
  compact = false,
  autoFocus = false,
}: {
  exam: AssessmentExam
  value: string | undefined
  onChange: (next: string) => void
  /** For the input's accessible name in a table of students. */
  studentName?: string
  /** The batch table: the button shrinks to a short mark under the input. */
  compact?: boolean
  autoFocus?: boolean
}) {
  const t = useTranslations('bo')
  const notSat = value === NOT_SAT
  const invalid = examCellInvalid({ id: '', key: '', name: '', exams: [exam] }, exam.key, value)
  return (
    <span className={`inline-flex items-center gap-1.5 ${compact ? 'flex-col' : ''}`}>
      <input
        type="text"
        inputMode="numeric"
        maxLength={3}
        autoFocus={autoFocus}
        value={notSat ? '' : (value ?? '')}
        disabled={notSat}
        // Not sat: the red button beside it says so — a placeholder would be cut short in the narrow cell.
        placeholder={notSat ? '—' : t('exam_grades.range', { max: exam.maxInput })}
        aria-label={studentName ? `${exam.label} — ${studentName}` : exam.label}
        aria-invalid={invalid}
        onChange={(event) => onChange(event.target.value)}
        className={cellClass(invalid)}
      />
      <button
        type="button"
        aria-pressed={notSat}
        aria-label={
          studentName
            ? `${t('exam_grades.not_sat')} — ${exam.label} — ${studentName}`
            : `${t('exam_grades.not_sat')} — ${exam.label}`
        }
        onClick={() => onChange(notSat ? '' : NOT_SAT)}
        className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold transition ${
          notSat ? 'border-red-200 bg-red-50 text-red-700' : 'border-line text-muted-foreground hover:text-ink'
        }`}
      >
        {compact ? t('exam_grades.not_sat_short') : t('exam_grades.not_sat')}
      </button>
    </span>
  )
}

/**
 * The exams of one student (OOC-181): each exam's score or *No rindió*, then
 * P and the final grade computed live — the same rule the API runs again to
 * write — with the reason the grade is what it is.
 */
export function ExamScoresFields({
  assessment,
  draft,
  onChange,
  passingGrade,
}: {
  assessment: GradeAssessment
  draft: ExamDraft
  onChange: (draft: ExamDraft) => void
  /** From `platform_settings` (OOC-41) — colors the result, never a constant. */
  passingGrade: number
}) {
  const t = useTranslations('bo')
  const { scheme, intensive } = assessment
  const sections = (['regular', 'final'] as const).map((section) => ({
    section,
    exams: scheme.exams.filter((exam) => exam.section === section),
  }))

  return (
    <div className="flex w-full flex-col gap-3">
      {sections.map(
        ({ section, exams }) =>
          exams.length > 0 && (
            <fieldset key={section} className="flex flex-col gap-2">
              <legend className="mb-1 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {t(`exam_grades.section_${section}`)}
                <HelpHint what={t(`help.exam_section_${section}_what`)} />
              </legend>
              {exams.map((exam, index) => (
                <div key={exam.key} className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold text-ink">{exam.label}</span>
                  <ExamCell
                    exam={exam}
                    value={draft[exam.key]}
                    autoFocus={section === 'regular' && index === 0}
                    onChange={(next) => onChange({ ...draft, [exam.key]: next })}
                  />
                </div>
              ))}
            </fieldset>
          ),
      )}
      {intensive && <p className="text-xs text-muted-foreground">{t('exam_grades.intensive_note')}</p>}
      <ExamResult assessment={assessment} draft={draft} passingGrade={passingGrade} />
    </div>
  )
}

/** P, the final grade and its reason — or what is still missing to compute them. */
export function ExamResult({
  assessment,
  draft,
  passingGrade,
}: {
  assessment: GradeAssessment
  draft: ExamDraft
  passingGrade: number
}) {
  const t = useTranslations('bo')
  const locale = useLocale() as Locale
  const result = previewExamGrade(assessment, draft)
  if (!result) {
    return <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-muted-foreground">{t('exam_grades.incomplete')}</p>
  }
  const da = result.value.kind === 'did_not_sit'
  const score = result.value.kind === 'score' ? result.value.score : null
  return (
    <div className="flex flex-col gap-1 rounded-lg bg-sky-soft/60 px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <span className="inline-flex items-center gap-1 text-muted-foreground">
          {t('exam_grades.participation')}
          <span className="font-semibold tabular-nums text-ink">{formatNumber(result.participation, locale)}</span>
        </span>
        <span className="inline-flex items-center gap-1 text-muted-foreground">
          {t('exam_grades.final')}
          <span
            className={`font-semibold tabular-nums ${
              da || (score ?? 0) < passingGrade ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            {da ? DA_MARK : formatNumber(score ?? 0, locale)}
          </span>
        </span>
      </div>
      <p className="text-xs text-muted-foreground">{examReasonText(t, result.reason)}</p>
    </div>
  )
}

/** A grade's exams on one line — "Speaking 1 3 · Reading 1 No rindió · …" — for a history step. */
export function ExamScoresLine({ scheme, scores }: { scheme: AssessmentScheme; scores: ExamScores }) {
  const t = useTranslations('bo')
  const locale = useLocale() as Locale
  return (
    <span className="block text-xs text-muted-foreground">
      {scheme.exams
        .map((exam) => {
          const score = scores[exam.key]
          const shown =
            score === undefined ? '—' : score === NOT_SAT ? t('exam_grades.not_sat') : formatNumber(score, locale)
          return `${exam.label}: ${shown}`
        })
        .join(' · ')}
    </span>
  )
}
