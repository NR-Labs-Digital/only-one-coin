import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { Link } from '@/i18n/navigation'
import { getStaffSession } from '@/lib/backoffice/session'
import { canRecordSupervision } from '@/lib/backoffice/permissions'
import { listSupervisionTeachers } from '@/lib/backoffice/supervision'
import { listIncidentTypes } from '@/lib/backoffice/supervision-incidents'
import { emptyIncidentDraft } from '@/lib/backoffice/supervision-incidents-form'
import { limaDayOf } from '@/lib/backoffice/supervision-form'
import { Card, EmptyState, PageHeader } from '@/components/backoffice/ui'
import { IncidentForm } from '../incident-form'

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

/**
 * A new incident (OOC-173). Opened from a class of the agenda, `?teacher=`
 * prefills its teacher; one not on the board's list is ignored.
 */
export default async function NewIncidentPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('bo')
  const staff = await getStaffSession()
  if (!canRecordSupervision(staff)) notFound()

  const query = await searchParams
  const [teachers, types] = await Promise.all([listSupervisionTeachers(), listIncidentTypes()])
  const today = limaDayOf(new Date())
  const teacher = one(query.teacher)
  const prefilled = teachers?.some((item) => item.id === teacher) ? teacher : undefined

  return (
    <div className="flex flex-col gap-5">
      <Link href="/backoffice/supervision/incidents" className="text-sm font-semibold text-brand-blue hover:underline">
        {t('supervision.incidents.back')}
      </Link>
      <PageHeader title={t('supervision.incidents.new_title')} />
      {teachers === null || types === null ? (
        <Card className="p-4">
          <EmptyState icon="alert" title={t('supervision.incidents.load_error')} body={t('class_groups.load_error_body')} />
        </Card>
      ) : (
        <IncidentForm mode="create" initial={emptyIncidentDraft(today, prefilled)} today={today} teachers={teachers} types={types} />
      )}
    </div>
  )
}
