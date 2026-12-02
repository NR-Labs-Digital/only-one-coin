'use client'

import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Link } from '@/i18n/navigation'
import { fetchRiskAdjustments, fetchRiskIncidents } from '@/lib/backoffice/supervision-risk-client'
import {
  RISK_LEVEL_TONE,
  type RiskAdjustment,
  type RiskIncident,
  type RiskLevel,
  type RiskRowView,
  type RiskTrend,
} from '@/lib/backoffice/supervision-risk-shared'
import { formatDate, formatDateTime, intlLocale, type Locale } from '@/lib/format'
import { Card, StatusBadge, TableShell, tdClass, thClass, type Tone } from '@/components/backoffice/ui'
import { BoIcon } from '@/components/backoffice/icons'
import { HelpHint } from '@/components/backoffice/help-hint'
import { AutoGrid } from '@/components/layout/auto-grid'
import { AdjustDialog } from './adjust-dialog'

const TREND_TONE: Record<Exclude<RiskTrend, 'insufficient'>, Tone> = {
  improved: 'success',
  stable: 'neutral',
  worsened: 'danger',
}

const buttonClass =
  'inline-flex min-h-tap items-center rounded-lg bg-brand-blue px-3 py-1.5 text-sm font-semibold text-white transition hover:bg-brand-blue-deep'
const linkClass =
  'inline-flex min-h-tap items-center rounded-lg border border-line bg-white px-3 py-1.5 text-sm font-semibold text-muted-foreground transition hover:text-ink'

export function RiskLevelBadge({ level }: { level: RiskLevel }) {
  const t = useTranslations('bo')
  return <StatusBadge tone={RISK_LEVEL_TONE[level]} dot={false} label={t(`supervision.pyramid.level.${level}`)} />
}

/**
 * The pyramid's rows (OOC-214), in the API's order. The teacher's name opens
 * the row's detail: main failures, the calculation note, the adjustment and
 * its history — read when the row opens, never with the month. On a phone the
 * table stacks into cards (TableShell).
 */
