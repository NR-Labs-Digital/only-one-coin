import type { ReactNode } from 'react'
import { requireFeature } from '@/lib/feature-flags/server'

/** With `backoffice.classroom_accounts` off the screen answers 404 (CLAUDE.md §5). */
export default async function ClassroomAccountsLayout({ children }: { children: ReactNode }) {
  await requireFeature('backoffice.classroom_accounts')
  return <>{children}</>
}
