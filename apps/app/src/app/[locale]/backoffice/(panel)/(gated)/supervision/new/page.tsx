import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { Link } from '@/i18n/navigation'
import { getStaffSession } from '@/lib/backoffice/session'
import { canRecordSupervision } from '@/lib/backoffice/permissions'
import { getSupervisionForm, listSupervisableRuns } from '@/lib/backoffice/supervision'
import { limaDayOf, prefilledDraft } from '@/lib/backoffice/supervision-form'
import { Card, EmptyState, PageHeader } from '@/components/backoffice/ui'
import { SupervisionForm } from '../supervision-form'

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

/**
 * A new class supervision (OOC-168), against the form version in force.
 * Opened from the agenda's *Concluir* (OOC-172), `?run=&date=` prefill the
 * class and the day; a run not assigned to the session just isn't preselected.
 */
export default async function NewSupervisionPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { locale } = await params
  const query = await searchParams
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
      <PageHeader
        title={t('supervision.new_title')}
        actions={
          <Link
            href="/backoffice/supervision/incidents/new"
            className="inline-flex min-h-tap items-center rounded-lg border border-line bg-white px-3 py-1.5 text-sm font-semibold text-muted-foreground transition hover:text-ink"
          >
            {t('supervision.incidents.new')}
          </Link>
        }
      />
      {form === null || runs === null ? (
        <Card className="p-4">
          <EmptyState icon="alert" title={t('supervision.load_error')} body={t('class_groups.load_error_body')} />
        </Card>
      ) : (
        <SupervisionForm
          mode="create"
          groups={form.groups}
          runs={runs}
          initial={prefilledDraft(
            today,
            runs.some((run) => run.classGroupModuleId === one(query.run)) ? one(query.run) : undefined,
            one(query.date),
          )}
          today={today}
        />
      )}
    </div>
  )
}
