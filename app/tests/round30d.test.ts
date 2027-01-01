import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  dropdownIntentAfterClick,
  editorClickAction,
  parseHit,
  slicerCardHitAt,
  topmostVisualAt,
} from '../src/lib/canvas.ts'

// Round 30 slice D: editable slicer first click only selected, the
// read-only sample opened. Audit of every canvas click surface:
// fidelity SVG hit, animated chart layer (capture), open popup,
// search rect, chrome header/eraser/Apply/range/relative controls,
// selected outline move strip/handles, focus-target (pointer-events
// none), keyboard Enter. Root: geometry resolution trusted
// rendered.visuals order as paint order, but the DTO lists visuals
// in page (document) order — only the scene hit regions are in z
// paint order. A slicer raised above a chart/KPI strip but earlier
// in the document resolved as below them: capture did not claim the
// click, the animated datum cross-filtered or the fallback selected
// the visual below, and an open dropdown closed as an "outside"
// click. The sample's slicers sit late in document order, so it
// opened. Fix: paint order from hitRegions, and a topmost slicer
// card of any mode owns its click by geometry.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const canvas = src('../src/components/views/ReportCanvas.svelte')

// Document order: Year slicer first, then the chart and KPI strip it
// overlaps. Paint order (hit regions): chart, KPI, slicer on top.
const visuals = [
  { name: 'year', visualType: 'slicer', rect: { x: 560, y: 20, width: 180, height: 70 }, hidden: false },
  { name: 'country', visualType: 'slicer', rect: { x: 760, y: 20, width: 180, height: 120 }, hidden: false },
  { name: 'revenue', visualType: 'columnChart', rect: { x: 0, y: 40, width: 1000, height: 360 }, hidden: false },
  { name: 'kpi', visualType: 'card', rect: { x: 500, y: 60, width: 300, height: 90 }, hidden: false },
]
const interactions = [
  { visual: 'year', slicerMode: 'dropdown', dropdownOpen: false, popup: null },
  { visual: 'country', slicerMode: 'list', dropdownOpen: false, popup: null },
]
const regions = [
  { id: 'revenue|visual', rect: { x: 0, y: 40, width: 1000, height: 360 } },
  { id: 'revenue|dataPoint|0|11', rect: { x: 620, y: 60, width: 40, height: 200 } },
  { id: 'kpi|visual', rect: { x: 500, y: 60, width: 300, height: 90 } },
  { id: 'country|visual', rect: { x: 760, y: 20, width: 180, height: 120 } },
  { id: 'country|slicerItem|1', rect: { x: 770, y: 60, width: 160, height: 24 } },
  { id: 'year|visual', rect: { x: 560, y: 20, width: 180, height: 70 } },
  { id: 'year|button', rect: { x: 568, y: 48, width: 164, height: 32 } },
]

test('paint order comes from hit regions, not document order', () => {
  // Bottom strip of the Year card, overlapping chart + KPI below it.
  assert.equal(topmostVisualAt(visuals, 650, 85, regions)?.name, 'year')
  // The old resolution (document order) picked the KPI strip: the
  // first editor click selected that instead of opening the slicer.
  assert.equal(topmostVisualAt(visuals, 650, 85)?.name, 'kpi')
  // Chart-only point stays the chart (cross-filter territory).
  assert.equal(topmostVisualAt(visuals, 300, 300, regions)?.name, 'revenue')
})

