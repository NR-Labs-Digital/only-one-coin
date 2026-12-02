import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { getStaffSession } from '@/lib/backoffice/session'
import { canConfigureSupervision, canViewSupervisionMetrics } from '@/lib/backoffice/permissions'
import { getSupervisionBlocks } from '@/lib/backoffice/supervision'
import { listIncidentTypes } from '@/lib/backoffice/supervision-incidents'
import { getRiskRules } from '@/lib/backoffice/supervision-risk'
import { Card, EmptyState, PageHeader } from '@/components/backoffice/ui'
import { SupervisionTabs } from '../supervision-tabs'
import { BlocksEditor } from './blocks-editor'
import { IncidentTypesEditor } from './incident-types-editor'
import { RiskRulesEditor } from './risk-rules-editor'

/**
 * The supervision settings, for who holds `supervision.configure`: the time
 * blocks of the agenda (OOC-172), the incident types (OOC-173) and the risk
 * pyramid rules (OOC-214). The rules are read by a route that needs
 * `supervision.metrics` (RouteBuilder takes one permission), so the block is
 * shown only to who also holds it — absent, never a load error, otherwise.
 */
export default async function SupervisionSettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('bo')
  const staff = await getStaffSession()
  if (!canConfigureSupervision(staff)) notFound()

  const showRiskRules = canViewSupervisionMetrics(staff)
  const [blocks, types, risk] = await Promise.all([
    getSupervisionBlocks(),
    listIncidentTypes(),
    showRiskRules ? getRiskRules() : Promise.resolve(null),
  ])

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('supervision.title')} />
      <SupervisionTabs />
      {blocks === null ? (
        <Card className="p-4">
          <EmptyState icon="alert" title={t('supervision.settings.load_error')} body={t('class_groups.load_error_body')} />
        </Card>
      ) : (
        <BlocksEditor initial={blocks} />
      )}
      {types === null ? (
        <Card className="p-4">
          <EmptyState icon="alert" title={t('supervision.incident_types.load_error')} body={t('class_groups.load_error_body')} />
        </Card>
      ) : (
        <IncidentTypesEditor initial={types} />
      )}
      {!showRiskRules ? null : risk === null ? (
        <Card className="p-4">
          <EmptyState icon="alert" title={t('supervision.risk_rules.load_error')} body={t('supervision.pyramid.load_error_body')} />
        </Card>
      ) : (
        <RiskRulesEditor initial={risk.rules} criteria={risk.criteria} />
      )}
    </div>
  )
}
