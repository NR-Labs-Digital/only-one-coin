import { describe, expect, it } from 'vitest'
import { formToRules, riskErrorOf, rulesToForm, shiftRiskMonth, type RiskRules } from './supervision-risk-shared'

const DEFAULT: RiskRules = {
  scoreThreshold: 3,
  lateModeratePoints: 1,
  lateMajorPoints: 2,
  followUpPoints: 2,
  lowPoints: 5,
  mediumPoints: 10,
  highPoints: 20,
  respectCriterionKey: 'E3',
  respectGraveScore: 2,
  trendMinSupervisions: 4,
  trendImprovedFactor: 60,
  trendWorsenedFactor: 167,
  lowerIfImproved: true,
  standoutMinSupervisions: 2,
  standoutMinAverage: 485,
}

describe('the risk rules form (OOC-214)', () => {
  it('shows factors and the average as decimals with a comma', () => {
    const form = rulesToForm(DEFAULT)
    expect(form.trendImprovedFactor).toBe('0,60')
    expect(form.trendWorsenedFactor).toBe('1,67')
    expect(form.standoutMinAverage).toBe('4,85')
    expect(form.lowPoints).toBe('5')
    expect(form.lowerIfImproved).toBe(true)
    expect(form.respectCriterionKey).toBe('E3')
  })

  it('round-trips the defaults, and a whole hundred keeps its two places', () => {
    expect(formToRules(rulesToForm(DEFAULT))).toEqual({ ok: true, rules: DEFAULT })
    expect(rulesToForm({ ...DEFAULT, trendWorsenedFactor: 100 }).trendWorsenedFactor).toBe('1,00')
  })

  it('takes a comma or a dot, to hundredths, with no float rounding', () => {
    const comma = formToRules({ ...rulesToForm(DEFAULT), standoutMinAverage: '4,85' })
    const dot = formToRules({ ...rulesToForm(DEFAULT), standoutMinAverage: '4.85' })
    expect(comma).toEqual({ ok: true, rules: DEFAULT })
    expect(dot).toEqual({ ok: true, rules: DEFAULT })
    const short = formToRules({ ...rulesToForm(DEFAULT), trendImprovedFactor: '0,6' })
    expect(short.ok && short.rules.trendImprovedFactor).toBe(60)
    const whole = formToRules({ ...rulesToForm(DEFAULT), trendWorsenedFactor: '2' })
    expect(whole.ok && whole.rules.trendWorsenedFactor).toBe(200)
    // 1.15 * 100 is 114.99999999999999 in floats
    const tricky = formToRules({ ...rulesToForm(DEFAULT), trendWorsenedFactor: '1.15' })
    expect(tricky.ok && tricky.rules.trendWorsenedFactor).toBe(115)
  })

  it('refuses more than two decimals, naming the field', () => {
    expect(formToRules({ ...rulesToForm(DEFAULT), standoutMinAverage: '4,855' })).toEqual({
      ok: false,
      field: 'standoutMinAverage',
    })
  })

  it('refuses a decimal, a blank or a negative where a whole number goes', () => {
    expect(formToRules({ ...rulesToForm(DEFAULT), scoreThreshold: '2,5' })).toEqual({ ok: false, field: 'scoreThreshold' })
    expect(formToRules({ ...rulesToForm(DEFAULT), highPoints: ' ' })).toEqual({ ok: false, field: 'highPoints' })
    expect(formToRules({ ...rulesToForm(DEFAULT), followUpPoints: '-1' })).toEqual({ ok: false, field: 'followUpPoints' })
  })

  it('refuses a blank criterion', () => {
    expect(formToRules({ ...rulesToForm(DEFAULT), respectCriterionKey: '  ' })).toEqual({
      ok: false,
      field: 'respectCriterionKey',
    })
  })

  it('names the first offending field in rule order', () => {
    expect(formToRules({ ...rulesToForm(DEFAULT), highPoints: 'x', scoreThreshold: 'y' })).toEqual({
      ok: false,
      field: 'scoreThreshold',
    })
  })

  it('refuses low >= medium and medium >= high', () => {
    expect(formToRules({ ...rulesToForm(DEFAULT), lowPoints: '10' })).toEqual({ ok: false, field: 'mediumPoints' })
    expect(formToRules({ ...rulesToForm(DEFAULT), mediumPoints: '20' })).toEqual({ ok: false, field: 'highPoints' })
  })
})

describe('the risk error keys', () => {
  it('maps the API reasons', () => {
    expect(riskErrorOf('supervision.risk_month_closed')).toBe('month_closed')
    expect(riskErrorOf('supervision.risk_month_not_closable')).toBe('not_closable')
    expect(riskErrorOf('supervision.risk_teacher_not_in_month')).toBe('not_in_month')
    expect(riskErrorOf('supervision.risk_field_invalid')).toBe('reason_invalid')
    expect(riskErrorOf('supervision.risk_rules_invalid')).toBe('rules_invalid')
  })

  it('falls back to failed', () => {
    expect(riskErrorOf('supervision.risk_month_invalid')).toBe('failed')
    expect(riskErrorOf('something_else')).toBe('failed')
    expect(riskErrorOf(undefined)).toBe('failed')
  })
})

describe('shiftRiskMonth', () => {
  it('moves across a year boundary both ways', () => {
    expect(shiftRiskMonth('2026-01', -1)).toBe('2025-12')
    expect(shiftRiskMonth('2025-12', 1)).toBe('2026-01')
    expect(shiftRiskMonth('2026-11', 1)).toBe('2026-12')
    expect(shiftRiskMonth('2026-11', -13)).toBe('2025-10')
  })
})
