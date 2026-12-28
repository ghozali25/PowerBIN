// Round-ten retest, area A: (1) a reload restores the document on
// screen (not the previous document's draft) and its saved slicer
// selection, (2) Power Query / design changes are undoable steps with
// fresh labels, (3) an edit landing while a canvas load flies is
// never swallowed as a duplicate trigger.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  clearStyleHistory,
  convertPage,
  getStyle,
  migrateStyleScope,
  redoStyleChange,
  setStyle,
  setStyleScope,
  styleHistoryState,
  undoStyleChange,
  FIDELITY,
} from '../src/lib/animated.ts'
import { draftRestoreForShow, readingStateSignature, ReadingStateTracker } from '../src/lib/autosave.ts'
import { CanvasLoadGate, pageStamp, type CanvasLoadKey } from '../src/lib/canvasEdit.ts'
import { HistoryGate, UndoTimeline, type HistoryState } from '../src/lib/editing.ts'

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

// (1) Reload restore: the shown document claims the draft slot.
test('draft restore: opening B after editing A restores B, not A draft', () => {
  const shown = draftRestoreForShow({
    isWeb: true,
    publishedSlug: null,
    path: '/data/uploads/report-b.pbix',
    draftDir: '/data/drafts/a1',
  })
  assert.equal(shown?.restorePath, '/data/uploads/report-b.pbix')
  assert.equal(shown?.clearDraftDir, true, "A's draft folder must not receive B's auto-save")
})

test('draft restore: blank document restores nothing until its draft exists', () => {
  const shown = draftRestoreForShow({
    isWeb: true,
    publishedSlug: null,
    path: 'Untitled',
    draftDir: '/data/drafts/a1',
  })
  assert.equal(shown?.restorePath, null)
  assert.equal(shown?.clearDraftDir, true)
})

test('draft restore: reopening the draft itself keeps its folder; published/desktop untouched', () => {
  const draft = draftRestoreForShow({
    isWeb: true,
    publishedSlug: null,
    path: '/data/drafts/a1/My Report.pbip',
    draftDir: '/data/drafts/a1',
  })
  assert.equal(draft?.restorePath, '/data/drafts/a1/My Report.pbip')
  assert.equal(draft?.clearDraftDir, false)
  assert.equal(
    draftRestoreForShow({ isWeb: true, publishedSlug: 'sales', path: '/x/y.pbix', draftDir: null }),
    null,
  )
  assert.equal(
    draftRestoreForShow({ isWeb: false, publishedSlug: null, path: '/x/y.pbix', draftDir: null }),
    null,
  )
})

// (1) Slicer South: the saved selection is the baseline, a change
// during the auto-save write stays dirty.
test('reading state: saved South selection is the baseline, not a change', () => {
  const tracker = new ReadingStateTracker()
  const south = readingStateSignature([{ kind: 'slicer', visual: 'region', summary: 'South', values: ['South'] }])
  // The backend's isDefault is state == saved initial state, saved
  // South included, so a reopened saved selection renders default.
  // (Round 13: a non-default first render is a change made before
  // the page was observed — baselining it lost range selections.)
  assert.equal(tracker.observe(south, true), false, 'first render is the saved state')
  assert.equal(tracker.isDirty, false)
  const north = readingStateSignature([{ kind: 'slicer', visual: 'region', summary: 'North', values: ['North'] }])
  assert.equal(tracker.observe(north, false), true, 'a real change schedules auto-save')
  assert.equal(tracker.isDirty, true)
})

test('reading state: selection changed during the write stays dirty', () => {
  const tracker = new ReadingStateTracker()
  const south = readingStateSignature([{ kind: 'slicer', visual: 'region', summary: 'South', values: ['South'] }])
  const north = readingStateSignature([{ kind: 'slicer', visual: 'region', summary: 'North', values: ['North'] }])
  tracker.observe(south, true)
  tracker.observe(north, false)
  const atWriteStart = tracker.signature
  // Reader clicks back to South while persist+save are in flight.
  tracker.observe(south, false)
  assert.equal(tracker.markSaved(atWriteStart), true, 'the in-flight write did not include South')
  assert.equal(tracker.isDirty, true)
  assert.equal(tracker.markSaved(tracker.signature), false)
  assert.equal(tracker.isDirty, false)
})

// (2) Undo labels: the freshest revision wins, not the newest start.
const hist = (revision: number, undoLabel: string, canUndo = true): HistoryState => ({
  revision,
  dirty: true,
  canUndo,
  canRedo: false,
  undoLabel,
  redoLabel: null,
})

test('history gate: held fresh label beats a later-started stale answer', () => {
  const gate = new HistoryGate()
  const shown = hist(1, 'Add slicer')
  const afterEdit = gate.next()
  const autosave = gate.next()
  // After-edit refresh reads the Power Query step and is held.
  assert.equal(gate.offer(afterEdit, shown, hist(3, "Power Query changes to 'Sales'")), null)
  // The auto-save refresh started later but snapshot revision 2 (no
  // undo step yet): applying it left Undo disabled/stale-labelled.
  const applied = gate.offer(autosave, shown, hist(2, 'Add slicer', false))
  assert.equal(applied?.undoLabel, "Power Query changes to 'Sales'")
  assert.equal(applied?.canUndo, true)
})

