import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  adoptStyleScope,
  chartData,
  getStyle,
  hoverPoints,
  islandSelectedPositions,
  renderAnimated,
  setStyle,
  setStyleScope,
  splitTooltipSeries,
  visualDataReady,
} from '../src/lib/animated.ts'
import { syncPointSelection } from '../src/lib/canvasEdit.ts'

// Round 15 area A (live f0f80da): (1) the animated overlay reverted
// to fidelity/default globe after reload — draft materialisation
// never migrated the style scope; (2) animated bar Count=1 axis and
// tooltip, tooltip-well field drawn as a series; (3) selection sync
// stale on a small visual (highlight left on the wrong datum).

const store = new Map<string, string>()
;(globalThis as Record<string, unknown>).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v) },
  removeItem: (k: string) => { store.delete(k) },
}

test('draft materialisation: adoptStyleScope migrates picks before switching scope', () => {
  setStyleScope('/uploads/FMCG.pbix')
  setStyle('Report', 'Page', 'map', {
    mode: 'animated', chart: 'globe', effect: null, gaugeVariant: null,
    design: 'Mono', theme: 'Ocean', utilities: ['legend'],
  })
  setStyle('Report', 'Page', 'bars', {
    mode: 'animated', chart: 'bar', effect: null, gaugeVariant: null,
    design: 'Glow', theme: null, utilities: [],
  })
  // Auto-save materialises the draft: the document moves path.
  const previous = adoptStyleScope('/drafts/Draft/FMCG.pbip')
  assert.equal(previous, '/uploads/FMCG.pbix')
  // Reload at the draft path: same picks, no fidelity/globe revert.
  assert.equal(getStyle('Report', 'Page', 'map').chart, 'globe')
  assert.equal(getStyle('Report', 'Page', 'map').design, 'Mono')
  assert.equal(getStyle('Report', 'Page', 'bars').design, 'Glow')
  // Same scope again: no migration, no previous scope reported.
  assert.equal(adoptStyleScope('/drafts/Draft/FMCG.pbip'), null)
  setStyleScope(null)
})

test('migration never overwrites a newer pick at the destination scope', () => {
  setStyleScope('/uploads/Other.pbix')
  setStyle('Report', 'Page', 'map', {
    mode: 'animated', chart: 'choropleth', effect: null, gaugeVariant: null,
    design: 'Teal', theme: null, utilities: [],
  })
  // Destination already has its own (newer) pick for the same visual.
  setStyleScope('/drafts/Draft/Other.pbip')
  setStyle('Report', 'Page', 'map', {
    mode: 'animated', chart: 'globe', effect: null, gaugeVariant: null,
    design: 'Glow', theme: null, utilities: [],
  })
  setStyleScope('/uploads/Other.pbix')
  adoptStyleScope('/drafts/Draft/Other.pbip')
  assert.equal(getStyle('Report', 'Page', 'map').chart, 'globe', 'destination pick survives')
  assert.equal(getStyle('Report', 'Page', 'map').design, 'Glow')
  setStyleScope(null)
})

test('afterEdit adopts the scope instead of setting it before the migration check', () => {
  const app = readFileSync(new URL('../src/App.svelte', import.meta.url), 'utf8')
  assert.ok(app.includes('adoptStyleScope(scope)'), 'migration-before-switch helper used')
  assert.ok(
    !app.includes('setStyleScope(publishedSlug ?? cleanPathForDisplay(views.value.summary.path))'),
    'dead set-then-compare order gone',
  )
})

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr']
// Summarized CSV headers carry the aggregation label; the field DTO
// names the same field `Margin`.
const aggCsv = 'Month,Sum of Revenue,Average of Margin\n'
  + MONTHS.map((m, i) => `${m},${100000 + i * 10000},${(0.1 + i * 0.01).toFixed(2)}`).join('\n')
const aggFields = [
  { displayName: 'Month', field: 'Month', role: 'Category', kind: 'column' },
  { displayName: 'Revenue', field: 'Revenue', role: 'Y', kind: 'aggregation', aggregation: 'sum' },
  { displayName: 'Margin', field: 'Margin', role: 'Tooltips', kind: 'aggregation', aggregation: 'average' },
]

test('aggregation-labelled tooltip field is not a drawn series', () => {
  const data = splitTooltipSeries(chartData(aggCsv), aggFields)
  assert.deepEqual(data.series.map((s) => s.name), ['Sum of Revenue'])
  assert.deepEqual(data.tooltipSeries?.map((s) => s.name), ['Margin'])
  const svg = renderAnimated('bar', data, { width: 640, height: 320, title: 'Sales' })
  assert.ok(!svg.includes('Average of Margin'), 'no tooltip series legend/label')
  assert.equal([...svg.matchAll(/class="bar datum"/g)].length, 4, 'one bar per month')
  // Value axis is Revenue-scaled, never the 0..1 Count/Margin axis.
  assert.ok(svg.includes('>$130.0K<') || svg.includes('130'), 'revenue axis ticks')
  const pts = hoverPoints('bar', data, { width: 640, height: 320 })
  assert.deepEqual(pts[0].rows.map((r) => r.name), ['Sum of Revenue', 'Margin'])
  assert.equal(pts[0].rows[1].value, '+10.0%', 'tooltip Margin row is a percent')
})

