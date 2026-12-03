import { getTranslations } from 'next-intl/server'
import { Link } from '@/i18n/navigation'
import type { StaffUser } from '@/lib/backoffice/types'
import { isTeaching, listOwnClassGroups, listOwnGradeRegisters } from '@/lib/docente/teaching'
import { agendaClassGroup, type AgendaClassGroup } from '@/lib/agenda'
import { classWhen, nextClass, weekClasses } from '@/lib/docente/schedule'
import { classDoors } from '@/lib/docente/class-doors'
import type { Locale } from '@/lib/format'
import { EmptyState } from '@/components/backoffice/ui'
import { TeacherHero } from '@/components/docente/teacher-hero'
import { ClassDoors } from '@/components/docente/class-doors'
import { ClassWhenLabel } from '@/components/docente/class-when'
import { OwnGradeRegisters } from './own-grade-registers'
import { OwnGradeRecords } from './own-grade-records'
import { OwnSupervisionReports } from './own-supervision-reports'
import { OwnClassroomAccess } from './own-classroom-access'
import { WeekStrip } from './week-strip'
import { listOwnGradeRecords } from '@/lib/grade-records/server'
import { listOwnSupervisionReports } from '@/lib/supervision-reports/own'

/**
 * The home a teacher gets — the class-day screen (redesign of 30/11/2026).
 * It opens on the class happening now or the next one, with the Meet as the
 * main button, then the week, then what has a deadline: the grade registers
 * still open (OOC-170), the actas (OOC-176) and the monthly supervision
 * reports sent to them (OOC-178).
 *
 * Read from `/teaching/class-groups`, `/teaching/grade-registers` and the
 * actas, all scoped by the session in the API (CLAUDE.md §8). "Today" and
 * "now" are Lima's, read on the server and handed down (`lib/docente/schedule.ts`).
 */
export async function TeacherHome({
  staff,
  locale,
  classroomAccess,
  today,
  nowMinutes,
  classLinks,
  supervisionReports,
}: {
  /** `teacher.supervision_reports`: draws "Mis reportes de supervisión" (OOC-178). */
  supervisionReports: boolean
  /** `teacher.class_links`: the Meet, Classroom and material doors. */
  classLinks: boolean
  staff: StaffUser
  locale: Locale
  /** The `backoffice.classroom_accounts` flag: draws "Ver mis accesos de Classroom". */
  classroomAccess: boolean
  /** Today in Lima, `YYYY-MM-DD`. */
  today: string
  /** Minutes since midnight in Lima. */
  nowMinutes: number
}) {
  const t = await getTranslations('bo')
  const [classGroups, registers, records, reports] = await Promise.all([
    listOwnClassGroups(),
    listOwnGradeRegisters(),
    listOwnGradeRecords(),
    supervisionReports ? listOwnSupervisionReports() : Promise.resolve([]),
  ])

  /* The teacher's own Classroom login (OOC-196) sits by the greeting: it is
     what they come to the portal for on a class day, active class group or not. */
  const greeting = (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
        {t('dashboard.greeting', { name: staff.firstName })}
      </h1>
      {classroomAccess && <OwnClassroomAccess />}
    </header>
  )

  if (!classGroups) {
    return (
      <div className="flex flex-col gap-6">
        {greeting}
        <EmptyState
          icon="alert"
          title={t('teacher_home.load_error_title')}
          body={t('teacher_home.load_error_body')}
        />
      </div>
    )
  }

  /* Active is running (OOC-102; enrolling left the portal 30/11/2026). With
     nothing running the portal has no active courses (OOC-101) — said once in
     place of the class and the week; a finished class group stays in "My
     class groups", where a grade may still be due. */
  const active = classGroups.filter(isTeaching)
  const finished = classGroups.length - active.length
  const deadlines = (
    <>
      <OwnGradeRegisters registers={registers} locale={locale} />
      <OwnGradeRecords records={records} locale={locale} />
      <OwnSupervisionReports reports={reports} locale={locale} />
    </>
  )

  if (active.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        {greeting}
        <EmptyState
          icon="courses"
          title={t('teacher_home.no_active_title')}
          body={t('teacher_home.no_active_body')}
        />
        {finished > 0 && (
          <p className="text-sm text-muted-foreground">
            {t('teacher_home.finished_waiting', { count: finished })}{' '}
            <Link
              href="/docente/class-groups"
              className="font-semibold text-brand-blue transition hover:text-brand-blue-deep"
            >
              {t('teacher_home.finished_waiting_link')}
            </Link>
          </p>
        )}
        {deadlines}
      </div>
    )
  }

  const agenda = active
    .map(agendaClassGroup)
    .filter((group): group is AgendaClassGroup => group !== null)
  const moment = nextClass(agenda, today, nowMinutes)
  const week = weekClasses(agenda, today)

  return (
    <div className="flex flex-col gap-6">
      {greeting}

      {moment ? (
        <TeacherHero
          label={
            <>
              {t(moment.state === 'now' ? 'teacher_ui.now' : 'teacher_ui.next')}
              {moment.state === 'next' && (
                <>
                  {' · '}
                  <ClassWhenLabel when={classWhen(moment, today, nowMinutes)} />
                </>
              )}
            </>
          }
          title={`${moment.event.group.courseName} · ${
            moment.event.group.module === null
              ? t('teacher_ui.full_course')
              : t('teacher_ui.module', { number: moment.event.group.module })
          }`}
          subtitle={`${moment.event.startTime}–${moment.event.endTime} · ${moment.event.group.code}${
            moment.event.group.students === null
              ? ''
              : ` · ${t('teacher_ui.students', { count: moment.event.group.students })}`
          }`}
          actions={
            <ClassDoors
              tone="dark"
              /* Behind `teacher.class_links` like every door of the portal:
                 off, only the way into the class group is left. */
              doors={classDoors({
                meetUrl: classLinks ? moment.event.group.meetUrl : null,
                classroomLinks: classLinks ? moment.event.group.classroomLinks : [],
                materialUrl: classLinks ? moment.event.group.materialUrl : null,
                module: moment.event.group.module,
                classPath: `/docente/class-groups/${moment.event.group.pageId}`,
              })}
            />
          }
        />
      ) : (
        <TeacherHero
          label={t('teacher_ui.next')}
          title={t('teacher_home.no_upcoming_title')}
          subtitle={t('teacher_home.no_upcoming_body')}
        />
      )}

      <WeekStrip week={week} today={today} nowMinutes={nowMinutes} classLinks={classLinks} />

      {deadlines}
    </div>
  )
}
