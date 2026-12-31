import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import {
  chartData, hoverPoints, matrixDiagonalHeader, renderAnimated, tableHasTotalRow,
} from '../src/lib/animated.ts'

// Round 28 slice B: a matrix with Row subtotals off still drew its
// Total row in the Animated renderer (mobile/viewer + editor
// Animated pick) — the fidelity editor honoured the switch, the
// summarized CSV carries no total row, and the drawn pivot invented
// one without ever seeing the Format objects. Same for Column
// subtotals (Total column) and the table Totals switch. The flags
// now ride export.visualData (totalsVisibility) into render, hover
// and crosshair geometry.

const pivotCsv = 'Category,Year,Sales\n'
  + 'A,2023,100000\nA,2024,200000\nB,2023,50000\nB,2024,80000\n'
  + 'C,2023,10000\nC,2024,30000\n'
// Row totals 300k/130k/40k, column totals 160k/310k, grand 470k.
const totalLabels = (svg: string) => [...svg.matchAll(/>Total<\/text>/g)].length
// Desktop card and stacked mobile card widths.
const sizes = [[560, 420], [340, 300]] as const

test('matrix Row subtotals off: no Total row, Total column stays', () => {
  for (const [w, h] of sizes) {
    const svg = renderAnimated('matrix', chartData(pivotCsv), {
      width: w, height: h, title: null,
      totalsVisibility: { rowSubtotals: false },
    })
    assert.equal(totalLabels(svg), 1, `${w}x${h} only the Total column header`)
    for (const t of ['300,000', '130,000', '40,000'])
      assert.ok(svg.includes(`>${t}</text>`), `${w}x${h} row total ${t} kept`)
    for (const t of ['160,000', '310,000', '470,000'])
      assert.ok(!svg.includes(`>${t}</text>`), `${w}x${h} column/grand total ${t} gone`)
    assert.ok(!svg.includes('more rows'), `${w}x${h} nothing dropped`)
  }
  const data = chartData(pivotCsv)
  assert.equal(tableHasTotalRow('matrix', data, null, { rowSubtotals: false }), false)
  const pts = hoverPoints('matrix', data, {
    width: 340, height: 300, title: null,
    totals: [{ name: 'Sales', value: 470000 }],
    totalsVisibility: { rowSubtotals: false },
  })
  assert.equal(pts.length, 3, 'no grand-total a11y point')
  assert.ok(pts.every((p) => p.label !== 'Total'))
  assert.deepEqual(pts[0].rows.map((r) => r.name), ['Year 2023', 'Year 2024', 'Total'],
    'row hover still names its Total column value')
})

test('matrix Column subtotals off: no Total column, Total row stays', () => {
  for (const [w, h] of sizes) {
    const svg = renderAnimated('matrix', chartData(pivotCsv), {
      width: w, height: h, title: null,
      totalsVisibility: { columnSubtotals: false },
    })
    assert.equal(totalLabels(svg), 1, `${w}x${h} only the Total row label`)
    for (const t of ['160,000', '310,000'])
      assert.ok(svg.includes(`>${t}</text>`), `${w}x${h} column total ${t} kept`)
    for (const t of ['300,000', '130,000', '40,000', '470,000'])
      assert.ok(!svg.includes(`>${t}</text>`), `${w}x${h} row/grand total ${t} gone`)
  }
  const pts = hoverPoints('matrix', chartData(pivotCsv), {
    width: 340, height: 300, title: null,
    totals: [{ name: 'Sales', value: 470000 }],
    totalsVisibility: { columnSubtotals: false },
  })
  assert.deepEqual(pts[0].rows.map((r) => r.name), ['Year 2023', 'Year 2024'],
    'row hover drops the Total column value')
  assert.equal(pts[pts.length - 1].label, 'Total', 'grand-total point kept')
})

test('matrix both subtotals off: no Total anywhere; defaults keep both', () => {
  const off = renderAnimated('matrix', chartData(pivotCsv), {
    width: 340, height: 300, title: null,
    totalsVisibility: { rowSubtotals: false, columnSubtotals: false },
  })
  assert.equal(totalLabels(off), 0)
  const on = renderAnimated('matrix', chartData(pivotCsv), {
    width: 340, height: 300, title: null,
    totalsVisibility: { rowSubtotals: true, columnSubtotals: true, tableTotals: true },
  })
  assert.equal(totalLabels(on), 2, 'explicit on = header + row label')
  assert.ok(on.includes('>470,000</text>'), 'grand total kept')
})

test('table Totals off: no total row or a11y point; on keeps both', () => {
  const csv = 'Category,Sales\nA,100000\nB,50000\nC,10000\n'
  const totals = [{ name: 'Sales', value: 160000 }]
  for (const [w, h] of sizes) {
    const off = renderAnimated('table', chartData(csv), {
      width: w, height: h, title: null, totals,
      totalsVisibility: { tableTotals: false },
    })
    assert.equal(totalLabels(off), 0, `${w}x${h} no Total label`)
    assert.ok(!off.includes('>160,000</text>'), `${w}x${h} no grand total`)
  }
  assert.equal(tableHasTotalRow('table', chartData(csv), totals, { tableTotals: false }), false)
  assert.equal(tableHasTotalRow('table', chartData(csv), totals), true)
  const pts = hoverPoints('table', chartData(csv), {
    width: 340, height: 300, title: null, totals,
    totalsVisibility: { tableTotals: false },
  })
  assert.equal(pts.length, 3)
  assert.ok(pts.every((p) => p.label !== 'Total'))
})

