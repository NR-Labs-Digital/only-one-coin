'use client'

import { useCallback, useMemo, useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { Link, usePathname, useRouter } from '@/i18n/navigation'
import { slotsLabel } from '@/lib/backoffice/schedule'
import { changeSupervisionAssignments } from '@/lib/backoffice/supervision-client'
import {
  supervisorPickerOptions,
  type AssignableRun,
  type AssignableRunPage,
  type SupervisionTeacher,
  type SupervisorOption,
} from '@/lib/backoffice/supervision-shared'
import type { SupervisionErrorKey } from '@/lib/backoffice/supervision-form'
import { Card, EmptyState, StatusBadge } from '@/components/backoffice/ui'
import { HelpHint } from '@/components/backoffice/help-hint'
import { Toast } from '@/components/backoffice/controls'

const inputClass =
  'min-h-tap w-full rounded-lg border border-line bg-white px-3 py-1.5 text-sm text-ink outline-none focus:border-brand-blue sm:min-h-0 sm:w-auto'

const buttonClass =
  'inline-flex min-h-tap items-center justify-center rounded-lg px-3.5 py-1.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40'

const pageLinkClass =
  'inline-flex min-h-tap items-center rounded-lg border border-line bg-white px-3 py-1.5 text-sm font-semibold text-muted-foreground transition hover:text-ink'

interface Filters {
  periodId: string
  teacherId: string
  /** A supervision block, `HH:MM`. */
  block: string
  supervisorUserId: string
  unassigned: boolean
}

/**
 * The assignment board (OOC-169): tick module runs, pick a supervisor, and
 * assign or take back. One request per action; the board re-reads after it.
 */
export function AssignmentBoard({
  board,
  supervisors,
  periods,
  teachers,
  filters,
  currentUserId,
}: {
  board: AssignableRunPage
  supervisors: SupervisorOption[]
  /** Empty when the cargo cannot read the catalog: the period filter is left out. */
  periods: { id: string; name: string }[]
  /** Empty when the cargo cannot read the teacher list: the teacher filter is left out. */
  teachers: SupervisionTeacher[]
  filters: Filters
  currentUserId: string
}) {
  const t = useTranslations('bo')
  const router = useRouter()
  const pathname = usePathname()
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [target, setTarget] = useState('')
  const [error, setError] = useState<SupervisionErrorKey | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const dismissToast = useCallback(() => setToast(null), [])

  const pageCount = Math.max(1, Math.ceil(board.total / board.pageSize))
  const allOnPage = board.items.length > 0 && board.items.every((run) => selected.has(run.classGroupModuleId))

  const hrefOf = useCallback(
    (next: Partial<Filters> & { page?: number }) => {
      const merged = { ...filters, ...next }
      const params = new URLSearchParams()
      if (merged.periodId) params.set('period', merged.periodId)
      if (merged.teacherId) params.set('teacher', merged.teacherId)
      if (merged.block) params.set('block', merged.block)
      if (merged.supervisorUserId) params.set('supervisor', merged.supervisorUserId)
      if (merged.unassigned) params.set('unassigned', '1')
      if (next.page && next.page > 1) params.set('page', String(next.page))
      const suffix = params.toString()
      return suffix ? `${pathname}?${suffix}` : pathname
    },
    [filters, pathname],
  )

  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const toggleAll = () =>
    setSelected(allOnPage ? new Set() : new Set(board.items.map((run) => run.classGroupModuleId)))

  // Who can be assigned, then who is on this page without the permission — only to take runs back.
  const pickerOptions = useMemo(() => supervisorPickerOptions(supervisors, board.items), [supervisors, board.items])
  const nameOf = useMemo(() => new Map(pickerOptions.map((s) => [s.userId, s.name])), [pickerOptions])
  const targetEligible = pickerOptions.find((option) => option.userId === target)?.eligible ?? false

  function apply(kind: 'add' | 'remove') {
    const ids = [...selected]
    if (ids.length === 0 || !target) return
    setError(null)
    startTransition(async () => {
      const result = await changeSupervisionAssignments(target, kind === 'add' ? ids : [], kind === 'remove' ? ids : [])
      if (!result.ok) {
        setError(result.error)
        return
      }
      const name = nameOf.get(target) ?? ''
      setToast(
        kind === 'add'
          ? t('supervision.assign.added', { count: result.added.length, name })
          : t('supervision.assign.removed', { count: result.removed.length, name }),
      )
      setSelected(new Set())
      router.refresh()
    })
  }

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:flex-wrap sm:items-end">
        {periods.length > 0 && (
          <label className="flex flex-col gap-1 text-sm font-semibold text-ink">
            {t('supervision.assign.filter_period')}
            <select
              className={inputClass}
              value={filters.periodId}
              onChange={(event) => router.push(hrefOf({ periodId: event.target.value }))}
            >
              <option value="">{t('supervision.assign.all_periods')}</option>
              {periods.map((period) => (
                <option key={period.id} value={period.id}>
                  {period.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {teachers.length > 0 && (
          <label className="flex flex-col gap-1 text-sm font-semibold text-ink">
            {t('supervision.assign.filter_teacher')}
            <select
              className={inputClass}
              value={filters.teacherId}
              onChange={(event) => router.push(hrefOf({ teacherId: event.target.value }))}
            >
              <option value="">{t('supervision.assign.all_teachers')}</option>
              {teachers.map((teacher) => (
                <option key={teacher.id} value={teacher.id}>
                  {teacher.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {board.blocks.length > 0 && (
          <div className="flex flex-col gap-1 text-sm font-semibold text-ink">
            <span className="flex items-center gap-1.5">
              <label htmlFor="assign-block">{t('supervision.assign.filter_block')}</label>
              <HelpHint what={t('help.supervision_assign_block_what')} how={t('help.supervision_assign_block_how')} />
            </span>
            <select
              id="assign-block"
              className={inputClass}
              value={filters.block}
              onChange={(event) => router.push(hrefOf({ block: event.target.value }))}
            >
              <option value="">{t('supervision.assign.all_blocks')}</option>
              {board.blocks.map((time) => (
                <option key={time} value={time}>
                  {t('supervision.assign.block_option', { time })}
                </option>
              ))}
            </select>
          </div>
        )}
        <label className="flex flex-col gap-1 text-sm font-semibold text-ink">
          {t('supervision.assign.filter_supervisor')}
          <select
            className={inputClass}
            value={filters.supervisorUserId}
            onChange={(event) => router.push(hrefOf({ supervisorUserId: event.target.value, unassigned: false }))}
          >
            <option value="">{t('supervision.assign.all_supervisors')}</option>
            {supervisors.map((supervisor) => (
              <option key={supervisor.userId} value={supervisor.userId}>
                {supervisor.userId === currentUserId
                  ? t('supervision.assign.you', { name: supervisor.name })
                  : supervisor.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-h-tap items-center gap-2 text-sm font-semibold text-ink">
          <input
            type="checkbox"
            checked={filters.unassigned}
            onChange={(event) => router.push(hrefOf({ unassigned: event.target.checked, supervisorUserId: '' }))}
          />
          {t('supervision.assign.filter_unassigned')}
        </label>
      </Card>

      <Card className="flex flex-col gap-3 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
          <div className="flex flex-col gap-1 text-sm font-semibold text-ink">
            <span className="flex items-center gap-1.5">
              <label htmlFor="assign-target">{t('supervision.assign.target')}</label>
              <HelpHint what={t('help.supervision_assign_target_what')} how={t('help.supervision_assign_target_how')} />
            </span>
            <select id="assign-target" className={inputClass} value={target} onChange={(event) => setTarget(event.target.value)}>
              <option value="">{t('supervision.assign.pick_supervisor')}</option>
              {pickerOptions.map((supervisor) => (
                <option key={supervisor.userId} value={supervisor.userId}>
                  {!supervisor.eligible
                    ? t('supervision.assign.option_not_eligible', { name: supervisor.name })
                    : supervisor.userId === currentUserId
                      ? t('supervision.assign.you', { name: supervisor.name })
                      : supervisor.name}
                </option>
              ))}
            </select>
          </div>
          <span className="flex flex-wrap gap-2">
            <button
              type="button"
              className={`${buttonClass} bg-brand-blue text-white hover:bg-brand-blue-deep`}
              disabled={pending || selected.size === 0 || !target || !targetEligible}
              onClick={() => apply('add')}
            >
              {t('supervision.assign.assign', { count: selected.size })}
            </button>
            <button
              type="button"
              className={`${buttonClass} border border-line bg-white text-ink hover:border-brand-blue`}
              disabled={pending || selected.size === 0 || !target}
              onClick={() => apply('remove')}
            >
              {t('supervision.assign.unassign', { count: selected.size })}
            </button>
          </span>
        </div>
        {supervisors.length === 0 && <p className="text-sm text-muted-foreground">{t('supervision.assign.no_supervisors')}</p>}
        {error && (
          <p role="alert" className="text-sm font-semibold text-danger">
            {t(`supervision.errors.${error}`)}
          </p>
        )}
      </Card>

      {board.items.length === 0 ? (
        <Card className="p-4">
          <EmptyState icon="check" title={t('supervision.assign.empty_title')} body={t('supervision.assign.empty_body')} />
        </Card>
      ) : (
        <Card>
          <div className="flex items-center gap-2 border-b border-line px-4 py-3">
            <label className="flex min-h-tap items-center gap-2 text-sm font-semibold text-ink">
              <input type="checkbox" checked={allOnPage} onChange={toggleAll} />
              {t('supervision.assign.select_page')}
            </label>
          </div>
          <ul>
            {board.items.map((run) => (
              <AssignableRow
                key={run.classGroupModuleId}
                run={run}
                checked={selected.has(run.classGroupModuleId)}
                onToggle={() => toggle(run.classGroupModuleId)}
                currentUserId={currentUserId}
              />
            ))}
          </ul>
          {pageCount > 1 && (
            <nav className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3">
              <span className="text-xs text-muted-foreground">
                {t('supervision.assign.page_status', { page: board.page, pages: pageCount, total: board.total })}
              </span>
              <span className="flex gap-2">
                {board.page > 1 && (
                  <Link href={hrefOf({ page: board.page - 1 })} className={pageLinkClass}>
                    {t('supervision.page_prev')}
                  </Link>
                )}
                {board.page < pageCount && (
                  <Link href={hrefOf({ page: board.page + 1 })} className={pageLinkClass}>
                    {t('supervision.page_next')}
                  </Link>
                )}
              </span>
            </nav>
          )}
        </Card>
      )}
      <Toast message={toast} onDismiss={dismissToast} />
    </div>
  )
}

function AssignableRow({
  run,
  checked,
  onToggle,
  currentUserId,
}: {
  run: AssignableRun
  checked: boolean
  onToggle: () => void
  currentUserId: string
}) {
  const t = useTranslations('bo')
  const moduleLabel = run.fullCourse
    ? t('supervision.full_course')
    : run.module
      ? t('supervision.module_n', { n: run.module })
      : t('supervision.no_module')
  return (
    <li className="border-b border-line/70 last:border-b-0">
      <div className="flex gap-3 px-4 py-3">
        <input id={`run-${run.classGroupModuleId}`} type="checkbox" className="mt-1" checked={checked} onChange={onToggle} />
        <span className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
          <label htmlFor={`run-${run.classGroupModuleId}`} className="cursor-pointer font-semibold text-ink">
            {[run.classGroupCode, run.courseName, moduleLabel].join(' · ')}
          </label>
          <span className="text-muted-foreground">
            {[
              run.slots.length > 0 ? slotsLabel(run.slots, t) : t('supervision.no_schedule'),
              run.teacherName ?? t('supervision.assign.no_teacher'),
              run.periodName,
              t(`supervision.assign.status.${run.classGroupStatus}`),
            ].join(' · ')}
          </span>
          <span className="flex flex-wrap items-center gap-1.5">
            {run.studentCount === 0 && (
              <span className="inline-flex items-center gap-1">
                <StatusBadge tone="warning" label={t('supervision.assign.no_students')} />
                <HelpHint what={t('help.supervision_no_students_what')} how={t('help.supervision_no_students_how')} />
              </span>
            )}
            {run.supervisors.length === 0 ? (
              <StatusBadge tone="neutral" label={t('supervision.assign.unassigned')} />
            ) : (
              run.supervisors.map((supervisor) => (
                <span key={supervisor.userId} className="inline-flex items-center gap-1">
                  <StatusBadge
                    tone={supervisor.eligible ? 'info' : 'danger'}
                    label={
                      supervisor.userId === currentUserId
                        ? t('supervision.assign.you', { name: supervisor.name })
                        : supervisor.name
                    }
                  />
                  {!supervisor.eligible && (
                    <>
                      <span className="text-xs font-semibold text-danger">{t('supervision.assign.not_eligible')}</span>
                      <HelpHint
                        what={t('help.supervision_not_eligible_what')}
                        how={t('help.supervision_not_eligible_how')}
                      />
                    </>
                  )}
                </span>
              ))
            )}
          </span>
        </span>
      </div>
    </li>
  )
}
