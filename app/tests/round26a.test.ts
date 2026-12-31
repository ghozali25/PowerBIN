import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  crossFilterFromSelections,
  crossFilterIndices,
  crossWantedAfterClick,
  pointClickVerdict,
  selectionValuesInclude,
} from '../src/lib/dashboard.ts'
import { syncPointSelection } from '../src/lib/canvasEdit.ts'

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

test('cross-filter selection is kind crossFilter only, never drillthrough', () => {
  const selections = [
    { kind: 'slicer', visual: 's1', values: ['West'] },
    { kind: 'drillthrough', visual: 'chart', values: ['Camping'] },
  ]
  assert.equal(crossFilterFromSelections(selections), null)
  assert.deepEqual(
    crossFilterFromSelections([...selections, { kind: 'crossFilter', visual: 'chart', values: ['Hiking'] }]),
    { visual: 'chart', values: ['Hiking'] },
  )
})

test('joined multi-field, date and numeric values match their label', () => {
  // Acme Camping: a point over Category+Channel reports one joined text.
  assert.equal(selectionValuesInclude(['Camping, Online'], 'Camping'), true)
  assert.equal(selectionValuesInclude(['Camping, Online'], 'Hiking'), false)
  assert.equal(selectionValuesInclude(['2025-03-01'], '3/1/2025'), true)
  assert.equal(selectionValuesInclude(['2025'], '2,025'), true)
  assert.equal(selectionValuesInclude(['Retail'], 'Outlet'), false)
})

test('highlight indices restore from engine values', () => {
  assert.deepEqual(
    crossFilterIndices(['Camping, Online'], ['Apparel', 'Camping', 'Hiking']),
    [1],
  )
  assert.deepEqual(crossFilterIndices(['Camping', 'Hiking'], ['Apparel', 'Camping', 'Hiking']), [1, 2])
})

test('re-clicking a leaked engine selection toggles off, not failure', () => {
  const engine = { visual: 'chart', values: ['Camping'] }
  // No local highlight after view/editor/page switch: plain re-click clears.
  assert.equal(crossWantedAfterClick(engine, 'chart', 'Camping', false), false)
  assert.equal(crossWantedAfterClick(engine, 'chart', 'Hiking', false), true)
  assert.equal(crossWantedAfterClick(engine, 'other', 'Camping', false), true)
  assert.equal(crossWantedAfterClick(null, 'chart', 'Camping', false), true)
  // One of several: plain click isolates, ctrl click removes one.
  const multi = { visual: 'chart', values: ['Camping', 'Hiking'] }
  assert.equal(crossWantedAfterClick(multi, 'chart', 'Camping', false), true)
  assert.equal(crossWantedAfterClick(multi, 'chart', 'Camping', true), true)
  assert.equal(crossWantedAfterClick(engine, 'chart', 'Camping', true), false)
})

test('unchanged click (no page returned) is never an error verdict', () => {
  assert.equal(pointClickVerdict({
    pageReturned: false, wantCross: true, sel: null, visual: 'chart', label: 'Camping',
  }), 'unchanged')
  assert.equal(pointClickVerdict({
    pageReturned: true, wantCross: true,
    sel: { visual: 'chart', values: ['Camping, Online'] }, visual: 'chart', label: 'Camping',
  }), 'ok')
  assert.equal(pointClickVerdict({
    pageReturned: true, wantCross: true,
    sel: { visual: 'chart', values: ['Outlet'] }, visual: 'chart', label: 'Retail',
  }), 'mismatch')
  assert.equal(pointClickVerdict({
    pageReturned: true, wantCross: false, sel: null, visual: 'chart', label: 'Camping',
  }), 'ok')
  assert.equal(pointClickVerdict({
    pageReturned: true, wantCross: true, sel: null, visual: 'chart', label: 'Camping',
  }), 'mismatch')
})

test('editor highlight sync matches joined values by component', () => {
  const local = { chart: [1] }
  assert.deepEqual(
    syncPointSelection(local, [{ kind: 'crossFilter', visual: 'chart', values: ['Camping, Online'] }], { chart: ['Camping'] }),
    { chart: [1] },
  )
  assert.deepEqual(
    syncPointSelection(local, [{ kind: 'crossFilter', visual: 'chart', values: ['Hiking'] }], { chart: ['Camping'] }),
    {},
  )
})

test('view: engine cross drives Clear, async results are page-guarded', () => {
  const dash = src('../src/components/views/DashboardView.svelte')
  assert.match(dash, /engineCross !== null \|\|/)
  assert.match(dash, /engineCross = crossFilterFromSelections\(r\.value\.selections\)/)
  // In-flight click landing after a page switch is dropped, not shown there.
  assert.match(dash, /if \(stale\(\)\) return/)
  assert.match(dash, /backend\.canvasClick\(reportId, pageId, hitId, mods\)/)
  assert.ok(!dash.includes("s.kind !== 'slicer'"), 'drillthrough is not a cross-filter')
  // Own interaction skips the duplicate full-page hydrate render.
  assert.match(dash, /gen === ownGeneration/)
  const canvas = src('../src/components/views/ReportCanvas.svelte')
  assert.match(canvas, /crossWantedAfterClick\(engineCrossBefore/)
  assert.match(canvas, /animatedSelected = \{\}\n        animatedSelectedLabels = \{\}/)
  const pkg = src('../package.json')
  assert.match(pkg, /round26a\.test\.ts/)
})
