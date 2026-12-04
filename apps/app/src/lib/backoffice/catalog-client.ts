import type { CatalogEntryKind, CatalogErrorKey, ClassGroupDeleteBlocker } from './types'

export type CatalogWriteResult<T> = { ok: true; data: T } | { ok: false; error: CatalogErrorKey }

const KNOWN: ReadonlySet<CatalogErrorKey> = new Set<CatalogErrorKey>([
  'course_not_found',
  'plan_not_found',
  'price_in_past',
  'period_not_found',
  'class_group_not_found',
  'invalid_date_range',
  'invalid_status_transition',
  'class_group_incomplete',
  'capacity_below_seats_taken',
  'class_group_course_locked',
  'class_group_plan_unavailable',
  'period_already_duplicated',
  'duplicate_same_period',
  'class_group_not_full',
  'waitlist_already_joined',
  'waitlist_already_enrolled',
  'waitlist_student_not_found',
  'waitlist_entry_closed',
  'waitlist_entry_not_found',
  // Retire/restore of any catalog entry (course, plan, class group, period).
  'entry_not_found',
  'class_group_teacher_unavailable',
  'class_group_teacher_language',
  'landing_key_taken',
  'module_materials_incomplete',
  'module_material_invalid',
  'classroom_url_invalid',
  'meet_url_invalid',
  'class_group_module_out_of_range',
  // Module runs of a class group (OOC-156).
  'class_group_module_not_found',
  'class_group_module_taken',
  'class_group_module_alone',
  'class_group_module_last',
  'class_group_module_has_students',
  'class_group_module_ambiguous',
  'class_group_full_course_split',
  'language_not_found',
  'language_exists',
  'language_in_use',
  // Duplicating a course (OOC-182).
  'copy_name_unchanged',
  // Grades by exam (OOC-181).
  'assessment_scheme_not_found',
  'course_assessment_locked',
])

/** `catalog.price_in_past` → `price_in_past`; anything unknown → `generic`. */
export function catalogErrorKey(reason: string | undefined): CatalogErrorKey {
  const key = reason?.startsWith('catalog.') ? reason.slice('catalog.'.length) : undefined
  return key && KNOWN.has(key as CatalogErrorKey) ? (key as CatalogErrorKey) : 'generic'
}

/**
 * One catalog write through the same-origin proxy. The API answers the
 * project's error envelope `{status, reason}` (docs/ARCHITECTURE.md §5.7);
 * this turns it into a key the locale can say.
 */
export async function catalogWrite<T = { id: string }>(
  path: string,
  method: 'POST' | 'PATCH',
  body?: unknown,
): Promise<CatalogWriteResult<T>> {
  try {
    const response = await fetch(`/api/v1/catalog${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    })
    if (response.ok) return { ok: true, data: (await response.json()) as T }
    const failure = (await response.json().catch(() => null)) as { reason?: string } | null
    return { ok: false, error: catalogErrorKey(failure?.reason) }
  } catch {
    return { ok: false, error: 'generic' }
  }
}

/** What a retire or restore answers, and what the state read answers before one. */
export interface CatalogEntryState {
  retiredAt: string | null
  liveEnrollments: number
}

/**
 * Retires or restores any catalog entry. The answer carries how many
 * enrollments were still standing on it — never a refusal (CLAUDE.md §1).
 */
export function setCatalogEntryOnOffer(
  kind: CatalogEntryKind,
  id: string,
  verb: 'retire' | 'restore',
): Promise<CatalogWriteResult<CatalogEntryState>> {
  return catalogWrite<CatalogEntryState>(`/${kind}/${encodeURIComponent(id)}/${verb}`, 'POST')
}

/**
 * How many enrollments an entry still carries, read before retiring it so the
 * confirmation can say so (OOC-70). Null when the count could not be read.
 */
export async function readCatalogEntryState(
  kind: CatalogEntryKind,
  id: string,
  signal?: AbortSignal,
): Promise<CatalogEntryState | null> {
  try {
    const response = await fetch(`/api/v1/catalog/${kind}/${encodeURIComponent(id)}/state`, { signal })
    if (!response.ok) return null
    return (await response.json()) as CatalogEntryState
  } catch {
    return null
  }
}

/** What the delete answered for one class group. */
export type ClassGroupDeleteResult =
  | { id: string; outcome: 'deleted' | 'not_found' }
  | { id: string; outcome: 'erased'; reason: ClassGroupDeleteBlocker }

/** The API's own cap on one request; more ids go in several. */
const DELETE_CHUNK = 100

/**
 * Takes class groups out of the catalog for good (CLAUDE.md §1, exception of
 * 23/11/2026): `deleted` when nobody ever touched one, `erased` when it has
 * history — hidden everywhere, its enrollments and payments kept. A request
 * that failed as a whole answers `ok: false`, with whatever earlier chunks
 * already did.
 */
export async function deleteClassGroups(
  ids: string[],
): Promise<{ ok: boolean; results: ClassGroupDeleteResult[] }> {
  const results: ClassGroupDeleteResult[] = []
  for (let start = 0; start < ids.length; start += DELETE_CHUNK) {
    const answer = await catalogWrite<{ results: ClassGroupDeleteResult[] }>('/class-groups/delete', 'POST', {
      ids: ids.slice(start, start + DELETE_CHUNK),
    })
    if (!answer.ok) return { ok: false, results }
    results.push(...answer.data.results)
  }
  return { ok: true, results }
}
