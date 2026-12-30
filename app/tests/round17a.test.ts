import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { chartData, hoverIndexAt, hoverPoints, legendLayout, renderAnimated } from '../src/lib/animated.ts'
import {
  axisBandHeight, barPlotMargins, donutGeometry, squareLegendLayout,
  tableGeometry, tableTextBaseline,
} from '../src/lib/chartLayout.ts'

// Round 17 area A (chart layout), retest of the round-16 merge:
// 1. Animated bar at fit-to-page height collapsed to a strip: the
//    island reserved a fixed 58-140px rotated-label band + 30px top
//    margin whatever the card height, and the SVG axis band had a
//    46px floor under the title.
// 2. Donut crop: the opaque bottom-legend band painted over the
//    donut's bottom tip, the hover pop crossed into the title, and
//    the island square's 80px floor overflowed fit-shrunken cards.
// 3. Matrix header under compression: header glyphs sat above their
//    band (into the title) and first-row glyphs overlapped it.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

test('bar plot margins compress at fit height, roomy cards unchanged', () => {
  // Fit-to-page card bodies (~110-140px): a real plot survives even
  // with long rotated labels (was 22px, then negative).
  for (const h of [110, 140]) {
    for (const label of [3, 12, 25]) {
      const m = barPlotMargins(h, label)
      assert.ok(m.plotHeight >= 48, `plot ${m.plotHeight} at h=${h} label=${label}`)
      assert.equal(m.top + m.bottom + m.plotHeight, h)
    }
  }
  // 100% card: full label drop reserved, as before.
  assert.deepEqual(barPlotMargins(260, 3), { top: 30, bottom: 58, plotHeight: 172 })
  assert.equal(barPlotMargins(260, 25).bottom, 105)
  // Unmeasured (first paint) keeps the roomy margins.
  assert.equal(barPlotMargins(0, 25).bottom, 105)
  // The island measures its host and uses the helper.
  const group = src('../src/bklit/bklit-group-a.tsx')
  assert.match(group, /barPlotMargins\(Math\.max\(0, hostH - legendH\), longestLabel\)/)
  assert.match(group, /bottom: plotMargins\.bottom/)
})

test('SVG axis band compresses on short cards instead of a plot strip', () => {
  // Titled 110px card: band was floored at 46, plot 28px.
  const band = axisBandHeight(46, 110, 30)
  assert.ok(band < 46 && 110 - 36 - band >= 44, `band ${band}`)
  // Roomy card keeps the full band.
  assert.equal(axisBandHeight(46, 260, 30), 46)
  assert.equal(axisBandHeight(90, 320, 30), 90)
  // Drawn bar at fit height: bars use the compressed band, so the
  // tallest bar is tall, not a strip at the baseline.
  const cats = ['Beverages', 'Dairy Products', 'Frozen Foods', 'Household', 'Personal Care', 'Bakery']
  const csv = 'Category,Sales\n' + cats.map((c, i) => `${c},${900 - i * 100}`).join('\n') + '\n'
  const svg = renderAnimated('bar', chartData(csv), { width: 340, height: 110, title: 'Sales' })
  const heights = [...svg.matchAll(/<path class="bar datum"[^>]* d="([^"]+)"/g)].map((m) => {
    const ys = [...m[1].matchAll(/,([\d.]+)/g)].map((y) => Number(y[1]))
    return Math.max(...ys) - Math.min(...ys)
  })
  assert.ok(heights.length >= 6 && Math.max(...heights) >= 40, `bar heights ${heights}`)
})

test('donut clears its legend band and hover pop on every side', () => {
  const cats = ['Beverages', 'Snacks', 'Dairy Products', 'Frozen Foods', 'Household', 'Personal Care', 'Bakery', 'Produce']
  const csv = 'Category,Sales\n' + cats.map((c, i) => `${c},${900 - i * 80}`).join('\n') + '\n'
  // Bottom legend (tall card): donut bottom above the legend band
  // top (band rect y = h-11-rows*15), with pop room to spare.
  const rows = legendLayout(cats, 420, 260, cats.length).rows
  const geo = donutGeometry(420, 260, 30, rows)
  assert.equal(geo.sideLegend, false)
  assert.ok(geo.cy + geo.R + 8 <= 260 - 11 - rows * 15, `bottom ${geo.cy + geo.R} vs band ${260 - 11 - rows * 15}`)
  const svg = renderAnimated('ring', chartData(csv), { width: 420, height: 260, title: 'Share' })
  const band = svg.match(/<rect x="6" y="([\d.]+)" width="408" height="[\d.]+" rx="6"/)
  assert.ok(band && geo.cy + geo.R < Number(band[1]), 'drawn band below donut')
  for (const c of cats) assert.ok(svg.includes(c), `${c} in legend`)
  // Side legend (fit height): top pop stays below the title zone.
  const side = donutGeometry(248, 89, 10, 0)
  assert.equal(side.sideLegend, true)
  assert.ok(side.cy - side.R - 8 >= 10, `top ${side.cy - side.R}`)
  assert.ok(side.cx - side.R - 8 >= 0, 'left pop inside')
  // Hover uses the same centre: a point on the top slice hovers it.
  const data = chartData(csv)
  const pts = hoverPoints('ring', data, { width: 420, height: 260, title: 'Share' })
  const idx = hoverIndexAt('ring', pts, geo.cx / 420, (geo.cy - geo.R + 4) / 260, { width: 420, height: 260, title: 'Share' })
  assert.equal(idx, 0)
})

