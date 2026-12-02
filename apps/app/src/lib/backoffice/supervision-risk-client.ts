// Client-safe: the same-origin `/api/v1` proxy, never the database (CLAUDE.md §8).
import {
  riskErrorOf,
  type RiskAdjustment,
  type RiskErrorKey,
  type RiskIncident,
  type RiskLevel,
  type RiskRules,
} from './supervision-risk-shared'

/** The writes of the risk pyramid (OOC-214). */
async function send<T>(
  path: string,
  method: 'POST' | 'PUT',
  body: unknown,
  onOk: (response: Response) => Promise<T>,
): Promise<({ ok: true } & T) | { ok: false; error: RiskErrorKey; field?: string }> {
  try {
    const response = await fetch(`/api/v1/${path}`, {
      method,
      ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    })
    if (response.ok) return { ok: true, ...(await onOk(response)) }
    const failure = (await response.json().catch(() => null)) as { reason?: string; path?: string } | null
    return { ok: false, error: riskErrorOf(failure?.reason), ...(failure?.path ? { field: failure.path } : {}) }
  } catch {
    return { ok: false, error: 'failed' }
  }
}

/** Adjust a teacher's level for an open month; a null level takes the adjustment back. */
export function adjustRiskLevel(
  month: string,
  teacherId: string,
  body: { level: RiskLevel | null; reason: string },
): Promise<{ ok: true } | { ok: false; error: RiskErrorKey; field?: string }> {
  return send(
    `supervision/risk/${encodeURIComponent(month)}/teachers/${encodeURIComponent(teacherId)}/adjustment`,
    'POST',
    body,
    async () => ({}),
  )
}

/** A teacher's adjustment history in a month, newest first; null when the read failed. */
export async function fetchRiskAdjustments(month: string, teacherId: string): Promise<RiskAdjustment[] | null> {
  try {
    const response = await fetch(
      `/api/v1/supervision/risk/${encodeURIComponent(month)}/teachers/${encodeURIComponent(teacherId)}/adjustments`,
    )
    if (!response.ok) return null
    return ((await response.json()) as { items: RiskAdjustment[] }).items
  } catch {
    return null
  }
}

/** A teacher's incidents in a month, newest day first; null when the read failed. */
export async function fetchRiskIncidents(month: string, teacherId: string): Promise<RiskIncident[] | null> {
  try {
    const response = await fetch(
      `/api/v1/supervision/risk/${encodeURIComponent(month)}/teachers/${encodeURIComponent(teacherId)}/incidents`,
    )
    if (!response.ok) return null
    return ((await response.json()) as { items: RiskIncident[] }).items
  } catch {
    return null
  }
}

/** Freeze the month's levels; cannot be undone. */
export async function closeRiskMonth(month: string): Promise<{ ok: true; teachers: number } | { ok: false; error: RiskErrorKey }> {
  const result = await send(`supervision/risk/${encodeURIComponent(month)}/close`, 'POST', undefined, async (response) => {
    const body = (await response.json().catch(() => null)) as { teachers?: number } | null
    return { teachers: body?.teachers ?? 0 }
  })
  return result.ok ? result : { ok: false, error: result.error }
}

export function updateRiskRules(
  rules: RiskRules,
): Promise<{ ok: true; rules: RiskRules } | { ok: false; error: RiskErrorKey; field?: string }> {
  return send('supervision/risk/rules', 'PUT', rules, async (response) => {
    const body = (await response.json()) as { rules: RiskRules }
    return { rules: body.rules }
  })
}
