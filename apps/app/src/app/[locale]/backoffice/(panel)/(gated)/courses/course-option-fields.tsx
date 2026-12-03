'use client'

import { useTranslations } from 'next-intl'
import type { AssessmentScheme } from '@ooc/domain/assessment'
import type { CertificateRule, CourseOptions } from '@/lib/backoffice/types'
import {
  moduleMaterialIssues,
  resizeModuleMaterials,
  setModuleMaterial,
} from '@/lib/backoffice/module-materials'
import { Toggle } from '@/components/backoffice/controls'
import { HelpField, HelpHint } from '@/components/backoffice/help-hint'
import { OptionalMark } from '@/components/backoffice/ui'
import { AutoGrid, fullRowClass } from '@/components/layout/auto-grid'

const CERTIFICATE_RULES: CertificateRule[] = ['automatic', 'exam_required']

const fieldClass =
  'rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink outline-none transition focus:border-brand-blue focus:ring-2 focus:ring-brand-blue/15'

const labelClass =
  'text-xs font-medium uppercase tracking-wide text-muted-foreground'

/**
 * The configurable half of a course, shared by the create form and the options
 * sheet. One component on purpose: whoever opens a course sets these, and
 * coordination changes them later — if the two screens drifted, a course would
 * be created with a field the sheet cannot reach, or the other way round.
 */
