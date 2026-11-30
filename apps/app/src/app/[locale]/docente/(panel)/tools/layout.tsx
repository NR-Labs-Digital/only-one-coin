import type { ReactNode } from 'react'
import { requireFeature } from '@/lib/feature-flags/server'

/** Section gate: with `teacher.class_tools` off the class tools answer 404 (CLAUDE.md §5). */
export default async function TeacherClassToolsLayout({ children }: { children: ReactNode }) {
  await requireFeature('teacher.class_tools')
  return <>{children}</>
}
