import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Link } from '@/i18n/navigation'
import { getPortalView } from '@/lib/portal/session'
import { getFeatureFlags } from '@/lib/feature-flags/server'
import { formatDateTime } from '@/lib/portal/format'
import type { Locale } from '@/lib/portal/types'
import { Card, ProgressBar, SectionTitle, StatusBadge } from '@/components/portal/ui'
import { enrollmentTone } from '@/components/portal/status-tone'
import { Icon, type IconName } from '@/components/portal/icons'
import { AutoGrid } from '@/components/layout/auto-grid'
import { HelpHint } from '@/components/backoffice/help-hint'
import { LiveClassBanner } from '@/components/portal/live-class-banner'
import { TeacherHero } from '@/components/docente/teacher-hero'
import { HERO_PRIMARY, HERO_SECONDARY } from '@/components/portal/hero-buttons'
import { liveClasses, toLiveCandidate } from '@/lib/portal/live-class'

/**
 * Dashboard: greeting with the Classroom button by it, the class slot (the
 * live Meet while a class is on the air, else the blue next-class bar), the
 * courses right under it, then quick actions. Notices live in the bell (top
 * right), not here.
 */
export default async function DashboardPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale: raw } = await params
  const locale = raw as Locale
  setRequestLocale(raw)
  const t = await getTranslations('portal')
  const tb = await getTranslations('bo')

  const flags = await getFeatureFlags('portal')
  const { student, enrollments, nextClass, surveysDue } = await getPortalView()
  const current = enrollments.filter((e) => e.status !== 'completed')

  /* An action whose section is off is not a greyed card — it is not an
     action. The dashboard only ever offers doors that open. */
  const quickActions: { href: string; label: string; icon: IconName }[] = [
    ...(flags['portal.payments']
      ? [{ href: '/portal/payments', label: t('dashboard.action_payments'), icon: 'card' as const }]
      : []),
    ...(flags['portal.procedures']
      ? [
          {
            href: '/portal/requests',
            label: t('dashboard.action_requests'),
            icon: 'clipboard' as const,
          },
        ]
      : []),
    ...(flags['portal.documents']
      ? [
          {
            href: '/portal/documents',
            label: t('dashboard.action_documents'),
            icon: 'documents' as const,
          },
        ]
      : []),
    { href: '/portal/profile', label: t('dashboard.action_profile'), icon: 'profile' },
  ]

  /* The class doors, by the greeting (the teacher portal's pattern, OOC-196):
     every Classroom of an enrollment that may go to class — active, seat
     confirmed (the API sends no link otherwise, OOC-98), no padlock (OOC-86). */
  const classroomDoors = current
    .filter((e) => e.status === 'active' && e.classAccessLock === null)
    .flatMap((e) =>
      e.classGroup.classroomLinks.map((link) => ({
        key: `${e.id}-${link.module ?? 'legacy'}`,
        url: link.url,
        courseName: e.course.name,
        module: e.classGroup.classroomLinks.length > 1 ? link.module : null,
      })),
    )
  const severalDoors = classroomDoors.length > 1

  const candidates = current.map(toLiveCandidate)
  const liveNow = liveClasses(candidates, new Date())

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
          {t('greeting.hello', { name: student.firstName })}
        </h1>
        {classroomDoors.length > 0 && (
          <span className="inline-flex flex-wrap items-center gap-2">
            {classroomDoors.map((door) => (
              <a
                key={door.key}
                href={door.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-tap items-center gap-2 rounded-lg bg-brand-blue px-4 py-2 text-sm font-semibold text-white shadow-card transition hover:bg-brand-blue-deep"
              >
                <Icon name="courses" size={18} />
                {!severalDoors
                  ? t('classroom_door.open')
                  : door.module !== null
                    ? t('classroom_door.open_course_module', {
                        course: door.courseName,
                        module: door.module,
                      })
                    : t('classroom_door.open_course', { course: door.courseName })}
                <Icon name="external" size={14} />
              </a>
            ))}
            <HelpHint
              what={tb('help.portal_classroom_door_what')}
              how={tb('help.portal_classroom_door_how')}
            />
          </span>
        )}
      </header>

      {/* The teacher survey (OOC-165): only while a window is open and the
          survey of that enrollment is not answered — the push opens here. */}
      {surveysDue.length > 0 && (
        <section className="flex flex-col gap-3">
          {surveysDue.map((survey) => (
            <Card key={survey.enrollmentId} className="flex flex-wrap items-center justify-between gap-3 border-brand-yellow/60 bg-brand-yellow/10 p-5">
              <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-brand-yellow-deep">
                  <Icon name="star" size={20} />
                </span>
                <div>
                  <p className="text-base font-semibold text-ink">{t('dashboard.survey_title')}</p>
                  <p className="text-sm text-muted-foreground">
                    {t('dashboard.survey_body', { course: survey.courseName, when: formatDateTime(survey.closesAt, locale) })}
                  </p>
                </div>
              </div>
              <Link
                href="/portal/surveys"
                className="inline-flex min-h-tap items-center gap-2 rounded-lg bg-brand-blue px-4 py-2 text-sm font-semibold text-white shadow-card transition hover:bg-brand-blue-deep"
              >
                {t('dashboard.survey_action')}
                <Icon name="arrow-right" size={16} />
              </Link>
            </Card>
          ))}
        </section>
      )}

      {/* The class slot — first thing on the page: the live class while one is
          on the air, else the next one, both in the teacher portal's navy hero. */}
      <section>
        <LiveClassBanner candidates={candidates} initial={liveNow}>
          {nextClass ? (
            /* The teacher portal's hero (redesign of 30/11/2026): navy, the
               yellow label says when, the class's door on the right. */
            <TeacherHero
              label={
                <>
                  {t('next_class.title')} · {formatDateTime(nextClass.startsAt, locale)}
                </>
              }
              title={nextClass.courseName}
              subtitle={`${nextClass.classGroupName} · ${nextClass.teacherName}`}
              actions={
                nextClass.classAccessLock !== null ? (
                  /* The padlock is the truth either way — what changes with
                     the flag is whether there is a Pagos to send the student to. */
                  flags['portal.payments'] ? (
                    <Link href="/portal/payments" className={HERO_SECONDARY}>
                      <Icon name="lock" size={16} />
                      {t('next_class.locked')}
                    </Link>
                  ) : (
                    <span className={HERO_SECONDARY}>
                      <Icon name="lock" size={16} />
                      {t('next_class.locked')}
                    </span>
                  )
                ) : nextClass.classroomLinks.length === 1 ? (
                  <a
                    href={nextClass.classroomLinks[0]!.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={HERO_PRIMARY}
                  >
                    <Icon name="video" size={16} />
                    {t('next_class.join')}
                  </a>
                ) : nextClass.classroomLinks.length > 1 ? (
                  /* One Classroom per module (a full-course class group,
                     OOC-144): the course's modal lists them, by module. */
                  <Link
                    href={`/portal/courses?enrollment=${nextClass.enrollmentId}`}
                    className={HERO_PRIMARY}
                  >
                    <Icon name="video" size={16} />
                    {t('next_class.choose_module')}
                  </Link>
                ) : (
                  <span className={HERO_SECONDARY}>
                    <Icon name="clock" size={16} />
                    {t('next_class.no_link_yet')}
                  </span>
                )
              }
            />
          ) : (
            <Card className="flex flex-col items-start gap-1 p-6">
              <p className="text-base font-semibold text-ink">{t('next_class.none_title')}</p>
              <p className="text-sm text-muted-foreground">{t('next_class.none_body')}</p>
            </Card>
          )}
        </LiveClassBanner>
      </section>

      {/* My courses — right under the class slot. */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <SectionTitle>{t('dashboard.my_courses_title')}</SectionTitle>
          {flags['portal.courses'] && (
            <Link
              href="/portal/courses"
              className="inline-flex items-center gap-1 text-sm font-semibold text-brand-blue transition hover:text-brand-blue-deep"
            >
              {t('common.see_all')}
              <Icon name="chevron-right" size={16} />
            </Link>
          )}
        </div>
        <AutoGrid min="18rem">
          {current.map((e) => (
            <Card key={e.id} as="article" className="flex flex-col gap-3 p-5">
              {/* Just the name. Active is the normal state, so it earns no
                  badge — only the exceptions speak up below. */}
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-base font-semibold text-ink">
                  {e.course.name}
                </h3>
                {e.status !== 'active' && e.status !== 'under_review' && (
                  <StatusBadge
                    tone={enrollmentTone[e.status]}
                    label={t(`enrollment_status.${e.status}`)}
                  />
                )}
              </div>
              {e.classAccessLock !== null && (
                <p className="flex items-center gap-1.5 text-xs font-semibold text-red-600">
                  <Icon name="lock" size={13} className="shrink-0" />
                  {t(`access_lock.${e.classAccessLock}`)}
                  <HelpHint
                    what={tb('help.portal_class_lock_what')}
                    how={tb('help.portal_class_lock_how')}
                  />
                </p>
              )}
              {e.status === 'under_review' ? (
                <div className="flex flex-col gap-1.5">
                  <ProgressBar
                    value={100}
                    tone="warning"
                    locked
                    label={t('dashboard.progress_label')}
                  />
                  {/* The state lives with the bar, not as a badge upstairs. */}
                  <p className="flex items-center gap-1.5 text-xs font-medium text-brand-yellow-deep">
                    <Icon name="clock" size={13} className="shrink-0" />
                    {t('enrollment_status.under_review')}
                    <HelpHint
                      what={tb('help.portal_enrollment_review_what')}
                      how={tb('help.portal_enrollment_review_how')}
                    />
                  </p>
                </div>
              ) : (
                e.progressPct !== null && (
                  <ProgressBar
                    value={e.progressPct}
                    tone={e.classAccessLock !== null ? 'danger' : 'default'}
                    locked={e.classAccessLock !== null}
                    label={t('dashboard.progress_label')}
                  />
                )
              )}
              {/* The card stays — it is the student's own course. What the
                  flag governs is whether there is a detail screen behind it. */}
              {flags['portal.courses'] && (
                <Link
                  href={`/portal/courses?enrollment=${e.id}`}
                  className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-brand-blue transition hover:text-brand-blue-deep"
                >
                  {t('common.view_detail')}
                  <Icon name="arrow-right" size={16} />
                </Link>
              )}
            </Card>
          ))}
        </AutoGrid>
      </section>

      {/* Quick actions */}
      <section>
        <div className="mb-3">
          <SectionTitle>{t('dashboard.quick_actions_title')}</SectionTitle>
        </div>
        <AutoGrid min="14rem" gap="gap-3">
          {quickActions.map((a) => (
            <Link
              key={a.href}
              href={a.href}
              className="group flex items-center gap-3 rounded-2xl border border-line bg-white p-4 shadow-card transition hover:border-brand-blue/40 hover:bg-sky-soft"
            >
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-sky text-brand-blue transition group-hover:bg-brand-blue group-hover:text-white">
                <Icon name={a.icon} size={20} />
              </span>
              <span className="text-sm font-semibold text-ink">{a.label}</span>
              <Icon
                name="chevron-right"
                size={16}
                className="ml-auto text-muted-foreground"
              />
            </Link>
          ))}
        </AutoGrid>
      </section>
    </div>
  )
}
