'use client'

import { useCallback, useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { useRouter } from '@/i18n/navigation'
import { updateMetricsSettings } from '@/lib/backoffice/supervision-metrics-client'
import { parseInstitutionalPercent, type MetricsErrorKey, type MetricsSettings } from '@/lib/backoffice/supervision-metrics-shared'
import { Card } from '@/components/backoffice/ui'
import { HelpField, HelpHint } from '@/components/backoffice/help-hint'
import { Toast } from '@/components/backoffice/controls'

const inputClass =
  'min-h-tap w-full max-w-40 rounded-lg border border-line bg-white px-3 py-1.5 text-sm text-ink outline-none focus:border-brand-blue aria-[invalid=true]:border-danger sm:min-h-0'
const buttonClass =
  'inline-flex min-h-tap items-center rounded-lg bg-brand-blue px-3.5 py-1.5 text-sm font-semibold text-white transition hover:bg-brand-blue-deep disabled:cursor-not-allowed disabled:opacity-40'

/**
 * The metrics panel's own setting (OOC-175): the share of supervised teachers
 * at which a weakness becomes an institutional problem. Saving applies to
 * every month the panel reads from then on.
 */
export function InstitutionalPercentEditor({ initial }: { initial: MetricsSettings }) {
  const t = useTranslations('bo')
  const router = useRouter()
  const [value, setValue] = useState(String(initial.institutionalPercent))
  const [invalid, setInvalid] = useState(false)
  const [error, setError] = useState<MetricsErrorKey | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const dismissToast = useCallback(() => setToast(null), [])

  function save() {
    setError(null)
    const percent = parseInstitutionalPercent(value)
    if (percent === null) {
      setInvalid(true)
      return
    }
    startTransition(async () => {
      const result = await updateMetricsSettings({ institutionalPercent: percent })
      if (!result.ok) {
        if (result.error === 'settings_invalid') setInvalid(true)
        else setError(result.error)
        return
      }
      setValue(String(result.value.institutionalPercent))
      setToast(t('supervision.metrics_settings.saved'))
      router.refresh()
    })
  }

  return (
    <Card className="flex flex-col gap-4 p-4">
      <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
        {t('supervision.metrics_settings.title')}
        <HelpHint what={t('help.supervision_metrics_settings_what')} />
      </span>
      <div className="flex flex-col gap-1">
        <HelpField
          label={t('supervision.metrics_settings.field_institutional')}
          what={t('help.supervision_metrics_institutional_setting_what')}
          how={t('help.supervision_metrics_institutional_setting_how')}
        >
          {(id) => (
            <input
              id={id}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              className={inputClass}
              aria-invalid={invalid}
              disabled={pending}
              value={value}
              onChange={(event) => {
                setValue(event.target.value)
                setInvalid(false)
              }}
            />
          )}
        </HelpField>
        {invalid && (
          <p role="alert" className="text-xs font-semibold text-danger">
            {t('supervision.metrics.errors.settings_invalid')}
          </p>
        )}
      </div>
      <span className="flex flex-wrap gap-2">
        <button type="button" className={buttonClass} disabled={pending} onClick={save}>
          {t('supervision.metrics_settings.save')}
        </button>
      </span>
      {error && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {t(`supervision.metrics.errors.${error}`)}
        </p>
      )}
      <Toast message={toast} onDismiss={dismissToast} />
    </Card>
  )
}
