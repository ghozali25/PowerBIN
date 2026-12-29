import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { animatedFor, chartData, defaultDesignFor, renderAnimated, resolveStyle, splitTooltipSeries, visualDataReady } from '../src/lib/animated.ts'
import { slicerDropdownSummary } from '../src/lib/dashboard.ts'

// Round 16 area F: FMCG view mode (king's Test2 page) showed blank
// cards — Total Revenue and Category Product empty, chart not
// auto-converted to bklit — while the editor showed the data.
// Root cause: a PBIX document defaults every visual without a stored
// style pick to Fidelity (resolveStyle defaultFidelity), and
// DashboardView passed forceAnimated={!defaultFidelity}. In the
// editor that is fine (AnimatedVisual is a transparent overlay and
// the fidelity SVG underneath shows), but view mode has no fidelity
// underlayer, so AnimatedVisual rendered nothing and the card stayed
// blank. A fresh page (Test2) has no stored picks at all, and a fresh
// browser hits the same blank board on the original page. View mode
// must always auto-convert to the bklit counterpart; the editor
// keeps its Fidelity default for PBIX.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

test('PBIX visuals without a stored pick default to Fidelity in the editor', () => {
  assert.equal(resolveStyle(undefined, undefined, true).mode, 'fidelity')
  assert.equal(resolveStyle(undefined, undefined, false).mode, 'animated')
  // An explicit pick still wins over the document default.
  const picked = { mode: 'animated' as const, chart: 'bar', effect: null, gaugeVariant: null }
  assert.equal(resolveStyle(picked, undefined, true).chart, 'bar')
})

test('view mode always force-animates: no fidelity underlayer to fall back to', () => {
  const dashboard = src('../src/components/views/DashboardView.svelte')
  assert.ok(!dashboard.includes('forceAnimated={!defaultFidelity}'),
    'DashboardView must not tie forceAnimated to the PBIX fidelity default')
  assert.match(dashboard, /<AnimatedVisual[\s\S]*?\n\s+forceAnimated\n/,
    'DashboardView force-animates every non-slicer visual')
  // The blank-card mechanism this guards: without forceAnimated a
  // fidelity-mode visual renders no svg at all.
  const animated = src('../src/components/AnimatedVisual.svelte')
  assert.ok(animated.includes("(!forceAnimated && style.mode !== 'animated')"),
    'AnimatedVisual fidelity overlay stays transparent for the editor canvas')
  // The editor canvas keeps the fidelity SVG layer under the overlay.
  const canvas = src('../src/components/views/ReportCanvas.svelte')
  assert.ok(canvas.includes('svg-layer'), 'editor renders the fidelity layer')
  assert.ok(!dashboard.includes('svg-layer'), 'view mode has no fidelity layer')
})

test('FMCG visuals auto-convert to their bklit counterparts', () => {
  // Total Revenue (combo), Category Product (donut), KPI card strip,
  // filled map, table and matrix from the FMCG Dashboard page; a
  // duplicated/new page carries the same visual types.
  assert.equal(animatedFor('lineStackedColumnComboChart'), 'composed')
  assert.equal(defaultDesignFor('composed', 'lineStackedColumnComboChart'), 'Stacked Bar + Line')
  assert.equal(animatedFor('donutChart'), 'pie')
  assert.equal(defaultDesignFor('pie', 'donutChart'), 'Donut')
  assert.equal(animatedFor('cardVisual'), 'card')
  assert.equal(animatedFor('filledMap'), 'choropleth')
  assert.equal(animatedFor('tableEx'), 'table')
  assert.equal(animatedFor('pivotTable'), 'matrix')
})

