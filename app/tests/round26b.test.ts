import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  chartData,
  hoverPoints,
  matrixDiagonalHeader,
  plotSlotGeometry,
  renderAnimated,
} from '../src/lib/animated.ts'
import { diagonalHeaderLayout, tableGeometry } from '../src/lib/chartLayout.ts'
import { canvasEdgeState, reportZoomScale, revealScroll } from '../src/lib/shell.ts'

// Round 26 slice B: matrix view diagonal small headers (no trunc at
// 3.2px), progressive stale KPI/donut Updating overlay, editor
// canvas clip at 100% (visible scrollbar, edge fades, reveal
// selected visual).

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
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
const headerTexts = (svg: string) =>
  [...svg.matchAll(/<text[^>]*data-diagonal-header="1"[^>]*>(?:<title>[^<]*<\/title>)?([^<]*)<\/text>/g)]
    .map((m) => m[1])

test('view matrix headers rotate diagonal small instead of truncating at 3.2px', () => {
  for (const [w, h] of [[320, 200], [215, 140]] as const) {
    const svg = renderAnimated('matrix', chartData(sparseCsv()), { width: w, height: h, title: null })
    const headers = headerTexts(svg)
    assert.equal(headers.length, 12, `${w}x${h} every header diagonal (incl. Total)`)
    // Short members whole, long members keep far more than the old
    // horizontal "United Ar…" at 3.2px.
    for (const name of ['Egypt', 'Iraq', 'Jordan', 'Kuwait', 'Lebanon', 'Oman', 'Qatar'])
      assert.ok(headers.includes(name), `${w}x${h} ${name} whole: ${headers.join('|')}`)
    const uae = headers.find((t) => t.startsWith('United Arab')) ?? ''
    assert.ok(uae.length >= 12, `${w}x${h} UAE reads "${uae}"`)
    // Small readable font, one shared angle.
    const fonts = [...svg.matchAll(/data-diagonal-header="1" style="font-size:([\d.]+)px"/g)]
      .map((m) => Number(m[1]))
    assert.ok(fonts.every((fs) => fs >= 6.5 && fs <= 9), `fonts ${fonts.join(',')}`)
    const angles = new Set([...svg.matchAll(/transform="rotate\((-?[\d.]+) /g)].map((m) => m[1]))
    assert.equal(angles.size, 1, 'one diagonal angle for the whole header row')
    // All 10 rows still drawn, no dropped-row footer.
    for (const d of DESTS) assert.ok(svg.includes(`>${d}</text>`), `${d} row drawn`)
    assert.ok(!svg.includes('more rows'), 'no row dropped for the header band')
  }
})

test('editor-size matrix keeps every row and whole long headers', () => {
  const svg = renderAnimated('matrix', chartData(sparseCsv()), { width: 560, height: 280, title: null })
  const headers = headerTexts(svg)
  assert.ok(headers.includes('United Arab Emirates'), headers.join('|'))
  assert.ok(headers.includes('Destenation'), headers.join('|'))
  for (const d of DESTS) assert.ok(svg.includes(`>${d}</text>`), `${d} row drawn`)
  assert.ok(!svg.includes('more rows'))
})

test('roomy matrix and flat table keep horizontal headers', () => {
  const wide = renderAnimated('matrix', chartData(sparseCsv()), { width: 900, height: 420, title: null })
  assert.ok(!wide.includes('data-diagonal-header'), 'roomy matrix unchanged')
  assert.ok(wide.includes('United Arab Emirates'))
  const table = renderAnimated('table', chartData('Country,Sales\nEgypt,100\nIraq,200\n'),
    { width: 320, height: 200, title: null })
  assert.ok(!table.includes('data-diagonal-header'), 'table headers stay horizontal')
})

test('diagonal band never drops a row the horizontal header kept', () => {
  const headers = ['Destenation', ...COUNTRIES]
  const colW = headers.map(() => 20)
  const colX = headers.map((_, c) => 10 + c * 20)
  for (const rows of [10, 20, 40]) {
    const diag = diagonalHeaderLayout(headers, colW, colX, 200, 10, rows)
    // Dense matrices may keep the horizontal header; a diagonal band
    // that is used must never reduce the shown row count.
    if (diag) {
      assert.ok(
        tableGeometry(rows, 200, 10, diag.bandHeight).shown
          >= tableGeometry(rows, 200, 10).shown,
        `rows=${rows} shown not reduced`,
      )
    }
  }
  assert.ok(diagonalHeaderLayout(headers, colW, colX, 200, 10, 10), '10 rows diagonal')
  // Short cards keep the horizontal header (no band room).
  assert.equal(diagonalHeaderLayout(headers, colW, colX, 90, 10, 10), null)
})

test('hover points and crosshair slot follow the diagonal band', () => {
  const data = chartData(sparseCsv())
  const diag = matrixDiagonalHeader(data, 320, 200, 10)
  assert.ok(diag && diag.bandHeight >= 30)
  const geo = tableGeometry(10, 200, 10, diag.bandHeight)
  const pts = hoverPoints('matrix', data, { width: 320, height: 200, title: null })
  assert.equal(pts.length, geo.shown)
  // First hover point sits on the first drawn row, below the band.
  assert.ok(pts[0].at && pts[0].at.y * 200 >= geo.rowStart - 2,
    `first point y=${(pts[0].at?.y ?? 0) * 200} rowStart=${geo.rowStart}`)
  const slot = plotSlotGeometry('matrix', 0, pts.length,
    { width: 320, height: 200, title: null, diagonalBand: diag.bandHeight })
  assert.ok(slot && Math.abs(slot.top - geo.rowStart) < 0.01, 'crosshair on first row')
  const slotNoBand = plotSlotGeometry('matrix', 0, pts.length,
    { width: 320, height: 200, title: null })
  assert.ok(slotNoBand && slot && slot.top > slotNoBand.top, 'band shifts the slot down')
})

test('stale KPI/donut carry an Updating overlay while refetching', () => {
  const av = src('../src/components/AnimatedVisual.svelte')
  // Badge over the drawn chart only while a data/style refetch is in
  // flight; a pure resize is not stale data and shows no badge.
  assert.match(av, /updating = !resizeOnly/)
  assert.match(av, /\{#if \(updating \|\| pointsStale\) && \(loading \|\| islandPending \|\| pointsStale\) && \(svg \|\| reactMode\)\}/)
  assert.match(av, /class="updating-badge" role="status"/)
  assert.match(av, />Updating…<\/span>/)
  // Dimming stays underneath the badge.
  assert.match(av, /\.animated-visual\.refreshing :global\(svg\)/)
})

test('dashboard board shows Updating and dims stale cards during a mutation', () => {
  const dv = src('../src/components/views/DashboardView.svelte')
  assert.match(dv, /let mutating = \$state\(0\)/)
  assert.match(dv, /const boardUpdating = \$derived\(mutating > 0 \|\| busySlicer !== null \|\| hydrating\)/)
  assert.match(dv, /mutating \+= 1/)
  assert.match(dv, /boardUpdating \? 'Updating…'/)
  assert.match(dv, /class:board-updating=\{boardUpdating\}/)
  // Slicer cards stay full strength; KPI/donut/matrix dim.
  assert.match(dv, /\.board\.board-updating \.card:not\(\.slicer-card\) \.card-body \{ opacity: 0\.55; \}/)
  assert.match(dv, /aria-busy=\{hydrating \|\| boardUpdating\}/)
})

test('editor canvas at 100%: classic scrollbar, edge fades, reveal selected', () => {
  const rv = src('../src/components/views/ReportView.svelte')
  // Global thin scrollbar disabled the webkit sizing; auto restores
  // the visible 12px track/thumb on the canvas surround.
  assert.match(rv, /\.surround \{[^}]*scrollbar-width: auto;/)
  assert.match(rv, /\.surround::-webkit-scrollbar \{\s+width: 12px;/)
  assert.match(rv, /\.surround::-webkit-scrollbar-track/)
  assert.match(rv, /class="edge-fade right"/)
  assert.match(rv, /class="edge-fade bottom"/)
  assert.match(rv, /onscroll=\{measureEdges\}/)
  assert.match(rv, /revealScroll\(/)
  // Actual size stays 100%: the page scrolls, never shrinks to fit.
  assert.equal(reportZoomScale({
    mode: 'actual', percent: 100, viewportWidth: 820, viewportHeight: 640,
    pageWidth: 1280, pageHeight: 720,
  }), 1)
})

test('canvas edge state names exactly the edges hiding content', () => {
  const base = { clientWidth: 820, clientHeight: 640, scrollWidth: 1328, scrollHeight: 768 }
  assert.deepEqual(canvasEdgeState({ ...base, scrollLeft: 0, scrollTop: 0 }),
    { left: false, right: true, top: false, bottom: true })
  assert.deepEqual(canvasEdgeState({ ...base, scrollLeft: 508, scrollTop: 128 }),
    { left: true, right: false, top: true, bottom: false })
  assert.deepEqual(canvasEdgeState({
    scrollLeft: 0, scrollTop: 0, clientWidth: 1328, clientHeight: 768,
    scrollWidth: 1328, scrollHeight: 768,
  }), { left: false, right: false, top: false, bottom: false })
})

test('reveal scrolls minimally to a clipped selected visual, else null', () => {
  const base = { zoom: 1, pad: 24, scrollLeft: 0, scrollTop: 0, clientWidth: 820, clientHeight: 640 }
  // Already visible: no canvas movement.
  assert.equal(revealScroll({ ...base, rect: { x: 40, y: 40, width: 300, height: 200 } }), null)
  // Right/bottom visual at 100%: scroll just enough to reveal it.
  const next = revealScroll({ ...base, rect: { x: 900, y: 500, width: 340, height: 200 } })
  assert.ok(next)
  assert.ok(24 + 900 + 340 + 12 <= next.scrollLeft + 820, 'right edge revealed')
  assert.ok(24 + 500 + 200 + 12 <= next.scrollTop + 640, 'bottom edge revealed')
  assert.ok(next.scrollLeft <= 24 + 900 - 12, 'never scrolls past the visual')
  // Scrolled away to the right: selecting a left visual scrolls back.
  const back = revealScroll({
    ...base, scrollLeft: 508, rect: { x: 20, y: 20, width: 200, height: 120 },
  })
  assert.ok(back && back.scrollLeft <= 24 + 20 - 12)
})
