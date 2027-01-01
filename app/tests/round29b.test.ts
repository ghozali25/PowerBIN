import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import {
  chartData, hoverPoints, plotSlotGeometry, renderAnimated, tableBodyRowCount,
} from '../src/lib/animated.ts'
import { tableTotalGeometry } from '../src/lib/chartLayout.ts'

// Round 29 slice B: matrix Total row clipped/invisible on mobile AND
// desktop, grand total (1.56T) gone. Root: tableGeometry counted the
// total as one more compressible body row — a dense matrix squeezed
// every row to ~6-9px and parked the Total baseline 1-2px above the
// card edge (clipped by the card), and past the compression floor it
// dropped the Total behind the "+N more rows" footer with a fake
// scrollbar in an SVG that cannot scroll. The total now gets a
// reserved pinned band (readable height + bottom margin / footer),
// body rows compress or drop behind the footer, never the total.
// Round 28 switches still remove it entirely when off.

// 40 categories x 3 years x 13bn = grand total exactly 1.56T.
let denseCsv = 'Category,Year,Sales\n'
for (let i = 0; i < 40; i++)
  for (const y of [2022, 2023, 2024]) denseCsv += `Cat${i},${y},13000000000\n`
const bodyRows = (svg: string) => [...svg.matchAll(/class="fade datum"/g)].length
const pinnedRect = (svg: string) => {
  const m = svg.match(/<rect data-pinned-total="1"[^>]*y="([\d.]+)"[^>]*height="([\d.]+)"/)
  return m ? { y: Number(m[1]), h: Number(m[2]) } : null
}
const totalTextY = (svg: string) => {
  const ys = [...svg.matchAll(/<text[^>]*y="([\d.]+)"[^>]*>(?:<title>[^<]*<\/title>)?Total<\/text>/g)]
    .map((m) => Number(m[1]))
  return ys.length ? Math.max(...ys) : null
}

test('dense matrix desktop+mobile: pinned Total band, grand 1.56T visible', () => {
  for (const [w, h] of [[560, 420], [340, 300], [320, 200]] as const) {
    const svg = renderAnimated('matrix', chartData(denseCsv), {
      width: w, height: h, title: 'Sales by Category',
      totals: [{ name: 'Sales', value: 1560000000000 }],
      totalsVisibility: { rowSubtotals: true, columnSubtotals: true },
    })
    const pin = pinnedRect(svg)
    assert.ok(pin, `${w}x${h} pinned total band drawn`)
    assert.ok(pin.h >= 11, `${w}x${h} total band readable (${pin.h}px)`)
    assert.ok(pin.y + pin.h <= h - 4, `${w}x${h} total band inside card with margin`)
    const ty = totalTextY(svg)
    assert.ok(ty !== null && ty <= h - 8, `${w}x${h} Total baseline ${ty} clear of the edge`)
    assert.ok(svg.includes('>1.6T</text>'), `${w}x${h} grand total drawn whole (compact, exact in title)`)
    assert.ok(svg.includes('<title>1,560,000,000,000</title>'),
      `${w}x${h} exact grand total in title`)
    // Body rows shown + footer-hidden account for all 40; the total
    // is never part of the hidden count.
    const footer = svg.match(/\+(\d+) more rows/)
    assert.equal(bodyRows(svg) + (footer ? Number(footer[1]) : 0), 40,
      `${w}x${h} body rows accounted, total not hidden`)
    if (footer) {
      assert.ok(svg.includes('data-scrollbar-thumb'), `${w}x${h} visible scrollbar thumb`)
      assert.ok(svg.includes('data-scrollbar-track'), `${w}x${h} visible scrollbar track`)
    }
  }
})

test('dense flat table: pinned Total band above the footer', () => {
  let csv = 'Category,Sales\n'
  for (let i = 0; i < 40; i++) csv += `Cat${i},${1000000 + i}\n`
  const svg = renderAnimated('table', chartData(csv), {
    width: 340, height: 260, title: 'Sales',
    totals: [{ name: 'Sales', value: 40000780 }],
  })
  const pin = pinnedRect(svg)
  assert.ok(pin && pin.y + pin.h <= 260 - 14, 'total pinned above footer, inside card')
  assert.ok(svg.includes('>Total</text>'), 'Total label drawn')
  assert.ok(svg.includes('<title>40,000,780</title>'), 'exact grand total kept')
  const footer = svg.match(/\+(\d+) more rows/)
  assert.ok(footer, 'hidden body rows footered')
  assert.equal(bodyRows(svg) + Number(footer[1]), 40, 'body rows accounted')
})

test('totals off (round28): no pinned band, footer counts body only', () => {
  const svg = renderAnimated('matrix', chartData(denseCsv), {
    width: 320, height: 200, title: 'Sales by Category',
    totals: [{ name: 'Sales', value: 1560000000000 }],
    totalsVisibility: { rowSubtotals: false },
  })
  assert.equal(pinnedRect(svg), null, 'no pinned band when Row subtotals off')
  assert.ok(!svg.includes('1.6T'), 'no grand total when off')
  const footer = svg.match(/\+(\d+) more rows/)
  assert.ok(footer)
  assert.equal(bodyRows(svg) + Number(footer[1]), 40, '40 body rows, no phantom total')
})

