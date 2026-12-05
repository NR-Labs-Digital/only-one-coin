import { apiFetch } from './api-client'
import type {
  MetricsMonth,
  MetricsSettings,
  MonthAnalysis,
  MyMetrics,
  SurveyMetricsMonth,
  SurveySettings,
} from './supervision-metrics-shared'

/**
 * The supervision metrics panel (OOC-175), read on the server from apps/api.
 * Null means the read failed — never an empty month that would read as "no
 * supervision" (CLAUDE.md §5). The month is always sent: the page decides it.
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

const monthQuery = (month: string) => `?month=${encodeURIComponent(month)}`

/** The whole panel of a month (`supervision.metrics`). */
export function getMetricsMonth(month: string): Promise<MetricsMonth | null> {
  return read<MetricsMonth>(`/api/v1/supervision/metrics${monthQuery(month)}`)
}

/** The session's own count of a month (`supervision.record_own`). */
export function getMyMetrics(month: string): Promise<MyMetrics | null> {
  return read<MyMetrics>(`/api/v1/supervision/metrics/mine${monthQuery(month)}`)
}

/** The coordination's analysis of a month; every field null when nothing was written. */
export function getMonthAnalysis(month: string): Promise<MonthAnalysis | null> {
  return read<MonthAnalysis>(`/api/v1/supervision/metrics/analysis${monthQuery(month)}`)
}

/** The panel's own setting (the institutional percent). */
export function getMetricsSettings(): Promise<MetricsSettings | null> {
  return read<MetricsSettings>('/api/v1/supervision/metrics/settings')
}

/** The students' survey of a month (OOC-165), by the module run's end day. */
export function getSurveyMetrics(month: string): Promise<SurveyMetricsMonth | null> {
  return read<SurveyMetricsMonth>(`/api/v1/supervision/survey/metrics${monthQuery(month)}`)
}

/** Whether the students' survey is on, and its window (OOC-165). */
export function getSurveySettings(): Promise<SurveySettings | null> {
  return read<SurveySettings>('/api/v1/supervision/survey/settings')
}

export * from './supervision-metrics-shared'
