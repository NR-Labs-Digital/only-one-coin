'use client'

import { useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Link, useRouter } from '@/i18n/navigation'
import {
  downloadSupervisionReport,
  generateSupervisionReports,
  regenerateSupervisionReport,
  sendSupervisionReport,
  sendSupervisionReportProof,
  sendSupervisionReports,
} from '@/lib/backoffice/supervision-reports-client'
import {
  isLotSendable,
  reportStateOf,
  sendStateOf,
  type ReportDelivery,
  type ReportErrorKey,
  type ReportState,
  type SendState,
  type SupervisionReportRowView,
} from '@/lib/backoffice/supervision-reports-shared'
import { formatDateTime, type Locale } from '@/lib/format'
import { Card, StatusBadge, TableShell, tdClass, thClass, type Tone } from '@/components/backoffice/ui'
import { BoIcon } from '@/components/backoffice/icons'
import { HelpHint } from '@/components/backoffice/help-hint'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'

const STATE_TONE: Record<ReportState, Tone> = { missing: 'neutral', generated: 'success', stale: 'warning' }
const DELIVERY_TONE: Record<ReportDelivery, Tone> = {
  queued: 'neutral',
  sent: 'info',
  delivered: 'success',
  bounced: 'danger',
  blocked: 'danger',
  failed: 'danger',
}
/** A send the row offers: a pair never sent. A retry is offered by `canRetry` instead. */
const SENDABLE: ReadonlySet<SendState> = new Set<SendState>(['unsent', 'new_version', 'email_changed'])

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
export function ReportsTable({
  month,
  rows,
  canSend,
  canOpenTeacher,
}: {
  month: string
  rows: SupervisionReportRowView[]
  /** The session may send by e-mail (OOC-177); without it the column stays and the buttons go. */
  canSend: boolean
  /** The session may open the teacher file, where a missing personal e-mail is completed. */
  canOpenTeacher: boolean
}) {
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
    {
      label: t('supervision.reports.col_send'),
      help: { what: t('help.supervision_reports_send_state_what'), how: t('help.supervision_reports_send_state_how') },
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
            <ReportRow key={row.teacherId} month={month} row={row} canSend={canSend} canOpenTeacher={canOpenTeacher} />
          ))}
        </tbody>
      </TableShell>
    </Card>
  )
}

