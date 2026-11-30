import { getTranslations } from 'next-intl/server'
import { Link } from '@/i18n/navigation'
import type { OwnGradeRegisterRow, TeachingClassGroup } from '@/lib/docente/teaching'
import { slotsLabel } from '@/lib/backoffice/schedule'
import { agendaClassGroup } from '@/lib/agenda'
import { classWhen, nextClass } from '@/lib/docente/schedule'
import { classDoors } from '@/lib/docente/class-doors'
import { StatusBadge } from '@/components/backoffice/ui'
import { classGroupTone } from '@/components/backoffice/status-tone'
import { registerTone } from '@/components/grades/register-tone'
import { HelpHint } from '@/components/backoffice/help-hint'
import { BoIcon } from '@/components/backoffice/icons'
import { AutoGrid } from '@/components/layout/auto-grid'
import { ClassDoors } from '@/components/docente/class-doors'
import { ClassWhenLabel } from '@/components/docente/class-when'

/** List order: what is being taught first, then what is closing. Nothing still enrolling reaches the portal. */
const statusOrder: Partial<Record<TeachingClassGroup['status'], number>> = {
  in_progress: 0,
  finished: 1,
}

/**
 * The teacher's class groups as cards (redesign of 30/11/2026): what a card
 * answers is what the teacher looks for — which class, when it meets next,
 * how far the grades are, and the doors. Grouped by language once there is
 * more than one. Each card opens the class group at its own address, the one
 * the API checks as the teacher's.
 */
export async function ClassGroupList({
  groups,
  registers,
  today,
  nowMinutes,
  classLinks,
}: {
  /** `teacher.class_links`: the Meet, Classroom and material doors on each card. */
  classLinks: boolean
  groups: TeachingClassGroup[]
  /** The open grade registers (OOC-170); null when that read failed — the cards then show no grades line. */
  registers: OwnGradeRegisterRow[] | null
  today: string
  nowMinutes: number
}) {
  const t = await getTranslations('bo')

  const ordered = [...groups].sort(
    (a, b) =>
      (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9) ||
      (b.startsOn ?? '').localeCompare(a.startsOn ?? ''),
  )
  const languages = [
    ...new Map(ordered.map((group) => [group.language.id, group.language])).values(),
  ].sort((a, b) => a.name.localeCompare(b.name))
  const byLanguage = languages.length > 1

  return (
    <div className="flex flex-col gap-6">
      {languages.map((language) => (
        <section key={language.id} className="flex flex-col gap-3">
          {byLanguage && (
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              {language.name}
            </h2>
          )}
          <AutoGrid min="20rem" gap="gap-4" fill className="items-start">
            {ordered
              .filter((group) => group.language.id === language.id)
              .map((group) => {
                const register =
                  registers?.find(
                    (row) => row.classGroupModuleId === group.id && row.status !== 'official',
                  ) ?? null
                const agenda = agendaClassGroup(group)
                const moment = agenda && group.status === 'in_progress' ? nextClass([agenda], today, nowMinutes) : null
                const href = `/docente/class-groups/${group.id}`
                return (
                  <article
                    key={group.id}
                    className="relative flex flex-col gap-3 rounded-2xl border border-line bg-white p-4 shadow-card transition hover:border-brand-blue/50"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        {/* The title link stretches over the card; the doors below sit above it. */}
                        <Link
                          href={href}
                          className="text-base font-semibold text-ink after:absolute after:inset-0 after:rounded-2xl"
                        >
                          {group.courseName}
                        </Link>
                        <p className="text-xs tabular-nums text-muted-foreground">
                          {group.module === null
                            ? group.fullCourse
                              ? `${group.code} · ${t('teacher_ui.full_course')}`
                              : group.code
                            : t('class_group_runs.code_with_module', { code: group.code, number: group.module })}
                        </p>
                      </div>
                      <StatusBadge
                        tone={classGroupTone[group.status]}
                        label={t(`class_group_status.${group.status}`)}
                      />
                    </div>

                    <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
                      <div>
                        <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                          {t('class_facts.schedule')}
                        </dt>
                        <dd className="tabular-nums text-ink">{slotsLabel(group.slots, t)}</dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                          {t('class_list.col_students')}
                        </dt>
                        <dd className="text-ink">{t('teacher_ui.students', { count: group.students })}</dd>
                      </div>
                      {moment && (
                        <div className="col-span-2">
                          <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                            {t('class_list.next_class')}
                          </dt>
                          <dd className="font-medium text-brand-blue">
                            <ClassWhenLabel when={classWhen(moment, today, nowMinutes)} />
                          </dd>
                        </div>
                      )}
                    </dl>

                    {register && (
                      <div className="flex flex-col gap-1.5 rounded-xl bg-sky-soft/50 px-3 py-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-semibold text-ink">
                            {t('grade_register.progress', { graded: register.graded, total: register.total })}
                          </span>
                          <StatusBadge
                            tone={registerTone[register.status]}
                            label={t(`grade_register.status.${register.status}`)}
                          />
                          {register.overdue && (
                            <span className="font-semibold text-amber-700">{t('grade_register.overdue')}</span>
                          )}
                          <span className="relative z-10 ml-auto">
                            <HelpHint
                              what={t('help.teach_card_grades_what')}
                              how={t('help.teach_card_grades_how')}
                            />
                          </span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-white">
                          <span
                            className="block h-full rounded-full bg-brand-blue"
                            style={{
                              width: `${register.total === 0 ? 0 : Math.round((register.graded / register.total) * 100)}%`,
                            }}
                          />
                        </div>
                      </div>
                    )}

                    {/* The doors, finished class groups too (their final grade
                        comes after the last class); the card's title already
                        opens the class group, so no button to it. Behind
                        `teacher.class_links`, like every door of the portal. */}
                    {classLinks && (
                      <ClassDoors
                        tone="light"
                        className="relative z-10"
                        doors={classDoors({
                          meetUrl: group.meetUrl,
                          classroomLinks: group.classroomLinks,
                          materialUrl: group.moduleMaterialUrl,
                          module: group.module,
                          classPath: null,
                        })}
                      />
                    )}
                    {group.status === 'finished' && (
                      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <BoIcon name="clock" size={13} />
                        {t('class_list.finished_hint')}
                      </p>
                    )}
                  </article>
                )
              })}
          </AutoGrid>
        </section>
      ))}
    </div>
  )
}
