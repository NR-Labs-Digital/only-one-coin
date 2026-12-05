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
import {
  listSupervisions,
  listSupervisionTeachers,
  listSupervisors,
  type SupervisionRow,
} from '@/lib/backoffice/supervision'
import { slotsLabel } from '@/lib/backoffice/schedule'
import { formatDate, type Locale } from '@/lib/format'
import { Card, EmptyState, PageHeader, StatusBadge, TableShell, tdClass, thClass } from '@/components/backoffice/ui'
import { tabClass, tabStripClass } from '@/components/backoffice/tab-strip'
import { HelpHint } from '@/components/backoffice/help-hint'
import { SupervisionTabs } from '../supervision-tabs'
import { SupervisionExportButton } from '../export-button'
import { limaToday } from '@/lib/backoffice/supervision-export'

const TABS = ['mine', 'all'] as const
type Tab = (typeof TABS)[number]

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

const pageLinkClass =
  'inline-flex min-h-tap items-center rounded-lg border border-line bg-white px-3 py-1.5 text-sm font-semibold text-muted-foreground transition hover:text-ink'

const filterClass =
  'min-h-tap w-full rounded-lg border border-line bg-white px-3 py-1.5 text-sm text-ink outline-none focus:border-brand-blue sm:min-h-0 sm:w-auto'

/**
 * The supervision history (OOC-168, filters since OOC-172), the newest class
 * day first. *Mis supervisiones* is the session's own; *Todas*, every
 * supervisor's, for who holds `supervision.view_all` — and the only tab of who
 * holds just that. Month and teacher filter both; the supervisor filter shows
 * in *Todas* when the supervisor list can be read (who assigns).
 */
