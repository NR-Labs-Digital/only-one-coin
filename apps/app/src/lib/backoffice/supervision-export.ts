import { CSV_BOM, csvLine } from './csv'
import { formatSpreadsheetDateTime } from '@/lib/format'
import type { WeeklySlotItem } from './types'
import type { ReportDelivery } from './supervision-reports-shared'
import type { RiskLevel, RiskTrend } from './supervision-risk-shared'
import type { SupervisionArrival, SupervisionDeviceIssue } from './supervision-shared'

/**
 * The supervision module as CSV files (OOC-179): the history, the incidents,
 * the month's report sends and the pyramid. `apps/api` picks the rows (the
 * screen's filters, every page), records the export in the audit log and
 * sends one row per line; this module writes them in the reader's language.
 * Every word comes from the locale (CLAUDE.md §4), every cell goes through
 * `csvCell` — feedback and incident text are typed by people (CLAUDE.md §8).
 *
 * The files are small (a month of a module), so each is written whole: the
 * history's criteria columns are the union of the versions its rows were
 * filled in with, known only once every row is read.
 */

export const SUPERVISION_EXPORT_VIEWS = ['supervisions', 'incidents', 'report_sends', 'risk'] as const
export type SupervisionExportView = (typeof SUPERVISION_EXPORT_VIEWS)[number]

export function isSupervisionExportView(value: string): value is SupervisionExportView {
  return (SUPERVISION_EXPORT_VIEWS as readonly string[]).includes(value)
}

type Translate = (key: string, values?: Record<string, string | number>) => string
type Cell = string | number | null

export interface SupervisionExportLabels {
  t: Translate
  /** The class's weekly schedule as one line. */
  schedule: (slots: WeeklySlotItem[]) => string
}

// Rows as the API sends them -----------------------------------------------------

export interface SupervisionExportRow {
  sessionDate: string
  sessionNumber: number
  teacherName: string
  courseName: string
  classGroupCode: string
  module: number | null
  fullCourse: boolean
  slots: WeeklySlotItem[]
  supervisorName: string | null
  formVersion: string
  /** The criteria of the version, in the form's order; the label is the client's Spanish text (data). */
  criteria: { key: string; label: string }[]
  scores: Record<string, number>
  studentsConnected: number
  classroomCount: number
  deviceIssues: SupervisionDeviceIssue[]
  arrival: SupervisionArrival
  requiresFollowUp: boolean
  positiveNotes: string | null
  improvementNotes: string | null
  createdAt: string
}

export interface IncidentExportRow {
  incidentDate: string
  teacherName: string
  typeName: string
  points: number
  grave: boolean
  description: string
  recordedByName: string | null
  createdAt: string
}

export interface ReportSendExportRow {
  teacherName: string
  version: number
  attempt: number
  sentAt: string
  sentByName: string | null
  delivery: ReportDelivery
}

export interface RiskExportRow {
  month: string
  teacherName: string
  supervisionCount: number
  scoreSum: number
  scoreCount: number
  supervisionPoints: number
  incidentPoints: number
  totalPoints: number
  grave: boolean
  trend: RiskTrend
  autoLevel: RiskLevel
  adjustedLevel: RiskLevel | null
  adjustmentReason: string | null
  finalLevel: RiskLevel
  previousLevel: RiskLevel | null
  previousProvisional: boolean
}

// Writers ------------------------------------------------------------------------

const yesNo = (t: Translate, value: boolean) => t(value ? 'supervision.yes' : 'supervision.no')

function moduleLabel(t: Translate, row: { module: number | null; fullCourse: boolean }): Cell {
  if (row.fullCourse) return t('supervision.full_course')
  return row.module === null ? null : t('supervision.module_n', { n: row.module })
}

const col = (t: Translate, key: string) => t(`supervision.export.col.${key}`)

function file(header: Cell[], lines: Cell[][]): string {
  return CSV_BOM + csvLine(header) + lines.map(csvLine).join('')
}

/** One column per criterion any row was rated against, in order of first appearance. */
function criteriaColumns(rows: SupervisionExportRow[]): { key: string; label: string }[] {
  const seen = new Map<string, string>()
  for (const row of rows) for (const criterion of row.criteria) if (!seen.has(criterion.key)) seen.set(criterion.key, criterion.label)
  return [...seen].map(([key, label]) => ({ key, label }))
}

