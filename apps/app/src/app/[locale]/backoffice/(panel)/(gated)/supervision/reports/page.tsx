import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { Link } from '@/i18n/navigation'
import { getStaffSession } from '@/lib/backoffice/session'
import { canExportSupervision, canManageSupervisionReports, canManageTeachers } from '@/lib/backoffice/permissions'
import { getSupervisionReports } from '@/lib/backoffice/supervision-reports'
import { shiftRiskMonth } from '@/lib/backoffice/supervision-risk-shared'
import { limaDayOf } from '@/lib/backoffice/supervision-form'
import { formatMonthLong, type Locale } from '@/lib/format'
import { Card, EmptyState, PageHeader } from '@/components/backoffice/ui'
import { BoIcon } from '@/components/backoffice/icons'
import { HelpHint } from '@/components/backoffice/help-hint'
import { SupervisionTabs } from '../supervision-tabs'
import { SupervisionExportButton } from '../export-button'
import { GenerateReportsButton, ReportsTable, SendReportsControls } from './reports-table'

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/
const BASE = '/backoffice/supervision/reports'
const navLinkClass =
  'inline-flex min-h-tap min-w-tap items-center justify-center rounded-lg border border-line bg-white text-muted-foreground transition hover:text-ink'

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

/**
 * The monthly teacher reports (OOC-174): every teacher with a supervision
 * with written feedback in the class's month, or a report already made.
 * Generating freezes version 1 for whom has none; *Rehacer* freezes the next
 * version of one; *Descargar* prints the current one. `supervision.reports`.
 * Opens on the previous month in Lima, the first one that can be generated.
 */
export default async function SupervisionReportsPage({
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
  if (!canManageSupervisionReports(staff)) notFound()

  const query = await searchParams
  const raw = one(query.month) ?? ''
  const currentMonth = limaDayOf(new Date()).slice(0, 7)
  const month = MONTH.test(raw) && raw <= currentMonth ? raw : shiftRiskMonth(currentMonth, -1)
  const view = await getSupervisionReports(month)
  const previous = shiftRiskMonth(month, -1)
  const next = shiftRiskMonth(month, 1)
  const monthLabel = formatMonthLong(month, locale as Locale)
  const missing = view?.rows.filter((row) => row.report === null && row.qualified > 0).length ?? 0

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('supervision.title')}
        actions={<HelpHint what={t('help.supervision_reports_what')} how={t('help.supervision_reports_how')} />}
      />
      <SupervisionTabs />

      <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
        <nav className="flex items-center gap-2" aria-label={t('supervision.reports.title')}>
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
        {view &&
          (view.canGenerate ? (
            <span className="flex flex-wrap items-start justify-end gap-2">
              {missing > 0 && <GenerateReportsButton month={month} missing={missing} />}
              {view.canSend && <SendReportsControls month={month} rows={view.rows} />}
            </span>
          ) : (
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
              {t('supervision.reports.month_open')}
              <HelpHint what={t('help.supervision_reports_month_open_what')} />
            </span>
          ))}
        {/* Every send attempt of the month, by teacher (OOC-179). */}
        {view && view.rows.length > 0 && canExportSupervision(staff) && (
          <SupervisionExportButton
            view="report_sends"
            query={{ month }}
            fileName={t('supervision.export.file_report_sends', { month })}
          />
        )}
      </Card>

      {view === null ? (
        <Card className="p-4">
          <EmptyState icon="alert" title={t('supervision.reports.load_error')} body={t('supervision.pyramid.load_error_body')} />
        </Card>
      ) : view.rows.length === 0 ? (
        <Card className="p-4">
          <EmptyState icon="check" title={t('supervision.reports.empty_title')} body={t('supervision.reports.empty_body')} />
        </Card>
      ) : (
        <ReportsTable month={month} rows={view.rows} canSend={view.canSend && view.canGenerate} canOpenTeacher={canManageTeachers(staff)} />
      )}
    </div>
  )
}
