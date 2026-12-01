import { apiFetch } from './api-client'
import type {
  IncidentDetail,
  IncidentListFilters,
  IncidentPage,
  IncidentTypeItem,
} from './supervision-incidents-shared'

/**
 * Supervision incidents (OOC-173), read on the server from apps/api. Null
 * means the read failed — never an empty list that would read as "nothing
 * recorded".
 */

async function read<T>(path: string): Promise<T | null> {
  try {
    const response = await apiFetch(path)
    if (!response.ok) return null
    return (await response.json()) as T
  } catch {
    return null
  }
}

/** Live incident types, by position. */
export async function listIncidentTypes(): Promise<IncidentTypeItem[] | null> {
  return (await read<{ items: IncidentTypeItem[] }>('/api/v1/supervision/incident-types'))?.items ?? null
}

/** `mine` is the session's own; `all`, everyone's (`supervision.view_all`). */
export function listIncidents(scope: 'mine' | 'all', page: number, filters: IncidentListFilters = {}): Promise<IncidentPage | null> {
  const path = scope === 'mine' ? '/api/v1/supervision/incidents/mine' : '/api/v1/supervision/incidents'
  const params = new URLSearchParams({ page: String(page) })
  if (filters.month) params.set('month', filters.month)
  if (filters.teacherId) params.set('teacherId', filters.teacherId)
  if (filters.typeId) params.set('typeId', filters.typeId)
  if (scope === 'all' && filters.recordedByUserId) params.set('recordedByUserId', filters.recordedByUserId)
  return read<IncidentPage>(`${path}?${params.toString()}`)
}

/** One incident; `not_found` is the 404 (missing, or someone else's), kept apart from a failed read. */
export async function getIncident(id: string): Promise<IncidentDetail | 'not_found' | null> {
  try {
    const response = await apiFetch(`/api/v1/supervision/incidents/${encodeURIComponent(id)}`)
    if (response.status === 404 || response.status === 400) return 'not_found'
    if (!response.ok) return null
    return (await response.json()) as IncidentDetail
  } catch {
    return null
  }
}

export * from './supervision-incidents-shared'
