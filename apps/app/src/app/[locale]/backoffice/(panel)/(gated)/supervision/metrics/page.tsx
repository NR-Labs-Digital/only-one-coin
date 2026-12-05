import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { Link } from '@/i18n/navigation'
import { getStaffSession } from '@/lib/backoffice/session'
import { canEditAllSupervisions, canRecordSupervision, canViewSupervisionMetrics } from '@/lib/backoffice/permissions'
import { getMetricsMonth, getMonthAnalysis, getMyMetrics, getSurveyMetrics } from '@/lib/backoffice/supervision-metrics'
import { getRiskMonth, shiftRiskMonth } from '@/lib/backoffice/supervision-risk'
import { limaDayOf } from '@/lib/backoffice/supervision-form'
import { formatMonthLong, type Locale } from '@/lib/format'
import { Card, EmptyState, PageHeader } from '@/components/backoffice/ui'
import { BoIcon } from '@/components/backoffice/icons'
import { HelpHint } from '@/components/backoffice/help-hint'
import { SupervisionTabs } from '../supervision-tabs'
import { MetricsPanel } from './metrics-panel'
import { MyNumbers } from './my-numbers'
import { SurveyBlock } from './survey-block'

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/
const BASE = '/backoffice/supervision/metrics'
const navLinkClass =
  'inline-flex min-h-tap min-w-tap items-center justify-center rounded-lg border border-line bg-white text-muted-foreground transition hover:text-ink'

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

/**
 * The supervision metrics (OOC-175), month by month — the class's month, as
 * the pyramid. `supervision.metrics` reads the whole panel; a supervisor with
 * only `supervision.record_own` reads *Mis números*, her own count. The month
 * defaults to the previous one in Lima and never goes past the current one.
 */
export default async function SupervisionMetricsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('bo')
  const staff = await getStaffSession()
  const full = canViewSupervisionMetrics(staff)
  if (!full && !canRecordSupervision(staff)) notFound()

  const query = await searchParams
  const raw = one(query.month) ?? ''
  const currentMonth = limaDayOf(new Date()).slice(0, 7)
  const month = MONTH.test(raw) && raw <= currentMonth ? raw : shiftRiskMonth(currentMonth, -1)
  const previous = shiftRiskMonth(month, -1)
  const next = shiftRiskMonth(month, 1)
  const monthLabel = formatMonthLong(month, locale as Locale)

  const [metrics, risk, analysis, mine, survey] = full
    ? await Promise.all([getMetricsMonth(month), getRiskMonth(month), getMonthAnalysis(month), Promise.resolve(null), getSurveyMetrics(month)])
    : await Promise.all([Promise.resolve(null), Promise.resolve(null), Promise.resolve(null), getMyMetrics(month), Promise.resolve(null)])
  const loaded = full ? metrics !== null : mine !== null

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('supervision.title')}
        actions={<HelpHint what={t('help.supervision_metrics_what')} how={t('help.supervision_metrics_how')} />}
      />
      <SupervisionTabs />

      <Card className="flex flex-wrap items-center gap-3 p-4">
        <nav className="flex items-center gap-2" aria-label={t('supervision.metrics.title')}>
          <Link href={`${BASE}?month=${previous}`} aria-label={t('supervision.pyramid.month_prev')} className={navLinkClass}>
            <BoIcon name="chevron-left" size={16} />
          </Link>
          <h2 className="min-w-40 text-center text-base font-semibold text-ink first-letter:uppercase">{monthLabel}</h2>
          {next <= currentMonth ? (
            <Link href={`${BASE}?month=${next}`} aria-label={t('supervision.pyramid.month_next')} className={navLinkClass}>
              <BoIcon name="chevron-right" size={16} />
            </Link>
          ) : (
            <span aria-disabled="true" aria-label={t('supervision.pyramid.month_next')} className={`${navLinkClass} opacity-40`}>
              <BoIcon name="chevron-right" size={16} />
            </span>
          )}
        </nav>
        <span className="flex min-w-60 flex-1 items-center gap-1.5 text-sm text-muted-foreground">
          {t('supervision.metrics.month_note')}
          <HelpHint what={t('help.supervision_metrics_month_what')} />
        </span>
      </Card>

      {!loaded ? (
        <Card className="p-4">
          <EmptyState icon="alert" title={t('supervision.metrics.load_error')} body={t('supervision.pyramid.load_error_body')} />
        </Card>
      ) : metrics ? (
        <>
          <MetricsPanel
            key={month}
            metrics={metrics}
            risk={risk}
            analysis={analysis}
            canEditAnalysis={canEditAllSupervisions(staff)}
          />
          {/* The students' survey (OOC-165): its own section, never the pyramid's. */}
          <SurveyBlock survey={survey} locale={locale as Locale} />
        </>
      ) : mine ? (
        <MyNumbers key={month} mine={mine} />
      ) : null}
    </div>
  )
}
