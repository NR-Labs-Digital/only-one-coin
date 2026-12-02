/**
 * A chart of the panel as a PNG (OOC-175), drawn from its DATA on a canvas —
 * never captured from the page. The panel's charts are HTML, and a capture
 * would need a new library and would come out with the theme and the width of
 * whoever clicked; drawn from the data the image is the same for everybody, on
 * white, ready for the monthly report.
 *
 * Two halves: `layoutChart` is pure — it turns the chart into a list of
 * drawing operations, measuring text through the function it is handed, so it
 * is tested without a browser — and `downloadChartPng` plays them on a canvas.
 * Every text arrives already translated and formatted by the caller
 * (CLAUDE.md §4).
 */

export interface ChartImageSeries {
  label: string
  color: string
}

export interface ChartImageBarRow {
  label: string
  /** One value per series. */
  values: number[]
  /** Each value as the reader's locale writes it. */
  captions: string[]
}

export type ChartImage =
  | {
      kind: 'bars'
      title: string
      subtitle?: string
      series: ChartImageSeries[]
      /** The value a full bar stands for (5 for a 1–5 average); the rows' largest value when absent. */
      max?: number
      rows: ChartImageBarRow[]
    }
  | {
      kind: 'lines'
      title: string
      subtitle?: string
      series: ChartImageSeries[]
      /** The x labels, one per point. */
      categories: string[]
      /** One list per series, aligned with `categories`. */
      values: number[][]
      /** The point values as the reader's locale writes them; String(value) when absent. */
      captions?: string[][]
    }

export type DrawOp =
  | { op: 'rect'; x: number; y: number; w: number; h: number; color: string }
  | {
      op: 'text'
      x: number
      y: number
      text: string
      size: number
      weight: 400 | 600
      color: string
      align: 'left' | 'right' | 'center'
    }
  | { op: 'line'; points: [number, number][]; color: string; width: number }
  | { op: 'circle'; x: number; y: number; r: number; color: string }

export interface ChartLayout {
  width: number
  height: number
  ops: DrawOp[]
}

/** Width of a text at a size and weight, in CSS pixels. */
export type Measure = (text: string, size: number, weight: 400 | 600) => number

export const IMAGE_WIDTH = 960
export const PADDING = 32
const INK = '#13224b'
const MUTED = '#5b6788'
const GRID = '#e2e8f0'
const BASELINE = '#cbd5e1'
const TRACK = '#f1f5f9'
export const BACKGROUND = '#ffffff'

const TITLE_SIZE = 22
const SUBTITLE_SIZE = 14
const LABEL_SIZE = 14
const SMALL_SIZE = 12

/** A round number at or above the maximum, so the top of the scale is a number people say out loud. */
export function niceMax(value: number): number {
  if (!(value > 0)) return 1
  const magnitude = 10 ** Math.floor(Math.log10(value))
  for (const step of [1, 2, 2.5, 5, 10]) {
    if (value <= step * magnitude) return step * magnitude
  }
  return 10 * magnitude
}

/** The text cut with an ellipsis to fit a width. */
export function fitText(text: string, maxWidth: number, size: number, weight: 400 | 600, measure: Measure): string {
  if (measure(text, size, weight) <= maxWidth) return text
  let cut = text
  while (cut.length > 1 && measure(`${cut}…`, size, weight) > maxWidth) cut = cut.slice(0, -1)
  return `${cut.trimEnd()}…`
}

function text(
  x: number,
  y: number,
  value: string,
  size: number,
  options: { weight?: 400 | 600; color?: string; align?: 'left' | 'right' | 'center' } = {},
): DrawOp {
  return {
    op: 'text',
    x,
    y,
    text: value,
    size,
    weight: options.weight ?? 400,
    color: options.color ?? INK,
    align: options.align ?? 'left',
  }
}

/** Title, subtitle and — with two series or more — the legend. Returns the y where the plot starts. */
function header(chart: ChartImage, measure: Measure, ops: DrawOp[]): number {
  const inner = IMAGE_WIDTH - 2 * PADDING
  let y = PADDING + TITLE_SIZE
  ops.push(text(PADDING, y, fitText(chart.title, inner, TITLE_SIZE, 600, measure), TITLE_SIZE, { weight: 600 }))
  if (chart.subtitle) {
    y += 8 + SUBTITLE_SIZE
    ops.push(text(PADDING, y, fitText(chart.subtitle, inner, SUBTITLE_SIZE, 400, measure), SUBTITLE_SIZE, { color: MUTED }))
  }
  if (chart.series.length > 1) {
    y += 14 + LABEL_SIZE
    let x = PADDING
    for (const series of chart.series) {
      ops.push({ op: 'circle', x: x + 6, y: y - 5, r: 6, color: series.color })
      ops.push(text(x + 18, y, series.label, LABEL_SIZE))
      x += 18 + measure(series.label, LABEL_SIZE, 400) + 24
    }
  }
  return y + 24
}

const BAR_HEIGHT = 14
const BAR_GAP = 4
const LABEL_LINE = 22
const ROW_GAP = 14