test('dropdown card opens on first click in editor and read-only alike', () => {
  // Header, box and padding points, all over visuals painted below.
  for (const [x, y] of [[650, 30], [650, 64], [565, 85], [735, 85]] as const) {
    const hit = slicerCardHitAt(visuals, interactions, regions, x, y)
    assert.deepEqual(hit, { id: 'year|button', visual: 'year', kind: 'button' }, `${x},${y}`)
    // Same first click, editable or read-only: interact, not select.
    assert.equal(editorClickAction(true, null, hit), 'interact')
    assert.equal(editorClickAction(false, null, hit), 'interact')
  }
  // Intent: first click opens and stays open across renders; only a
  // second card click (or Esc / outside) closes it — never itself.
  const hit = slicerCardHitAt(visuals, interactions, regions, 650, 30)
  const open = dropdownIntentAfterClick(new Set(), hit, new Set())
  assert.deepEqual([...open], ['year'])
  assert.deepEqual([...dropdownIntentAfterClick(open, parseHit('year|slicerItem|2'), open)], ['year'])
  assert.deepEqual([...dropdownIntentAfterClick(open, hit, open)], [])
})

test('list slicer item and background never fall through to the chart', () => {
  // Item row over the chart rectangle: the item, not the datum.
  const item = slicerCardHitAt(visuals, interactions, regions, 850, 72)
  assert.deepEqual(item, { id: 'country|slicerItem|1', visual: 'country', kind: 'slicerItem', index: 1 })
  assert.equal(editorClickAction(true, null, item), 'interact')
  // Card background: the slicer's own visual hit (editor select),
  // never the chart below cross-filtering or closing a dropdown.
  const bg = slicerCardHitAt(visuals, interactions, regions, 850, 30)
  assert.deepEqual(bg, { id: 'country|visual', visual: 'country', kind: 'visual' })
  assert.equal(editorClickAction(true, null, bg), 'select-only')
  assert.equal(topmostVisualAt(visuals, 850, 30, regions)?.name, 'country')
})

test('a visual painted above the slicer keeps its click', () => {
  // Same layout, chart raised above the slicer in paint order.
  const raised = [
    { id: 'year|visual', rect: { x: 560, y: 20, width: 180, height: 70 } },
    { id: 'year|button', rect: { x: 568, y: 48, width: 164, height: 32 } },
    { id: 'revenue|visual', rect: { x: 0, y: 40, width: 1000, height: 360 } },
    { id: 'revenue|dataPoint|0|11', rect: { x: 620, y: 60, width: 40, height: 200 } },
  ]
  assert.equal(topmostVisualAt(visuals, 650, 64, raised)?.name, 'revenue')
  assert.equal(slicerCardHitAt(visuals, interactions, raised, 650, 64), null)
  // No slicer at the point / no interactions: no claim.
  assert.equal(slicerCardHitAt(visuals, interactions, regions, 300, 300), null)
  assert.equal(slicerCardHitAt(visuals, [], regions, 650, 30), null)
})

test('editor wiring: paint-order card claim before search and animated layers', () => {
  // Card geometry resolves before the search rect can steal the
  // click, and the button/item claim skips search entirely.
  assert.ok(canvas.includes('slicerCardHitAt(rendered.visuals, rendered.interactions, rendered.hitRegions, point.x, point.y)'))
  assert.ok(canvas.indexOf('const cardHit') < canvas.indexOf('void openSearch(search)'))
  assert.ok(canvas.includes("cardHit?.kind === 'button' || cardHit?.kind === 'slicerItem'"))
  // Fallback selection is paint order too, not last-in-document.
  assert.ok(canvas.includes('topmostVisualAt(rendered.visuals, point.x, point.y, rendered.hitRegions)'))
  assert.ok(!canvas.includes('containing[containing.length - 1]'))
  // Capture claims animated-layer targets on a slicer card before
  // the chart consumes them as a cross-filter; the selected
  // outline's strip stays the selected visual's border.
  assert.ok(canvas.includes("const card = popup || !target.closest('.animated-layer')"))
  assert.ok(canvas.includes('const onOutline ='))
  assert.ok(canvas.includes('const hit = popup?.hit ?? toggleHit ?? rawHit'))
  // Chrome controls keep their own clicks (eraser/Apply/search/
  // range/relative stop propagation; header bubbles to geometry).
  assert.ok(canvas.includes("if (target.closest('.chrome-control')) return"))
})
