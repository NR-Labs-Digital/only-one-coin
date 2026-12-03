import type { ExamScores, GradeExams } from '@ooc/domain/assessment'
import type { AssessmentSheet } from '@/lib/exam-scores'
import { apiFetch } from './api-client'

/**
 * A class group's grade sheet as the academic supervision reads it (OOC-102),
 * from `GET /catalog/class-groups/:id/grades`. Who may read it is the API's
 * call (GRADE_READ_ROLES); the screen only draws what came.
 */

/** One step of a grade's history, oldest first: the posting, then each change. */
export interface GradeHistoryStep {
  /** The posting, the teacher's own edit (OOC-180), or the supervision's correction. */
  kind: 'posted' | 'teacher_edit' | 'correction'

  /** 0–20; null on a DA. */
  grade: number | null
  didNotSit: boolean
  /** This step's exam scores (OOC-181); null on a single final grade. */
  exams: ExamScores | null
  /** ISO 8601 UTC. */
  at: string
  byName: string | null
  /** Null on the posting itself. */
  reason: string | null
}

export interface SheetGrade {
  /** The grade that counts — the last correction, or the posted one. Null on a DA. */
  grade: number | null
  didNotSit: boolean
  recordedAt: string
  /** Null while never changed. */
  correctedAt: string | null
  /** Coordination confirmed its register (OOC-180), or it predates registers. */
  official: boolean
  /** The exams the grade was computed from, with the scheme frozen on it (OOC-181); null = a single final grade. */
  exams: GradeExams | null
  history: GradeHistoryStep[]
}

export interface GradeSheetSeat {
  enrollmentId: string
  firstName: string
  lastName: string
  /** Null while no grade was posted for the seat. */
  grade: SheetGrade | null
}

/** The sheet's read: the seats, and how the course grades (OOC-181). */
export interface ClassGroupGradeSheet extends AssessmentSheet {
  seats: GradeSheetSeat[]
}

/** Null when the read failed — never an empty sheet that would read as "nobody". */
export async function getClassGroupGradeSheet(classGroupId: string): Promise<ClassGroupGradeSheet | null> {
  try {
    const response = await apiFetch(`/api/v1/catalog/class-groups/${encodeURIComponent(classGroupId)}/grades`)
    if (!response.ok) return null
    const body = (await response.json()) as ClassGroupGradeSheet
    return { seats: body.seats, assessment: body.assessment, schemes: body.schemes }
  } catch {
    return null
  }
}
