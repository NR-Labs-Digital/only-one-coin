'use client'

import { useMemo, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Link } from '@/i18n/navigation'
import {
  averageOf,
  moduleLabelOf,
  teacherShareOf,
  trendOf,
  type MetricsMonth,
  type MonthAnalysis,
} from '@/lib/backoffice/supervision-metrics-shared'
import { RISK_LEVEL_TONE, RISK_LEVELS, type RiskMonthView } from '@/lib/backoffice/supervision-risk-shared'
import type { ChartImage } from '@/lib/backoffice/chart-png'
import { formatMonth, formatNumber, formatPercent, intlLocale, type Locale } from '@/lib/format'
import { Card, StatusBadge, TableShell, tdClass, thClass, type Tone } from '@/components/backoffice/ui'
import { CATEGORICAL, RankedBars, TrendChart } from '@/components/backoffice/charts'
import { HelpHint } from '@/components/backoffice/help-hint'
import { BoIcon, type BoIconName } from '@/components/backoffice/icons'
import { AutoGrid } from '@/components/layout/auto-grid'
import { ChartCard } from './chart-card'
import { PairedBars, SERIES_COLORS } from './paired-bars'
import { SupervisorDialog } from './supervision-lines'
import { AnalysisBlock } from './analysis-block'

const AVERAGE_SCALE = 5
const BLUE = CATEGORICAL[0]
const selectClass =
  'min-h-tap rounded-lg border border-line bg-white px-2.5 py-1 text-sm text-ink outline-none focus:border-brand-blue sm:min-h-0'

