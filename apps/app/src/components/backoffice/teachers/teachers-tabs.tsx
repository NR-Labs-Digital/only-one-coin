import { getTranslations } from 'next-intl/server'
import { SectionTabs } from '@/components/backoffice/section-tabs'

/**
 * Docentes' two halves (OOC-221): the roster and the shared Classroom
 * accounts the teachers on it use. A tab, not a button in the header — the
 * accounts are part of looking after teachers, and a tab says the screen has
 * a second side without asking the person to find a link. Shown only when
 * the accounts are on and the person may see them.
 */
export async function TeachersTabs() {
  const t = await getTranslations('bo')
  return (
    <SectionTabs
      tabs={[
        { href: '/backoffice/teachers', label: t('teachers.tab_roster'), exact: true },
        { href: '/backoffice/teachers/classroom-accounts', label: t('classroom_accounts.tab') },
      ]}
    />
  )
}
