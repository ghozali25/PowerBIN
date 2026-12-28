import assert from 'node:assert/strict'
import test from 'node:test'
import {
  chartData,
  formatSeriesValue,
  hoverPoints,
  renderAnimated,
  splitTooltipSeries,
} from '../src/lib/animated.ts'
import {
  axisLabelIndices,
  horizontalBarRows,
  uniformLabelOrientation,
  yAxisLabelFont,
  yAxisLabelIndices,
} from '../src/lib/chartLayout.ts'

// Round 14 area A: animated bar chart. A Margin bound to the
// Tooltips well drew as a second bar series; the category axis
// labelled only alternate months (Apr/May/Jul missing) however wide
// the card; long axis names truncated at a fixed 20 chars; value
// labels alternated horizontal/vertical per bar; the Margin tooltip
// row read the raw 0.12 decimal instead of +12.3%.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const monthCsv = 'Month,Revenue,Margin\n' + MONTHS
  .map((m, i) => `${m},${100000 + i * 10000},${(0.1 + i * 0.01).toFixed(2)}`).join('\n')
const fields = [
  { displayName: 'Month', field: 'Month', role: 'Category', kind: 'column' },
  { displayName: 'Revenue', field: 'Revenue', role: 'Y', kind: 'measure' },
  { displayName: 'Margin', field: 'Margin', role: 'Tooltips', kind: 'measure' },
]

test('Tooltips-well field is not a drawn series, but stays in hover rows', () => {
  const data = splitTooltipSeries(chartData(monthCsv), fields)
  assert.deepEqual(data.series.map((s) => s.name), ['Revenue'])
  assert.deepEqual(data.tooltipSeries?.map((s) => s.name), ['Margin'])
  const svg = renderAnimated('bar', data, { width: 720, height: 360, title: 'Sales' })
  assert.ok(!svg.includes('>Margin<'), 'no Margin legend/series label')
  assert.equal([...svg.matchAll(/class="bar datum"/g)].length, 12, 'one bar per month')
  const pts = hoverPoints('bar', data, { width: 720, height: 360, formats: { Revenue: '$#,0', Margin: null } })
  assert.deepEqual(pts[0].rows.map((r) => r.name), ['Revenue', 'Margin'])
  assert.equal(pts[0].rows[1].value, '+10.0%', 'tooltip Margin row is a percent')
})

test('a field bound to both Y and Tooltips stays drawn', () => {
  const both = [...fields, { displayName: 'Margin', field: 'Margin', role: 'Y', kind: 'measure' }]
  const data = splitTooltipSeries(chartData(monthCsv), both)
  assert.deepEqual(data.series.map((s) => s.name), ['Revenue', 'Margin'])
  assert.equal(data.tooltipSeries, undefined)
})

test('axis label indices: all 12 months on a wide card, even thinning only when dense', () => {
  assert.deepEqual(axisLabelIndices(12, 660, 28), MONTHS.map((_, i) => i))
  assert.deepEqual(axisLabelIndices(12, 660, 25), MONTHS.map((_, i) => i))
  const dense = axisLabelIndices(60, 600, 28)
  assert.ok(dense.length < 60 && dense[0] === 0)
  assert.equal(dense[dense.length - 1], 59, 'last category kept')
  assert.deepEqual(axisLabelIndices(1, 600, 28), [0])
  assert.deepEqual(axisLabelIndices(0, 600, 28), [])
})

test('SVG bar: every month labelled on the category axis (Apr, May, Jul included)', () => {
  const data = splitTooltipSeries(chartData(monthCsv), fields)
  const svg = renderAnimated('bar', data, { width: 720, height: 360, title: 'Sales' })
  for (const m of MONTHS) assert.ok(svg.includes(`>${m}<`), `${m} axis label`)
})

test('value-axis tick labels are whole, never truncated to $210…', () => {
  const data = splitTooltipSeries(chartData(monthCsv), fields)
  const svg = renderAnimated('bar', data,
    { width: 720, height: 360, title: 'Sales', formats: { Revenue: '$#,0' } })
  assert.ok(svg.includes('>$210.0K<'), 'top tick whole')
  assert.ok(!svg.includes('$210…'), 'no truncated tick')
})

