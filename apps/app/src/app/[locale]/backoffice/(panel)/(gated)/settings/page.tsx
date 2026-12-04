import { isFeatureEnabled } from '@/lib/feature-flags/server'
import { getTranslations, setRequestLocale } from 'next-intl/server'
import { getStaffSession } from '@/lib/backoffice/session'
import { getConstanciaFeeCents, getPlatformSettings } from '@/lib/backoffice/platform-settings'
import { ConstanciaPriceForm } from './constancia-price-form'
import { canConfigureSettings } from '@/lib/backoffice/permissions'
import { EmptyState, PageHeader } from '@/components/backoffice/ui'
import { SettingsTabs } from './settings-tabs'
import { AcademicSettingsForm } from './academic-form'

/**
 * Platform settings — the values every screen already runs on, in the one place
 * somebody can change them. One section, two screens (same pattern as
 * payments): this one holds the academic rules and procedures, the sibling
 * under `/settings/receipts` holds what the receipt pipeline approves on.
 *
 * Nothing here is a new rule. Each field lives in `platform_settings` and is
 * read by the screens that apply it (OOC-41) — putting them behind a screen is
 * what stops a change of "aprobado" from being a deploy.
 *
 * Admin only. The gate here draws the form or the locked state; the check that
 * counts is the role declared on the route in `apps/api` (CLAUDE.md §8).
 */
export default async function SettingsPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('bo')

  const staff = await getStaffSession()

  if (!canConfigureSettings(staff)) {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader title={t('settings.title')} />
        <EmptyState
          icon="shield"
          title={t('settings.locked_title')}
          body={t('settings.locked_body')}
        />
      </div>
    )
  }


  const tabs = <SettingsTabs />

  /* A failure is shown as a failure: a form filled with made-up numbers would
     look saved, and saving it would overwrite the real ones. */
  const [settings, constanciaFeeCents] = await Promise.all([getPlatformSettings(), getConstanciaFeeCents()])
  if (!settings || constanciaFeeCents === null) {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader title={t('settings.title')} />
        {tabs}
        <EmptyState icon="alert" title={t('settings.load_error_title')} body={t('settings.load_error_body')} />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('settings.title')} />
      {tabs}
      <AcademicSettingsForm
        settings={{
          passingGrade: settings.passingGrade,
          certificateDeadlineBusinessDays: settings.certificateDeadlineBusinessDays,
          contractAlertDays: settings.contractAlertDays,
          gradeSubmissionHours: settings.gradeSubmissionHours,
          complaintResponseBusinessDays: settings.complaintResponseBusinessDays,
          progressionRequiresPassingGrade: settings.progressionRequiresPassingGrade,
          classroomAccountMaxTeachers: settings.classroomAccountMaxTeachers,
          classGroupAlmostFullPercent: settings.classGroupAlmostFullPercent,
        }}
        showClassroomCap={await isFeatureEnabled('backoffice.classroom_accounts')}
      />
      <ConstanciaPriceForm amountCents={constanciaFeeCents} />
    </div>
  )
}
