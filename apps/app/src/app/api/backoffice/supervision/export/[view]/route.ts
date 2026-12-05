import { hasLocale } from 'next-intl'
import { getTranslations } from 'next-intl/server'
import type { NextRequest } from 'next/server'
import { routing } from '@/i18n/routing'
import { apiFetch } from '@/lib/backoffice/api-client'
import { slotsLabel } from '@/lib/backoffice/schedule'
import { isSupervisionExportView, supervisionExportCsv, type SupervisionExportView } from '@/lib/backoffice/supervision-export'
import { isFeatureEnabled } from '@/lib/feature-flags/server'

/** Where each view lives on the API, and the filters it takes. */
const UPSTREAM: Record<SupervisionExportView, { path: string; filters: readonly string[] }> = {
  supervisions: { path: '/api/v1/supervisions/export', filters: ['month', 'teacherId', 'supervisorUserId'] },
  incidents: { path: '/api/v1/supervision/incidents/export', filters: ['month', 'teacherId', 'typeId', 'recordedByUserId'] },
  report_sends: { path: '/api/v1/supervision/reports/sends/export', filters: ['month'] },
  risk: { path: '/api/v1/supervision/risk/export', filters: ['month'] },
}

/**
 * A supervision view as a CSV (OOC-179), for the *Exportar CSV* buttons.
 *
 * `apps/api` decides who may export which view, picks the rows (the screen's
 * filters, every page), writes the export to the audit log and rate-limits
 * it; this handler only writes the rows in the reader's language — same
 * split as the student and audit exports. A refusal keeps the API's status
 * and no body: the button reads 403 and 429 and says so.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ view: string }> }): Promise<Response> {
  /* The section's own gate: a route handler sits under no layout. */
  if (!(await isFeatureEnabled('backoffice.supervision'))) {
    return new Response(null, { status: 404 })
  }
  const { view } = await params
  if (!isSupervisionExportView(view)) return new Response(null, { status: 404 })

  const requested = request.nextUrl.searchParams.get('locale')
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale
  const upstreamSearch = new URLSearchParams()
  for (const key of UPSTREAM[view].filters) {
    const value = request.nextUrl.searchParams.get(key)
    if (value) upstreamSearch.set(key, value)
  }

  let upstream: Response
  try {
    upstream = await apiFetch(`${UPSTREAM[view].path}?${upstreamSearch}`)
  } catch {
    return new Response(null, { status: 502 })
  }
  if (!upstream.ok) return new Response(null, { status: upstream.status })

  const t = await getTranslations({ locale, namespace: 'bo' })
  const translate = (key: string, values?: Record<string, string | number>) =>
    (t as unknown as (key: string, values?: Record<string, string | number>) => string)(key, values)
  const csv = supervisionExportCsv(view, await upstream.text(), {
    t: translate,
    schedule: (slots) => slotsLabel(slots, translate),
  })

  return new Response(csv, {
    status: 200,
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'cache-control': 'no-store',
      'x-row-count': upstream.headers.get('x-row-count') ?? '',
    },
  })
}
