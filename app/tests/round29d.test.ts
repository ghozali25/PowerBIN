import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  dropdownCardToggleHit,
  dropdownIntentAfterClick,
  editorClickAction,
  popupClickAt,
  topmostVisualAt,
} from '../src/lib/canvas.ts'

// Round 29 slice D: editor slicer dropdown in the real editor.
// Round 28 mapped a `visual` DOM hit to the button, but live clicks
// still only selected the slicer, the dropdown closed by itself, and
// a click fell through to the December bar behind the popup. Root:
// click resolution trusted the DOM target. Animated chart layers are
// opaque and take pointer events over the fidelity SVG, so a chart
// painted below the slicer card (or below its popup) swallowed the
// click; the no-other-visual-shares-the-point guard then blocked
// the toggle on overlapping layouts, the select-only branch closed
// the open dropdown as an outside click, and popup padding closed
// it too. Resolution is by geometry now: open popup first, then
// the topmost visual container (paint order).

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const canvas = src('../src/components/views/ReportCanvas.svelte')

// FMCG-like overlap: December chart painted first, Year slicer card
// overlapping its top-right, KPI card below the slicer too.
const visuals = [
  { name: 'revenue', visualType: 'columnChart', rect: { x: 0, y: 100, width: 800, height: 300 }, hidden: false },
  { name: 'kpi', visualType: 'card', rect: { x: 500, y: 40, width: 300, height: 90 }, hidden: false },
  { name: 'year', visualType: 'slicer', rect: { x: 560, y: 20, width: 180, height: 70 }, hidden: false },
  { name: 'country', visualType: 'slicer', rect: { x: 760, y: 20, width: 180, height: 70 }, hidden: false },
]
const interactions = [
  { visual: 'year', slicerMode: 'dropdown', dropdownOpen: false, popup: null },
  { visual: 'country', slicerMode: 'list', dropdownOpen: false, popup: null },
]

test('topmost visual is paint order, groups and hidden skipped', () => {
  // Inside slicer + KPI + chart rectangles: the slicer paints last.
  assert.equal(topmostVisualAt(visuals, 600, 85)?.name, 'year')
  // December bar area outside the slicer: the chart keeps it.
  assert.equal(topmostVisualAt(visuals, 700, 300)?.name, 'revenue')
  const withGroup = [
    ...visuals,
    { name: 'grp', visualType: 'group', rect: { x: 0, y: 0, width: 1000, height: 500 }, hidden: false },
    { name: 'ghost', visualType: 'slicer', rect: { x: 560, y: 20, width: 180, height: 70 }, hidden: true },
  ]
  assert.equal(topmostVisualAt(withGroup, 600, 50)?.name, 'year')
  assert.equal(topmostVisualAt(visuals, 2000, 2000), null)
})

test('dropdown card toggles on first click despite overlap below', () => {
  // Header, box and padding points of the card, all sharing the
  // point with visuals painted below: every one is the trigger.
  for (const [x, y] of [[600, 30], [650, 55], [650, 85], [565, 85]] as const) {
    const hit = dropdownCardToggleHit(visuals, interactions, x, y)
    assert.deepEqual(hit, { id: 'year|button', visual: 'year', kind: 'button' }, `${x},${y}`)
    assert.equal(editorClickAction(true, null, hit), 'interact')
  }
  const hit = dropdownCardToggleHit(visuals, interactions, 600, 30)
  const open = dropdownIntentAfterClick(new Set(), hit, new Set())
  assert.deepEqual([...open], ['year'])
  assert.deepEqual([...dropdownIntentAfterClick(open, hit, open)], [])
})

test('a visual above the slicer and other modes keep their click', () => {
  // Country is a list slicer: no card toggle.
  assert.equal(dropdownCardToggleHit(visuals, interactions, 800, 50), null)
  // A shape painted over the Year card is topmost: no toggle.
  const covered = [
    ...visuals,
    { name: 'shape', visualType: 'shape', rect: { x: 560, y: 20, width: 180, height: 70 }, hidden: false },
  ]
  assert.equal(dropdownCardToggleHit(covered, interactions, 600, 50), null)
  // Chart-only point: cross-filter territory, untouched.
  assert.equal(dropdownCardToggleHit(visuals, interactions, 700, 300), null)
  assert.equal(dropdownCardToggleHit(visuals, [], 600, 50), null)
})

