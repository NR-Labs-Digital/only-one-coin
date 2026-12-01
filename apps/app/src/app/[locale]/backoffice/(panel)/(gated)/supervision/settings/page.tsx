import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { getStaffSession } from '@/lib/backoffice/session'
import { canConfigureSupervision } from '@/lib/backoffice/permissions'
import { getSupervisionBlocks } from '@/lib/backoffice/supervision'
import { Card, EmptyState, PageHeader } from '@/components/backoffice/ui'
import { SupervisionTabs } from '../supervision-tabs'
import { BlocksEditor } from './blocks-editor'

/** The supervision settings (OOC-172): the time blocks of the agenda, for who holds `supervision.configure`. */
export default async function SupervisionSettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('bo')
  const staff = await getStaffSession()
  if (!canConfigureSupervision(staff)) notFound()

  const blocks = await getSupervisionBlocks()

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('supervision.title')} />
      <SupervisionTabs />
      {blocks === null ? (
        <Card className="p-4">
          <EmptyState icon="alert" title={t('supervision.settings.load_error')} body={t('class_groups.load_error_body')} />
        </Card>
      ) : (
        <BlocksEditor initial={blocks} />
      )}
    </div>
  )
}
