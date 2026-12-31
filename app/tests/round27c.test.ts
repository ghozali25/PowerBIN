import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  alignTotals,
  brushSummary,
  chartData,
  hoverPoints,
  isNonAdditiveSeries,
  orderValueSeries,
  renderAnimated,
  visualDataRetryDelayAt,
} from '../src/lib/animated.ts'

// Round 27 slice C: KPI/card/donut/gauge/matrix a11y + loading +
// YoY totals. Bugs: stale a11y labels during progressive refresh,
// Loading past 10s, editor matrix Year rows vs a11y Month-cell
// index, and YoY totals summed from grouped percents.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const texts = (svg: string) =>
  [...svg.matchAll(/<text[^>]*>(?:<title>[^<]*<\/title>)?([^<]*)<\/text>/g)].map((m) => m[1]).filter(Boolean)
const points = (chart: string, csv: string, opts = {}) =>
  hoverPoints(chart, chartData(csv), { width: 600, height: 360, title: 'T', ...opts })

test('donut YoY centre is the engine total, never the slice sum', () => {
  const csv = 'Category,Sales YoY %\nA,0.10\nB,0.20\nC,-0.05'
  const withTotal = renderAnimated('ring', chartData(csv), {
    width: 600, height: 360, title: 'Sales YoY %',
    totals: [{ name: 'Sales YoY %', value: 0.125 }],
  })
  assert.ok(texts(withTotal).includes('+12.5%'), texts(withTotal).join(' '))
  assert.ok(!texts(withTotal).some((t) => t.includes('Share') || t.includes('57.1%')))
  // No engine total: no invented +25.0% centre, no share anywhere.
  const noTotal = renderAnimated('ring', chartData(csv), { width: 600, height: 360, title: 'Sales YoY %' })
  assert.ok(texts(noTotal).includes('—'), texts(noTotal).join(' '))
  assert.ok(!texts(noTotal).some((t) => t.includes('+25.0%') || t.includes('57.1%')))
  for (const p of points('ring', csv, { totals: [{ name: 'Sales YoY %', value: 0.125 }] }))
    assert.ok(!p.detail.includes('Share'), p.detail)
})

test('donut a11y share divides by the same grand total as the legend', () => {
  const csv = 'Category,Count of Invoice\nA,100\nB,300'
  const totals = [{ name: 'Count of Invoice', value: 1000 }]
  const pts = points('ring', csv, { totals })
  assert.ok(pts[0].detail.includes('Share: 30.0%'), pts[0].detail)
  const svg = renderAnimated('ring', chartData(csv), { width: 600, height: 360, title: 'T', totals })
  assert.ok(texts(svg).some((t) => t.includes('B 300 · 30.0%')), texts(svg).join(' '))
  // Average margin: centre is the engine average, share omitted (was 133%).
  const avg = renderAnimated('ring', chartData('Category,Average of Margin\nA,0.10\nB,0.20'), {
    width: 600, height: 360, title: 'T', totals: [{ name: 'Average of Margin', value: 0.15 }],
  })
  assert.ok(texts(avg).includes('+15.0%'))
  assert.ok(!texts(avg).some((t) => t.includes('133')))
})

test('brush total of a YoY series is none, not a percent sum', () => {
  const data = chartData('Month,Sales,Sales YoY %\nJan,100,0.10\nFeb,200,0.20')
  const sum = brushSummary(data, 0, 1)
  assert.equal(sum.totals[0].value, 300)
  assert.equal(sum.totals[1].value, null)
  assert.ok(isNonAdditiveSeries('Sales YoY %'))
  assert.ok(isNonAdditiveSeries('Distinct count of Invoice'))
  assert.ok(!isNonAdditiveSeries('Sales'))
})

test('KPI YoY delta reads percentage points, drawn and a11y alike', () => {
  const csv = 'Month,Sales YoY %\nJan,0.10\nFeb,0.20\nMar,0.30'
  const svg = renderAnimated('kpi', chartData(csv), { width: 600, height: 360, title: 'Sales YoY %' })
  assert.ok(texts(svg).some((t) => t.includes('10.0 pp')), texts(svg).join(' '))
  const [p] = points('kpi', csv, { title: 'Sales YoY %' })
  assert.ok(p.detail.includes('Change: +10.0 pp'), p.detail)
  assert.ok(!p.detail.includes('++'), p.detail)
})

test('single-row KPI strip keeps a 4-digit first measure', () => {
  const data = chartData('Sales,Sales YoY %,Margin\n1000,0.125,0.2')
  assert.deepEqual(data.series.map((s) => s.name), ['Sales', 'Sales YoY %', 'Margin'])
  const svg = renderAnimated('kpi', data, { width: 600, height: 360 })
  assert.ok(texts(svg).includes('SALES'))
  // A multi-row 4-digit axis is still a year label.
  assert.deepEqual(chartData('Year,Sales\n2024,10\n2025,20').labels, ['2024', '2025'])
})

test('gauge Value+Target wells: target is not the minimum', () => {
  const fields = [
    { displayName: 'Sales YoY %', field: 'Sales YoY %', role: 'Y' },
    { displayName: 'Target', field: 'Target', role: 'TargetValue' },
  ]
  const data = orderValueSeries(chartData('Sales YoY %,Target\n0.125,0.2'), fields, 'gauge')
  const pts = hoverPoints('gauge', data, { width: 600, height: 360, title: 'Sales YoY %' })
  assert.ok(pts[0].detail.includes('Minimum: 0.0%'), pts[0].detail)
  assert.ok(pts[0].detail.includes('Maximum: +25.0%'), pts[0].detail)
  assert.ok(pts[0].detail.includes('Target: +20.0%'), pts[0].detail)
  const svg = renderAnimated('gauge', data, { width: 600, height: 360, title: 'Sales YoY %' })
  assert.ok(!texts(svg).includes('+100.0%'), texts(svg).join(' '))
})

