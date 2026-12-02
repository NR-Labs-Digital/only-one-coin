import { describe, expect, it } from 'vitest'
import { keywordsText, parseKeywordsInput, reportErrorOf, reportStateOf } from './supervision-reports-shared'

describe('supervision report helpers (OOC-174)', () => {
  it('reads the keywords typed as comma-separated text', () => {
    expect(parseKeywordsInput('puntual*, on time ,, tarde')).toEqual(['puntual*', 'on time', 'tarde'])
    expect(parseKeywordsInput('  ')).toEqual([])
    expect(parseKeywordsInput('voz, Voz,voz')).toEqual(['voz', 'Voz'])
  })

  it('writes the keywords back as text', () => {
    expect(keywordsText(['puntual*', 'on time'])).toBe('puntual*, on time')
  })

  it('names the state of a row', () => {
    expect(reportStateOf({ report: null, stale: false })).toBe('missing')
    expect(reportStateOf({ report: { version: 1, createdAt: '2026-12-01T00:00:00Z', createdByName: null }, stale: false })).toBe('generated')
    expect(reportStateOf({ report: { version: 2, createdAt: '2026-12-01T00:00:00Z', createdByName: null }, stale: true })).toBe('stale')
  })

  it('maps the API reasons to locale keys', () => {
    expect(reportErrorOf('supervision_report.month_open')).toBe('month_open')
    expect(reportErrorOf('supervision_report.empty')).toBe('empty')
    expect(reportErrorOf('supervision_report_topic.name_taken')).toBe('name_taken')
    expect(reportErrorOf('supervision_report_topic.last')).toBe('last_topic')
    expect(reportErrorOf('document.render_unavailable')).toBe('unavailable')
    expect(reportErrorOf(undefined)).toBe('failed')
  })
})
