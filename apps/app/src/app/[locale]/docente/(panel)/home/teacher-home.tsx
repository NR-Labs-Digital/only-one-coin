import { getTranslations } from 'next-intl/server'
import { Link } from '@/i18n/navigation'
import type { StaffUser } from '@/lib/backoffice/types'
import {
  getTeachingSummary,
  isTeaching,
  listOwnClassGroups,
  listOwnGradeRegisters,
} from '@/lib/docente/teaching'
import { isoToLimaDate } from '@/lib/backoffice/lima-date'
import { slotsLabel } from '@/lib/backoffice/schedule'
import { formatDateRange, type Locale } from '@/lib/format'
import {
  Card,
  EmptyState,
  Meter,
  StatCard,
  StatusBadge,
  TableShell,
  tdClass,
  thClass,
} from '@/components/backoffice/ui'
import { classGroupTone, seatPressureTone } from '@/components/backoffice/status-tone'
import { BoIcon } from '@/components/backoffice/icons'
import { HelpHint } from '@/components/backoffice/help-hint'
import { AutoGrid } from '@/components/layout/auto-grid'
import { OwnGradeRegisters } from './own-grade-registers'
import { OwnGradeRecords } from './own-grade-records'
import { OwnClassroomAccess } from './own-classroom-access'
import { listOwnGradeRecords } from '@/lib/grade-records/server'

/**
 * The home a teacher gets. Not the coordinator's home with the money taken out:
 * a different screen, because a different question is being asked — what am I
 * teaching, and to how many.
 *
 * Read from `GET /teaching/summary` and `/teaching/class-groups`, both scoped
 * by the session in the API's usecase (CLAUDE.md §8). The grade registers
 * still open (OOC-170, `/teaching/grade-registers`) come first under the
 * figures — a finished class group can still owe one, so they show even with
 * no active class group.
 */
export async function TeacherHome({
  staff,
  locale,
  classroomAccess,
}: {
  staff: StaffUser
  locale: Locale
  /** The `backoffice.classroom_accounts` flag: draws "Ver mis accesos de Classroom". */
  classroomAccess: boolean
}) {
  const t = await getTranslations('bo')
  const [summary, classGroups, registers, records] = await Promise.all([
    getTeachingSummary(),
    listOwnClassGroups(),
    listOwnGradeRegisters(),
    listOwnGradeRecords(),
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

  if (!summary || !classGroups) {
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

  /* Active is enrolling or running (OOC-102): a finished class group no
     longer counts. Nothing active — none allocated, every one closed, or only
     finished ones — is the portal with no active courses (OOC-101), said once
     in place of the figures and the table. A finished one stays reachable
     from "My class groups", where its grades may still be due. */
  const active = classGroups.filter(isTeaching)
  const finished = classGroups.length - active.length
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
        <OwnGradeRegisters registers={registers} locale={locale} />
        <OwnGradeRecords records={records} locale={locale} />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {greeting}

      <AutoGrid as="section" min="15rem" gap="gap-3">
        <StatCard
          icon="courses"
          label={t('teacher_home.metric_class_groups')}
          value={String(summary.teaching)}
        />
        <StatCard
          icon="students"
          label={t('teacher_home.metric_students')}
          value={String(summary.students)}
          tone="success"
        />
      </AutoGrid>

      <OwnGradeRegisters registers={registers} locale={locale} />

      <section className="flex flex-col gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
            <BoIcon name="courses" size={16} className="text-brand-blue" />
            {t('nav.my_class_groups')}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t('teacher_home.class_groups_subtitle')}
          </p>
        </div>

        <Card>
          <TableShell
            columns={[
              t('teacher_file.col_class_group'),
              t('teacher_file.col_schedule'),
              t('teacher_file.col_period'),
              t('teacher_file.col_seats'),
              t('teacher_file.col_status'),
            ]}
          >
            <thead>
              <tr>
                <th className={thClass}>{t('teacher_file.col_class_group')}</th>
                <th className={thClass}>{t('teacher_file.col_schedule')}</th>
                <th className={thClass}>{t('teacher_file.col_period')}</th>
                <th className={thClass}>{t('teacher_file.col_seats')}</th>
                <th className={thClass}>
                  <span className="inline-flex items-center gap-1.5">
                    {t('teacher_file.col_status')}
                    <HelpHint
                      what={t('help.teach_class_status_what')}
                      how={t('help.teach_class_status_how')}
                    />
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              {active.map((group) => (
                <tr key={group.id}>
                  <td className={`${tdClass} whitespace-nowrap`}>
                    <Link
                      href={`/docente/class-groups/${group.id}`}
                      className="font-semibold text-ink transition hover:text-brand-blue"
                    >
                      {group.courseName}
                    </Link>
                    <p className="text-xs tabular-nums text-muted-foreground">{group.code}</p>
                  </td>
                  <td
                    className={`${tdClass} whitespace-nowrap text-sm tabular-nums text-muted-foreground`}
                  >
                    {slotsLabel(group.slots, t)}
                  </td>
                  <td className={`${tdClass} whitespace-nowrap text-sm text-muted-foreground`}>
                    <span className="flex flex-col leading-tight">
                      <span>{group.academicPeriodName}</span>
                      {group.startsOn && group.endsOn && (
                        <span className="text-xs tabular-nums">
                          {formatDateRange(
                            isoToLimaDate(group.startsOn),
                            isoToLimaDate(group.endsOn),
                            locale,
                          )}
                        </span>
                      )}
                    </span>
                  </td>
                  <td className={`${tdClass} min-w-32`}>
                    <span className="flex flex-col gap-1">
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {t('seats.taken', { taken: group.seatsTaken, capacity: group.capacity })}
                      </span>
                      <Meter
                        value={group.seatsTaken}
                        max={group.capacity}
                        tone={seatPressureTone(group.seatsTaken, group.capacity)}
                      />
                    </span>
                  </td>
                  <td className={tdClass}>
                    <StatusBadge
                      tone={classGroupTone[group.status]}
                      label={t(`class_group_status.${group.status}`)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </TableShell>
        </Card>
      </section>

      <OwnGradeRecords records={records} locale={locale} />
    </div>
  )
}
