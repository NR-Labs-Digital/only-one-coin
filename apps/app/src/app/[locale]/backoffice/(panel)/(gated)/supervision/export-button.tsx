'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useState } from 'react'
import { Toast } from '@/components/backoffice/controls'
import { BoIcon } from '@/components/backoffice/icons'
import { HelpHint } from '@/components/backoffice/help-hint'
import { downloadBlob } from '@/lib/backoffice/csv'
import type { SupervisionExportView } from '@/lib/backoffice/supervision-export'

/**
 * *Exportar CSV* on a supervision view (OOC-179): what the screen lists,
 * under the same filters and every page, written by the server. The export
 * is itself an audit log entry — the API writes it.
 */
export function SupervisionExportButton({
  view,
  query,
  fileName,
}: {
  view: SupervisionExportView
  /** The API's filters for this view, already read from the URL. */
  query: Record<string, string>
  /** The download's name, without the extension. */
  fileName: string
}) {
  const t = useTranslations('bo')
  const locale = useLocale()
  const [exporting, setExporting] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  async function exportView() {
    setExporting(true)
    try {
      const search = new URLSearchParams(Object.entries(query).filter(([, value]) => value !== ''))
      search.set('locale', locale)
      const response = await fetch(`/api/backoffice/supervision/export/${view}?${search}`)
      if (!response.ok) {
        setToast(
          response.status === 403
            ? t('supervision.export.error_forbidden')
            : response.status === 429
              ? t('supervision.export.error_rate_limited')
              : t('supervision.export.error_generic'),
        )
        return
      }
      const count = Number(response.headers.get('x-row-count'))
      downloadBlob(`${fileName}.csv`, await response.blob())
      if (Number.isFinite(count)) setToast(t('supervision.export.done', { count }))
    } catch {
      setToast(t('supervision.export.error_generic'))
    } finally {
      setExporting(false)
    }
  }

  return (
    <span className="inline-flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => void exportView()}
        disabled={exporting}
        aria-busy={exporting}
        className="inline-flex min-h-tap items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-sm font-semibold text-ink transition hover:bg-cream disabled:opacity-60"
      >
        <BoIcon name="download" size={16} />
        {exporting ? t('supervision.export.exporting') : t('supervision.export.button')}
      </button>
      <HelpHint what={t('help.supervision_export_what')} how={t('help.supervision_export_how')} />
      <Toast message={toast} onDismiss={() => setToast(null)} />
    </span>
  )
}
