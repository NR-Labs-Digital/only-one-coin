// Client-safe: the same-origin `/api/v1` proxy, never the database (CLAUDE.md §8).

export type OwnSupervisionReportFailure = 'unavailable' | 'generic'

/**
 * Downloads one of the teacher's sent supervision reports (OOC-178) and saves
 * it under the name the API gives. Every download is audited, so it is asked
 * for on the click, never prefetched.
 */
export async function downloadOwnSupervisionReport(
  reportId: string,
): Promise<{ ok: true } | { ok: false; failure: OwnSupervisionReportFailure }> {
  try {
    const response = await fetch(`/api/v1/teaching/supervision-reports/${encodeURIComponent(reportId)}/pdf`)
    if (!response.ok) return { ok: false, failure: response.status === 503 ? 'unavailable' : 'generic' }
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
    return { ok: false, failure: 'generic' }
  }
}
