import { getFeatureFlags, isFeatureEnabled } from '@/lib/feature-flags/server'
import { setRequestLocale } from 'next-intl/server'
import { getTeacherSession } from '@/lib/backoffice/session'
import type { Locale } from '@/lib/format'
import { isoToLimaDateTime } from '@/lib/backoffice/lima-date'
import { toMinutes } from '@/lib/backoffice/availability'
import { TeacherHome } from './teacher-home'

/** Where the docente portal starts — see `TeacherHome`. */
export default async function TeacherHomePage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const staff = await getTeacherSession()
  /* Today and now in Lima, read here so server and browser agree (`lib/docente/schedule.ts`). */
  const now = isoToLimaDateTime(new Date().toISOString())
  const teacherFlags = await getFeatureFlags('teacher')
  return (
    <TeacherHome
      staff={staff}
      locale={locale as Locale}
      classroomAccess={await isFeatureEnabled('backoffice.classroom_accounts')}
      today={now.slice(0, 10)}
      nowMinutes={toMinutes(now.slice(11, 16))}
      classLinks={teacherFlags['teacher.class_links']}
      supervisionReports={teacherFlags['teacher.supervision_reports']}
    />
  )
}
