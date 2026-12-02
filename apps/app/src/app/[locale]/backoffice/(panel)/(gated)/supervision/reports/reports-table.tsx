'use client'

import { useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { useRouter } from '@/i18n/navigation'
import {
  downloadSupervisionReport,
  generateSupervisionReports,
  regenerateSupervisionReport,
} from '@/lib/backoffice/supervision-reports-client'
import {
  reportStateOf,
  type ReportErrorKey,
  type ReportState,
  type SupervisionReportRowView,
} from '@/lib/backoffice/supervision-reports-shared'
import { formatDateTime, type Locale } from '@/lib/format'
import { Card, StatusBadge, TableShell, tdClass, thClass, type Tone } from '@/components/backoffice/ui'
import { BoIcon } from '@/components/backoffice/icons'
import { HelpHint } from '@/components/backoffice/help-hint'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'

const STATE_TONE: Record<ReportState, Tone> = { missing: 'neutral', generated: 'success', stale: 'warning' }

const primaryClass =
  'inline-flex min-h-tap items-center justify-center gap-1.5 rounded-lg bg-brand-blue px-3.5 py-1.5 text-sm font-semibold text-white transition hover:bg-brand-blue-deep disabled:cursor-not-allowed disabled:opacity-60'
const secondaryClass =
  'inline-flex min-h-tap items-center justify-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-sm font-semibold text-ink transition hover:border-brand-blue disabled:cursor-not-allowed disabled:opacity-60'

function ErrorLine({ error }: { error: ReportErrorKey }) {
  const t = useTranslations('bo')
  return (
    <p role="alert" className="flex items-start gap-2 text-sm font-semibold text-danger">
      <BoIcon name="alert" size={16} className="mt-0.5 shrink-0" />
      {t(`supervision.reports.errors.${error}`)}
    </p>
  )
}

/** Freezes version 1 for every teacher of the month without a report; the others stay as they are. */
export function GenerateReportsButton({ month, missing }: { month: string; missing: number }) {
  const t = useTranslations('bo')
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<ReportErrorKey | null>(null)

  async function generate() {
    setPending(true)
    setError(null)
    try {
      const result = await generateSupervisionReports(month)
      if (!result.ok) {
        setError(result.error)
        return
      }
      router.refresh()
    } finally {
      setPending(false)
    }
  }

  return (
    <span className="flex flex-col items-end gap-1">
      <span className="flex items-center gap-1.5">
        <button type="button" onClick={() => void generate()} disabled={pending} className={primaryClass}>
          {pending && <BoIcon name="spinner" size={16} className="animate-spin" />}
          {t('supervision.reports.generate', { count: missing })}
        </button>
        <HelpHint what={t('help.supervision_reports_generate_what')} how={t('help.supervision_reports_generate_how')} />
      </span>
      {error && <ErrorLine error={error} />}
    </span>
  )
}

/**
 * The month's teachers (OOC-174): how many supervisions would make a card
 * today, the report's state and version, and the two actions. On a phone the
 * table stacks into cards (TableShell).
 */
export function ReportsTable({ month, rows }: { month: string; rows: SupervisionReportRowView[] }) {
  const t = useTranslations('bo')
  const columns = [
    { label: t('supervision.reports.col_teacher') },
    {
      label: t('supervision.reports.col_supervisions'),
      help: { what: t('help.supervision_reports_supervisions_what'), how: t('help.supervision_reports_supervisions_how') },
    },
    {
      label: t('supervision.reports.col_state'),
      help: { what: t('help.supervision_reports_state_what'), how: t('help.supervision_reports_state_how') },
    },
    { label: t('supervision.reports.col_actions') },
  ]
  return (
    <Card>
      <TableShell columns={columns.map((column) => column.label)}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.label} className={thClass}>
                {column.help ? (
                  <span className="inline-flex items-center gap-1.5">
                    {column.label}
                    <HelpHint what={column.help.what} how={column.help.how} />
                  </span>
                ) : (
                  column.label
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <ReportRow key={row.teacherId} month={month} row={row} />
          ))}
        </tbody>
      </TableShell>
    </Card>
  )
}

