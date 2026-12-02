import { getTranslations } from 'next-intl/server'
import { SectionTabs } from '@/components/backoffice/section-tabs'
import { getStaffSession } from '@/lib/backoffice/session'
import {
  canAssignSupervision,
  canConfigureSupervision,
  canManageSupervisionReports,
  canRecordSupervision,
  canViewAllSupervisions,
  canViewSupervisionMetrics,
} from '@/lib/backoffice/permissions'

/**
 * The supervision section's tabs: *Hoy* (the day, OOC-172), *Historial*,
 * *Incidencias* (OOC-173), the metrics panel (OOC-175, also *Mis números* for
 * `supervision.record_own`), the risk pyramid (OOC-214), the teacher reports (OOC-174), the
 * assignment board (OOC-169) and the time blocks (OOC-172), each for who may
 * open it — the pyramid by `supervision.metrics` alone. With a single tab the strip is left out.
 */
export async function SupervisionTabs() {
  const t = await getTranslations('bo')
  const staff = await getStaffSession()
  const reads = canRecordSupervision(staff) || canViewAllSupervisions(staff)
  const tabs = [
    ...(reads
      ? [
          { href: '/backoffice/supervision', label: t('supervision.today.tab'), exact: true },
          { href: '/backoffice/supervision/history', label: t('supervision.history.tab') },
          { href: '/backoffice/supervision/incidents', label: t('supervision.incidents.tab') },
        ]
      : []),
    ...(canViewSupervisionMetrics(staff) || canRecordSupervision(staff)
      ? [{ href: '/backoffice/supervision/metrics', label: t('supervision.metrics.tab') }]
      : []),
    ...(canViewSupervisionMetrics(staff)
      ? [{ href: '/backoffice/supervision/pyramid', label: t('supervision.pyramid.tab') }]
      : []),
    ...(canManageSupervisionReports(staff)
      ? [{ href: '/backoffice/supervision/reports', label: t('supervision.reports.tab') }]
      : []),
    ...(canAssignSupervision(staff)
      ? [{ href: '/backoffice/supervision/assignments', label: t('supervision.assign.tab') }]
      : []),
    ...(canConfigureSupervision(staff)
      ? [{ href: '/backoffice/supervision/settings', label: t('supervision.settings.tab') }]
      : []),
  ]
  if (tabs.length < 2) return null
  return <SectionTabs tabs={tabs} />
}
