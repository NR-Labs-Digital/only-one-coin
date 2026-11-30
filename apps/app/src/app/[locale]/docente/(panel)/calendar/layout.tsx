import type { ReactNode } from 'react'
import { requireFeature } from '@/lib/feature-flags/server'

/** Section gate: with `teacher.agenda` off the calendar answers 404 (CLAUDE.md §5). The flag keeps its key: the panel's switch is stored by it. */
export default async function TeacherCalendarLayout({ children }: { children: ReactNode }) {
  await requireFeature('teacher.agenda')
  return <>{children}</>
}
