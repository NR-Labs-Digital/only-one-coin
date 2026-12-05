import { getTranslations } from 'next-intl/server'
import { Link } from '@/i18n/navigation'
import { formatPercent, intlLocale, type Locale } from '@/lib/format'
import { averageOf, type SurveyItemAverage, type SurveyMetricsMonth, type SurveyText } from '@/lib/backoffice/supervision-metrics'
import { Card, StatCard, TableShell, tdClass, thClass } from '@/components/backoffice/ui'
import { HelpHint } from '@/components/backoffice/help-hint'

/** The survey's own languages (the API's), keyed apart from the route's. */
const SURVEY_LOCALE: Record<Locale, keyof SurveyText> = { es: 'es-PE', pt: 'pt-BR', en: 'en' }

/**
 * The students' survey of their teacher (OOC-165) in the metrics panel: the
 * month (by the module run's end day) in numbers only — answers, average,
 * the share of 4s and 5s, the lowest items overall and per teacher. Never
 * whose an answer is, never a comment (the comments are OOC-171's). Apart
 * from the supervision's numbers on purpose: the survey is not part of the
 * pyramid.
 */
export async function SurveyBlock({ survey, locale }: { survey: SurveyMetricsMonth | null; locale: Locale }) {
  const t = await getTranslations('bo')
  const number = new Intl.NumberFormat(intlLocale[locale], { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const average = (sum: number, count: number) => {
    const value = averageOf(sum, count)
    return value === null ? '—' : number.format(value)
  }
  const share = (high: number, count: number) => (count === 0 ? '—' : formatPercent(high / count, locale))
  const label = (item: SurveyItemAverage) => item.label[SURVEY_LOCALE[locale]] || item.label['es-PE']
  const itemLine = (item: SurveyItemAverage) => `${label(item)} (${average(item.scoreSum, item.scoreCount)})`

  const columns = [
    t('supervision.survey.col_teacher'),
    t('supervision.survey.col_responses'),
    t('supervision.survey.col_average'),
    t('supervision.survey.col_high'),
    t('supervision.survey.col_lowest'),
  ]

  return (
    <section className="flex flex-col gap-3">
      <h2 className="flex items-center gap-1.5 text-base font-semibold text-ink">
        {t('supervision.survey.title')}
        <HelpHint what={t('help.supervision_survey_what')} how={t('help.supervision_survey_how')} />
      </h2>

      {survey === null ? (
        <Card className="p-4">
          <p role="alert" className="text-sm font-semibold text-danger">
            {t('supervision.survey.load_error')}
          </p>
        </Card>
      ) : (
        <>
          {(!survey.enabled || survey.runsWithoutEndDay > 0) && (
            <Card className="flex flex-col gap-1.5 p-4 text-sm text-ink">
              {!survey.enabled && (
                <p className="flex flex-wrap items-center gap-1.5">
                  {t('supervision.survey.off')}
                  <Link href="/backoffice/supervision/settings" className="font-semibold text-brand-blue hover:underline">
                    {t('supervision.survey.off_link')}
                  </Link>
                </p>
              )}
              {survey.runsWithoutEndDay > 0 && (
                <p className="flex items-center gap-1.5">
                  {t('supervision.survey.without_end_day', { count: survey.runsWithoutEndDay })}
                  <HelpHint what={t('help.supervision_survey_end_day_what')} how={t('help.supervision_survey_end_day_how')} />
                </p>
              )}
            </Card>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <StatCard
              label={t('supervision.survey.responses')}
              value={String(survey.totals.responses)}
              icon="students"
              hint={{ what: t('help.supervision_survey_responses_what') }}
            />
            <StatCard
              label={t('supervision.survey.average')}
              value={average(survey.totals.scoreSum, survey.totals.scoreCount)}
              icon="trend-up"
              hint={{ what: t('help.supervision_survey_average_what') }}
            />
            <StatCard
              label={t('supervision.survey.high')}
              value={share(survey.totals.highCount, survey.totals.scoreCount)}
              icon="check"
              hint={{ what: t('help.supervision_survey_high_what') }}
            />
          </div>

          {survey.totals.responses === 0 ? (
            <Card className="p-4">
              <p className="text-sm text-muted-foreground">{t('supervision.survey.empty')}</p>
            </Card>
          ) : (
            <>
              <Card className="flex flex-col gap-2 p-4">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                  {t('supervision.survey.lowest_title')}
                  <HelpHint what={t('help.supervision_survey_lowest_what')} />
                </h3>
                <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm text-ink">
                  {survey.lowestItems.map((item) => (
                    <li key={item.key}>{itemLine(item)}</li>
                  ))}
                </ol>
              </Card>

              <Card className="p-0">
                <TableShell columns={columns}>
                  <thead>
                    <tr>
                      {columns.map((column) => (
                        <th key={column} className={thClass}>
                          {column}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {survey.teachers.map((teacher) => (
                      <tr key={teacher.teacherId}>
                        <td className={tdClass}>{teacher.teacherName}</td>
                        <td className={tdClass}>{teacher.responses}</td>
                        <td className={tdClass}>{average(teacher.scoreSum, teacher.scoreCount)}</td>
                        <td className={tdClass}>{share(teacher.highCount, teacher.scoreCount)}</td>
                        <td className={tdClass}>{teacher.lowestItems.map(itemLine).join(' · ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </TableShell>
              </Card>
            </>
          )}
        </>
      )}
    </section>
  )
}
