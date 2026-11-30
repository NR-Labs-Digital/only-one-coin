import { getTranslations, setRequestLocale } from 'next-intl/server'
import { getPortalView } from '@/lib/portal/session'
import { PageHeader } from '@/components/portal/ui'
import {
  RequestsView,
  type ProcedureView,
  type RequestView,
  type UpcomingProcedure,
} from './requests-view'

/**
 * Solicitudes — every procedure the student asks the institution for, on a
 * screen of its own. It lived at the bottom of Documentos; a request is
 * something the student does, a document is something they keep, and the
 * two answered different visits.
 *
 * What the API prices is real (today the constancia, OOC-83). Freezing and
 * transferring the enrollment are announced, padlocked, until their rules are
 * closed (CLAUDE.md §1) — the team still does both from the panel.
 */
export default async function RequestsPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('portal')

  const { procedures, requests } = await getPortalView()

  const procedureViews: ProcedureView[] = procedures.map((p) => ({
    type: p.type,
    priceCents: p.priceCents,
    currency: p.currency,
    eligible: p.eligible,
  }))

  const requestViews: RequestView[] = requests.map((r) => ({
    id: r.id,
    type: r.type,
    status: r.status,
    courseName: r.courseName,
    createdAt: r.createdAt,
    priceCents: r.priceCents,
    currency: r.currency,
    resultUrl: r.resultUrl,
  }))

  /* A procedure the API already prices is offered for real, never also as
     "coming soon". */
  const offered = new Set<string>(procedures.map((p) => p.type))
  const upcoming = (['enrollment_freeze', 'enrollment_transfer'] as const).filter(
    (kind): kind is UpcomingProcedure => !offered.has(kind),
  )

  return (
    <div>
      <PageHeader title={t('requests.page_title')} subtitle={t('requests.page_subtitle')} />
      <RequestsView
        procedures={procedureViews}
        initialRequests={requestViews}
        upcoming={upcoming}
      />
    </div>
  )
}
