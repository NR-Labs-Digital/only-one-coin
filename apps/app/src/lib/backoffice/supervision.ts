import { apiFetch } from './api-client'
import type {
  AssignableRunPage,
  AssignmentQuery,
  SupervisionDetail,
  SupervisionFormDef,
  SupervisionPage,
  SupervisableRun,
  SupervisorOption,
} from './supervision-shared'

/**
 * Class supervision (OOC-168), read on the server from apps/api. Null means
 * the read failed — never an empty list that would read as "nothing
 * recorded". The criteria's names are the client's Spanish text, data of the
 * form version; everything else on screen comes from the locale.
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

/** The version in force, with its groups and criteria. */
export function getSupervisionForm(): Promise<SupervisionFormDef | null> {
  return read<SupervisionFormDef>('/api/v1/supervision/form')
}

/** The module runs a supervisor may pick now. */
export async function listSupervisableRuns(): Promise<SupervisableRun[] | null> {
  return (await read<{ items: SupervisableRun[] }>('/api/v1/supervision/module-runs'))?.items ?? null
}

/** `mine` is the session's own; `all`, every supervisor's (`supervision.view_all`). */
export function listSupervisions(scope: 'mine' | 'all', page: number): Promise<SupervisionPage | null> {
  const path = scope === 'mine' ? '/api/v1/supervisions/mine' : '/api/v1/supervisions'
  return read<SupervisionPage>(`${path}?page=${page}`)
}

/** One supervision; `not_found` is the 404 (missing, or someone else's), kept apart from a failed read. */
export async function getSupervision(id: string): Promise<SupervisionDetail | 'not_found' | null> {
  try {
    const response = await apiFetch(`/api/v1/supervisions/${encodeURIComponent(id)}`)
    if (response.status === 404 || response.status === 400) return 'not_found'
    if (!response.ok) return null
    return (await response.json()) as SupervisionDetail
  } catch {
    return null
  }
}

/** The accounts coordination may assign runs to (OOC-169, `supervision.assign`). */
export async function listSupervisors(): Promise<SupervisorOption[] | null> {
  return (await read<{ items: SupervisorOption[] }>('/api/v1/supervision/supervisors'))?.items ?? null
}

/** The assignment board (OOC-169): assignable runs with their supervisors. */
export function listSupervisionAssignments(query: AssignmentQuery): Promise<AssignableRunPage | null> {
  const params = new URLSearchParams({ page: String(query.page) })
  if (query.periodId) params.set('periodId', query.periodId)
  if (query.supervisorUserId) params.set('supervisorUserId', query.supervisorUserId)
  if (query.unassigned) params.set('unassigned', 'true')
  return read<AssignableRunPage>(`/api/v1/supervision/assignments?${params.toString()}`)
}

export * from './supervision-shared'