/** An average with two decimals in the reader's locale. */
export function useAverageFormat() {
  const locale = useLocale() as Locale
  return useMemo(() => {
    const format = new Intl.NumberFormat(intlLocale[locale], { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    return (value: number | null) => (value === null ? '—' : format.format(value))
  }, [locale])
}

/**
 * The supervision metrics of a month (OOC-175), for `supervision.metrics`:
 * the three headline figures beside last month's, the average of every
 * criterion by group, supervisions by module and by supervisor, the
 * supervisors' evolution, weaknesses and strengths, the pyramid's
 * distribution and the coordination's analysis. Every chart downloads as a
 * PNG drawn from the same data.
 */
export function MetricsPanel({
  metrics,
  risk,
  analysis,
  canEditAnalysis,
}: {
  metrics: MetricsMonth
  /** The month's pyramid; null when its read failed. */
  risk: RiskMonthView | null
  /** Null when the read failed. */
  analysis: MonthAnalysis | null
  canEditAnalysis: boolean
}) {
  const t = useTranslations('bo')
  const locale = useLocale() as Locale
  const average = useAverageFormat()
  const month = metrics.month
  const empty = metrics.current.supervisions === 0
  const [opened, setOpened] = useState<{ userId: string; name: string } | null>(null)
  const [trendUser, setTrendUser] = useState<string>('')

  const supervisorName = (name: string | null) => name ?? t('supervision.metrics.unnamed_supervisor')
  const seriesLabels: [string, string] = [t('supervision.metrics.series_total'), t('supervision.metrics.series_feedback')]
  const series = seriesLabels.map((label, index) => ({ label, color: SERIES_COLORS[index]! }))
  const monthShort = formatMonth(month, locale)

  function moduleText(row: { module: number | null; fullCourse: boolean }): string {
    const label = moduleLabelOf(row)
    if (label.kind === 'full_course') return t('supervision.full_course')
    if (label.kind === 'module') return t('supervision.module_n', { n: label.n })
    return t('supervision.no_module')
  }

  // ── Figures ──────────────────────────────────────────────────────────
  const currentAverage = averageOf(metrics.current.scoreSum, metrics.current.scoreCount)
  const previousAverage = averageOf(metrics.previous.scoreSum, metrics.previous.scoreCount)
  const previousMonth = formatMonth(metrics.previous.month, locale)

  // ── Charts ───────────────────────────────────────────────────────────
  const groupCharts = metrics.groups.map((group) => {
    const items = group.criteria.map((criterion) => {
      const value = averageOf(criterion.scoreSum, criterion.scoreCount)
      return { key: criterion.key, label: criterion.label, value: value ?? 0, caption: average(value) }
    })
    const image: ChartImage = {
      kind: 'bars',
      title: group.label,
      subtitle: t('supervision.metrics.group_subtitle', { month: monthShort }),
      series: [{ label: t('supervision.metrics.series_average'), color: BLUE }],
      max: AVERAGE_SCALE,
      rows: items.map((item) => ({ label: item.label, values: [item.value], captions: [item.caption] })),
    }
    return { key: group.key, title: group.label, items, image }
  })

  const moduleItems = metrics.modules.map((row) => ({
    key: `${row.module ?? 'none'}-${row.fullCourse}`,
    label: moduleText(row),
    value: row.count,
    caption: formatNumber(row.count, locale),
  }))
  const modulesTitle = t('supervision.metrics.modules_title')
  const modulesImage: ChartImage | null =
    moduleItems.length === 0
      ? null
      : {
          kind: 'bars',
          title: modulesTitle,
          subtitle: monthShort,
          series: [{ label: t('supervision.metrics.series_total'), color: BLUE }],
          rows: moduleItems.map((item) => ({ label: item.label, values: [item.value], captions: [item.caption] })),
        }

  const supervisorItems = metrics.supervisors.map((row) => ({
    key: row.userId,
    label: supervisorName(row.name),
    values: [row.total, row.withFeedback] as [number, number],
    captions: [
      t('supervision.metrics.caption_total', { count: row.total }),
      t('supervision.metrics.caption_feedback', { count: row.withFeedback }),
    ] as [string, string],
    onOpen: () => setOpened({ userId: row.userId, name: supervisorName(row.name) }),
  }))
  const supervisorsTitle = t('supervision.metrics.supervisors_title')
  const supervisorsImage: ChartImage | null =
    supervisorItems.length === 0
      ? null
      : {
          kind: 'bars',
          title: supervisorsTitle,
          subtitle: monthShort,
          series,
          rows: metrics.supervisors.map((row) => ({
            label: supervisorName(row.name),
            values: [row.total, row.withFeedback],
            captions: [formatNumber(row.total, locale), formatNumber(row.withFeedback, locale)],
          })),
        }

  const trendSelected = trendOf(metrics.trend, trendUser === '' ? null : trendUser)
  const trendScopeName =
    trendUser === ''
      ? t('supervision.metrics.trend_all')
      : supervisorName(metrics.trend.supervisors.find((row) => row.userId === trendUser)?.name ?? null)
  const trendLabels = metrics.trend.months.map((key) => formatMonth(key, locale))
  const trendLines = [trendSelected.totals, trendSelected.withFeedback].map((values, index) => ({
    key: index === 0 ? 'total' : 'feedback',
    label: seriesLabels[index]!,
    points: values.map((value, position) => ({
      key: metrics.trend.months[position]!,
      label: trendLabels[position]!,
      value,
      caption: formatNumber(value, locale),
      hint: `${trendLabels[position]} · ${formatNumber(value, locale)}`,
    })),
  }))
  const trendTitle = t('supervision.metrics.trend_title')
  const trendImage: ChartImage | null =
    metrics.trend.months.length === 0
      ? null
      : {
          kind: 'lines',
          title: trendTitle,
          subtitle: trendScopeName,
          series,
          categories: trendLabels,
          values: [trendSelected.totals, trendSelected.withFeedback],
          captions: [trendSelected.totals, trendSelected.withFeedback].map((values) =>
            values.map((value) => formatNumber(value, locale)),
          ),
        }

  const pyramidTitle = t('supervision.metrics.pyramid_distribution')
  const pyramidItems = risk
    ? RISK_LEVELS.map((level) => ({
        key: level,
        label: t(`supervision.pyramid.level.${level}`),
        value: risk.levelCounts[level],
        caption: formatNumber(risk.levelCounts[level], locale),
      }))
    : []
  const pyramidImage: ChartImage | null =
    risk === null || risk.rows.length === 0
      ? null
      : {
          kind: 'bars',
          title: pyramidTitle,
          subtitle: monthShort,
          series: [{ label: t('supervision.metrics.series_teachers'), color: BLUE }],
          rows: pyramidItems.map((item) => ({ label: item.label, values: [item.value], captions: [item.caption] })),
        }
  const atRisk = risk ? risk.rows.filter((row) => row.finalLevel === 'high' || row.finalLevel === 'medium') : []

  const chartEmpty = t('supervision.metrics.chart_empty')

  return (
    <div className="flex flex-col gap-5">
      <AutoGrid as="section" min="15rem" gap="gap-3">
        <CompareCard
          icon="doc"
          label={t('supervision.metrics.card_supervisions')}
          help={{ what: t('help.supervision_metrics_supervisions_what') }}
          value={formatNumber(metrics.current.supervisions, locale)}
          delta={metrics.current.supervisions - metrics.previous.supervisions}
          deltaText={formatNumber(Math.abs(metrics.current.supervisions - metrics.previous.supervisions), locale)}
          previousText={formatNumber(metrics.previous.supervisions, locale)}
          previousMonth={previousMonth}
        />
        <CompareCard
          icon="teachers"
          label={t('supervision.metrics.card_teachers')}
          help={{ what: t('help.supervision_metrics_teachers_what') }}
          value={formatNumber(metrics.current.teachers, locale)}
          delta={metrics.current.teachers - metrics.previous.teachers}
          deltaText={formatNumber(Math.abs(metrics.current.teachers - metrics.previous.teachers), locale)}
          previousText={formatNumber(metrics.previous.teachers, locale)}
          previousMonth={previousMonth}
        />
        <CompareCard
          icon="trend-up"
          label={t('supervision.metrics.card_average')}
          help={{ what: t('help.supervision_metrics_average_what'), how: t('help.supervision_metrics_average_how') }}
          value={average(currentAverage)}
          delta={
            currentAverage === null || previousAverage === null
              ? null
              : Math.round((currentAverage - previousAverage) * 100) / 100
          }
          deltaText={
            currentAverage === null || previousAverage === null ? '' : average(Math.abs(currentAverage - previousAverage))
          }
          previousText={average(previousAverage)}
          previousMonth={previousMonth}
        />
      </AutoGrid>

      {empty && (
        <p role="status" className="rounded-lg border border-line bg-sky-soft px-3 py-2 text-sm text-ink">
          {t('supervision.metrics.empty_month')}
        </p>
      )}

      {groupCharts.length > 0 && (
        <section className="flex flex-col gap-3">
          <SectionHeading
            title={t('supervision.metrics.groups_title')}
            help={{ what: t('help.supervision_metrics_groups_what'), how: t('help.supervision_metrics_groups_how') }}
          />
          <AutoGrid min="20rem" gap="gap-3">
            {groupCharts.map((chart) => (
              <ChartCard key={chart.key} title={chart.title} image={chart.items.length > 0 ? chart.image : null} month={month}>
                <RankedBars items={chart.items} max={AVERAGE_SCALE} emptyLabel={chartEmpty} />
              </ChartCard>
            ))}
          </AutoGrid>
        </section>
      )}

      <AutoGrid min="20rem" gap="gap-3">
        <ChartCard
          title={modulesTitle}
          help={{ what: t('help.supervision_metrics_modules_what') }}
          image={modulesImage}
          month={month}
        >
          <RankedBars items={moduleItems} emptyLabel={chartEmpty} />
        </ChartCard>
        <ChartCard
          title={supervisorsTitle}
          help={{ what: t('help.supervision_metrics_supervisors_what'), how: t('help.supervision_metrics_supervisors_how') }}
          image={supervisorsImage}
          month={month}
        >
          <PairedBars items={supervisorItems} seriesLabels={seriesLabels} emptyLabel={chartEmpty} />
        </ChartCard>
      </AutoGrid>

      <ChartCard
        title={trendTitle}
        help={{ what: t('help.supervision_metrics_trend_what') }}
        image={trendImage}
        month={month}
        actions={
          metrics.trend.supervisors.length > 0 && (
            <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              {t('supervision.metrics.trend_scope')}
              <select className={selectClass} value={trendUser} onChange={(event) => setTrendUser(event.target.value)}>
                <option value="">{t('supervision.metrics.trend_all')}</option>
                {metrics.trend.supervisors.map((row) => (
                  <option key={row.userId} value={row.userId}>
                    {supervisorName(row.name)}
                  </option>
                ))}
              </select>
            </label>
          )
        }
      >
        <TrendChart lines={trendLines} formatTick={(value) => String(Math.round(value))} emptyLabel={chartEmpty} />
      </ChartCard>

      <Card className="flex flex-col gap-3 p-4">
        <SectionHeading
          title={t('supervision.metrics.weaknesses_title', { threshold: metrics.scoreThreshold })}
          help={{
            what: t('help.supervision_metrics_weaknesses_what', { threshold: metrics.scoreThreshold }),
            how: t('help.supervision_metrics_weaknesses_how'),
          }}
        />
        {metrics.weaknesses.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t('supervision.metrics.weaknesses_empty', { threshold: metrics.scoreThreshold })}
          </p>
        ) : (
          <WeaknessTable metrics={metrics} />
        )}
      </Card>

      <AutoGrid min="20rem" gap="gap-3">
        <Card className="flex flex-col gap-3 p-4">
          <SectionHeading
            title={t('supervision.metrics.strengths_title')}
            help={{ what: t('help.supervision_metrics_strengths_what') }}
          />
          {metrics.strengths.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('supervision.metrics.strengths_empty')}</p>
          ) : (
            <ul className="flex flex-col gap-1.5 text-sm">
              {metrics.strengths.map((row) => (
                <li key={row.teacherId} className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="min-w-0 text-ink">{row.teacherName}</span>
                  <span className="text-xs text-muted-foreground">
                    {t('supervision.metrics.supervisions_count', { count: row.supervisions })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <ChartCard
          title={pyramidTitle}
          help={{ what: t('help.supervision_pyramid_counts_what') }}
          image={pyramidImage}
          month={month}
        >
          {risk === null ? (
            <p role="alert" className="text-sm font-semibold text-danger">
              {t('supervision.metrics.pyramid_error')}
            </p>
          ) : (
            <div className="flex flex-col gap-4">
              {risk.rows.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">{chartEmpty}</p>
              ) : (
                <RankedBars items={pyramidItems} emptyLabel={chartEmpty} />
              )}
              <section className="flex flex-col gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {t('supervision.metrics.at_risk_title')}
                  <HelpHint what={t('help.supervision_metrics_at_risk_what')} how={t('help.supervision_metrics_at_risk_how')} />
                </span>
                {atRisk.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t('supervision.metrics.at_risk_empty')}</p>
                ) : (
                  <ul className="flex flex-col gap-1.5 text-sm">
                    {atRisk.map((row) => (
                      <li key={row.teacherId} className="flex flex-wrap items-center justify-between gap-2">
                        <span className="min-w-0 text-ink">{row.teacherName}</span>
                        <span className="flex items-center gap-2">
                          <span className="text-xs text-muted-foreground">
                            {t('supervision.metrics.points', { points: row.totalPoints })}
                          </span>
                          <StatusBadge
                            tone={RISK_LEVEL_TONE[row.finalLevel]}
                            dot={false}
                            label={t(`supervision.pyramid.level.${row.finalLevel}`)}
                          />
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <Link
                  href={`/backoffice/supervision/pyramid?month=${month}`}
                  className="inline-flex min-h-tap items-center gap-1 self-start text-sm font-semibold text-brand-blue hover:underline"
                >
                  {t('supervision.metrics.pyramid_link')}
                  <BoIcon name="chevron-right" size={14} />
                </Link>
              </section>
            </div>
          )}
        </ChartCard>
      </AutoGrid>

      <AnalysisBlock month={month} initial={analysis} canEdit={canEditAnalysis} />

      <SupervisorDialog supervisor={opened} month={month} onClose={() => setOpened(null)} />
    </div>
  )
}

function SectionHeading({ title, help }: { title: string; help?: { what: string; how?: string } }) {
  return (
    <span className="flex items-center gap-1.5">
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      {help && <HelpHint what={help.what} how={help.how} />}
    </span>
  )
}

/**
 * A headline figure with last month beside it. The comparison names the
 * month and its value, so it never reads as part of the figure (OOC-151).
 */
function CompareCard({
  icon,
  label,
  help,
  value,
  delta,
  deltaText,
  previousText,
  previousMonth,
}: {
  icon: BoIconName
  label: string
  help: { what: string; how?: string }
  value: string
  /** Signed difference; null when either month has no value. */
  delta: number | null
  /** The absolute difference, formatted. */
  deltaText: string
  previousText: string
  previousMonth: string
}) {
  const t = useTranslations('bo')
  // A count going up is not good or bad by itself: the badge says the direction, never a verdict.
  const tone: Tone = delta === null || delta === 0 ? 'neutral' : 'info'
  const comparison =
    delta === null
      ? t('supervision.metrics.delta_none', { month: previousMonth })
      : delta === 0
        ? t('supervision.metrics.delta_same', { month: previousMonth, previous: previousText })
        : t(delta > 0 ? 'supervision.metrics.delta_up' : 'supervision.metrics.delta_down', {
            delta: deltaText,
            month: previousMonth,
            previous: previousText,
          })
  return (
    <Card className="flex flex-col gap-2 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex min-w-0 items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            <span className="min-w-0 truncate">{label}</span>
            <HelpHint what={help.what} how={help.how} />
          </p>
          <p className="mt-1.5 text-2xl font-semibold tracking-tight text-ink">{value}</p>
        </div>
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-sky text-brand-blue">
          <BoIcon name={icon} size={18} />
        </span>
      </div>
      <span className="self-start">
        <StatusBadge tone={tone} dot={false} label={comparison} />
      </span>
    </Card>
  )
}

function WeaknessTable({ metrics }: { metrics: MetricsMonth }) {
  const t = useTranslations('bo')
  const locale = useLocale() as Locale
  const columns: { label: string; help?: { what: string; how?: string } }[] = [
    { label: t('supervision.metrics.col_criterion') },
    { label: t('supervision.metrics.col_group') },
    { label: t('supervision.metrics.col_supervisions') },
    { label: t('supervision.metrics.col_teachers') },
    { label: t('supervision.metrics.col_share'), help: { what: t('help.supervision_metrics_share_what') } },
    {
      label: t('supervision.metrics.col_institutional'),
      help: {
        what: t('help.supervision_metrics_institutional_what', { percent: metrics.institutionalPercent }),
        how: t('help.supervision_metrics_institutional_how'),
      },
    },
  ]
  return (
    <TableShell columns={columns.map((column) => column.label)}>
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column.label} className={thClass}>
              {column.help ? (
                <span className="inline-flex items-center gap-1.5">
                  {column.label}
                  <HelpHint what={column.help.what} how={column.help.how} />
                </span>
              ) : (
                column.label
              )}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {metrics.weaknesses.map((row) => {
          const share = teacherShareOf(row.teachers, metrics.current.teachers)
          return (
            <tr key={row.key}>
              <td className={`${tdClass} font-semibold`}>{row.label}</td>
              <td className={tdClass}>{row.groupLabel}</td>
              <td className={tdClass}>{formatNumber(row.supervisions, locale)}</td>
              <td className={tdClass}>{formatNumber(row.teachers, locale)}</td>
              <td className={tdClass}>{share === null ? '—' : formatPercent(share, locale)}</td>
              <td className={tdClass}>
                {row.institutional ? (
                  <StatusBadge tone="danger" label={t('supervision.metrics.institutional_badge')} />
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </td>
            </tr>
          )
        })}
      </tbody>
    </TableShell>
  )
}
