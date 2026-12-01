import { getTranslations } from 'next-intl/server'
import { SectionTabs } from '@/components/backoffice/section-tabs'
import { getStaffSession } from '@/lib/backoffice/session'
import { canAssignSupervision, canRecordSupervision, canViewAllSupervisions } from '@/lib/backoffice/permissions'

/**
 * The supervision section's tabs: the supervisions and, for who assigns
 * (OOC-169), the assignment board. With a single tab the strip is left out.
 */
export async function SupervisionTabs() {
  const t = await getTranslations('bo')
  const staff = await getStaffSession()
  const tabs = [
    ...(canRecordSupervision(staff) || canViewAllSupervisions(staff)
      ? [{ href: '/backoffice/supervision', label: t('supervision.tab_supervisions'), exact: true }]
      : []),
    ...(canAssignSupervision(staff)
      ? [{ href: '/backoffice/supervision/assignments', label: t('supervision.assign.tab') }]
      : []),
  ]
  if (tabs.length < 2) return null
  return <SectionTabs tabs={tabs} />
}
