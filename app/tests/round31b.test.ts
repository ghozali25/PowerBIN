import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  alignTotals,
  brushSummary,
  chartData,
  dataPointsKey,
  gaugeReading,
  hoverPoints,
  orderValueSeries,
  pointsAreStale,
  renderAnimated,
  splitTooltipSeries,
} from '../src/lib/animated.ts'

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const texts = (svg: string) =>
  [...svg.matchAll(/<text[^>]*>(?:<title>[^<]*<\/title>)?([^<]*)<\/text>/g)].map((m) => m[1]).filter(Boolean)

// Round 31 slice B: gauge role/non-additive + pointsStale/prefix/aria.
// Bugs: gauge wells re-derived by measure name (a Value measure
// called "Target Sales" read as the target), the same measure bound
// to Value+Target lost its target well, non-additive category
// measures summed into a gauge/donut reading, KPI Indicator+Goal
// drew as a two-card strip and Trend read as a target, card aria
// repeated the aggregation/title prefix, and old data points read
// as current through a page switch / island import.

test('gauge wells follow field roles, not measure names or order', () => {
  const fields = [
    { displayName: 'Goal', field: 'Goal', role: 'TargetValue' },
    { displayName: 'Target Sales', field: 'Target Sales', role: 'Y' },
  ]
  const data = orderValueSeries(chartData('Goal,Target Sales\n80,42'), fields, 'gauge')
  assert.deepEqual(data.seriesRoles, ['Y', 'MinValue', 'MaxValue', 'TargetValue'])
  const g = gaugeReading(data.series, 1, data.totals, { roles: data.seriesRoles })
  assert.deepEqual([g?.value, g?.target, g?.label], [42, 80, 'Target Sales'])
  const [pt] = hoverPoints('gauge', data, { title: 'Target Sales' })
  assert.equal(`${pt.label}: ${pt.detail}`,
    'Target Sales: 42 · Minimum: 0 · Maximum: 84 · Goal: 80')
  assert.ok(texts(renderAnimated('gauge', data, { width: 420, height: 300, title: 'Target Sales' })).includes('42'))
  // The island receives the same roles and reads the same way.
  const island = src('../src/bklit/bklit-group-b.tsx')
  assert.match(island, /gaugeReading\(series, d\.rows\.length, d\.totals, \{ roles: d\.seriesRoles, nonAdditive: d\.nonAdditive \}\)/)
  const animated = src('../src/components/AnimatedVisual.svelte')
  assert.match(animated, /seriesRoles: effIdx.map/)
})

test('same measure bound to Value and Target keeps both wells and totals', () => {
  const fields = [
    { displayName: 'Sales', field: 'Sales', role: 'Y' },
    { displayName: 'Sales', field: 'Sales', role: 'TargetValue' },
    { displayName: 'Margin', field: 'Margin', role: 'Tooltips' },
  ]
  const raw = chartData('Sales,Sales,Margin\n42,80,0.1')
  raw.totals = alignTotals(raw.series.map((sr) => sr.name), [
    { name: 'Sales', value: 42 }, { name: 'Sales', value: 80 }, { name: 'Margin', value: 0.1 },
  ])
  const data = orderValueSeries(splitTooltipSeries(raw, fields, 'gauge'), fields, 'gauge')
  assert.deepEqual(data.series.map((sr) => sr.values[0]), [42, 0, 84, 80])
  assert.deepEqual(data.totals, [42, null, null, 80],
    'totals aligned in export order travel with their well')
  assert.deepEqual(data.seriesRoles, ['Y', 'MinValue', 'MaxValue', 'TargetValue'])
  const [pt] = hoverPoints('gauge', data, { title: 'Sales' })
  assert.equal(pt.detail, '42 · Minimum: 0 · Maximum: 84 · 80')
})

test('gauge role wells over category rows read the latest row + target', () => {
  const fields = [
    { displayName: 'Month', field: 'Month', role: 'Category' },
    { displayName: 'Sales', field: 'Sales', role: 'Y' },
    { displayName: 'Target', field: 'Target', role: 'TargetValue' },
  ]
  const data = orderValueSeries(
    chartData('Month,Sales,Target\nJan,70,100\nFeb,80,100\nMar,90,100'), fields, 'gauge')
  const [pt] = hoverPoints('gauge', data, { title: 'Sales' })
  assert.equal(pt.detail, '90 · Minimum: 0 · Maximum: 140 · Target: 100',
    'not the 240 category sum with the target dropped')
})

test('non-additive gauge: no engine total, no summed reading', () => {
  const fields = [
    { displayName: 'Category', field: 'Category', role: 'Category' },
    { displayName: 'Margin', field: 'Margin', role: 'Y', aggregation: 'average' },
  ]
  const data = orderValueSeries(
    chartData('Category,Average of Margin\nA,0.1\nB,0.2\nC,0.3'), fields, 'gauge')
  assert.deepEqual(data.seriesNonAdditive, [true])
  const g = gaugeReading(data.series, 3, [null],
    { roles: data.seriesRoles, nonAdditive: data.seriesNonAdditive })
  assert.ok(Number.isNaN(g?.value), 'average margins do not sum to 60%')
  assert.equal(g?.max, 0.3, 'scale top is the largest category')
  const [pt] = hoverPoints('gauge', data, { title: 'Margin' })
  assert.equal(pt.detail, '— · Largest (C): +30.0%')
  const svgTexts = texts(renderAnimated('gauge', data, { width: 420, height: 300, title: 'Margin' }))
  assert.ok(svgTexts.includes('—'), svgTexts.join(' '))
  assert.ok(!svgTexts.some((t) => t.includes('60') || t.includes('NaN')), svgTexts.join(' '))
  // With the engine total the reading is that total.
  const withTotal = gaugeReading(data.series, 3, [0.2],
    { roles: data.seriesRoles, nonAdditive: data.seriesNonAdditive })
  assert.equal(withTotal?.value, 0.2)
})

