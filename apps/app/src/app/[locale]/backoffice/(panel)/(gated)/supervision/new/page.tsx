import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { Link } from '@/i18n/navigation'
import { getStaffSession } from '@/lib/backoffice/session'
import { canRecordSupervision } from '@/lib/backoffice/permissions'
import { getSupervisionForm, listSupervisableRuns } from '@/lib/backoffice/supervision'
import { emptyDraft, limaDayOf } from '@/lib/backoffice/supervision-form'
import { Card, EmptyState, PageHeader } from '@/components/backoffice/ui'
import { SupervisionForm } from '../supervision-form'

/** A new class supervision (OOC-168), against the form version in force. */
export default async function NewSupervisionPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('bo')
  const staff = await getStaffSession()
  if (!canRecordSupervision(staff)) notFound()

  const [form, runs] = await Promise.all([getSupervisionForm(), listSupervisableRuns()])
  const today = limaDayOf(new Date())

  return (
    <div className="flex flex-col gap-5">
      <Link href="/backoffice/supervision" className="text-sm font-semibold text-brand-blue hover:underline">
        {t('supervision.back')}
      </Link>
      <PageHeader title={t('supervision.new_title')} />
      {form === null || runs === null ? (
        <Card className="p-4">
          <EmptyState icon="alert" title={t('supervision.load_error')} body={t('class_groups.load_error_body')} />
        </Card>
      ) : (
        <SupervisionForm mode="create" groups={form.groups} runs={runs} initial={emptyDraft(today)} today={today} />
      )}
    </div>
  )
}
