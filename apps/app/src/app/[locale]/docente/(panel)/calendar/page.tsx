import { getTranslations, setRequestLocale } from 'next-intl/server'
import { isTeaching, listOwnClassGroups } from '@/lib/docente/teaching'
import { agendaClassGroup, type AgendaClassGroup } from '@/lib/agenda'
import { isoToLimaDateTime } from '@/lib/backoffice/lima-date'
import { toMinutes } from '@/lib/backoffice/availability'
import { getFeatureFlags } from '@/lib/feature-flags/server'
import { EmptyState, PageHeader } from '@/components/backoffice/ui'
import { ClassAgenda } from '@/components/agenda/class-agenda'

/**
 * Calendar — the teacher's classes, week and month (the "Agenda" until
 * 30/11/2026; `/docente/agenda` redirects here). Built from
 * `GET /teaching/class-groups`, the same scoped list as "My class groups"
 * (CLAUDE.md §8) — running and finished class groups only, never one still
 * enrolling. "Today" and "now" are read here, in Lima, and handed down:
 * computed in the component they would hydrate a different day than the
 * server rendered around midnight.
 */
export default async function TeacherCalendarPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('bo')

  const [classGroups, flags] = await Promise.all([listOwnClassGroups(), getFeatureFlags('teacher')])
  const now = isoToLimaDateTime(new Date().toISOString())

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('nav.calendar')} />
      {classGroups === null ? (
        <EmptyState
          icon="alert"
          title={t('teacher_home.load_error_title')}
          body={t('teacher_home.load_error_body')}
        />
      ) : !classGroups.some(isTeaching) ? (
        /* Nothing active — a finished class group no longer counts (OOC-102):
           the same state as the home, not a calendar of past classes
           (OOC-101). `agenda.empty` stays for the teacher whose class groups
           have no dates yet to draw. */
        <EmptyState
          icon="courses"
          title={t('teacher_home.no_active_title')}
          body={t('teacher_home.no_active_body')}
        />
      ) : (
        <ClassAgenda
          groups={classGroups
            .map(agendaClassGroup)
            .filter((group): group is AgendaClassGroup => group !== null)}
          today={now.slice(0, 10)}
          nowMinutes={toMinutes(now.slice(11, 16))}
          classLinks={flags['teacher.class_links']}
          classGroupBasePath="/docente/class-groups"
          emptyText={t('agenda.empty')}
        />
      )}
    </div>
  )
}