export default async function SupervisionHistoryPage({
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
  const teacherId = one(query.teacher) ?? ''
  const supervisorUserId = tab === 'all' ? (one(query.supervisor) ?? '') : ''

  const [result, teachers, supervisors] = await Promise.all([
    listSupervisions(tab, page, {
      ...(month ? { month } : {}),
      ...(teacherId ? { teacherId } : {}),
      ...(supervisorUserId ? { supervisorUserId } : {}),
    }),
    listSupervisionTeachers(),
    tab === 'all' && canAssignSupervision(staff) ? listSupervisors() : Promise.resolve(null),
  ])
  const pageCount = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1

  const hrefOf = (value: Tab, toPage = 1) => {
    const next = new URLSearchParams()
    if (value !== tabs[0]) next.set('tab', value)
    if (month) next.set('month', month)
    if (teacherId) next.set('teacher', teacherId)
    if (value === 'all' && supervisorUserId) next.set('supervisor', supervisorUserId)
    if (toPage > 1) next.set('page', String(toPage))
    const suffix = next.toString()
    return suffix ? `/backoffice/supervision/history?${suffix}` : '/backoffice/supervision/history'
  }

  const columns = [
    t('supervision.col_date'),
    t('supervision.col_teacher'),
    t('supervision.col_class'),
    t('supervision.col_schedule'),
    ...(tab === 'all' ? [t('supervision.col_supervisor')] : []),
    t('supervision.col_feedback'),
  ]

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('supervision.title')}
        actions={
          <span className="flex items-center gap-2">
            <HelpHint what={t('help.supervision_page_what')} how={t('help.supervision_page_how')} />
            {records && (
              <Link
                href="/backoffice/supervision/new"
                className="inline-flex min-h-tap items-center rounded-lg bg-brand-blue px-3.5 py-1.5 text-sm font-semibold text-white transition hover:bg-brand-blue-deep"
              >
                {t('supervision.new')}
              </Link>
            )}
          </span>
        }
      />

      <SupervisionTabs />

      {tabs.length > 1 && (
        <nav className={tabStripClass}>
          {tabs.map((value) => (
            <Link
              key={value}
              href={hrefOf(value)}
              aria-current={tab === value ? 'page' : undefined}
              className={tabClass(tab === value)}
            >
              {t(`supervision.tab_${value}`)}
            </Link>
          ))}
        </nav>
      )}

      <form method="get" className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
        {tab !== tabs[0] && <input type="hidden" name="tab" value={tab} />}
        <label className="flex flex-col gap-1 text-sm font-semibold text-ink">
          {t('supervision.history.filter_month')}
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
        {supervisors && supervisors.length > 0 && (
          <label className="flex flex-col gap-1 text-sm font-semibold text-ink">
            {t('supervision.assign.filter_supervisor')}
            <select name="supervisor" defaultValue={supervisorUserId} className={filterClass}>
              <option value="">{t('supervision.assign.all_supervisors')}</option>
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
          {(month || teacherId || supervisorUserId) && (
            <Link
              href={tab === tabs[0] ? '/backoffice/supervision/history' : `/backoffice/supervision/history?tab=${tab}`}
              className={pageLinkClass}
            >
              {t('supervision.history.clear')}
            </Link>
          )}
        </span>
        {/* Everyone's history only: the export is coordination's tool (OOC-179). */}
        {tab === 'all' && canExportSupervision(staff) && (
          <span className="sm:ml-auto">
            <SupervisionExportButton
              view="supervisions"
              query={{ month, teacherId, supervisorUserId }}
              fileName={t('supervision.export.file_supervisions', { date: month || limaToday() })}
            />
          </span>
        )}
      </form>

      {result === null ? (
        <Card className="p-4">
          <EmptyState icon="alert" title={t('supervision.load_error')} body={t('class_groups.load_error_body')} />
        </Card>
      ) : result.items.length === 0 ? (
        <Card className="p-4">
          <EmptyState
            icon="check"
            title={t('supervision.empty_title')}
            body={t(records && tab === 'mine' ? 'supervision.empty_body_mine' : 'supervision.empty_body_all')}
          />
        </Card>
      ) : (
        <Card>
          <TableShell columns={columns}>
            <thead>
              <tr>
                {columns.map((label, index) => (
                  <th key={label} className={thClass}>
                    {index === columns.length - 1 ? (
                      <span className="inline-flex items-center gap-1.5">
                        {label}
                        <HelpHint what={t('help.supervision_feedback_col_what')} how={t('help.supervision_feedback_col_how')} />
                      </span>
                    ) : (
                      label
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.items.map((row) => (
                <SupervisionTableRow
                  key={row.id}
                  row={row}
                  showSupervisor={tab === 'all'}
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
                {t('supervision.page_status', { page: result.page, pages: pageCount, total: result.total })}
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
    </div>
  )
}

function SupervisionTableRow({
  row,
  showSupervisor,
  opensDetail,
  locale,
  t,
}: {
  row: SupervisionRow
  showSupervisor: boolean
  /** The detail route is `record_own`: a cargo that only reads everyone's sees the row, without a link to a 404. */
  opensDetail: boolean
  locale: Locale
  t: Awaited<ReturnType<typeof getTranslations<'bo'>>>
}) {
  return (
    <tr>
      <td className={tdClass}>
        {opensDetail ? (
          <Link href={`/backoffice/supervision/${row.id}`} className="font-semibold text-brand-blue hover:underline">
            {formatDate(row.sessionDate, locale)}
          </Link>
        ) : (
          <span className="font-semibold">{formatDate(row.sessionDate, locale)}</span>
        )}
        <span className="block text-xs text-muted-foreground">{t('supervision.session_n', { n: row.sessionNumber })}</span>
      </td>
      <td className={tdClass}>{row.teacherName}</td>
      <td className={tdClass}>
        <span className="block">{row.courseName}</span>
        <span className="block text-xs text-muted-foreground">
          {[
            row.classGroupCode,
            row.fullCourse ? t('supervision.full_course') : row.module ? t('supervision.module_n', { n: row.module }) : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </td>
      <td className={tdClass}>{row.slots.length > 0 ? slotsLabel(row.slots, t) : t('supervision.no_schedule')}</td>
      {showSupervisor && <td className={tdClass}>{row.supervisorName ?? '—'}</td>}
      <td className={tdClass}>
        <StatusBadge
          tone={row.hasWrittenFeedback ? 'success' : 'neutral'}
          label={t(row.hasWrittenFeedback ? 'supervision.with_feedback' : 'supervision.without_feedback')}
        />
      </td>
    </tr>
  )
}
