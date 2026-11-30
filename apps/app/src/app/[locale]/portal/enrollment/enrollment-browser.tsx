'use client'

import { useMemo, useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import type { EnrollmentStatus } from '@/lib/portal/types'
import { HelpHint } from '@/components/backoffice/help-hint'
import { Icon } from '@/components/portal/icons'

export interface BrowsableEnrollment {
  id: string
  status: EnrollmentStatus
  courseName: string
  periodName: string
  /** The card, rendered on the server. */
  card: ReactNode
}

type GroupBy = 'course' | 'period'

/**
 * Mi matrícula's filters and grouping. The state chips replace the old tabs —
 * same question first ("which ones need me?"), but now combinable with the
 * ciclo and a search, and the cards come grouped under a heading instead of
 * one long column. Everything is the server's data; this only chooses what is
 * shown and in which order.
 */
export function EnrollmentBrowser({
  items,
  statusOrder,
}: {
  items: BrowsableEnrollment[]
  statusOrder: EnrollmentStatus[]
}) {
  const t = useTranslations('portal')
  const tb = useTranslations('bo')
  const [status, setStatus] = useState<EnrollmentStatus | 'all'>('all')
  const [period, setPeriod] = useState<string>('all')
  const [query, setQuery] = useState('')
  const [groupBy, setGroupBy] = useState<GroupBy>('course')

  const statuses = statusOrder.filter((s) => items.some((i) => i.status === s))
  const periods = [...new Set(items.map((i) => i.periodName))]

  const shown = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase()
    return items.filter(
      (i) =>
        (status === 'all' || i.status === status) &&
        (period === 'all' || i.periodName === period) &&
        (needle === '' || i.courseName.toLocaleLowerCase().includes(needle)),
    )
  }, [items, status, period, query])

  const groups = useMemo(() => {
    const map = new Map<string, BrowsableEnrollment[]>()
    for (const item of shown) {
      const key = groupBy === 'course' ? item.courseName : item.periodName
      map.set(key, [...(map.get(key) ?? []), item])
    }
    return [...map.entries()]
  }, [shown, groupBy])

  const chip = (active: boolean) =>
    `inline-flex min-h-tap items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${
      active
        ? 'border-brand-blue bg-brand-blue text-white'
        : 'border-line bg-white text-ink hover:border-brand-blue/40 hover:bg-sky-soft'
    }`
  const selectClass =
    'min-h-tap rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40'

  return (
    <div className="flex flex-col gap-6">
      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-4 shadow-card">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('enrollments.filter_status')}>
          <button type="button" className={chip(status === 'all')} onClick={() => setStatus('all')}>
            {t('enrollments.filter_all')}
            <span className="tabular-nums opacity-70">{items.length}</span>
          </button>
          {statuses.map((s) => (
            <button key={s} type="button" className={chip(status === s)} onClick={() => setStatus(s)}>
              {t(`enrollment_status.${s}`)}
              <span className="tabular-nums opacity-70">
                {items.filter((i) => i.status === s).length}
              </span>
            </button>
          ))}
          <HelpHint what={tb('help.portal_enrollment_filters_what')} how={tb('help.portal_enrollment_filters_how')} />
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex min-w-[12rem] flex-1 flex-col gap-1">
            <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              {t('enrollments.search_label')}
            </span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('enrollments.search_placeholder')}
              className={selectClass}
            />
          </label>
          {periods.length > 1 && (
            <label className="flex min-w-[10rem] flex-col gap-1">
              <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                {t('enrollments.filter_period')}
              </span>
              <select value={period} onChange={(event) => setPeriod(event.target.value)} className={selectClass}>
                <option value="all">{t('enrollments.filter_all_periods')}</option>
                {periods.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="flex min-w-[10rem] flex-col gap-1">
            <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              {t('enrollments.group_by')}
            </span>
            <select
              value={groupBy}
              onChange={(event) => setGroupBy(event.target.value as GroupBy)}
              className={selectClass}
            >
              <option value="course">{t('enrollments.group_by_course')}</option>
              <option value="period">{t('enrollments.group_by_period')}</option>
            </select>
          </label>
        </div>
      </div>

      {groups.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line bg-white px-5 py-8 text-center text-sm text-muted-foreground">
          {t('enrollments.no_match')}
        </p>
      ) : (
        groups.map(([title, group]) => (
          <section key={title} className="flex flex-col gap-3">
            <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
              <Icon
                name={groupBy === 'course' ? 'courses' : 'calendar'}
                size={16}
                className="text-brand-blue"
              />
              {title}
              <span className="text-sm font-normal tabular-nums text-muted-foreground">
                {t('enrollments.group_count', { count: group.length })}
              </span>
            </h2>
            <ul className="grid gap-5">{group.map((i) => i.card)}</ul>
          </section>
        ))
      )}
    </div>
  )
}
