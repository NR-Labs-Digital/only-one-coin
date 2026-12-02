'use client'

import { CATEGORICAL } from '@/components/backoffice/charts'

export const SERIES_COLORS = [CATEGORICAL[0], CATEGORICAL[1]] as const

export interface PairedItem {
  key: string
  label: string
  /** Total, then with feedback. */
  values: [number, number]
  captions: [string, string]
  /** Opens the row's detail in a dialog; the row is a button when present. */
  onOpen?: () => void
}

/**
 * Two bars per row — the total and the part of it with written feedback —
 * on one scale, so the gap between them is the point. The legend names the
 * two colours; identity never rests on colour alone because each caption
 * prints beside its bar.
 */
export function PairedBars({
  items,
  seriesLabels,
  emptyLabel,
}: {
  items: PairedItem[]
  seriesLabels: [string, string]
  emptyLabel: string
}) {
  if (items.length === 0) {
    return <p className="py-6 text-center text-sm text-muted-foreground">{emptyLabel}</p>
  }
  const max = Math.max(1, ...items.flatMap((item) => item.values))

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-wrap gap-x-4 gap-y-1.5">
        {seriesLabels.map((label, index) => (
          <li key={label} className="flex items-center gap-2 text-sm text-ink">
            <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: SERIES_COLORS[index] }} />
            {label}
          </li>
        ))}
      </ul>
      <ul className="flex flex-col gap-3">
        {items.map((item) => {
          const body = (
            <>
              <span className={`text-sm leading-snug ${item.onOpen ? 'font-semibold text-brand-blue' : 'text-ink'}`}>
                {item.label}
              </span>
              {item.values.map((value, index) => (
                <span key={index} className="flex items-center gap-2">
                  <span aria-hidden="true" className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-100">
                    <span
                      className="block h-full rounded-full"
                      style={{ width: `${(value / max) * 100}%`, backgroundColor: SERIES_COLORS[index] }}
                    />
                  </span>
                  <span className="w-28 shrink-0 text-right text-xs tabular-nums text-ink">
                    <span className="sr-only">{seriesLabels[index]} </span>
                    {item.captions[index]}
                  </span>
                </span>
              ))}
            </>
          )
          return (
            <li key={item.key}>
              {item.onOpen ? (
                <button
                  type="button"
                  onClick={item.onOpen}
                  aria-haspopup="dialog"
                  className="flex min-h-tap w-full flex-col gap-1 rounded-md px-1 py-1 text-left transition hover:bg-sky-soft"
                >
                  {body}
                </button>
              ) : (
                <div className="flex flex-col gap-1 px-1">{body}</div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
