import type { IncidentDetail } from './supervision-incidents-shared'

/** The incident form's state (OOC-173): what the person fills in. */
export interface IncidentDraft {
  incidentDate: string
  teacherId: string | null
  typeId: string | null
  description: string
}

export interface IncidentBody {
  incidentDate: string
  teacherId: string
  typeId: string
  description: string
}

export type IncidentErrorKey =
  | 'not_found'
  | 'type_not_found'
  | 'name_taken'
  | 'last_type'
  | 'teacher_not_eligible'
  | 'field_invalid'
  | 'date_in_future'
  | 'failed'

/** A new incident: today, and the teacher of the class it was opened from, if any. */
export function emptyIncidentDraft(today: string, teacherId?: string): IncidentDraft {
  return { incidentDate: today, teacherId: teacherId ?? null, typeId: null, description: '' }
}

export function incidentDraftOf(detail: IncidentDetail): IncidentDraft {
  return {
    incidentDate: detail.incidentDate,
    teacherId: detail.teacherId,
    typeId: detail.typeId,
    description: detail.description,
  }
}

/** The fields still empty — a description of spaces counts as empty. */
export function missingIncidentFields(draft: IncidentDraft): ('teacherId' | 'typeId' | 'description')[] {
  const missing: ('teacherId' | 'typeId' | 'description')[] = []
  if (!draft.teacherId) missing.push('teacherId')
  if (!draft.typeId) missing.push('typeId')
  if (draft.description.trim() === '') missing.push('description')
  return missing
}

/** The body the API takes; call only when nothing is missing. */
export function incidentBodyOf(draft: IncidentDraft): IncidentBody {
  return {
    incidentDate: draft.incidentDate,
    teacherId: draft.teacherId ?? '',
    typeId: draft.typeId ?? '',
    description: draft.description.trim(),
  }
}

export function incidentErrorOf(reason: string | undefined): IncidentErrorKey {
  switch (reason) {
    case 'supervision.incident_not_found':
      return 'not_found'
    case 'supervision.incident_type_not_found':
      return 'type_not_found'
    case 'supervision.incident_type_name_taken':
      return 'name_taken'
    case 'supervision.incident_type_last':
      return 'last_type'
    case 'supervision.incident_teacher_not_eligible':
      return 'teacher_not_eligible'
    case 'supervision.incident_field_invalid':
      return 'field_invalid'
    case 'supervision.incident_date_in_future':
      return 'date_in_future'
    default:
      return 'failed'
  }
}
