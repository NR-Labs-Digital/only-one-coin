import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { Link } from '@/i18n/navigation'
import { getStaffSession } from '@/lib/backoffice/session'
import {
  canEditAllSupervisions,
  canExportSupervision,
  canViewAllSupervisions,
  canViewSupervisionMetrics,
} from '@/lib/backoffice/permissions'
import { getRiskMonth, RISK_LEVEL_TONE, RISK_LEVELS, shiftRiskMonth } from '@/lib/backoffice/supervision-risk'
import { limaDayOf } from '@/lib/backoffice/supervision-form'
import { formatDateTime, formatMonthLong, type Locale } from '@/lib/format'
import { Card, EmptyState, PageHeader, StatusBadge } from '@/components/backoffice/ui'
import { BoIcon } from '@/components/backoffice/icons'
import { HelpHint } from '@/components/backoffice/help-hint'
import { SupervisionTabs } from '../supervision-tabs'
import { SupervisionExportButton } from '../export-button'
import { RiskTable } from './risk-table'
import { CloseMonthButton } from './close-month-button'

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/
const BASE = '/backoffice/supervision/pyramid'
const navLinkClass =
  'inline-flex min-h-tap min-w-tap items-center justify-center rounded-lg border border-line bg-white text-muted-foreground transition hover:text-ink'

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

/**
 * The monthly risk pyramid (OOC-214): every teacher with a supervision or an
 * incident in the class's month, their points, trend and level, beside last
 * month's. An open month is computed on every read; a closed one reads what
 * the close saved. Adjusting and closing are `supervision.edit_all`; reading
 * is `supervision.metrics`. No `?month=` reads the API's default (the
 * previous month in Lima).
 */
export default async function SupervisionPyramidPage({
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
  if (!canViewSupervisionMetrics(staff)) notFound()

  const query = await searchParams
  const raw = one(query.month) ?? ''
  const requested = MONTH.test(raw) ? raw : undefined
  const currentMonth = limaDayOf(new Date()).slice(0, 7)
  const view = await getRiskMonth(requested)
  const month = view?.month ?? requested ?? shiftRiskMonth(currentMonth, -1)
  const previous = shiftRiskMonth(month, -1)
  const next = shiftRiskMonth(month, 1)
  const canEdit = canEditAllSupervisions(staff)
  const open = view !== null && view.closed === null
  const monthLabel = formatMonthLong(month, locale as Locale)

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('supervision.title')}
        actions={<HelpHint what={t('help.supervision_pyramid_what')} how={t('help.supervision_pyramid_how')} />}
      />
      <SupervisionTabs />

      <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
        <nav className="flex items-center gap-2" aria-label={t('supervision.pyramid.title')}>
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
        {view && (
          <span className="flex min-w-60 flex-1 flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            {view.closed ? (
              <>
                <StatusBadge tone="neutral" label={t('supervision.pyramid.closed_badge')} />
                <span>
                  {view.closed.closedByName
                    ? t('supervision.pyramid.closed_state', {
                        date: formatDateTime(view.closed.closedAt, locale as Locale),
                        name: view.closed.closedByName,
                      })
                    : t('supervision.pyramid.closed_state_anonymous', {
                        date: formatDateTime(view.closed.closedAt, locale as Locale),
                      })}
                </span>
              </>
            ) : (
              <span>{t('supervision.pyramid.open_state')}</span>
            )}
            <HelpHint what={t('help.supervision_pyramid_state_what')} how={t('help.supervision_pyramid_state_how')} />
          </span>
        )}
        {view && canEdit && open && month < currentMonth && (
          <CloseMonthButton month={month} monthLabel={monthLabel} teachers={view.rows.length} />
        )}
        {/* The month as the table shows it, one row per teacher (OOC-179). */}
        {view && view.rows.length > 0 && canExportSupervision(staff) && (
          <SupervisionExportButton view="risk" query={{ month }} fileName={t('supervision.export.file_risk', { month })} />
        )}
      </Card>

      {view === null ? (
        <Card className="p-4">
          <EmptyState icon="alert" title={t('supervision.pyramid.load_error')} body={t('supervision.pyramid.load_error_body')} />
        </Card>
      ) : (
        <>
          {view.closed && view.lateRecords > 0 && (
            <p
              role="status"
              className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-800"
            >
              <BoIcon name="alert" size={16} className="mt-0.5 shrink-0" />
              <span className="min-w-0 flex-1">{t('supervision.pyramid.late_records', { count: view.lateRecords })}</span>
              <HelpHint what={t('help.supervision_pyramid_late_what')} how={t('help.supervision_pyramid_late_how')} />
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {RISK_LEVELS.map((level) => (
              <StatusBadge
                key={level}
                tone={RISK_LEVEL_TONE[level]}
                dot={false}
                label={t('supervision.pyramid.count_badge', {
                  level: t(`supervision.pyramid.level.${level}`),
                  count: view.levelCounts[level],
                })}
              />
            ))}
            <HelpHint what={t('help.supervision_pyramid_counts_what')} />
          </div>

          {view.rows.length === 0 ? (
            <Card className="p-4">
              <EmptyState icon="check" title={t('supervision.pyramid.empty_title')} body={t('supervision.pyramid.empty_body')} />
            </Card>
          ) : (
            <RiskTable
              month={month}
              rows={view.rows}
              canAdjust={canEdit && open}
              incidentsHref={canViewAllSupervisions(staff) ? `/backoffice/supervision/incidents?tab=all&month=${month}` : null}
            />
          )}
        </>
      )}
    </div>
  )
}