test('distinct count by aggregation: donut centre and brush do not sum', () => {
  const fields = [
    { displayName: 'Category', field: 'Category', role: 'Category' },
    { displayName: 'Invoice', field: 'Invoice', role: 'Y', aggregation: 'distinctCount' },
  ]
  // Exports as "Count of Invoice" — name alone cannot tell it from
  // a plain count; the aggregation can.
  const data = orderValueSeries(
    chartData('Category,Count of Invoice\nA,10\nB,10\nC,10'), fields, 'ring')
  assert.deepEqual(data.seriesNonAdditive, [true])
  assert.deepEqual(data.seriesShareOmitted, [false], 'distinct keeps its share')
  assert.equal(brushSummary(data, 0, 2).totals[0].value, null)
  const ringTexts = texts(renderAnimated('ring', data, { width: 600, height: 360, title: 'Invoices' }))
  assert.ok(ringTexts.includes('—'), ringTexts.join(' '))
  assert.ok(!ringTexts.includes('30'), ringTexts.join(' '))
})

test('KPI Indicator+Goal is one reading; Trend is not a target', () => {
  const fields = [
    { displayName: 'Sales', field: 'Sales', role: 'Indicator' },
    { displayName: 'Goal', field: 'Goal', role: 'Goal' },
  ]
  const data = orderValueSeries(chartData('Sales,Goal\n80,100'), fields, 'kpi')
  const pts = hoverPoints('kpi', data, { title: 'Sales' })
  assert.equal(pts.length, 1, 'not a two-card strip with Goal as a card')
  assert.equal(`${pts[0].label}: ${pts[0].detail}`, 'Sales: 80 · Goal: 100 · 80.0% of target')
  const svgTexts = texts(renderAnimated('kpi', data, { width: 420, height: 300, title: 'Sales' }))
  assert.ok(svgTexts.includes('Goal 100 · 80%'), svgTexts.join(' '))
  assert.ok(!svgTexts.includes('GOAL'), svgTexts.join(' '))
  // Indicator + TrendLine, no goal: no invented "% of target".
  const trend = hoverPoints('kpi',
    chartData('Month,Sales,Trend\nJan,70,60\nFeb,80,75\nMar,90,85'), { title: 'Sales' })
  assert.equal(trend[0].detail, '90 · Change: +10 (12.5%) · Trend: 85')
  const trendTexts = texts(renderAnimated('kpi',
    chartData('Month,Sales,Trend\nJan,70,60\nFeb,80,75\nMar,90,85'),
    { width: 420, height: 300, title: 'Sales' }))
  assert.ok(!trendTexts.some((t) => t.includes('Trend 85 ·')), trendTexts.join(' '))
})

test('card aria prefix once: aggregation label and title lead-in dedupe', () => {
  const agg = hoverPoints('card', chartData('Sum of Total Sales\n56100'), { title: 'Total Sales' })
  assert.equal(`${agg[0].label}: ${agg[0].detail}`, 'Total Sales: 56.1K')
  const lead = hoverPoints('card', chartData('Total Sales\n56100'), { title: 'Total Sales - YoY %' })
  assert.equal(`${lead[0].label}: ${lead[0].detail}`, 'Total Sales - YoY %: 56.1K')
  // A differently-named row keeps its prefix.
  const bar = hoverPoints('bar', chartData('Category,Sales\nA,25000\n'), { title: 'Sales' })
  assert.equal(bar[0].detail, 'Sales: 25.0K')
})

test('pointsStale: page/generation/rebind/chart stale, resize current', () => {
  const base = {
    identity: '1|1', visualName: 'Visual 1', generation: 3,
    fieldsKey: 'Y:Sales', chart: 'kpi',
  }
  const key = dataPointsKey(base)
  assert.equal(pointsAreStale(key, key, true), false, 'same data (resize/restyle)')
  assert.equal(pointsAreStale(key, dataPointsKey({ ...base, identity: '1|2' }), true), true,
    'page switch')
  assert.equal(pointsAreStale(key, dataPointsKey({ ...base, generation: 4 }), true), true,
    'filter generation')
  assert.equal(pointsAreStale(key, dataPointsKey({ ...base, fieldsKey: 'Y:Orders' }), true), true,
    'field rebind')
  assert.equal(pointsAreStale(key, dataPointsKey({ ...base, chart: 'gauge' }), true), true,
    'chart change')
  assert.equal(pointsAreStale(key, dataPointsKey({ ...base, identity: '1|2' }), false), false,
    'no points: skeleton, not stale')
  // Component wiring: derived synchronously from props, points
  // publish only when the matching chart draws, aria/click/hover
  // all gate on pointsStale.
  const animated = src('../src/components/AnimatedVisual.svelte')
  assert.match(animated, /const pointsStale = \$derived\(pointsAreStale\(pointsKey, currentPointsKey, points\.length > 0\)\)/)
  assert.match(animated, /const publishPoints = \(\) => \{/)
  assert.equal(animated.match(/publishPoints\(\)/g)?.length, 2,
    'SVG draw + island render publish; data landing does not')
  assert.match(animated, /aria-label=\{`\$\{pointsStale \? 'Updating, previous value: ' : ''\}/)
  assert.match(animated, /tabindex=\{pointsStale \? -1 : 0\}/)
  assert.match(animated, /pt\.index !== null && !pointsStale/)
  assert.match(animated, /if \(pointsStale && \(svg \|\| reactMode\)\) \{ clearHover\(\); return \}/)
  assert.match(animated, /if \(pointsStale && \(svg \|\| reactMode\)\) return/)
})
