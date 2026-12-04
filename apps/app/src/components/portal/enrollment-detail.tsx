import { getTranslations } from 'next-intl/server'
import { Link } from '@/i18n/navigation'
import { formatDate, formatMoney, formatNumber } from '@/lib/portal/format'
import type { CourseMaterial, Enrollment, Locale } from '@/lib/portal/types'
import { Card, Field, SectionTitle, StatusBadge } from '@/components/portal/ui'
import { enrollmentTone, moduleTone, paymentTone } from '@/components/portal/status-tone'
import { Icon, type IconName } from '@/components/portal/icons'
import { DialogTitle } from '@/components/ui/dialog'
import { ClassroomQuickLinks } from '@/components/portal/classroom-quick-links'
import { HelpHint } from '@/components/backoffice/help-hint'

const materialIcon: Record<CourseMaterial['kind'], IconName> = {
  doc: 'doc',
  video: 'video',
  audio: 'audio',
  link: 'external',
}

/**
 * Everything about one of the student's enrollments, shown in a modal over
 * the course list (OOC-144) — it used to be its own page. Quick links to class
 * come first, then schedule, modules, materials, teacher, result and plan.
 *
 * A server component rendered inside the client modal (`EnrollmentModal`):
 * the data never leaves the server as more than the markup, and the enrollment
 * was already looked up among the student's own (CLAUDE.md §8).
 */
