import { apiFetch } from './api-client'
import type {
  AssignableRunPage,
  AssignmentQuery,
  SupervisionAgenda,
  SupervisionListFilters,
  SupervisionTeacher,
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
export function listSupervisions(
  scope: 'mine' | 'all',
  page: number,
  filters: SupervisionListFilters = {},
): Promise<SupervisionPage | null> {
  const path = scope === 'mine' ? '/api/v1/supervisions/mine' : '/api/v1/supervisions'
  const params = new URLSearchParams({ page: String(page) })
  if (filters.month) params.set('month', filters.month)
  if (filters.teacherId) params.set('teacherId', filters.teacherId)
  if (scope === 'all' && filters.supervisorUserId) params.set('supervisorUserId', filters.supervisorUserId)
  return read<SupervisionPage>(`${path}?${params.toString()}`)
}

/** The supervisor's day (OOC-172): `mine` is the session's, `all` every supervisor's (`supervision.view_all`). */
export function getSupervisionAgenda(scope: 'mine' | 'all', day: string): Promise<SupervisionAgenda | null> {
  const path = scope === 'mine' ? '/api/v1/supervision/agenda' : '/api/v1/supervision/agenda/all'
  return read<SupervisionAgenda>(`${path}?date=${encodeURIComponent(day)}`)
}

/** The time blocks (`supervision.configure`). */
export async function getSupervisionBlocks(): Promise<string[] | null> {
  return (await read<{ blocks: string[] }>('/api/v1/supervision/settings'))?.blocks ?? null
}

/** Active teachers, for the history's filter. */
export async function listSupervisionTeachers(): Promise<SupervisionTeacher[] | null> {
  return (await read<{ items: SupervisionTeacher[] }>('/api/v1/supervision/teachers'))?.items ?? null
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
  if (query.teacherId) params.set('teacherId', query.teacherId)
  if (query.block) params.set('block', query.block)
  if (query.supervisorUserId) params.set('supervisorUserId', query.supervisorUserId)
  if (query.unassigned) params.set('unassigned', 'true')
  return read<AssignableRunPage>(`/api/v1/supervision/assignments?${params.toString()}`)
}

export * from './supervision-shared'
