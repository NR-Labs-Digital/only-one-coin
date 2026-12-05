import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { Link } from '@/i18n/navigation'
import { getStaffSession } from '@/lib/backoffice/session'
import {
  canAssignSupervision,
  canExportSupervision,
  canRecordSupervision,
  canViewAllSupervisions,
} from '@/lib/backoffice/permissions'
import { listSupervisionTeachers, listSupervisors } from '@/lib/backoffice/supervision'
import { listIncidentTypes, listIncidents, type IncidentRow } from '@/lib/backoffice/supervision-incidents'
import { formatDate, type Locale } from '@/lib/format'
import { Card, EmptyState, PageHeader, StatusBadge, TableShell, tdClass, thClass } from '@/components/backoffice/ui'
import { tabClass, tabStripClass } from '@/components/backoffice/tab-strip'
import { HelpHint } from '@/components/backoffice/help-hint'
import { SupervisionTabs } from '../supervision-tabs'
import { SupervisionExportButton } from '../export-button'
import { limaToday } from '@/lib/backoffice/supervision-export'

const TABS = ['mine', 'all'] as const
type Tab = (typeof TABS)[number]
type T = Awaited<ReturnType<typeof getTranslations<'bo'>>>

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const BASE = '/backoffice/supervision/incidents'
const filterClass =
  'min-h-tap w-full rounded-lg border border-line bg-white px-3 py-1.5 text-sm text-ink outline-none focus:border-brand-blue sm:min-h-0 sm:w-auto'
const pageLinkClass =
  'inline-flex min-h-tap items-center rounded-lg border border-line bg-white px-3 py-1.5 text-sm font-semibold text-muted-foreground transition hover:text-ink'

/**
 * Incidents (OOC-173): a teacher's lapses outside the observed class, newest
 * day first, with the summary of the whole filter on top — counts by teacher
 * and type, points and GRAVE. *Mis incidencias* is the session's; *Todas*,
 * everyone's (`supervision.view_all`). Filters ride the query string; a
 * malformed one is dropped, never an error screen.
 */