export function supervisionsCsv(rows: SupervisionExportRow[], { t, schedule }: SupervisionExportLabels): string {
  const criteria = criteriaColumns(rows)
  const header = [
    ...['session_date', 'session_number', 'teacher', 'course', 'class_group', 'module', 'schedule', 'supervisor', 'form_version'].map(
      (key) => col(t, key),
    ),
    ...criteria.map((criterion) => t('supervision.export.col.criterion', { key: criterion.key, label: criterion.label })),
    ...[
      'students_connected',
      'classrooms',
      'device_issues',
      'arrival',
      'follow_up',
      'positive_notes',
      'improvement_notes',
      'recorded_at',
    ].map((key) => col(t, key)),
  ]
  const lines = rows.map((row) => [
    row.sessionDate,
    row.sessionNumber,
    row.teacherName,
    row.courseName,
    row.classGroupCode,
    moduleLabel(t, row),
    row.slots.length > 0 ? schedule(row.slots) : null,
    row.supervisorName,
    row.formVersion,
    ...criteria.map((criterion) => row.scores[criterion.key] ?? null),
    row.studentsConnected,
    row.classroomCount,
    row.deviceIssues.map((issue) => t(`supervision.device.${issue}`)).join('; ') || null,
    t(`supervision.arrival.${row.arrival}`),
    yesNo(t, row.requiresFollowUp),
    row.positiveNotes,
    row.improvementNotes,
    formatSpreadsheetDateTime(row.createdAt),
  ])
  return file(header, lines)
}

export function incidentsCsv(rows: IncidentExportRow[], { t }: SupervisionExportLabels): string {
  const header = ['incident_date', 'teacher', 'type', 'points', 'grave', 'description', 'recorded_by', 'recorded_at'].map((key) =>
    col(t, key),
  )
  const lines = rows.map((row) => [
    row.incidentDate,
    row.teacherName,
    row.typeName,
    row.points,
    yesNo(t, row.grave),
    row.description,
    row.recordedByName,
    formatSpreadsheetDateTime(row.createdAt),
  ])
  return file(header, lines)
}

export function reportSendsCsv(rows: ReportSendExportRow[], { t }: SupervisionExportLabels): string {
  const header = ['teacher', 'version', 'attempt', 'sent_at', 'sent_by', 'delivery'].map((key) => col(t, key))
  const lines = rows.map((row) => [
    row.teacherName,
    row.version,
    row.attempt,
    formatSpreadsheetDateTime(row.sentAt),
    row.sentByName,
    t(`supervision.reports.delivery.${row.delivery}`),
  ])
  return file(header, lines)
}

/** The average as the pyramid shows it: hundredths, rounded down; a number, not text. */
function average(row: RiskExportRow): number | null {
  return row.scoreCount > 0 ? Math.floor((100 * row.scoreSum) / row.scoreCount) / 100 : null
}

/** A level without its emoji badge: a spreadsheet filter wants the words. */
const levelText = (t: Translate, level: RiskLevel) => t(`supervision.export.level.${level}`)

export function riskCsv(rows: RiskExportRow[], { t }: SupervisionExportLabels): string {
  const header = [
    'month',
    'teacher',
    'supervisions',
    'average',
    'supervision_points',
    'incident_points',
    'total_points',
    'grave',
    'trend',
    'auto_level',
    'adjusted_level',
    'adjustment_reason',
    'final_level',
    'previous_level',
  ].map((key) => col(t, key))
  const lines = rows.map((row) => [
    row.month,
    row.teacherName,
    row.supervisionCount,
    average(row),
    row.supervisionPoints,
    row.incidentPoints,
    row.totalPoints,
    yesNo(t, row.grave),
    t(`supervision.export.trend.${row.trend}`),
    levelText(t, row.autoLevel),
    row.adjustedLevel ? levelText(t, row.adjustedLevel) : null,
    row.adjustmentReason,
    levelText(t, row.finalLevel),
    row.previousLevel
      ? row.previousProvisional
        ? t('supervision.export.previous_provisional', { level: levelText(t, row.previousLevel) })
        : levelText(t, row.previousLevel)
      : null,
  ])
  return file(header, lines)
}

/** The API's NDJSON, parsed. A blank line is skipped. */
export function parseNdjson<T>(text: string): T[] {
  return text
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as T)
}

/** The view's rows as the file the reader downloads. */
export function supervisionExportCsv(view: SupervisionExportView, ndjson: string, labels: SupervisionExportLabels): string {
  switch (view) {
    case 'supervisions':
      return supervisionsCsv(parseNdjson<SupervisionExportRow>(ndjson), labels)
    case 'incidents':
      return incidentsCsv(parseNdjson<IncidentExportRow>(ndjson), labels)
    case 'report_sends':
      return reportSendsCsv(parseNdjson<ReportSendExportRow>(ndjson), labels)
    case 'risk':
      return riskCsv(parseNdjson<RiskExportRow>(ndjson), labels)
  }
}

/** Today in Lima, `YYYY-MM-DD`: the name of a file not tied to a month. */
export function limaToday(now: Date = new Date()): string {
  return now.toLocaleDateString('en-CA', { timeZone: 'America/Lima' })
}
