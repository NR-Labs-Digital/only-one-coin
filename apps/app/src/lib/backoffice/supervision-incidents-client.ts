// Client-safe: the same-origin `/api/v1` proxy, never the database (CLAUDE.md §8).
import { incidentErrorOf, type IncidentBody, type IncidentErrorKey } from './supervision-incidents-form'

/** The writes of incidents and incident types (OOC-173). */
export type IncidentWriteResult = { ok: true; id?: string } | { ok: false; error: IncidentErrorKey }

async function write(path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown): Promise<IncidentWriteResult> {
  try {
    const response = await fetch(`/api/v1/${path}`, {
      method,
      ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    })
    if (response.ok) {
      const created = response.status === 201 ? ((await response.json().catch(() => null)) as { id?: string } | null) : null
      return { ok: true, id: created?.id }
    }
    const failure = (await response.json().catch(() => null)) as { reason?: string } | null
    return { ok: false, error: incidentErrorOf(failure?.reason) }
  } catch {
    return { ok: false, error: 'failed' }
  }
}

export function recordIncident(body: IncidentBody) {
  return write('supervision/incidents', 'POST', body)
}

export function correctIncident(id: string, body: IncidentBody) {
  return write(`supervision/incidents/${encodeURIComponent(id)}`, 'PUT', body)
}

export function retireIncident(id: string) {
  return write(`supervision/incidents/${encodeURIComponent(id)}`, 'DELETE')
}

export interface IncidentTypeBody {
  name: string
  points: number
  grave: boolean
  position: number
}

export function createIncidentType(body: IncidentTypeBody) {
  return write('supervision/incident-types', 'POST', body)
}

export function updateIncidentType(id: string, body: IncidentTypeBody) {
  return write(`supervision/incident-types/${encodeURIComponent(id)}`, 'PUT', body)
}

export function retireIncidentType(id: string) {
  return write(`supervision/incident-types/${encodeURIComponent(id)}`, 'DELETE')
}
