import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  alignTotals, chartData, countUpText, matrixPivot, renderAnimated,
} from '../src/lib/animated.ts'

// Round 23 area B audit (viewer): matrix diagonal axis scrambles,
// donut centre counting the grouped distinct-count sum, map header
// totals duplicated across Count/Distinct count, centre count-up
// pinned on the way down and flashing decimals for integer counts.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const texts = (svg: string) =>
  [...svg.matchAll(/<text[^>]*>(?:<title>[^<]*<\/title>)?([^<]*)<\/text>/g)].map((m) => m[1])
const pivot = (csv: string) => {
  const p = matrixPivot(chartData(csv))
  assert.ok(p)
  return p
}

test('matrix axes: numeric months, quarters, Mon-YY and dates order chronologically', () => {
  // Engine text order for a numeric Month dimension: 1, 10, 11, 12, 2…
  assert.deepEqual(pivot(
    'Category,Month,Count\nA,10,1\nA,2,2\nA,1,3\nA,12,4\n'
    + 'B,10,5\nB,2,6\nB,1,7\nB,12,8\n').cols,
  ['1', '2', '10', '12'])
  assert.deepEqual(pivot(
    'Category,Quarter,Count\nA,2025 Q2,1\nA,2024 Q4,2\nA,2025 Q1,3\n'
    + 'B,2025 Q2,4\nB,2024 Q4,5\nB,2025 Q1,6\n').cols,
  ['2024 Q4', '2025 Q1', '2025 Q2'])
  assert.deepEqual(pivot(
    'Category,Month,Count\nA,Nov-25,1\nA,Jan-26,2\nA,Dec-25,3\n'
    + 'B,Nov-25,4\nB,Jan-26,5\nB,Dec-25,6\n').cols,
  ['Nov-25', 'Dec-25', 'Jan-26'])
  // Day counts: 2025-11-02 before 2025-11-15.
  assert.deepEqual(pivot(
    'Category,Date,Count\nA,2025-11-15,1\nA,2025-01-03,2\nA,2025-11-02,3\n'
    + 'B,2025-11-15,4\nB,2025-01-03,5\nB,2025-11-02,6\n').cols,
  ['2025-01-03', '2025-11-02', '2025-11-15'])
})

test('matrix row axis: month-token categories keep engine order', () => {
  // "May Special" is a product, not May: the loose month-token sort
  // reordered rows January/March/May against the editor matrix.
  const p = pivot(
    'Product,Month,Count\nMay Special,Jan,1\nJanuary Sale,Jan,2\nMarch Promo,Jan,3\n'
    + 'May Special,Feb,4\nJanuary Sale,Feb,5\nMarch Promo,Feb,6\n')
  assert.deepEqual(p.rows, ['May Special', 'January Sale', 'March Promo'])
  assert.deepEqual(p.cols, ['Jan', 'Feb'])
})

test('alignTotals consumes each total once (Count vs Distinct count)', () => {
  // Both series strip to "Invoice Number"; each takes its own
  // engine total in order, never the first one twice.
  assert.deepEqual(
    alignTotals(['Count of Invoice Number', 'Distinct count of Invoice Number'],
      [{ name: 'Invoice Number', value: 826 },
       { name: 'Invoice Number', value: 640 }]),
    [826, 640])
  // One total for two same-field series: the second falls back to
  // its grouped sum (null), not a duplicate of the first total.
  assert.deepEqual(
    alignTotals(['Sum of Amount', 'Average of Amount'],
      [{ name: 'Amount', value: 1000 }]),
    [1000, null])
  // Exact names still win over stripped matches.
  assert.deepEqual(
    alignTotals(['Count of Invoice Number', 'Invoice Number'],
      [{ name: 'Invoice Number', value: 640 },
       { name: 'Count of Invoice Number', value: 826 }]),
    [826, 640])
})

test('donut centre and map list count the grand total, not grouped sum', () => {
  const data = chartData('Category,Count of Invoice\nIRQ,411\nUSA,415\n')
  data.totals = [640]
  const donut = texts(renderAnimated('pie', data,
    { width: 338, height: 220, title: null, design: 'Donut' }))
  assert.ok(donut.includes('640'), `donut centre grand total: ${donut}`)
  assert.ok(!donut.includes('826'), 'grouped sum not the centre')
  const map = texts(renderAnimated('choropleth',
    { ...chartData('Category,Count of Invoice\nAlpha,411\nBeta,415\n'), totals: [640] },
    { width: 338, height: 220, title: null }))
  assert.ok(map.includes('640'), `map header grand total: ${map}`)
  assert.ok(map.some((t) => t.includes('64.2%')),
    `map share of grand total: ${map}`)
  // Island donut: PieCenter rest value is the payload grand total.
  const groupB = src('../src/bklit/bklit-group-b.tsx')
  assert.ok(groupB.includes('totalValue={realRows ? d.totals?.[0] ?? undefined : undefined}'))
  const visual = src('../src/components/AnimatedVisual.svelte')
  assert.ok(visual.includes('data.totals = alignTotals(data.series.map((sr) => sr.name), r.value.totals)'),
    'SVG fallback carries grand totals too')
})

test('count-up counts down to a slice and keeps integer counts whole', () => {
  // Hover: total 640 -> slice 411 passes through intermediate values
  // (the 0-clamp pinned every frame at 411).
  assert.equal(countUpText(520, 411, '', 640), '520')
  assert.equal(countUpText(700, 411, '', 640), '640', 'clamped at the start')
  assert.equal(countUpText(300, 411, '', 640), '411', 'clamped at the target')
  // Integer count target, no decimal format: no 0.4 / 12.34 frames.
  assert.equal(countUpText(0.4, 640, ''), '0')
  assert.equal(countUpText(12.34, 640, '#,0'), '12')
  // Decimal formats keep their decimals.
  assert.equal(countUpText(12.34, 640.5, '#,0.00'), '12.34')
  const visual = src('../src/components/AnimatedVisual.svelte')
  assert.ok(visual.includes('countUpText(v, target, fmt, from)'),
    'centre animation passes its start value')
})