export function RiskTable({
  month,
  rows,
  canAdjust,
  incidentsHref,
}: {
  month: string
  rows: RiskRowView[]
  /** `supervision.edit_all` and an open month. */
  canAdjust: boolean
  /** The month's incidents, for who reads everyone's (`supervision.view_all`); null hides the link. */
  incidentsHref: string | null
}) {
  const t = useTranslations('bo')
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())

  const header = (label: string, help?: { what: string; how?: string }) => ({ label, help })
  const columns = [
    header(t('supervision.pyramid.col_teacher')),
    header(t('supervision.pyramid.col_supervisions')),
    header(t('supervision.pyramid.col_average'), { what: t('help.supervision_pyramid_average_what') }),
    header(t('supervision.pyramid.col_supervision_points'), {
      what: t('help.supervision_pyramid_points_what'),
      how: t('help.supervision_pyramid_points_how'),
    }),
    header(t('supervision.pyramid.col_incident_points'), { what: t('help.supervision_pyramid_incident_points_what') }),
    header(t('supervision.pyramid.col_total')),
    header(t('supervision.pyramid.col_trend'), {
      what: t('help.supervision_pyramid_trend_what'),
      how: t('help.supervision_pyramid_trend_how'),
    }),
    header(t('supervision.pyramid.col_auto'), {
      what: t('help.supervision_pyramid_auto_what'),
      how: t('help.supervision_pyramid_auto_how'),
    }),
    header(t('supervision.pyramid.col_adjustment'), {
      what: t('help.supervision_pyramid_adjustment_what'),
      how: t('help.supervision_pyramid_adjustment_how'),
    }),
    header(t('supervision.pyramid.col_final'), { what: t('help.supervision_pyramid_final_what') }),
    header(t('supervision.pyramid.col_previous'), {
      what: t('help.supervision_pyramid_previous_what'),
      how: t('help.supervision_pyramid_previous_how'),
    }),
  ]

  function toggle(teacherId: string) {
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(teacherId)) next.delete(teacherId)
      else next.add(teacherId)
      return next
    })
  }

  return (
    <Card>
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
          {rows.map((row) => (
            <Fragment key={row.teacherId}>
              <RiskRow row={row} expanded={expanded.has(row.teacherId)} onToggle={() => toggle(row.teacherId)} />
              {expanded.has(row.teacherId) && (
                <tr>
                  <td colSpan={columns.length} className={`${tdClass} bg-sky-soft`}>
                    <RiskRowDetail
                      month={month}
                      row={row}
                      canAdjust={canAdjust}
                      incidentsHref={incidentsHref ? `${incidentsHref}&teacher=${row.teacherId}` : null}
                    />
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </TableShell>
    </Card>
  )
}

function RiskRow({ row, expanded, onToggle }: { row: RiskRowView; expanded: boolean; onToggle: () => void }) {
  const t = useTranslations('bo')
  const locale = useLocale() as Locale
  // Truncated, never rounded: 4.8476 must read 4,84, not 4,85 across the Destacado limit. Scores are integers,
  // so the floor of the integer division is exact.
  const average =
    row.scoreCount === 0
      ? '—'
      : new Intl.NumberFormat(intlLocale[locale], { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
          Math.floor((100 * row.scoreSum) / row.scoreCount) / 100,
        )
  return (
    <tr>
      <td className={tdClass}>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          aria-label={t(expanded ? 'supervision.pyramid.collapse' : 'supervision.pyramid.expand', { teacher: row.teacherName })}
          className="inline-flex items-center gap-1.5 text-left font-semibold text-brand-blue hover:underline"
        >
          <BoIcon name={expanded ? 'chevron-down' : 'chevron-right'} size={16} className="shrink-0" />
          <span className="whitespace-nowrap">{row.teacherName}</span>
        </button>
      </td>
      <td className={tdClass}>{row.supervisionCount}</td>
      <td className={tdClass}>{average}</td>
      <td className={tdClass}>{row.supervisionPoints}</td>
      <td className={tdClass}>{row.incidentPoints}</td>
      <td className={`${tdClass} font-semibold`}>{row.totalPoints}</td>
      <td className={tdClass}>
        {row.trend === 'insufficient' ? (
          <span className="text-muted-foreground">{t('supervision.pyramid.trend.insufficient')}</span>
        ) : (
          <StatusBadge tone={TREND_TONE[row.trend]} dot={false} label={t(`supervision.pyramid.trend.${row.trend}`)} />
        )}
      </td>
      <td className={tdClass}>
        <RiskLevelBadge level={row.autoLevel} />
      </td>
      <td className={tdClass}>
        {row.adjustedLevel ? (
          <span className="flex flex-col items-start gap-1">
            <RiskLevelBadge level={row.adjustedLevel} />
            {row.adjustmentReason && (
              <span className="max-w-48 truncate text-xs text-muted-foreground" title={row.adjustmentReason}>
                {row.adjustmentReason}
              </span>
            )}
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </td>
      <td className={tdClass}>
        <RiskLevelBadge level={row.finalLevel} />
      </td>
      <td className={tdClass}>
        {row.previousLevel ? (
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <RiskLevelBadge level={row.previousLevel} />
            {row.previousProvisional && (
              <span className="text-xs italic text-muted-foreground">{t('supervision.pyramid.provisional')}</span>
            )}
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </td>
    </tr>
  )
}

function RiskRowDetail({
  month,
  row,
  canAdjust,
  incidentsHref,
}: {
  month: string
  row: RiskRowView
  canAdjust: boolean
  incidentsHref: string | null
}) {
  const t = useTranslations('bo')
  const [adjusting, setAdjusting] = useState(false)
  // Bumped after an adjustment, so the history reads again.
  const [version, setVersion] = useState(0)

  return (
    // Pinned to the visible part of a table wider than the column: the detail
    // never scrolls off with the last columns.
    <div className="sticky left-4 flex max-w-[calc(100cqw-2.5rem)] flex-col gap-4 py-1">
      <AutoGrid min="14rem">
        <DetailBlock title={t('supervision.pyramid.section_failures')} help={t('help.supervision_pyramid_failures_what')}>
          {row.topFailures.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('supervision.pyramid.no_failures')}</p>
          ) : (
            <ul className="flex flex-col gap-1 text-sm text-ink">
              {row.topFailures.map((failure) => (
                <li key={failure.kind === 'criterion' ? failure.key : 'late'}>
                  {t('supervision.pyramid.failure_item', {
                    label: failure.kind === 'criterion' ? failure.label : t('supervision.pyramid.late_arrival'),
                    count: failure.count,
                  })}
                </li>
              ))}
            </ul>
          )}
        </DetailBlock>
        <DetailBlock title={t('supervision.pyramid.section_calc_note')} help={t('help.supervision_pyramid_calc_note_what')}>
          <p className="text-sm text-ink">
            {row.calcNote ? t(`supervision.pyramid.calc_note.${row.calcNote}`) : t('supervision.pyramid.no_calc_note')}
          </p>
        </DetailBlock>
        {row.adjustmentReason && (
          <DetailBlock title={t('supervision.pyramid.section_reason')}>
            <p className="whitespace-pre-line break-words text-sm text-ink">{row.adjustmentReason}</p>
          </DetailBlock>
        )}
      </AutoGrid>

      <DetailBlock title={t('supervision.pyramid.section_incidents')} help={t('help.supervision_pyramid_incident_points_what')}>
        <MonthIncidents month={month} teacherId={row.teacherId} />
      </DetailBlock>

      <DetailBlock title={t('supervision.pyramid.section_history')}>
        <AdjustmentHistory key={version} month={month} teacherId={row.teacherId} />
      </DetailBlock>

      {(canAdjust || incidentsHref) && (
        <div className="flex flex-wrap gap-2">
          {canAdjust && (
            <button type="button" className={buttonClass} onClick={() => setAdjusting(true)}>
              {t('supervision.pyramid.adjust_button')}
            </button>
          )}
          {incidentsHref && (
            <Link href={incidentsHref} className={linkClass}>
              {t('supervision.pyramid.see_incidents')}
            </Link>
          )}
        </div>
      )}

      {canAdjust && (
        <AdjustDialog
          open={adjusting}
          month={month}
          row={row}
          onClose={() => setAdjusting(false)}
          onSaved={() => {
            setAdjusting(false)
            setVersion((value) => value + 1)
          }}
        />
      )}
    </div>
  )
}

function DetailBlock({ title, help, children }: { title: string; help?: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-1.5">
      <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
        {help && <HelpHint what={help} />}
      </span>
      {children}
    </section>
  )
}

/** A read made when the row opens: undefined while loading, null when it failed. */
function useRowRead<T>(load: () => Promise<T | null>, deps: readonly unknown[]): T | null | undefined {
  const [value, setValue] = useState<T | null | undefined>(undefined)
  useEffect(() => {
    let live = true
    void load().then((result) => {
      if (live) setValue(result)
    })
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the caller names what the read depends on
  }, deps)
  return value
}

function MonthIncidents({ month, teacherId }: { month: string; teacherId: string }) {
  const t = useTranslations('bo')
  const locale = useLocale() as Locale
  const items = useRowRead<RiskIncident[]>(() => fetchRiskIncidents(month, teacherId), [month, teacherId])

  if (items === undefined) return <p className="text-sm text-muted-foreground">{t('supervision.pyramid.incidents_loading')}</p>
  if (items === null)
    return (
      <p role="alert" className="text-sm font-semibold text-danger">
        {t('supervision.pyramid.incidents_error')}
      </p>
    )
  if (items.length === 0) return <p className="text-sm text-muted-foreground">{t('supervision.pyramid.incidents_empty')}</p>
  return (
    <ul className="flex flex-col gap-1.5 text-sm">
      {items.map((item, index) => (
        <li key={`${item.incidentDate}-${index}`} className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">{formatDate(item.incidentDate, locale)}</span>
          <span className="min-w-0 break-words text-ink">{item.typeName}</span>
          {item.grave ? (
            <StatusBadge tone="danger" label={t('supervision.incidents.grave')} />
          ) : (
            <span className="text-muted-foreground">{t('supervision.incidents.points_n', { points: item.points })}</span>
          )}
        </li>
      ))}
    </ul>
  )
}

function AdjustmentHistory({ month, teacherId }: { month: string; teacherId: string }) {
  const t = useTranslations('bo')
  const locale = useLocale() as Locale
  const items = useRowRead<RiskAdjustment[]>(() => fetchRiskAdjustments(month, teacherId), [month, teacherId])

  if (items === undefined) return <p className="text-sm text-muted-foreground">{t('supervision.pyramid.history_loading')}</p>
  if (items === null)
    return (
      <p role="alert" className="text-sm font-semibold text-danger">
        {t('supervision.pyramid.history_error')}
      </p>
    )
  if (items.length === 0) return <p className="text-sm text-muted-foreground">{t('supervision.pyramid.history_empty')}</p>
  return (
    <ul className="flex flex-col gap-2">
      {items.map((item, index) => (
        <li key={`${item.createdAt}-${index}`} className="flex flex-col gap-1 text-sm">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">
              {t('supervision.pyramid.history_item', {
                date: formatDateTime(item.createdAt, locale),
                name: item.createdByName ?? t('supervision.pyramid.history_unknown'),
              })}
            </span>
            {item.level ? (
              <RiskLevelBadge level={item.level} />
            ) : (
              <span className="text-xs font-semibold text-ink">{t('supervision.pyramid.history_removed')}</span>
            )}
          </span>
          <span className="whitespace-pre-line break-words text-ink">{item.reason}</span>
        </li>
      ))}
    </ul>
  )
}
