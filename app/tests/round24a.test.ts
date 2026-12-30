import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  chartData, hoverIndexAt, hoverPoints, matrixPivot, plotSlotGeometry,
  renderAnimated,
} from '../src/lib/animated.ts'
import { bottomLegendCols, bottomLegendLayout } from '../src/lib/chartLayout.ts'

// Round 24 slice A: viewer/published matrix (sparse axis scramble,
// header starvation, mixed exact/compact cells, diagonal cascade)
// + donut centre/transition (NumberFlow garble + raw-total frame,
// legend truncation/share denominator, hover geometry drift).

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const texts = (svg: string) =>
  [...svg.matchAll(/<text[^>]*>(?:<title>[^<]*<\/title>)?([^<]*)<\/text>/g)].map((m) => m[1])

const DESTS = ['IRQ', 'USA', 'ARE', 'SAU', 'KWT', 'QAT', 'OMN', 'EGY', 'JOR', 'LBN']
const COUNTRIES = ['Egypt', 'Iraq', 'Jordan', 'Kuwait', 'Lebanon', 'Oman',
  'Qatar', 'Saudi Arabia', 'United Arab Emirates', 'United States']
const sparseCsv = () => {
  let csv = 'Destenation,Country,Total Price\n'
  DESTS.forEach((d, i) => COUNTRIES.forEach((c, j) => {
    if ((i + j) % 3 !== 0)
      csv += `${d},${c},${Math.round(2000000 / (1 + Math.abs(i - j)) * (1 + j / 10))}\n`
  }))
  return csv
}
const DONUT = 'Category,QTY\nBeverages,2842573\nSnacks & Confectionery,1754423\n'
  + 'Dairy Products,932110\nFrozen Foods,640000\nHousehold Care,411000\n'
  + 'Personal Care Products,298000\nBaby Products,120000\nPet Food,64000\n'

test('sparse matrix columns keep member order, not first appearance', () => {
  const p = matrixPivot(chartData(sparseCsv()))
  assert.ok(p)
  assert.deepEqual(p.cols, COUNTRIES)
  // Measure-sorted axis (sequences not alphabetical) keeps engine order.
  const sorted = matrixPivot(chartData(
    'Destenation,Country,Total Price\nIRQ,United States,9\nIRQ,Iraq,5\nUSA,United States,8\nUSA,Iraq,1\n'))
  assert.ok(sorted)
  assert.deepEqual(sorted.cols, ['United States', 'Iraq'])
})

test('viewer matrix: short headers whole, one compact unit, diagonal cascade', () => {
  const svg = renderAnimated('matrix', chartData(sparseCsv()),
    { width: 379, height: 298, title: null })
  const shown = texts(svg)
  assert.ok(shown.includes('Iraq') && shown.includes('Oman'), shown.slice(0, 12).join('|'))
  assert.ok(!shown.some((t) => /^[\d,]{7,}$/.test(t)), 'exact cell beside compact cells')
  assert.ok(shown.some((t) => /^\d\.\dM$/.test(t)))
  const delays = [...svg.matchAll(/class="fade" style="animation-delay:(\d+)ms"/g)]
    .map((m) => Number(m[1]))
  assert.ok(delays.length > 20 && Math.max(...delays) <= 500)
  assert.ok(new Set(delays).size > 5, 'diagonal delays vary by row+col')
})

test('donut SVG legend shows every category, share uses grand total', () => {
  const d = chartData(DONUT)
  const svg = renderAnimated('pie', d, { width: 279, height: 292, title: null, design: 'Donut' })
  assert.equal([...svg.matchAll(/data-legend-label=/g)].length, 8)
  assert.ok(!/\+\d+ more/.test(svg))
  assert.ok(texts(svg).some((t) => t.includes('Snacks &amp; Confectionery')))
  // Distinct-count style: grouped slices sum past the grand total.
  const distinct = renderAnimated('pie', d,
    { width: 279, height: 292, title: null, design: 'Donut', totals: [{ name: 'QTY', value: 7062116 }] })
  assert.ok(texts(distinct).some((t) => t.includes('40.3%')))
  assert.ok(svg.includes('data-hole='))
})

test('island hover geometry mirrors bottom/side legend layout', () => {
  const d = chartData(DONUT)
  const pts = hoverPoints('pie', d, { design: 'Donut', width: 279, height: 292, title: null })
  const bottom = bottomLegendLayout(279, 292, 8, bottomLegendCols(pts.map((p) => p.label)))
  assert.equal(bottomLegendCols(pts.map((p) => p.label)), 1)
  const cy = (292 - (bottom.size + 6 + bottom.legendHeight)) / 2 + bottom.size / 2
  // Centre hole -> no slice; top of the ring -> largest slice.
  assert.equal(hoverIndexAt('pie', pts, 0.5, cy / 292,
    { design: 'Donut', width: 279, height: 292, title: null, island: true }), null)
  assert.equal(hoverIndexAt('pie', pts, 0.5, (cy - bottom.size / 2 + 14) / 292,
    { design: 'Donut', width: 279, height: 292, title: null, island: true }), 0)
})

test('matrix crosshair slot matches drawn row geometry', () => {
  const slot = plotSlotGeometry('matrix', 0, 10, { width: 379, height: 298, title: null })
  assert.ok(slot)
  assert.ok(slot.top > 18 && slot.height > 10)
})

test('centre count is a raw-value count, no NumberFlow unit flip', () => {
  const flow = src('../src/bklit/bklit-src/charts/chart-stat-flow.tsx')
  assert.ok(!flow.includes('<NumberFlow'))
  assert.ok(flow.includes('shownRef'))
  const groupB = src('../src/bklit/bklit-group-b.tsx')
  assert.ok(groupB.includes('maxValue: shareTotal'))
  assert.ok(groupB.includes('totalValue={realRows ? d.totals?.[0]'))
  assert.ok(groupB.includes('bottomLegendLayout(w, h'))
  const ring = src('../src/bklit/bklit-src/charts/ring-center.tsx')
  assert.ok(ring.includes('grandTotal ?? totalValue'))
})

test('animated visual: inline delay, filter suppress, row band, label fit', () => {
  const av = src('../src/components/AnimatedVisual.svelte')
  assert.ok(av.includes('inlineDelay(el'))
  assert.ok(av.includes('playMorph(host, prevBoxes, true)'))
  assert.ok(av.includes("? '0.12'"))
  assert.ok(av.includes('centerLabel.dataset.hole'))
  assert.ok(av.includes("el.classList.contains('pie-center') ? centreShown"))
  assert.ok(av.includes('450, el.dataset.text'))
})
