/**
 * The monthly risk pyramid (OOC-214): the types the server reads, the client
 * writes and the rules form share. Client-safe — no request, no
 * `next/headers`. Mirrors the API's response shapes; the app does not import
 * the domain at runtime. Criterion labels are the client's Spanish text:
 * data, not locale strings.
 */

export const RISK_LEVELS = ['standout', 'none', 'low', 'medium', 'high'] as const
export type RiskLevel = (typeof RISK_LEVELS)[number]
export type RiskTrend = 'insufficient' | 'improved' | 'stable' | 'worsened'
export type RiskCalcNote = 'grave' | 'lowered'

/**
 * The badge tone of each level. The tone is never the only signal: the badge
 * always carries the level's name (CLAUDE.md §4).
 */
export const RISK_LEVEL_TONE: Record<RiskLevel, 'success' | 'warning' | 'danger' | 'neutral' | 'info'> = {
  standout: 'info',
  none: 'success',
  low: 'warning',
  medium: 'warning',
  high: 'danger',
}

/** A `YYYY-MM` month moved by whole months (`2026-01`, -1 → `2025-12`). */
export function shiftRiskMonth(month: string, delta: number): string {
  const [year, monthNumber] = month.split('-').map(Number)
  const index = year! * 12 + (monthNumber! - 1) + delta
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`
}

/** The criteria a teacher failed most; the late arrival's label comes from the locale. */
export type RiskFailure = { kind: 'criterion'; key: string; label: string; count: number } | { kind: 'late'; count: number }

export interface RiskRowView {
  teacherId: string
  teacherName: string
  supervisionCount: number
  scoreSum: number
  scoreCount: number
  supervisionPoints: number
  incidentPoints: number
  totalPoints: number
  grave: boolean
  trend: RiskTrend
  calcNote: RiskCalcNote | null
  autoLevel: RiskLevel
  topFailures: RiskFailure[]
  adjustedLevel: RiskLevel | null
  adjustmentReason: string | null
  finalLevel: RiskLevel
  previousLevel: RiskLevel | null
  /** The previous month is still open: its level was computed today. */
  previousProvisional: boolean
}

export interface RiskMonthView {
  month: string
  /** Null while the month is open; ISO 8601, UTC. */
  closed: { closedAt: string; closedByName: string | null } | null
  /** Supervisions and incidents recorded after the close; 0 while open. */
  lateRecords: number
  levelCounts: Record<RiskLevel, number>
  rows: RiskRowView[]
}

/** One incident of a teacher's month, as the row detail lists it — never the description or the recorder. */
export interface RiskIncident {
  /** `YYYY-MM-DD`, a calendar day. */
  incidentDate: string
  typeName: string
  points: number
  grave: boolean
}

/** The longest adjustment reason the API takes (the domain's `MAX_RISK_REASON_LENGTH`). */
export const MAX_RISK_REASON_LENGTH = 1000

export interface RiskAdjustment {
  teacherId: string
  /** Null = back to the automatic level. */
  level: RiskLevel | null
  reason: string
  createdAt: string
  createdByName: string | null
}

/** The 15 parameters; factors and the average are hundredths (60 = 0,60). */
export interface RiskRules {
  scoreThreshold: number
  lateModeratePoints: number
  lateMajorPoints: number
  followUpPoints: number
  lowPoints: number
  mediumPoints: number
  highPoints: number
  respectCriterionKey: string
  respectGraveScore: number
  trendMinSupervisions: number
  trendImprovedFactor: number
  trendWorsenedFactor: number
  lowerIfImproved: boolean
  standoutMinSupervisions: number
  standoutMinAverage: number
}

export interface RiskCriterion {
  key: string
  label: string
}

export interface RiskRulesView {
  rules: RiskRules
  criteria: RiskCriterion[]
}

/** The rules form's state: every field as the person typed it. */
export type RiskRulesForm = Record<keyof RiskRules, string | boolean>

/** The order the form lists the parameters and the first error is picked in. */
const RULE_KEYS: (keyof RiskRules)[] = [
  'scoreThreshold',
  'lateModeratePoints',
  'lateMajorPoints',
  'followUpPoints',
  'lowPoints',
  'mediumPoints',
  'highPoints',
  'respectCriterionKey',
  'respectGraveScore',
  'trendMinSupervisions',
  'trendImprovedFactor',
  'trendWorsenedFactor',
  'lowerIfImproved',
  'standoutMinSupervisions',
  'standoutMinAverage',
]

type HundredthsRule = 'trendImprovedFactor' | 'trendWorsenedFactor' | 'standoutMinAverage'
const HUNDREDTHS: readonly (keyof RiskRules)[] = ['trendImprovedFactor', 'trendWorsenedFactor', 'standoutMinAverage']

function hundredthsText(value: number): string {
  const whole = Math.trunc(value / 100)
  const fraction = String(value % 100).padStart(2, '0')
  return `${whole},${fraction}`
}

export function rulesToForm(rules: RiskRules): RiskRulesForm {
  const form = {} as RiskRulesForm
  for (const key of RULE_KEYS) {
    const value = rules[key]
    form[key] =
      typeof value === 'boolean' || typeof value === 'string'
        ? value
        : HUNDREDTHS.includes(key)
          ? hundredthsText(value)
          : String(value)
  }
  return form
}

/** Whole number, digits only. */
function parseInteger(text: string): number | null {
  const trimmed = text.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const value = Number(trimmed)
  return Number.isSafeInteger(value) ? value : null
}

/** "0,60", "0.6", "2" → hundredths, by digits — never a float multiplication. */
function parseHundredths(text: string): number | null {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(text.trim())
  if (!match) return null
  const value = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
  return Number.isSafeInteger(value) ? value : null
}

/** The rules as the API takes them, or the first field (in rule order) that does not parse or order. */
export function formToRules(form: RiskRulesForm): { ok: true; rules: RiskRules } | { ok: false; field: keyof RiskRules } {
  const parsed: Record<string, number | string | boolean> = {}
  for (const key of RULE_KEYS) {
    const raw = form[key]
    if (key === 'lowerIfImproved') {
      if (typeof raw !== 'boolean') return { ok: false, field: key }
      parsed[key] = raw
    } else if (key === 'respectCriterionKey') {
      if (typeof raw !== 'string' || raw.trim() === '') return { ok: false, field: key }
      parsed[key] = raw.trim()
    } else {
      if (typeof raw !== 'string') return { ok: false, field: key }
      const value = HUNDREDTHS.includes(key as HundredthsRule) ? parseHundredths(raw) : parseInteger(raw)
      if (value === null) return { ok: false, field: key }
      parsed[key] = value
    }
  }
  const rules = parsed as unknown as RiskRules
  if (rules.lowPoints >= rules.mediumPoints) return { ok: false, field: 'mediumPoints' }
  if (rules.mediumPoints >= rules.highPoints) return { ok: false, field: 'highPoints' }
  return { ok: true, rules }
}

export type RiskErrorKey = 'month_closed' | 'not_closable' | 'not_in_month' | 'reason_invalid' | 'rules_invalid' | 'failed'

export function riskErrorOf(reason: string | undefined): RiskErrorKey {
  switch (reason) {
    case 'supervision.risk_month_closed':
      return 'month_closed'
    case 'supervision.risk_month_not_closable':
      return 'not_closable'
    case 'supervision.risk_teacher_not_in_month':
      return 'not_in_month'
    case 'supervision.risk_field_invalid':
      return 'reason_invalid'
    case 'supervision.risk_rules_invalid':
      return 'rules_invalid'
    default:
      return 'failed'
  }
}
