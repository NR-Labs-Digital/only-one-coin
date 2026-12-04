'use client'

import { useTranslations } from 'next-intl'
import type { PlatformSettings } from '@/lib/backoffice/platform-settings'
import { Card } from '@/components/backoffice/ui'
import { Toast } from '@/components/backoffice/controls'
import { Notice, Row, SettingsActions, numberClass, useSettingsForm } from './settings-ui'

/** The academic half of the settings. */
export type AcademicSettings = Pick<
  PlatformSettings,
  | 'passingGrade'
  | 'certificateDeadlineBusinessDays'
  | 'contractAlertDays'
  | 'gradeSubmissionHours'
  | 'complaintResponseBusinessDays'
  | 'progressionRequiresPassingGrade'
  | 'classroomAccountMaxTeachers'
  | 'classGroupAlmostFullPercent'
>

/**
 * The academic numbers the platform runs on: what counts as approved, how long
 * the institution has to issue and how early a contract starts warning. Settings rather than constants: the Asociación
 * changing what a rule means must not require a deploy.
 *
 * Saved to `apps/api` (`PATCH /settings`, OOC-41), one audit entry per
 * changed number; grades, certificates, the student's documents and the
 * teacher roster read them from there. What a procedure costs is next to it,
 * in `ConstanciaPriceForm`: it is a versioned price, not a setting (OOC-83).
 */
export function AcademicSettingsForm({
  settings,
  showClassroomCap,
}: {
  settings: AcademicSettings
  /** The `backoffice.classroom_accounts` flag: off, the cap is not drawn (and not changed). */
  showClassroomCap: boolean
}) {
  const t = useTranslations('bo')
  const { draft, set, dirty, saving, toast, dismissToast, save, cancel } = useSettingsForm(settings)

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3">
        <Card className="divide-y divide-line">
          <Row
            helpLabel={t('common.help')}
            label={t('settings.passing_grade_label')}
            hint={t('settings.passing_grade_hint')}
            value={t('settings.passing_grade_value', { grade: draft.passingGrade })}
          >
            <input
              type="number"
              min={0}
              max={20}
              step={1}
              aria-label={t('settings.passing_grade_label')}
              value={draft.passingGrade}
              onChange={(event) => set('passingGrade', Number(event.target.value))}
              className={numberClass}
            />
          </Row>

          <Row
            helpLabel={t('common.help')}
            label={t('settings.progression_requires_passing_label')}
            hint={t('settings.progression_requires_passing_hint')}
            value={t(
              draft.progressionRequiresPassingGrade
                ? 'settings.progression_requires_passing_on'
                : 'settings.progression_requires_passing_off',
            )}
          >
            <label className="inline-flex min-h-tap items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={draft.progressionRequiresPassingGrade}
                onChange={(event) => set('progressionRequiresPassingGrade', event.target.checked)}
                className="size-4 accent-brand-blue"
              />
              {t('settings.progression_requires_passing_toggle')}
            </label>
          </Row>

          <Row
            helpLabel={t('common.help')}
            label={t('settings.grade_submission_label')}
            hint={t('settings.grade_submission_hint')}
            value={t('settings.hours_value', { hours: draft.gradeSubmissionHours })}
          >
            <input
              type="number"
              min={1}
              max={720}
              aria-label={t('settings.grade_submission_label')}
              value={draft.gradeSubmissionHours}
              onChange={(event) => set('gradeSubmissionHours', Number(event.target.value))}
              className={numberClass}
            />
          </Row>

          <Row
            helpLabel={t('common.help')}
            label={t('settings.certificate_deadline_label')}
            hint={t('settings.certificate_deadline_hint')}
            value={t('settings.business_days_value', {
              days: draft.certificateDeadlineBusinessDays,
            })}
          >
            <input
              type="number"
              min={1}
              max={90}
              aria-label={t('settings.certificate_deadline_label')}
              value={draft.certificateDeadlineBusinessDays}
              onChange={(event) =>
                set('certificateDeadlineBusinessDays', Number(event.target.value))
              }
              className={numberClass}
            />
          </Row>

          <Row
            helpLabel={t('common.help')}
            label={t('settings.complaint_deadline_label')}
            hint={t('settings.complaint_deadline_hint')}
            value={t('settings.business_days_value', { days: draft.complaintResponseBusinessDays })}
          >
            <input
              type="number"
              min={1}
              max={60}
              aria-label={t('settings.complaint_deadline_label')}
              value={draft.complaintResponseBusinessDays}
              onChange={(event) => set('complaintResponseBusinessDays', Number(event.target.value))}
              className={numberClass}
            />
          </Row>

          <Row
            helpLabel={t('common.help')}
            label={t('settings.contract_alert_label')}
            hint={t('settings.contract_alert_hint')}
            value={t('settings.days_value', { days: draft.contractAlertDays })}
          >
            <input
              type="number"
              min={1}
              max={180}
              aria-label={t('settings.contract_alert_label')}
              value={draft.contractAlertDays}
              onChange={(event) => set('contractAlertDays', Number(event.target.value))}
              className={numberClass}
            />
          </Row>

          <Row
            helpLabel={t('common.help')}
            label={t('settings.almost_full_label')}
            hint={t('settings.almost_full_hint')}
            value={t('settings.percent_value', { percent: draft.classGroupAlmostFullPercent })}
          >
            <input
              type="number"
              min={1}
              max={100}
              step={1}
              aria-label={t('settings.almost_full_label')}
              value={draft.classGroupAlmostFullPercent}
              onChange={(event) => set('classGroupAlmostFullPercent', Number(event.target.value))}
              className={numberClass}
            />
          </Row>

          {showClassroomCap && (
            <Row
              helpLabel={t('common.help')}
              label={t('settings.classroom_max_label')}
              hint={t('settings.classroom_max_hint')}
              value={t('settings.teachers_value', { count: draft.classroomAccountMaxTeachers })}
            >
              <input
                type="number"
                min={1}
                max={50}
                aria-label={t('settings.classroom_max_label')}
                value={draft.classroomAccountMaxTeachers}
                onChange={(event) => set('classroomAccountMaxTeachers', Number(event.target.value))}
                className={numberClass}
              />
            </Row>
          )}
        </Card>
        <Notice>{t('settings.academic_notice')}</Notice>
      </section>

      <SettingsActions dirty={dirty} saving={saving} onSave={save} onCancel={cancel} />

      <Toast message={toast} onDismiss={dismissToast} />
    </div>
  )
}
