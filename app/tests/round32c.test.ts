import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { paneIndentPx, ribbonCompactGroups, ribbonTabScrollLeft } from '../src/lib/shell.ts'

// Round 32 slice C (editor overflow/selection): ribbon compaction
// widened narrow groups and under-reserved compact width, the tab
// strip clipped contextual/selected tabs, the collapsed ribbon
// lost the selected tab's underline, deep pane rows indented their
// name/eye out of a shrunk pane, and menu/status/pane headers
// overflowed narrow widths.

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

test('ribbon compaction never widens a group or compacts kept groups', () => {
  const groups = [
    { id: 'clipboard', natural: 180 },
    { id: 'tiny', natural: 50 },
    { id: 'style', natural: 300 },
    { id: 'insert', natural: 200 },
  ]
  // Total 730 into 500-44: compacting from the right, `insert`
  // (200->74) and `clipboard` (180->74) save enough; the 50px
  // group must not become a 74px compact button on the way, and
  // `style` stays direct.
  const set = ribbonCompactGroups(groups, 500, { keep: ['style', 'backToView'] })
  assert.deepEqual([...set].sort(), ['clipboard', 'insert'])
  // Everything already fits: nothing compacts.
  assert.equal(ribbonCompactGroups(groups, 900).size, 0)
  // Unmeasured body: nothing compacts.
  assert.equal(ribbonCompactGroups(groups, 0).size, 0)
  // Only narrow/kept groups overflow: compaction cannot help, so
  // it must not make the overflow worse (body scrolls instead).
  const stuck = ribbonCompactGroups(
    [{ id: 'a', natural: 60 }, { id: 'style', natural: 300 }],
    200,
    { keep: ['style'] },
  )
  assert.equal(stuck.size, 0)
})

test('selected ribbon tab is revealed with minimal strip scroll', () => {
  // Already visible: no move.
  assert.equal(ribbonTabScrollLeft({ scrollLeft: 0, clientWidth: 400, tabLeft: 100, tabWidth: 80 }), 0)
  // Clipped right (contextual tab): scroll just enough, 8px margin.
  assert.equal(ribbonTabScrollLeft({ scrollLeft: 0, clientWidth: 400, tabLeft: 380, tabWidth: 90 }), 78)
  // Clipped left after scrolling right: back to its left edge.
  assert.equal(ribbonTabScrollLeft({ scrollLeft: 300, clientWidth: 400, tabLeft: 120, tabWidth: 80 }), 112)
  // Tab wider than the strip left-aligns instead of hiding its start.
  assert.equal(ribbonTabScrollLeft({ scrollLeft: 0, clientWidth: 120, tabLeft: 200, tabWidth: 180 }), 192)
  assert.equal(ribbonTabScrollLeft({ scrollLeft: 192, clientWidth: 120, tabLeft: 200, tabWidth: 180 }), 192)
})

test('pane row indent caps so name and eye stay in a shrunk pane', () => {
  assert.equal(paneIndentPx(0), 8)
  assert.equal(paneIndentPx(3), 56)
  assert.equal(paneIndentPx(16), 104, 'depth 16 capped, was 264px in a 252px pane')
  assert.equal(paneIndentPx(-2), 8)
  assert.equal(paneIndentPx(Number.NaN), 8)
  assert.equal(paneIndentPx(20, 24, 16, 7), 136)
  const selection = read('../src/components/panes/SelectionPane.svelte')
  assert.ok(selection.includes('paneIndentPx(depth)'), 'selection rows use the capped indent')
  const data = read('../src/components/panes/DataPane.svelte')
  assert.ok(data.includes('paneIndentPx(depth, 24, 16, 7)'), 'data rows use the capped indent')
})

test('ribbon strip/body scroll instead of clipping, compact width is exact', () => {
  const ribbon = read('../src/components/shell/Ribbon.svelte')
  assert.match(ribbon, /\.tabs \{[^}]*overflow-x: auto/, 'tab strip scrolls')
  assert.match(ribbon, /\.tab \{[^}]*flex: none;[^}]*white-space: nowrap/, 'tabs do not wrap/shrink')
  assert.match(ribbon, /\.body \{[^}]*overflow-x: auto/, 'body scrolls as last resort')
  assert.match(ribbon, /\.group\[data-compact='true'\] \{\s*width: 74px;/, 'compact group is the reserved 74px')
  assert.match(ribbon, /\.group-label \{[^}]*text-overflow: ellipsis/, 'long group label ellipsises')
  assert.match(ribbon, /\.collapse \{[^}]*position: sticky/, 'collapse chevron stays at the right edge while scrolling')
  // Measured-width key follows label/size changes at the same count.
  assert.ok(ribbon.includes('controlSig(g)'), 'natural-width key includes control signature')
  assert.ok(!ribbon.includes('g.controls.length}`'), 'old count-only key gone')
  // Selected underline survives collapsing the ribbon.
  assert.ok(ribbon.includes('.tab.selected::after'), 'selected tab underlined when collapsed')
  assert.ok(!ribbon.includes('.collapsed .tab.selected.active::after'), 'unreachable collapsed selector gone')
  assert.ok(ribbon.includes('revealSelectedTab'), 'selected tab revealed in the strip')
})

test('pane header, menu and status bar fit narrow widths', () => {
  const pane = read('../src/components/shell/Pane.svelte')
  assert.match(pane, /h2 \{[^}]*min-width: 0;[^}]*text-overflow: ellipsis/, 'pane title ellipsises')
  assert.match(pane, /\.actions \{[^}]*flex: none/, 'pane actions never pushed out')
  assert.match(pane, /\.vertical-text \{[^}]*max-height: 100%/, 'collapsed strip title fits short heights')

  const menu = read('../src/components/shell/Menu.svelte')
  assert.ok(menu.includes('min-width: min(200px, calc(100vw - 8px))'), 'menu floor fits the window')
  assert.ok(menu.includes('max-width: min(360px, calc(100vw - 8px))'), 'menu cap fits the window')
  assert.match(menu, /\.header \{[^}]*text-overflow: ellipsis/, 'menu header ellipsises')

  const status = read('../src/components/shell/StatusBar.svelte')
  assert.match(status, /\.text \{[^}]*flex: 0 1 auto;[^}]*min-width: 0/, 'status text shrinks')
  assert.match(status, /\.zoom \{[^}]*flex: none/, 'zoom cluster keeps its size')
  assert.ok(status.includes('@media (max-width: 1100px)'), 'narrow desktop bar drops version/shrinks cells')
})

test('canvas selection chrome survives tiny visuals and wireframe labels', () => {
  const canvas = read('../src/components/views/ReportCanvas.svelte')
  assert.ok(canvas.includes('right: min(6px, 30%)'), 'move strip inset capped on tiny visuals')
  assert.ok(canvas.includes('top: min(6px, 30%)'), 'side move strip inset capped')
  assert.match(canvas, /\.wire\.selected \{[^}]*border-color: var\(--color-brand\)/, 'wireframe selection uses the brand outline')
  assert.match(canvas, /\.wire span \{[^}]*text-overflow: ellipsis/, 'wireframe label ellipsises inside its box')
})
