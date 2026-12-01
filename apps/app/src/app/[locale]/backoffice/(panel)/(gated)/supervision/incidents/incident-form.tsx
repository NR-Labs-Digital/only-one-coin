'use client'

import { useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { useRouter } from '@/i18n/navigation'
import {
  incidentBodyOf,
  missingIncidentFields,
  type IncidentDraft,
  type IncidentErrorKey,
} from '@/lib/backoffice/supervision-incidents-form'
import { correctIncident, recordIncident, retireIncident } from '@/lib/backoffice/supervision-incidents-client'
import type { IncidentTypeItem } from '@/lib/backoffice/supervision-incidents-shared'
import type { SupervisionTeacher } from '@/lib/backoffice/supervision-shared'
import { Card, StatusBadge } from '@/components/backoffice/ui'
import { HelpField, HelpHint } from '@/components/backoffice/help-hint'

const inputClass =
  'min-h-tap w-full rounded-lg border border-line bg-white px-3 py-1.5 text-sm text-ink outline-none focus:border-brand-blue disabled:bg-muted/40 disabled:text-muted-foreground sm:min-h-0'
const buttonClass =
  'inline-flex min-h-tap items-center rounded-lg px-3.5 py-1.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40'

/**
 * The incident form (OOC-173): record a new one, correct one's own (or
 * anyone's with `edit_all`), or read it. The type's points and GRAVE are
 * frozen by the API; the detail shows the frozen ones.
 */
export function IncidentForm({
  mode,
  initial,
  today,
  teachers,
  types,
  incident,
}: {
  mode: 'create' | 'edit' | 'read'
  initial: IncidentDraft
  today: string
  teachers: SupervisionTeacher[]
  types: IncidentTypeItem[]
  /** The stored incident, when editing or reading: its frozen numbers and names. */
  incident?: { id: string; points: number; grave: boolean; teacherName: string; typeName: string }
}) {
  const t = useTranslations('bo')
  const router = useRouter()
  const [draft, setDraft] = useState(initial)
  const [error, setError] = useState<IncidentErrorKey | null>(null)
  const [confirmingRetire, setConfirmingRetire] = useState(false)
  const [pending, startTransition] = useTransition()
  const readOnly = mode === 'read'
  const missing = missingIncidentFields(draft)
  const set = (patch: Partial<IncidentDraft>) => setDraft((current) => ({ ...current, ...patch }))

  // A teacher who left the board, or a retired type, still shows on an old incident.
  const teacherOptions =
    incident && !teachers.some((teacher) => teacher.id === initial.teacherId)
      ? [...teachers, { id: initial.teacherId ?? '', name: incident.teacherName }]
      : teachers
  const typeOptions =
    incident && !types.some((type) => type.id === initial.typeId)
      ? [...types, { id: initial.typeId ?? '', name: incident.typeName, points: incident.points, grave: incident.grave, position: 0 }]
      : types
  const typeLabel = (type: IncidentTypeItem) =>
    type.grave ? t('supervision.incidents.type_grave', { name: type.name }) : t('supervision.incidents.type_points', { name: type.name, points: type.points })

  function submit() {
    if (missing.length > 0) return
    setError(null)
    startTransition(async () => {
      const body = incidentBodyOf(draft)
      const result = mode === 'create' ? await recordIncident(body) : await correctIncident(incident!.id, body)
      if (!result.ok) {
        setError(result.error)
        return
      }
      router.push(mode === 'create' && result.id ? `/backoffice/supervision/incidents/${result.id}` : '/backoffice/supervision/incidents')
      router.refresh()
    })
  }

  function retire() {
    setError(null)
    startTransition(async () => {
      const result = await retireIncident(incident!.id)
      if (!result.ok) {
        setError(result.error)
        return
      }
      router.push('/backoffice/supervision/incidents')
      router.refresh()
    })
  }

  return (
    <Card className="flex flex-col gap-4 p-4">
      {incident && (
        <span className="flex flex-wrap items-center gap-2 text-sm text-ink">
          {incident.grave ? (
            <StatusBadge tone="danger" label={t('supervision.incidents.grave')} />
          ) : (
            <StatusBadge tone="neutral" label={t('supervision.incidents.points_n', { points: incident.points })} />
          )}
          <HelpHint what={t('help.supervision_incident_frozen_what')} how={t('help.supervision_incident_frozen_how')} />
        </span>
      )}

      <HelpField label={t('supervision.incidents.field_date')} what={t('help.supervision_incident_date_what')}>
        {(id) => (
          <input
            id={id}
            type="date"
            max={today}
            value={draft.incidentDate}
            disabled={readOnly}
            onChange={(event) => set({ incidentDate: event.target.value })}
            className={`${inputClass} sm:w-48`}
          />
        )}
      </HelpField>

      <label className="flex flex-col gap-1 text-sm font-semibold text-ink">
        {t('supervision.incidents.field_teacher')}
        <select
          value={draft.teacherId ?? ''}
          disabled={readOnly}
          onChange={(event) => set({ teacherId: event.target.value || null })}
          className={inputClass}
        >
          <option value="">{t('supervision.incidents.pick_teacher')}</option>
          {teacherOptions.map((teacher) => (
            <option key={teacher.id} value={teacher.id}>
              {teacher.name}
            </option>
          ))}
        </select>
      </label>

      <HelpField
        label={t('supervision.incidents.field_type')}
        what={t('help.supervision_incident_type_what')}
        how={t('help.supervision_incident_type_how')}
      >
        {(id) => (
          <select
            id={id}
            value={draft.typeId ?? ''}
            disabled={readOnly}
            onChange={(event) => set({ typeId: event.target.value || null })}
            className={inputClass}
          >
            <option value="">{t('supervision.incidents.pick_type')}</option>
            {typeOptions.map((type) => (
              <option key={type.id} value={type.id}>
                {typeLabel(type)}
              </option>
            ))}
          </select>
        )}
      </HelpField>

      <label className="flex flex-col gap-1 text-sm font-semibold text-ink">
        {t('supervision.incidents.field_description')}
        <textarea
          value={draft.description}
          disabled={readOnly}
          rows={5}
          maxLength={5000}
          onChange={(event) => set({ description: event.target.value })}
          className={inputClass}
        />
      </label>

      {!readOnly && (
        <div className="flex flex-col gap-2">
          <span className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={`${buttonClass} bg-brand-blue text-white hover:bg-brand-blue-deep`}
              disabled={pending || missing.length > 0}
              onClick={submit}
            >
              {t(mode === 'create' ? 'supervision.incidents.submit_create' : 'supervision.incidents.submit_edit')}
            </button>
            {mode === 'edit' &&
              (confirmingRetire ? (
                <>
                  <span className="text-sm text-ink">{t('supervision.incidents.retire_confirm')}</span>
                  <button type="button" className={`${buttonClass} bg-danger text-white`} disabled={pending} onClick={retire}>
                    {t('supervision.retire.yes')}
                  </button>
                  <button
                    type="button"
                    className={`${buttonClass} border border-line bg-white text-ink`}
                    disabled={pending}
                    onClick={() => setConfirmingRetire(false)}
                  >
                    {t('supervision.retire.no')}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className={`${buttonClass} border border-line bg-white text-danger hover:border-danger`}
                  onClick={() => setConfirmingRetire(true)}
                >
                  {t('supervision.retire.button')}
                </button>
              ))}
          </span>
          {mode === 'create' && (
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {t('supervision.incidents.late_note')}
              <HelpHint what={t('help.supervision_incident_late_what')} how={t('help.supervision_incident_late_how')} />
            </span>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {t(`supervision.incidents.errors.${error}`)}
        </p>
      )}
    </Card>
  )
}
