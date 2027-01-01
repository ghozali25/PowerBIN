import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { chartData, hoverPoints, matrixPivot, renderAnimated } from '../src/lib/animated.ts'

// Round 19 (map/matrix): choropleth markers carried a label nobody
// switched on and no-data land outweighed the data countries; the
// matrix drew summarized long rows (Category/Year/QTY repeated) with
// truncated year/value cells; the map header summed grouped rows
// (826) beside a KPI card reading the grand total (640).

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

const FMCG_MATRIX = 'Category,Year,Sum of QTY\n'
  + 'Category4,2019,3653\nCategory4,2020,4558\nCategory4,2021,1234567\nCategory4,2022,987654\n'
  + 'Category7,2019,1661\nCategory7,2020,2500\nCategory7,2021,1754423\nCategory7,2022,999999\n'
  + 'Category8,2019,862\nCategory8,2020,1200\nCategory8,2021,227115\nCategory8,2022,180000\n'

test('matrix pivots Category x Year, years whole and chronological', () => {
  const pivot = matrixPivot(chartData(FMCG_MATRIX))
  assert.ok(pivot, 'year dimension pivots')
  assert.deepEqual(pivot.cols, ['2019', '2020', '2021', '2022'])
  // Engine row order, not total-descending (round 21: the sorted
  // axes stacked the darkest heat cells along the diagonal and
  // disagreed with the editor fidelity matrix).
  assert.deepEqual(pivot.rows, ['Category4', 'Category7', 'Category8'])
  const svg = renderAnimated('matrix', chartData(FMCG_MATRIX),
    { width: 338, height: 170, title: 'Matrix' })
  for (const year of ['2019', '2020', '2021', '2022'])
    assert.ok(svg.includes(`>${year}</text>`), `${year} header whole`)
  // One row per category, not one per category-year pair.
  assert.equal(svg.split('>Category7</text>').length - 1, 1)
  assert.ok(!svg.includes('>Year</text>'), 'no repeated Year column')
  assert.ok(!svg.includes('…'), 'no truncated cell')
})

test('matrix narrow card: big year-column values read compact, never ellipsis', () => {
  const svg = renderAnimated('matrix', chartData(FMCG_MATRIX),
    { width: 240, height: 150, title: 'Matrix' })
  assert.ok(!svg.includes('…'), 'no ellipsis truncation')
  assert.ok(svg.includes('1.75M') || svg.includes('1,754,423'),
    'largest value readable whole or compact')
  assert.ok(svg.includes('<title>1,754,423</title>'), 'full value in title')
})

test('matrix hover names the pivoted row and its year values', () => {
  const points = hoverPoints('matrix', chartData(FMCG_MATRIX),
    { width: 560, height: 200, title: 'Matrix' })
  assert.equal(points.length, 3)
  // r27a: the drawn Total column is named in the hover detail too.
  assert.deepEqual(points[0].rows.map((r) => r.name),
    ['Year 2019', 'Year 2020', 'Year 2021', 'Year 2022', 'Total'])
})

test('choropleth markers show labels, no-data land recedes', () => {
  const groupC = src('../src/bklit/bklit-group-c.tsx')
  const choro = groupC.slice(groupC.indexOf('function ChoroplethReal'),
    groupC.indexOf('function GlobeReal'))
  // r29a: labels ride the decluttered ChoroplethLabels layer
  // (real incl. selected + catalog), not per-marker showLabel.
  assert.ok((choro.match(/<ChoroplethLabels/g) ?? []).length >= 2,
    'real + catalog markers label')
  assert.ok(choro.includes('sel-'), 'selected markers label')
  assert.ok(choro.includes('CHORO_NO_DATA'), 'pale no-data land')
  assert.ok(choro.includes('CHORO_RAMPS'), 'saturated data ramp')
  const marker = src('../src/bklit/bklit-src/charts/choropleth/choropleth-marker.tsx')
  assert.ok(marker.includes('mapLabelPlacements(candidates, width, height, { zoomScale })'),
    'labels declutter in screen space (right edge flips inside)')
  const feature = src('../src/bklit/bklit-src/charts/choropleth/choropleth-feature.tsx')
  assert.ok(feature.includes('baseOpacity: 1'), 'land not washed out')
})

test('geo header counts the engine grand total, not the grouped sum', () => {
  const groupC = src('../src/bklit/bklit-group-c.tsx')
  assert.ok(groupC.includes('const grandTotal = (d: Data, j = 0)'),
    'grand-total helper')
  assert.ok((groupC.match(/const total = grandTotal\(d\);/g) ?? []).length >= 3,
    'choropleth, globe and non-geo list use it')
  const backend = src('../src/lib/backend.ts')
  assert.ok(backend.includes('totals: r.totals ?? []'),
    'visualData carries engine totals')
  const visual = src('../src/components/AnimatedVisual.svelte')
  assert.ok(visual.includes('backend.visualData('), 'editor/view fetch totals')
  assert.ok(visual.includes('totals: alignTotals(seriesNames, r.value.totals)'),
    'payload totals aligned (canonical names, round 21)')
})
