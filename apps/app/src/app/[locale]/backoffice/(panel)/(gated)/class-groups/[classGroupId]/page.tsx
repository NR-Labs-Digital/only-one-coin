import type { ReactNode } from 'react'
import { notFound } from 'next/navigation'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Link } from '@/i18n/navigation'
import {
  getCatalogClassGroup,
  getClassGroupMonthly,
  getClassGroupRoster,
  listCatalogCourses,
  listCatalogPeriods,
  listCatalogWaitlist,
  listTeacherOptions,
} from '@/lib/backoffice/catalog'
import { slotsLabel } from '@/lib/backoffice/schedule'
import { LocalDateTime } from '@/components/backoffice/local-date-time'
import { isoToLimaDate } from '@/lib/backoffice/lima-date'
import { getStaffSession } from '@/lib/backoffice/session'
import {
  canBrowseCatalog,
  canCreateClassGroup,
  canCreateEnrollment,
  canEditGrades,
  canMoveStudentsOn,
  canReadGrades,
  canIssueCertificates,
  canManageWaitlist,
  canReadCertificates,
  canRetireCatalogEntry,
} from '@/lib/backoffice/permissions'
import { getClassGroupGradeSheet } from '@/lib/backoffice/grades'
import { getClassGroupGradeRegisters } from '@/lib/backoffice/grade-registers'
import { addBusinessDays, businessDaysUntil } from '@/lib/backoffice/certificates'
import { runClosesTheCourse } from '@/lib/backoffice/certificate-batch'
import { getCertificateBatch } from '@/lib/backoffice/certificate-batch-server'
import { CertificatesCard } from './certificates-card'
import { getPlatformSettings } from '@/lib/backoffice/platform-settings'
import { formatDate, type Locale } from '@/lib/format'
import {
  Card,
  Field,
  Meter,
  StatusBadge,
} from '@/components/backoffice/ui'
import { classGroupTone, seatPressureTone } from '@/components/backoffice/status-tone'
import { BoIcon } from '@/components/backoffice/icons'
import { HelpHint } from '@/components/backoffice/help-hint'
import { ClassGroupActions } from './class-group-actions'
import { TeacherCell } from '../class-group-table'
import { WaitlistCard } from './waitlist-card'
import { RosterCard } from './roster-card'
import { MonthlyCard } from './monthly-card'
import { GradesCard } from './grades-card'
import { GradeRegistersCard } from './grade-registers-card'
import { ModuleRunsCard } from './module-runs-card'
import { AutoGrid } from '@/components/layout/auto-grid'

type Translate = Awaited<ReturnType<typeof getTranslations<'bo'>>>

/**
 * One class group, as coordination reads it — from the catalog API (OOC-35).
 * A teacher reads their own in the docente portal (`/docente/class-groups`).
 * The certificate deadline is computed here, on the server: doing it in a
 * client component would let the server and the client disagree across a day
 * boundary.
 */
