import assert from 'node:assert/strict'
import test from 'node:test'
import { dropdownIntentAfterClick, dropdownsToReopen, parseHit, shouldReopenDropdown } from '../src/lib/canvas.ts'
import { CanvasLoadGate, type CanvasLoadKey } from '../src/lib/canvasEdit.ts'
import { HistoryGate, historyTitles, type HistoryState } from '../src/lib/editing.ts'

// (3) Undo/redo labels lagging one step: overlapping history refreshes.
const hist = (revision: number, undoLabel: string, redoLabel: string | null = null): HistoryState => ({
  revision,
  dirty: true,
  canUndo: true,
  canRedo: redoLabel != null,
  undoLabel,
  redoLabel,
})

test('history gate: newest refresh failing releases the held fresh label', () => {
  const gate = new HistoryGate()
  const shown = hist(1, 'Add slicer')
  const older = gate.next() // after-edit refresh, reads revision 2
  const newer = gate.next() // autosave refresh started after it
  // The older answer lands first and is held, not dropped.
  assert.equal(gate.offer(older, shown, hist(2, 'Bind field')), null)
  // The newer refresh fails/cancels: the held label applies instead of
  // staying on 'Add slicer' until the next action.
  const applied = gate.fail(newer, shown)
  assert.equal(applied?.undoLabel, 'Bind field')
  assert.equal(historyTitles(applied).undo, 'Undo Bind field (Ctrl+Z)')
})

test('history gate: newest answer wins, stale revision never repaints', () => {
  const gate = new HistoryGate()
  const shown = hist(2, 'Bind field')
  const older = gate.next()
  const newer = gate.next()
  assert.equal(gate.offer(newer, shown, hist(3, 'Move visual', 'Bind field'))?.undoLabel, 'Move visual')
  // The older refresh resolving late with the previous step is dropped.
  assert.equal(gate.offer(older, hist(3, 'Move visual'), hist(2, 'Bind field')), null)
  // A held answer older than what is shown by fail time is dropped too.
  const gate2 = new HistoryGate()
  const a = gate2.next()
  const b = gate2.next()
  assert.equal(gate2.offer(a, shown, hist(3, 'Move visual')), null)
  assert.equal(gate2.fail(b, hist(4, 'Delete visual')), null)
})

test('history gate: single refresh applies at once, equal revision updates dirty', () => {
  const gate = new HistoryGate()
  const token = gate.next()
  const next = { ...hist(2, 'Bind field'), dirty: false }
  assert.equal(gate.offer(token, hist(2, 'Bind field'), next), next)
  const gate2 = new HistoryGate()
  assert.equal(gate2.fail(gate2.next(), hist(2, 'Bind field')), null)
})

// (7) Slicer dropdown closing itself during Updating…
const closed = [{ visual: 'year', dropdownOpen: false, slicerMode: 'dropdown' }]
const open = [{ visual: 'year', dropdownOpen: true, slicerMode: 'dropdown' }]

test('dropdown reopen: a second closed render does not plan a second toggle', () => {
  const intent = dropdownIntentAfterClick(new Set(), parseHit('year|button'), new Set())
  assert.deepEqual(dropdownsToReopen(intent, closed), ['year'])
  // While that toggle is queued/in flight, another Updating… render that
  // still shows it closed must not enqueue the toggle that closes it again.
  assert.deepEqual(dropdownsToReopen(intent, closed, new Set(['year'])), [])
})

test('dropdown reopen: execution-time check skips an already reopened dropdown', () => {
  const intent = new Set(['year'])
  assert.equal(shouldReopenDropdown(intent, closed, 'year'), true)
  assert.equal(shouldReopenDropdown(intent, open, 'year'), false)
  // Reader closed it (Esc / toggle / outside click): intent gone, no toggle.
  assert.equal(shouldReopenDropdown(new Set(), closed, 'year'), false)
  // Visual deleted or no longer a dropdown slicer: dropped, not reopened.
  assert.equal(shouldReopenDropdown(intent, [], 'year'), false)
  assert.equal(shouldReopenDropdown(intent, [{ visual: 'year', dropdownOpen: false, slicerMode: 'list' }], 'year'), false)
})

// (4) New slicer not selected / slow paint: one edit, one canvas load.
const key = (over: Partial<CanvasLoadKey> = {}): CanvasLoadKey => ({
  pageKey: 'Report\0Page',
  reportId: 1,
  pageId: 2,
  stamp: 'bars',
  dataVersion: 5,
  stampChanged: false,
  ...over,
})

test('load gate: adding a slicer paints once, the data bump does not re-render', () => {
  const gate = new CanvasLoadGate()
  // Views reload after the add: stamp gained the slicer, load runs.
  const added = key({ stamp: 'bars\0slicer', stampChanged: true, documentRevision: 7 })
  assert.equal(gate.request(added), 'run')
  // afterEdit then bumps the data version: same page, same stamp, +1,
  // same document revision — provably the same edit.
  assert.equal(gate.request(key({ stamp: 'bars\0slicer', dataVersion: 6, documentRevision: 7 })), 'skip')
  assert.equal(gate.finish(added), null)
})

test('load gate: duplicate triggers skip, remapped ids still get a load', () => {
  const gate = new CanvasLoadGate()
  const first = key()
  assert.equal(gate.request(first), 'run')
  assert.equal(gate.request(key()), 'skip')
  const remapped = key({ pageId: 9 })
  assert.equal(gate.request(remapped), 'queue')
  assert.equal(gate.finish(first), remapped)
  assert.equal(gate.finish(remapped), null)
})

test('load gate: a real data refresh during a load queues one trailing paint', () => {
  const gate = new CanvasLoadGate()
  const first = key()
  assert.equal(gate.request(first), 'run')
  const refresh = key({ dataVersion: 6 })
  assert.equal(gate.request(refresh), 'queue')
  // A further bump replaces the trailing load; only the latest paints.
  const latest = key({ dataVersion: 7 })
  assert.equal(gate.request(latest), 'queue')
  assert.equal(gate.finish(first), latest)
  assert.equal(gate.finish(latest), null)
})

test('load gate: another page runs at once and a stale finish clears nothing', () => {
  const gate = new CanvasLoadGate()
  const first = key()
  assert.equal(gate.request(first), 'run')
  const other = key({ pageKey: 'Report\0Other', pageId: 3 })
  assert.equal(gate.request(other), 'run')
  assert.equal(gate.finish(first), null)
  assert.equal(gate.finish(other), null)
  // After finishing, the next trigger runs again.
  assert.equal(gate.request(key({ dataVersion: 6 })), 'run')
})