export default async function SupervisionIncidentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('bo')
  const staff = await getStaffSession()
  const records = canRecordSupervision(staff)
  const readsAll = canViewAllSupervisions(staff)
  if (!records && !readsAll) notFound()

  const query = await searchParams
  const tabs = TABS.filter((tab) => (tab === 'mine' ? records : readsAll))
  const tabRaw = one(query.tab) as Tab | undefined
  const tab: Tab = tabRaw && tabs.includes(tabRaw) ? tabRaw : tabs[0]!
  const page = Math.max(1, Number.parseInt(one(query.page) ?? '1', 10) || 1)
  const monthRaw = one(query.month) ?? ''
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(monthRaw) ? monthRaw : ''
  const uuidOf = (raw: string | undefined) => (raw && UUID.test(raw) ? raw : '')
  const teacherId = uuidOf(one(query.teacher))
  const typeId = uuidOf(one(query.type))
  const recordedByUserId = tab === 'all' ? (one(query.recorder) ?? '').slice(0, 200) : ''

  const [result, teachers, types, supervisors] = await Promise.all([
    listIncidents(tab, page, {
      ...(month ? { month } : {}),
      ...(teacherId ? { teacherId } : {}),
      ...(typeId ? { typeId } : {}),
      ...(recordedByUserId ? { recordedByUserId } : {}),
    }),
    listSupervisionTeachers(),
    listIncidentTypes(),
    tab === 'all' && canAssignSupervision(staff) ? listSupervisors() : Promise.resolve(null),
  ])
  const pageCount = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1

  const hrefOf = (value: Tab, toPage = 1, keepFilters = true) => {
    const next = new URLSearchParams()
    if (value !== tabs[0]) next.set('tab', value)
    if (keepFilters) {
      if (month) next.set('month', month)
      if (teacherId) next.set('teacher', teacherId)
      if (typeId) next.set('type', typeId)
      if (value === 'all' && recordedByUserId) next.set('recorder', recordedByUserId)
    }
    if (toPage > 1) next.set('page', String(toPage))
    const suffix = next.toString()
    return suffix ? `${BASE}?${suffix}` : BASE
  }

  const columns = [
    t('supervision.incidents.col_date'),
    t('supervision.incidents.col_teacher'),
    t('supervision.incidents.col_type'),
    t('supervision.incidents.col_points'),
    ...(tab === 'all' ? [t('supervision.incidents.col_recorded_by')] : []),
    t('supervision.incidents.col_what'),
  ]

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('supervision.title')}
        actions={
          <span className="flex items-center gap-2">
            <HelpHint what={t('help.supervision_incidents_what')} how={t('help.supervision_incidents_how')} />
            {records && (
              <Link
                href="/backoffice/supervision/incidents/new"
                className="inline-flex min-h-tap items-center rounded-lg bg-brand-blue px-3.5 py-1.5 text-sm font-semibold text-white transition hover:bg-brand-blue-deep"
              >
                {t('supervision.incidents.new')}
              </Link>
            )}
          </span>
        }
      />
      <SupervisionTabs />

      {tabs.length > 1 && (
        <nav className={tabStripClass}>
          {tabs.map((value) => (
            <Link key={value} href={hrefOf(value)} aria-current={tab === value ? 'page' : undefined} className={tabClass(tab === value)}>
              {t(`supervision.incidents.tab_${value}`)}
            </Link>
          ))}
        </nav>
      )}

      <form method="get" className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
        {tab !== tabs[0] && <input type="hidden" name="tab" value={tab} />}
        <label className="flex flex-col gap-1 text-sm font-semibold text-ink">
          {t('supervision.incidents.filter_month')}
          <input type="month" name="month" defaultValue={month} className={filterClass} />
        </label>
        {teachers && teachers.length > 0 && (
          <label className="flex flex-col gap-1 text-sm font-semibold text-ink">
            {t('supervision.history.filter_teacher')}
            <select name="teacher" defaultValue={teacherId} className={filterClass}>
              <option value="">{t('supervision.history.all_teachers')}</option>
              {teachers.map((teacher) => (
                <option key={teacher.id} value={teacher.id}>
                  {teacher.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {types && types.length > 0 && (
          <label className="flex flex-col gap-1 text-sm font-semibold text-ink">
            {t('supervision.incidents.filter_type')}
            <select name="type" defaultValue={typeId} className={filterClass}>
              <option value="">{t('supervision.incidents.all_types')}</option>
              {types.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {supervisors && supervisors.length > 0 && (
          <label className="flex flex-col gap-1 text-sm font-semibold text-ink">
            {t('supervision.incidents.filter_recorder')}
            <select name="recorder" defaultValue={recordedByUserId} className={filterClass}>
              <option value="">{t('supervision.incidents.all_recorders')}</option>
              {supervisors.map((supervisor) => (
                <option key={supervisor.userId} value={supervisor.userId}>
                  {supervisor.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <span className="flex gap-2">
          <button
            type="submit"
            className="inline-flex min-h-tap items-center rounded-lg bg-brand-blue px-3.5 py-1.5 text-sm font-semibold text-white transition hover:bg-brand-blue-deep"
          >
            {t('supervision.history.apply')}
          </button>
          {(month || teacherId || typeId || recordedByUserId) && (
            <Link href={hrefOf(tab, 1, false)} className={pageLinkClass}>
              {t('supervision.history.clear')}
            </Link>
          )}
        </span>
        {/* Everyone's incidents only: the export is coordination's tool (OOC-179). */}
        {tab === 'all' && canExportSupervision(staff) && (
          <span className="sm:ml-auto">
            <SupervisionExportButton
              view="incidents"
              query={{ month, teacherId, typeId, recordedByUserId }}
              fileName={t('supervision.export.file_incidents', { date: month || limaToday() })}
            />
          </span>
        )}
      </form>

      {result === null ? (
        <Card className="p-4">
          <EmptyState icon="alert" title={t('supervision.incidents.load_error')} body={t('class_groups.load_error_body')} />
        </Card>
      ) : (
        <>
          <Card className="flex flex-col gap-3 p-4">
            <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
              {t('supervision.incidents.summary_title', { total: result.summary.total, points: result.summary.points, grave: result.summary.grave })}
              <HelpHint what={t('help.supervision_incident_summary_what')} how={t('help.supervision_incident_summary_how')} />
            </span>
            {result.summary.total > 0 && (
              <div className="grid gap-4 sm:grid-cols-2">
                <SummaryList
                  title={t('supervision.incidents.by_teacher')}
                  rows={result.summary.byTeacher.map((row) => ({
                    key: row.teacherId,
                    label: row.teacherName,
                    detail: t('supervision.incidents.summary_row_teacher', { count: row.count, points: row.points, grave: row.grave }),
                  }))}
                />
                <SummaryList
                  title={t('supervision.incidents.by_type')}
                  rows={result.summary.byType.map((row) => ({
                    key: row.typeId,
                    label: row.typeName,
                    detail: t('supervision.incidents.summary_row_type', { count: row.count, points: row.points }),
                  }))}
                />
              </div>
            )}
          </Card>

          {result.items.length === 0 ? (
            <Card className="p-4">
              <EmptyState icon="check" title={t('supervision.incidents.empty_title')} body={t('supervision.incidents.empty_body')} />
            </Card>
          ) : (
            <Card>
              <TableShell columns={columns}>
                <thead>
                  <tr>
                    {columns.map((label) => (
                      <th key={label} className={thClass}>
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.items.map((row) => (
                    <IncidentTableRow
                      key={row.id}
                      row={row}
                      showRecorder={tab === 'all'}
                      opensDetail={records}
                      locale={locale as Locale}
                      t={t}
                    />
                  ))}
                </tbody>
              </TableShell>
              {pageCount > 1 && (
                <nav className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3">
                  <span className="text-xs text-muted-foreground">
                    {t('supervision.incidents.page_status', { page: result.page, pages: pageCount, total: result.total })}
                  </span>
                  <span className="flex gap-2">
                    {result.page > 1 && (
                      <Link href={hrefOf(tab, result.page - 1)} className={pageLinkClass}>
                        {t('supervision.page_prev')}
                      </Link>
                    )}
                    {result.page < pageCount && (
                      <Link href={hrefOf(tab, result.page + 1)} className={pageLinkClass}>
                        {t('supervision.page_next')}
                      </Link>
                    )}
                  </span>
                </nav>
              )}
            </Card>
          )}
        </>
      )}
    </div>
  )
}

function SummaryList({ title, rows }: { title: string; rows: { key: string; label: string; detail: string }[] }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</span>
      <ul className="flex flex-col gap-1 text-sm">
        {rows.map((row) => (
          <li key={row.key} className="flex justify-between gap-3">
            <span className="min-w-0 truncate text-ink">{row.label}</span>
            <span className="shrink-0 text-muted-foreground">{row.detail}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function IncidentTableRow({
  row,
  showRecorder,
  opensDetail,
  locale,
  t,
}: {
  row: IncidentRow
  showRecorder: boolean
  /** The detail route is `record_own`: who only reads everyone's sees the row without a link to a 404. */
  opensDetail: boolean
  locale: Locale
  t: T
}) {
  return (
    <tr>
      <td className={tdClass}>
        {opensDetail ? (
          <Link href={`${BASE}/${row.id}`} className="font-semibold text-brand-blue hover:underline">
            {formatDate(row.incidentDate, locale)}
          </Link>
        ) : (
          <span className="font-semibold">{formatDate(row.incidentDate, locale)}</span>
        )}
      </td>
      <td className={tdClass}>{row.teacherName}</td>
      <td className={tdClass}>{row.typeName}</td>
      <td className={tdClass}>
        {row.grave ? <StatusBadge tone="danger" label={t('supervision.incidents.grave')} /> : row.points}
      </td>
      {showRecorder && <td className={tdClass}>{row.recordedByName ?? '—'}</td>}
      <td className={`${tdClass} max-w-xs truncate text-muted-foreground`}>{row.description}</td>
    </tr>
  )
}