export default async function ClassGroupDetailPage({
  params,
}: {
  params: Promise<{ locale: string; classGroupId: string }>
}) {
  const { locale, classGroupId } = await params
  setRequestLocale(locale)
  const t = await getTranslations('bo')

  const staff = await getStaffSession()

  /* Billing sees no academic data: the page answers 404 (the catalog API
     answers it 403). The role on the route in `apps/api` is what enforces it (CLAUDE.md §8). */
  if (!canBrowseCatalog(staff)) notFound()
  const group = await getCatalogClassGroup(classGroupId)
  if (!group) notFound()

  const canManage = canCreateClassGroup(staff)
  // The waitlist carries national ids: not every class-group writer reads it (OOC-95).
  const managesWaitlist = canManageWaitlist(staff)
  /* The grade sheet is the supervision's (OOC-102). Who cannot read it never
     asks — the card is not there, as with the waitlist. */
  const readsGrades = canReadGrades(staff)

  /* The waitlist carries each student's national id, so the API answers it
     only to who runs class groups (the GET /students rule). Everyone else
     never asks: the card is simply not there, same as a failed read. */
  const [roster, monthly, waitlist, courses, teachers, settings, gradeSheet, gradeRegisters, periods] = await Promise.all([
    // Every catalog reader gets the roster; which columns is the API's call.
    getClassGroupRoster(group.id),
    // The same readers as the roster (OOC-86).
    getClassGroupMonthly(group.id),
    managesWaitlist ? listCatalogWaitlist(group.id) : Promise.resolve(null),
    listCatalogCourses(),
    canManage ? listTeacherOptions() : Promise.resolve(null),
    getPlatformSettings(),
    readsGrades ? getClassGroupGradeSheet(group.id) : Promise.resolve(null),
    // The grade registers (OOC-180): the same readers as the sheet.
    readsGrades ? getClassGroupGradeRegisters(group.id) : Promise.resolve(null),
    // "Abrir otra aula en este horario" (OOC-217) offers the period picker.
    canManage ? listCatalogPeriods() : Promise.resolve(null),
  ])
  const runLabels = Object.fromEntries(
    group.modules.map((run) => [
      run.id,
      run.fullCourse
        ? t('class_group_runs.full_course')
        : run.module === null
          ? t('class_group_runs.no_module')
          : t('class_group_runs.module_label', { number: run.module }),
    ]),
  )
  /* The certificate batch (OOC-33) lives on the module group of the course's
     last module. Who cannot read it never asks, as with the grade sheet. */
  const courseModules = courses?.find((course) => course.id === group.courseId)?.modules ?? 1
  const closingRuns = canReadCertificates(staff)
    ? group.modules.filter((run) => runClosesTheCourse(run, courseModules))
    : []
  const certificateBatches = await Promise.all(
    closingRuns.map(async (run) => ({ run, batch: await getCertificateBatch(group.id, run.id) })),
  )
  const schedule = slotsLabel(group.slots, t)
  /* The plans it sells (OOC-219): none picked is every live plan of the
     course; a picked plan retired since simply drops out. Courses that could
     not be read say the names they can. */
  const coursePlans = courses?.find((course) => course.id === group.courseId)?.livePlans ?? []
  const soldPlans =
    group.planIds.length === 0
      ? t('class_groups.plans_all')
      : coursePlans
          .filter((plan) => group.planIds.includes(plan.id))
          .map((plan) => plan.name)
          .join(' · ') || t('class_groups.plans_none_live')
  /* Several module runs (OOC-156): teacher and schedule are each run's, on
     their card; the header keeps what is the class group's. */
  const singleRun = group.modules.length <= 1

  /* The free certificate is owed within the business days the backoffice sets
     (`docs/REGRAS-NEGOCIO.md` §6, OOC-41) — only worth saying once classes are
     over. Settings that could not be read say nothing rather than a guess. */
  const deadline =
    group.status === 'finished' && group.endsOn && settings
      ? addBusinessDays(isoToLimaDate(group.endsOn), settings.certificateDeadlineBusinessDays)
      : null
  const businessDaysLeft = deadline ? businessDaysUntil(deadline, new Date()) : 0

  // The window is an instant, read in the viewer's timezone (OOC-186).
  const windowSide = (iso: string | null) =>
    iso ? <LocalDateTime iso={iso} locale={locale as Locale} /> : t('class_group.window_open_ended')

  /* A full class group always shows its waitlist, even empty — that is where
     coordination adds the next person. A failed read shows nothing rather than
     a "nobody waiting" that may be false. */
  const showWaitlist =
    waitlist !== null && (group.seatsTaken >= group.capacity || waitlist.length > 0)

  return (
    <div className="flex flex-col gap-5">
      <BackToList t={t} />

      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="truncate text-xl font-semibold tracking-tight text-ink">
              {group.courseName}
            </h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {`${group.language} · ${group.academicPeriodName}`}
            </p>
          </div>
          <span className="flex flex-wrap items-center gap-1.5">
            <StatusBadge
              tone={classGroupTone[group.status]}
              label={t(`class_group_status.${group.status}`)}
            />
            <HelpHint what={t('help.cg_status_what')} how={t('help.cg_status_how')} />
            {group.almostFull && (
              <>
                <StatusBadge tone="warning" label={t('class_groups.almost_full')} />
                <HelpHint what={t('help.almost_full_what')} how={t('help.almost_full_how')} />
              </>
            )}
            {!group.active && <StatusBadge tone="neutral" label={t('class_groups.retired')} />}
            {!group.courseActive && (
              <StatusBadge tone="warning" label={t('class_groups.course_off_catalog')} />
            )}
          </span>
        </div>

        <AutoGrid as="dl" min="17rem" className="mt-5">
          <Field label={t('class_group.field_code')}>
            <span className="tabular-nums">{group.code}</span>
          </Field>
          {singleRun && (
            <Field label={t('class_group.field_teacher')}>
              <TeacherCell row={group} />
            </Field>
          )}
          {singleRun && (
            <Field label={t('class_group.field_schedule')}>
              <span className="tabular-nums">{schedule}</span>
            </Field>
          )}
          <Field label={t('class_group.field_start')}>
            {group.startsOn
              ? formatDate(group.startsOn, locale as Locale)
              : t('class_groups.no_dates')}
          </Field>
          <HintedField
            label={t('class_group.field_end')}
            hint={<HelpHint what={t('help.cg_end_what')} how={t('help.cg_end_how')} />}
          >
            {group.endsOn
              ? formatDate(group.endsOn, locale as Locale)
              : group.startsOn
                ? t('class_groups.no_end_date')
                : t('class_groups.no_dates')}
          </HintedField>
          <HintedField
            label={t('class_group.field_window')}
            hint={<HelpHint what={t('help.cg_window_what')} how={t('help.cg_window_how')} />}
          >
            <span className="block truncate text-sm font-medium text-ink">
              {group.enrollmentOpensAt === null && group.enrollmentClosesAt === null
                ? t('class_group.window_open_ended')
                : (
                  <>
                    {windowSide(group.enrollmentOpensAt)} – {windowSide(group.enrollmentClosesAt)}
                  </>
                )}
            </span>
          </HintedField>
          <HintedField
            label={t('class_groups.field_plans')}
            hint={<HelpHint what={t('help.class_group_plans_what')} how={t('help.class_group_plans_how')} />}
          >
            <span className="block text-sm font-medium text-ink">{soldPlans}</span>
          </HintedField>
          <HintedField
            label={t('class_group.field_seats')}
            hint={<HelpHint what={t('help.cg_seats_what')} how={t('help.cg_seats_how')} />}
          >
            <SeatsValue
              taken={group.seatsTaken}
              over={group.seatsOver}
              capacity={group.capacity}
              overLabel={t('class_groups.seats_over', { count: group.seatsOver })}
              overHint={t('class_groups.seats_over_hint', { count: group.seatsOver })}
            />
          </HintedField>
        </AutoGrid>

        {deadline && (
          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line bg-sky-soft px-4 py-3">
            <span className="flex items-center gap-2 text-sm font-semibold text-ink">
              <BoIcon name="clock" size={16} />
              {t('class_group.deadline_title')}
              <HelpHint
                what={t('help.cg_cert_deadline_what', { days: settings?.certificateDeadlineBusinessDays ?? 0 })}
                how={t('help.cg_cert_deadline_how')}
              />
            </span>
            <span className="text-sm text-ink">
              {t('class_group.deadline_value', {
                // Date only: the deadline is a calendar day, not an instant.
                date: formatDate(deadline.toISOString().slice(0, 10), locale as Locale),
              })}
            </span>
            <StatusBadge
              tone={businessDaysLeft < 0 ? 'danger' : businessDaysLeft <= 5 ? 'warning' : 'info'}
              label={
                businessDaysLeft < 0
                  ? t('class_group.deadline_overdue', { days: -businessDaysLeft })
                  : t('class_group.deadline_left', { days: businessDaysLeft })
              }
            />
          </div>
        )}
      </Card>

      <ClassGroupActions
        group={group}
        courses={courses ?? []}
        periods={periods ?? []}
        teachers={teachers}
        // A retired class group still gets the card: it is where it comes back.
        canManage={canManage}
        canRetire={canRetireCatalogEntry(staff)}
      />

      <ModuleRunsCard
        group={group}
        courses={courses ?? []}
        teachers={teachers}
        canManage={canManage}
        canProgress={canMoveStudentsOn(staff)}
      />

      <RosterCard roster={roster} />

      <MonthlyCard seats={monthly} />

      {/* `#grades` is where a row of Académico → Registros de notas lands (OOC-170). */}
      {readsGrades && (
        <div id="grades" className="flex scroll-mt-20 flex-col gap-5">
          <GradeRegistersCard
            classGroupId={group.id}
            registers={gradeRegisters}
            runLabels={runLabels}
            // The deadline's hours are the backoffice's (OOC-41); null says it without a number.
            submissionHours={settings?.gradeSubmissionHours ?? null}
            canEdit={canEditGrades(staff)}
          />
          <GradesCard
            classGroupId={group.id}
            status={group.status}
            sheet={gradeSheet}
            // The pass mark is the backoffice's (OOC-41) — never a fallback number.
            passingGrade={settings?.passingGrade ?? null}
            canEdit={canEditGrades(staff)}
          />
        </div>
      )}

      {certificateBatches.map(({ run, batch }) => (
        <CertificatesCard
          key={run.id}
          classGroupId={group.id}
          moduleId={run.id}
          module={run.module}
          batch={batch}
          canIssue={canIssueCertificates(staff)}
        />
      ))}

      {showWaitlist && (
        <WaitlistCard
          group={group}
          entries={waitlist}
          canManage={managesWaitlist}
          canEnroll={canCreateEnrollment(staff)}
        />
      )}
    </div>
  )
}

