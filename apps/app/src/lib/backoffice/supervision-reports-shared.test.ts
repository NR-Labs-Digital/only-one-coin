import { describe, expect, it } from 'vitest'
import {
  keywordsText,
  parseKeywordsInput,
  reportErrorOf,
  reportStateOf,
  sendStateOf,
  type SupervisionReportRowView,
} from './supervision-reports-shared'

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

describe('send state of a row (OOC-177)', () => {
  const sent = { version: 1, attempt: 1, sentAt: '2026-12-02T15:00:00Z', sentByName: 'Rosa', delivery: 'delivered' as const }
  const row = (overrides: Partial<SupervisionReportRowView>): SupervisionReportRowView => ({
    teacherId: 't1',
    teacherName: 'Ana',
    qualified: 1,
    report: { version: 1, createdAt: '2026-12-01T00:00:00Z', createdByName: null },
    stale: false,
    active: true,
    hasPersonalEmail: true,
    send: { last: null, sameAsCurrent: false, neverSentCurrent: true, canRetry: false },
    ...overrides,
  })

  it('names each case', () => {
    expect(sendStateOf(row({ report: null }))).toBe('no_report')
    expect(sendStateOf(row({ hasPersonalEmail: false }))).toBe('without_email')
    expect(sendStateOf(row({}))).toBe('unsent')
    expect(
      sendStateOf(row({ report: { version: 2, createdAt: '2026-12-02T00:00:00Z', createdByName: null }, send: { last: sent, sameAsCurrent: false, neverSentCurrent: true, canRetry: false } })),
    ).toBe('new_version')
    expect(sendStateOf(row({ send: { last: sent, sameAsCurrent: false, neverSentCurrent: true, canRetry: false } }))).toBe('email_changed')
    expect(sendStateOf(row({ send: { last: sent, sameAsCurrent: true, neverSentCurrent: false, canRetry: false } }))).toBe('sent')
  })

  it('maps the send errors', () => {
    expect(reportErrorOf('supervision_report.already_sent')).toBe('already_sent')
    expect(reportErrorOf('supervision_report.teacher_without_email')).toBe('teacher_without_email')
  })
})
