// Client-safe: the same-origin `/api/v1` proxy, never the database (CLAUDE.md §8).
import { reportErrorOf, type ReportErrorKey, type ReportTopicBody } from './supervision-reports-shared'

/** The writes and the download of the monthly teacher reports (OOC-174). */
type Result<T = object> = ({ ok: true } & T) | { ok: false; error: ReportErrorKey }

async function send<T>(path: string, method: 'POST' | 'PUT' | 'DELETE', body: unknown, onOk: (r: Response) => Promise<T>): Promise<Result<T>> {
  try {
    const response = await fetch(`/api/v1/${path}`, {
      method,
      ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    })
    if (response.ok) return { ok: true, ...(await onOk(response)) }
    const failure = (await response.json().catch(() => null)) as { reason?: string } | null
    return { ok: false, error: reportErrorOf(failure?.reason) }
  } catch {
    return { ok: false, error: 'failed' }
  }
}

/** Freezes version 1 for every teacher of the month without a report. */
export function generateSupervisionReports(month: string): Promise<Result<{ created: number }>> {
  return send('supervision/reports/generate', 'POST', { month }, async (response) => {
    const body = (await response.json().catch(() => null)) as { created?: number } | null
    return { created: body?.created ?? 0 }
  })
}

/** Freezes the next version of one teacher's report from today's supervisions. */
export function regenerateSupervisionReport(teacherId: string, month: string): Promise<Result> {
  return send(
    `supervision/reports/${encodeURIComponent(teacherId)}/${encodeURIComponent(month)}/regenerate`,
    'POST',
    undefined,
    async () => ({}),
  )
}

/**
 * Downloads the PDF of the current version and saves it under the name the
 * API gives. Every download is audited, so it is asked for on the click,
 * never prefetched.
 */
export async function downloadSupervisionReport(teacherId: string, month: string): Promise<Result> {
  try {
    const response = await fetch(
      `/api/v1/supervision/reports/${encodeURIComponent(teacherId)}/${encodeURIComponent(month)}/pdf`,
    )
    if (!response.ok) {
      const failure = (await response.json().catch(() => null)) as { reason?: string } | null
      return { ok: false, error: reportErrorOf(failure?.reason) }
    }
    const disposition = response.headers.get('content-disposition') ?? ''
    const fileName = /filename="([^"]+)"/.exec(disposition)?.[1] ?? 'reporte-supervision.pdf'
    const url = URL.createObjectURL(await response.blob())
    const link = document.createElement('a')
    link.href = url
    link.download = fileName
    link.click()
    URL.revokeObjectURL(url)
    return { ok: true }
  } catch {
    return { ok: false, error: 'failed' }
  }
}

export function createReportTopic(body: ReportTopicBody): Promise<Result> {
  return send('supervision/report-topics', 'POST', body, async () => ({}))
}

export function updateReportTopic(id: string, body: ReportTopicBody): Promise<Result> {
  return send(`supervision/report-topics/${encodeURIComponent(id)}`, 'PUT', body, async () => ({}))
}

export function retireReportTopic(id: string): Promise<Result> {
  return send(`supervision/report-topics/${encodeURIComponent(id)}`, 'DELETE', undefined, async () => ({}))
}