test('undo timeline: design pick after a document edit undoes first', () => {
  const timeline = new UndoTimeline()
  timeline.push({ kind: 'doc', label: "Power Query changes to 'Sales'" })
  timeline.push({ kind: 'style', label: 'Change design to Glow' })
  assert.equal(timeline.peekUndo()?.label, 'Change design to Glow')
  timeline.commitUndo()
  assert.equal(timeline.peekUndo()?.kind, 'doc')
  assert.equal(timeline.peekRedo()?.kind, 'style')
  // A new step truncates the redo side, whichever history held it.
  timeline.push({ kind: 'doc', label: 'Bind field' })
  assert.equal(timeline.peekRedo(), null)
  assert.equal(timeline.peekUndo()?.label, 'Bind field')
})

// (2) Design changes: scoped per document, one undo step each.
test('style scope: a design in one document never paints another', () => {
  clearStyleHistory()
  setStyleScope('/data/a/report.pbix')
  setStyle('Report', 'Page', 'bars', { ...FIDELITY })
  assert.equal(getStyle('Report', 'Page', 'bars').mode, 'fidelity')
  setStyleScope('/data/b/report.pbix')
  assert.equal(getStyle('Report', 'Page', 'bars').mode, 'animated', 'same names, other document')
  // Draft materialisation: styles follow the document to its new path.
  migrateStyleScope('/data/a/report.pbix', '/data/drafts/a1/Report.pbip')
  setStyleScope('/data/drafts/a1/Report.pbip')
  assert.equal(getStyle('Report', 'Page', 'bars').mode, 'fidelity')
  setStyleScope(null)
  clearStyleHistory()
})

test('style undo: design pick undoes and redoes with its label', () => {
  clearStyleHistory()
  setStyleScope('/data/undo/report.pbix')
  setStyle('Report', 'Page', 'bars', {
    mode: 'animated',
    chart: 'bar',
    effect: null,
    gaugeVariant: null,
    design: 'Glow',
    theme: null,
  })
  assert.equal(styleHistoryState().undoLabel, 'Change design to Glow')
  assert.equal(getStyle('Report', 'Page', 'bars').design, 'Glow')
  assert.equal(undoStyleChange(), 'Change design to Glow')
  assert.equal(getStyle('Report', 'Page', 'bars').design ?? null, null)
  assert.equal(styleHistoryState().canRedo, true)
  assert.equal(redoStyleChange(), 'Change design to Glow')
  assert.equal(getStyle('Report', 'Page', 'bars').design, 'Glow')
  setStyleScope(null)
  clearStyleHistory()
})

test('style undo: convert page is one step restoring every override', () => {
  clearStyleHistory()
  setStyleScope('/data/convert/report.pbix')
  setStyle('Report', 'Page', 'bars', { ...FIDELITY })
  clearStyleHistory()
  convertPage('Report', 'Page', 'animated')
  assert.equal(getStyle('Report', 'Page', 'bars').mode, 'animated')
  assert.equal(styleHistoryState().undoLabel, 'Apply animated style to the page')
  assert.equal(undoStyleChange(), 'Apply animated style to the page')
  assert.equal(getStyle('Report', 'Page', 'bars').mode, 'fidelity', 'per-visual override restored')
  setStyleScope(null)
  clearStyleHistory()
})

// (3) Stale frame: a second edit during a stamp-changed load queues.
const key = (over: Partial<CanvasLoadKey> = {}): CanvasLoadKey => ({
  pageKey: 'Report\0Page',
  reportId: 1,
  pageId: 2,
  stamp: 'bars\0slicer',
  dataVersion: 5,
  stampChanged: false,
  ...over,
})

test('load gate: second edit during a stamp-changed load queues a repaint', () => {
  const gate = new CanvasLoadGate()
  const added = key({ stampChanged: true, documentRevision: 7 })
  assert.equal(gate.request(added), 'run')
  // Power Query apply lands while that load flies: same stamp, data
  // version +1, but a newer document revision — not the same edit.
  const pq = key({ dataVersion: 6, documentRevision: 8 })
  assert.equal(gate.request(pq), 'queue')
  assert.equal(gate.finish(added), pq)
  // Unknown revision cannot prove same-edit either.
  const gate2 = new CanvasLoadGate()
  const first = key({ stampChanged: true })
  assert.equal(gate2.request(first), 'run')
  assert.equal(gate2.request(key({ dataVersion: 6 })), 'queue')
})

test('page stamp: bind, type and move edits change the stamp', () => {
  const visual = {
    name: 'bars',
    visualType: 'barChart',
    title: 'Sales',
    hidden: false,
    parentGroup: null,
    position: { x: 0, y: 0, width: 300, height: 200 },
    fields: [{ role: 'Y', field: 'Sales', displayName: 'Sales', kind: 'measure' }],
  }
  const base = pageStamp([visual])
  assert.notEqual(pageStamp([{ ...visual, fields: [] }]), base, 'unbind')
  assert.notEqual(pageStamp([{ ...visual, visualType: 'lineChart' }]), base, 'change type')
  assert.notEqual(
    pageStamp([{ ...visual, position: { ...visual.position, x: 40 } }]),
    base,
    'move',
  )
  assert.equal(pageStamp([{ ...visual }]), base, 'identical page, identical stamp')
})
