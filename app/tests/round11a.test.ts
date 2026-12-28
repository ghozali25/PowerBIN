// Round-eleven retest, area A: (1) slicer selection lost on reload,
// (2) Power Query applied steps lost on reload, (3) one-frame stale
// render after actions, (4) pane scroll carried across documents.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ReadingStateTracker, TrailingRunner, readingStateSignature } from '../src/lib/autosave.ts'
import { CanvasLoadGate, acceptRender, type CanvasLoadKey } from '../src/lib/canvasEdit.ts'
import {
  appendPqSteps,
  clearPqSteps,
  loadPqSteps,
  migratePqSteps,
} from '../src/lib/powerQuery.ts'
import { resetPaneScroll, type ScrollableLike } from '../src/lib/paneScroll.ts'

const store = new Map<string, string>()
;(globalThis as Record<string, unknown>).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => {
    store.set(k, v)
  },
  removeItem: (k: string) => {
    store.delete(k)
  },
}

const sig = (value: string) =>
  readingStateSignature([{ kind: 'slicer', visual: 'region', summary: value, values: [value] }])

// (1) A selection on page B stays dirty when page A (default) renders
// again before the auto-save debounce fires.
test('reading state: default page render does not cancel another page selection', () => {
  const tracker = new ReadingStateTracker()
  tracker.observe(sig('All'), true, 'Report\0A')
  tracker.observe(sig('All'), true, 'Report\0B')
  assert.equal(tracker.observe(sig('South'), false, 'Report\0B'), true)
  assert.equal(tracker.isDirty, true)
  // Navigate back to A before the 2s debounce: A is at its saved
  // default, but B's South selection is still unsaved.
  assert.equal(tracker.observe(sig('All'), true, 'Report\0A'), false)
  assert.equal(tracker.isDirty, true, "B's selection must survive A's default render")
  const atWrite = tracker.signature
  assert.equal(tracker.markSaved(atWrite), false)
  assert.equal(tracker.isDirty, false)
})

test('reading state: selection during the write stays dirty per page', () => {
  const tracker = new ReadingStateTracker()
  tracker.observe(sig('All'), true, 'Report\0A')
  tracker.observe(sig('South'), false, 'Report\0A')
  const atWrite = tracker.signature
  tracker.observe(sig('North'), false, 'Report\0A')
  assert.equal(tracker.markSaved(atWrite), true)
  assert.equal(tracker.isDirty, true)
})

// (1) A request during a write queues one trailing run, not dropped.
test('trailing runner: request during a write runs once after it', async () => {
  const runner = new TrailingRunner()
  const runs: string[] = []
  let release!: () => void
  const gate = new Promise<void>((r) => (release = r))
  const first = runner.run(async () => {
    runs.push('first')
    await gate
  })
  assert.equal(await runner.run(async () => { runs.push('second') }), 'queued')
  assert.equal(await runner.run(async () => { runs.push('third') }), 'queued')
  release()
  assert.equal(await first, 'ran')
  assert.deepEqual(runs, ['first', 'third'], 'exactly one trailing run, the latest task')
  assert.equal(runner.busy, false)
})

test('trailing runner: clean re-check inside the task makes trailing a no-op', async () => {
  const runner = new TrailingRunner()
  let dirty = true
  let saves = 0
  const task = async () => {
    if (!dirty) return
    dirty = false
    saves++
  }
  await runner.run(task)
  await runner.run(task)
  assert.equal(saves, 1)
})

// (2) Applied steps survive a reload (new dialog, same browser) and
// accumulate across Close & Apply sessions, scoped per document.
test('pq steps: appended steps reload, accumulate, and stay scoped', () => {
  store.clear()
  assert.deepEqual(loadPqSteps('/data/a/report.pbip', 'Sales'), [])
  appendPqSteps('/data/a/report.pbip', 'Sales', ['Removed column Notes'])
  appendPqSteps('/data/a/report.pbip', 'Sales', ['Filtered Region equals South'])
  assert.deepEqual(loadPqSteps('/data/a/report.pbip', 'Sales'), [
    'Removed column Notes',
    'Filtered Region equals South',
  ])
  assert.deepEqual(loadPqSteps('/data/b/report.pbip', 'Sales'), [], 'other document, same table name')
  assert.deepEqual(loadPqSteps('/data/a/report.pbip', 'Returns'), [])
  assert.deepEqual(loadPqSteps(null, 'Sales'), [])
})

test('pq steps: migrate follows draft materialisation; clear drops replaced table', () => {
  store.clear()
  appendPqSteps('Untitled', 'Sales', ['Sorted by Amount descending'])
  migratePqSteps('Untitled', '/data/drafts/a1/Report.pbip')
  assert.deepEqual(loadPqSteps('Untitled', 'Sales'), [])
  assert.deepEqual(loadPqSteps('/data/drafts/a1/Report.pbip', 'Sales'), [
    'Sorted by Amount descending',
  ])
  clearPqSteps('/data/drafts/a1/Report.pbip', 'Sales')
  assert.deepEqual(loadPqSteps('/data/drafts/a1/Report.pbip', 'Sales'), [])
})

test('pq steps: corrupt storage reads as no steps', () => {
  store.set('powerbin.powerQuerySteps', '{not json')
  assert.deepEqual(loadPqSteps('/x', 'Sales'), [])
  store.set('powerbin.powerQuerySteps', JSON.stringify({ k: [1, 'ok', null] }))
  assert.deepEqual(loadPqSteps('/x', 'Sales'), [])
})

// (3) A load superseded by a queued trailing load must not paint.
const key = (over: Partial<CanvasLoadKey> = {}): CanvasLoadKey => ({
  pageKey: 'Report\0Page',
  reportId: 1,
  pageId: 2,
  stamp: 'bars',
  dataVersion: 5,
  stampChanged: false,
  ...over,
})

test('load gate: hasTrailing marks the superseded in-flight load', () => {
  const gate = new CanvasLoadGate()
  const first = key({ stampChanged: true, documentRevision: 7 })
  assert.equal(gate.request(first), 'run')
  assert.equal(gate.hasTrailing(first), false)
  const second = key({ dataVersion: 6, documentRevision: 8 })
  assert.equal(gate.request(second), 'queue')
  assert.equal(gate.hasTrailing(first), true, 'first render must not paint over the pending edit')
  assert.equal(gate.finish(first), second)
  assert.equal(gate.hasTrailing(second), false)
})

test('accept render: equal generation never repaints', () => {
  const shown = { generation: 41, documentRevision: 7 }
  assert.equal(acceptRender(shown, { generation: 41, documentRevision: 7 }), false)
  assert.equal(acceptRender(shown, { generation: 42, documentRevision: 7 }), true)
  assert.equal(acceptRender(shown, { generation: 40, documentRevision: 7 }), false)
  assert.equal(acceptRender(null, { generation: 41, documentRevision: 7 }), true)
})

// (4) Pane scroll resets, descendants included.
test('pane scroll: reset clears content and nested scrollers', () => {
  const tree: ScrollableLike = { scrollTop: 480, scrollLeft: 12 }
  const gallery: ScrollableLike = { scrollTop: 0, scrollLeft: 0 }
  const root: ScrollableLike = {
    scrollTop: 900,
    scrollLeft: 30,
    querySelectorAll: () => [tree, gallery],
  }
  resetPaneScroll(root)
  assert.equal(root.scrollTop, 0)
  assert.equal(root.scrollLeft, 0)
  assert.equal(tree.scrollTop, 0)
  assert.equal(tree.scrollLeft, 0)
  resetPaneScroll(null)
  resetPaneScroll(undefined)
})
