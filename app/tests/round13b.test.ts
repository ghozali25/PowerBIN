import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { chartData, hoverPoints, renderAnimated } from '../src/lib/animated.ts'
import {
  axisAssignment,
  columnWidths,
  declutterLabels,
  treemapTiles,
} from '../src/lib/chartLayout.ts'

// Round 13 area B: chart labels and clipping. Count beside revenue
// shared one axis (invisible bars, labels piled on the baseline),
// 100% stacked labels spilled over neighbouring segments, donut
// legend rows crowded, matrix headers truncated, Acme category axis
// blank/truncated, treemap small tiles unlabelled.

test('axis assignment: count beside revenue splits, similar scales stay together', () => {
  assert.deepEqual(axisAssignment([[480000, 390000], [42, 35]]), [0, 1])
  assert.deepEqual(axisAssignment([[42, 35], [480000, 390000]]), [1, 0])
  assert.deepEqual(axisAssignment([[480000], [390000]]), [0, 0])
  // Widest magnitude gap is the split: profit stays with revenue.
  assert.deepEqual(axisAssignment([[480000], [60000], [42]]), [0, 0, 1])
  // A zero series has no scale and stays on the primary axis.
  assert.deepEqual(axisAssignment([[480000], [0], [42]]), [0, 0, 1])
  assert.deepEqual(axisAssignment([[480000]]), [0])
})

test('label declutter keeps the first (largest) of colliding labels', () => {
  const boxes = [
    { x: 0, y: 0, width: 40, height: 10 },
    { x: 20, y: 2, width: 40, height: 10 },
    { x: 100, y: 0, width: 40, height: 10 },
  ]
  assert.deepEqual(declutterLabels(boxes), [true, false, true])
})

test('treemap tiles are proportional, inside the card, and near-square', () => {
  const weights = [85300, 71400, 67100, 57700, 38800, 25600, 9000, 4000]
  const tiles = treemapTiles(weights, 548, 202)
  const totalArea = 548 * 202
  const totalWeight = weights.reduce((a, b) => a + b, 0)
  tiles.forEach((tile, i) => {
    assert.ok(tile.x >= -0.01 && tile.y >= -0.01, `tile ${i} origin`)
    assert.ok(tile.x + tile.width <= 548.01 && tile.y + tile.height <= 202.01, `tile ${i} inside`)
    const expected = (weights[i] / totalWeight) * totalArea
    assert.ok(Math.abs(tile.width * tile.height - expected) < 1, `tile ${i} area proportional`)
  })
  // The smallest tile still holds a short label (the old two-row
  // strip made it a sliver a few px wide).
  const smallest = tiles[tiles.length - 1]
  assert.ok(Math.min(smallest.width, smallest.height) >= 18, JSON.stringify(smallest))
})

test('matrix column widths always sum to the available width', () => {
  const widths = columnWidths([300, 200, 200, 200, 200, 200], 532)
  assert.ok(Math.abs(widths.reduce((a, b) => a + b, 0) - 532) < 0.01)
  assert.ok(widths.every((w) => w > 0))
  const spare = columnWidths([80, 80], 532)
  assert.ok(Math.abs(spare.reduce((a, b) => a + b, 0) - 532) < 0.01)
})

const countRevenue = chartData(
  'Store,Revenue,Order Count\nNorth,480000,42\nSouth,390000,35\nEast,510000,47\nWest,300000,28\n')

