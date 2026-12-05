import { describe, expect, it } from 'vitest'
import {
  incidentsCsv,
  limaToday,
  reportSendsCsv,
  riskCsv,
  supervisionExportCsv,
  supervisionsCsv,
  type RiskExportRow,
  type SupervisionExportLabels,
  type SupervisionExportRow,
} from './supervision-export'

/** Keys echo back, with their values, so each cell says what it was asked. */
const labels: SupervisionExportLabels = {
  t: (key, values) => (values ? `${key}(${Object.values(values).join('|')})` : key),
  schedule: (slots) => slots.map((slot) => slot.weekday).join('+'),
}

const lines = (csv: string) => csv.replace(/^﻿/, '').trimEnd().split('\r\n')

const supervision = (overrides: Partial<SupervisionExportRow> = {}): SupervisionExportRow => ({
  sessionDate: '2026-11-20',
  sessionNumber: 3,
  teacherName: 'Ana',
  courseName: 'Inglés',
  classGroupCode: 'A-00042',
  module: 2,
  fullCourse: false,
  slots: [],
  supervisorName: 'Sofía',
  formVersion: '2027',
  criteria: [
    { key: 'A1', label: 'Puntualidad' },
    { key: 'A2', label: 'Claridad' },
  ],
  scores: { A1: 5, A2: 4 },
  studentsConnected: 12,
  classroomCount: 1,
  deviceIssues: ['audio', 'camera'],
  arrival: 'on_time',
  requiresFollowUp: true,
  positiveNotes: '=HYPERLINK("x")',
  improvementNotes: null,
  createdAt: '2026-11-20T20:00:00.000Z',
  ...overrides,
})

describe('supervisionsCsv', () => {
  it('writes a BOM, one column per criterion and the labels from the locale', () => {
    const csv = supervisionsCsv([supervision()], labels)
    expect(csv.startsWith('﻿')).toBe(true)
    const [header, row] = lines(csv)
    expect(header).toContain('supervision.export.col.criterion(A1|Puntualidad)')
    expect(header).toContain('supervision.export.col.criterion(A2|Claridad)')
    expect(row).toContain('supervision.module_n(2)')
    expect(row).toContain('supervision.device.audio; supervision.device.camera')
    expect(row).toContain('supervision.arrival.on_time')
    expect(row).toContain('supervision.yes')
    expect(row).toContain(',5,4,')
  })

  it('neutralizes a formula typed in the feedback', () => {
    const [, row] = lines(supervisionsCsv([supervision()], labels))
    expect(row).toContain(`"'=HYPERLINK(""x"")"`)
  })

  it('joins the criteria of several versions and leaves a criterion a row did not have empty', () => {
    const older = supervision({ formVersion: '2026', criteria: [{ key: 'A1', label: 'Puntualidad' }], scores: { A1: 3 } })
    const newer = supervision({
      criteria: [
        { key: 'A1', label: 'Puntualidad' },
        { key: 'B1', label: 'Dinámica' },
      ],
      scores: { A1: 4, B1: 5 },
    })
    const [header, first, second] = lines(supervisionsCsv([older, newer], labels))
    const columns = header!.split(',')
    const a1 = columns.indexOf('supervision.export.col.criterion(A1|Puntualidad)')
    const b1 = columns.indexOf('supervision.export.col.criterion(B1|Dinámica)')
    expect(b1).toBe(a1 + 1)
    expect(first!.split(',')[b1]).toBe('')
    expect(second!.split(',')[b1]).toBe('5')
  })

  it('names a full-course class and writes only the header when nothing matched', () => {
    const [, row] = lines(supervisionsCsv([supervision({ module: null, fullCourse: true })], labels))
    expect(row).toContain('supervision.full_course')
    expect(lines(supervisionsCsv([], labels))).toHaveLength(1)
  })
})

describe('the other views', () => {
  it('writes incidents with GRAVE as yes or no', () => {
    const [, row] = lines(
      incidentsCsv(
        [
          {
            incidentDate: '2026-11-21',
            teacherName: 'Ana',
            typeName: 'Otro',
            points: 2,
            grave: false,
            description: '-no llegó',
            recordedByName: null,
            createdAt: '2026-11-21T20:00:00.000Z',
          },
        ],
        labels,
      ),
    )
    expect(row).toMatch(/^2026-11-21,Ana,Otro,2,supervision\.no,'-no llegó,,/)
  })

  it('writes report sends with the delivery in words', () => {
    const [, row] = lines(
      reportSendsCsv(
        [{ teacherName: 'Ana', version: 2, attempt: 1, sentAt: '2026-12-02T15:00:00.000Z', sentByName: 'Sofía', delivery: 'bounced' }],
        labels,
      ),
    )
    expect(row).toMatch(/^Ana,2,1,.*,Sofía,supervision\.reports\.delivery\.bounced$/)
  })

  it('writes the pyramid with the average rounded down to hundredths and the provisional previous level', () => {
    const risk: RiskExportRow = {
      month: '2026-11',
      teacherName: 'Ana',
      supervisionCount: 3,
      scoreSum: 146,
      scoreCount: 30,
      supervisionPoints: 2,
      incidentPoints: 3,
      totalPoints: 5,
      grave: false,
      trend: 'improved',
      autoLevel: 'low',
      adjustedLevel: null,
      adjustmentReason: null,
      finalLevel: 'low',
      previousLevel: 'medium',
      previousProvisional: true,
    }
    const [, row] = lines(riskCsv([risk], labels))
    expect(row).toBe(
      '2026-11,Ana,3,4.86,2,3,5,supervision.no,supervision.export.trend.improved,supervision.export.level.low,,,supervision.export.level.low,supervision.export.previous_provisional(supervision.export.level.medium)',
    )
  })

  it('reads the API NDJSON for the view', () => {
    const ndjson = `${JSON.stringify({ teacherName: 'Ana', version: 1, attempt: 1, sentAt: '2026-12-02T15:00:00.000Z', sentByName: null, delivery: 'sent' })}\n\n`
    expect(lines(supervisionExportCsv('report_sends', ndjson, labels))).toHaveLength(2)
  })

  it('names files by the day in Lima', () => {
    expect(limaToday(new Date('2026-12-06T03:00:00.000Z'))).toBe('2026-12-05')
  })
})
