import assert from 'node:assert/strict'
import test from 'node:test'
import {
  chartData, hoverPoints, matrixPivotTotals, plotSlotGeometry,
  renderAnimated, tableColumnLayout, tableHasTotalRow,
} from '../src/lib/animated.ts'
import { tableGeometry, tableRows } from '../src/lib/chartLayout.ts'

// Round 27 slice A: matrix heat/data-bar cells stretched to fill the
// card (3 rows in a tall card = 122px heat squares, full-row data
// bars, 324px columns on a wide card) and pivot totals never drawn
// (row/column/grand totals missing in editor and view; a dropped
// total row was silent in the footer count).

const pivotCsv = 'Category,Year,Sales\n'
  + 'A,2023,100000\nA,2024,200000\nB,2023,50000\nB,2024,80000\n'
  + 'C,2023,10000\nC,2024,30000\n'
const rects = (svg: string) =>
  [...svg.matchAll(/<rect[^>]*x="([\d.-]+)" y="([\d.-]+)" width="([\d.-]+)" height="([\d.-]+)"/g)]
    .map((m) => ({ x: Number(m[1]), y: Number(m[2]), w: Number(m[3]), h: Number(m[4]) }))

test('few-row matrix: heat cells stay row bands, totals drawn editor and view', () => {
  for (const [w, h] of [[560, 420], [379, 250]] as const) {
    const svg = renderAnimated('matrix', chartData(pivotCsv), { width: w, height: h, title: null })
    const rs = rects(svg)
    // No huge square: every rect is a header/row band (<=21px tall),
    // heat/total cells no wider than the numeric column cap.
    assert.ok(rs.every((r) => r.h <= 21.01), `${w}x${h} rect heights ${rs.map((r) => r.h.toFixed(0)).join(',')}`)
    assert.ok(rs.filter((r) => r.x > 100).every((r) => r.w <= 132.01), `${w}x${h} cell widths capped`)
    // Row totals, column totals and grand total, whole and inside.
    for (const t of ['300,000', '130,000', '40,000', '160,000', '310,000', '470,000'])
      assert.ok(svg.includes(`>${t}</text>`), `${w}x${h} total ${t} drawn`)
    assert.equal([...svg.matchAll(/>Total<\/text>/g)].length, 2, 'Total header + Total row label')
    assert.ok(!svg.includes('more rows'), 'nothing dropped')
    assert.ok(rs.every((r) => r.y + r.h <= h && r.x + r.w <= w), 'rects inside card')
  }
})

test('wide flat matrix/table: columns auto-size, data bar stays a band', () => {
  const csv = 'Category,Sales\nA,100000\nB,50000\nC,10000\nD,80000\n'
  const matrix = renderAnimated('matrix', chartData(csv), { width: 900, height: 420, title: null })
  const heat = rects(matrix).filter((r) => r.h > 10 && r.x > 100)
  assert.ok(heat.length >= 4 && heat.every((r) => r.w <= 132.01 && r.h <= 21.01),
    `heat cells ${heat.map((r) => `${r.w.toFixed(0)}x${r.h.toFixed(0)}`).join(' ')}`)
  const table = renderAnimated('table', chartData(csv), {
    width: 560, height: 420, title: null, totals: [{ name: 'Sales', value: 240000 }],
  })
  const bars = rects(table)
  assert.ok(bars.every((r) => r.h <= 21.01), 'data bars/total band capped')
  assert.ok(bars.every((r) => r.x + r.w <= 380), 'bands end at content width, not card edge')
  assert.ok(table.includes('>240,000</text>'), 'table grand total drawn')
  // Column layout itself: capped, content width is the column sum.
  const layout = tableColumnLayout(['Category', 'Sales'], [['A', '100000']], [false, true], 900)
  assert.ok(layout.colW[0] <= 220 && layout.colW[1] <= 132, JSON.stringify(layout.colW))
  assert.ok(Math.abs(layout.contentWidth - layout.colW.reduce((a, b) => a + b, 0)) < 0.01)
})

test('row geometry caps stretch but never drops a fitting row', () => {
  assert.equal(tableGeometry(3, 420, 30).rowHeight, 24)
  assert.equal(tableGeometry(3, 420, 30).shown, 3)
  assert.deepEqual(tableRows(3, 400, 16, 12, 24), { shown: 3, rowHeight: 24 })
  // Dense compression unchanged: every row that fit still fits.
  assert.equal(tableGeometry(10, 132, 10).shown, 10)
  assert.equal(tableGeometry(10, 87, 10).shown, 10)
  assert.ok(tableGeometry(40, 200, 30).shown < 40, 'dense still footers')
})

