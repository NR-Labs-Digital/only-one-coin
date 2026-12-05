'use client'

import { useCallback, useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { useRouter } from '@/i18n/navigation'
import { updateSurveySettings } from '@/lib/backoffice/supervision-metrics-client'
import type { MetricsErrorKey, SurveySettings } from '@/lib/backoffice/supervision-metrics-shared'
import { Card } from '@/components/backoffice/ui'
import { HelpField, HelpHint } from '@/components/backoffice/help-hint'
import { Toast, Toggle } from '@/components/backoffice/controls'

const inputClass =
  'min-h-tap w-full max-w-40 rounded-lg border border-line bg-white px-3 py-1.5 text-sm text-ink outline-none focus:border-brand-blue aria-[invalid=true]:border-danger sm:min-h-0'
const buttonClass =
  'inline-flex min-h-tap items-center rounded-lg bg-brand-blue px-3.5 py-1.5 text-sm font-semibold text-white transition hover:bg-brand-blue-deep disabled:cursor-not-allowed disabled:opacity-40'

/** A whole number written by hand; anything else is null (the API checks the range). */
function wholeNumber(raw: string): number | null {
  const trimmed = raw.trim()
  return /^\d{1,4}$/.test(trimmed) ? Number(trimmed) : null
}

/**
 * The students' survey of their teacher (OOC-165): the switch, how many days
 * before the module's end the survey opens, and for how many hours. Off, no
 * survey opens and no invitation goes out; the answers already given stay.
 */
export function SurveySettingsEditor({ initial }: { initial: SurveySettings }) {
  const t = useTranslations('bo')
  const router = useRouter()
  const [enabled, setEnabled] = useState(initial.enabled)
  const [days, setDays] = useState(String(initial.daysBeforeEnd))
  const [hours, setHours] = useState(String(initial.openHours))
  const [invalid, setInvalid] = useState(false)
  const [error, setError] = useState<MetricsErrorKey | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const dismissToast = useCallback(() => setToast(null), [])

  function save() {
    setError(null)
    const daysBeforeEnd = wholeNumber(days)
    const openHours = wholeNumber(hours)
    if (daysBeforeEnd === null || openHours === null) {
      setInvalid(true)
      return
    }
    startTransition(async () => {
      const result = await updateSurveySettings({ enabled, daysBeforeEnd, openHours })
      if (!result.ok) {
        if (result.error === 'settings_invalid') setInvalid(true)
        else setError(result.error)
        return
      }
      setEnabled(result.value.enabled)
      setDays(String(result.value.daysBeforeEnd))
      setHours(String(result.value.openHours))
      setToast(t('supervision.survey_settings.saved'))
      router.refresh()
    })
  }

  const numberInput = (id: string, value: string, set: (value: string) => void) => (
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
        set(event.target.value)
        setInvalid(false)
      }}
    />
  )

  return (
    <Card className="flex flex-col gap-4 p-4">
      <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
        {t('supervision.survey_settings.title')}
        <HelpHint what={t('help.supervision_survey_what')} how={t('help.supervision_survey_how')} />
      </span>
      <div className="flex items-start gap-1.5">
        <div className="flex-1">
          <Toggle checked={enabled} onChange={setEnabled} disabled={pending} label={t('supervision.survey_settings.field_enabled')} />
        </div>
        <HelpHint what={t('help.supervision_survey_enabled_what')} how={t('help.supervision_survey_enabled_how')} />
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:gap-6">
        <HelpField
          label={t('supervision.survey_settings.field_days')}
          what={t('help.supervision_survey_days_what')}
          how={t('help.supervision_survey_days_how')}
        >
          {(id) => numberInput(id, days, setDays)}
        </HelpField>
        <HelpField
          label={t('supervision.survey_settings.field_hours')}
          what={t('help.supervision_survey_hours_what')}
          how={t('help.supervision_survey_hours_how')}
        >
          {(id) => numberInput(id, hours, setHours)}
        </HelpField>
      </div>
      {invalid && (
        <p role="alert" className="text-xs font-semibold text-danger">
          {t('supervision.survey_settings.invalid')}
        </p>
      )}
      <span className="flex flex-wrap gap-2">
        <button type="button" className={buttonClass} disabled={pending} onClick={save}>
          {t('supervision.survey_settings.save')}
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
