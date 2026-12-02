import { describe, expect, it } from 'vitest'
import {
  analysisBodyOf,
  averageOf,
  metricsErrorOf,
  moduleLabelOf,
  parseInstitutionalPercent,
  teacherShareOf,
  trendOf,
} from './supervision-metrics-shared'

describe('the supervision metrics helpers (OOC-175)', () => {
  it('averages a sum and a count, and has no average without scores', () => {
    expect(averageOf(37, 8)).toBe(4.625)
    expect(averageOf(0, 0)).toBeNull()
  })

  it('reads a share of the supervised teachers, and none with zero supervised', () => {
    expect(teacherShareOf(1, 10)).toBe(0.1)
    expect(teacherShareOf(3, 0)).toBeNull()
  })

  it('labels a module row', () => {
    expect(moduleLabelOf({ module: null, fullCourse: true })).toEqual({ kind: 'full_course' })
    expect(moduleLabelOf({ module: 2, fullCourse: false })).toEqual({ kind: 'module', n: 2 })
    expect(moduleLabelOf({ module: null, fullCourse: false })).toEqual({ kind: 'no_module' })
  })

  it('adds every supervisor up for the whole team, and reads one alone', () => {
    const trend = {
      months: ['2026-10', '2026-11'],
      supervisors: [
        { userId: 'a', name: 'Ana', totals: [3, 4], withFeedback: [2, 4] },
        { userId: 'b', name: null, totals: [1, 0], withFeedback: [1, 0] },
      ],
    }
    expect(trendOf(trend, null)).toEqual({ totals: [4, 4], withFeedback: [3, 4] })
    expect(trendOf(trend, 'b')).toEqual({ totals: [1, 0], withFeedback: [1, 0] })
    expect(trendOf(trend, 'gone')).toEqual({ totals: [0, 0], withFeedback: [0, 0] })
  })

  it('sends a blank analysis field as null', () => {
    expect(
      analysisBodyOf({ mainMessage: '  Bien  ', conclusions: '', problems: '   ', actions: 'A', decisions: '' }),
    ).toEqual({ mainMessage: 'Bien', conclusions: null, problems: null, actions: 'A', decisions: null })
  })

  it('takes the institutional percent from 1 to 100, digits only', () => {
    expect(parseInstitutionalPercent('10')).toBe(10)
    expect(parseInstitutionalPercent(' 100 ')).toBe(100)
    expect(parseInstitutionalPercent('0')).toBeNull()
    expect(parseInstitutionalPercent('101')).toBeNull()
    expect(parseInstitutionalPercent('9,5')).toBeNull()
    expect(parseInstitutionalPercent('')).toBeNull()
  })

  it('maps the API reasons', () => {
    expect(metricsErrorOf('supervision.metrics_month_invalid')).toBe('month_invalid')
    expect(metricsErrorOf('supervision.metrics_settings_invalid')).toBe('settings_invalid')
    expect(metricsErrorOf('supervision.metrics_analysis_invalid')).toBe('analysis_invalid')
    expect(metricsErrorOf(undefined)).toBe('failed')
  })
})
