import { describe, expect, it } from 'vitest'
import { chartFileName, fitText, IMAGE_WIDTH, layoutChart, niceMax, PADDING, type ChartImage, type DrawOp } from './chart-png'

/** Every character is 7px wide, whatever the size: enough to test the layout without a browser. */
const measure = (text: string) => text.length * 7

const texts = (ops: DrawOp[]) => ops.filter((op): op is Extract<DrawOp, { op: 'text' }> => op.op === 'text')
const rects = (ops: DrawOp[]) => ops.filter((op): op is Extract<DrawOp, { op: 'rect' }> => op.op === 'rect')

const bars: ChartImage = {
  kind: 'bars',
  title: 'A. Dominio',
  series: [{ label: 'Promedio', color: '#2f6bff' }],
  max: 5,
  rows: [
    { label: 'Claridad', values: [5], captions: ['5,00'] },
    { label: 'Puntualidad', values: [2.5], captions: ['2,50'] },
  ],
}

describe('the chart PNG layout (OOC-175)', () => {
  it('is the fixed width and opens with the title', () => {
    const layout = layoutChart(bars, measure)
    expect(layout.width).toBe(IMAGE_WIDTH)
    expect(layout.height).toBeGreaterThan(0)
    const [title] = texts(layout.ops)
    expect(title).toMatchObject({ text: 'A. Dominio', weight: 600, x: PADDING })
  })

  it('draws bars against the given scale, not the largest value', () => {
    const layout = layoutChart(bars, measure)
    const [track, full, , half] = rects(layout.ops)
    expect(full!.w).toBeCloseTo(track!.w)
    expect(half!.w).toBeCloseTo(track!.w / 2)
    expect(texts(layout.ops).map((op) => op.text)).toEqual(['A. Dominio', 'Claridad', '5,00', 'Puntualidad', '2,50'])
  })

  it('draws no bar for zero and grows with each row', () => {
    const one = layoutChart({ ...bars, rows: [{ label: 'X', values: [0], captions: ['0'] }] }, measure)
    expect(rects(one.ops)).toHaveLength(1)
    expect(layoutChart(bars, measure).height).toBeGreaterThan(one.height)
  })

  it('adds a legend only with two series', () => {
    expect(layoutChart(bars, measure).ops.some((op) => op.op === 'circle')).toBe(false)
    const two = layoutChart(
      {
        ...bars,
        series: [
          { label: 'Total', color: '#2f6bff' },
          { label: 'Con feedback', color: '#eb6834' },
        ],
        rows: [{ label: 'Ana', values: [32, 30], captions: ['32', '30'] }],
      },
      measure,
    )
    expect(two.ops.filter((op) => op.op === 'circle')).toHaveLength(2)
    expect(texts(two.ops).map((op) => op.text)).toContain('Con feedback')
  })

  it('draws a line with a labelled point per month', () => {
    const layout = layoutChart(
      {
        kind: 'lines',
        title: 'Evolución',
        series: [{ label: 'Total', color: '#2f6bff' }],
        categories: ['oct 26', 'nov 26', 'dic 26'],
        values: [[3, 7, 4]],
      },
      measure,
    )
    const lines = layout.ops.filter((op) => op.op === 'line')
    // Three gridlines and the series.
    expect(lines).toHaveLength(4)
    const labels = texts(layout.ops).map((op) => op.text)
    expect(labels).toEqual(expect.arrayContaining(['10', '5', '0', '3', '7', '4', 'oct 26', 'dic 26']))
  })
})

describe('chart PNG helpers', () => {
  it('rounds the scale up to a number people say', () => {
    expect(niceMax(26)).toBe(50)
    expect(niceMax(7)).toBe(10)
    expect(niceMax(0)).toBe(1)
    expect(niceMax(2)).toBe(2)
  })

  it('cuts a long text with an ellipsis', () => {
    expect(fitText('corto', 100, 14, 400, measure)).toBe('corto')
    const cut = fitText('un criterio muy largo', 70, 14, 400, measure)
    expect(cut.endsWith('…')).toBe(true)
    expect(measure(cut)).toBeLessThanOrEqual(70)
  })

  it('names the file after the title and the month', () => {
    expect(chartFileName('E. Gestión del aula', '2026-11')).toBe('e-gestion-del-aula-2026-11.png')
    expect(chartFileName('⭐', '2026-11')).toBe('chart-2026-11.png')
  })
})
