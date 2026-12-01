import type { SupervisionArrival, SupervisionDetail, SupervisionDeviceIssue } from './supervision-shared'

/**
 * The supervision form's logic, apart from the component (OOC-168): what is
 * still missing, the Ninguno rule, the body the API takes and the screen key
 * of an API refusal. Numbers stay as typed text until sent, so an empty field
 * is "missing", never 0.
 */

export interface SupervisionDraft {
  classGroupModuleId: string | null
  sessionDate: string
  sessionNumber: string
  studentsConnected: string
  classroomCount: string
  deviceIssues: SupervisionDeviceIssue[]
  arrival: SupervisionArrival | null
  requiresFollowUp: boolean | null
  positiveNotes: string
  improvementNotes: string
  scores: Record<string, number>
}

/** What the form sends, for recording (with the run) and correcting. */
export interface SupervisionBody {
  sessionDate: string
  sessionNumber: number
  studentsConnected: number
  classroomCount: number
  deviceIssues: SupervisionDeviceIssue[]
  arrival: SupervisionArrival
  requiresFollowUp: boolean
  positiveNotes: string | null
  improvementNotes: string | null
  scores: Record<string, number>
}

export type SupervisionField =
  | 'classGroupModuleId'
  | 'sessionDate'
  | 'sessionNumber'
  | 'scores'
  | 'studentsConnected'
  | 'classroomCount'
  | 'deviceIssues'
  | 'arrival'
  | 'requiresFollowUp'

/** `today` is the class day the form opens on — Lima's, read on the server. */
export function emptyDraft(today: string): SupervisionDraft {
  return {
    classGroupModuleId: null,
    sessionDate: today,
    sessionNumber: '',
    studentsConnected: '',
    classroomCount: '',
    deviceIssues: [],
    arrival: null,
    requiresFollowUp: null,
    positiveNotes: '',
    improvementNotes: '',
    scores: {},
  }
}

export function draftOf(detail: SupervisionDetail): SupervisionDraft {
  return {
    classGroupModuleId: detail.classGroupModuleId,
    sessionDate: detail.sessionDate,
    sessionNumber: String(detail.sessionNumber),
    studentsConnected: String(detail.studentsConnected),
    classroomCount: String(detail.classroomCount),
    deviceIssues: detail.deviceIssues,
    arrival: detail.arrival,
    requiresFollowUp: detail.requiresFollowUp,
    positiveNotes: detail.positiveNotes ?? '',
    improvementNotes: detail.improvementNotes ?? '',
    scores: detail.scores,
  }
}

/** Postgres' `integer`, the ceiling the API also checks: a longer number is a typo. */
const MAX_COUNT = 2_147_483_647

const wholeAtLeast = (text: string, min: number) =>
  /^\d+$/.test(text.trim()) && Number(text) >= min && Number(text) <= MAX_COUNT

/** The required fields not filled in yet, in the order the form shows them. */
export function missingFields(
  draft: SupervisionDraft,
  criterionKeys: string[],
  options: { needsRun?: boolean } = {},
): SupervisionField[] {
  const missing: SupervisionField[] = []
  if ((options.needsRun ?? true) && !draft.classGroupModuleId) missing.push('classGroupModuleId')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.sessionDate)) missing.push('sessionDate')
  if (!wholeAtLeast(draft.sessionNumber, 1)) missing.push('sessionNumber')
  if (criterionKeys.some((key) => draft.scores[key] === undefined)) missing.push('scores')
  if (!wholeAtLeast(draft.studentsConnected, 0)) missing.push('studentsConnected')
  if (!wholeAtLeast(draft.classroomCount, 1)) missing.push('classroomCount')
  if (draft.deviceIssues.length === 0) missing.push('deviceIssues')
  if (draft.arrival === null) missing.push('arrival')
  if (draft.requiresFollowUp === null) missing.push('requiresFollowUp')
  return missing
}

/** Ninguno clears every problem; a problem clears Ninguno; anything else toggles. */
export function toggleDeviceIssue(
  current: SupervisionDeviceIssue[],
  issue: SupervisionDeviceIssue,
): SupervisionDeviceIssue[] {
  if (current.includes(issue)) return current.filter((item) => item !== issue)
  if (issue === 'none') return ['none']
  return [...current.filter((item) => item !== 'none'), issue]
}

const noteOf = (text: string) => (text.trim() === '' ? null : text.trim())

/** The body of a complete draft; call it after `missingFields` is empty. */
export function bodyOf(draft: SupervisionDraft): SupervisionBody {
  return {
    sessionDate: draft.sessionDate,
    sessionNumber: Number(draft.sessionNumber),
    studentsConnected: Number(draft.studentsConnected),
    classroomCount: Number(draft.classroomCount),
    deviceIssues: draft.deviceIssues,
    arrival: draft.arrival!,
    requiresFollowUp: draft.requiresFollowUp!,
    positiveNotes: noteOf(draft.positiveNotes),
    improvementNotes: noteOf(draft.improvementNotes),
    scores: draft.scores,
  }
}

/** A key of `supervision.errors.*`, never the API's text. */
export type SupervisionErrorKey =
  | 'not_supervisable'
  | 'date_in_future'
  | 'scores_mismatch'
  | 'field_invalid'
  | 'already_recorded'
  | 'not_found'
  | 'supervisor_not_eligible'
  | 'not_assignable'
  | 'blocks_invalid'
  | 'failed'

export function supervisionErrorOf(reason: string | undefined): SupervisionErrorKey {
  switch (reason) {
    case 'supervision.module_run_not_supervisable':
      return 'not_supervisable'
    case 'supervision.session_date_in_future':
      return 'date_in_future'
    case 'supervision.scores_mismatch':
      return 'scores_mismatch'
    case 'supervision.field_invalid':
      return 'field_invalid'
    case 'supervision.already_recorded':
      return 'already_recorded'
    case 'supervision.not_found':
      return 'not_found'
    case 'supervision.supervisor_not_eligible':
      return 'supervisor_not_eligible'
    case 'supervision.module_run_not_assignable':
      return 'not_assignable'
    case 'supervision.blocks_invalid':
      return 'blocks_invalid'
    default:
      return 'failed'
  }
}

/** The calendar day in Lima of an instant, `YYYY-MM-DD` — the day a class happens on. */
export function limaDayOf(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

/** A real `YYYY-MM-DD` calendar day (`2026-02-30` is not one). */
function isCalendarDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year!, month! - 1, day!))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month! - 1 && date.getUTCDate() === day
}

/** The agenda's `?date=` (OOC-172): a real day, or today — a bad link never turns into an error screen. */
export function parseDayParam(raw: string | undefined, today: string): string {
  return raw !== undefined && isCalendarDay(raw) ? raw : today
}

/** The calendar day `n` days from `day`. */
export function shiftDay(day: string, n: number): string {
  const [year, month, date] = day.split('-').map(Number)
  return new Date(Date.UTC(year!, month! - 1, date! + n)).toISOString().slice(0, 10)
}

/** A new supervision opened from the agenda's *Concluir*: the class and the day, never a day after today. */
export function prefilledDraft(today: string, run: string | undefined, day: string | undefined): SupervisionDraft {
  const draft = emptyDraft(today)
  if (run) draft.classGroupModuleId = run
  if (day !== undefined && isCalendarDay(day) && day <= today) draft.sessionDate = day
  return draft
}