test('10x10 pivot: diagonal headers, compact totals, total row inside card', () => {
  const dests = ['IRQ', 'USA', 'ARE', 'SAU', 'KWT', 'QAT', 'OMN', 'EGY', 'JOR', 'LBN']
  const countries = ['Egypt', 'Iraq', 'Jordan', 'Kuwait', 'Lebanon', 'Oman',
    'Qatar', 'Saudi Arabia', 'United Arab Emirates', 'United States']
  let csv = 'Dest,Country,Price\n'
  dests.forEach((d, i) => countries.forEach((c, j) => {
    if ((i + j) % 3 !== 0) csv += `${d},${c},${Math.round(2000000 / (1 + Math.abs(i - j)) * (1 + j / 10))}\n`
  }))
  for (const [w, h] of [[560, 280], [320, 200]] as const) {
    const svg = renderAnimated('matrix', chartData(csv), { width: w, height: h, title: null })
    for (const d of dests) assert.ok(svg.includes(`>${d}</text>`), `${w}x${h} ${d} row`)
    assert.ok(svg.includes('data-diagonal-header'), 'diagonal headers kept')
    assert.ok(!svg.includes('more rows'), `${w}x${h} total row not dropped`)
    // Totals share the body compact unit, never exact beside compact.
    assert.ok(!/>\d,\d{3},\d{3}</.test(svg.replace(/<title>[^<]*<\/title>/g, '')), `${w}x${h} no exact total beside compact cells (title keeps exact)`)
    assert.ok(rects(svg).every((r) => r.y + r.h <= h + 0.01), 'total row inside card')
  }
})

test('dense matrix footer counts hidden body rows, total pinned drawn', () => {
  // Round 29b supersedes the dropped-total footer: the Total row
  // pins above the footer, so "+N more" counts body rows only.
  let csv = 'Category,Year,Sales\n'
  for (let i = 0; i < 40; i++) for (const y of [2022, 2023, 2024]) csv += `Cat${i},${y},${1000 + i}\n`
  const svg = renderAnimated('matrix', chartData(csv), { width: 215, height: 140, title: null })
  const shownBody = [...svg.matchAll(/class="fade datum"/g)].length
  const footer = svg.match(/\+(\d+) more rows/)
  assert.ok(footer, 'footer drawn')
  assert.equal(shownBody + Number(footer[1]), 40, '40 body rows accounted')
  assert.ok(svg.includes('data-pinned-total="1"'), 'total row pinned, not dropped')
  assert.ok(svg.includes('>Total</text>'), 'Total label drawn')
})

test('non-additive pivot measure draws no fabricated totals', () => {
  const csv = 'Category,Year,Margin %\nA,2023,10\nA,2024,20\nB,2023,30\nB,2024,40\n'
  assert.equal(matrixPivotTotals(chartData(csv)), false)
  const svg = renderAnimated('matrix', chartData(csv), { width: 560, height: 300, title: null })
  assert.ok(!svg.includes('>Total</text>'), 'no summed percent total')
  assert.equal(tableHasTotalRow('matrix', chartData(csv)), false)
  assert.equal(tableHasTotalRow('matrix', chartData(pivotCsv)), true)
})

test('flat matrix gains the backend total row like the table', () => {
  const csv = 'Category,Sales\nA,100000\nB,50000\nC,10000\n'
  const svg = renderAnimated('matrix', chartData(csv), {
    width: 460, height: 300, title: null, totals: [{ name: 'Sales', value: 160000 }],
  })
  assert.ok(svg.includes('>Total</text>') && svg.includes('>160,000</text>'), 'flat matrix total row')
  const pts = hoverPoints('matrix', chartData(csv), {
    width: 460, height: 300, title: null, totals: [{ name: 'Sales', value: 160000 }],
  })
  // r27c: body rows plus the grand-total a11y point (engine total).
  assert.equal(pts.length, 4, 'hover points are body rows + total')
  assert.equal(pts[3].label, 'Total')
})

test('pivot hover names the row total; crosshair counts the total row', () => {
  const data = chartData(pivotCsv)
  const pts = hoverPoints('matrix', data, { width: 379, height: 250, title: null })
  assert.equal(pts.length, 3)
  assert.deepEqual(pts[0].rows.map((r) => r.name), ['Year 2023', 'Year 2024', 'Total']) // r27c qualifies column members
  assert.equal(pts[0].rows[2].value, '300.0K')
  // Cross-filter identity unchanged: first row is source row 0.
  assert.equal(pts[0].index, 0)
  const geo = tableGeometry(4, 250, 10)
  const slot = plotSlotGeometry('matrix', 0, pts.length, {
    width: 379, height: 250, title: null, extraRows: 1,
  })
  assert.ok(slot && Math.abs(slot.height - geo.rowHeight) < 0.01, 'slot height = drawn row height')
  assert.ok(slot && Math.abs(slot.top - geo.rowStart) < 0.01, 'slot top = first row')
})

test('sparkline scalar duplicate column still drops; donut/slicer untouched', () => {
  const csv = 'Category,Sales,Sales\nA,100,100\nB,50,50\nC,10,10\n'
  const svg = renderAnimated('matrix', chartData(csv), { width: 460, height: 300, title: null })
  assert.equal([...svg.matchAll(/<title>Sales<\/title>/g)].length, 1, 'one Sales column')
  const donut = renderAnimated('ring', chartData('Category,Sales\nA,100\nB,50\n'),
    { width: 320, height: 240, title: null })
  assert.ok(donut.includes('150'), 'donut centre total still drawn')
  const slicer = renderAnimated('slicerpanel', chartData('Year\n2023\n2024\n'),
    { width: 200, height: 160, title: 'Year' })
  assert.ok(slicer.includes('2023') && slicer.includes('2024'), 'slicer values still drawn')
})