test('flat matrix total row follows Row subtotals, not table Totals', () => {
  const csv = 'Category,Sales\nA,100000\nB,50000\nC,10000\n'
  const totals = [{ name: 'Sales', value: 160000 }]
  const off = renderAnimated('matrix', chartData(csv), {
    width: 340, height: 300, title: null, totals,
    totalsVisibility: { rowSubtotals: false },
  })
  assert.equal(totalLabels(off), 0)
  assert.ok(!off.includes('>160,000</text>'))
  const tableOffOnly = renderAnimated('matrix', chartData(csv), {
    width: 340, height: 300, title: null, totals,
    totalsVisibility: { tableTotals: false },
  })
  assert.ok(tableOffOnly.includes('>160,000</text>'),
    'table switch does not hide a matrix total row')
  assert.equal(tableHasTotalRow('matrix', chartData(csv), totals, { rowSubtotals: false }), false)
  const pts = hoverPoints('matrix', chartData(csv), {
    width: 340, height: 300, title: null, totals,
    totalsVisibility: { rowSubtotals: false },
  })
  assert.equal(pts.length, 3)
})

test('dense matrix footer stops counting a switched-off total row', () => {
  let csv = 'Category,Year,Sales\n'
  for (let i = 0; i < 40; i++) for (const y of [2022, 2023, 2024]) csv += `Cat${i},${y},${1000 + i}\n`
  const svg = renderAnimated('matrix', chartData(csv), {
    width: 215, height: 140, title: null,
    totalsVisibility: { rowSubtotals: false },
  })
  const shownBody = [...svg.matchAll(/class="fade datum"/g)].length
  const footer = svg.match(/\+(\d+) more rows/)
  assert.ok(footer, 'footer drawn')
  assert.equal(shownBody + Number(footer[1]), 40, '40 body rows, no phantom total row')
})

test('diagonal header geometry uses the switched-off shape', () => {
  const dests = ['IRQ', 'USA', 'ARE', 'SAU', 'KWT', 'QAT', 'OMN', 'EGY', 'JOR', 'LBN']
  const countries = ['Egypt', 'Iraq', 'Jordan', 'Kuwait', 'Lebanon', 'Oman',
    'Qatar', 'Saudi Arabia', 'United Arab Emirates', 'United States']
  let csv = 'Dest,Country,Price\n'
  dests.forEach((d, i) => countries.forEach((c, j) => {
    if ((i + j) % 3 !== 0) csv += `${d},${c},${Math.round(2000000 / (1 + Math.abs(i - j)) * (1 + j / 10))}\n`
  }))
  const data = chartData(csv)
  const on = matrixDiagonalHeader(data, 320, 200, 10)
  const off = matrixDiagonalHeader(data, 320, 200, 10, { columnSubtotals: false })
  assert.ok(on && off, 'diagonal both ways')
  const svg = renderAnimated('matrix', data, {
    width: 320, height: 200, title: null,
    totalsVisibility: { rowSubtotals: false, columnSubtotals: false },
  })
  assert.equal(totalLabels(svg), 0)
  assert.ok(svg.includes('data-diagonal-header'), 'diagonal headers kept')
  assert.ok(!svg.includes('more rows'), 'no dropped total row in footer')
})

test('non-additive pivot: Row subtotals off also drops the grand hover point', () => {
  const csv = 'Year,Month,Sales YoY %\n2024,Jan,0.10\n2024,Feb,0.20\n2025,Jan,0.30\n2025,Feb,0.40'
  const totals = [{ name: 'Sales YoY %', value: 0.25 }]
  const on = hoverPoints('matrix', chartData(csv), {
    width: 600, height: 360, title: null, totals,
  })
  assert.equal(on[on.length - 1].label, 'Total', 'engine grand point when on')
  const off = hoverPoints('matrix', chartData(csv), {
    width: 600, height: 360, title: null, totals,
    totalsVisibility: { rowSubtotals: false },
  })
  assert.ok(off.every((p) => p.label !== 'Total'), 'no Total point when off')
})

test('flags ride export.visualData into render, hover and crosshair', () => {
  const backend = readFileSync(new URL('../src/lib/backend.ts', import.meta.url), 'utf8')
  assert.ok(backend.includes('totalsVisibility: r.totalsVisibility'),
    'backend maps the ops field')
  const visual = readFileSync(
    new URL('../src/components/AnimatedVisual.svelte', import.meta.url), 'utf8')
  assert.ok(visual.includes('totalsVisibility: r.value.totalsVisibility'),
    'render + hover receive the flags')
  assert.ok(visual.includes('dataCache?.totalsVisibility'),
    'crosshair geometry receives the flags')
  assert.ok(visual.includes('totalsVisibility: dataCache.totalsVisibility'),
    'style-only redraw keeps the flags')
})
