'use client'

import { useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { formatNumber, type Locale } from '@/lib/format'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { BoIcon } from '@/components/backoffice/icons'
import { readGradeDraft, writeGradeDraft, type GradeDraftRow } from '@/lib/docente/grade-outbox'
import { DA_MARK, parseGrade, type GradeSheetRow } from '@/lib/grade-sheet'
import type { GradeAssessment, GradeExams } from '@ooc/domain/assessment'
import { examDraftEmpty, parseExamDraft, previewExamGrade, type ExamDraft } from '@/lib/exam-scores'
import { ExamCell, examReasonText } from '@/components/grades/exam-scores-fields'

/** What the batch posts for one student — only the cells that were filled. */
export interface BatchEntry {
  enrollmentId: string
  /** The final exam's grade, or `'da'` for the exam not sat — computed from the exams on a course graded by exam. */
  grade: number | 'da'
  /** The exams sent instead of the grade (OOC-181). */
  exams?: GradeExams
}

type RowDraft = GradeDraftRow

const EMPTY: RowDraft = { grade: '', da: false }

/**
 * Posting a whole class's grades in one go: one row per student who still
 * has an open cell, fill what you have, review, confirm. Same rules as the
 * one-grade dialog — empty cells are skipped, a posted grade is final, DA only
 * while no exam grade exists — and the review step repeats every value before
 * anything is written.
 *
 * What is typed is kept on the device as it is typed (OOC-38): a phone that
 * reloads, or a teacher who closes the dialog by mistake, finds the cells as
 * they were. The parent remounts it on every open (`key`), which is when the
 * draft is read back; it is cleared once the batch is posted.
 */
export function BatchGrades({
  classGroupId,
  open,
  onOpenChange,
  students,
  assessment,
  passingGrade,
  onPost,
}: {
  classGroupId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Students whose final-exam grade is still open. */
  students: GradeSheetRow[]
  /** The course's scheme (OOC-181): one cell per exam instead of the final grade. */
  assessment: GradeAssessment | null
  /** From `platform_settings` (OOC-41). */
  passingGrade: number
  onPost: (entries: BatchEntry[]) => void
}) {
  const t = useTranslations('bo')
  const locale = useLocale() as Locale
  const [rows, setRows] = useState<Record<string, RowDraft>>(() =>
    typeof window === 'undefined' ? {} : readGradeDraft(classGroupId),
  )
  const [reviewing, setReviewing] = useState(false)

  const rowOf = (id: string) => rows[id] ?? EMPTY

  function update(id: string, next: Partial<RowDraft>) {
    const updated = { ...rows, [id]: { ...rowOf(id), ...next } }
    setRows(updated)
    writeGradeDraft(classGroupId, updated)
  }

  const examsOf = (row: RowDraft): ExamDraft => row.exams ?? {}

  /* By exam, a row is all or nothing: every exam filled, or none (skipped). */
  const invalid = (row: RowDraft) =>
    assessment
      ? !examDraftEmpty(examsOf(row)) && parseExamDraft(assessment.scheme, examsOf(row)) === null
      : !row.da && row.grade.trim() !== '' && parseGrade(row.grade) === null

  const entries: BatchEntry[] = students.flatMap((student): BatchEntry[] => {
    const row = rowOf(student.enrollmentId)
    if (assessment) {
      const scores = parseExamDraft(assessment.scheme, examsOf(row))
      const result = previewExamGrade(assessment, examsOf(row))
      if (!scores || !result) return []
      return [
        {
          enrollmentId: student.enrollmentId,
          grade: result.value.kind === 'score' ? result.value.score : 'da',
          exams: { schemeId: assessment.scheme.id, intensive: assessment.intensive, scores },
        },
      ]
    }
    if (row.da) return [{ enrollmentId: student.enrollmentId, grade: 'da' as const }]
    const grade = parseGrade(row.grade)
    return grade === null ? [] : [{ enrollmentId: student.enrollmentId, grade }]
  })

  const anyInvalid = students.some((student) => invalid(rowOf(student.enrollmentId)))

  /* Closing keeps the draft: only posting it clears it. */
  function close() {
    onOpenChange(false)
    setReviewing(false)
  }

  function confirm() {
    onPost(entries)
    writeGradeDraft(classGroupId, {})
    setRows({})
    close()
  }

  const nameOf = (id: string) => students.find((s) => s.enrollmentId === id)?.fullName ?? ''

  const cellClass = (invalid: boolean) =>
    `w-20 rounded-lg border bg-white px-2 py-1.5 text-center text-sm tabular-nums text-ink outline-none transition focus:ring-2 disabled:bg-slate-50 disabled:text-slate-400 ${
      invalid
        ? 'border-red-400 focus:border-red-500 focus:ring-red-500/15'
        : 'border-line focus:border-brand-blue focus:ring-brand-blue/15'
    }`

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <DialogContent closeLabel={t('agenda.close')} className={assessment ? 'sm:max-w-5xl' : 'sm:max-w-2xl'}>
        <DialogHeader>
          <DialogTitle>
            {reviewing ? t('class_list.batch_review_title') : t('class_list.batch_title')}
          </DialogTitle>
          <DialogDescription>
            {reviewing
              ? t('class_list.batch_review_subtitle', { count: entries.length })
              : t('class_list.batch_subtitle')}
          </DialogDescription>
        </DialogHeader>

        {assessment && !reviewing ? (
          <div className="max-h-[55vh] overflow-auto px-4">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                  <th className="sticky left-0 bg-white py-2 pr-3 font-medium">{t('grade_report.col_student')}</th>
                  {assessment.scheme.exams.map((exam) => (
                    <th key={exam.key} className="px-1 py-2 text-center font-medium normal-case">
                      {exam.label}
                    </th>
                  ))}
                  <th className="px-1 py-2 text-center font-medium">{t('exam_grades.final')}</th>
                </tr>
              </thead>
              <tbody>
                {students.map((student) => {
                  const row = rowOf(student.enrollmentId)
                  const result = previewExamGrade(assessment, examsOf(row))
                  return (
                    <tr key={student.enrollmentId} className="border-t border-line align-top">
                      <td className="sticky left-0 bg-white py-2 pr-3 font-semibold text-ink">{student.fullName}</td>
                      {assessment.scheme.exams.map((exam) => (
                        <td key={exam.key} className="px-1 py-2 text-center">
                          <ExamCell
                            exam={exam}
                            compact
                            studentName={student.fullName}
                            value={examsOf(row)[exam.key]}
                            onChange={(next) =>
                              update(student.enrollmentId, { exams: { ...examsOf(row), [exam.key]: next } })
                            }
                          />
                        </td>
                      ))}
                      <td className="px-1 py-2 text-center font-semibold tabular-nums">
                        {result === null ? (
                          <span className="text-muted-foreground">—</span>
                        ) : result.value.kind === 'did_not_sit' ? (
                          <span className="text-red-700">{DA_MARK}</span>
                        ) : (
                          <span className={result.value.score >= passingGrade ? 'text-emerald-700' : 'text-red-700'}>
                            {formatNumber(result.value.score, locale)}
                          </span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
        <div className="max-h-[55vh] overflow-y-auto px-4">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                <th className="py-2 pr-3 font-medium">{t('grade_report.col_student')}</th>
                <th className="py-2 text-center font-medium">{assessment ? t('exam_grades.final') : t('grade_report.col_exam')}</th>
              </tr>
            </thead>
            <tbody>
              {reviewing
                ? entries.map((entry) => {
                    const result =
                      assessment && entry.exams
                        ? previewExamGrade(assessment, rowOf(entry.enrollmentId).exams ?? {})
                        : null
                    return (
                      <tr key={entry.enrollmentId} className="border-t border-line">
                        <td className="py-2.5 pr-3 font-semibold text-ink">
                          {nameOf(entry.enrollmentId)}
                          {result && (
                            <span className="block text-xs font-normal text-muted-foreground">
                              {examReasonText(t, result.reason)}
                            </span>
                          )}
                        </td>
                        <td
                          className={`py-2.5 text-center font-semibold tabular-nums ${
                            entry.grade === 'da' ? 'text-red-700' : 'text-ink'
                          }`}
                        >
                          {entry.grade === 'da' ? DA_MARK : formatNumber(entry.grade, locale)}
                        </td>
                      </tr>
                    )
                  })
                : students.map((student) => {
                    const row = rowOf(student.enrollmentId)
                    return (
                      <tr key={student.enrollmentId} className="border-t border-line">
                        <td className="py-2 pr-3 font-semibold text-ink">{student.fullName}</td>
                        <td className="py-2 text-center">
                          <span className="inline-flex items-center gap-2">
                            <input
                              type="text"
                              inputMode="decimal"
                              maxLength={5}
                              value={row.da ? DA_MARK : row.grade}
                              disabled={row.da}
                              placeholder={t('class_list.placeholder_grade')}
                              aria-label={`${t('grade_report.col_exam')} — ${student.fullName}`}
                              onChange={(event) => update(student.enrollmentId, { grade: event.target.value })}
                              className={cellClass(invalid(row))}
                            />
                            <button
                              type="button"
                              aria-pressed={row.da}
                              onClick={() => update(student.enrollmentId, { da: !row.da })}
                              className={`whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                                row.da
                                  ? 'border-red-200 bg-red-50 text-red-700'
                                  : 'border-line text-muted-foreground hover:text-ink'
                              }`}
                            >
                              {t('class_list.did_not_sit_short')}
                            </button>
                          </span>
                        </td>
                      </tr>
                    )
                  })}
            </tbody>
          </table>
        </div>
        )}

        <div className="px-4">
          {anyInvalid && !reviewing ? (
            <p className="text-xs font-semibold text-red-600">
              {assessment ? t('exam_grades.batch_incomplete') : t('class_list.batch_invalid')}
            </p>
          ) : (
            <p className="flex items-center gap-1.5 text-xs text-amber-700">
              <BoIcon name="alert" size={13} className="shrink-0" />
              {t('class_list.final_warning')}
            </p>
          )}
        </div>

        <DialogFooter className="grid grid-cols-2 gap-2">
          {reviewing ? (
            <>
              <button
                type="button"
                onClick={() => setReviewing(false)}
                className="rounded-lg border border-line px-3.5 py-2 text-sm font-semibold text-muted-foreground transition hover:text-ink"
              >
                {t('class_list.back_to_edit')}
              </button>
              <button
                type="button"
                onClick={confirm}
                className="rounded-lg bg-brand-blue px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-brand-blue-deep"
              >
                {t('class_list.batch_confirm', { count: entries.length })}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={close}
                className="rounded-lg border border-line px-3.5 py-2 text-sm font-semibold text-muted-foreground transition hover:text-ink"
              >
                {t('class_list.cancel')}
              </button>
              <button
                type="button"
                onClick={() => setReviewing(true)}
                disabled={entries.length === 0 || anyInvalid}
                className="rounded-lg bg-brand-blue px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-brand-blue-deep disabled:cursor-default disabled:opacity-50"
              >
                {t('class_list.batch_review', { count: entries.length })}
              </button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
