import { getTranslations } from 'next-intl/server'
import { formatDate, formatMonthLong, type Locale } from '@/lib/format'
import type { OwnSupervisionReport } from '@/lib/supervision-reports/own'
import { BoIcon } from '@/components/backoffice/icons'
import { HelpHint } from '@/components/backoffice/help-hint'
import { Card } from '@/components/backoffice/ui'
import { OwnSupervisionReportDownload } from './own-supervision-report-download'

/**
 * The teacher's monthly supervision reports (OOC-178): one per month, the
 * version the coordination sent them — the same PDF as the e-mail. Scoped by
 * the session in the API. Nothing sent yet, nothing shown; a failed read says so.
 */
export async function OwnSupervisionReports({
  reports,
  locale,
}: {
  reports: OwnSupervisionReport[] | null
  locale: Locale
}) {
  const t = await getTranslations('bo')

  if (reports === null) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <BoIcon name="alert" size={16} className="text-amber-700" />
        {t('own_supervision_report.load_error')}
      </p>
    )
  }
  if (reports.length === 0) return null

  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
          <BoIcon name="download" size={16} className="text-brand-blue" />
          {t('own_supervision_report.title')}
          <HelpHint what={t('help.supervision_report_own_what')} how={t('help.supervision_report_own_how')} />
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('own_supervision_report.subtitle')}</p>
      </div>
      <Card>
        <ul className="divide-y divide-line">
          {reports.map((report) => (
            <li key={report.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <span className="block font-semibold text-ink first-letter:uppercase">
                  {formatMonthLong(report.month, locale)}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {t('own_supervision_report.sent_on', { date: formatDate(report.sentAt, locale) })}
                </span>
              </div>
              <OwnSupervisionReportDownload reportId={report.id} />
            </li>
          ))}
        </ul>
      </Card>
    </section>
  )
}
