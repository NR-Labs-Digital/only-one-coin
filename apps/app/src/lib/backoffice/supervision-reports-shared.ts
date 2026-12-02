/**
 * The monthly teacher reports (OOC-174): the types the server reads, the
 * client writes and the screens share. Client-safe — no request, no
 * `next/headers`. Mirrors the API's response shapes. Topic names and
 * keywords are the coordination's own words: data, not locale strings.
 */

export interface SupervisionReportRowView {
  teacherId: string
  teacherName: string
  /** Supervisions that would make a card today. */
  qualified: number
  /** The current version; null before the month is generated. `createdAt` is ISO 8601, UTC. */
  report: { version: number; createdAt: string; createdByName: string | null } | null
  /** The report was built from other supervisions than today's. */
  stale: boolean
}

export interface SupervisionReportMonthView {
  month: string
  /** Only a month that has ended in Lima. */
  canGenerate: boolean
  rows: SupervisionReportRowView[]
}

export interface ReportTopicItem {
  id: string
  name: string
  keywords: string[]
  position: number
}

export type ReportTopicBody = Omit<ReportTopicItem, 'id'>

export type ReportState = 'missing' | 'generated' | 'stale'

export function reportStateOf(row: Pick<SupervisionReportRowView, 'report' | 'stale'>): ReportState {
  if (!row.report) return 'missing'
  return row.stale ? 'stale' : 'generated'
}

/** `puntual*, on time ,, tarde` → `['puntual*', 'on time', 'tarde']`: trimmed, empty and repeated ones out. */
export function parseKeywordsInput(text: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const part of text.split(',')) {
    const keyword = part.trim()
    if (keyword === '' || seen.has(keyword)) continue
    seen.add(keyword)
    out.push(keyword)
  }
  return out
}

export function keywordsText(keywords: string[]): string {
  return keywords.join(', ')
}

export type ReportErrorKey =
  | 'month_invalid'
  | 'month_open'
  | 'not_found'
  | 'empty'
  | 'topic_not_found'
  | 'name_taken'
  | 'last_topic'
  | 'field_invalid'
  | 'unavailable'
  | 'failed'

export function reportErrorOf(reason: string | undefined): ReportErrorKey {
  switch (reason) {
    case 'supervision_report.month_invalid':
      return 'month_invalid'
    case 'supervision_report.month_open':
      return 'month_open'
    case 'supervision_report.not_found':
      return 'not_found'
    case 'supervision_report.empty':
      return 'empty'
    case 'supervision_report_topic.not_found':
      return 'topic_not_found'
    case 'supervision_report_topic.name_taken':
      return 'name_taken'
    case 'supervision_report_topic.last':
      return 'last_topic'
    case 'supervision_report_topic.field_invalid':
      return 'field_invalid'
    case 'document.render_unavailable':
      return 'unavailable'
    default:
      return 'failed'
  }
}