function ReportRow({
  month,
  row,
  canSend,
  canOpenTeacher,
}: {
  month: string
  row: SupervisionReportRowView
  canSend: boolean
  canOpenTeacher: boolean
}) {
  const t = useTranslations('bo')
  const locale = useLocale() as Locale
  const router = useRouter()
  const state = reportStateOf(row)
  const sendState = sendStateOf(row)
  const [sending, setSending] = useState(false)
  /** The current version already went out: remaking leaves the new one unsent. */
  const sentCurrentVersion = row.report !== null && row.send.last?.version === row.report.version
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

  async function sendOne() {
    setSending(true)
    setError(null)
    try {
      const result = await sendSupervisionReport(row.teacherId, month)
      if (!result.ok) {
        setError(result.error)
        return
      }
      router.refresh()
    } finally {
      setSending(false)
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
      <td className={`${tdClass} font-semibold text-ink`}>
        <span className="flex flex-col items-start gap-1">
          {row.teacherName}
          {!row.active && (
            <span className="inline-flex items-center gap-1">
              <StatusBadge tone="neutral" label={t('supervision.reports.off_board')} />
              <HelpHint what={t('help.supervision_reports_off_board_what')} />
            </span>
          )}
        </span>
      </td>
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
        <SendCell row={row} state={sendState} canOpenTeacher={canOpenTeacher} />
      </td>
      <td className={tdClass}>
        <span className="flex flex-col gap-2">
          {canSend && (SENDABLE.has(sendState) || (sendState === 'sent' && row.send.canRetry)) && (
            <span>
              <button type="button" onClick={() => void sendOne()} disabled={sending} className={primaryClass}>
                {sending ? <BoIcon name="spinner" size={16} className="animate-spin" /> : <BoIcon name="email" size={16} />}
                {t(sendState === 'sent' ? 'supervision.reports.resend' : 'supervision.reports.send')}
              </button>
            </span>
          )}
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
              {sentCurrentVersion && (
                <p className="text-sm font-semibold text-amber-700">{t('supervision.reports.regenerate_already_sent')}</p>
              )}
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

/** Where the row's e-mail stands (OOC-177): the state, and for a send its delivery and when. */
function SendCell({ row, state, canOpenTeacher }: { row: SupervisionReportRowView; state: SendState; canOpenTeacher: boolean }) {
  const t = useTranslations('bo')
  const locale = useLocale() as Locale
  const last = row.send.last
  if (state === 'no_report') return <span className="text-muted-foreground">—</span>
  if (state === 'without_email') {
    const label = t('supervision.reports.send_state.without_email')
    return canOpenTeacher ? (
      <Link href={`/backoffice/teachers/${row.teacherId}`} className="text-sm font-semibold text-brand-blue underline-offset-2 hover:underline">
        {label}
      </Link>
    ) : (
      <StatusBadge tone="warning" label={label} />
    )
  }
  return (
    <span className="flex flex-col items-start gap-1">
      {state === 'sent' && last ? (
        <StatusBadge tone={DELIVERY_TONE[last.delivery]} label={t(`supervision.reports.delivery.${last.delivery}`)} />
      ) : (
        <StatusBadge tone={state === 'unsent' ? 'neutral' : 'warning'} label={t(`supervision.reports.send_state.${state}`)} />
      )}
      {last && (
        <span className="text-xs text-muted-foreground">
          {t('supervision.reports.sent_at', { version: last.version, attempt: last.attempt, date: formatDateTime(last.sentAt, locale) })}
        </span>
      )}
    </span>
  )
}

/**
 * *Enviar prueba a mí* and *Enviar reportes del mes* (OOC-177). The lot sends
 * every report whose current version never went to the teacher's current
 * address; the confirmation says how many, who has no e-mail, and how many
 * are stale or of teachers off the board.
 */
export function SendReportsControls({ month, rows }: { month: string; rows: SupervisionReportRowView[] }) {
  const t = useTranslations('bo')
  const router = useRouter()
  const sendable = rows.filter(isLotSendable)
  const withoutEmail = rows.filter((row) => row.report !== null && !row.hasPersonalEmail).length
  const stale = sendable.filter((row) => row.stale).length
  const offBoard = sendable.filter((row) => !row.active).length
  const hasReports = rows.some((row) => row.report !== null)
  const [confirming, setConfirming] = useState(false)
  const [pending, setPending] = useState<'lot' | 'proof' | null>(null)
  const [error, setError] = useState<ReportErrorKey | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  async function sendLot() {
    setPending('lot')
    setError(null)
    try {
      const result = await sendSupervisionReports(month)
      setConfirming(false)
      if (!result.ok) {
        setError(result.error)
        return
      }
      setNotice(t('supervision.reports.sent_result', { count: result.sent }))
      router.refresh()
    } finally {
      setPending(null)
    }
  }

  async function sendProof() {
    setPending('proof')
    setError(null)
    try {
      const result = await sendSupervisionReportProof(month)
      if (!result.ok) {
        setError(result.error)
        return
      }
      setNotice(t('supervision.reports.proof_result', { count: result.sent }))
    } finally {
      setPending(null)
    }
  }

  if (!hasReports) return null

  return (
    <span className="flex flex-col items-end gap-1">
      <span className="flex flex-wrap items-center justify-end gap-2">
        <span className="flex items-center gap-1.5">
          <button type="button" onClick={() => void sendProof()} disabled={pending !== null} className={secondaryClass}>
            {pending === 'proof' && <BoIcon name="spinner" size={16} className="animate-spin" />}
            {t('supervision.reports.proof')}
          </button>
          <HelpHint what={t('help.supervision_reports_proof_what')} how={t('help.supervision_reports_proof_how')} />
        </span>
        {sendable.length > 0 && (
          <span className="flex items-center gap-1.5">
            <button type="button" onClick={() => setConfirming(true)} disabled={pending !== null} className={primaryClass}>
              <BoIcon name="email" size={16} />
              {t('supervision.reports.send_lot', { count: sendable.length })}
            </button>
            <HelpHint what={t('help.supervision_reports_send_lot_what')} how={t('help.supervision_reports_send_lot_how')} />
          </span>
        )}
      </span>
      {notice && <p className="text-sm font-semibold text-emerald-700">{notice}</p>}
      {error && <ErrorLine error={error} />}

      <Dialog
        open={confirming}
        onOpenChange={(open) => {
          if (!open && pending === null) setConfirming(false)
        }}
      >
        <DialogContent closeLabel={t('supervision.reports.cancel')} className="bg-white">
          <DialogHeader className="gap-2 border-b border-line p-5 pr-14">
            <DialogTitle className="text-base font-semibold text-ink">
              {t('supervision.reports.send_lot_title', { count: sendable.length })}
            </DialogTitle>
            <DialogDescription>{t('supervision.reports.send_lot_body')}</DialogDescription>
            <ul className="list-disc pl-5 text-sm text-muted-foreground">
              {withoutEmail > 0 && <li>{t('supervision.reports.send_lot_without_email', { count: withoutEmail })}</li>}
              {stale > 0 && <li className="font-semibold text-amber-700">{t('supervision.reports.send_lot_stale', { count: stale })}</li>}
              {offBoard > 0 && <li>{t('supervision.reports.send_lot_off_board', { count: offBoard })}</li>}
            </ul>
          </DialogHeader>
          <div className="flex flex-col-reverse gap-2 p-5 sm:flex-row sm:items-center sm:justify-end">
            <button
              type="button"
              onClick={() => setConfirming(false)}
              disabled={pending !== null}
              className="min-h-tap rounded-lg border border-line px-3.5 py-2 text-sm font-semibold text-muted-foreground transition hover:text-ink disabled:cursor-not-allowed disabled:opacity-60"
            >
              {t('supervision.reports.cancel')}
            </button>
            <button type="button" onClick={() => void sendLot()} disabled={pending !== null} className={primaryClass}>
              {pending === 'lot' && <BoIcon name="spinner" size={16} className="animate-spin" />}
              {t(pending === 'lot' ? 'supervision.reports.sending' : 'supervision.reports.send_lot_confirm')}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </span>
  )
}