test('KPI Goal well wins over a trend series as target', () => {
  const fields = [
    { displayName: 'Sales', field: 'Sales', role: 'Indicator' },
    { displayName: 'Trend', field: 'Trend', role: 'TrendLine' },
    { displayName: 'Goal', field: 'Goal', role: 'Goal' },
  ]
  const data = orderValueSeries(chartData('Sales,Trend,Goal\n80,70,100'), fields, 'kpi')
  assert.deepEqual(data.series.map((s) => s.name), ['Sales', 'Goal', 'Trend'])
})

test('matrix Year rows: a11y index is the row, detail names Month columns', () => {
  const csv = 'Year,Month,Sales YoY %\n2024,Jan,0.10\n2024,Feb,0.20\n2025,Jan,0.30\n2025,Feb,0.40'
  const pts = points('matrix', csv, { totals: [{ name: 'Sales YoY %', value: 0.25 }] })
  assert.equal(pts[0].label, '2024')
  assert.equal(pts[0].index, 0)
  assert.equal(pts[1].label, '2025')
  assert.equal(pts[1].index, 1)
  assert.ok(pts[1].detail.includes('Month Jan: +30.0%'), pts[1].detail)
  assert.ok(pts[1].detail.includes('Month Feb: +40.0%'), pts[1].detail)
  // Grand total point from the engine total, not the cell sum (+100%).
  const total = pts[pts.length - 1]
  assert.equal(total.label, 'Total')
  assert.equal(total.index, null)
  assert.ok(total.detail.includes('Sales YoY %: +25.0%'), total.detail)
  // Drawn cells format as the measure, like the a11y label.
  const svg = renderAnimated('matrix', chartData(csv), { width: 600, height: 360, title: 'T' })
  assert.ok(texts(svg).includes('+30.0%'), texts(svg).join(' '))
  assert.ok(!texts(svg).includes('0.3'), texts(svg).join(' '))
})

test('table grand-total row has an a11y point with engine totals', () => {
  const csv = 'Year,Month,Sales,Sales YoY %\n2025,Jan,100,0.10\n2025,Feb,200,0.20'
  const pts = points('table', csv, {
    totals: [{ name: 'Sales', value: 300 }, { name: 'Sales YoY %', value: 0.15 }],
  })
  const total = pts[pts.length - 1]
  assert.equal(total.label, 'Total')
  assert.ok(total.detail.includes('Sales: 300'), total.detail)
  assert.ok(total.detail.includes('Sales YoY %: +15.0%'), total.detail)
})

test('alignTotals: a blank exact total does not steal another total', () => {
  const out = alignTotals(['Sales YoY %', 'Margin'], [
    { name: 'Sales YoY %', value: null },
    { name: 'YoY %', value: 0.5 },
    { name: 'Margin', value: 0.2 },
  ])
  assert.deepEqual(out, [null, 0.2])
})

test('retry budget caps skeleton/stale hold by elapsed time', () => {
  assert.equal(visualDataRetryDelayAt(0, 100), 150)
  assert.equal(visualDataRetryDelayAt(0, 6001), null)
  assert.equal(visualDataRetryDelayAt(3, 10000), null)
})

test('stale a11y: updating points are labelled, unfocusable, unclickable', () => {
  const svelte = src('../src/components/AnimatedVisual.svelte')
  assert.ok(svelte.includes('Updating, previous value: '))
  assert.ok(svelte.includes('tabindex={loading || islandPending ? -1 : 0}'))
  assert.ok(svelte.includes('pt.index !== null && !loading && !islandPending'))
  // Hover/click on the previous context never names/filters stale data.
  assert.ok(svelte.includes('if ((loading || islandPending) && (svg || reactMode)) { clearHover(); return }'))
  assert.ok(svelte.includes('if ((loading || islandPending) && (svg || reactMode)) return'))
  // Render failure clears the previous points.
  assert.ok(/catch \{[\s\S]{0,400}points = \[\]/.test(svelte))
})

test('loading progressive: island SVG fallback, board label, header retry', () => {
  const svelte = src('../src/components/AnimatedVisual.svelte')
  assert.ok(svelte.includes('islandWatch = setTimeout'))
  assert.ok(svelte.includes('nonAdditive: isNonAdditiveSeries'))
  const board = src('../src/components/views/DashboardView.svelte')
  assert.ok(board.includes('const boardLoading = $derived(slicerOptionsPending)'))
  assert.ok(board.includes('const hydrateTimer = setTimeout'))
  const backend = src('../src/lib/backend.ts')
  assert.ok(backend.includes('performance.now() - started < 2000'))
})

test('island donut/ring: non-additive centre, ring keeps negative', () => {
  const island = src('../src/bklit/bklit-group-b.tsx')
  assert.ok(island.includes('d.nonAdditive ? Number.NaN'))
  assert.ok(island.includes('shareTotal = d.shareOmitted ? 0'))
  assert.ok(!/realRows[\s\S]{0,300}filter\(\(r\) => r\[1\] > 0\)/.test(island.split('function RingView')[1] ?? ''))
  const centre = src('../src/bklit/bklit-src/charts/ring-center.tsx')
  assert.ok(centre.includes('formatValue'))
  assert.ok(centre.includes('rawValue'))
})
