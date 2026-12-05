import { getTranslations, setRequestLocale } from 'next-intl/server'
import { apiFetch } from '@/lib/backoffice/api-client'
import { withProfile } from '@/lib/portal/profile'
import { getStudentSession } from '@/lib/portal/session'
import { formatDateTime } from '@/lib/portal/format'
import type { Locale } from '@/lib/portal/types'
import { Card, EmptyState, PageHeader } from '@/components/portal/ui'
import { HelpHint } from '@/components/backoffice/help-hint'
import { SurveyForm, type SurveyFormGroup } from './survey-form'

/**
 * Encuesta — the survey of the teacher (OOC-165). It lists the profile's
 * open windows (`GET /portal/surveys`): one card per enrollment, the form
 * while unanswered, a thank-you once answered. The questions are data in the
 * three portal languages; the screen picks the reader's.
 */

/** The survey's own languages (the API's locales), keyed apart from the route's. */
type SurveyText = { 'es-PE': string; 'pt-BR': string; en: string }

const SURVEY_LOCALE: Record<Locale, keyof SurveyText> = { es: 'es-PE', pt: 'pt-BR', en: 'en' }

interface PortalSurveysResponse {
  form: { version: string; groups: { key: string; label: SurveyText; items: { key: string; label: SurveyText }[] }[] } | null
  surveys: {
    enrollmentId: string
    courseName: string
    teacherName: string
    module: number | null
    fullCourse: boolean
    closesAt: string
    answered: boolean
  }[]
}

export default async function SurveysPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: raw } = await params
  const locale = raw as Locale
  setRequestLocale(raw)
  const t = await getTranslations('portal')
  const tb = await getTranslations('bo')
  await getStudentSession()

  const response = await apiFetch(await withProfile('/api/v1/portal/surveys')).catch(() => null)
  const view = response?.ok ? ((await response.json()) as PortalSurveysResponse) : null

  const pick = (text: SurveyText) => text[SURVEY_LOCALE[locale]] || text['es-PE']
  const groups: SurveyFormGroup[] = (view?.form?.groups ?? []).map((group) => ({
    key: group.key,
    label: pick(group.label),
    items: group.items.map((item) => ({ key: item.key, label: pick(item.label) })),
  }))

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t('survey.page_title')} subtitle={t('survey.page_subtitle')} />

      {view === null ? (
        <EmptyState title={t('survey.load_error_title')} body={t('survey.load_error_body')} />
      ) : view.surveys.length === 0 || !view.form ? (
        <EmptyState title={t('survey.none_title')} body={t('survey.none_body')} />
      ) : (
        view.surveys.map((survey) => (
          <Card key={survey.enrollmentId} as="section" className="flex flex-col gap-4 p-5 sm:p-6">
            <header className="flex flex-col gap-1">
              <h2 className="flex items-center gap-1.5 text-lg font-semibold text-ink">
                {t('survey.card_title', { teacher: survey.teacherName })}
                <HelpHint what={tb('help.portal_survey_what')} how={tb('help.portal_survey_how')} />
              </h2>
              <p className="text-sm text-muted-foreground">
                {survey.fullCourse
                  ? t('survey.course_full', { course: survey.courseName })
                  : survey.module !== null
                    ? t('survey.course_module', { course: survey.courseName, module: survey.module })
                    : survey.courseName}
              </p>
              <p className="text-xs font-medium text-brand-yellow-deep">
                {t('survey.closes_at', { when: formatDateTime(survey.closesAt, locale) })}
              </p>
            </header>
            {survey.answered ? (
              <p className="rounded-xl bg-sky-soft px-4 py-3 text-sm font-medium text-ink">{t('survey.answered')}</p>
            ) : (
              <SurveyForm enrollmentId={survey.enrollmentId} formVersion={view.form!.version} groups={groups} />
            )}
          </Card>
        ))
      )}
    </div>
  )
}