test('auto-converted FMCG charts draw their data, not a blank card', () => {
  const revenue = renderAnimated(
    animatedFor('lineStackedColumnComboChart'),
    chartData('Month,Sum of Invoice Number,Sum of Total Price\nJanuary,120,260402000\nFebruary,98,175485000\nMarch,140,305264000\n'),
    { width: 720, height: 240, title: 'Total Revenue', design: 'Stacked Bar + Line' },
  )
  assert.ok(revenue.includes('January') && revenue.includes('March'), 'month labels drawn')
  assert.ok((revenue.match(/<rect|<path/g) ?? []).length > 3, 'bars/line geometry drawn')

  const category = renderAnimated(
    animatedFor('donutChart'),
    chartData('Category,Sum of QTY\nCategory10,1750000\nCategory3,460000\nCategory5,250000\n'),
    { width: 420, height: 320, title: 'Category Product', design: 'Donut' },
  )
  assert.ok(category.includes('Category10'), 'category labels drawn')
  assert.ok((category.match(/<path/g) ?? []).length > 2, 'donut slices drawn')

  const card = renderAnimated(
    animatedFor('cardVisual'),
    chartData('Revenue,Quantity\n1560000000000,2842573\n'),
    { width: 720, height: 110 },
  )
  assert.ok(card.includes('Revenue') && card.includes('Quantity'), 'card measures drawn')
})

test('filled map whose only measures are in Tooltips still draws (FMCG map)', () => {
  // FMCG filledMap bindings: Category=Destenation, Series=Country,
  // Tooltips=Invoice Number + Customer Code counts. Stripping both
  // tooltip series left labels only, so the choropleth settled on
  // "No data" in view mode while the editor map showed countries.
  const fields = [
    { displayName: 'Destenation', field: 'Destenation', role: 'Category', kind: 'column' },
    { displayName: 'Invoice Number', field: 'Invoice Number', role: 'Tooltips', kind: 'measure' },
    { displayName: 'Customer Code', field: 'Customer Code', role: 'Tooltips', kind: 'measure' },
    { displayName: 'Country', field: 'Country', role: 'Series', kind: 'column' },
  ]
  const csv = 'Destenation,Count of Invoice Number,Count of Customer Code,Country\n'
    + 'IRQ,411,11,Irak\nAFG,77,3,Afganistan\nAUS,31,1,Australia\n'
  const data = splitTooltipSeries(chartData(csv), fields, 'choropleth')
  assert.deepEqual(data.series.map((s) => s.name), ['Count of Invoice Number'],
    'first tooltip measure promoted to the drawn magnitude')
  assert.deepEqual(data.tooltipSeries?.map((s) => s.name), ['Customer Code'],
    'second tooltip measure stays a hover row')
  assert.ok(visualDataReady('choropleth', fields, data), 'choropleth data is ready, no retry/No-data')
  const svg = renderAnimated('choropleth', data, { width: 391, height: 382 })
  assert.ok(svg.includes('IRQ'), 'destination drawn')
  assert.ok(!svg.includes('>No data<'), 'not the failure card')
  // With a real value series bound, tooltip measures stay hover-only.
  const combo = splitTooltipSeries(
    chartData('Month,Count of Invoice Number,Sum of Total Price\nJanuary,94,260402480427\n'),
    [
      { displayName: 'Invoice Number', field: 'Invoice Number', role: 'Tooltips', kind: 'measure' },
      { displayName: 'Total Price', field: 'Total Price', role: 'Y', kind: 'measure' },
      { displayName: 'Month', field: 'Month', role: 'Category', kind: 'column' },
    ],
  )
  assert.deepEqual(combo.series.map((s) => s.name), ['Sum of Total Price'])
  assert.deepEqual(combo.tooltipSeries?.map((s) => s.name), ['Invoice Number'])
})

test('Year slicer "All" means no saved selection, options still resolve', () => {
  const years = ['2018', '2019', '2020']
  assert.equal(slicerDropdownSummary(years, undefined), 'All')
  assert.equal(slicerDropdownSummary(years, { values: [], inverted: false }), 'All')
  assert.equal(slicerDropdownSummary(years, { values: ['2019'], inverted: false }), '2019')
  assert.equal(slicerDropdownSummary(years, { values: ['2018', '2019'], inverted: false }), '2 selected')
  // Inverted ("select all" minus excluded) never reads as plain All
  // once options are known.
  assert.equal(slicerDropdownSummary(years, { values: ['2018'], inverted: true }), '2 selected')
})
