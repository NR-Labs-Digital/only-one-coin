'use client'

import { useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { useRouter } from '@/i18n/navigation'
import {
  createIncidentType,
  retireIncidentType,
  updateIncidentType,
  type IncidentTypeBody,
} from '@/lib/backoffice/supervision-incidents-client'
import type { IncidentErrorKey } from '@/lib/backoffice/supervision-incidents-form'
import type { IncidentTypeItem } from '@/lib/backoffice/supervision-incidents-shared'
import { Card } from '@/components/backoffice/ui'
import { HelpHint } from '@/components/backoffice/help-hint'

const inputClass =
  'min-h-tap rounded-lg border border-line bg-white px-3 py-1.5 text-sm text-ink outline-none focus:border-brand-blue sm:min-h-0'
const buttonClass =
  'inline-flex min-h-tap items-center rounded-lg px-3 py-1.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40'

/**
 * The incident types (OOC-173): name, points, GRAVE and order, each saved on
 * its own; a change applies from now on (recorded incidents keep their
 * frozen numbers). Retiring is refused for the last one.
 */
export function IncidentTypesEditor({ initial }: { initial: IncidentTypeItem[] }) {
  const t = useTranslations('bo')
  const nextPosition = Math.max(0, ...initial.map((type) => type.position)) + 1
  return (
    <Card className="flex flex-col gap-4 p-4">
      <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
        {t('supervision.incident_types.title')}
        <HelpHint what={t('help.supervision_incident_types_what')} how={t('help.supervision_incident_types_how')} />
      </span>
      <ul className="flex flex-col gap-3">
        {initial.map((type) => (
          <li key={type.id}>
            <TypeRow type={type} />
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-2 border-t border-line pt-3">
        <span className="text-sm font-semibold text-ink">{t('supervision.incident_types.add_title')}</span>
        <TypeRow type={{ id: '', name: '', points: 0, grave: false, position: nextPosition }} />
      </div>
    </Card>
  )
}

function TypeRow({ type }: { type: IncidentTypeItem }) {
  const t = useTranslations('bo')
  const router = useRouter()
  const isNew = type.id === ''
  const [draft, setDraft] = useState<IncidentTypeBody>({
    name: type.name,
    points: type.points,
    grave: type.grave,
    position: type.position,
  })
  const [error, setError] = useState<IncidentErrorKey | null>(null)
  const [pending, startTransition] = useTransition()
  const dirty =
    draft.name !== type.name || draft.points !== type.points || draft.grave !== type.grave || draft.position !== type.position

  function run(action: () => Promise<{ ok: true } | { ok: false; error: IncidentErrorKey }>) {
    setError(null)
    startTransition(async () => {
      const result = await action()
      if (!result.ok) {
        setError(result.error)
        return
      }
      if (isNew) setDraft({ name: '', points: 0, grave: false, position: type.position + 1 })
      router.refresh()
    })
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs font-semibold text-muted-foreground">
          {t('supervision.incident_types.field_name')}
          <input
            value={draft.name}
            maxLength={200}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            className={`${inputClass} w-full`}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
          {t('supervision.incident_types.field_points')}
          <input
            type="number"
            min={0}
            max={100}
            step={1}
            value={draft.points}
            disabled={draft.grave}
            onChange={(event) => setDraft({ ...draft, points: Number(event.target.value) })}
            className={`${inputClass} w-24`}
          />
        </label>
        <label className="flex min-h-tap items-center gap-2 text-sm font-semibold text-ink">
          <input
            type="checkbox"
            checked={draft.grave}
            onChange={(event) => setDraft({ ...draft, grave: event.target.checked, points: event.target.checked ? 0 : draft.points })}
          />
          {t('supervision.incidents.grave')}
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
          {t('supervision.incident_types.field_position')}
          <input
            type="number"
            min={0}
            max={1000}
            step={1}
            value={draft.position}
            onChange={(event) => setDraft({ ...draft, position: Number(event.target.value) })}
            className={`${inputClass} w-20`}
          />
        </label>
        <span className="flex gap-2">
          <button
            type="button"
            className={`${buttonClass} bg-brand-blue text-white hover:bg-brand-blue-deep`}
            disabled={pending || !dirty || draft.name.trim() === ''}
            onClick={() => run(() => (isNew ? createIncidentType(draft) : updateIncidentType(type.id, draft)))}
          >
            {t(isNew ? 'supervision.incident_types.add' : 'supervision.incident_types.save')}
          </button>
          {!isNew && (
            <button
              type="button"
              className={`${buttonClass} border border-line bg-white text-ink hover:border-danger`}
              disabled={pending}
              onClick={() => run(() => retireIncidentType(type.id))}
            >
              {t('supervision.incident_types.retire')}
            </button>
          )}
        </span>
      </div>
      {error && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {t(`supervision.incidents.errors.${error}`)}
        </p>
      )}
    </div>
  )
}