test('SVG bar: count measure gets a secondary axis and visible bars', () => {
  const svg = renderAnimated('bar', countRevenue, { width: 560, height: 320, title: 'Sales' })
  assert.ok(svg.includes('Order Count (right axis)'), 'legend names the right axis')
  // Count bars are drawn on their own scale: their path height is a
  // large fraction of the plot, not a baseline sliver.
  const paths = [...svg.matchAll(/class="bar datum"[^>]*data-value="(\d+)"[^>]*d="M([\d.]+),([\d.]+) L[\d.]+,[\d.]+ Q[\d.]+,[\d.]+ [\d.]+,[\d.]+ L[\d.]+,([\d.]+)/g)]
  const countBar = paths.find((m) => m[1] === '42')
  assert.ok(countBar, 'count bar drawn')
  const height = Math.abs(Number(countBar[4]) - Number(countBar[3]))
  assert.ok(height > 80, `count bar height ${height} on its own axis`)
  // Right-axis tick labels sit right of the plot.
  assert.ok(/<text x="5\d\d" y="[\d.]+" class="l">/.test(svg), 'right axis ticks')
  // Every bar keeps its data label (rotated where the slot is
  // narrow) instead of declutter hiding the count labels.
  assert.equal([...svg.matchAll(/class="bar-label/g)].length, 8)
})

test('SVG horizontal bar: secondary axis ticks run along the top', () => {
  const svg = renderAnimated('bar', countRevenue,
    { width: 560, height: 320, title: 'Sales', design: 'Horizontal' })
  assert.ok(svg.includes('Order Count (top axis)'), 'legend names the top axis')
})

test('SVG bar: similar scales keep one axis', () => {
  const svg = renderAnimated('bar',
    chartData('Store,Revenue,Profit\nNorth,480000,390000\nSouth,390000,300000\n'),
    { width: 560, height: 320, title: 'Sales' })
  assert.ok(!svg.includes('right axis'), 'no secondary axis for similar scales')
})

test('100% stacked: small segment labels hide instead of spilling', () => {
  const svg = renderAnimated('bar',
    chartData('Store,Food,Drink,Other\nNorth,940,40,20\nSouth,900,70,30\nEast,960,25,15\n'),
    { width: 420, height: 300, title: 'Share', design: '100% Stacked' })
  const labels = [...svg.matchAll(/class="bar-label[^"]*"[^>]*x="([\d.]+)" y="([\d.]+)"[^>]*>([^<]+)<\/text>/g)]
  // The 94% segments label; the 2-4% slivers do not spill a label
  // over their neighbours.
  assert.ok(labels.length >= 3 && labels.length <= 6, `labels ${labels.map((m) => m[3])}`)
  for (const [, x, y] of labels) {
    assert.ok(Number(x) >= 0 && Number(x) <= 420 && Number(y) >= 0 && Number(y) <= 300,
      `label inside card ${x},${y}`)
  }
})

test('blank category reads (Blank), never an empty axis', () => {
  const d = chartData('Category,Sales\nAlpha,100\n,160\nBeta,90\n')
  assert.deepEqual(d.labels, ['Alpha', '(Blank)', 'Beta'])
  const svg = renderAnimated('bar', d, { width: 420, height: 300, title: 'Sales' })
  assert.ok(svg.includes('(Blank)'), 'blank category labelled')
})

test('long category labels rotate inside the card, not clipped at its edge', () => {
  const svg = renderAnimated('bar',
    chartData('Category,Sales\nBeverages and Snacks,100\nHousehold Cleaning Products,160\nPersonal Care Items,90\nFrozen Ready Meals,120\n'),
    { width: 420, height: 300, title: 'Sales by category' })
  const rotated = [...svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)" text-anchor="end" transform="rotate\(-28 [\d.]+ [\d.]+\)" class="l"><title>([^<]+)<\/title>([^<]+)<\/text>/g)]
  assert.ok(rotated.length >= 3, `rotated labels ${rotated.length}`)
  for (const [, x, y, full, shown] of rotated) {
    // Tail (down-left end) stays on the card horizontally and the
    // drop stays above the bottom edge.
    const extent = shown.length * 5.8 * 0.88
    const drop = shown.length * 5.8 * 0.47
    assert.ok(Number(x) - extent >= -1, `${full} tail on card`)
    assert.ok(Number(y) + drop <= 301, `${full} drop inside card`)
  }
})

test('matrix: long headers shrink to fit whole, columns stay on the card', () => {
  const svg = renderAnimated('matrix',
    chartData('Subcategory,Total Sales Amount,Order Count Total,Average Basket Value\nSleeping Bags,85300,412,207\nBackpacks,71400,388,184\n'),
    { width: 460, height: 300, title: 'Matrix' })
  for (const header of ['Subcategory', 'Total Sales Amount', 'Order Count Total', 'Average Basket Value'])
    assert.ok(svg.includes(`>${header}</text>`), `${header} whole`)
})

test('treemap: every category tile is inside the card and hover matches tiles', () => {
  const d = chartData('Subcategory,Sales\n' +
    Array.from({ length: 12 }, (_, i) => `Category ${i + 1},${12000 - i * 900}`).join('\n') + '\n')
  const svg = renderAnimated('treemap', d, { width: 520, height: 300, title: 'Sales' })
  const tiles = [...svg.matchAll(/class="fade datum"[^>]* x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)]
    .map((m) => m.slice(1).map(Number))
  assert.equal(tiles.length, 12)
  for (const [x, y, w, h] of tiles)
    assert.ok(x + w <= 520 - 8 && y + h <= 300 - 8, `tile inside ${x},${y},${w},${h}`)
  const points = hoverPoints('treemap', d, { width: 520, height: 300, title: 'Sales' })
  assert.equal(points.length, 12)
  points.forEach((point, i) => {
    const [x, y, w, h] = tiles[i]
    assert.ok(point.at, `hover centre ${i}`)
    assert.ok(Math.abs(point.at!.x * 520 - (x + (w + 3) / 2)) < 2, `hover x ${i}`)
    assert.ok(Math.abs(point.at!.y * 300 - (y + (h + 3) / 2)) < 2, `hover y ${i}`)
  })
})

test('year slicer pills show whole years in a narrow card', () => {
  const svg = renderAnimated('slicerpanel',
    chartData('Year\n2022\n2023\n2024\n2025\n2026\n2027\n'),
    { width: 220, height: 120, title: 'Year' })
  for (const year of ['2022', '2023', '2024', '2025'])
    assert.ok(svg.includes(`>${year}</text>`), `${year} whole`)
  assert.ok(!svg.includes('202…'), 'no truncated year')
})

test('island bar uses the shared axis assignment and declutter', () => {
  const groupA = readFileSync(new URL('../src/bklit/bklit-group-a.tsx', import.meta.url), 'utf8')
  assert.ok(groupA.includes('axisAssignment('), 'island assigns axes')
  assert.ok(groupA.includes('yAxisId={axisIds[j]}'), 'bars carry their axis')
  assert.ok(groupA.includes('declutterLabels('), 'value labels declutter')
  assert.ok(groupA.includes('(right axis)'), 'legend names the secondary axis')
  const barChart = readFileSync(new URL('../src/bklit/bklit-src/charts/bar-chart.tsx', import.meta.url), 'utf8')
  assert.ok(!barChart.includes('wrapSingleYScale'), 'horizontal bars keep per-axis scales')
  const groupB = readFileSync(new URL('../src/bklit/bklit-group-b.tsx', import.meta.url), 'utf8')
  assert.ok(groupB.includes('"compact"'), 'dense donut legend compacts')
})