function BackToList({ t }: { t: Translate }) {
  return (
    <Link
      href="/backoffice/class-groups"
      className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-muted-foreground transition hover:text-ink"
    >
      <BoIcon name="arrow-left" size={16} />
      {t('class_group.back_to_list')}
    </Link>
  )
}

/**
 * A label/value pair like `Field`, with a (?) beside the label — `Field` takes
 * its label as text only.
 */
function HintedField({
  label,
  hint,
  children,
}: {
  label: string
  hint: ReactNode
  children: ReactNode
}) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
        {hint}
      </dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  )
}

/**
 * Seats as Académico's list reads them: "30 / 30 +2", the seats above capacity
 * (OOC-155) apart, so "30 / 30" keeps meaning the class group's real size.
 */
function SeatsValue({
  taken,
  over,
  capacity,
  overLabel,
  overHint,
}: {
  taken: number
  over: number
  capacity: number
  overLabel: string
  overHint: string
}) {
  return (
    <span className="flex flex-col gap-1.5">
      <span className="text-sm font-medium tabular-nums text-ink">
        {`${taken} / ${capacity}`}
        {over > 0 && (
          <span className="ml-1 text-amber-700" title={overHint}>
            {overLabel}
          </span>
        )}
      </span>
      <Meter
        value={Math.min(capacity, taken + over)}
        max={capacity}
        tone={seatPressureTone(taken + over, capacity)}
      />
    </span>
  )
}
