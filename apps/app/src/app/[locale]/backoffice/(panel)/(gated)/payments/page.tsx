import { getTranslations, setRequestLocale } from 'next-intl/server'
import {
  listPaymentReviewQueue,
  listPayments,
  parsePaymentLedgerQuery,
  parseReviewQueueQuery,
} from '@/lib/backoffice/payments'
import { reviewQueueSearchParams } from '@/lib/backoffice/payment-ledger-query'
import { redirect } from '@/i18n/navigation'
import { getStaffSession } from '@/lib/backoffice/session'
import { getPlatformSettings } from '@/lib/backoffice/platform-settings'
import { canBrowseStudents, canReviewPayments, canViewPayments } from '@/lib/backoffice/permissions'
import { EmptyState, PageHeader } from '@/components/backoffice/ui'
import { PaymentsView } from './payments-view'
import { ReviewQueueView } from './review/review-queue-view'

/**
 * Payments: one screen, cut by state (30/11/2026 — the ledger and the review
 * queue used to be two tabs showing the same open payments twice).
 *
 * - **Abiertos** (the default) is the review queue: every payment still owed
 *   a decision, oldest first (`GET /api/v1/payments/review`), each one opening
 *   the case next to its receipt image.
 * - **Resueltos** and **Todos** are the ledger (`GET /api/v1/payments`): what
 *   was decided, and everything.
 *
 * Search, filters and paging live in the URL and run in Postgres: this server
 * component reads them from `searchParams` and fetches exactly the page asked
 * for. The client components only rewrite the URL.
 *
 * `?receipt=` (open tab) names one payment to open on arrival — how the
 * ledger's payment dialog hands a case over, with a `q` that narrows the queue
 * to it (`reviewCaseSearchParams`). An id that is not on the loaded page just
 * opens the queue: a stale link is not an error page.
 *
 * Hiding a tab or a button is a screen convenience — the enforcing check is
 * the permission declared on the route in `apps/api` (CLAUDE.md §8).
 */
export default async function PaymentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('bo')

  const staff = await getStaffSession()

  if (!canViewPayments(staff)) {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader title={t('payments.title')} />
        {/* Money is not the teacher's half of the panel — they run a class
            group. The screen says so; the permission on the route in
            `apps/api` is what enforces it (CLAUDE.md §8). */}
        <EmptyState
          icon="shield"
          title={t('payments.locked_title')}
          body={t('payments.locked_body')}
        />
      </div>
    )
  }

  const raw = await searchParams
  const ledgerQuery = parsePaymentLedgerQuery(raw)

  if (ledgerQuery.state !== 'open') {
    /* A failure is shown as a failure: an empty ledger would read as "nothing
       was collected", which is the one thing this screen must never say by
       accident. */
    const ledger = await listPayments(ledgerQuery)
    return (
      <div className="flex flex-col gap-5">
        <PageHeader title={t('payments.title')} />
        {ledger ? (
          <PaymentsView ledger={ledger} query={ledgerQuery} canReview={canReviewPayments(staff)} />
        ) : (
          <EmptyState
            icon="alert"
            title={t('payments.load_error_title')}
            body={t('payments.load_error_body')}
          />
        )}
      </div>
    )
  }

  const query = parseReviewQueueQuery(raw)
  const receipt = Array.isArray(raw.receipt) ? raw.receipt[0] : raw.receipt
  const [queue, settings] = await Promise.all([listPaymentReviewQueue(query), getPlatformSettings()])

  /* A failure is shown as a failure: an empty queue would read as "nobody is
     waiting", which is exactly what a reviewer must never be told by accident. */
  if (!queue) {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader title={t('payments.title')} />
        <EmptyState
          icon="alert"
          title={t('review.load_error_title')}
          body={t('review.load_error_body')}
        />
      </div>
    )
  }

  /* Past the last page — the reader settled the only row on it, or followed an
     old link. The queue is not empty, so the page must not say it is: go to
     the last page that still has rows, keeping the search. */
  const lastPage = Math.max(1, Math.ceil(queue.total / queue.pageSize))
  // `lastPage < query.page` also keeps an inconsistent answer from looping.
  if (queue.items.length === 0 && queue.total > 0 && lastPage < query.page) {
    const search = reviewQueueSearchParams({ ...query, page: lastPage }).toString()
    redirect({
      href: search ? `/backoffice/payments?${search}` : '/backoffice/payments',
      locale,
    })
  }

  // The deadline colour is decided against the moment the page was rendered,
  // on the server: a clock read during the client render would disagree with
  // the server's HTML and break hydration.
  const renderedAt = Date.now()

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('payments.title')} />
      <ReviewQueueView
        items={queue.items}
        total={queue.total}
        pageSize={queue.pageSize}
        query={query}
        canReview={canReviewPayments(staff)}
        openReceiptId={receipt ?? null}
        renderedAt={renderedAt}
        // Settings that could not be read only lose the low-confidence flag;
        // the queue itself still works.
        lowConfidencePercent={settings?.ocrLowConfidencePercent ?? null}
        canOpenStudentFile={canBrowseStudents(staff)}
      />
    </div>
  )
}
