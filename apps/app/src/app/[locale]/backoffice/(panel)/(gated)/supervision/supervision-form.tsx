'use client'

import { useMemo, useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { useRouter } from '@/i18n/navigation'
import { Card, RequiredMark, SectionTitle } from '@/components/backoffice/ui'
import { HelpHint } from '@/components/backoffice/help-hint'
import { slotsLabel } from '@/lib/backoffice/schedule'
import {
  SUPERVISION_ARRIVALS,
  SUPERVISION_DEVICE_ISSUES,
  SUPERVISION_SCORES,
  type SupervisableRun,
  type SupervisionFormGroup,
} from '@/lib/backoffice/supervision-shared'
import {
  bodyOf,
  missingFields,
  toggleDeviceIssue,
  type SupervisionDraft,
  type SupervisionErrorKey,
} from '@/lib/backoffice/supervision-form'
import { correctSupervision, recordSupervision } from '@/lib/backoffice/supervision-client'

const inputClass =
  'min-h-tap w-full rounded-lg border border-line bg-white px-3 py-1.5 text-sm text-ink outline-none focus:border-brand-blue disabled:bg-muted/40 disabled:text-muted-foreground sm:min-h-0'

const choiceClass = (selected: boolean) =>
  `inline-flex min-h-tap min-w-tap cursor-pointer items-center justify-center rounded-lg border px-3 py-1.5 text-sm font-semibold transition has-[:disabled]:cursor-default sm:min-h-0 ${
    selected ? 'border-brand-blue bg-brand-blue text-white' : 'border-line bg-white text-ink hover:border-brand-blue'
  }`

/** The two written-feedback boxes, in the order the report reads them. */
const FEEDBACK_FIELDS = ['positiveNotes', 'improvementNotes'] as const

const SESSION_DATE_ID = 'supervision-sessionDate'

/** A run's module as the *Módulo* picker groups it: the number, the full course, or none set. */
const runModuleKey = (run: SupervisableRun): string =>
  run.fullCourse ? 'full' : run.module === null ? 'none' : String(run.module)

/** What the read-only header shows of the class supervised. */
export interface SupervisedClass {
  teacherName: string
  courseName: string
  classGroupCode: string
  module: number | null
  fullCourse: boolean
  slots: SupervisableRun['slots']
}

/**
 * The class supervision form (OOC-168), in the order of the client's 2027
 * form: the class, the ratings, the class data and the written feedback.
 * `create` picks a module run; `edit` corrects one in place; `read` shows it
 * to someone who may read but not correct it.
 */
export function SupervisionForm({
  mode,
  groups,
  runs = [],
  initial,
  supervisedClass,
  supervisionId,
  today,
}: {
  mode: 'create' | 'edit' | 'read'
  groups: SupervisionFormGroup[]
  runs?: SupervisableRun[]
  initial: SupervisionDraft
  /** The class of a recorded supervision, frozen when it was recorded. */
  supervisedClass?: SupervisedClass
  supervisionId?: string
  /** Lima's calendar day: the latest class day the form takes. */
  today: string
}) {
  const t = useTranslations('bo')
  const router = useRouter()
  const [draft, setDraft] = useState<SupervisionDraft>(initial)
  const [runQuery, setRunQuery] = useState('')
  const [runTeacher, setRunTeacher] = useState('')
  const [runModule, setRunModule] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<SupervisionErrorKey | null>(null)
  const [saved, setSaved] = useState(false)
  const readOnly = mode === 'read'

  const criterionKeys = useMemo(() => groups.flatMap((group) => group.criteria.map((c) => c.key)), [groups])
  const missing = missingFields(draft, criterionKeys, { needsRun: mode === 'create' })
  const set = (patch: Partial<SupervisionDraft>) => {
    setSaved(false)
    setDraft((current) => ({ ...current, ...patch }))
  }

  const runLabel = (run: SupervisedClass) =>
    [
      run.teacherName,
      run.courseName,
      run.fullCourse ? t('supervision.full_course') : run.module ? t('supervision.module_n', { n: run.module }) : null,
      run.slots.length > 0 ? slotsLabel(run.slots, t) : null,
      run.classGroupCode,
    ]
      .filter(Boolean)
      .join(' · ')

  // The teachers and modules of the assigned runs, for the two pickers above the list.
  const teacherOptions = useMemo(
    () =>
      [...new Map(runs.map((run) => [run.teacherId, run.teacherName])).entries()].sort((a, b) =>
        a[1].localeCompare(b[1], 'es'),
      ),
    [runs],
  )
  const moduleOptions = useMemo(
    () =>
      [...new Set(runs.map(runModuleKey))].sort((a, b) => {
        const order = (key: string) => (key === 'full' ? 1000 : key === 'none' ? 1001 : Number(key))
        return order(a) - order(b)
      }),
    [runs],
  )
  const moduleOptionLabel = (key: string) =>
    key === 'full'
      ? t('supervision.full_course')
      : key === 'none'
        ? t('supervision.no_module')
        : t('supervision.module_n', { n: Number(key) })

  const visibleRuns = useMemo(() => {
    const query = runQuery.trim().toLocaleLowerCase()
    return runs.filter(
      (run) =>
        (!runTeacher || run.teacherId === runTeacher) &&
        (!runModule || runModuleKey(run) === runModule) &&
        (!query ||
          [run.teacherName, run.courseName, run.classGroupCode].some((text) => text.toLocaleLowerCase().includes(query))),
    )
  }, [runs, runQuery, runTeacher, runModule])
  const picked = runs.find((run) => run.classGroupModuleId === draft.classGroupModuleId) ?? supervisedClass ?? null

  async function submit() {
    if (missing.length > 0 || readOnly) return
    setBusy(true)
    setError(null)
    const body = bodyOf(draft)
    const result =
      mode === 'create'
        ? await recordSupervision(draft.classGroupModuleId!, body)
        : await correctSupervision(supervisionId!, body)
    setBusy(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    if (mode === 'create' && result.id) {
      router.push(`/backoffice/supervision/${result.id}`)
      return
    }
    setSaved(true)
    router.refresh()
  }

  /**
   * A labelled field with the required mark and, when not obvious, the (?) —
   * HelpField's layout, with the button outside the <label> so a click on the
   * text focuses the field.
   */
  const fieldShell = (
    id: string,
    label: string,
    control: ReactNode,
    help?: { what: string; how?: string },
  ) => (
    <div className="flex flex-col gap-1">
      <span className="flex items-center gap-1.5">
        <label htmlFor={id} className="text-xs font-semibold text-muted-foreground">
          {label}
          {!readOnly && <RequiredMark label={t('common.required')} />}
        </label>
        {help && <HelpHint what={help.what} how={help.how} />}
      </span>
      {control}
    </div>
  )

  const numberField = (
    field: 'sessionNumber' | 'studentsConnected' | 'classroomCount',
    min: number,
    help?: { what: string; how?: string },
  ) =>
    fieldShell(
      `supervision-${field}`,
      t(`supervision.field.${field}`),
      <input
        id={`supervision-${field}`}
        type="number"
        inputMode="numeric"
        min={min}
        step={1}
        value={draft[field]}
        disabled={readOnly}
        onChange={(event) => set({ [field]: event.target.value } as Partial<SupervisionDraft>)}
        className={inputClass}
      />,
      help,
    )

  return (
    <div className="flex flex-col gap-5">
      {/* 1. The class */}
      <Card className="flex flex-col gap-4 p-4">
        <SectionTitle>{t('supervision.section_class')}</SectionTitle>
        {mode === 'create' ? (
          <div className="flex flex-col gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              {t('supervision.field.classGroupModuleId')}
              <RequiredMark label={t('common.required')} />
              <HelpHint what={t('help.supervision_run_what')} how={t('help.supervision_run_how')} />
            </span>
            {runs.length > 0 && (
              <div className="grid gap-2 sm:grid-cols-[1fr_1fr_2fr]">
                <select
                  value={runTeacher}
                  onChange={(event) => setRunTeacher(event.target.value)}
                  aria-label={t('supervision.filter_teacher')}
                  className={inputClass}
                >
                  <option value="">{t('supervision.all_teachers')}</option>
                  {teacherOptions.map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
                <select
                  value={runModule}
                  onChange={(event) => setRunModule(event.target.value)}
                  aria-label={t('supervision.filter_module')}
                  className={inputClass}
                >
                  <option value="">{t('supervision.all_modules')}</option>
                  {moduleOptions.map((key) => (
                    <option key={key} value={key}>
                      {moduleOptionLabel(key)}
                    </option>
                  ))}
                </select>
                <input
                  type="search"
                  value={runQuery}
                  onChange={(event) => setRunQuery(event.target.value)}
                  placeholder={t('supervision.run_search_placeholder')}
                  aria-label={t('supervision.run_search_placeholder')}
                  className={inputClass}
                />
              </div>
            )}
            {runs.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('supervision.no_runs')}</p>
            ) : visibleRuns.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('supervision.no_runs_match')}</p>
            ) : (
              <select
                value={draft.classGroupModuleId ?? ''}
                onChange={(event) => set({ classGroupModuleId: event.target.value || null })}
                aria-label={t('supervision.field.classGroupModuleId')}
                className={inputClass}
                size={Math.min(6, Math.max(2, visibleRuns.length + 1))}
              >
                <option value="">{t('supervision.run_pick')}</option>
                {visibleRuns.map((run) => (
                  <option key={run.classGroupModuleId} value={run.classGroupModuleId}>
                    {runLabel(run)}
                  </option>
                ))}
              </select>
            )}
          </div>
        ) : null}
        {picked && (
          <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-semibold text-muted-foreground">{t('supervision.teacher')}</dt>
              <dd className="text-ink">{picked.teacherName}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-muted-foreground">{t('supervision.course')}</dt>
              <dd className="text-ink">{`${picked.courseName} · ${picked.classGroupCode}`}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-muted-foreground">{t('supervision.module')}</dt>
              <dd className="text-ink">
                {picked.fullCourse
                  ? t('supervision.full_course')
                  : picked.module
                    ? t('supervision.module_n', { n: picked.module })
                    : t('supervision.no_module')}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-muted-foreground">{t('supervision.schedule')}</dt>
              <dd className="text-ink">{picked.slots.length > 0 ? slotsLabel(picked.slots, t) : t('supervision.no_schedule')}</dd>
            </div>
          </dl>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {fieldShell(
            SESSION_DATE_ID,
            t('supervision.field.sessionDate'),
            <input
              id={SESSION_DATE_ID}
              type="date"
              max={today}
              value={draft.sessionDate}
              disabled={readOnly}
              onChange={(event) => set({ sessionDate: event.target.value })}
              className={inputClass}
            />,
            { what: t('help.supervision_date_what'), how: t('help.supervision_date_how') },
          )}
          {numberField('sessionNumber', 1, { what: t('help.supervision_session_what') })}
        </div>
      </Card>

      {/* 2. The ratings */}
      <Card className="flex flex-col gap-4 p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <SectionTitle>{t('supervision.section_scores')}</SectionTitle>
          <HelpHint what={t('help.supervision_scale_what')} how={t('help.supervision_scale_how')} />
        </div>
        <p className="text-xs text-muted-foreground">
          {SUPERVISION_SCORES.map((score) => `${score} ${t(`supervision.scale.${score}`)}`).join(' · ')}
        </p>
        {groups.map((group) => (
          <fieldset key={group.key} className="flex flex-col gap-3">
            <legend className="mb-1 text-sm font-semibold text-ink">{`${group.key} · ${group.label}`}</legend>
            {group.criteria.map((criterion) => (
              <div
                key={criterion.key}
                role="radiogroup"
                aria-label={criterion.label}
                className="flex flex-col gap-1.5 border-b border-line/60 pb-3 last:border-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <span className="text-sm text-ink">{criterion.label}</span>
                <span className="flex gap-1.5">
                  {SUPERVISION_SCORES.map((score) => {
                    const selected = draft.scores[criterion.key] === score
                    return (
                      <label key={score} className={choiceClass(selected)} title={t(`supervision.scale.${score}`)}>
                        <input
                          type="radio"
                          className="sr-only"
                          name={`score-${criterion.key}`}
                          value={score}
                          checked={selected}
                          disabled={readOnly}
                          onChange={() => set({ scores: { ...draft.scores, [criterion.key]: score } })}
                        />
                        {score}
                      </label>
                    )
                  })}
                </span>
              </div>
            ))}
          </fieldset>
        ))}
      </Card>

      {/* 3. The class data */}
      <Card className="flex flex-col gap-4 p-4">
        <SectionTitle>{t('supervision.section_data')}</SectionTitle>
        <div className="grid gap-4 sm:grid-cols-2">
          {numberField('studentsConnected', 0, {
            what: t('help.supervision_students_what'),
            how: t('help.supervision_students_how'),
          })}
          {numberField('classroomCount', 1)}
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-xs font-semibold text-muted-foreground">
            {t('supervision.field.deviceIssues')}
            {!readOnly && <RequiredMark label={t('common.required')} />}
          </legend>
          <span className="flex flex-wrap gap-1.5">
            {SUPERVISION_DEVICE_ISSUES.map((issue) => {
              const selected = draft.deviceIssues.includes(issue)
              return (
                <label key={issue} className={choiceClass(selected)}>
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={selected}
                    disabled={readOnly}
                    onChange={() => set({ deviceIssues: toggleDeviceIssue(draft.deviceIssues, issue) })}
                  />
                  {t(`supervision.device.${issue}`)}
                </label>
              )
            })}
          </span>
        </fieldset>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-xs font-semibold text-muted-foreground">
            {t('supervision.field.arrival')}
            {!readOnly && <RequiredMark label={t('common.required')} />}
          </legend>
          <span className="flex flex-wrap gap-1.5">
            {SUPERVISION_ARRIVALS.map((arrival) => (
              <label key={arrival} className={choiceClass(draft.arrival === arrival)}>
                <input
                  type="radio"
                  className="sr-only"
                  name="arrival"
                  checked={draft.arrival === arrival}
                  disabled={readOnly}
                  onChange={() => set({ arrival })}
                />
                {t(`supervision.arrival.${arrival}`)}
              </label>
            ))}
          </span>
        </fieldset>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            {t('supervision.field.requiresFollowUp')}
            {!readOnly && <RequiredMark label={t('common.required')} />}
            <HelpHint what={t('help.supervision_follow_up_what')} how={t('help.supervision_follow_up_how')} />
          </legend>
          <span className="flex gap-1.5">
            {([true, false] as const).map((value) => (
              <label key={String(value)} className={choiceClass(draft.requiresFollowUp === value)}>
                <input
                  type="radio"
                  className="sr-only"
                  name="requiresFollowUp"
                  checked={draft.requiresFollowUp === value}
                  disabled={readOnly}
                  onChange={() => set({ requiresFollowUp: value })}
                />
                {t(value ? 'supervision.yes' : 'supervision.no')}
              </label>
            ))}
          </span>
        </fieldset>
      </Card>

      {/* 4. The written feedback */}
      <Card className="flex flex-col gap-4 p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <SectionTitle>{t('supervision.section_feedback')}</SectionTitle>
          <HelpHint what={t('help.supervision_feedback_what')} how={t('help.supervision_feedback_how')} />
        </div>
        {FEEDBACK_FIELDS.map((field) => (
          <label key={field} className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
            {t(`supervision.field.${field}`)}
            <textarea
              rows={4}
              maxLength={5000}
              value={draft[field]}
              disabled={readOnly}
              onChange={(event) => set({ [field]: event.target.value } as Partial<SupervisionDraft>)}
              className={`${inputClass} min-h-24`}
            />
          </label>
        ))}
      </Card>

      {!readOnly && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
          {error && (
            <p role="alert" className="text-sm font-semibold text-red-700">
              {t(`supervision.errors.${error}`)}
            </p>
          )}
          {saved && !error && <p className="text-sm font-semibold text-emerald-700">{t('supervision.saved')}</p>}
          {missing.length > 0 && !error && (
            <p className="text-sm text-muted-foreground">
              {t('supervision.missing', {
                fields: missing.map((field) => t(`supervision.field.${field}`)).join(', '),
              })}
            </p>
          )}
          <button
            type="button"
            onClick={() => void submit()}
            disabled={busy || missing.length > 0}
            className="min-h-tap rounded-lg bg-brand-blue px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand-blue-deep disabled:cursor-not-allowed disabled:opacity-50"
          >
            {t(mode === 'create' ? 'supervision.submit_create' : 'supervision.submit_edit')}
          </button>
        </div>
      )}
    </div>
  )
}