function ReportRow({ month, row }: { month: string; row: SupervisionReportRowView }) {
  const t = useTranslations('bo')
  const locale = useLocale() as Locale
  const router = useRouter()
  const state = reportStateOf(row)
  const [downloading, setDownloading] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [remaking, setRemaking] = useState(false)
  const [error, setError] = useState<ReportErrorKey | null>(null)

  async function download() {
    setDownloading(true)
    setError(null)
    try {
      const result = await downloadSupervisionReport(row.teacherId, month)
      if (!result.ok) setError(result.error)
    } finally {
      setDownloading(false)
    }
  }

  async function remake() {
    setRemaking(true)
    setError(null)
    try {
      const result = await regenerateSupervisionReport(row.teacherId, month)
      if (!result.ok) {
        setError(result.error)
        setConfirming(false)
        return
      }
      setConfirming(false)
      router.refresh()
    } finally {
      setRemaking(false)
    }
  }

  return (
    <tr>
      <td className={`${tdClass} font-semibold text-ink`}>{row.teacherName}</td>
      <td className={tdClass}>{row.qualified}</td>
      <td className={tdClass}>
        <span className="flex flex-col items-start gap-1">
          <StatusBadge tone={STATE_TONE[state]} label={t(`supervision.reports.state.${state}`)} />
          {row.report && (
            <span className="text-xs text-muted-foreground">
              {row.report.createdByName
                ? t('supervision.reports.version_by', {
                    version: row.report.version,
                    date: formatDateTime(row.report.createdAt, locale),
                    name: row.report.createdByName,
                  })
                : t('supervision.reports.version', {
                    version: row.report.version,
                    date: formatDateTime(row.report.createdAt, locale),
                  })}
            </span>
          )}
        </span>
      </td>
      <td className={tdClass}>
        <span className="flex flex-col gap-2">
          {row.report && (
            <span className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void download()} disabled={downloading} className={secondaryClass}>
                {downloading ? <BoIcon name="spinner" size={16} className="animate-spin" /> : <BoIcon name="download" size={16} />}
                {t('supervision.reports.download')}
              </button>
              {row.qualified > 0 && (
                <button type="button" onClick={() => setConfirming(true)} className={secondaryClass}>
                  {t('supervision.reports.regenerate')}
                </button>
              )}
            </span>
          )}
          {error && <ErrorLine error={error} />}
        </span>

        <Dialog
          open={confirming}
          onOpenChange={(open) => {
            if (!open && !remaking) setConfirming(false)
          }}
        >
          <DialogContent closeLabel={t('supervision.reports.cancel')} className="bg-white">
            <DialogHeader className="gap-2 border-b border-line p-5 pr-14">
              <DialogTitle className="text-base font-semibold text-ink">
                {t('supervision.reports.regenerate_title', { name: row.teacherName })}
              </DialogTitle>
              <DialogDescription>
                {t('supervision.reports.regenerate_body', { version: (row.report?.version ?? 0) + 1 })}
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col-reverse gap-2 p-5 sm:flex-row sm:items-center sm:justify-end">
              <button
                type="button"
                onClick={() => setConfirming(false)}
                disabled={remaking}
                className="min-h-tap rounded-lg border border-line px-3.5 py-2 text-sm font-semibold text-muted-foreground transition hover:text-ink disabled:cursor-not-allowed disabled:opacity-60"
              >
                {t('supervision.reports.cancel')}
              </button>
              <button type="button" onClick={() => void remake()} disabled={remaking} className={primaryClass}>
                {remaking && <BoIcon name="spinner" size={16} className="animate-spin" />}
                {t(remaking ? 'supervision.reports.regenerating' : 'supervision.reports.regenerate_confirm')}
              </button>
            </div>
          </DialogContent>
        </Dialog>
      </td>
    </tr>
  )
}
