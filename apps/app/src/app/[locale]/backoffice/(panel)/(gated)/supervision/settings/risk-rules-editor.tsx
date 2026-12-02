'use client'

import { useCallback, useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { useRouter } from '@/i18n/navigation'
import { updateRiskRules } from '@/lib/backoffice/supervision-risk-client'
import {
  formToRules,
  rulesToForm,
  type RiskCriterion,
  type RiskErrorKey,
  type RiskRules,
  type RiskRulesForm,
} from '@/lib/backoffice/supervision-risk-shared'
import { Card } from '@/components/backoffice/ui'
import { HelpField, HelpHint } from '@/components/backoffice/help-hint'
import { AutoGrid } from '@/components/layout/auto-grid'
import { Toast } from '@/components/backoffice/controls'

const inputClass =
  'min-h-tap w-full rounded-lg border border-line bg-white px-3 py-1.5 text-sm text-ink outline-none focus:border-brand-blue aria-[invalid=true]:border-danger sm:min-h-0'
const buttonClass =
  'inline-flex min-h-tap items-center rounded-lg px-3.5 py-1.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40'

/** A rule's form key, its locale key (`risk_rules.field_<name>`, `help.supervision_risk_<name>`) and how it is typed. */
type Field = { key: keyof RiskRules; name: string; kind: 'number' | 'decimal' | 'criterion' | 'switch' }

const GROUPS: { id: string; fields: Field[] }[] = [
  {
    id: 'points',
    fields: [
      { key: 'scoreThreshold', name: 'score_threshold', kind: 'number' },
      { key: 'lateModeratePoints', name: 'late_moderate_points', kind: 'number' },
      { key: 'lateMajorPoints', name: 'late_major_points', kind: 'number' },
      { key: 'followUpPoints', name: 'follow_up_points', kind: 'number' },
    ],
  },
  {
    id: 'levels',
    fields: [
      { key: 'lowPoints', name: 'low_points', kind: 'number' },
      { key: 'mediumPoints', name: 'medium_points', kind: 'number' },
      { key: 'highPoints', name: 'high_points', kind: 'number' },
    ],
  },
  {
    id: 'grave',
    fields: [
      { key: 'respectCriterionKey', name: 'respect_criterion', kind: 'criterion' },
      { key: 'respectGraveScore', name: 'respect_grave_score', kind: 'number' },
    ],
  },
  {
    id: 'trend',
    fields: [
      { key: 'trendMinSupervisions', name: 'trend_min_supervisions', kind: 'number' },
      { key: 'trendImprovedFactor', name: 'trend_improved_factor', kind: 'decimal' },
      { key: 'trendWorsenedFactor', name: 'trend_worsened_factor', kind: 'decimal' },
      { key: 'lowerIfImproved', name: 'lower_if_improved', kind: 'switch' },
    ],
  },
  {
    id: 'standout',
    fields: [
      { key: 'standoutMinSupervisions', name: 'standout_min_supervisions', kind: 'number' },
      { key: 'standoutMinAverage', name: 'standout_min_average', kind: 'decimal' },
    ],
  },
]

const FIELD_KEYS = new Set<string>(GROUPS.flatMap((group) => group.fields.map((field) => field.key)))

/**
 * The 15 parameters of the risk pyramid (OOC-214), saved together: what each
 * thing scores, the points each level starts at, the grave-case criterion,
 * the trend and Standout. Factors and the average are typed as decimals; the
 * API takes hundredths. A change applies to the open month and the next ones.
 */
export function RiskRulesEditor({ initial, criteria }: { initial: RiskRules; criteria: RiskCriterion[] }) {
  const t = useTranslations('bo')
  const router = useRouter()
  const [form, setForm] = useState<RiskRulesForm>(() => rulesToForm(initial))
  const [invalid, setInvalid] = useState<keyof RiskRules | null>(null)
  const [error, setError] = useState<RiskErrorKey | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const dismissToast = useCallback(() => setToast(null), [])

  function change(key: keyof RiskRules, value: string | boolean) {
    setForm((current) => ({ ...current, [key]: value }))
    if (invalid === key) setInvalid(null)
  }

  function save() {
    setError(null)
    setInvalid(null)
    const parsed = formToRules(form)
    if (!parsed.ok) {
      setInvalid(parsed.field)
      return
    }
    startTransition(async () => {
      const result = await updateRiskRules(parsed.rules)
      if (!result.ok) {
        if (result.field && FIELD_KEYS.has(result.field)) setInvalid(result.field as keyof RiskRules)
        else setError(result.error)
        return
      }
      setForm(rulesToForm(result.rules))
      setToast(t('supervision.risk_rules.saved'))
      router.refresh()
    })
  }

  function invalidText(field: Field): string {
    if (field.kind === 'criterion') return t('supervision.risk_rules.field_invalid_criterion')
    if (field.key === 'mediumPoints' || field.key === 'highPoints') return t('supervision.risk_rules.field_invalid_order')
    return t('supervision.risk_rules.field_invalid')
  }

  function control(field: Field, id: string) {
    const label = t(`supervision.risk_rules.field_${field.name}`)
    const isInvalid = invalid === field.key
    const common = { id, 'aria-invalid': isInvalid, className: inputClass, disabled: pending }
    const value = form[field.key]
    if (field.kind === 'criterion') {
      const known = criteria.some((criterion) => criterion.key === value)
      return (
        <select {...common} value={known ? String(value) : ''} onChange={(event) => change(field.key, event.target.value)}>
          {!known && <option value="">{t('supervision.risk_rules.pick_criterion')}</option>}
          {criteria.map((criterion) => (
            <option key={criterion.key} value={criterion.key}>
              {criterion.label}
            </option>
          ))}
        </select>
      )
    }
    if (field.kind === 'switch') {
      const on = value === true
      return (
        <button
          type="button"
          role="switch"
          id={id}
          aria-checked={on}
          aria-label={label}
          disabled={pending}
          onClick={() => change(field.key, !on)}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/30 disabled:cursor-not-allowed disabled:opacity-50 ${
            on ? 'bg-brand-blue' : 'bg-slate-200'
          }`}
        >
          <span
            aria-hidden="true"
            className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-[1.375rem]' : 'translate-x-0.5'}`}
          />
        </button>
      )
    }
    return (
      <input
        {...common}
        type="text"
        inputMode={field.kind === 'decimal' ? 'decimal' : 'numeric'}
        autoComplete="off"
        value={String(value)}
        onChange={(event) => change(field.key, event.target.value)}
      />
    )
  }

  return (
    <Card className="flex flex-col gap-5 p-4">
      <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
        {t('supervision.risk_rules.title')}
        <HelpHint what={t('help.supervision_risk_rules_what')} how={t('help.supervision_risk_rules_how')} />
      </span>
      {GROUPS.map((group) => (
        <fieldset key={group.id} className="flex min-w-0 flex-col gap-3">
          <legend className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t(`supervision.risk_rules.group_${group.id}`)}
          </legend>
          <AutoGrid min="14rem">
            {group.fields.map((field) => (
              <div key={field.key} className="flex min-w-0 flex-col gap-1">
                <HelpField
                  label={t(`supervision.risk_rules.field_${field.name}`)}
                  what={t(`help.supervision_risk_${field.name}_what`)}
                  how={t(`help.supervision_risk_${field.name}_how`)}
                >
                  {(id) => control(field, id)}
                </HelpField>
                {invalid === field.key && (
                  <p role="alert" className="text-xs font-semibold text-danger">
                    {invalidText(field)}
                  </p>
                )}
              </div>
            ))}
          </AutoGrid>
        </fieldset>
      ))}
      <span className="flex flex-wrap gap-2">
        <button
          type="button"
          className={`${buttonClass} bg-brand-blue text-white hover:bg-brand-blue-deep`}
          disabled={pending}
          onClick={save}
        >
          {t('supervision.risk_rules.save')}
        </button>
      </span>
      {error && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {t(`supervision.pyramid.errors.${error}`)}
        </p>
      )}
      <Toast message={toast} onDismiss={dismissToast} />
    </Card>
  )
}
