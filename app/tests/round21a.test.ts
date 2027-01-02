import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { alignTotals, chartData, hoverIndexAt, hoverPoints, matrixPivot, renderAnimated } from '../src/lib/animated.ts'
import { geoFallbackRows } from '../src/lib/geo.ts'

// Round 21 area A (king retest): viewer matrix heat cells stacked
// along the diagonal, editor vs viewer Nov invoice map totals
// differed, pie and donut rendered the same and donut legend
// labels truncated/collapsed on viewer-width cards.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

test('matrix axes keep engine/chronological order, no diagonal sort', () => {
  // Text month columns arrive alphabetically from the engine;
  // total-descending axis sorts (crossTab order) scrambled Nov
  // among the months and stacked dark cells on the diagonal.
  const csv = 'Category,Month,Count of Invoice Number\n'
    + 'Category4,Nov,90\nCategory4,Jan,10\nCategory4,Feb,20\n'
    + 'Category7,Nov,5\nCategory7,Jan,80\nCategory7,Feb,15\n'
    + 'Category8,Nov,40\nCategory8,Jan,30\nCategory8,Feb,70\n'
  const pivot = matrixPivot(chartData(csv))
  assert.ok(pivot)
  assert.deepEqual(pivot.rows, ['Category4', 'Category7', 'Category8'],
    'rows in engine order, not total-descending')
  assert.deepEqual(pivot.cols, ['Jan', 'Feb', 'Nov'],
    'month columns chronological, Nov last')
  assert.equal(pivot.cells.get('Category4\0Nov'), 90)
  assert.equal(pivot.cells.get('Category7\0Jan'), 80)
  const svg = renderAnimated('matrix', chartData(csv),
    { width: 338, height: 170, title: null })
  const janAt = svg.indexOf('>Jan</text>')
  const febAt = svg.indexOf('>Feb</text>')
  const novAt = svg.indexOf('>Nov</text>')
  assert.ok(janAt >= 0 && janAt < febAt && febAt < novAt,
    'drawn month headers chronological')
})

test('map grand total aligns across aggregation-prefix names', () => {
  // CSV header "Count of Invoice Number", totals entry named for
  // the field: exact matching dropped the Nov grand total and the
  // viewer map summed grouped rows instead of the editor KPI.
  assert.deepEqual(
    alignTotals(['Count of Invoice Number', 'Count of Customer Code'],
      [{ name: 'Invoice Number', value: 640 },
       { name: 'Count of Customer Code', value: 120 }]),
    [640, 120])
  assert.deepEqual(alignTotals(['Sum of QTY'], []), [null])
  const visual = src('../src/components/AnimatedVisual.svelte')
  assert.ok(visual.includes('totals: effIdx.map((i) => data.totals?.[i] ?? null)'),
    'island payload uses canonical total alignment')
})

test('geo fallback share uses the grand total, not grouped sum', () => {
  const rows = geoFallbackRows([
    { label: 'IRQ', value: 411, sourceIndex: 0 },
    { label: 'USA', value: 229, sourceIndex: 1 },
  ], 640)
  // Grouped distinct counts sum to 640 here only by construction;
  // with a smaller grand total the share follows the header total.
  assert.equal(rows[0].label, 'IRQ')
  assert.ok(Math.abs(rows[0].share - 411 / 640) < 1e-9)
  const over = geoFallbackRows([
    { label: 'IRQ', value: 411, sourceIndex: 0 },
    { label: 'USA', value: 415, sourceIndex: 1 },
  ], 640)
  assert.ok(Math.abs(over[0].share - 415 / 640) < 1e-9,
    'share denominator is the grand total even when grouped sum exceeds it')
  const groupC = src('../src/bklit/bklit-group-c.tsx')
  assert.ok(groupC.includes('})), total);'),
    'NonGeoList passes its header grand total into the share rows')
})

test('pie stays solid, only Donut opens the centre hole', () => {
  const groupB = src('../src/bklit/bklit-group-b.tsx')
  assert.ok(groupB.includes('const hole = design === "Donut" ? 0.30 : 0;'),
    'real-data pie no longer forced into a donut')
  assert.ok(!groupB.includes('realRows ? 0.26'),
    'no real-data hole override')
  // Hover geometry mirrors it: solid pie centre is a datum, donut
  // centre is the hole, at viewer width (bottom legend).
  const pie = hoverPoints('pie',
    chartData('Category,Sum of QTY\nCategory4,50\nCategory7,30\nCategory8,20\n'))
  const viewer = { width: 338, height: 220, island: true }
  // size: legendH=min(101,132,2*24+4)=52, size=min(338,162)=162,
  // cx=169, cy=(220-220)/2+81=81.
  assert.notEqual(
    hoverIndexAt('pie', pie, 169 / 338, 81 / 220, { ...viewer, design: 'Default' }),
    null, 'solid pie centre hoverable')
  assert.equal(
    hoverIndexAt('pie', pie, 169 / 338, 81 / 220, { ...viewer, design: 'Donut' }),
    null, 'donut hole is no datum')
})

test('donut legend moves below the chart on viewer-width cards', () => {
  const groupB = src('../src/bklit/bklit-group-b.tsx')
  assert.ok(groupB.includes('if (legend && w < 380)'),
    'bottom legend under 380px: no collapsed donut, no "Categ…" labels')
  const animated = src('../src/lib/animated.ts')
  assert.ok(animated.includes("const sideLegend = chart === 'pie' && width >= 380"),
    'hover geometry mirrors the bottom-legend threshold')
})
