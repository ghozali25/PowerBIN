import assert from 'node:assert/strict'
import test from 'node:test'
import {
  LatestWins,
  acceptRender,
  defaultWellForField,
  fallbackWellSpecs,
  isValueField,
  visualFieldsKey,
} from '../src/lib/canvasEdit.ts'
import { visualDataKey } from '../src/lib/dashboard.ts'
import { acceptHistory, historyTitles } from '../src/lib/editing.ts'

test('auto-bind: Sales (measure or summarizing numeric column) goes to Values, never Legend', () => {
  const specs = fallbackWellSpecs('clusteredColumnChart') // Axis, Legend, Values
  const axisBound = [{ role: 'Category' }]
  assert.equal(isValueField({ kind: 'measure' }), true)
  assert.equal(defaultWellForField(specs, axisBound, isValueField({ kind: 'measure' })), 'Y')
  const sales = { kind: 'column', dataType: 'double', summarizeBy: 'sum' }
  assert.equal(isValueField(sales), true)
  assert.equal(defaultWellForField(specs, axisBound, isValueField(sales)), 'Y')
  assert.equal(defaultWellForField(specs, [], isValueField(sales)), 'Y')
  assert.equal(isValueField({ kind: 'column', dataType: 'int64', summarizeBy: null }), true)
  const pie = fallbackWellSpecs('donutChart')
  assert.equal(defaultWellForField(pie, [{ role: 'Category' }], isValueField(sales)), 'Y')
  const matrix = fallbackWellSpecs('pivotTable')
  assert.equal(defaultWellForField(matrix, [{ role: 'Rows' }], isValueField(sales)), 'Values')
})

test('auto-bind: categories still go to Axis then Legend; slicer takes a numeric field', () => {
  const specs = fallbackWellSpecs('clusteredColumnChart')
  const region = { kind: 'column', dataType: 'string', summarizeBy: null }
  const year = { kind: 'column', dataType: 'int64', summarizeBy: 'none' }
  assert.equal(isValueField(region), false)
  assert.equal(isValueField(year), false, 'summarizeBy none is a category')
  assert.equal(isValueField({ kind: 'hierarchy' }), false)
  assert.equal(defaultWellForField(specs, [], isValueField(region)), 'Category')
  assert.equal(defaultWellForField(specs, [{ role: 'Category' }], isValueField(region)), 'Series')
  assert.equal(
    defaultWellForField(specs, [{ role: 'Category' }, { role: 'Series' }], isValueField(region)),
    'Y',
  )
  assert.equal(
    defaultWellForField(fallbackWellSpecs('slicer'), [], isValueField({ kind: 'column', dataType: 'double', summarizeBy: 'sum' })),
    'Values',
  )
})

test('repaint identity: bind/clear/sort change the fetch key before any generation bump', () => {
  const before = visualFieldsKey([{ role: 'Category', field: 'Region', displayName: 'Region', kind: 'column' }])
  const bound = visualFieldsKey([
    { role: 'Category', field: 'Region', displayName: 'Region', kind: 'column' },
    { role: 'Y', field: 'Sales', displayName: 'Sales', kind: 'aggregation' },
  ])
  assert.notEqual(before, bound, 'bind changes the identity')
  assert.equal(visualFieldsKey([{ role: 'Category', field: 'Region', displayName: 'Region', kind: 'column' }]), before)
  assert.notEqual(visualDataKey(1, 2, 'bars', 7, `${before}|`), visualDataKey(1, 2, 'bars', 7, `${bound}|`))
  assert.notEqual(visualDataKey(1, 2, 'bars', 7, `${bound}|`), visualDataKey(1, 2, 'bars', 7, `${bound}|sorted`))
  assert.notEqual(visualDataKey(1, 2, 'bars', 7, `${bound}|`), visualDataKey(1, 2, 'bars', 8, `${bound}|`))
  assert.equal(visualDataKey(1, 2, 'bars', 7, `${bound}|`), visualDataKey(1, 2, 'bars', 7, `${bound}|`))
})

test('repaint sequencing: only the newest reload applies, older answers never repaint', () => {
  const reloads = new LatestWins()
  const first = reloads.next()
  const second = reloads.next()
  assert.equal(reloads.isCurrent(second), true, 'newest reload applies')
  assert.equal(reloads.isCurrent(first), false, 'older reload resolving late is dropped')
  const third = reloads.next()
  assert.equal(reloads.isCurrent(third), true)
  assert.equal(reloads.isCurrent(second), false)
})

test('undo/redo labels: an older history answer never replaces the shown labels', () => {
  const shown = {
    revision: 5, dirty: true, canUndo: true, canRedo: false,
    undoLabel: 'Add Sales to visual', redoLabel: null,
  }
  const stale = {
    revision: 4, dirty: true, canUndo: true, canRedo: true,
    undoLabel: 'Add Region to visual', redoLabel: 'Add Sales to visual',
  }
  assert.equal(acceptHistory(shown, stale), false)
  assert.equal(acceptHistory(shown, { ...shown, dirty: false }), true)
  assert.equal(acceptHistory(shown, { ...shown, revision: 6, undoLabel: 'Deleted visual' }), true)
  assert.equal(acceptHistory(null, stale), true, 'first answer applies')
  const titles = historyTitles(shown)
  assert.match(titles.undo, /Undo Add Sales to visual/)
  assert.match(titles.redo, /Nothing to redo/)
})

test('render acceptance: post-action render wins, pre-action render never repaints', () => {
  const shown = { generation: 10, documentRevision: 5 }
  assert.equal(acceptRender(shown, { generation: 11, documentRevision: 6 }), true)
  assert.equal(acceptRender({ generation: 11, documentRevision: 6 }, { generation: 12, documentRevision: 5 }), false)
  assert.equal(acceptRender(shown, { generation: 11, documentRevision: 5 }), true)
  assert.equal(acceptRender(shown, { generation: 9, documentRevision: 5 }), false)
})
