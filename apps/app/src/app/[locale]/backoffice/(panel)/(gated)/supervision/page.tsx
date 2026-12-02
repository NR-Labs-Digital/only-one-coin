import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { Link, redirect } from '@/i18n/navigation'
import { getStaffSession } from '@/lib/backoffice/session'
import {
  canAssignSupervision,
  canManageSupervisionReports,
  canRecordSupervision,
  canViewAllSupervisions,
  canViewSupervisionMetrics,
} from '@/lib/backoffice/permissions'
import { getSupervisionAgenda, type AgendaEntry } from '@/lib/backoffice/supervision'
import { limaDayOf, parseDayParam, shiftDay } from '@/lib/backoffice/supervision-form'
import { slotsLabel } from '@/lib/backoffice/schedule'
import { formatDate, type Locale } from '@/lib/format'
import { Card, EmptyState, PageHeader, SectionTitle, StatusBadge } from '@/components/backoffice/ui'
import { HelpHint } from '@/components/backoffice/help-hint'
import { tabClass, tabStripClass } from '@/components/backoffice/tab-strip'
import { SupervisionTabs } from './supervision-tabs'

const SCOPES = ['mine', 'all'] as const
type Scope = (typeof SCOPES)[number]
type T = Awaited<ReturnType<typeof getTranslations<'bo'>>>

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

const navLinkClass =
  'inline-flex min-h-tap items-center rounded-lg border border-line bg-white px-3 py-1.5 text-sm font-semibold text-muted-foreground transition hover:text-ink'
const actionClass =
  'inline-flex min-h-tap items-center rounded-lg bg-brand-blue px-3 py-1.5 text-sm font-semibold text-white transition hover:bg-brand-blue-deep'
const linkClass = 'font-semibold text-brand-blue hover:underline'

/**
 * *Hoy* (OOC-172): the supervisor's day. The Classrooms of her running
 * classes to review, and her classes by time block — *Concluir* opens the
 * form with the class and the day; a class is marked supervised only for that
 * day. With `supervision.view_all`, *Todas las aulas* shows every
 * supervisor's. The day rides `?date=`; a bad one falls back to today.
 */