function layoutBars(chart: Extract<ChartImage, { kind: 'bars' }>, measure: Measure): ChartLayout {
  const ops: DrawOp[] = []
  let y = header(chart, measure, ops)
  const inner = IMAGE_WIDTH - 2 * PADDING
  const captionWidth = Math.max(
    40,
    ...chart.rows.flatMap((row) => row.captions.map((caption) => measure(caption, LABEL_SIZE, 600))),
  )
  const trackWidth = inner - captionWidth - 12
  const max = chart.max ?? Math.max(0, ...chart.rows.flatMap((row) => row.values))
  for (const row of chart.rows) {
    ops.push(text(PADDING, y + LABEL_SIZE, fitText(row.label, inner, LABEL_SIZE, 400, measure), LABEL_SIZE))
    y += LABEL_LINE
    chart.series.forEach((series, index) => {
      const value = row.values[index] ?? 0
      ops.push({ op: 'rect', x: PADDING, y, w: trackWidth, h: BAR_HEIGHT, color: TRACK })
      const share = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0
      if (share > 0) ops.push({ op: 'rect', x: PADDING, y, w: trackWidth * share, h: BAR_HEIGHT, color: series.color })
      ops.push(
        text(IMAGE_WIDTH - PADDING, y + BAR_HEIGHT - 1, row.captions[index] ?? String(value), LABEL_SIZE, {
          weight: 600,
          align: 'right',
        }),
      )
      y += BAR_HEIGHT + BAR_GAP
    })
    y += ROW_GAP - BAR_GAP
  }
  return { width: IMAGE_WIDTH, height: Math.ceil(y + PADDING - ROW_GAP), ops }
}

const PLOT_HEIGHT = 280

function layoutLines(chart: Extract<ChartImage, { kind: 'lines' }>, measure: Measure): ChartLayout {
  const ops: DrawOp[] = []
  const top = header(chart, measure, ops) + 8
  const max = niceMax(Math.max(0, ...chart.values.flat()))
  const ticks = [max, max / 2, 0]
  const tickLabels = ticks.map((tick) => String(Math.round(tick * 100) / 100))
  const axisWidth = Math.max(...tickLabels.map((label) => measure(label, SMALL_SIZE, 400))) + 10
  const left = PADDING + axisWidth
  const right = IMAGE_WIDTH - PADDING
  const bottom = top + PLOT_HEIGHT
  ticks.forEach((tick, index) => {
    const y = bottom - (tick / max) * PLOT_HEIGHT
    ops.push({ op: 'line', points: [[left, y], [right, y]], color: index === ticks.length - 1 ? BASELINE : GRID, width: 1 })
    ops.push(text(left - 10, y + 4, tickLabels[index]!, SMALL_SIZE, { color: MUTED, align: 'right' }))
  })
  const count = chart.categories.length
  const xAt = (index: number) => left + ((index + 0.5) / Math.max(1, count)) * (right - left)
  const yAt = (value: number) => bottom - (value / max) * PLOT_HEIGHT
  chart.series.forEach((series, seriesIndex) => {
    const values = chart.values[seriesIndex] ?? []
    const points = values.map((value, index) => [xAt(index), yAt(value)] as [number, number])
    if (points.length > 1) ops.push({ op: 'line', points, color: series.color, width: 2.5 })
    values.forEach((value, index) => {
      const [x, y] = points[index]!
      ops.push({ op: 'circle', x, y, r: 4, color: series.color })
      // A zero sits on the baseline, where its caption would cover the month under it; the axis already reads 0.
      if (value === 0) return
      // The first series reads above its points, the second under them, so two lines at the same value stay legible.
      const caption = chart.captions?.[seriesIndex]?.[index] ?? String(value)
      const below = seriesIndex % 2 === 1
      ops.push(text(x, below ? y + 18 : y - 9, caption, SMALL_SIZE, { color: series.color, weight: 600, align: 'center' }))
    })
  })
  const slot = (right - left) / Math.max(1, count)
  chart.categories.forEach((category, index) => {
    ops.push(
      text(xAt(index), bottom + 20, fitText(category, slot - 4, SMALL_SIZE, 400, measure), SMALL_SIZE, {
        color: MUTED,
        align: 'center',
      }),
    )
  })
  return { width: IMAGE_WIDTH, height: bottom + 20 + PADDING, ops }
}

export function layoutChart(chart: ChartImage, measure: Measure): ChartLayout {
  return chart.kind === 'bars' ? layoutBars(chart, measure) : layoutLines(chart, measure)
}

/** A file name from the chart's title and month: lower case, no accent, dashes. */
export function chartFileName(title: string, month: string): string {
  const slug = title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `${slug || 'chart'}-${month}.png`
}

const FONT_FAMILY = 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
const font = (size: number, weight: 400 | 600) => `${weight} ${size}px ${FONT_FAMILY}`
/** Twice the CSS pixels, so the image stays sharp on a slide. */
const SCALE = 2

/** Draws the chart on a canvas and saves it as a PNG. Browser only. */
export async function downloadChartPng(chart: ChartImage, fileName: string): Promise<boolean> {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) return false
  const measure: Measure = (value, size, weight) => {
    context.font = font(size, weight)
    return context.measureText(value).width
  }
  const layout = layoutChart(chart, measure)
  canvas.width = layout.width * SCALE
  canvas.height = layout.height * SCALE
  context.scale(SCALE, SCALE)
  context.fillStyle = BACKGROUND
  context.fillRect(0, 0, layout.width, layout.height)
  for (const op of layout.ops) {
    if (op.op === 'rect') {
      context.fillStyle = op.color
      context.fillRect(op.x, op.y, op.w, op.h)
    } else if (op.op === 'circle') {
      context.fillStyle = op.color
      context.beginPath()
      context.arc(op.x, op.y, op.r, 0, 2 * Math.PI)
      context.fill()
    } else if (op.op === 'line') {
      context.strokeStyle = op.color
      context.lineWidth = op.width
      context.lineJoin = 'round'
      context.lineCap = 'round'
      context.beginPath()
      op.points.forEach(([x, y], index) => (index === 0 ? context.moveTo(x, y) : context.lineTo(x, y)))
      context.stroke()
    } else {
      context.font = font(op.size, op.weight)
      context.fillStyle = op.color
      context.textAlign = op.align
      context.textBaseline = 'alphabetic'
      context.fillText(op.text, op.x, op.y)
    }
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) return false
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  URL.revokeObjectURL(url)
  return true
}