const openInteractions = [
  {
    visual: 'year',
    slicerMode: 'dropdown',
    dropdownOpen: true,
    popup: { x: 565, y: 92, width: 170, height: 130 },
  },
]
const overlayRegions = [
  { id: 'year|slicerItem|4294967295', rect: { x: 566, y: 96, width: 168, height: 24 } },
  { id: 'year|slicerItem|2', rect: { x: 566, y: 144, width: 168, height: 24 } },
]

test('open popup owns item, padding and scrollbar clicks by geometry', () => {
  // Item row over the December bar area: the item, not the datum.
  assert.deepEqual(popupClickAt(openInteractions, overlayRegions, 650, 156), {
    visual: 'year',
    hit: { id: 'year|slicerItem|2', visual: 'year', kind: 'slicerItem', index: 2 },
  })
  // Popup padding / bottom strip / right edge: background, which
  // the canvas swallows keeping the popup open (hit null), never
  // an outside click and never the chart below.
  for (const [x, y] of [[650, 94], [650, 220], [734.5, 156], [565, 156]] as const)
    assert.deepEqual(popupClickAt(openInteractions, overlayRegions, x, y), { visual: 'year', hit: null }, `${x},${y}`)
  // Outside the popup: not the popup's click (chart/outside rules).
  assert.equal(popupClickAt(openInteractions, overlayRegions, 700, 300), null)
  // Closed dropdown: no popup geometry at all.
  assert.equal(
    popupClickAt([{ ...openInteractions[0], dropdownOpen: false }], overlayRegions, 650, 156),
    null,
  )
  // An overlay item of a slicer that is not open never wins.
  assert.equal(
    popupClickAt(
      [{ visual: 'other', slicerMode: 'dropdown', dropdownOpen: true, popup: { x: 0, y: 0, width: 10, height: 10 } }],
      overlayRegions,
      650,
      156,
    ),
    null,
  )
})

test('editor wiring: geometry first, capture before animated layers', () => {
  // Popup geometry resolves before the search/toggle paths, and
  // popup background swallows instead of closing.
  assert.ok(canvas.includes('const popup = popupClickAt(rendered.interactions, rendered.overlayHitRegions, point.x, point.y)'))
  assert.ok(canvas.includes('if (popup && !popup.hit) {'))
  assert.ok(canvas.indexOf('if (popup && !popup.hit)') < canvas.indexOf('const toggleHit'))
  // Card toggle by topmost-container geometry; the old
  // containing.length === 1 guard is gone.
  assert.ok(canvas.includes('dropdownCardToggleHit(rendered.visuals, rendered.interactions, point.x, point.y)'))
  assert.ok(!canvas.includes('containing.length === 1'))
  assert.ok(canvas.includes('const hit = popup?.hit ?? toggleHit ?? rawHit'))
  // Capture phase intercepts animated-layer / move-strip targets
  // whose geometry is the popup's or the card's, before the chart
  // consumes the click as a cross-filter; chrome keeps its clicks.
  assert.ok(canvas.includes('function onclickcapture(event: MouseEvent)'))
  assert.ok(canvas.includes("target?.closest?.('.animated-layer, .move-edge, .handle')"))
  // A plain click on the selected slicer's outline strip toggles it
  // even where another visual paints above that border.
  assert.ok(canvas.includes('const outlineToggle ='))
  assert.ok(canvas.includes("selectedName && (event.target as Element).closest?.('.move-edge, .handle')"))
  assert.ok(canvas.includes("target.closest('.chrome-control')"))
  assert.ok(canvas.includes('{onclickcapture}'))
  // A plain border click is not a drag: only moved/resized drags
  // suppress the following click.
  assert.ok(canvas.includes('if (moved || resized) suppressClickUntil = Date.now() + 350'))
  // Select-only clicks on the open slicer itself never close it as
  // an outside click.
  assert.ok(canvas.includes('fallbackVisual !== openDropdown'))
  // Modifiers ride through every path (Ctrl+mouse multi-select on
  // items and data points alike).
  assert.ok(canvas.includes('void click(hit?.id ?? null, modifiers(event))'))
})
