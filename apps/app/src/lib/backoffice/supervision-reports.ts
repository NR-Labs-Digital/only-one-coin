import { apiFetch } from './api-client'
import type { ReportTopicItem, SupervisionReportMonthView } from './supervision-reports-shared'

/**
 * The monthly teacher reports (OOC-174), read on the server from apps/api.
 * Null means the read failed — never an empty month.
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

export function getSupervisionReports(month: string): Promise<SupervisionReportMonthView | null> {
  return read<SupervisionReportMonthView>(`/api/v1/supervision/reports?month=${encodeURIComponent(month)}`)
}

export async function listReportTopics(): Promise<ReportTopicItem[] | null> {
  return (await read<{ items: ReportTopicItem[] }>('/api/v1/supervision/report-topics'))?.items ?? null
}

export * from './supervision-reports-shared'