export function CourseOptionFields({
  value,
  onChange,
  schemes,
  assessmentLocked = false,
  wide = false,
  hideActive = false,
}: {
  value: CourseOptions
  onChange: (options: CourseOptions) => void
  /** The assessment schemes a course may grade by (OOC-181). */
  schemes: AssessmentScheme[]
  /** A grade was posted by exam: the scheme and the intensive flag are fixed. */
  assessmentLocked?: boolean
  /** Three fields across instead of two — the create form has the room, the sheet does not. */
  wide?: boolean
  /** A new course is born in the catalog — there is nothing to switch off yet. */
  hideActive?: boolean
}) {
  const t = useTranslations('bo')

  function set<K extends keyof CourseOptions>(key: K, next: CourseOptions[K]) {
    onChange({ ...value, [key]: next })
  }

  // The draft keeps every link typed; the module count only decides how many
  // fields show and how many are sent (OOC-94) — see setModuleMaterial.
  function setMaterial(index: number, link: string) {
    set('moduleMaterials', setModuleMaterial(value.moduleMaterials, value.modules, index, link))
  }

  // A course written before OOC-94 has no links yet: its fields show blank.
  const materials = resizeModuleMaterials(value.moduleMaterials, value.modules)
  const issues = moduleMaterialIssues(materials)
  const scheme = schemes.find((item) => item.id === value.assessmentSchemeId) ?? null

  return (
    <div className="flex flex-col gap-4">
      {/* The prop only sets how tight the columns may get: the sheet is
          narrow at every viewport width, so it packs the fields closer rather
          than waiting for a screen size that never arrives there. */}
      <AutoGrid min={wide ? '14rem' : '11rem'} gap="gap-3">
        <HelpField
          label={t('course_options.min_age')}
          what={t('help.min_age_what')}
          how={t('help.min_age_how')}
        >
          {(id) => (
            <input
              id={id}
              type="number"
              min={0}
              max={99}
              value={value.minAge}
              onChange={(event) => set('minAge', Number(event.target.value))}
              className={`${fieldClass} tabular-nums`}
            />
          )}
        </HelpField>

        <HelpField
          label={t('course_options.modules')}
          what={t('help.modules_what')}
          how={t('help.modules_how')}
        >
          {(id) => (
            <input
              id={id}
              type="number"
              min={1}
              max={20}
              value={value.modules}
              onChange={(event) => set('modules', Number(event.target.value))}
              className={`${fieldClass} tabular-nums`}
            />
          )}
        </HelpField>

        <HelpField
          label={t('course_options.total_hours')}
          what={t('help.total_hours_what')}
          how={t('help.total_hours_how')}
        >
          {(id) => (
            <input
              id={id}
              type="number"
              min={1}
              max={999}
              value={value.totalHours}
              onChange={(event) => set('totalHours', Number(event.target.value))}
              className={`${fieldClass} tabular-nums`}
            />
          )}
        </HelpField>

        {/* Full width: the rule names do not fit half a row, and a truncated
            one reads as a different rule. The (?) carries the meaning the
            short label drops. */}
        <HelpField
          label={t('course_options.certificate_rule')}
          what={t(`certificate_rule_hint.${value.certificateRule}`)}
          how={t('help.certificate_how')}
          className={fullRowClass}
        >
          {(id) => (
            <select
              id={id}
              value={value.certificateRule}
              onChange={(event) =>
                set('certificateRule', event.target.value as CertificateRule)
              }
              className={fieldClass}
            >
              {CERTIFICATE_RULES.map((rule) => (
                <option key={rule} value={rule}>
                  {t(`certificate_rule.${rule}`)}
                </option>
              ))}
            </select>
          )}
        </HelpField>
      </AutoGrid>

      {/* OOC-181: how the module's grade is made. Fixed by the first grade
          posted by exam — the API refuses the change too; the notice says why
          the fields are off before anyone tries. */}
      <fieldset className="flex flex-col gap-3">
        <legend className={`mb-1 ${labelClass}`}>{t('course_options.assessment')}</legend>
        <HelpField
          label={t('course_options.assessment_scheme')}
          what={t('help.assessment_scheme_what')}
          how={t('help.assessment_scheme_how')}
        >
          {(id) => (
            <select
              id={id}
              value={value.assessmentSchemeId ?? ''}
              disabled={assessmentLocked}
              onChange={(event) => set('assessmentSchemeId', event.target.value === '' ? null : event.target.value)}
              className={`${fieldClass} disabled:cursor-not-allowed disabled:opacity-60`}
            >
              <option value="">{t('course_options.assessment_none')}</option>
              {schemes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          )}
        </HelpField>
        {scheme && (
          <p className="-mt-1 text-xs text-muted-foreground">
            {t('course_options.assessment_exams', { exams: scheme.exams.map((exam) => exam.label).join(' · ') })}
          </p>
        )}
        <div className="flex items-start gap-1.5">
          <div className="flex-1">
            <Toggle
              checked={value.intensive}
              disabled={assessmentLocked}
              onChange={(next) => set('intensive', next)}
              label={t('course_options.intensive')}
            />
          </div>
          <HelpHint what={t('help.intensive_what')} how={t('help.intensive_how')} />
        </div>
        {assessmentLocked && (
          <p className="text-xs text-amber-800">{t('course_options.assessment_locked')}</p>
        )}
      </fieldset>

      {materials.length > 0 && (
        <fieldset className="flex flex-col gap-2">
          <legend className={`mb-1 flex items-center gap-1.5 ${labelClass}`}>
            {t('course_options.module_materials')}
            <OptionalMark label={t('common.optional')} />
            <HelpHint what={t('course_options.module_materials_hint')} how={t('help.materials_how')} />
          </legend>
          {/* OOC-197: whoever files the material is not whoever opens the
              course, so the screen says outright that blank is fine. */}
          <p className="-mt-1 text-xs text-muted-foreground">{t('course_options.module_materials_optional')}</p>
          <AutoGrid min="16rem" gap="gap-3">
            {materials.map((link, index) => {
              // Blank is fine (OOC-197); only a link typed and wrong says so.
              const shown = issues[index]
              return (
                <label key={index} className="flex flex-col gap-1">
                  <span className={labelClass}>{t('course_options.module_material', { n: index + 1 })}</span>
                  <input
                    type="url"
                    inputMode="url"
                    value={link}
                    onChange={(event) => setMaterial(index, event.target.value)}
                    aria-invalid={shown !== null}
                    className={fieldClass}
                  />
                  {shown && (
                    <span className="text-xs text-red-700">{t(`course_options.module_material_${shown}`)}</span>
                  )}
                </label>
              )
            })}
          </AutoGrid>
        </fieldset>
      )}

      <fieldset className="flex flex-col gap-3">
        <legend className={`mb-1 flex items-center gap-1.5 ${labelClass}`}>
          {t('course_options.procedures')}
          <HelpHint what={t('help.procedures_what')} how={t('help.procedures_how')} />
        </legend>
        {(
          /* eslint-disable i18next/no-literal-string --
             second element of each tuple is an i18n *key* (fed to `t()`
             below), not text shown to the user. */
          [
            ['allowsTransfer', 'course_options.allows_transfer'],
            ['allowsFreeze', 'course_options.allows_freeze'],
            ['allowsEnrollmentTransfer', 'course_options.allows_enrollment_transfer'],
          ] as const
          /* eslint-enable i18next/no-literal-string */
        ).map(([key, label]) => (
          <Toggle
            key={key}
            checked={value[key]}
            onChange={(next) => set(key, next)}
            label={t(label)}
          />
        ))}
      </fieldset>

      {!hideActive && (
        <div className="border-t border-line pt-4">
          <Toggle
            checked={value.active}
            onChange={(next) => set('active', next)}
            label={t('course_options.active')}
            hint={t('course_options.active_hint')}
          />
        </div>
      )}
    </div>
  )
}

/** What a course starts from before anyone touches it. */
export const DEFAULT_COURSE_OPTIONS: CourseOptions = {
  minAge: 13,
  modules: 4,
  moduleMaterials: ['', '', '', ''],
  totalHours: 80,
  certificateRule: 'automatic',
  allowsFreeze: true,
  allowsTransfer: false,
  // Free and offered unless a course says otherwise (docs/REGRAS-NEGOCIO.md §5).
  allowsEnrollmentTransfer: true,
  // A single final grade until someone picks a scheme (OOC-181).
  assessmentSchemeId: null,
  intensive: false,
  active: true,
}
