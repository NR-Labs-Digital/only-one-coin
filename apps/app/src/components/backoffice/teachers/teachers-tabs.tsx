import { getTranslations } from 'next-intl/server'
import { Link } from '@/i18n/navigation'
import { tabClass, tabStripClass } from '@/components/backoffice/tab-strip'

/**
 * Docentes' row of tabs as the Classroom accounts page draws it (OOC-222):
 * the roster's two tabs as links back to the list, and the accounts one lit.
 * The list draws the same row itself (`teachers-view.tsx`), so moving between
 * them never shows two rows of tabs.
 */
export async function TeachersTabs() {
  const t = await getTranslations('bo')
  return (
    <nav className={tabStripClass}>
      <Link href="/backoffice/teachers" className={tabClass(false)}>
        {t('teachers.tab_roster')}
      </Link>
      <Link href="/backoffice/teachers?status=inactive" className={tabClass(false)}>
        {t('teachers.tab_inactive')}
      </Link>
      <span aria-current="page" className={tabClass(true)}>
        {t('classroom_accounts.tab')}
      </span>
    </nav>
  )
}
