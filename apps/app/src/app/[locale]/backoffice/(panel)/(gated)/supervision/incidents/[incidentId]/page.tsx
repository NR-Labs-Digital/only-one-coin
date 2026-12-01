import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { Link } from '@/i18n/navigation'
import { getStaffSession } from '@/lib/backoffice/session'
import { canRecordSupervision } from '@/lib/backoffice/permissions'
import { listSupervisionTeachers } from '@/lib/backoffice/supervision'
import { getIncident, listIncidentTypes } from '@/lib/backoffice/supervision-incidents'
import { incidentDraftOf } from '@/lib/backoffice/supervision-incidents-form'
import { limaDayOf } from '@/lib/backoffice/supervision-form'
import { formatDateTime, type Locale } from '@/lib/format'
import { Card, EmptyState, PageHeader } from '@/components/backoffice/ui'
import { IncidentForm } from '../incident-form'

/**
 * One incident (OOC-173): editable by who recorded it and by who corrects
 * everyone's, read-only for who only reads everyone's. Someone else's,
 * without that, is the API's 404 — the same as a missing one.
 */
export default async function IncidentDetailPage({
  params,
}: {
  params: Promise<{ locale: string; incidentId: string }>
}) {
  const { locale, incidentId } = await params
  setRequestLocale(locale)
  const t = await getTranslations('bo')
  const staff = await getStaffSession()
  if (!canRecordSupervision(staff)) notFound()

  const [detail, teachers, types] = await Promise.all([getIncident(incidentId), listSupervisionTeachers(), listIncidentTypes()])
  if (detail === 'not_found') notFound()

  return (
    <div className="flex flex-col gap-5">
      <Link href="/backoffice/supervision/incidents" className="text-sm font-semibold text-brand-blue hover:underline">
        {t('supervision.incidents.back')}
      </Link>
      {detail === null || teachers === null || types === null ? (
        <Card className="p-4">
          <EmptyState icon="alert" title={t('supervision.incidents.load_error')} body={t('class_groups.load_error_body')} />
        </Card>
      ) : (
        <>
          <PageHeader title={t('supervision.incidents.detail_title', { teacher: detail.teacherName })} />
          <p className="text-sm text-muted-foreground">
            {t('supervision.incidents.recorded_by', {
              name: detail.recordedByName ?? '—',
              date: formatDateTime(detail.createdAt, locale as Locale),
            })}
          </p>
          <IncidentForm
            mode={detail.canEdit ? 'edit' : 'read'}
            initial={incidentDraftOf(detail)}
            today={limaDayOf(new Date())}
            teachers={teachers}
            types={types}
            incident={detail}
          />
        </>
      )}
    </div>
  )
}
