import { getTranslations, setRequestLocale } from 'next-intl/server'
import { isTeaching, listOwnClassGroups, listOwnClassGroupStudents } from '@/lib/docente/teaching'
import { EmptyState } from '@/components/backoffice/ui'
import { HelpHint } from '@/components/backoffice/help-hint'
import { ClassTools } from './class-tools'

/**
 * Class tools — a prototype (30/11/2026, `teacher.class_tools`, off in
 * production): what a teacher runs the live class with — a random student,
 * groups, a timer, a round of turns — on the names of their own roster.
 *
 * Read only, like the rest of the portal: the class groups and the roster come
 * from `/teaching/*`, scoped by the session in the API (CLAUDE.md §8), and the
 * class picked in the URL is looked up in that list, never trusted by itself.
 * Nothing the tools do is saved or sent — they live in this screen only, so
 * there is no attendance or participation record here (frequency is still an
 * open question, CLAUDE.md §1).
 */
export default async function TeacherClassToolsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ class?: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('bo')
  const { class: requested } = await searchParams

  const groups = await listOwnClassGroups()
  const running = (groups ?? []).filter(isTeaching)
  const current = running.find((group) => group.id === requested) ?? running[0] ?? null
  const students = current ? await listOwnClassGroupStudents(current.id) : null

  const label = (
    <span className="inline-flex flex-wrap items-center gap-2">
      {t('class_tools.title')}
      <span className="rounded-full bg-brand-yellow px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-ink">
        {t('class_tools.prototype_badge')}
      </span>
      <span className="normal-case tracking-normal text-white">
        <HelpHint what={t('help.teach_class_tools_what')} how={t('help.teach_class_tools_how')} />
      </span>
    </span>
  )

  return (
    <div className="flex flex-col gap-5">
      {current === null && (
        <header className="flex flex-col gap-1">
          <span className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">{t('class_tools.title')}</h1>
            <span className="rounded-full bg-brand-yellow px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-ink">
              {t('class_tools.prototype_badge')}
            </span>
            <HelpHint what={t('help.teach_class_tools_what')} how={t('help.teach_class_tools_how')} />
          </span>
          <p className="text-sm text-muted-foreground">{t('class_tools.subtitle')}</p>
        </header>
      )}

      {groups === null || (current !== null && students === null) ? (
        <EmptyState
          icon="alert"
          title={t('teacher_home.load_error_title')}
          body={t('teacher_home.load_error_body')}
        />
      ) : current === null ? (
        <EmptyState
          icon="courses"
          title={t('teacher_home.no_active_title')}
          body={t('teacher_home.no_active_body')}
        />
      ) : (
        <ClassTools
          key={current.id}
          classGroups={running.map((group) => ({
            id: group.id,
            label:
              group.module === null
                ? `${group.courseName} · ${group.code}`
                : `${group.courseName} · ${t('class_group_runs.code_with_module', { code: group.code, number: group.module })}`,
          }))}
          currentId={current.id}
          label={label}
          title={`${current.courseName} · ${
            current.module === null
              ? t('teacher_ui.full_course')
              : t('teacher_ui.module', { number: current.module })
          } · ${current.code}`}
          students={(students ?? []).map((student) => student.studentName)}
        />
      )}
    </div>
  )
}