test('same field in Y and Tooltips (aggregation label) stays drawn', () => {
  const both = [...aggFields,
    { displayName: 'Margin', field: 'Margin', role: 'Y', kind: 'aggregation', aggregation: 'average' }]
  const data = splitTooltipSeries(chartData(aggCsv), both)
  assert.deepEqual(data.series.map((s) => s.name), ['Sum of Revenue', 'Average of Margin'])
  assert.equal(data.tooltipSeries, undefined)
})

test('labels-only bar: no fabricated Count axis or tooltip, any binding', () => {
  const labelsOnly = chartData('Month\nJan\nFeb\nMar\nApr\n')
  for (const fields of [
    [{ role: 'Category', kind: 'column' }],
    [{ role: 'Category', kind: 'column' }, { role: 'Tooltips', kind: 'column' }],
    [],
  ])
    assert.equal(visualDataReady('bar', fields, labelsOnly), false, JSON.stringify(fields))
  for (const expectSeries of [true, false]) {
    const svg = renderAnimated('bar', labelsOnly, { width: 480, height: 300, title: 'Sales', expectSeries })
    assert.ok(!svg.includes('Count'), 'no Count series')
    assert.ok(!svg.includes('class="bar datum"'), 'no fabricated bars')
  }
  const pts = hoverPoints('bar', labelsOnly, { width: 480, height: 300 })
  assert.ok(pts.every((p) => !p.detail.includes('Count')), 'no Count tooltip row')
})

test('tooltip-only payload: hover row is the formatted tooltip value, not raw or Count', () => {
  const fields = [
    { displayName: 'Month', field: 'Month', role: 'Category', kind: 'column' },
    { displayName: 'Margin', field: 'Margin', role: 'Tooltips', kind: 'measure' },
  ]
  const data = splitTooltipSeries(chartData('Month,Margin\nJan,0.1\nFeb,0.2\n'), fields)
  assert.equal(data.series.length, 0)
  const pts = hoverPoints('bar', data, { width: 480, height: 300 })
  assert.deepEqual(pts[0].rows.map((r) => [r.name, r.value]), [['Margin', '+10.0%']])
})

test('island payload carries tooltip rows; bar island renders them', () => {
  const visual = readFileSync(new URL('../src/components/AnimatedVisual.svelte', import.meta.url), 'utf8')
  assert.ok(visual.includes('tooltipSeries: (data.tooltipSeries ?? [])'), 'payload carries tooltip series')
  assert.ok(visual.includes('formatTooltipValue'), 'payload carries tooltip formatter')
  const island = readFileSync(new URL('../src/bklit/bklit-group-a.tsx', import.meta.url), 'utf8')
  assert.ok(island.includes('tip_${j}'), 'bar rows carry tooltip values')
  assert.ok(island.includes('d.tooltipSeries'), 'island tooltip appends tooltip rows')
})

test('selection sync: cross-filter moved within the same visual clears the stale highlight', () => {
  const local = { bars: [1] }
  const labels = { bars: ['Feb'] }
  // Same visual, same value: highlight stays.
  assert.deepEqual(
    syncPointSelection(local, [{ kind: 'crossFilter', visual: 'bars', values: ['Feb'] }], labels),
    local,
  )
  // Same visual, different datum (fidelity click / undo / filter):
  // the old index must not stay lit.
  assert.deepEqual(
    syncPointSelection(local, [{ kind: 'crossFilter', visual: 'bars', values: ['Mar'] }], labels),
    {},
  )
  // Multi-select shrank: the stale extra index clears, the datum
  // still selected stays lit (r28f: clearing both left the
  // remaining selection filtered with no highlight).
  assert.deepEqual(
    syncPointSelection({ bars: [1, 2] },
      [{ kind: 'crossFilter', visual: 'bars', values: ['Feb'] }],
      { bars: ['Feb', 'Mar'] }),
    { bars: [1] },
  )
  // No labels known (legacy caller): previous behaviour kept.
  assert.deepEqual(
    syncPointSelection(local, [{ kind: 'crossFilter', visual: 'bars', values: ['Mar'] }]),
    local,
  )
})

test('island selection positions follow source index, not duplicate labels', () => {
  // Small visual, duplicate month labels across years: selecting
  // the second Jan (source row 12) highlights island row 12, not 0.
  const source = Array.from({ length: 24 }, (_, i) => i)
  assert.deepEqual(islandSelectedPositions(source, new Set([12])), [12])
  // Drawn order differs from source order (chronological sort):
  // position is where the source row landed.
  assert.deepEqual(islandSelectedPositions([2, 0, 1], new Set([0, 2])), [0, 1])
  assert.deepEqual(islandSelectedPositions([2, null, 1], new Set([1])), [2])
  const visual = readFileSync(new URL('../src/components/AnimatedVisual.svelte', import.meta.url), 'utf8')
  assert.ok(!visual.includes('labels.indexOf(p.label)'), 'label lookup gone')
  assert.ok(visual.includes('islandSelected(lastCatalog.sourceIndices)'), 'sync by source index')
})
