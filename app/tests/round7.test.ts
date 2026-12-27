import assert from 'node:assert/strict'
import test from 'node:test'
import { ReadingStateTracker, readingStateSignature } from '../src/lib/autosave.ts'
import {
  buildWellRows,
  canvasLayers,
  canvasStateKey,
  dataLoadState,
  idByName,
  parseViewRestore,
  resolveViewRestore,
  shouldClearCanvasState,
  shownAfterFetch,
  wellSpecsFor,
} from '../src/lib/canvasEdit.ts'

test('wells: bound fields never blank while backend specs are for another type (bind/change/undo)', () => {
  const fields = [
    { role: 'Category', displayName: 'Region' },
    { role: 'Y', displayName: 'Sales' },
  ]
  // Specs state still holds the previous visual's type: fallback specs
  // for the current type label the fields in the same frame.
  const rows = buildWellRows(fields, wellSpecsFor('barChart', 'pieChart', []))
  assert.deepEqual(
    rows.flatMap((r) => r.items.map((i) => i.dto.displayName)),
    ['Region', 'Sales'],
  )
  // Backend specs for this type win when they have arrived.
  const backend = [{ role: 'Y', displayName: 'Values', maxFields: 32, acceptsMeasures: true }]
  assert.equal(wellSpecsFor('barChart', 'barChart', backend), backend)
  // Sort/clear do not change the type: same rows, binding intact.
  assert.deepEqual(buildWellRows(fields, wellSpecsFor('barChart', 'barChart', backend)).length > 0, true)
})

test('canvas layers: undo of delete shows the visual at once, delete removes it at once', () => {
  const rect = { x: 0, y: 0, width: 100, height: 80 }
  const rendered = [
    { name: 'bars', rect, hidden: false, visualType: 'barChart', title: 'Bars' },
    { name: 'gone', rect, hidden: false, visualType: 'card', title: 'Gone' },
  ]
  const page = [
    { name: 'bars', position: rect, hidden: false, isGroup: false, visualType: 'barChart', title: 'Bars' },
    { name: 'restored', position: { ...rect, x: 120 }, hidden: false, isGroup: false, visualType: 'pieChart', title: 'Pie' },
  ]
  // 'gone' was deleted (not on the page), 'restored' was just undone
  // back (not in the shown render yet): swap is atomic, no blank spot.
  assert.deepEqual(
    canvasLayers(rendered, page, false).map((v) => v.name),
    ['bars', 'restored'],
  )
  // Grouped children are never synthesized (group-relative rect).
  assert.deepEqual(
    canvasLayers([], [{ name: 'child', position: rect, hidden: false, isGroup: false, parentGroup: 'grp', visualType: 'card', title: null }], false),
    [],
  )
  // Focus mode: exactly the rendered set, page visuals stay out.
  assert.deepEqual(
    canvasLayers(rendered, page, true).map((v) => v.name),
    ['bars'],
  )
})

test('atomic repaint: empty/error fetch keeps the previous true chart (bind/delete/clear/sort)', () => {
  assert.equal(shownAfterFetch('<svg>old</svg>', { kind: 'error' }), '<svg>old</svg>')
  assert.equal(shownAfterFetch('<svg>old</svg>', { kind: 'empty' }), '<svg>old</svg>')
  assert.equal(shownAfterFetch('<svg>old</svg>', { kind: 'ready', value: '<svg>new</svg>' }), '<svg>new</svg>')
  assert.equal(shownAfterFetch(null, { kind: 'empty' }), null)
})

test('canvas state keyed by name: id churn across edit/undo/reload keeps selections and filters', () => {
  const before = canvasStateKey('Report', 'Page1')
  assert.equal(shouldClearCanvasState(before, canvasStateKey('Report', 'Page1')), false)
  assert.equal(shouldClearCanvasState(before, canvasStateKey('Report', 'Page2')), true)
  assert.equal(shouldClearCanvasState(before, null), true)
  // Report/page/visual restored by name after ids change.
  assert.equal(idByName([{ id: 9, name: 'bars' }], 'bars'), 9)
  assert.equal(idByName([{ id: 9, name: 'bars' }], 'gone'), null)
})

test('reload status: never "No data loaded" before the first status answer lands', () => {
  assert.equal(dataLoadState(false, false, false), 'unknown')
  assert.equal(dataLoadState(false, false, true), 'loading')
  assert.equal(dataLoadState(true, false, false), 'empty')
  assert.equal(dataLoadState(false, true, false), 'loaded')
  assert.equal(dataLoadState(true, true, true), 'loaded')
})

test('view restore: report/page/visual by name, missing page falls back, bad JSON ignored', () => {
  const reports = [
    {
      id: 1,
      name: 'Report',
      pages: [
        { id: 2, name: 'Page1', visuals: [{ id: 3, name: 'bars' }] },
        { id: 4, name: 'Page2', visuals: [] },
      ],
    },
  ]
  assert.deepEqual(resolveViewRestore(parseViewRestore('{"report":"Report","page":"Page1","visual":"bars"}'), reports), {
    reportId: 1,
    pageId: 2,
    visualId: 3,
  })
  assert.deepEqual(resolveViewRestore({ report: 'Report', page: 'Page2', visual: 'gone' }, reports), {
    reportId: 1,
    pageId: 4,
    visualId: null,
  })
  assert.equal(resolveViewRestore({ report: 'Report', page: 'Nope', visual: null }, reports), null)
  assert.equal(parseViewRestore('not json'), null)
  assert.equal(parseViewRestore(null), null)
})

test('reading state: selection-only change is dirty and schedules auto-save once', () => {
  const tracker = new ReadingStateTracker()
  const saved = readingStateSignature([{ kind: 'slicer', visual: 'region', summary: 'is West', values: ['West'] }])
  const changed = readingStateSignature([{ kind: 'slicer', visual: 'region', summary: 'is East', values: ['East'] }])
  // First render equals the saved state: clean, nothing to save.
  assert.equal(tracker.observe(saved, true), false)
  assert.equal(tracker.isDirty, false)
  // User changes the slicer, no document edit: dirty, schedule once.
  assert.equal(tracker.observe(changed, false), true)
  assert.equal(tracker.isDirty, true)
  // Scroll re-renders with the same state do not reschedule.
  assert.equal(tracker.observe(changed, false), false)
  // Cross-filter alone does not change the persistable signature.
  const cross = readingStateSignature([
    { kind: 'slicer', visual: 'region', summary: 'is East', values: ['East'] },
    { kind: 'crossFilter', visual: 'bars', summary: 'is West', values: ['West'] },
  ])
  assert.equal(cross, changed)
  // After auto-save writes it, the same state is clean again.
  tracker.markSaved()
  assert.equal(tracker.isDirty, false)
  assert.equal(tracker.observe(changed, false), false)
  // Clearing back to the saved default is clean without a save.
  assert.equal(tracker.observe(saved, false), true)
  assert.equal(tracker.observe(saved, true), false)
  assert.equal(tracker.isDirty, false)
})