export default async function SupervisionTodayPage({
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
  if (!records && !readsAll) {
    // A cargo that only assigns (OOC-169) lands on the assignment board.
    if (canAssignSupervision(staff)) redirect({ href: '/backoffice/supervision/assignments', locale })
    // One who only reads the metrics (the analyst, OOC-214) lands on the pyramid.
    if (canViewSupervisionMetrics(staff)) redirect({ href: '/backoffice/supervision/pyramid', locale })
    // One who only makes the teacher reports (OOC-174) lands on them.
    if (canManageSupervisionReports(staff)) redirect({ href: '/backoffice/supervision/reports', locale })
    notFound()
  }

  const query = await searchParams
  const scope: Scope = !records || (readsAll && one(query.scope) === 'all') ? 'all' : 'mine'
  const today = limaDayOf(new Date())
  const day = parseDayParam(one(query.date), today)
  const agenda = await getSupervisionAgenda(scope, day)

  const hrefOf = (next: { day?: string; scope?: Scope }) => {
    const params = new URLSearchParams()
    const toDay = next.day ?? day
    const toScope = next.scope ?? scope
    if (toDay !== today) params.set('date', toDay)
    if (toScope === 'all' && records) params.set('scope', 'all')
    const suffix = params.toString()
    return suffix ? `/backoffice/supervision?${suffix}` : '/backoffice/supervision'
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('supervision.title')}
        actions={
          <span className="flex items-center gap-2">
            <HelpHint what={t('help.supervision_today_what')} how={t('help.supervision_today_how')} />
            {records && (
              <Link href="/backoffice/supervision/incidents/new" className={navLinkClass}>
                {t('supervision.incidents.new')}
              </Link>
            )}
          </span>
        }
      />
      <SupervisionTabs />

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <nav className="flex flex-wrap items-center gap-2" aria-label={t('supervision.today.day_nav')}>
          <Link href={hrefOf({ day: shiftDay(day, -1) })} className={navLinkClass} aria-label={t('supervision.today.previous_day')}>
            ◀
          </Link>
          <span className="text-sm font-semibold text-ink">{formatDate(day, locale as Locale)}</span>
          <Link href={hrefOf({ day: shiftDay(day, 1) })} className={navLinkClass} aria-label={t('supervision.today.next_day')}>
            ▶
          </Link>
          {day !== today && (
            <Link href={hrefOf({ day: today })} className={navLinkClass}>
              {t('supervision.today.back_to_today')}
            </Link>
          )}
        </nav>
        {records && readsAll && (
          <span className="flex items-center gap-1.5">
            <nav className={tabStripClass}>
              {SCOPES.map((value) => (
                <Link
                  key={value}
                  href={hrefOf({ scope: value })}
                  aria-current={scope === value ? 'page' : undefined}
                  className={tabClass(scope === value)}
                >
                  {t(`supervision.today.scope_${value}`)}
                </Link>
              ))}
            </nav>
            <HelpHint what={t('help.supervision_scope_what')} how={t('help.supervision_scope_how')} />
          </span>
        )}
      </div>

      {agenda === null ? (
        <Card className="p-4">
          <EmptyState icon="alert" title={t('supervision.today.load_error')} body={t('class_groups.load_error_body')} />
        </Card>
      ) : (
        <>
          <Card className="flex flex-col gap-3 p-4">
            <span className="flex items-center gap-1.5">
              <SectionTitle>{t('supervision.today.classrooms_title')}</SectionTitle>
              <HelpHint what={t('help.supervision_classrooms_what')} how={t('help.supervision_classrooms_how')} />
            </span>
            {agenda.classrooms.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {t(scope === 'mine' ? 'supervision.today.no_classrooms_mine' : 'supervision.today.no_classrooms_all')}
              </p>
            ) : (
              <ul className="flex flex-col divide-y divide-line/70">
                {agenda.classrooms.map((entry) => (
                  <li
                    key={`${entry.supervisorUserId}:${entry.classGroupModuleId}`}
                    className="flex flex-col gap-1 py-2 text-sm sm:flex-row sm:items-center sm:justify-between"
                  >
                    <span className="min-w-0">
                      <span className="block font-semibold text-ink">{classLabel(entry, t)}</span>
                      <span className="block text-muted-foreground">
                        {[entry.teacherName, scope === 'all' ? entry.supervisorName : null].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <span className="flex flex-wrap gap-3">
                      {entry.classroomLinks.length === 0 ? (
                        <span className="text-muted-foreground">{t('supervision.today.no_classroom')}</span>
                      ) : (
                        entry.classroomLinks.map((link) => (
                          <a key={link.url} href={link.url} target="_blank" rel="noreferrer" className={linkClass}>
                            {link.module === null
                              ? t('supervision.today.classroom')
                              : t('supervision.today.classroom_module', { n: link.module })}
                          </a>
                        ))
                      )}
                      {entry.meetUrl ? (
                        <a href={entry.meetUrl} target="_blank" rel="noreferrer" className={linkClass}>
                          {t('supervision.today.meet')}
                        </a>
                      ) : (
                        <span className="text-muted-foreground">{t('supervision.today.no_meet')}</span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="flex flex-col gap-3 p-4">
            <span className="flex items-center gap-1.5">
              <SectionTitle>{t('supervision.today.live_title')}</SectionTitle>
              <HelpHint what={t('help.supervision_blocks_what')} how={t('help.supervision_blocks_how')} />
            </span>
            <ol className="flex flex-col divide-y divide-line/70">
              {agenda.blocks.map((block) => (
                <li key={block.time} className="flex flex-col gap-2 py-2 sm:flex-row sm:gap-4">
                  <span className="w-16 shrink-0 text-sm font-semibold tabular-nums text-ink">{block.time}</span>
                  {block.entries.length === 0 ? (
                    <span className="text-sm text-muted-foreground">{t('supervision.today.no_classes')}</span>
                  ) : (
                    <ul className="flex min-w-0 flex-1 flex-col gap-2">
                      {block.entries.map((entry) => (
                        <AgendaRow
                          key={`${entry.supervisorUserId}:${entry.classGroupModuleId}`}
                          entry={entry}
                          day={day}
                          today={agenda.today}
                          showSupervisor={scope === 'all'}
                          isOwn={entry.supervisorUserId === staff.id}
                          opensDetail={records}
                          t={t}
                        />
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ol>
          </Card>
        </>
      )}
    </div>
  )
}

function classLabel(entry: AgendaEntry, t: T): string {
  const moduleLabel = entry.fullCourse
    ? t('supervision.full_course')
    : entry.module
      ? t('supervision.module_n', { n: entry.module })
      : t('supervision.no_module')
  return [entry.classGroupCode, entry.courseName, moduleLabel].join(' · ')
}

function AgendaRow({
  entry,
  day,
  today,
  showSupervisor,
  isOwn,
  opensDetail,
  t,
}: {
  entry: AgendaEntry
  day: string
  today: string
  showSupervisor: boolean
  isOwn: boolean
  /** The detail route is `record_own`: who only reads everyone's sees the mark without a link. */
  opensDetail: boolean
  t: T
}) {
  return (
    <li className="flex flex-col gap-1 text-sm sm:flex-row sm:items-center sm:justify-between">
      <span className="min-w-0">
        <span className="block font-semibold text-ink">{classLabel(entry, t)}</span>
        <span className="block text-muted-foreground">
          {[entry.teacherName, slotsLabel(entry.slots, t), showSupervisor ? entry.supervisorName : null]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        {opensDetail && (
          <Link
            href={`/backoffice/supervision/incidents/new?teacher=${encodeURIComponent(entry.teacherId)}`}
            className="text-xs font-semibold text-muted-foreground hover:text-brand-blue hover:underline"
          >
            {t('supervision.today.incident')}
          </Link>
        )}
        {entry.supervisionId ? (
          <>
            <StatusBadge tone="success" label={t('supervision.today.supervised')} />
            {opensDetail && (
              <Link href={`/backoffice/supervision/${entry.supervisionId}`} className={linkClass}>
                {t('supervision.today.view')}
              </Link>
            )}
          </>
        ) : !isOwn ? (
          <StatusBadge tone="neutral" label={t('supervision.today.pending')} />
        ) : day > today ? (
          <span className="text-xs text-muted-foreground">{t('supervision.today.future_day')}</span>
        ) : (
          <Link
            href={`/backoffice/supervision/new?run=${encodeURIComponent(entry.classGroupModuleId)}&date=${day}`}
            className={actionClass}
          >
            {t('supervision.today.conclude')}
          </Link>
        )}
      </span>
    </li>
  )
}
