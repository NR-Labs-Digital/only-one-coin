import { apiFetch } from '@/lib/backoffice/api-client'

/**
 * The teacher's monthly supervision reports (OOC-178), read on the server:
 * per month, the newest version that went out to them. Null means the read
 * failed — never an empty list that would read as "no report yet".
 */
export type OwnSupervisionReport = {
  id: string
  /** `YYYY-MM`, the month of the classes. */
  month: string
  version: number
  /** ISO 8601, UTC — when this version was first sent. */
  sentAt: string
}

export async function listOwnSupervisionReports(): Promise<OwnSupervisionReport[] | null> {
  try {
    const response = await apiFetch('/api/v1/teaching/supervision-reports')
    if (!response.ok) return null
    return ((await response.json()) as { items: OwnSupervisionReport[] }).items
  } catch {
    return null
  }
}
