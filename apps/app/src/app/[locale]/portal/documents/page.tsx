import { getTranslations, setRequestLocale } from 'next-intl/server'
import { Card, PageHeader } from '@/components/portal/ui'
import { getAttachments } from '@/lib/attachments/server'
import { getIssuedDocuments } from '@/lib/issued-documents/server'
import { AttachmentsSection } from '@/components/attachments/attachments-section'

/**
 * Documentos — what is on the student's file, to read and download (OOC-148):
 * the constancia and the certificate the institution issued (OOC-33), with
 * their verification code, and what the coordination attached, each labelled
 * by origin.
 *
 * A list to keep, not a form: the student no longer sends files from here
 * (decided for the owners' demo, 30/11/2026 — reverses the portal side of
 * OOC-143, to confirm). What the coordination needs from the student it asks
 * for through its own channel and attaches on the file. The paid procedures
 * moved to Solicitudes (`/portal/requests`).
 */
export default async function DocumentsPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('portal')

  const [attachments, issued] = await Promise.all([
    getAttachments({ kind: 'portal' }),
    getIssuedDocuments({ kind: 'portal' }),
  ])

  return (
    <div>
      <PageHeader title={t('documents.title')} subtitle={t('documents.subtitle')} />
      <Card className="p-5">
        <AttachmentsSection
          scope={{ kind: 'portal' }}
          initial={attachments}
          variant="portal"
          canUpload={false}
          canRemove={false}
          issued={issued}
          issuedScope={{ kind: 'portal' }}
        />
      </Card>
    </div>
  )
}
