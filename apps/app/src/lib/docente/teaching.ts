import { cache } from 'react'
import { apiFetch } from '@/lib/backoffice/api-client'
import { toLanguage } from '@/lib/backoffice/teachers'
import type { ClassGroupStatus, CourseLanguage, WeeklySlotItem } from '@/lib/backoffice/types'
import type { ClassroomLink } from '@/lib/backoffice/class-links'
import type { GradeExams } from '@ooc/domain/assessment'
import type { AssessmentSheet } from '@/lib/exam-scores'

/**
 * The docente portal's reads (OOC-82), `apps/api` `/teaching/*`. Every one is
 * scoped by the session on the API side — the usecase compares the teacher
 * behind the account with the class group (CLAUDE.md §8). Nothing here sends
 * a teacher id: there is none to send, and one sent would not be trusted.
 *
 * `null` means the API failed, so the screen says it could not load — an
 * empty portal and "could not load" are different facts.
 */

/** A class group as the teacher reads it: no money, no waitlist, no seats, no coordination. */
export interface TeachingClassGroup {
  id: string
  /** Catalog data, allowed on screen (CLAUDE.md §4). */
  code: string
  courseName: string
  language: CourseLanguage
  academicPeriodName: string
  slots: WeeklySlotItem[]
  /** ISO 8601 UTC, rendered in America/Lima. */
  startsOn: string | null
  endsOn: string | null
  /** Confirmed students in this module run — the roster's size, never the class group's seats. */
  students: number
  /** In progress or finished — the API leaves draft, enrolling and closed out (30/11/2026). */
  status: ClassGroupStatus
  /** One Classroom per module it teaches (OOC-144), in order; empty = coordination has not pasted one yet. */
  classroomLinks: ClassroomLink[]
  /** The module group's Google Meet (OOC-159); null = coordination has not pasted one yet. */
  meetUrl: string | null
  /** Which of the course's modules it teaches (OOC-100); null = coordination has not set it. */
  module: number | null
  /** That module's material, from the course (OOC-100); null = nothing to open. */
  moduleMaterialUrl: string | null
  /** Teaches every module of the course (OOC-130); `module` is null then. */
  fullCourse: boolean
  /** Every module's material of the course, in order, on every class group (OOC-194); empty = no material. */
  courseMaterialUrls: string[]
}

/** One student of the class group — the name, never the document or the contact. */
export interface TeachingStudent {
  enrollmentId: string
  studentName: string
}

export interface TeachingSummary {
  /** Class groups running. */
  teaching: number
  /** Every class group in the portal, finished ones included. */
  inPortal: number
  /** Confirmed students across the ones teaching. */
  students: number
}

type ApiClassGroup = Omit<TeachingClassGroup, 'language'> & { language: string }

function toClassGroup(row: ApiClassGroup): TeachingClassGroup {
  return { ...row, language: toLanguage(row.language) }
}

/** The signed-in teacher's class groups still in the portal. */
export const listOwnClassGroups = cache(async (): Promise<TeachingClassGroup[] | null> => {
  try {
    const response = await apiFetch('/api/v1/teaching/class-groups')
    if (!response.ok) return null
    const { items } = (await response.json()) as { items: ApiClassGroup[] }
    return items.map(toClassGroup)
  } catch {
    return null
  }
})

/**
 * One of the signed-in teacher's class groups. `'not_found'` covers somebody
 * else's and one that does not exist alike — the API does not tell them apart,
 * and neither does the page.
 */
export const getOwnClassGroup = cache(
  async (id: string): Promise<TeachingClassGroup | 'not_found' | null> => {
    try {
      const response = await apiFetch(`/api/v1/teaching/class-groups/${encodeURIComponent(id)}`)
      if (response.status === 404 || response.status === 400) return 'not_found'
      if (!response.ok) return null
      return toClassGroup((await response.json()) as ApiClassGroup)
    } catch {
      return null
    }
  },
)

