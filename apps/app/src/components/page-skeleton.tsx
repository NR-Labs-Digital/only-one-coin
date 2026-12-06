'use client'

import { useTranslations } from 'next-intl'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * What a screen shows the instant its menu item is clicked (OOC-223), inside
 * the shell: the sidebar and the header stay, and only the content area waits.
 * Each screen is rendered on the server on every visit, and without this a
 * click changed nothing on screen until the next one had arrived whole — the
 * panel read as frozen. A client component, so it renders at once as a
 * Suspense fallback; one shape for every screen (a title, a toolbar, a list),
 * close enough to all of them that nothing jumps when the real one lands.
 */
export function PageSkeleton() {
  const t = useTranslations('loading')

  return (
    <div role="status" aria-busy="true" aria-label={t('message')} className="flex flex-col gap-5">
      <Skeleton className="h-8 w-48 max-w-full" />
      <div className="flex flex-wrap gap-3">
        <Skeleton className="h-10 w-full max-w-sm" />
        <Skeleton className="h-10 w-28" />
      </div>
      <div className="flex flex-col gap-3 rounded-xl border border-line bg-white p-4">
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton key={index} className="h-9 w-full" />
        ))}
      </div>
    </div>
  )
}
