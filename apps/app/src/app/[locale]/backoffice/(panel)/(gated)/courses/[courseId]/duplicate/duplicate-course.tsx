'use client'

import { useRouter } from '@/i18n/navigation'
import type { AssessmentScheme } from '@ooc/domain/assessment'
import type { CourseDetail, CourseLanguage, CourseRow } from '@/lib/backoffice/types'
import { NewCourseForm } from '../../new-course-form'

/** The form's two exits: the new course's page on save, the source's on cancel. */
export function DuplicateCourse({
  source,
  courses,
  languages,
  schemes,
}: {
  source: CourseDetail
  courses: CourseRow[]
  languages: CourseLanguage[]
  schemes: AssessmentScheme[]
}) {
  const router = useRouter()
  return (
    <NewCourseForm
      source={source}
      courses={courses}
      languages={languages}
      schemes={schemes}
      onCancel={() => router.push(`/backoffice/courses/${source.course.id}`)}
      onCreated={(id) => router.push(`/backoffice/courses/${id}?created=duplicate`)}
    />
  )
}
