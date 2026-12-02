'use client'

import { useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { chartFileName, downloadChartPng, type ChartImage } from '@/lib/backoffice/chart-png'
import { Card } from '@/components/backoffice/ui'
import { BoIcon } from '@/components/backoffice/icons'
import { HelpHint } from '@/components/backoffice/help-hint'

const downloadClass =
  'inline-flex min-h-tap shrink-0 items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-semibold text-muted-foreground transition hover:text-ink disabled:cursor-not-allowed disabled:opacity-40'

/**
 * A chart of the metrics panel (OOC-175): the title with its (?), the PNG
 * download and the chart. The image is drawn from `image` — the same data the
 * chart on screen reads — so it never depends on the theme or the width.
 * Without `image` (nothing to draw) the download is left out.
 */
export function ChartCard({
  title,
  help,
  image,
  month,
  actions,
  children,
}: {
  title: string
  help?: { what: string; how?: string }
  image: ChartImage | null
  month: string
  /** A control beside the title, e.g. the supervisor select of the evolution. */
  actions?: ReactNode
  children: ReactNode
}) {
  const t = useTranslations('bo')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function download() {
    if (!image) return
    setBusy(true)
    setFailed(false)
    const ok = await downloadChartPng(image, chartFileName(image.title, month)).catch(() => false)
    setBusy(false)
    if (!ok) setFailed(true)
  }

  return (
    <Card className="flex min-w-0 flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5">
          <h3 className="text-sm font-semibold text-ink">{title}</h3>
          {help && <HelpHint what={help.what} how={help.how} />}
        </span>
        <span className="flex flex-wrap items-center gap-2">
          {actions}
          {image && (
            <button
              type="button"
              className={downloadClass}
              disabled={busy}
              onClick={() => void download()}
              aria-label={t('supervision.metrics.download_png_label', { title })}
            >
              <BoIcon name="download" size={14} />
              {t('supervision.metrics.download_png')}
            </button>
          )}
        </span>
      </div>
      {failed && (
        <p role="alert" className="text-xs font-semibold text-danger">
          {t('supervision.metrics.download_error')}
        </p>
      )}
      {children}
    </Card>
  )
}
