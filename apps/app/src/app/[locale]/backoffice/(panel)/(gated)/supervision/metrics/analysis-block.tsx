'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useState, type FormEvent } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { saveMonthAnalysis } from '@/lib/backoffice/supervision-metrics-client'
import {
  ANALYSIS_FIELDS,
  analysisBodyOf,
  MAX_ANALYSIS_LENGTH,
  type AnalysisField,
  type MetricsErrorKey,
  type MonthAnalysis,
} from '@/lib/backoffice/supervision-metrics-shared'
import { formatDateTime, type Locale } from '@/lib/format'
import { Card } from '@/components/backoffice/ui'
import { HelpHint } from '@/components/backoffice/help-hint'
import { Toast } from '@/components/backoffice/controls'

const fieldClass =
  'w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink outline-none transition focus:border-brand-blue'
const buttonClass =
  'inline-flex min-h-tap items-center rounded-lg px-3.5 py-1.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40'

function formOf(analysis: MonthAnalysis | null): Record<AnalysisField, string> {
  const form = {} as Record<AnalysisField, string>
  for (const field of ANALYSIS_FIELDS) form[field] = analysis?.[field] ?? ''
  return form
}

/**
 * The coordination's analysis of the month (OOC-175): five texts beside the
 * numbers, one per month, edited in place by `supervision.edit_all`. Emptying
 * a field is how it is deleted.
 */
export function AnalysisBlock({
  month,
  initial,
  canEdit,
}: {
  month: string
  /** Null when the read failed. */
  initial: MonthAnalysis | null
  canEdit: boolean
}) {
  const t = useTranslations('bo')
  const router = useRouter()
  const locale = useLocale() as Locale
  const [analysis, setAnalysis] = useState<MonthAnalysis | null>(initial)
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState(() => formOf(initial))
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<MetricsErrorKey | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const dismissToast = useCallback(() => setToast(null), [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    setPending(true)
    setError(null)
    const result = await saveMonthAnalysis(month, analysisBodyOf(form))
    setPending(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setAnalysis(result.value)
    setForm(formOf(result.value))
    setEditing(false)
    setToast(t('supervision.metrics.analysis_saved'))
    router.refresh()
  }

  const written = analysis !== null && ANALYSIS_FIELDS.some((field) => analysis[field] !== null)

  return (
    <Card as="section" className="flex flex-col gap-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-1.5">
          <h3 className="text-sm font-semibold text-ink">{t('supervision.metrics.analysis_title')}</h3>
          <HelpHint what={t('help.supervision_metrics_analysis_what')} how={t('help.supervision_metrics_analysis_how')} />
        </span>
        {canEdit && analysis !== null && !editing && (
          <button
            type="button"
            className={`${buttonClass} border border-line bg-white text-muted-foreground hover:text-ink`}
            onClick={() => {
              setForm(formOf(analysis))
              setError(null)
              setEditing(true)
            }}
          >
            {t('supervision.metrics.analysis_edit')}
          </button>
        )}
      </div>

      {analysis === null ? (
        <p role="alert" className="text-sm font-semibold text-danger">
          {t('supervision.metrics.analysis_error')}
        </p>
      ) : editing ? (
        <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
          {ANALYSIS_FIELDS.map((field) => (
            <label key={field} className="flex flex-col gap-1.5 text-sm font-medium text-ink">
              {t(`supervision.metrics.analysis_field.${field}`)}
              <textarea
                className={fieldClass}
                rows={field === 'mainMessage' ? 2 : 4}
                maxLength={MAX_ANALYSIS_LENGTH}
                value={form[field]}
                disabled={pending}
                onChange={(event) => setForm((current) => ({ ...current, [field]: event.target.value }))}
              />
            </label>
          ))}
          {error && (
            <p role="alert" className="text-sm font-semibold text-danger">
              {t(`supervision.metrics.errors.${error}`)}
            </p>
          )}
          <span className="flex flex-wrap gap-2">
            <button type="submit" className={`${buttonClass} bg-brand-blue text-white hover:bg-brand-blue-deep`} disabled={pending}>
              {pending ? t('supervision.metrics.saving') : t('supervision.metrics.analysis_save')}
            </button>
            <button
              type="button"
              className={`${buttonClass} border border-line bg-white text-muted-foreground hover:text-ink`}
              disabled={pending}
              onClick={() => setEditing(false)}
            >
              {t('supervision.metrics.analysis_cancel')}
            </button>
          </span>
        </form>
      ) : (
        <>
          {!written && <p className="text-sm text-muted-foreground">{t('supervision.metrics.analysis_never')}</p>}
          {written && (
            <dl className="flex flex-col gap-3">
              {ANALYSIS_FIELDS.map((field) => (
                <div key={field} className="flex flex-col gap-1">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {t(`supervision.metrics.analysis_field.${field}`)}
                  </dt>
                  <dd className="whitespace-pre-line break-words text-sm text-ink">
                    {analysis[field] ?? <span className="text-muted-foreground">{t('supervision.metrics.analysis_field_empty')}</span>}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {analysis.updatedAt && (
            <p className="text-xs text-muted-foreground">
              {analysis.updatedByName
                ? t('supervision.metrics.analysis_updated', {
                    date: formatDateTime(analysis.updatedAt, locale),
                    name: analysis.updatedByName,
                  })
                : t('supervision.metrics.analysis_updated_anonymous', { date: formatDateTime(analysis.updatedAt, locale) })}
            </p>
          )}
        </>
      )}
      <Toast message={toast} onDismiss={dismissToast} />
    </Card>
  )
}
