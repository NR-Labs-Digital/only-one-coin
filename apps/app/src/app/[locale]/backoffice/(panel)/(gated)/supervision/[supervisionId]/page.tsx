import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { Link } from '@/i18n/navigation'
import { getStaffSession } from '@/lib/backoffice/session'
import { canRecordSupervision } from '@/lib/backoffice/permissions'
import { getSupervision } from '@/lib/backoffice/supervision'
import { draftOf, limaDayOf } from '@/lib/backoffice/supervision-form'
import { formatDateTime, type Locale } from '@/lib/format'
import { Card, EmptyState, PageHeader } from '@/components/backoffice/ui'
import { SupervisionForm } from '../supervision-form'
import { RetireSupervisionButton } from './retire-button'

/**
 * One class supervision (OOC-168): editable by its supervisor and by who
 * corrects everyone's; read-only for who only reads everyone's. Someone
 * else's, without that, is the API's 404 — the same as a missing one.
 */
export default async function SupervisionDetailPage({
  params,
}: {
  params: Promise<{ locale: string; supervisionId: string }>
}) {
  const { locale, supervisionId } = await params
  setRequestLocale(locale)
  const t = await getTranslations('bo')
  const staff = await getStaffSession()
  // The API declares `record_own` on the detail; who only reads everyone's opens it from the list.
  if (!canRecordSupervision(staff)) notFound()

  const detail = await getSupervision(supervisionId)
  if (detail === 'not_found') notFound()

  return (
    <div className="flex flex-col gap-5">
      <Link href="/backoffice/supervision/history" className="text-sm font-semibold text-brand-blue hover:underline">
        {t('supervision.back')}
      </Link>
      {detail === null ? (
        <Card className="p-4">
          <EmptyState icon="alert" title={t('supervision.load_error')} body={t('class_groups.load_error_body')} />
        </Card>
      ) : (
        <>
          <PageHeader
            title={t('supervision.detail_title', { teacher: detail.teacherName })}
            actions={detail.canEdit ? <RetireSupervisionButton supervisionId={detail.id} /> : undefined}
          />
          <p className="text-sm text-muted-foreground">
            {t('supervision.recorded_by', {
              name: detail.supervisorName ?? '—',
              date: formatDateTime(detail.createdAt, locale as Locale),
              version: detail.formVersion,
            })}
          </p>
          <SupervisionForm
            mode={detail.canEdit ? 'edit' : 'read'}
            groups={detail.groups}
            initial={draftOf(detail)}
            supervisedClass={detail}
            supervisionId={detail.id}
            today={limaDayOf(new Date())}
          />
        </>
      )}
    </div>
  )
}