test('comfortable matrix unchanged: total after body, no pin, no footer', () => {
  const csv = 'Category,Year,Sales\n'
    + 'A,2023,100000\nA,2024,200000\nB,2023,50000\nB,2024,80000\n'
    + 'C,2023,10000\nC,2024,30000\n'
  const svg = renderAnimated('matrix', chartData(csv), {
    width: 560, height: 420, title: null,
  })
  assert.equal(pinnedRect(svg), null)
  assert.ok(!svg.includes('more rows'))
  assert.ok(svg.includes('>470,000</text>'), 'grand total drawn')
  const geo = tableTotalGeometry(3, true, 420, 10)
  assert.equal(geo.pinned, false)
  assert.equal(geo.bodyShown, 3)
  assert.equal(geo.hiddenRows, 0)
})

test('geometry sweep: total band always inside, rows always accounted', () => {
  for (const h of [90, 120, 160, 200, 260, 300, 420])
    for (const body of [2, 5, 10, 18, 25, 40, 80])
      for (const diag of [undefined, 44] as const) {
        const geo = tableTotalGeometry(body, true, h, 30, diag)
        assert.ok(geo.totalTop !== null, `h${h} body${body} total placed`)
        assert.ok(geo.totalTop + geo.totalHeight <= h - 4,
          `h${h} body${body} diag${diag} total bottom ${geo.totalTop + geo.totalHeight} <= ${h - 4}`)
        assert.equal(geo.bodyShown + geo.hiddenRows, body,
          `h${h} body${body} accounted`)
        assert.ok(geo.bodyShown >= 1 || geo.hiddenRows === body)
        if (geo.hiddenRows > 0)
          assert.ok(geo.totalTop + geo.totalHeight <= h - geo.footerHeight + 0.01,
            `h${h} body${body} footer below total, no overlap`)
        // Drawn body rows never run under the pinned band.
        if (geo.bodyShown > 0)
          assert.ok(geo.rowStart + geo.bodyShown * geo.rowHeight <= geo.totalTop + 0.01,
            `h${h} body${body} body clear of total band`)
      }
  const off = tableTotalGeometry(40, false, 200, 30)
  assert.equal(off.totalTop, null)
  assert.equal(off.bodyShown + off.hiddenRows, 40)
})

test('hover + crosshair follow the pinned total, off removes the point', () => {
  const data = chartData(denseCsv)
  const totals = [{ name: 'Sales', value: 1560000000000 }]
  const pts = hoverPoints('matrix', data, {
    width: 340, height: 300, title: 'Sales by Category', totals,
  })
  const geo = tableTotalGeometry(40, true, 300, 30)
  assert.equal(pts.length, geo.bodyShown + 1, 'drawn body points + total point')
  const last = pts[pts.length - 1]
  assert.equal(last.label, 'Total')
  assert.ok(last.at && Math.abs(last.at.y * 300 - (geo.totalTop! + geo.totalHeight / 2)) < 1,
    'total point centred on the pinned band')
  const slot = plotSlotGeometry('matrix', pts.length - 1, pts.length, {
    width: 340, height: 300, title: 'Sales by Category',
    extraRows: 1, bodyRows: tableBodyRowCount('matrix', data) ?? undefined,
  })
  assert.ok(slot && Math.abs(slot.top - geo.totalTop!) < 0.01, 'crosshair on pinned band')
  assert.ok(slot && slot.top + slot.height <= 300, 'crosshair inside card')
  const off = hoverPoints('matrix', data, {
    width: 340, height: 300, title: 'Sales by Category', totals,
    totalsVisibility: { rowSubtotals: false },
  })
  assert.ok(off.every((p) => p.label !== 'Total'), 'no total point when off')
})

test('flat table hover total point survives dense overflow', () => {
  let csv = 'Category,Sales\n'
  for (let i = 0; i < 40; i++) csv += `Cat${i},${1000000 + i}\n`
  const pts = hoverPoints('table', chartData(csv), {
    width: 340, height: 260, title: 'Sales',
    totals: [{ name: 'Sales', value: 40000780 }],
  })
  assert.equal(pts[pts.length - 1].label, 'Total', 'total point kept when body overflows')
  assert.ok(pts[pts.length - 1].at!.y > 0.8, 'total point at the pinned band')
})

test('crosshair body-row count rides AnimatedVisual', () => {
  const visual = readFileSync(
    new URL('../src/components/AnimatedVisual.svelte', import.meta.url), 'utf8')
  assert.ok(visual.includes('tableBodyRowCount'), 'visual passes body row count')
  assert.ok(visual.includes('bodyRows:'), 'plot slot receives bodyRows')
})
