import { getTranslations } from 'next-intl/server'
import { SectionTabs } from '@/components/backoffice/section-tabs'
import { getStaffSession } from '@/lib/backoffice/session'
import { canReadGrades } from '@/lib/backoffice/permissions'

/**
 * The Académico section's tabs: class groups, the ones still waiting for a
 * teacher (OOC-97), the grade registers (OOC-180, only for who reads grades),
 * the teachers' calendar (OOC-99), courses and the language list the courses
 * are filed under (OOC-128). One copy, so the pages never disagree on the
 * strip.
 *
 * No tab carries a count (30/11/2026): the pending and in-review numbers live
 * on the screens themselves, not on the strip.
 */
export async function AcademicTabs() {
  const t = await getTranslations('bo')
  const staff = await getStaffSession()
  const readsGrades = canReadGrades(staff)
  return (
    <SectionTabs
      tabs={[
        { href: '/backoffice/class-groups', label: t('class_groups.title') },
        { href: '/backoffice/pending-class-groups', label: t('class_groups.pending_tab') },
        ...(readsGrades
          ? [{ href: '/backoffice/grade-registers', label: t('grade_register.tab') }]
          : []),
        { href: '/backoffice/teacher-calendar', label: t('teacher_calendar.tab') },
        { href: '/backoffice/courses', label: t('courses.title') },
        { href: '/backoffice/languages', label: t('languages.title') },
      ]}
    />
  )
}
