import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  animatedRenderKey,
  chartData,
  gaugeReading,
  hoverPoints,
  renderAnimated,
} from '../src/lib/animated.ts'

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

// Round 30 slice A: KPI/gauge a11y named the first category row (25K)
// while the island centre showed the total (56.1K); every dashboard
// datum had two data-point button groups; card aria labels repeated
// the measure prefix ("Total Sales: Total Sales: …"); a page switch
// reused the previous page's chart with no Updating badge.

test('gauge category data: a11y, SVG and island reading are the total', () => {
  const data = chartData('Category,Sales\nA,25000\nB,20000\nC,11100\n')
  const pts = hoverPoints('gauge', data, { title: 'Sales' })
  assert.equal(pts.length, 1)
  assert.match(pts[0].detail, /56\.1K/, 'data-point button names the total')
  assert.doesNotMatch(pts[0].detail, /^25/, 'not the first category row')
  assert.match(pts[0].detail, /Largest \(A\): 25\.0K/)
  const svg = renderAnimated('gauge', data, { width: 420, height: 300, title: 'Sales' })
  assert.ok(svg.includes('56.1K'), 'SVG fallback draws the total')
  assert.ok(!svg.includes('>25K<') && !svg.includes('25.0K'), 'SVG does not draw the first row')
  // The island delegates to the same reading (lib/gauge).
  const island = src('../src/bklit/bklit-group-b.tsx')
  assert.match(island, /import \{ gaugeReading \} from "\.\.\/lib\/gauge"/)
  assert.match(island, /gaugeReading\(series, d\.rows\.length, d\.totals, \{ roles: d\.seriesRoles, nonAdditive: d\.nonAdditive \}\)/)
})

test('gauge wells matched by name, Goal is a target, engine total wins', () => {
  // Target-first export: positional reading named the target as value.
  const pts = hoverPoints('gauge',
    chartData('Target,Value,Maximum,Minimum\n80000,56100,100000,0\n'), { title: 'Sales' })
  assert.equal(pts[0].detail, 'Value: 56.1K · Minimum: 0 · Maximum: 100.0K · Target: 80.0K')
  const goal = gaugeReading(
    [{ name: 'Sales', values: [56100] }, { name: 'Goal', values: [80000] }], 1)
  assert.equal(goal?.value, 56100)
  assert.equal(goal?.target, 80000)
  // Distinct-count/ratio: grouped rows must not sum into the reading.
  const total = gaugeReading([{ name: 'Customers', values: [10, 10, 10] }], 3, [25])
  assert.equal(total?.value, 25)
  // Unnamed bound slots (orderValueSeries defaults) stay the bounds.
  const unnamed = gaugeReading(
    [{ name: 'Sales', values: [42] }, { name: '', values: [0] },
     { name: '', values: [84] }, { name: 'Target', values: [80] }], 1)
  assert.deepEqual([unnamed?.min, unnamed?.max, unnamed?.target], [0, 84, 80])
})

test('card/KPI aria detail does not repeat the label prefix', () => {
  const card = hoverPoints('card', chartData('Total Sales\n56100\n'), { title: 'Total Sales' })
  assert.equal(card[0].label, 'Total Sales')
  assert.equal(card[0].detail, '56.1K', 'aria reads "Total Sales: 56.1K", prefix once')
  const strip = hoverPoints('kpi', chartData('Total Sales,Orders\n56100,1200\n'), { title: 'KPIs' })
  assert.deepEqual(strip.map((p) => `${p.label}: ${p.detail}`),
    ['Total Sales: 56.1K', 'Orders: 1.2K'])
  // A differently-named row keeps its prefix.
  const bar = hoverPoints('bar', chartData('Category,Sales\nA,25000\n'), { title: 'Sales' })
  assert.equal(bar[0].detail, 'Sales: 25.0K')
})

test('one data-point group per visual: AnimatedVisual owns it', () => {
  const dashboard = src('../src/components/views/DashboardView.svelte')
  assert.doesNotMatch(dashboard, /point-buttons|Data points of/,
    'dashboard renders no second data-point group')
  assert.match(dashboard, /pointOptions = \{ \.\.\.pointOptions/,
    'pointOptions still feeds cross-filter label mapping')
  const animated = src('../src/components/AnimatedVisual.svelte')
  assert.equal(animated.match(/class="point-layer"/g)?.length, 1)
  assert.match(animated, /aria-label=\{`Data points of \$\{title \?\? visualName\}`\}/,
    'the one group names its visual')
})

test('page switch: identity in render key, old chart dropped', () => {
  const base = {
    generation: 1, styleVersion: 0, chart: 'kpi', effect: null,
    gaugeVariant: null, design: null, theme: null, visualName: 'Visual 1',
  }
  assert.notEqual(
    animatedRenderKey({ ...base, identity: '1|1' }),
    animatedRenderKey({ ...base, identity: '1|2' }),
    'same visual name on another page is not a resize')
  const animated = src('../src/components/AnimatedVisual.svelte')
  assert.match(animated, /identity: `\$\{reportId\}\|\$\{pageId\}`/)
  // Identity change drops the drawn chart/island and shows the
  // skeleton instead of the previous page's values unbadged.
  const identity = animated.slice(animated.indexOf('let identityKey'))
  assert.match(identity, /svg = null[\s\S]*?unmountIsland\(\)[\s\S]*?loading = true/)
})
