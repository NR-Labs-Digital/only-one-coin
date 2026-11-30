import { redirect } from '@/i18n/navigation'

/**
 * The review queue's old address. Since 30/11/2026 the queue is the open tab
 * of Payments itself, so this only forwards — keeping the search, order, page
 * and `?receipt=` of links already sent around (bookmarks, chat messages).
 */
export default async function PaymentsReviewRedirect({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { locale } = await params
  const raw = await searchParams
  const search = new URLSearchParams()
  for (const key of ['q', 'sort', 'page', 'receipt']) {
    const value = raw[key]
    const first = Array.isArray(value) ? value[0] : value
    if (first) search.set(key, first)
  }
  const suffix = search.toString()
  redirect({ href: suffix ? `/backoffice/payments?${suffix}` : '/backoffice/payments', locale })
}
