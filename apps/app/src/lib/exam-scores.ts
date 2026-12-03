import {
  computeExamGrade,
  isValidExamScore,
  type AssessmentScheme,
  type ExamGradeResult,
  type ExamScores,
  type GradeAssessment,
  type GradeExams,
} from '@ooc/domain/assessment'

/**
 * The grade sheet by exam (OOC-181), shared by the teacher's sheet and the
 * supervision's grade card: what a typed exam score is, when a set of them is
 * complete, and the final grade it makes — the same `computeExamGrade` the API
 * runs again to write. No UI copy here (CLAUDE.md §4).
 */

/** What an exam cell holds while typing: '' (empty), the digits typed, or `NOT_SAT`. */
export type ExamDraft = Record<string, string>

/** The *No rindió* mark of a cell — the API's own word for it. */
export const NOT_SAT = 'not_sat'

/** How a sheet reads its scheme: the course's today, and the ones frozen on posted grades. */
export interface AssessmentSheet {
  assessment: { schemeId: string; intensive: boolean } | null
  schemes: AssessmentScheme[]
}

/** The course's assessment today, from a sheet read; null = a single final grade. */
export function courseAssessment(sheet: AssessmentSheet): GradeAssessment | null {
  if (!sheet.assessment) return null
  const scheme = sheet.schemes.find((item) => item.id === sheet.assessment?.schemeId)
  return scheme ? { scheme, intensive: sheet.assessment.intensive } : null
}

/** How a posted grade is changed: by its own frozen scheme, or as a single final grade. */
export function frozenAssessment(exams: GradeExams | null, schemes: AssessmentScheme[]): GradeAssessment | null {
  if (!exams) return null
  const scheme = schemes.find((item) => item.id === exams.schemeId)
  return scheme ? { scheme, intensive: exams.intensive } : null
}

export function examDraftOf(scores: ExamScores | null): ExamDraft {
  if (!scores) return {}
  return Object.fromEntries(Object.entries(scores).map(([key, score]) => [key, String(score)]))
}

/** One exam's score as typed: an integer, `not_sat`, or null for anything else (blank included). */
function parseExamCell(scheme: AssessmentScheme, key: string, raw: string | undefined): number | 'not_sat' | null {
  const exam = scheme.exams.find((item) => item.key === key)
  const value = (raw ?? '').trim()
  if (!exam || value === '') return null
  if (value === NOT_SAT) return NOT_SAT
  if (!/^\d{1,3}$/.test(value)) return null
  const score = Number(value)
  return isValidExamScore(exam, score) ? score : null
}

/** A cell typed and wrong (decimal, above the exam's highest score). Blank is not wrong. */
export function examCellInvalid(scheme: AssessmentScheme, key: string, raw: string | undefined): boolean {
  return (raw ?? '').trim() !== '' && parseExamCell(scheme, key, raw) === null
}

/** Nothing typed on any exam — a row the batch skips. */
export function examDraftEmpty(draft: ExamDraft): boolean {
  return Object.values(draft).every((raw) => raw.trim() === '')
}

/** The scores to send: every exam with a valid score or *No rindió*; null while one is missing or wrong. */
export function parseExamDraft(scheme: AssessmentScheme, draft: ExamDraft): ExamScores | null {
  const scores: ExamScores = {}
  for (const exam of scheme.exams) {
    const score = parseExamCell(scheme, exam.key, draft[exam.key])
    if (score === null) return null
    scores[exam.key] = score
  }
  return scores
}

/** P and the final grade of a complete draft, as the API will compute them; null while incomplete. */
export function previewExamGrade(assessment: GradeAssessment, draft: ExamDraft): ExamGradeResult | null {
  const scores = parseExamDraft(assessment.scheme, draft)
  return scores ? computeExamGrade(assessment.scheme, assessment.intensive, scores) : null
}

/** P of scores already recorded. */
export function participationOf(assessment: GradeAssessment, scores: ExamScores): number {
  return computeExamGrade(assessment.scheme, assessment.intensive, scores).participation
}
