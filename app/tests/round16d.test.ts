import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { chartData, hoverPoints, legendLayout, renderAnimated } from '../src/lib/animated.ts'
import { legendRowLayout, squareLegendLayout, tableGeometry, tableRows } from '../src/lib/chartLayout.ts'
import { dashboardBoardScale } from '../src/lib/dashboard.ts'
import { DEFAULT_ZOOM_CHOICE, reportZoomScale } from '../src/lib/shell.ts'

// Round 16 area D: at the 100% default a 1280x720 page overflows a
// typical canvas. The page's saved displayOption (usually FitToPage)
// must not override the 100% default, so the fix is reachability:
// both surfaces scroll to every edge with a visible scrollbar, the
// editor resets scroll per page, and the visuals themselves stop
// dropping content — the matrix compressed its header/rows instead
// of dropping its last category rows behind an unreachable footer,
// and the donut legend shows every label without squeezing it
// against its value/share.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

test('default zoom is actual 100%; fit is explicit, never imposed', () => {
  assert.deepEqual(DEFAULT_ZOOM_CHOICE, { mode: 'actual', percent: 100 })
  const base = { percent: 100, viewportWidth: 900, viewportHeight: 560, pageWidth: 1280, pageHeight: 720 }
  // Actual size in a smaller canvas: scale stays 1, the surround
  // scrolls (overflow is real, not shrunk away or clipped).
  assert.equal(reportZoomScale({ ...base, mode: 'actual' }), 1)
  assert.equal(reportZoomScale({ ...base, mode: 'custom' }), 1)
  assert.ok(1280 > 900 && 720 > 560, 'page overflows the canvas at 100%')
  // Fit-to-page is the opt-in that shrinks the whole page on screen.
  const fit = reportZoomScale({ ...base, mode: 'fitPage' })
  assert.ok(fit < 1 && 1280 * fit <= 900 - 48 && 720 * fit <= 560 - 48, `fit ${fit}`)
  assert.ok(reportZoomScale({ ...base, mode: 'fitWidth' }) < 1)
  // Dashboard surface, same contract.
  const dash = { percent: 100, surfaceW: 900, surfaceH: 560, headerH: 34, pageW: 1280, pageH: 720 }
  assert.equal(dashboardBoardScale({ ...dash, mode: 'actual' }), 1)
  assert.ok(dashboardBoardScale({ ...dash, mode: 'fitPage' }) < 1)
})

