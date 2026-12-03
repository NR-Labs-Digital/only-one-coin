import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { listAssessmentSchemes, listCatalogCourses, listCatalogLanguages } from '@/lib/backoffice/catalog'
import { getStaffSession } from '@/lib/backoffice/session'
import { canBrowseCatalog, canCreateCourse } from '@/lib/backoffice/permissions'
import { Card, EmptyState, PageHeader } from '@/components/backoffice/ui'
import { AcademicTabs } from '@/components/backoffice/academic-tabs'
import { CoursesView } from './courses-view'

/**
 * Course catalog. A course is what a class group is an instance of
 * (`docs/REQUISITOS.md` RF09), so what changes here changes every class group
 * opened from it afterwards.
 *
 * Two different gates, on purpose: opening a course is an admin call, while
 * configuring one is coordination's day-to-day. Both are screen conveniences —
 * the enforcing check is the role declared on the route in `apps/api`
 * (CLAUDE.md §8).
 */
export default async function CoursesPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('bo')

  const staff = await getStaffSession()
  if (!canBrowseCatalog(staff)) notFound()
  const [rows, languages, schemes] = await Promise.all([
    listCatalogCourses(),
    listCatalogLanguages(),
    listAssessmentSchemes(),
  ])

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('nav.academic')} />
      <AcademicTabs />
      {rows === null ? (
        <Card className="p-4">
          <EmptyState
            icon="alert"
            title={t('courses.load_error_title')}
            body={t('courses.load_error_body')}
          />
        </Card>
      ) : (
        <CoursesView rows={rows} languages={languages ?? []} schemes={schemes ?? []} canCreate={canCreateCourse(staff)} />
      )}
    </div>
  )
}
