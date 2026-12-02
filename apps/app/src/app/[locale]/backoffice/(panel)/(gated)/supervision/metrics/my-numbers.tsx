'use client'

import { useLocale, useTranslations } from 'next-intl'
import type { MyMetrics } from '@/lib/backoffice/supervision-metrics-shared'
import type { ChartImage } from '@/lib/backoffice/chart-png'
import { formatMonth, formatNumber, type Locale } from '@/lib/format'
import { Card, EmptyState } from '@/components/backoffice/ui'
import { TrendChart } from '@/components/backoffice/charts'
import { HelpHint } from '@/components/backoffice/help-hint'
import { AutoGrid } from '@/components/layout/auto-grid'
import { ChartCard } from './chart-card'
import { PairedBars, SERIES_COLORS } from './paired-bars'
import { SupervisionLines } from './supervision-lines'

/**
 * *Mis números* (OOC-175): what a supervisor with only
 * `supervision.record_own` sees — her own count of the month, with written
 * feedback, the twelve months' evolution and the list. Never a score; the API
 * reads the session, never an id from here.
 */
export function MyNumbers({ mine }: { mine: MyMetrics }) {
  const t = useTranslations('bo')
  const locale = useLocale() as Locale
  const month = mine.month
  const monthShort = formatMonth(month, locale)
  const seriesLabels: [string, string] = [t('supervision.metrics.series_total'), t('supervision.metrics.series_feedback')]
  const series = seriesLabels.map((label, index) => ({ label, color: SERIES_COLORS[index]! }))
  const chartEmpty = t('supervision.metrics.chart_empty')

  const monthTitle = t('supervision.metrics.mine_month_title')
  const monthImage: ChartImage = {
    kind: 'bars',
    title: monthTitle,
    series,
    rows: [
      {
        label: monthShort,
        values: [mine.total, mine.withFeedback],
        captions: [formatNumber(mine.total, locale), formatNumber(mine.withFeedback, locale)],
      },
    ],
  }

  const labels = mine.trend.months.map((key) => formatMonth(key, locale))
  const trendLines = [mine.trend.totals, mine.trend.withFeedback].map((values, index) => ({
    key: index === 0 ? 'total' : 'feedback',
    label: seriesLabels[index]!,
    points: values.map((value, position) => ({
      key: mine.trend.months[position]!,
      label: labels[position]!,
      value,
      caption: formatNumber(value, locale),
      hint: `${labels[position]} · ${formatNumber(value, locale)}`,
    })),
  }))
  const trendTitle = t('supervision.metrics.trend_title')
  const trendImage: ChartImage | null =
    labels.length === 0
      ? null
      : {
          kind: 'lines',
          title: trendTitle,
          series,
          categories: labels,
          values: [mine.trend.totals, mine.trend.withFeedback],
          captions: [mine.trend.totals, mine.trend.withFeedback].map((values) =>
            values.map((value) => formatNumber(value, locale)),
          ),
        }

  return (
    <div className="flex flex-col gap-5">
      <span className="flex items-center gap-1.5">
        <h2 className="text-base font-semibold text-ink">{t('supervision.metrics.mine_title')}</h2>
        <HelpHint what={t('help.supervision_metrics_mine_what')} how={t('help.supervision_metrics_mine_how')} />
      </span>
      <AutoGrid min="20rem" gap="gap-3">
        <ChartCard
          title={monthTitle}
          help={{ what: t('help.supervision_feedback_col_what'), how: t('help.supervision_feedback_col_how') }}
          image={monthImage}
          month={month}
        >
          <PairedBars
            items={[
              {
                key: month,
                label: monthShort,
                values: [mine.total, mine.withFeedback],
                captions: [
                  t('supervision.metrics.caption_total', { count: mine.total }),
                  t('supervision.metrics.caption_feedback', { count: mine.withFeedback }),
                ],
              },
            ]}
            seriesLabels={seriesLabels}
            emptyLabel={chartEmpty}
          />
        </ChartCard>
        <ChartCard title={trendTitle} help={{ what: t('help.supervision_metrics_trend_what') }} image={trendImage} month={month}>
          <TrendChart lines={trendLines} formatTick={(value) => String(Math.round(value))} emptyLabel={chartEmpty} />
        </ChartCard>
      </AutoGrid>
      <Card className="flex flex-col gap-3 p-4">
        <h3 className="text-sm font-semibold text-ink">{t('supervision.metrics.mine_list_title')}</h3>
        {mine.items.length === 0 ? (
          <EmptyState icon="check" title={t('supervision.metrics.mine_empty_title')} body={t('supervision.metrics.mine_empty_body')} />
        ) : (
          <SupervisionLines items={mine.items} />
        )}
      </Card>
    </div>
  )
}