export async function EnrollmentDetail({
  enrollment,
  locale,
  passingGrade,
  paymentsEnabled,
}: {
  enrollment: Enrollment
  locale: Locale
  passingGrade: number | null
  /** Whether Pagos exists to send a padlocked student to (`portal.payments`). */
  paymentsEnabled: boolean
}) {
  const t = await getTranslations('portal')
  const tb = await getTranslations('bo')
  const { course, classGroup, plan, academicPeriod, monthly } = enrollment
  const locked = enrollment.classAccessLock !== null

  return (
    <div className="flex flex-col gap-5 p-5 sm:p-6">
      {/* pr-10: the close button sits in the corner, over this row. */}
      <header className="flex flex-col gap-3 pr-10">
        <div className="flex flex-wrap items-center gap-2">
          <DialogTitle className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">
            {course.name}
          </DialogTitle>
          <StatusBadge
            tone={enrollmentTone[enrollment.status]}
            label={t(`enrollment_status.${enrollment.status}`)}
          />
        </div>
      </header>

      {/* Quick links first (OOC-144): getting to class is what the student
          opens this for. One Classroom per module the class group teaches. */}
      <Card className="p-5 sm:p-6">
        <SectionTitle>{t('course_detail.quick_links_title')}</SectionTitle>
        <div className="mt-3">
          {/* The cadeado (CLAUDE.md §1): the lock is this portal option,
              never a Classroom integration. */}
          {locked ? (
            <div className="flex flex-col items-start gap-3 rounded-xl border border-red-600/20 bg-red-50 p-4">
              <p className="flex items-start gap-2 text-sm text-red-800">
                <span className="mt-0.5 shrink-0">
                  <Icon name="lock" size={16} />
                </span>
                {t(`course_detail.locked.${enrollment.classAccessLock}`)}
              </p>
              {/* The reason for the padlock is told either way; the
                  button only exists while Pagos does (CLAUDE.md §5). */}
              {enrollment.classAccessLock === 'monthly_payment_due' &&
                paymentsEnabled && (
                  <Link
                    href="/portal/payments"
                    className="inline-flex items-center gap-2 rounded-full bg-brand-blue px-4 py-2 text-sm font-bold text-white shadow-card transition hover:bg-brand-yellow hover:text-ink"
                  >
                    <Icon name="card" size={16} />
                    {t('course_detail.locked_cta')}
                  </Link>
                )}
            </div>
          ) : classGroup.classroomLinks.length > 0 || classGroup.meetUrl ? (
            <ClassroomQuickLinks links={classGroup.classroomLinks} meetUrl={classGroup.meetUrl} />
          ) : (
            <p className="inline-flex items-center gap-2 rounded-xl bg-brand-yellow/10 px-3.5 py-2.5 text-xs font-medium text-ink">
              <span className="text-brand-yellow-deep">
                <Icon name="clock" size={16} />
              </span>
              {t('course_detail.meeting_pending')}
            </p>
          )}
        </div>
      </Card>

      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-6">
          {/* About — blank on courses opened since OOC-107, which no longer ask for it */}
          {course.summary.trim() !== '' && (
            <Card className="p-5 sm:p-6">
              <SectionTitle>{t('course_detail.about_title')}</SectionTitle>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {course.summary}
              </p>
            </Card>
          )}

          {/* Schedule & class access */}
          <Card className="p-5 sm:p-6">
            <SectionTitle>{t('course_detail.schedule_title')}</SectionTitle>
            <ul className="mt-3 flex flex-col gap-2">
              {classGroup.schedule.map((slot, i) => (
                <li
                  key={i}
                  className="flex items-center gap-3 rounded-xl bg-sky-soft px-3 py-2.5 text-sm"
                >
                  <span className="text-brand-blue">
                    <Icon name="clock" size={18} />
                  </span>
                  <span className="font-semibold text-ink">
                    {t(`weekday_short.${slot.weekday}`)}
                  </span>
                  <span className="text-muted-foreground">
                    {slot.startTime}–{slot.endTime}
                  </span>
                </li>
              ))}
            </ul>
            {classGroup.startDate && (
              <p className="mt-3 text-xs text-muted-foreground">
                {classGroup.endDate
                  ? t('course_detail.period_dates', {
                      start: formatDate(classGroup.startDate, locale),
                      end: formatDate(classGroup.endDate, locale),
                    })
                  : // No end date (OOC-218): only the start is shown.
                    t('course_detail.period_from', { start: formatDate(classGroup.startDate, locale) })}
              </p>
            )}
          </Card>

          {/* Modules — progression happens in batch, decided by the
              coordination (CLAUDE.md §1); the portal only shows where the
              student stands. */}
          {enrollment.modules.length > 0 && (
            <Card className="p-5 sm:p-6">
              {/* Monthly only: the (?) says what the per-module payment badge
                  means — each module bought on its own (OOC-86). */}
              <div className="flex items-center gap-1.5">
                <SectionTitle>{t('course_detail.modules_title')}</SectionTitle>
                {monthly !== null && (
                  <HelpHint
                    what={tb('help.portal_module_purchase_what')}
                    how={tb('help.portal_module_purchase_how')}
                  />
                )}
              </div>
              <ul className="mt-3 flex flex-col gap-2">
                {enrollment.modules.map((m) => {
                  // The latest purchase of this module, if any (OOC-86).
                  const bought =
                    monthly?.bought.filter((item) => item.module === m.sequence).at(-1) ?? null
                  return (
                    <li
                      key={m.id}
                      className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border px-3.5 py-3 ${
                        m.status === 'current'
                          ? 'border-brand-blue/40 bg-sky'
                          : 'border-line bg-white'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-ink">{m.name}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {t('course_detail.period_dates', {
                            start: formatDate(m.startDate, locale),
                            end: formatDate(m.endDate, locale),
                          })}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {monthly !== null &&
                          (bought === null ? (
                            <StatusBadge
                              tone="danger"
                              label={t('course_detail.month_unpaid')}
                            />
                          ) : (
                            <StatusBadge
                              tone={paymentTone[bought.status]}
                              label={t(`payment_status.${bought.status}`)}
                            />
                          ))}
                        <StatusBadge
                          tone={moduleTone[m.status]}
                          label={t(`module_status.${m.status}`)}
                          dot={false}
                        />
                      </div>
                    </li>
                  )
                })}
              </ul>
            </Card>
          )}

          {/* Materials */}
          <Card className="p-5 sm:p-6">
            <SectionTitle>{t('course_detail.materials_title')}</SectionTitle>
            {course.materials.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">
                {t('course_detail.materials_empty')}
              </p>
            ) : (
              <ul className="mt-3 flex flex-col gap-2">
                {course.materials.map((m) => (
                  <li key={m.id}>
                    <a
                      href={m.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex items-center gap-3 rounded-xl border border-line px-3.5 py-3 transition hover:border-brand-blue/40 hover:bg-sky-soft"
                    >
                      <span className="grid h-9 w-9 place-items-center rounded-lg bg-sky text-brand-blue">
                        <Icon name={materialIcon[m.kind]} size={18} />
                      </span>
                      <span className="flex-1 text-sm font-medium text-ink">
                        {m.title}
                      </span>
                      <span className="text-muted-foreground transition group-hover:text-brand-blue">
                        <Icon name="external" size={16} />
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        {/* Side: teacher + result + plan */}
        <div className="flex flex-col gap-6">
          <Card className="p-5 sm:p-6">
            <SectionTitle>{t('course_detail.teacher_title')}</SectionTitle>
            <div className="mt-3 flex items-center gap-3">
              <span className="grid h-11 w-11 place-items-center rounded-full bg-sky text-brand-blue">
                <Icon name="profile" size={22} />
              </span>
              <span className="text-sm font-semibold text-ink">
                {classGroup.teacherName}
              </span>
            </div>
          </Card>

          {/* Final grade — from the moment the teacher posts it (OOC-38),
              marked "en revisión" until coordination confirms the register
              and "oficial" after (OOC-180). Pass or not is read against the
              backoffice's pass mark, never a constant. */}
          {enrollment.finalGrade !== null && (
            <Card className="p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SectionTitle>{t('course_detail.result_title')}</SectionTitle>
                <span className="flex items-center gap-1.5">
                  <StatusBadge
                    tone={enrollment.finalGradeOfficial ? 'success' : 'warning'}
                    label={
                      enrollment.finalGradeOfficial
                        ? t('course_detail.result_official')
                        : t('course_detail.result_in_review')
                    }
                  />
                  <HelpHint
                    what={tb('help.portal_grade_status_what')}
                    how={tb('help.portal_grade_status_how')}
                  />
                </span>
              </div>
              {enrollment.finalGrade === 'did_not_attempt' ? (
                <p className="mt-3 text-sm text-muted-foreground">
                  {t('course_detail.result_did_not_attempt')}
                </p>
              ) : (
                <>
                  <p className="mt-3 text-3xl font-bold tracking-tight text-ink">
                    {formatNumber(enrollment.finalGrade, locale)}
                    <span className="text-base font-semibold text-muted-foreground">
                      {' '}
                      {t('course_detail.result_grade_scale')}
                    </span>
                  </p>
                  {passingGrade !== null && (
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      {enrollment.finalGrade >= passingGrade
                        ? t('course_detail.result_pass_note', { passingGrade })
                        : t('course_detail.result_fail_note', { passingGrade })}
                    </p>
                  )}
                </>
              )}
            </Card>
          )}

          <Card className="p-5 sm:p-6">
            <SectionTitle>{t('course_detail.plan_title')}</SectionTitle>
            <dl className="mt-3 flex flex-col gap-3">
              <Field label={t('enrollments.plan_label')}>{plan.name}</Field>
              <Field label={t('enrollments.billing_label')}>
                {t(`billing_mode.${enrollment.billingMode}`)}
              </Field>
              {monthly !== null ? (
                <Field label={t('course_detail.module_price')}>
                  <span className="text-lg text-ink">
                    {monthly.modulePriceCents === null
                      ? '—'
                      : formatMoney(monthly.modulePriceCents, monthly.currency, locale)}
                  </span>
                </Field>
              ) : (
                <Field label={t('course_detail.plan_price')}>
                  <span className="text-lg text-ink">
                    {formatMoney(plan.priceCents, plan.currency, locale)}
                  </span>
                </Field>
              )}
              <Field label={t('common.period')}>{academicPeriod.name}</Field>
              {/* The course's own facts — how it runs, which level, who it is
                  for. They were chips beside the title, where they read as
                  decoration; here they sit with the rest of what was bought. */}
              <Field label={t('course_detail.level_label')}>{course.level}</Field>
              <Field label={t('course_detail.min_age_label')}>
                {t('course_detail.min_age_value', { age: course.minAge })}
              </Field>
              <Field label={t('course_detail.mode_label')}>
                {t('common.online_label')}
              </Field>
            </dl>
            <p className="mt-3 border-t border-line pt-3 text-xs text-muted-foreground">
              {t('course_detail.enrolled_on', {
                date: formatDate(enrollment.createdAt, locale),
              })}
            </p>
          </Card>
        </div>
      </div>
    </div>
  )
}
