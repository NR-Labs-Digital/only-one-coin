import type { ReactNode } from 'react'
import { requireFeature } from '@/lib/feature-flags/server'

/**
 * Section gate. With `portal.procedures` off the whole section answers 404 —
 * the gate lives on the layout, not on each page (CLAUDE.md §5).
 */
export default async function PortalRequestsLayout({ children }: { children: ReactNode }) {
  await requireFeature('portal.procedures')
  return <>{children}</>
}
