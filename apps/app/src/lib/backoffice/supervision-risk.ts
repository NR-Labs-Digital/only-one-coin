import { apiFetch } from './api-client'
import type { RiskAdjustment, RiskMonthView, RiskRulesView } from './supervision-risk-shared'

/**
 * The risk pyramid (OOC-214), read on the server from apps/api. Null means the
 * read failed — never an empty month that would read as "no risk".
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

/** The month (`YYYY-MM`), or the previous month in Lima when none is given. */
export function getRiskMonth(month?: string): Promise<RiskMonthView | null> {
  const query = month ? `?month=${encodeURIComponent(month)}` : ''
  return read<RiskMonthView>(`/api/v1/supervision/risk${query}`)
}

/** The 15 parameters and the criteria of the current form, for the criterion select. */
export function getRiskRules(): Promise<RiskRulesView | null> {
  return read<RiskRulesView>('/api/v1/supervision/risk/rules')
}

/** A teacher's adjustment history in a month, newest first as the API orders it. */
export async function getRiskAdjustments(month: string, teacherId: string): Promise<RiskAdjustment[] | null> {
  const path = `/api/v1/supervision/risk/${encodeURIComponent(month)}/teachers/${encodeURIComponent(teacherId)}/adjustments`
  return (await read<{ items: RiskAdjustment[] }>(path))?.items ?? null
}

export * from './supervision-risk-shared'