test('both surfaces scroll to every edge at 100% with a visible thumb', () => {
  const report = src('../src/components/views/ReportView.svelte')
  assert.match(report, /\.surround \{[^}]*overflow: auto;/)
  assert.match(report, /\.surround \{[^}]*scrollbar-gutter: stable;/)
  assert.match(report, /\.surround::-webkit-scrollbar-thumb/)
  // Page box keeps its full size inside a max-content pad: left edge
  // at the padding, right/bottom reachable by scrolling.
  assert.match(report, /\.pad \{[^}]*width: max-content;/)
  assert.match(report, /reportZoomScale\(/)
  // Scroll reset per page (no carried-over apparent clip).
  assert.match(report, /surround\.scrollTop = 0/)
  const dash = src('../src/components/views/DashboardView.svelte')
  assert.match(dash, /overflow-y: auto; overflow-x: auto; scrollbar-gutter: stable;/)
  assert.match(dash, /\.dashboard::-webkit-scrollbar-thumb/)
  assert.match(dash, /width:\$\{page\.width \* scale\}px;height:\$\{page\.height \* scale\}px/)
  // Card chrome scales with the board (fixed chrome starved fit bodies).
  assert.match(dash, /--board-scale:\$\{scale\}/)
  assert.match(dash, /padding: calc\(10px \* var\(--board-scale, 1\)\)/)
})

test('matrix geometry compresses header and rows before dropping any', () => {
  // 10 rows in a 180px titled visual: the old 12px floor + 26px
  // header dropped the last two rows; every row fits compressed.
  const geo = tableGeometry(10, 180, 30)
  assert.equal(geo.shown, 10)
  assert.ok(geo.rowHeight >= 10.5, `rowHeight ${geo.rowHeight}`)
  assert.ok(geo.rowStart + geo.shown * geo.rowHeight <= 180, 'last row inside the visual')
  // Roomy header stays when rows already fit under it.
  assert.equal(tableGeometry(8, 220, 30).headerHeight, 20)
  // View-mode card bodies (rectangle minus chrome): 132px at 100%,
  // ~87px at fit — every row still drawn, compressed, like the
  // editor's uniform scale. The old geometry showed 7 and 1 rows.
  assert.equal(tableGeometry(10, 132, 10).shown, 10)
  assert.equal(tableGeometry(10, 87, 10).shown, 10)
  // Truly dense still drops behind the footer.
  const dense = tableGeometry(40, 200, 30)
  assert.ok(dense.shown < 40 && dense.rowHeight >= 6)
  assert.ok(dense.rowStart + dense.shown * dense.rowHeight + 16 <= 200 + 1, 'footer clear')
  // Default tableRows floor is unchanged for other callers.
  assert.ok(tableRows(40, 200).rowHeight >= 12)
})

test('matrix last category row is drawn and hoverable at 100%', () => {
  const cats = ['AAA', 'BBB', 'CCC', 'DDD', 'EEE', 'FFF', 'GGG', 'HHH', 'OMN', 'Total']
  const csv = 'Category,Sales\n' + cats.map((c, i) => `${c},${1000 + i * 137}`).join('\n') + '\n'
  const data = chartData(csv)
  const svg = renderAnimated('table', data, { width: 560, height: 180, title: 'Sales by Category' })
  for (const c of cats) assert.ok(svg.includes(`>${c}</text>`), `${c} drawn`)
  assert.ok(!svg.includes('more rows'), 'no dropped-row footer')
  const ys = [...svg.matchAll(/<text x="[\d.]+" y="([\d.]+)"/g)].map((m) => Number(m[1]))
  assert.ok(Math.max(...ys) <= 180 - 2, `last baseline ${Math.max(...ys)} inside 180`)
  // Hover points exist for exactly the drawn rows, last included.
  const pts = hoverPoints('table', data, { width: 560, height: 180, title: 'Sales by Category' })
  assert.equal(pts.length, cats.length)
  // View mode bodies at 100% and fit: same completeness.
  for (const [w, h] of [[536, 132], [338, 87]] as const) {
    const view = renderAnimated('table', data, { width: w, height: h, title: null })
    for (const c of cats) assert.ok(view.includes(`>${c}</text>`), `${c} drawn at ${w}x${h}`)
    assert.ok(!view.includes('more rows'), `no footer at ${w}x${h}`)
  }
})

test('donut legend shows every label, side column on short-wide cards', () => {
  const cats = ['Beverages', 'Snacks', 'Dairy Products', 'Frozen Foods', 'Household', 'Personal Care', 'Bakery', 'Produce']
  const csv = 'Category,Sales\n' + cats.map((c, i) => `${c},${900 - i * 80}`).join('\n') + '\n'
  // Short-wide (the 100% card shape): side legend, all 8 entries.
  const short = renderAnimated('ring', chartData(csv), { width: 420, height: 190, title: 'Share' })
  for (const c of cats) assert.ok(short.includes(c), `${c} in side legend`)
  assert.ok(!short.includes('more</text>'), 'no hidden legend entries')
  const ys = [...short.matchAll(/<text x="[\d.]+" y="([\d.]+)"/g)].map((m) => Number(m[1]))
  assert.ok(Math.max(...ys) <= 190, `legend baseline ${Math.max(...ys)} inside 190`)
  // Tall card: bottom legend also lists all 8 (no 6-entry cap).
  const tall = renderAnimated('ring', chartData(csv), { width: 420, height: 260, title: 'Share' })
  for (const c of cats) assert.ok(tall.includes(c), `${c} in bottom legend`)
  assert.ok(!tall.includes('+2 more'), 'no capped legend entries')
  // View mode bodies at 100% and fit: side legend, every entry.
  for (const [w, h] of [[396, 142], [248, 89]] as const) {
    const view = renderAnimated('ring', chartData(csv), { width: w, height: h, title: null })
    for (const c of cats) assert.ok(view.includes(c), `${c} at ${w}x${h}`)
    assert.ok(!/\+[0-9]+ more/.test(view), `no hidden entries at ${w}x${h}`)
  }
  assert.equal(legendLayout(cats, 420, 260, cats.length).rows, 4)
  assert.equal(legendLayout(cats, 420, 260).rows, 3, 'default cap unchanged for other charts')
})

test('bklit donut legend takes the spare width and densifies by real row height', () => {
  // Wide short card: donut is height-bound, legend gets the rest
  // (was capped at 156px while dead space sat beside the donut).
  const wide = squareLegendLayout(560, 205, true)
  assert.equal(wide.size, 205)
  assert.equal(wide.legendWidth, 260)
  assert.ok(wide.size + 6 + wide.legendWidth <= 560, 'no overlap')
  // Narrow card: legend keeps its floor, square shrinks instead.
  const narrow = squareLegendLayout(300, 400, true)
  assert.ok(narrow.size + 6 + narrow.legendWidth <= 300 + 6, 'fits the card')
  assert.ok(narrow.legendWidth >= 124)
  assert.deepEqual(squareLegendLayout(400, 300, false), { size: 300, legendWidth: 0 })
  // Row density from real heights: 5 two-line rows need 190px.
  assert.equal(legendRowLayout(5, 190), 'side')
  assert.equal(legendRowLayout(5, 185), 'compact')
  assert.equal(legendRowLayout(8, 176), 'compact')
  assert.equal(legendRowLayout(8, 170), 'dense')
  // 10 categories on a short editor card: dense rows (18px) need
  // 180px and scrolled at ~5 visible; micro rows (12px) fit all 10.
  assert.equal(legendRowLayout(10, 180), 'dense')
  assert.equal(legendRowLayout(10, 140), 'micro')
  assert.equal(legendRowLayout(10, 120), 'micro')
  // Many categories reserve a wider legend column (names whole).
  assert.equal(squareLegendLayout(300, 200, true, 172).legendWidth, 166)
  assert.ok(squareLegendLayout(300, 200, true, 172).size < squareLegendLayout(300, 200, true).size)
  const group = src('../src/bklit/bklit-group-b.tsx')
  assert.match(group, /squareLegendLayout\(w, h, Boolean\(legend\), reserve\)/)
  assert.match(group, /legendRowLayout\(legendCount \?\? 0, h\)/)
  assert.match(group, /scrollbarGutter: "stable"/)
})

test('pie legend lists 10/10 and the centre total survives a short card', () => {
  const group = src('../src/bklit/bklit-group-b.tsx')
  // Micro density exists and bottom legend is a two-column grid, so
  // the narrow-card band holds rows of two instead of 5 of 10.
  assert.match(group, /layout === "micro"/)
  assert.match(group, /!grid !grid-cols-2/)
  assert.match(group, /bottomLegendLayout\(w, h, legendCount \?\? 6, cols\)/)
  // Centre hole floor keeps the total readable when the legend
  // shrinks the square.
  assert.match(group, /Math\.max\(size \* hole, Math\.min\(38, size \* 0\.38\)\)/)
  // Centre is ChartStatFlow over the hole (signed raw value + measure
  // format, round 25c), same value/label classes as PieCenter had.
  assert.match(group, /<ChartStatFlow value=\{centreValue\}[\s\S]*?valueClassName=/)
})

test('sankey labels and tooltip are chart-label sized, not oversized', () => {
  const group = src('../src/bklit/bklit-group-b.tsx')
  assert.equal((group.match(/labelFontSize=\{11\}/g) ?? []).length, 2, 'real + demo sankey labels at 11px')
  assert.match(group, /function SankeyTip/)
  assert.match(group, /panelStyle=\{sankeyPanelStyle\}/)
  assert.match(group, /const sankeyPanelStyle = \{ minWidth: 0 \}/)
  assert.ok(!group.includes('<TooltipContent'), 'no text-sm upstream tooltip body in sankey')
  const node = src('../src/bklit/bklit-src/charts/sankey/sankey-node.tsx')
  assert.match(node, /labelFontSize = 13/, 'upstream default unchanged')
})

test('SVG pie fallback legend lists 10/10 on a short editor card', () => {
  const csv = 'Cat,Sales\n' + Array.from({ length: 10 }, (_, i) => `Category${i + 1},${100 - i * 7}`).join('\n')
  for (const [w, h] of [[300, 180], [360, 220]] as const) {
    const svg = renderAnimated('pie', chartData(csv), { width: w, height: h, title: 'Share', design: 'Donut' })
    assert.equal((svg.match(/data-legend-index/g) ?? []).length, 10, `all legend entries at ${w}x${h}`)
    assert.ok(!/\+\d+ more/.test(svg), `no hidden legend entries at ${w}x${h}`)
    assert.match(svg, /class="pie-center"[^>]*>(<title>[^<]+<\/title>)?685</, `centre total at ${w}x${h}`)
  }
})

test('pie/ring stay bklit islands on short view cards (centre kept)', () => {
  const av = src('../src/components/AnimatedVisual.svelte')
  assert.match(av, /\['pie', 'ring'\]\.includes\(chartId\) && renderH < 110/)
  assert.match(av, /\['funnel', 'radar', 'radial'\]\.includes\(chartId\) && renderH < 170/)
})
