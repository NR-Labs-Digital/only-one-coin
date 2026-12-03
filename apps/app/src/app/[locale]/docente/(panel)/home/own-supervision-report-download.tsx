'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { downloadOwnSupervisionReport, type OwnSupervisionReportFailure } from '@/lib/supervision-reports/own-client'
import { BoIcon } from '@/components/backoffice/icons'

/**
 * "Descargar" for one of the teacher's supervision reports (OOC-178). The PDF
 * is printed by the API on the click; a refusal is said under the button.
 */
export function OwnSupervisionReportDownload({ reportId }: { reportId: string }) {
  const t = useTranslations('bo')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<OwnSupervisionReportFailure | null>(null)

  async function download() {
    setBusy(true)
    setFailure(null)
    const outcome = await downloadOwnSupervisionReport(reportId)
    setBusy(false)
    if (!outcome.ok) setFailure(outcome.failure)
  }

  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <button
        type="button"
        onClick={() => void download()}
        disabled={busy}
        className="inline-flex min-h-tap items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink transition hover:border-brand-blue hover:text-brand-blue disabled:cursor-wait disabled:opacity-60 sm:min-h-0"
      >
        <BoIcon name="download" size={14} />
        {busy ? t('own_supervision_report.downloading') : t('own_supervision_report.download')}
      </button>
      {failure && (
        <p role="alert" className="max-w-[16rem] text-xs text-red-700">
          {t(`own_supervision_report.failure_${failure}`)}
        </p>
      )}
    </div>
  )
}
