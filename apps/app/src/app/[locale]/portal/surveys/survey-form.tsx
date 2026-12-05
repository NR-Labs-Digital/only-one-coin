'use client'

import { useActionState } from 'react'
import { useTranslations } from 'next-intl'
import { submitSurvey, type SurveyActionState } from './actions'

export interface SurveyFormGroup {
  key: string
  label: string
  items: { key: string; label: string }[]
}

/** 5 first: the client's scale reads from "Totalmente de acuerdo" down. */
const SCALE = [5, 4, 3, 2, 1] as const

const COMMENT_MAX = 2000

/**
 * One survey: every statement rated 5 to 1 (each required), then an optional
 * comment. On a phone each statement is a row of five buttons; the scale's
 * words are written once, above, and on each button's accessible name.
 */
export function SurveyForm({
  enrollmentId,
  formVersion,
  groups,
}: {
  enrollmentId: string
  formVersion: string
  groups: SurveyFormGroup[]
}) {
  const t = useTranslations('portal')
  const [state, action, pending] = useActionState<SurveyActionState, FormData>(submitSurvey, { status: 'idle' })

  if (state.status === 'sent') {
    return <p className="rounded-xl bg-sky-soft px-4 py-3 text-sm font-medium text-ink">{t('survey.sent')}</p>
  }

  return (
    <form action={action} className="flex flex-col gap-5">
      <input type="hidden" name="enrollmentId" value={enrollmentId} />
      <input type="hidden" name="formVersion" value={formVersion} />

      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label={t('survey.scale_title')}>
        {SCALE.map((score) => (
          <li key={score}>
            <span className="font-semibold text-ink">{score}</span> {t(`survey.scale.${score}`)}
          </li>
        ))}
      </ul>

      {groups.map((group) => (
        <fieldset key={group.key} className="flex flex-col gap-3">
          <legend className="mb-1 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{group.label}</legend>
          {group.items.map((item) => (
            <div key={item.key} role="radiogroup" aria-label={item.label} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-sm font-medium text-ink">{item.label}</span>
              <span className="flex shrink-0 gap-1.5">
                {SCALE.map((score) => (
                  <label key={score} className="cursor-pointer">
                    <input
                      type="radio"
                      name={`score.${item.key}`}
                      value={score}
                      required
                      className="peer sr-only"
                      aria-label={`${score} — ${t(`survey.scale.${score}`)}`}
                    />
                    <span className="grid h-11 w-11 place-items-center rounded-xl border border-line text-sm font-semibold text-ink transition peer-checked:border-brand-blue peer-checked:bg-brand-blue peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-brand-blue/40 hover:border-brand-blue/50">
                      {score}
                    </span>
                  </label>
                ))}
              </span>
            </div>
          ))}
        </fieldset>
      ))}

      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold text-ink">{t('survey.comment_label')}</span>
        <textarea
          name="comment"
          rows={4}
          maxLength={COMMENT_MAX}
          placeholder={t('survey.comment_placeholder')}
          className="rounded-xl border border-line bg-white px-3 py-2 text-sm text-ink focus:border-brand-blue focus:outline-none"
        />
      </label>

      {state.status === 'error' && (
        <p role="alert" className="text-sm font-medium text-red-600">
          {t(`survey.error.${state.error}`)}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="inline-flex min-h-tap items-center justify-center self-start rounded-lg bg-brand-blue px-5 py-2 text-sm font-semibold text-white shadow-card transition hover:bg-brand-blue-deep disabled:opacity-60"
      >
        {pending ? t('survey.sending') : t('survey.submit')}
      </button>
    </form>
  )
}
