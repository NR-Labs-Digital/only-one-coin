import type { ReactNode } from 'react'
import { requireFeature } from '@/lib/feature-flags/server'

/**
 * Section gate. With `backoffice.supervision` off the whole section answers
 * 404 — the list, the form and every supervision (CLAUDE.md §5).
 */
export default async function BoSupervisionLayout({ children }: { children: ReactNode }) {
  await requireFeature('backoffice.supervision')
  return <>{children}</>
}
