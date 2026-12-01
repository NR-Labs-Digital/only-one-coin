/**
 * Supervision incidents (OOC-173): the types the server reads and the client
 * form share. Client-safe — no request, no `next/headers`. Type names are
 * coordination's Spanish text: data, not locale strings.
 */

export interface IncidentTypeItem {
  id: string
  name: string
  points: number
  grave: boolean
  position: number
}

export interface IncidentRow {
  id: string
  incidentDate: string
  teacherId: string
  teacherName: string
  typeId: string
  typeName: string
  /** Frozen from the type when recorded. */
  points: number
  grave: boolean
  description: string
  recordedByUserId: string
  recordedByName: string | null
  createdAt: string
}

export interface IncidentDetail extends IncidentRow {
  /** Her own, or `supervision.edit_all`. */
  canEdit: boolean
}

export interface IncidentSummary {
  total: number
  points: number
  grave: number
  byTeacher: { teacherId: string; teacherName: string; count: number; points: number; grave: number }[]
  byType: { typeId: string; typeName: string; count: number; points: number }[]
}

export interface IncidentPage {
  items: IncidentRow[]
  total: number
  page: number
  pageSize: number
  summary: IncidentSummary
}

export interface IncidentListFilters {
  month?: string
  teacherId?: string
  typeId?: string
  recordedByUserId?: string
}
