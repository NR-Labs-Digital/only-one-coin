/**
 * The supervision metrics panel (OOC-175): the types the server reads, the
 * client writes and the panel share. Client-safe — no request, no
 * `next/headers`. Mirrors the API's response shapes (design
 * `docs/superpowers/specs/2026-12-02-supervision-metrics-design.md`, "Contrato
 * das respostas"); the app does not import the domain at runtime. Group and
 * criterion labels are the client's Spanish text: data, not locale strings.
 */
import type { WeeklySlotItem } from './types'

export interface MonthTotals {
  supervisions: number
  teachers: number
  scoreSum: number
  scoreCount: number
}

export interface MetricsCriterion {
  key: string
  label: string
  scoreSum: number
  scoreCount: number
}

export interface MetricsGroup {
  key: string
  label: string
  criteria: MetricsCriterion[]
}

export interface MetricsModule {
  module: number | null
  fullCourse: boolean
  count: number
}

export interface MetricsSupervisor {
  userId: string
  name: string | null
  total: number
  withFeedback: number
}

export interface MetricsTrendSupervisor {
  userId: string
  name: string | null
  totals: number[]
  withFeedback: number[]
}

export interface MetricsWeakness {
  key: string
  label: string
  groupKey: string
  groupLabel: string
  supervisions: number
  teachers: number
  institutional: boolean
}

export interface MetricsStrength {
  teacherId: string
  teacherName: string
  supervisions: number
}

export interface MetricsMonth {
  month: string
  /** `risk_score_threshold` in force: a score at or under it is a weakness. */
  scoreThreshold: number
  /** `supervision_institutional_percent` in force. */
  institutionalPercent: number
  current: MonthTotals
  previous: MonthTotals & { month: string }
  groups: MetricsGroup[]
  /** Module ascending, the null module last. */
  modules: MetricsModule[]
  /** Total descending, then name. */
  supervisors: MetricsSupervisor[]
  /** Twelve months, the last one is `month`. */
  trend: { months: string[]; supervisors: MetricsTrendSupervisor[] }
  weaknesses: MetricsWeakness[]
  /** Name ascending. */
  strengths: MetricsStrength[]
}

/** One supervision of a supervisor's month — never a score. */
export interface SupervisionLine {
  id: string
  /** `YYYY-MM-DD`, the class's day. */
  sessionDate: string
  teacherName: string
  module: number | null
  fullCourse: boolean
  slots: WeeklySlotItem[]
  hasFeedback: boolean
}

/** The session's own count (`supervision.record_own`). */
export interface MyMetrics {
  month: string
  total: number
  withFeedback: number
  trend: { months: string[]; totals: number[]; withFeedback: number[] }
  items: SupervisionLine[]
}

export const ANALYSIS_FIELDS = ['mainMessage', 'conclusions', 'problems', 'actions', 'decisions'] as const
export type AnalysisField = (typeof ANALYSIS_FIELDS)[number]

/** The longest text the API takes in each analysis field. */
export const MAX_ANALYSIS_LENGTH = 5000

export type MonthAnalysis = { month: string; updatedAt: string | null; updatedByName: string | null } & Record<
  AnalysisField,
  string | null
>

export type MonthAnalysisBody = Record<AnalysisField, string | null>

export interface MetricsSettings {
  institutionalPercent: number
}

/** An empty or blank field is sent as null — the API's "nothing written". */
export function analysisBodyOf(form: Record<AnalysisField, string>): MonthAnalysisBody {
  const body = {} as MonthAnalysisBody
  for (const field of ANALYSIS_FIELDS) {
    const text = form[field].trim()
    body[field] = text === '' ? null : text
  }
  return body
}

/** Whole number from 1 to 100, digits only; null otherwise. */
export function parseInstitutionalPercent(text: string): number | null {
  const trimmed = text.trim()
  if (!/^\d{1,3}$/.test(trimmed)) return null
  const value = Number(trimmed)
  return value >= 1 && value <= 100 ? value : null
}

/** An average from a sum and a count; null when nothing was scored. */
export function averageOf(scoreSum: number, scoreCount: number): number | null {
  return scoreCount === 0 ? null : scoreSum / scoreCount
}

/** The share of supervised teachers, as a fraction (0–1); null with no supervised teacher. */
export function teacherShareOf(teachers: number, supervised: number): number | null {
  return supervised === 0 ? null : teachers / supervised
}

/** Which locale label a module row takes, and its number. */
export type ModuleLabel = { kind: 'full_course' } | { kind: 'module'; n: number } | { kind: 'no_module' }

export function moduleLabelOf(row: { module: number | null; fullCourse: boolean }): ModuleLabel {
  if (row.fullCourse) return { kind: 'full_course' }
  if (row.module !== null) return { kind: 'module', n: row.module }
  return { kind: 'no_module' }
}

/**
 * The month's evolution for one supervisor, or every supervisor added up
 * (`userId` null). Always twelve points, aligned with `months`.
 */
export function trendOf(
  trend: MetricsMonth['trend'],
  userId: string | null,
): { totals: number[]; withFeedback: number[] } {
  const length = trend.months.length
  const zero = () => Array.from({ length }, () => 0)
  if (userId !== null) {
    const row = trend.supervisors.find((supervisor) => supervisor.userId === userId)
    return row ? { totals: row.totals, withFeedback: row.withFeedback } : { totals: zero(), withFeedback: zero() }
  }
  const totals = zero()
  const withFeedback = zero()
  for (const row of trend.supervisors) {
    for (let index = 0; index < length; index++) {
      totals[index]! += row.totals[index] ?? 0
      withFeedback[index]! += row.withFeedback[index] ?? 0
    }
  }
  return { totals, withFeedback }
}

export type MetricsErrorKey = 'month_invalid' | 'settings_invalid' | 'analysis_invalid' | 'failed'

export function metricsErrorOf(reason: string | undefined): MetricsErrorKey {
  switch (reason) {
    case 'supervision.metrics_month_invalid':
      return 'month_invalid'
    case 'supervision.metrics_settings_invalid':
    case 'student_survey.settings_invalid':
      return 'settings_invalid'
    case 'supervision.metrics_analysis_invalid':
      return 'analysis_invalid'
    default:
      return 'failed'
  }
}

/* ── The students' survey (OOC-165), `GET /supervision/survey/metrics` ───── */

/** A survey text in the three portal languages: data, not copy. */
export interface SurveyText {
  'es-PE': string
  'pt-BR': string
  en: string
}

export interface SurveyItemAverage {
  key: string
  label: SurveyText
  groupKey: string
  scoreSum: number
  scoreCount: number
}

export interface SurveyTotals {
  responses: number
  scoreSum: number
  scoreCount: number
  /** Ratings of 4 or 5. */
  highCount: number
}

export interface SurveyMetricsMonth {
  month: string
  enabled: boolean
  /** Module runs in progress, with students, and no end day: no survey opens for them. */
  runsWithoutEndDay: number
  totals: SurveyTotals
  items: SurveyItemAverage[]
  lowestItems: SurveyItemAverage[]
  teachers: (SurveyTotals & { teacherId: string; teacherName: string; lowestItems: SurveyItemAverage[] })[]
}

export interface SurveySettings {
  enabled: boolean
  daysBeforeEnd: number
  openHours: number
}
