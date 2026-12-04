'use client'

import { useMemo, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { Link } from '@/i18n/navigation'
import type {
  AcademicPeriodItem,
  ClassGroupItem,
  ClassGroupStatus,
  CourseRow,
  TeacherOption,
} from '@/lib/backoffice/types'
import {
  Card,
  EmptyState,
  Pager,
  Toolbar,
  toolbarSearchClass,
} from '@/components/backoffice/ui'
import { formatMonthLong, type Locale } from '@/lib/format'
import { BoIcon } from '@/components/backoffice/icons'
import { Toast } from '@/components/backoffice/controls'
import { FiltersDropdown } from '@/components/backoffice/filters-dropdown'
import { HelpHint } from '@/components/backoffice/help-hint'
import { ClassGroupForm, type ClassGroupFormOutcome } from './class-group-form'
import {
  ClassGroupRowActionsContext,
  ClassGroupTable,
  ClassGroupTableRow,
  classGroupColumnCount,
  type ClassGroupRowActions,
} from './class-group-table'
import { OpenSiblingSheet } from './open-sibling-sheet'
import {
  ClassGroupSelectionBar,
  ClassGroupSelectionContext,
  type BulkOutcome,
  type ClassGroupSelection,
} from './class-group-selection'
import { PeriodBar } from './period-bar'

type Sort = 'newest' | 'oldest'

const ALL = 'all'

/** The start filter's option for drafts that have no dates yet. */
const NO_DATES = 'none'

const STATUSES: ClassGroupStatus[] = ['draft', 'enrolling', 'in_progress', 'finished', 'closed']

/**
 * Current: being sold or taught — the day-to-day half of the screen. The same
 * two statuses "vigente" means in Matrículas and Alumnos (OOC-113), so the
 * word never covers two different sets. A draft is not on offer yet: it gets
 * its own fold, and a finished or closed class group goes below.
 */
const CURRENT: ReadonlySet<ClassGroupStatus> = new Set(['enrolling', 'in_progress'])
const ENDED: ReadonlySet<ClassGroupStatus> = new Set(['finished', 'closed'])

/**
 * Closed groups only grow — a year of class groups would push the active list
 * off the screen. Ten a page keeps the section scannable.
 */
const CLOSED_PAGE_SIZE = 10

const selectClass =
  'rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink outline-none transition focus:border-brand-blue focus:ring-2 focus:ring-brand-blue/15'

/**
 * Class group directory of one sales period (the period is picked above, in
 * `PeriodBar`, and travels in the URL): drafts, enrolling and running groups up
 * top, folded by language, and the finished ones in their own section below.
 *
 * The period already narrows the list to a few dozen rows, so search and the
 * language/start/status filters run in the browser over what the server sent.
 *
 * The period and the start are two different questions (OOC-93): the period is
 * the sales campaign a class group was sold in; the start is the month its
 * classes begin. A period sells groups that start on several dates, so "which
 * groups start in November" is the start filter, never the period.
 *
 * Creating writes through `apps/api` and re-reads the page — the browser never
 * builds a row it did not get from Postgres (CLAUDE.md §8).
 */
export function ClassGroupsView({
  items,
  courses,
  periods,
  teachers,
  selectedPeriodId,
  canManage,
  canManagePeriods,
  canRetire,
  pendingCount,
}: {
  items: ClassGroupItem[]
  courses: CourseRow[]
  periods: AcademicPeriodItem[]
  /** The roster for the form's teacher picker; null when unreadable or not needed. */
  teachers: TeacherOption[] | null
  selectedPeriodId: string | null
  canManage: boolean
  /** Opens, edits and duplicates periods — not every class-group writer does (OOC-95). */
  canManagePeriods: boolean
  /**
   * Retires and deletes, one or many at once — the same who retire on the
   * class group page (`canRetireCatalogEntry`).
   */
  canRetire: boolean
  /**
   * Class groups waiting for a teacher, every period (OOC-97) — the same
   * number as the Pending tab, so the two screens never disagree. Null when
   * the read failed.
   */
  pendingCount: number | null
}) {
  const t = useTranslations('bo')
  const locale = useLocale() as Locale
  const router = useRouter()
  const pathname = usePathname()

  const [query, setQuery] = useState('')
  const [language, setLanguage] = useState(ALL)
  /** A `2026-11` month key, `NO_DATES`, or `ALL`. */
  const [start, setStart] = useState(ALL)
  const [status, setStatus] = useState<ClassGroupStatus | typeof ALL>(ALL)
  const [sort, setSort] = useState<Sort>('newest')
  /** Only the class groups nobody is allocated to yet (OOC-80). */
  const [unassigned, setUnassigned] = useState(false)
  /** Only the almost-full class groups (OOC-216). */
  const [almostFull, setAlmostFull] = useState(false)
  /**
   * Language groups the user opened. Everything starts closed: with ~10
   * languages the open list is longer than a screen, and the first thing you
   * want is to find your language, not to scroll past the other nine.
   */
  const [opened, setOpened] = useState<string[]>([])
  const [closedPage, setClosedPage] = useState(0)
  const [draftsOpen, setDraftsOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  /** The row whose hour gets another class group (OOC-217); null = sheet closed. */
  const [siblingOf, setSiblingOf] = useState<ClassGroupItem | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  /** Rows ticked to retire or delete together (23/11/2026). */
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())

  /**
   * Switching period resets the filters. They are picked from what the last
   * period holds — a start month, a language — and kept across the switch
   * they hid every row while the select, with no matching option any more,
   * showed "All". Adjusted during render, not in an effect, so the stale
   * filter never paints.
   */
  const [filtersPeriodId, setFiltersPeriodId] = useState(selectedPeriodId)
  if (filtersPeriodId !== selectedPeriodId) {
    setFiltersPeriodId(selectedPeriodId)
    setQuery('')
    setLanguage(ALL)
    setStart(ALL)
    setStatus(ALL)
    setUnassigned(false)
    setAlmostFull(false)
    setClosedPage(0)
    setSelected(new Set())
  }

  const activeCourses = courses.filter((course) => course.active)

  const languages = useMemo(
    () => [...new Set(items.map((row) => row.language))].sort((a, b) => a.localeCompare(b)),
    [items],
  )

  /** The months class groups of this period start in, earliest first. */
  const startMonths = useMemo(
    () =>
      [...new Set(items.flatMap((row) => (row.startsOn ? [row.startsOn.slice(0, 7)] : [])))].sort(),
    [items],
  )
  const hasUndated = items.some((row) => row.startsOn === null)

  const activeFilters =
    (language !== ALL ? 1 : 0) +
    (start !== ALL ? 1 : 0) +
    (status !== ALL ? 1 : 0) +
    (unassigned ? 1 : 0) +
    (almostFull ? 1 : 0)
  const narrowed = query.trim() !== '' || activeFilters > 0

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return items.filter((row) => {
      if (language !== ALL && row.language !== language) return false
      if (start !== ALL) {
        const month = row.startsOn?.slice(0, 7) ?? NO_DATES
        if (month !== start) return false
      }
      if (status !== ALL && row.status !== status) return false
      // Some module run with nobody to teach it (OOC-156).
      if (unassigned && !row.teacherMissing) return false
      if (almostFull && !row.almostFull) return false
      if (!needle) return true
      return [
        row.courseName,
        row.code,
        ...row.modules.flatMap((run) => [run.teacherName, run.legacyTeacherName]),
      ]
        .join(' ')
        .toLowerCase()
        .includes(needle)
    })
  }, [items, query, language, start, status, unassigned, almostFull])

  /** By start date; a draft without dates goes last either way, then by code. */
  const sorted = useMemo(() => {
    const direction = sort === 'newest' ? -1 : 1
    return [...filtered].sort((a, b) => {
      if (a.startsOn !== b.startsOn) {
        if (a.startsOn === null) return 1
        if (b.startsOn === null) return -1
        return direction * a.startsOn.localeCompare(b.startsOn)
      }
      return a.code.localeCompare(b.code)
    })
  }, [filtered, sort])

  const activeByLanguage = useMemo(() => {
    const map = new Map<string, { id: string; groups: ClassGroupItem[] }>()
    for (const row of sorted) {
      if (!CURRENT.has(row.status)) continue
      const entry = map.get(row.language) ?? { id: row.language, groups: [] }
      entry.groups.push(row)
      map.set(row.language, entry)
    }
    return [...map.values()]
      .map((entry) => ({
        ...entry,
        // Seats rolled up per language: the divider carries the number so a
        // folded language still says whether it is filling up.
        seatsTaken: entry.groups.reduce((sum, row) => sum + row.seatsTaken, 0),
        seatsOver: entry.groups.reduce((sum, row) => sum + row.seatsOver, 0),
        capacity: entry.groups.reduce((sum, row) => sum + row.capacity, 0),
      }))
      .sort((a, b) => a.id.localeCompare(b.id))
  }, [sorted])

  const drafts = useMemo(() => sorted.filter((row) => row.status === 'draft'), [sorted])
  const closed = useMemo(() => sorted.filter((row) => ENDED.has(row.status)), [sorted])
  const activeCount = activeByLanguage.reduce((sum, entry) => sum + entry.groups.length, 0)

  /**
   * The page is clamped instead of reset by an effect: a filter that shrinks
   * the list would otherwise leave the user staring at an empty page, and an
   * effect for that would render twice on every keystroke.
   */
  const closedPageCount = Math.max(1, Math.ceil(closed.length / CLOSED_PAGE_SIZE))
  const currentClosedPage = Math.min(closedPage, closedPageCount - 1)
  const closedPageRows = closed.slice(
    currentClosedPage * CLOSED_PAGE_SIZE,
    currentClosedPage * CLOSED_PAGE_SIZE + CLOSED_PAGE_SIZE,
  )

  /* Only ticked rows still on the list count: a refresh or a period switch
     drops the rest without a stale count. */
  const selectedRows = useMemo(() => items.filter((row) => selected.has(row.id)), [items, selected])

  /* The checkboxes are always there for who can retire — no mode to switch
     on first. */
  const selection: ClassGroupSelection | null = canRetire
    ? {
        selected,
        toggle: (id) =>
          setSelected((current) => {
            const next = new Set(current)
            if (next.has(id)) next.delete(id)
            else next.add(id)
            return next
          }),
        setMany: (ids, on) =>
          setSelected((current) => {
            const next = new Set(current)
            for (const id of ids) {
              if (on) next.add(id)
              else next.delete(id)
            }
            return next
          }),
      }
    : null
  /* "Abrir otra aula en este horario" on each row, for who opens class groups (OOC-217). */
  const rowActions: ClassGroupRowActions | null = canManage ? { openSibling: setSiblingOf } : null
  const columnCount = classGroupColumnCount(selection !== null, rowActions !== null)
  /* The header checkbox ticks what is on screen: a folded language stays as it is. */
  const activeVisibleIds = activeByLanguage.flatMap((entry) =>
    narrowed || opened.includes(entry.id) ? entry.groups.map((row) => row.id) : [],
  )

  function clearSelection() {
    setSelected(new Set())
  }

  function bulkDone(outcome: BulkOutcome) {
    clearSelection()
    setToast(
      [
        t(outcome.action === 'retire' ? 'class_groups.bulk_retired' : 'class_groups.bulk_deleted', {
          count: outcome.done,
        }),
        ...(outcome.left > 0
          ? [
              t(outcome.action === 'retire' ? 'class_groups.bulk_retire_left' : 'class_groups.bulk_delete_left', {
                count: outcome.left,
              }),
            ]
          : []),
      ].join(' '),
    )
    router.refresh()
  }

  const allOpen = activeByLanguage.length > 0 && opened.length >= activeByLanguage.length

  function toggleAll() {
    setOpened(allOpen ? [] : activeByLanguage.map((entry) => entry.id))
  }

  function toggleLanguage(id: string) {
    setOpened((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    )
  }

  function clearFilters() {
    setLanguage(ALL)
    setStart(ALL)
    setStatus(ALL)
    setUnassigned(false)
    setAlmostFull(false)
  }

  function created(_id: string, outcome: ClassGroupFormOutcome) {
    setCreating(false)
    setSiblingOf(null)
    // A new class group hidden by the search, a filter or a closed fold would
    // read as "nothing happened". Clear the view and open its language.
    setQuery('')
    clearFilters()
    const courseLanguage = courses.find((course) => course.id === outcome.courseId)?.language.name
    if (outcome.status === 'draft') setDraftsOpen(true)
    if (courseLanguage) {
      setOpened((current) => (current.includes(courseLanguage) ? current : [...current, courseLanguage]))
    }
    setToast(
      outcome.count > 1
        ? t(
            outcome.status === 'draft'
              ? 'class_groups.created_many_draft'
              : 'class_groups.created_many_open',
            { count: outcome.count },
          )
        : t(outcome.status === 'draft' ? 'class_groups.created_draft' : 'class_groups.created_open'),
    )
    if (outcome.academicPeriodId !== selectedPeriodId) {
      router.push(`${pathname}?period=${encodeURIComponent(outcome.academicPeriodId)}`)
    }
    router.refresh()
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Two rows with two jobs: the period decides what the screen holds,
          next to what you can do with it; search and filters narrow within. */}
      <Toolbar>
        <PeriodBar periods={periods} selectedId={selectedPeriodId} canManage={canManagePeriods} />

        {canManage && (
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="ml-auto inline-flex min-h-tap items-center gap-1.5 rounded-lg bg-brand-blue px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-brand-blue-deep"
          >
            <BoIcon name="plus" size={16} />
            {t('class_groups.new_class_group')}
          </button>
        )}
      </Toolbar>

      <Toolbar>
        <label className={toolbarSearchClass}>
          <span className="sr-only">{t('class_groups.search_label')}</span>
          <BoIcon
            name="search"
            size={16}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('class_groups.search_placeholder')}
            className="w-full rounded-lg border border-line bg-white py-2 pl-9 pr-3 text-sm text-ink outline-none transition placeholder:text-muted-foreground focus:border-brand-blue focus:ring-2 focus:ring-brand-blue/15"
          />
        </label>

        <FiltersDropdown
          label={t('class_groups.filters')}
          count={activeFilters}
          panelClassName="flex-wrap items-end gap-3"
        >
          <label className="flex min-w-40 flex-1 flex-col gap-1">
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {t('class_groups.filter_language')}
            </span>
            <select
              value={language}
              onChange={(event) => setLanguage(event.target.value)}
              className={selectClass}
            >
              <option value={ALL}>{t('class_groups.filter_all')}</option>
              {languages.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>

          <label className="flex min-w-40 flex-1 flex-col gap-1">
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {t('class_groups.filter_start')}
            </span>
            <select
              value={start}
              onChange={(event) => setStart(event.target.value)}
              className={selectClass}
            >
              <option value={ALL}>{t('class_groups.filter_all')}</option>
              {startMonths.map((month) => (
                <option key={month} value={month}>
                  {formatMonthLong(month, locale)}
                </option>
              ))}
              {hasUndated && <option value={NO_DATES}>{t('class_groups.no_dates')}</option>}
            </select>
          </label>

          <label className="flex min-w-40 flex-1 flex-col gap-1">
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {t('class_groups.col_status')}
            </span>
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value as ClassGroupStatus | typeof ALL)}
              className={selectClass}
            >
              <option value={ALL}>{t('class_groups.filter_all')}</option>
              {STATUSES.map((item) => (
                <option key={item} value={item}>
                  {t(`class_group_status.${item}`)}
                </option>
              ))}
            </select>
          </label>

          <label className="flex min-h-tap items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              checked={unassigned}
              onChange={(event) => setUnassigned(event.target.checked)}
              className="size-4 accent-brand-blue"
            />
            {t('class_groups.filter_unassigned')}
          </label>

          <span className="flex min-h-tap items-center gap-2 text-sm text-ink">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={almostFull}
                onChange={(event) => setAlmostFull(event.target.checked)}
                className="size-4 accent-brand-blue"
              />
              {t('class_groups.filter_almost_full')}
            </label>
            <HelpHint what={t('help.almost_full_what')} how={t('help.almost_full_how')} />
          </span>

          {activeFilters > 0 && (
            <button
              type="button"
              onClick={clearFilters}
              className="rounded-lg border border-line px-3 py-2 text-sm font-semibold text-muted-foreground transition hover:text-ink"
            >
              {t('class_groups.clear_filters')}
            </button>
          )}
        </FiltersDropdown>

        <button
          type="button"
          onClick={() => setSort(sort === 'newest' ? 'oldest' : 'newest')}
          className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold text-muted-foreground transition hover:text-ink"
        >
          <BoIcon name="sort" size={16} />
          {t(sort === 'newest' ? 'class_groups.sort_newest' : 'class_groups.sort_oldest')}
        </button>

      </Toolbar>

      {creating &&
        (activeCourses.length === 0 ? (
          // Nothing to open a class group on: say what is missing instead of a
          // form whose first select is empty. A missing period is not this
          // case — the form creates one.
          <Card className="flex flex-wrap items-center gap-3 p-4">
            <p className="flex flex-1 items-start gap-2 text-sm text-ink">
              <BoIcon name="alert" size={16} className="mt-0.5 shrink-0 text-amber-700" />
              {t('class_groups.no_courses')}
            </p>
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="inline-flex min-h-tap items-center rounded-lg border border-line px-3.5 py-2 text-sm font-semibold text-muted-foreground transition hover:text-ink"
            >
              {t('class_groups.cancel')}
            </button>
          </Card>
        ) : (
          <ClassGroupForm
            mode="create"
            courses={courses}
            periods={periods}
            teachers={teachers}
            defaultPeriodId={selectedPeriodId}
            onDone={created}
            onCancel={() => setCreating(false)}
          />
        ))}

      {/* The teacher queue lives in its own tab, every period; this only
          points there, with the same number (OOC-97). */}
      {pendingCount !== null && pendingCount > 0 && (
        <Card className="flex flex-wrap items-center gap-3 p-4">
          <p className="flex flex-1 items-start gap-2 text-sm text-ink">
            <BoIcon name="alert" size={16} className="mt-0.5 shrink-0 text-amber-700" />
            {t('class_groups.pending_banner', { count: pendingCount })}
          </p>
          <Link
            href="/backoffice/pending-class-groups"
            className="inline-flex min-h-tap items-center rounded-lg border border-line px-3.5 py-2 text-sm font-semibold text-muted-foreground transition hover:text-ink"
          >
            {t('class_groups.pending_show')}
          </Link>
        </Card>
      )}

      {/* Right above the lists and pinned under the header while scrolling:
          where the ticking happens, never at a window edge that may be off
          screen. */}
      {selectedRows.length > 0 && (
        <ClassGroupSelectionBar rows={selectedRows} onClear={clearSelection} onDone={bulkDone} />
      )}

      <ClassGroupSelectionContext.Provider value={selection}>
      <ClassGroupRowActionsContext.Provider value={rowActions}>
      {/* Enrolling and running, folded by language */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h2 className="text-base font-semibold text-ink">{t('class_groups.active_title')}</h2>
          <span className="text-sm text-muted-foreground">
            {t('class_groups.group_count', { count: activeCount })}
          </span>
          {activeByLanguage.length > 1 && (
            <button
              type="button"
              onClick={toggleAll}
              className="ml-auto text-xs font-semibold text-muted-foreground transition hover:text-brand-blue"
            >
              {t(allOpen ? 'class_groups.collapse_all' : 'class_groups.expand_all')}
            </button>
          )}
        </div>

        {activeByLanguage.length === 0 ? (
          <Card className="p-4">
            <EmptyState
              icon={narrowed ? 'search' : 'courses'}
              title={t(narrowed ? 'class_groups.empty_search_title' : 'class_groups.empty_active_title')}
              body={t(narrowed ? 'class_groups.empty_search_body' : 'class_groups.empty_active_body')}
            />
          </Card>
        ) : (
          <Card>
            <ClassGroupTable rowIds={activeVisibleIds}>
              {activeByLanguage.map((entry) => {
                /* A search that hid its own matches behind a closed fold would
                   read as no result at all. */
                const open = narrowed || opened.includes(entry.id)
                return (
                  <tbody key={entry.id}>
                    {/* Language divider doubles as the fold control. One table
                        for every language keeps the columns aligned. */}
                    <tr>
                      <td
                        colSpan={columnCount}
                        className="border-y border-line bg-slate-50/80 p-0"
                      >
                        <button
                          type="button"
                          onClick={() => toggleLanguage(entry.id)}
                          aria-expanded={open}
                          className="flex min-h-tap w-full items-center gap-2 px-4 py-1.5 text-left transition hover:bg-slate-100 focus:outline-none focus-visible:bg-slate-100"
                        >
                          <BoIcon
                            name="chevron-down"
                            size={14}
                            className={`text-muted-foreground transition-transform ${
                              open ? '' : '-rotate-90'
                            }`}
                          />
                          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            {entry.id}
                          </span>
                          <span className="text-xs text-muted-foreground/70">
                            {t('class_groups.group_count', { count: entry.groups.length })}
                          </span>
                          <span className="ml-auto text-xs tabular-nums text-muted-foreground/70">
                            {`${entry.seatsTaken} / ${entry.capacity}`}
                            {entry.seatsOver > 0 &&
                              ` ${t('class_groups.seats_over', { count: entry.seatsOver })}`}
                          </span>
                        </button>
                      </td>
                    </tr>

                    {open && entry.groups.map((row) => <ClassGroupTableRow key={row.id} row={row} />)}
                  </tbody>
                )
              })}
            </ClassGroupTable>
          </Card>
        )}
      </section>

      {/* Drafts: not on offer yet, so out of the current list. Hidden when
          there are none — an empty fold is one more thing to read. */}
      {drafts.length > 0 && (
        <Card as="section">
          <details open={draftsOpen} onToggle={(event) => setDraftsOpen(event.currentTarget.open)}>
            <summary className="flex min-h-tap cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3.5 [&::-webkit-details-marker]:hidden">
              <BoIcon name="chevron-down" size={16} className="text-muted-foreground" />
              <span className="text-sm font-semibold text-ink">{t('class_groups.drafts_title')}</span>
              <span className="text-xs text-muted-foreground">
                {t('class_groups.group_count', { count: drafts.length })}
              </span>
              <span className="basis-full text-xs text-muted-foreground sm:basis-auto">
                {t('class_groups.drafts_hint')}
              </span>
            </summary>
            <ClassGroupTable rowIds={drafts.map((row) => row.id)}>
              <tbody>
                {drafts.map((row) => (
                  <ClassGroupTableRow key={row.id} row={row} />
                ))}
              </tbody>
            </ClassGroupTable>
          </details>
        </Card>
      )}

      {/* Finished + closed */}
      <section className="flex flex-col gap-3">
        <Card as="section">
          <details>
            <summary className="flex min-h-tap cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3.5 [&::-webkit-details-marker]:hidden">
              <BoIcon name="chevron-down" size={16} className="text-muted-foreground" />
              <span className="text-sm font-semibold text-ink">{t('class_groups.closed_title')}</span>
              <span className="text-xs text-muted-foreground">
                {t('class_groups.group_count', { count: closed.length })}
              </span>
            </summary>

            {closed.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  icon="doc"
                  title={t('class_groups.empty_closed_title')}
                  body={t('class_groups.empty_closed_body')}
                />
              </div>
            ) : (
              <>
                <ClassGroupTable rowIds={closedPageRows.map((row) => row.id)}>
                  <tbody>
                    {closedPageRows.map((row) => (
                      <ClassGroupTableRow key={row.id} row={row} />
                    ))}
                  </tbody>
                </ClassGroupTable>

                {closedPageCount > 1 && (
                  <Pager
                    page={currentClosedPage}
                    pageCount={closedPageCount}
                    status={t('class_groups.page_status', {
                      from: currentClosedPage * CLOSED_PAGE_SIZE + 1,
                      to: currentClosedPage * CLOSED_PAGE_SIZE + closedPageRows.length,
                      total: closed.length,
                    })}
                    prevLabel={t('class_groups.page_prev')}
                    nextLabel={t('class_groups.page_next')}
                    onChange={setClosedPage}
                  />
                )}
              </>
            )}
          </details>
        </Card>
      </section>

      </ClassGroupRowActionsContext.Provider>
      </ClassGroupSelectionContext.Provider>

      <OpenSiblingSheet
        source={siblingOf}
        courses={courses}
        periods={periods}
        teachers={teachers}
        onDone={created}
        onClose={() => setSiblingOf(null)}
      />

      <Toast message={toast} onDismiss={() => setToast(null)} />
    </div>
  )
}
