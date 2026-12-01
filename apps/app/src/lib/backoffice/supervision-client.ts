// Client-safe: the same-origin `/api/v1` proxy, never the database (CLAUDE.md §8).
import { supervisionErrorOf, type SupervisionBody, type SupervisionErrorKey } from './supervision-form'

/** The two writes of the supervision form (OOC-168). */
export type SupervisionWriteResult = { ok: true; id?: string } | { ok: false; error: SupervisionErrorKey }

async function write(path: string, method: 'POST' | 'PUT', body: unknown): Promise<SupervisionWriteResult> {
  try {
    const response = await fetch(`/api/v1/${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (response.ok) {
      const created = response.status === 201 ? ((await response.json().catch(() => null)) as { id?: string } | null) : null
      return { ok: true, id: created?.id }
    }
    const failure = (await response.json().catch(() => null)) as { reason?: string } | null
    return { ok: false, error: supervisionErrorOf(failure?.reason) }
  } catch {
    return { ok: false, error: 'failed' }
  }
}

/** Records a supervision; the supervisor is the session. */
export function recordSupervision(classGroupModuleId: string, body: SupervisionBody) {
  return write('supervisions', 'POST', { classGroupModuleId, ...body })
}

/** Corrects one in place. */
export function correctSupervision(id: string, body: SupervisionBody) {
  return write(`supervisions/${encodeURIComponent(id)}`, 'PUT', body)
}

/** Assigns runs to a supervisor and takes others back (OOC-169); answers what changed. */
export async function changeSupervisionAssignments(
  supervisorUserId: string,
  add: string[],
  remove: string[],
): Promise<{ ok: true; added: string[]; removed: string[] } | { ok: false; error: SupervisionErrorKey }> {
  try {
    const response = await fetch('/api/v1/supervision/assignments', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ supervisorUserId, add, remove }),
    })
    if (response.ok) {
      const body = (await response.json()) as { added: string[]; removed: string[] }
      return { ok: true, added: body.added, removed: body.removed }
    }
    const failure = (await response.json().catch(() => null)) as { reason?: string } | null
    return { ok: false, error: supervisionErrorOf(failure?.reason) }
  } catch {
    return { ok: false, error: 'failed' }
  }
}

/** Retires a supervision (OOC-172): one's own, or anyone's with `edit_all`. */
export async function retireSupervision(id: string): Promise<{ ok: true } | { ok: false; error: SupervisionErrorKey }> {
  try {
    const response = await fetch(`/api/v1/supervisions/${encodeURIComponent(id)}`, { method: 'DELETE' })
    if (response.ok) return { ok: true }
    const failure = (await response.json().catch(() => null)) as { reason?: string } | null
    return { ok: false, error: supervisionErrorOf(failure?.reason) }
  } catch {
    return { ok: false, error: 'failed' }
  }
}

/** Replaces the time blocks; answers them as stored (sorted, no repeats). */
export async function updateSupervisionBlocks(
  blocks: string[],
): Promise<{ ok: true; blocks: string[] } | { ok: false; error: SupervisionErrorKey }> {
  try {
    const response = await fetch('/api/v1/supervision/settings', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ blocks }),
    })
    if (response.ok) return { ok: true, blocks: ((await response.json()) as { blocks: string[] }).blocks }
    const failure = (await response.json().catch(() => null)) as { reason?: string } | null
    return { ok: false, error: supervisionErrorOf(failure?.reason) }
  } catch {
    return { ok: false, error: 'failed' }
  }
}
