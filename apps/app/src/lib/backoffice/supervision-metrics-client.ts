// Client-safe: the same-origin `/api/v1` proxy, never the database (CLAUDE.md §8).
import {
  metricsErrorOf,
  type MetricsErrorKey,
  type MetricsSettings,
  type MonthAnalysis,
  type MonthAnalysisBody,
  type SurveySettings,
  type SupervisionLine,
} from './supervision-metrics-shared'

type Result<T> = { ok: true; value: T } | { ok: false; error: MetricsErrorKey }

async function put<T>(path: string, body: unknown): Promise<Result<T>> {
  try {
    const response = await fetch(`/api/v1/${path}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (response.ok) return { ok: true, value: (await response.json()) as T }
    const failure = (await response.json().catch(() => null)) as { reason?: string } | null
    return { ok: false, error: metricsErrorOf(failure?.reason) }
  } catch {
    return { ok: false, error: 'failed' }
  }
}

/** A supervisor's supervisions in a month, by date; null when the read failed. */
export async function fetchSupervisorSupervisions(userId: string, month: string): Promise<SupervisionLine[] | null> {
  try {
    const response = await fetch(
      `/api/v1/supervision/metrics/supervisors/${encodeURIComponent(userId)}/supervisions?month=${encodeURIComponent(month)}`,
    )
    if (!response.ok) return null
    return ((await response.json()) as { items: SupervisionLine[] }).items
  } catch {
    return null
  }
}

/** Saves the five fields of the month's analysis (`supervision.edit_all`). */
export function saveMonthAnalysis(month: string, body: MonthAnalysisBody): Promise<Result<MonthAnalysis>> {
  return put<MonthAnalysis>(`supervision/metrics/analysis/${encodeURIComponent(month)}`, body)
}

/** Saves the institutional percent (`supervision.configure`). */
export function updateMetricsSettings(settings: MetricsSettings): Promise<Result<MetricsSettings>> {
  return put<MetricsSettings>('supervision/metrics/settings', settings)
}

/** Saves the students' survey switch and window (`supervision.configure`, OOC-165). */
export function updateSurveySettings(settings: SurveySettings): Promise<Result<SurveySettings>> {
  return put<SurveySettings>('supervision/survey/settings', settings)
}