test('island square + legend never overflow a fit-shrunken card', () => {
  for (const [w, h] of [[400, 60], [180, 300], [248, 89], [300, 400], [560, 205]] as const) {
    const { size, legendWidth } = squareLegendLayout(w, h, true)
    assert.ok(size <= h, `size ${size} <= h ${h}`)
    assert.ok(size + 6 + legendWidth <= w + 1, `${size}+6+${legendWidth} <= ${w}`)
  }
  assert.deepEqual(squareLegendLayout(400, 300, false), { size: 300, legendWidth: 0 })
  // Bottom-legend branch and the measure gate no longer crop/blank.
  const group = src('../src/bklit/bklit-group-b.tsx')
  assert.match(group, /bottomLegendLayout\(w, h, legendCount \?\? 6, cols\)/)
  assert.match(group, /box\[1\] > 24/)
})

test('matrix header and first row stay inside their bands compressed', () => {
  // Every compression tier: centred baseline, font fits the band.
  for (const [count, h] of [[10, 180], [10, 132], [10, 87], [16, 120], [24, 140]] as const) {
    const geo = tableGeometry(count, h, 30)
    const fs = Math.max(5, Math.min(12, geo.headerHeight - 2))
    const base = tableTextBaseline(32, geo.headerHeight, fs)
    assert.ok(base - fs * 0.72 >= 32 - 0.5, `header glyph top ${base - fs * 0.72} in band at h=${h}`)
    assert.ok(base <= 32 + geo.headerHeight, 'header baseline in band')
    const cellFs = Math.max(5, Math.min(10, geo.rowHeight - 1))
    const cellBase = tableTextBaseline(geo.rowStart, geo.rowHeight, cellFs)
    assert.ok(cellBase - cellFs * 0.72 >= geo.rowStart - 0.5, `first row glyph top ${cellBase - cellFs * 0.72} below header at h=${h}`)
    assert.ok(geo.rowStart >= 32 + geo.headerHeight, 'rows start below header band')
  }
  // Extreme card: the tier whose rows + footer fit wins over the
  // roomiest tier (its first row sat below a 60px card).
  const tiny = tableGeometry(4, 60, 30)
  assert.ok(tiny.rowStart + tiny.shown * tiny.rowHeight <= 60, JSON.stringify(tiny))
  // Drawn matrix at fit height: header text inside its rect, first
  // row text below the header rect, columns aligned header vs cell.
  const cats = ['AAA', 'BBB', 'CCC', 'DDD', 'EEE', 'FFF', 'GGG', 'HHH', 'OMN', 'Total']
  const csv = 'Category,Sales\n' + cats.map((c, i) => `${c},${1000 + i * 137}`).join('\n') + '\n'
  const svg = renderAnimated('matrix', chartData(csv), { width: 338, height: 120, title: 'Sales' })
  const headerRect = svg.match(/<rect x="[\d.]+" y="([\d.]+)" width="[\d.]+" height="([\d.]+)"/)
  assert.ok(headerRect, 'header rect drawn')
  const [rectTop, rectH] = [Number(headerRect[1]), Number(headerRect[2])]
  const headerText = svg.match(/<text x="([\d.]+)" y="([\d.]+)" class="v" style="font-size:([\d.]+)px"><title>Category<\/title>/)
  assert.ok(headerText, 'header text drawn')
  const [, hx, hy, hfs] = headerText.map(Number)
  assert.ok(hy - hfs * 0.72 >= rectTop - 0.5 && hy <= rectTop + rectH, `header ${hy} fs ${hfs} in ${rectTop}+${rectH}`)
  const firstCell = svg.match(/<text x="([\d.]+)" y="([\d.]+)"[^>]*><title>AAA<\/title>/)
  assert.ok(firstCell, 'first row drawn')
  assert.equal(Number(firstCell[1]), hx, 'header and cell share the column x')
  assert.ok(Number(firstCell[2]) - 10 >= rectTop + rectH - 6, 'first row clear of header')
  for (const c of cats) assert.ok(svg.includes(`>${c}</text>`), `${c} drawn`)
})
