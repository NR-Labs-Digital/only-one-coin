import { redirect } from '@/i18n/navigation'

/**
 * The agenda became the calendar (30/11/2026). The old address keeps working —
 * a bookmark or a link already sent lands on the same screen.
 */
export default async function TeacherAgendaRedirect({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  redirect({ href: '/docente/calendar', locale })
}