test('SVG horizontal bar: all 12 months on the y axis of a 300px card', () => {
  const data = splitTooltipSeries(chartData(monthCsv), fields)
  const svg = renderAnimated('bar', data, { width: 720, height: 300, title: 'Sales', design: 'Horizontal' })
  for (const m of MONTHS) assert.ok(svg.includes(`>${m}<`), `${m} y-axis label`)
  assert.ok(!svg.includes('more</text>'), 'no +N more note hiding months')
  assert.deepEqual(horizontalBarRows(12, 236), { shown: 12, rowHeight: 236 / 12 })
  assert.ok(horizontalBarRows(40, 236).shown < 40, 'truly dense still caps')
})

test('y-axis label indices: snug bands keep every label, showAll honoured', () => {
  assert.equal(yAxisLabelIndices(12, 11, 12).length, 12)
  assert.equal(yAxisLabelIndices(12, 9, 12).length, 12)
  assert.equal(yAxisLabelIndices(12, 6, 12, true).length, 12, 'showAllLabels honoured')
  assert.ok(yAxisLabelIndices(30, 5, 20).length < 30, 'tiny bands still thin')
  assert.equal(yAxisLabelFont(20), 11)
  assert.equal(yAxisLabelFont(9), 8)
})

test('long category names rotate whole instead of truncating at 20 chars', () => {
  const names = ['North America Retail Stores', 'South America Retail Stores',
    'Europe Middle East Wholesale', 'Asia Pacific Retail Stores',
    'Latin America Wholesale Group', 'Oceania Retail Stores Group']
  const csv = 'Category,Revenue\n' + names.map((n, i) => `${n},${50000 + i * 7000}`).join('\n')
  const svg = renderAnimated('bar', chartData(csv), { width: 560, height: 380, title: 'Sales' })
  for (const n of names) assert.ok(svg.includes(`>${n}<`), `full label: ${n}`)
  assert.ok(!svg.includes('…</text>'), 'no truncated axis label')
})

test('value labels: one orientation per chart, never alternating', () => {
  assert.equal(uniformLabelOrientation([true, true, false]), 'horizontal')
  assert.equal(uniformLabelOrientation([true, false, false]), 'vertical')
  assert.equal(uniformLabelOrientation([]), 'horizontal')
  // Grouped Revenue+Target over 12 months: slots are narrow, every
  // label rotates — or none does. Mixed is the bug.
  const csv = 'Month,Revenue,Target\n' + MONTHS
    .map((m, i) => `${m},${100000 + i * 9000},${95000 + i * 8000}`).join('\n')
  const svg = renderAnimated('bar', chartData(csv), { width: 640, height: 360, title: 'Sales' })
  const labels = [...svg.matchAll(/class="bar-label[^>]*>/g)].map((m) => m[0])
  assert.ok(labels.length > 0, 'value labels drawn')
  const rotated = labels.filter((l) => l.includes('rotate(-90')).length
  assert.ok(rotated === 0 || rotated === labels.length,
    `uniform orientation: ${rotated}/${labels.length} rotated`)
})

test('Margin format: percent everywhere, never the raw decimal', () => {
  assert.equal(formatSeriesValue('Margin', 0.123456, null), '+12.3%')
  assert.equal(formatSeriesValue('Margin', 0.123456, '#,##0.00'), '+12.3%')
  assert.equal(formatSeriesValue('Margin %', -0.05, null), '-5.0%')
  assert.equal(formatSeriesValue('Margin', 0.123456, '0.00%'), '12.35%', 'author % format wins')
  assert.equal(formatSeriesValue('Margin', 12000, '$#,0'), '$12.0K', 'currency margin untouched')
  assert.equal(formatSeriesValue('Revenue', 0.123456, null), '0.12', 'non-percent measure unchanged')
  // Table preview row: Margin cell is a percent, not 0.12.
  const table = renderAnimated('table', chartData(monthCsv),
    { width: 560, height: 360, title: 'Sales', formats: { Revenue: '$#,0', Margin: null } })
  assert.ok(table.includes('+10.0%'), 'table Margin cell percent')
  assert.ok(!table.includes('>0.10<'), 'no raw decimal cell')
})
