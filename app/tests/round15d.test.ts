import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { chartData, renderAnimated } from '../src/lib/animated.ts'
import { tableRows } from '../src/lib/chartLayout.ts'
import { dashboardBoardScale } from '../src/lib/dashboard.ts'

// Round 15 area D: PBIX dashboard clip at 100% zoom. The matrix's last
// category row was dropped by a 16px row cap while drawn rows stretched
// past 17px (footer promised a scroll the SVG does not have); KPI
// multi-row cells and the donut side legend dropped/clipped the same
// way; fit-to-page used a fixed 118px header allowance so a wrapped
// header pushed the board's bottom card below the fold; the editor
// canvas hid overflow at fit, so a floored/stale fit clipped the page
// right/bottom unreachable behind the Filters pane.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

test('tableRows compresses toward 12px before dropping any row', () => {
  // 10 rows in 156px: old cap showed 8 at 17.5px; all fit at 15.6px.
  assert.deepEqual(tableRows(10, 156), { shown: 10, rowHeight: 15.6 })
  assert.equal(tableRows(8, 126).shown, 8)
  // Truly dense still drops, footer reserved, rows never under 12px.
  const dense = tableRows(40, 200)
  assert.ok(dense.shown < 40)
  assert.ok(dense.rowHeight >= 12, `rowHeight ${dense.rowHeight}`)
  assert.ok(dense.shown * dense.rowHeight + 16 <= 200, 'footer band clear of last row')
  assert.deepEqual(tableRows(0, 200), { shown: 0, rowHeight: 0 })
})

test('matrix last category row is drawn, not dropped behind a footer', () => {
  const cats = ['AAA', 'BBB', 'CCC', 'DDD', 'EEE', 'FFF', 'GGG', 'OMN']
  const csv = 'Category,Sales\n' + cats.map((c, i) => `${c},${1000 + i * 100}`).join('\n') + '\n'
  // Card body ~170px tall (dashboard matrix at 100%): 8 rows fit whole.
  const svg = renderAnimated('matrix', chartData(csv), { width: 560, height: 170 })
  for (const c of cats) assert.ok(svg.includes(`>${c}</text>`), `${c} drawn`)
  assert.ok(!svg.includes('more rows'), 'no dropped-row footer')
  // Every drawn row baseline stays inside the card.
  const ys = [...svg.matchAll(/<text x="[\d.]+" y="([\d.]+)"/g)].map((m) => Number(m[1]))
  assert.ok(Math.max(...ys) <= 170 - 4, `last baseline ${Math.max(...ys)} inside 170`)
})

test('dense matrix footer is honest and clear of the last drawn row', () => {
  const csv = 'Category,Sales\n'
    + Array.from({ length: 40 }, (_, i) => `Cat${i},${1000 + i}`).join('\n') + '\n'
  const svg = renderAnimated('matrix', chartData(csv), { width: 560, height: 200 })
  assert.ok(svg.includes('more rows'), 'footer counts dropped rows')
  assert.ok(!svg.includes('scroll for all'), 'no scroll promise inside an SVG')
})

test('multi-row KPI cells compress before dropping a measure', () => {
  const csv = 'Measure,Value\n'
    + Array.from({ length: 8 }, (_, i) => `KPI ${i},${100 + i}`).join('\n') + '\n'
  const svg = renderAnimated('multirow', chartData(csv), { width: 320, height: 150 })
  for (let i = 0; i < 8; i++) assert.ok(svg.includes(`>KPI ${i}</text>`), `KPI ${i} drawn`)
  assert.ok(!/\+[0-9]+ more/.test(svg), 'no dropped-measure footer')
})

test('donut side legend compresses and its +N note stays on the card', () => {
  const csv = 'Category,Sales\n'
    + Array.from({ length: 9 }, (_, i) => `Slice${i},${900 - i * 50}`).join('\n') + '\n'
  // Short card (h<170) takes the side legend.
  const svg = renderAnimated('ring', chartData(csv), { width: 420, height: 150 })
  const ys = [...svg.matchAll(/<text x="[\d.]+" y="([\d.]+)"/g)].map((m) => Number(m[1]))
  assert.ok(Math.max(...ys) <= 150, `legend baseline ${Math.max(...ys)} inside 150`)
})

test('dashboard fit measures the real header, actual zoom stays 100%', () => {
  const base = { percent: 100, surfaceW: 1100, surfaceH: 700, pageW: 1280, pageH: 720 }
  // Wrapped header (80px): board + chrome must fit the surface height.
  const fit = dashboardBoardScale({ ...base, mode: 'fitPage', headerH: 80 })
  assert.ok(18 + 80 + 14 + 720 * fit + 28 <= 700, `fit ${fit} keeps bottom card on screen`)
  assert.ok(44 + 1280 * fit <= 1100, 'fit keeps right card on screen')
  // A short header fits larger than a wrapped one (no fixed allowance).
  const fitShort = dashboardBoardScale({ ...base, mode: 'fitPage', headerH: 34 })
  assert.ok(fitShort > fit, 'measured header drives the fit')
  assert.equal(dashboardBoardScale({ ...base, mode: 'actual', headerH: 80 }), 1)
  assert.equal(dashboardBoardScale({ ...base, mode: 'custom', percent: 100, headerH: 80 }), 1)
  assert.equal(dashboardBoardScale({ ...base, mode: 'fitPage', headerH: 80, stacked: true }), 1)
})

test('canvas fit scrolls instead of clipping; scrollbars reserve their track', () => {
  const report = src('../src/components/views/ReportView.svelte')
  assert.match(report, /\.surround\.fit \{\s+overflow: auto;/)
  assert.match(report, /\.surround \{[^}]*scrollbar-gutter: stable;/)
  const dash = src('../src/components/views/DashboardView.svelte')
  assert.match(dash, /bind:clientHeight=\{headerH\}/)
  assert.match(dash, /dashboardBoardScale\(/)
  assert.match(dash, /scrollbar-gutter: stable/)
  // Board still scrolls both ways at 100% (right/bottom reachable).
  assert.match(dash, /overflow-y: auto; overflow-x: auto;/)
})
