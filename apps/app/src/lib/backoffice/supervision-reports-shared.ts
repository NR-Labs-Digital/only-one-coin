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
  /** On the board; a teacher who left still gets the report (OOC-177). */
  active: boolean
  /** The file has a personal e-mail — the address itself never reaches the screen. */
  hasPersonalEmail: boolean
  send: {
    /** The newest attempt of the month, whatever version or address. `sentAt` is ISO 8601, UTC. */
    last: { version: number; attempt: number; sentAt: string; sentByName: string | null; delivery: ReportDelivery } | null
    /** `last` is of the current version and the file's current address. */
    sameAsCurrent: boolean
    /** The current version never went to the current address: the lot sends it. */
    neverSentCurrent: boolean
    /** The newest attempt of that pair did not arrive: *Reenviar*. */
    canRetry: boolean
  }
}

export interface SupervisionReportMonthView {
  month: string
  /** Only a month that has ended in Lima. */
  canGenerate: boolean
  rows: SupervisionReportRowView[]
  /** The session may send the reports by e-mail (`supervision.reports_send`). */
  canSend: boolean
}

/** What became of an e-mail attempt (OOC-177). */
export type ReportDelivery = 'queued' | 'sent' | 'delivered' | 'bounced' | 'blocked' | 'failed'

/**
 * Where a row's e-mail stands (OOC-177): no report or no address to send it
 * to; never sent; sent before a new version or before the address was
 * corrected (both go out again); or sent — the delivery says how it went.
 */
export type SendState = 'no_report' | 'without_email' | 'unsent' | 'new_version' | 'email_changed' | 'sent'

export function sendStateOf(row: SupervisionReportRowView): SendState {
  if (!row.report) return 'no_report'
  if (!row.hasPersonalEmail) return 'without_email'
  const last = row.send.last
  if (!last) return 'unsent'
  if (row.send.neverSentCurrent) return last.version !== row.report.version ? 'new_version' : 'email_changed'
  return 'sent'
}

/** A row the lot sends: a report and an address never sent together. */
export function isLotSendable(row: SupervisionReportRowView): boolean {
  return row.report !== null && row.hasPersonalEmail && row.send.neverSentCurrent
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
  | 'already_sent'
  | 'teacher_without_email'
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
    case 'supervision_report.already_sent':
      return 'already_sent'
    case 'supervision_report.teacher_without_email':
      return 'teacher_without_email'
    default:
      return 'failed'
  }
}
