import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { getStaffSession } from '@/lib/backoffice/session'
import { canConfigureSupervision, canManageSupervisionReports, canViewSupervisionMetrics } from '@/lib/backoffice/permissions'
import { getSupervisionBlocks } from '@/lib/backoffice/supervision'
import { listIncidentTypes } from '@/lib/backoffice/supervision-incidents'
import { getRiskRules } from '@/lib/backoffice/supervision-risk'
import { getMetricsSettings, getSurveySettings } from '@/lib/backoffice/supervision-metrics'
import { listReportTopics } from '@/lib/backoffice/supervision-reports'
import { Card, EmptyState, PageHeader } from '@/components/backoffice/ui'
import { SupervisionTabs } from '../supervision-tabs'
import { BlocksEditor } from './blocks-editor'
import { IncidentTypesEditor } from './incident-types-editor'
import { RiskRulesEditor } from './risk-rules-editor'
import { ReportTopicsEditor } from './report-topics-editor'
import { InstitutionalPercentEditor } from './institutional-percent-editor'
import { SurveySettingsEditor } from './survey-settings-editor'

/**
 * The supervision settings, for who holds `supervision.configure`: the time
 * blocks of the agenda (OOC-172), the incident types (OOC-173) and the risk
 * pyramid rules (OOC-214). The rules are read by a route that needs
 * `supervision.metrics` (RouteBuilder takes one permission), so the block is
 * shown only to who also holds it — absent, never a load error, otherwise.
 * The students' survey (OOC-165) is read the same way. The teacher report
 * topics (OOC-174) follow the same rule with
 * `supervision.reports`, the permission their list route reads with. The
 * metrics panel's institutional percent (OOC-175) sits with the pyramid rules,
 * read by `supervision.metrics` the same way.
 */
export default async function SupervisionSettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('bo')
  const staff = await getStaffSession()
  if (!canConfigureSupervision(staff)) notFound()

  const showRiskRules = canViewSupervisionMetrics(staff)
  const showReportTopics = canManageSupervisionReports(staff)
  const [blocks, types, risk, topics, metricsSettings, surveySettings] = await Promise.all([
    getSupervisionBlocks(),
    listIncidentTypes(),
    showRiskRules ? getRiskRules() : Promise.resolve(null),
    showReportTopics ? listReportTopics() : Promise.resolve(null),
    showRiskRules ? getMetricsSettings() : Promise.resolve(null),
    showRiskRules ? getSurveySettings() : Promise.resolve(null),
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
      {!showRiskRules ? null : metricsSettings === null ? (
        <Card className="p-4">
          <EmptyState icon="alert" title={t('supervision.metrics_settings.load_error')} body={t('supervision.pyramid.load_error_body')} />
        </Card>
      ) : (
        <InstitutionalPercentEditor initial={metricsSettings} />
      )}
      {!showRiskRules ? null : surveySettings === null ? (
        <Card className="p-4">
          <EmptyState icon="alert" title={t('supervision.survey_settings.load_error')} body={t('supervision.pyramid.load_error_body')} />
        </Card>
      ) : (
        <SurveySettingsEditor initial={surveySettings} />
      )}
      {!showReportTopics ? null : topics === null ? (
        <Card className="p-4">
          <EmptyState icon="alert" title={t('supervision.report_topics.load_error')} body={t('supervision.pyramid.load_error_body')} />
        </Card>
      ) : (
        <ReportTopicsEditor initial={topics} />
      )}
    </div>
  )
}