/** Who is in one of the teacher's class groups, surname order. */
export const listOwnClassGroupStudents = cache(
  async (id: string): Promise<TeachingStudent[] | null> => {
    try {
      const response = await apiFetch(
        `/api/v1/teaching/class-groups/${encodeURIComponent(id)}/students`,
      )
      if (!response.ok) return null
      const { items } = (await response.json()) as { items: TeachingStudent[] }
      return items
    } catch {
      return null
    }
  },
)

/**
 * One final grade as it counts (OOC-38): the exam's, or DA in its place. The
 * teacher changes it while the grade register is theirs (OOC-180); after that
 * only the academic supervision corrects it (OOC-102).
 */
export interface TeachingGrade {
  enrollmentId: string
  /** 0–20, decimals allowed; null on a DA. */
  grade: number | null
  didNotSit: boolean
  /** ISO 8601 UTC. */
  recordedAt: string
  /** When it last changed — the teacher's edit or the supervision's correction; null = as posted. */
  correctedAt: string | null
  /** Who made that last change; null = as posted. */
  changedBy: 'teacher' | 'supervision' | null
  /** Coordination confirmed its register (OOC-180), or it predates registers. */
  official: boolean
  /** The exams the grade was computed from, with the scheme frozen on it (OOC-181); null = a single final grade. */
  exams: GradeExams | null
}

/** The grade sheet's read (OOC-181): the grades, and how the course grades today. */
export interface TeachingGradeSheet extends AssessmentSheet {
  grades: TeachingGrade[]
}

// The register's types and rule live in a module with no server import, so
// the teacher's client screen can use them (OOC-180).
export {
  registerIsTeachers,
  type GradeRegister,
  type GradeRegisterStatus,
  type GradeRegisterStep,
} from './grade-register'
import type { GradeRegister } from './grade-register'

/** The open register of one of the teacher's runs; null when the read failed. */
export const getOwnGradeRegister = cache(async (id: string): Promise<GradeRegister | null> => {
  try {
    const response = await apiFetch(
      `/api/v1/teaching/class-groups/${encodeURIComponent(id)}/grade-register`,
    )
    if (!response.ok) return null
    const { register } = (await response.json()) as { register: GradeRegister }
    return register
  } catch {
    return null
  }
})

/** The grades posted in one of the teacher's class groups; null when the read failed. */
export const listOwnClassGroupGrades = cache(
  async (id: string): Promise<TeachingGradeSheet | null> => {
    try {
      const response = await apiFetch(
        `/api/v1/teaching/class-groups/${encodeURIComponent(id)}/grades`,
      )
      if (!response.ok) return null
      const { items, assessment, schemes } = (await response.json()) as {
        items: TeachingGrade[]
      } & AssessmentSheet
      return { grades: items, assessment, schemes }
    } catch {
      return null
    }
  },
)

/** One of the teacher's registers, with the run it is of (OOC-170). */
export interface OwnGradeRegisterRow extends GradeRegister {
  classGroupCode: string
  courseName: string
  academicPeriodName: string
  module: number | null
  slots: WeeklySlotItem[]
}

/**
 * The teacher's grade registers across their runs (OOC-170), running or
 * finished class groups only; null when the read failed. `submissionHours` is
 * the deadline rule as the API read it — never a number of the screen's.
 */
export const listOwnGradeRegisters = cache(
  async (): Promise<{ items: OwnGradeRegisterRow[]; submissionHours: number } | null> => {
    try {
      const response = await apiFetch('/api/v1/teaching/grade-registers')
      if (!response.ok) return null
      return (await response.json()) as { items: OwnGradeRegisterRow[]; submissionHours: number }
    } catch {
      return null
    }
  },
)

export const getTeachingSummary = cache(async (): Promise<TeachingSummary | null> => {
  try {
    const response = await apiFetch('/api/v1/teaching/summary')
    if (!response.ok) return null
    return (await response.json()) as TeachingSummary
  } catch {
    return null
  }
})

/** Running — the teacher's load right now, the API's `teaching`. */
export function isTeaching(group: Pick<TeachingClassGroup, 'status'>): boolean {
  return group.status === 'in_progress'
}
