import type { WeeklySlotItem } from './types'

/**
 * Class supervision (OOC-168): the types and option lists the server reads
 * and the client form share. Client-safe — no request, no `next/headers`.
 */

export const SUPERVISION_ARRIVALS = ['early', 'on_time', 'late_minor', 'late_moderate', 'late_major'] as const
export type SupervisionArrival = (typeof SUPERVISION_ARRIVALS)[number]

/** `none` (Ninguno) stands alone. */
export const SUPERVISION_DEVICE_ISSUES = ['audio', 'camera', 'connection', 'device', 'none'] as const
export type SupervisionDeviceIssue = (typeof SUPERVISION_DEVICE_ISSUES)[number]

export const SUPERVISION_SCORES = [5, 4, 3, 2, 1] as const

export interface SupervisionFormGroup {
  key: string
  label: string
  criteria: { key: string; label: string }[]
}

export interface SupervisionFormDef {
  id: string
  version: string
  groups: SupervisionFormGroup[]
}

export interface SupervisableRun {
  classGroupModuleId: string
  classGroupId: string
  classGroupCode: string
  courseName: string
  periodName: string
  teacherId: string
  teacherName: string
  module: number | null
  fullCourse: boolean
  slots: WeeklySlotItem[]
}

export interface SupervisionRow {
  id: string
  /** The class day in Lima, `YYYY-MM-DD`. */
  sessionDate: string
  sessionNumber: number
  teacherName: string
  courseName: string
  classGroupCode: string
  module: number | null
  fullCourse: boolean
  slots: WeeklySlotItem[]
  supervisorName: string | null
  hasWrittenFeedback: boolean
  createdAt: string
}

export interface SupervisionDetail extends SupervisionRow {
  formId: string
  formVersion: string
  groups: SupervisionFormGroup[]
  classGroupModuleId: string
  supervisorUserId: string
  studentsConnected: number
  classroomCount: number
  deviceIssues: SupervisionDeviceIssue[]
  arrival: SupervisionArrival
  requiresFollowUp: boolean
  positiveNotes: string | null
  improvementNotes: string | null
  scores: Record<string, number>
  canEdit: boolean
}

export interface SupervisionPage {
  items: SupervisionRow[]
  total: number
  page: number
  pageSize: number
}

/** A staff account coordination may assign module runs to (OOC-169). */
export interface SupervisorOption {
  userId: string
  name: string
  email: string
}

export type AssignableRunStatus = 'draft' | 'enrolling' | 'in_progress' | 'finished' | 'closed'

/** A module run on the assignment board, with its live supervisors. */
export interface AssignableRun {
  classGroupModuleId: string
  classGroupId: string
  classGroupCode: string
  classGroupStatus: AssignableRunStatus
  courseName: string
  periodId: string
  periodName: string
  teacherId: string | null
  teacherName: string | null
  module: number | null
  fullCourse: boolean
  slots: WeeklySlotItem[]
  /** Confirmed seats; 0 shows "Sin alumnos". */
  studentCount: number
  /** `eligible: false` = her cargo no longer records supervisions. */
  supervisors: { userId: string; name: string; eligible: boolean }[]
}

export interface AssignableRunPage {
  items: AssignableRun[]
  total: number
  page: number
  pageSize: number
  /** The supervision blocks (`HH:MM`), the options of the *Horario* filter. */
  blocks: string[]
}

export interface AssignmentQuery {
  page: number
  periodId?: string
  teacherId?: string
  supervisorUserId?: string
  unassigned?: boolean
  /** A supervision block, `HH:MM`: the runs with a slot in it, by the agenda's rule. */
  block?: string
}

export interface SupervisorPickerOption {
  userId: string
  name: string
  /** False = assigned on this page but no longer able to record: offered only to take runs back. */
  eligible: boolean
}

/**
 * The supervisor picker of the assignment board: who can be assigned, then
 * who is assigned on the page but lost the permission or the account — so
 * coordination can still take her runs back (the API never refuses a removal).
 */
export function supervisorPickerOptions(
  supervisors: SupervisorOption[],
  runs: AssignableRun[],
): SupervisorPickerOption[] {
  const options: SupervisorPickerOption[] = supervisors.map(({ userId, name }) => ({ userId, name, eligible: true }))
  const seen = new Set(options.map((option) => option.userId))
  for (const run of runs) {
    for (const supervisor of run.supervisors) {
      if (seen.has(supervisor.userId)) continue
      seen.add(supervisor.userId)
      options.push({ userId: supervisor.userId, name: supervisor.name, eligible: false })
    }
  }
  return options
}

/** One assigned class on the supervisor's day (OOC-172): one per class and supervisor. */
export interface AgendaEntry {
  classGroupModuleId: string
  classGroupCode: string
  courseName: string
  teacherId: string
  teacherName: string
  module: number | null
  fullCourse: boolean
  slots: WeeklySlotItem[]
  classGroupStatus: AssignableRunStatus
  studentCount: number
  classroomLinks: { module: number | null; url: string }[]
  meetUrl: string | null
  supervisorUserId: string
  supervisorName: string
  /** The supervision recorded for this day; null while not supervised. */
  supervisionId: string | null
}

export interface SupervisionAgenda {
  day: string
  /** Today in Lima: a later day shows the agenda, but cannot be recorded. */
  today: string
  classrooms: AgendaEntry[]
  blocks: { time: string; entries: AgendaEntry[] }[]
}

export interface SupervisionTeacher {
  id: string
  name: string
}

/** The history's filters (OOC-172). */
export interface SupervisionListFilters {
  month?: string
  teacherId?: string
  supervisorUserId?: string
}
