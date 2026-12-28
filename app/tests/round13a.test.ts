// Round-thirteen retest, area A (persistence/autosave):
// (1) Reload lost an Excel document's added Page 2 (slicer + chart)
//     and its Power Query Margin column: a shared draft slot let a
//     PBIX auto-save claim/overwrite the Excel draft, an edit whose
//     views reload was superseded never scheduled its auto-save, and
//     a stale-clean history skipped the write.
// (2) Zoom fit persisted per document but a range slicer selection
//     did not: a non-default first render was baselined as saved,
//     and dashboard changes during a write were marked saved.
// (3) Problems count fluctuated: order/dedupe depended on report
//     timing and mounts shared registry entries.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  ReadingStateTracker,
  documentIdentity,
  draftSlotForDocument,
  parseDraftRegistry,
  readingStateSignature,
  restorePathForBoot,
  reusableDraftDir,
  upsertDraftSlot,
} from '../src/lib/autosave.ts'
import {
  clearVisualProblems,
  mergeProblems,
  nextVisualProblemsKey,
  reportVisualProblems,
  toProblems,
  visualFallbackProblems,
  visualProblemsSnapshot,
  type Problem,
} from '../src/lib/problems.ts'

const app = readFileSync(new URL('../src/App.svelte', import.meta.url), 'utf8')

// (1) Draft identity: bare names never key a slot; paths and slugs do.
test('draft identity: session for bare names, path/slug otherwise', () => {
  assert.equal(documentIdentity({ publishedSlug: null, path: 'Untitled', docId: 'd1' }), 'session:d1')
  assert.equal(documentIdentity({ publishedSlug: null, path: 'Sales.xlsx', docId: 'd2' }), 'session:d2')
  assert.equal(
    documentIdentity({ publishedSlug: null, path: '/uploads/a/Sales.pbix', docId: 'd3' }),
    'path:/uploads/a/Sales.pbix',
  )
  assert.equal(documentIdentity({ publishedSlug: 'sales', path: '/x/y.pbix', docId: 'd4' }), 'slug:sales')
})

// (1) The Excel draft survives a PBIX claiming the reload pointer:
// each document keeps its own slot and folder.
test('draft registry: PBIX slot does not clobber the Excel draft', () => {
  const excel = documentIdentity({ publishedSlug: null, path: 'Untitled', docId: 'd1' })
  const pbix = documentIdentity({ publishedSlug: null, path: '/uploads/FMCG.pbix', docId: 'd2' })
  let registry = upsertDraftSlot({}, excel, { path: '/drafts/excel/Report.pbip', dir: '/drafts/excel' })
  registry = upsertDraftSlot(registry, pbix, { path: '/uploads/FMCG.pbix', dir: null })
  // Reload reopens the document last shown (the PBIX)…
  assert.equal(restorePathForBoot({ registry, lastIdentity: pbix, legacyPath: '/drafts/excel/Report.pbip' }), '/uploads/FMCG.pbix')
  // …and the Excel draft is intact when it is reopened, found by its
  // draft path even though its identity is now that path.
  const reopened = documentIdentity({ publishedSlug: null, path: '/drafts/excel/Report.pbip', docId: 'd9' })
  assert.deepEqual(draftSlotForDocument(registry, reopened, '/drafts/excel/Report.pbip'), {
    path: '/drafts/excel/Report.pbip',
    dir: '/drafts/excel',
  })
  assert.equal(restorePathForBoot({ registry, lastIdentity: excel, legacyPath: null }), '/drafts/excel/Report.pbip')
})

test('draft registry: blank/closed last document reopens nothing, legacy only pre-registry', () => {
  const registry = upsertDraftSlot({}, 'session:d1', { path: null, dir: null })
  // The legacy pointer still names an older document's draft: it must
  // not resurrect it over the blank document on screen.
  assert.equal(restorePathForBoot({ registry, lastIdentity: 'session:d1', legacyPath: '/old/Report.pbip' }), null)
  assert.equal(restorePathForBoot({ registry: {}, lastIdentity: null, legacyPath: '/old/Report.pbip' }), '/old/Report.pbip')
  assert.deepEqual(parseDraftRegistry('{nope'), {})
  assert.deepEqual(parseDraftRegistry('{"a":{"path":1,"dir":"/d"},"b":null}'), { a: { path: null, dir: '/d' } })
})

// (1) A converting auto-save only reuses its own folder.
test('draft dir reuse: never another document folder', () => {
  const base = { path: 'FMCG.pbix', slot: null, legacyDir: '/drafts/excel', legacyOwner: 'session:d1' }
  assert.equal(reusableDraftDir({ ...base, identity: 'session:d2' }), null, 'PBIX must not write into the Excel draft')
  assert.equal(reusableDraftDir({ ...base, identity: 'session:d1' }), '/drafts/excel', 'its owner reuses it')
  assert.equal(
    reusableDraftDir({ identity: 'path:/drafts/excel/Report.pbip', path: '/drafts/excel/Report.pbip', slot: null, legacyDir: '/drafts/excel', legacyOwner: null }),
    '/drafts/excel',
    'the document already living in the legacy folder reuses it',
  )
  assert.equal(
    reusableDraftDir({ identity: 'session:d2', path: 'FMCG.pbix', slot: { path: null, dir: '/drafts/pbix' }, legacyDir: '/drafts/excel', legacyOwner: 'session:d1' }),
    '/drafts/pbix',
    'its own slot folder wins',
  )
})

// (1) App wiring: schedule before the reload, fresh dirty check,
// per-document slots, flush on hide not gated on stale history.
test('app: afterEdit schedules before reload; autosave reads dirty fresh', () => {
  const afterEdit = app.slice(app.indexOf('async function afterEdit'), app.indexOf('// Auto-save (web)'))
  assert.ok(afterEdit.indexOf('scheduleAutosave()') < afterEdit.indexOf('backend.loadViews'), 'schedule precedes the reload')
  assert.match(afterEdit, /if \(!viewReloads\.isCurrent\(mine\)\) \{\s+scheduleAutosave\(\)/)
  assert.match(app, /async function documentDirty\(\)/)
  assert.match(app, /if \(!\(await documentDirty\(\)\) && !readingTracker\.isDirty/)
  assert.match(app, /writeDraftSlot\(identity/)
  assert.match(app, /reusableDraftDir\(\{/)
  assert.match(app, /restorePathForBoot\(\{/)
  assert.doesNotMatch(app, /draftRestoreForShow/)
  const flush = app.slice(app.indexOf('const flushOnHide'), app.indexOf('window.addEventListener(\'pagehide\''))
  assert.doesNotMatch(flush, /history\?\.dirty/)
})

// (2) Range selection: signature differs per bound, and a non-default
// first render is a change to save, not the saved baseline.
const rangeSig = (summary: string) =>
  readingStateSignature([{ kind: 'slicer', visual: 'amount', summary, values: [] }])

test('range slicer: bounds change the reading signature', () => {
  assert.notEqual(rangeSig('is between 1 and 10'), rangeSig('is between 1 and 20'))
  assert.notEqual(rangeSig('is between 1 and 10'), rangeSig(''))
})

test('reading state: non-default first render schedules, default baselines', () => {
  const tracker = new ReadingStateTracker()
  // Range already set before this page was ever observed here.
  assert.equal(tracker.observe(rangeSig('is between 1 and 10'), false, 'Report\0Page 2'), true)
  assert.equal(tracker.isDirty, true)
  const atWrite = tracker.signature
  assert.equal(tracker.markSaved(atWrite), false)
  // A saved selection reopened: default render, no spurious save.
  const reopened = new ReadingStateTracker()
  assert.equal(reopened.observe(rangeSig('is between 1 and 10'), true, 'Report\0Page 2'), false)
  assert.equal(reopened.isDirty, false)
  // Clearing it afterwards is a change again.
  assert.equal(reopened.observe(rangeSig(''), false, 'Report\0Page 2'), true)
})

// (2) Dashboard range change during a write stays dirty.
test('reading state: dashboard change during the write is not marked saved', () => {
  const tracker = new ReadingStateTracker()
  assert.equal(tracker.markDirty('', '1'), true)
  const atWrite = tracker.signature
  assert.equal(tracker.markDirty('', '2'), true, 'second change schedules again')
  assert.equal(tracker.markSaved(atWrite), true, 'unsaved reading state remains')
  assert.equal(tracker.isDirty, true)
  assert.equal(tracker.markSaved(tracker.signature), false)
})

// (2) Zoom: default 100% intact, fit choice per document only.
test('zoom: default 100% intact, choice keyed per document in App', () => {
  const shell = readFileSync(new URL('../src/lib/shell.ts', import.meta.url), 'utf8')
  assert.match(shell, /DEFAULT_ZOOM_CHOICE: ZoomChoice = \{ mode: 'actual', percent: 100 \}/)
  // The saved choice is read/written under the document's own key
  // (slug or path), never a shared one.
  assert.match(app, /zoomStorageKey\(publishedSlug \?\? summary\.path/)
  assert.match(app, /zoomStorageKey\(publishedSlug \?\? path/)
})

// (3) Problems: same findings, any report order, same list and count.
test('problems: deterministic order and dedupe regardless of input order', () => {
  const finding = (rule: string, severity: string, message: string) =>
    ({ rule, severity, message, suggestion: null, object: null, origin: null }) as never
  const a = toProblems([finding('B2', 'warning', 'second'), finding('A1', 'error', 'first'), finding('A1', 'error', 'first')])
  const b = toProblems([finding('A1', 'error', 'first'), finding('A1', 'error', 'first'), finding('B2', 'warning', 'second')])
  assert.deepEqual(a, b)
  assert.equal(a.length, 2)
  assert.equal(a[0].rule, 'A1')
})

test('problems: merge and fallback dedupe identical entries', () => {
  const fallbacks = [
    { kind: 'non-geo' as const, visual: 'Store map', chart: 'choropleth', total: 4, matched: 0 },
    { kind: 'non-geo' as const, visual: 'Store map', chart: 'choropleth', total: 4, matched: 0 },
  ]
  const visual = visualFallbackProblems(fallbacks)
  assert.equal(visual.length, 1)
  const lint: Problem[] = [{ ...visual[0] }]
  assert.equal(mergeProblems(lint, visual).length, 1, 'island + host report of one fallback counts once')
})

test('problems: two mounts of one visual do not clear each other', () => {
  const base = 'visual:Report/Page 2/storeMap'
  const first = nextVisualProblemsKey(base)
  const second = nextVisualProblemsKey(base)
  assert.notEqual(first, second)
  const problems = visualFallbackProblems([
    { kind: 'svg-fallback', visual: 'Store map', chart: 'choropleth' },
  ])
  reportVisualProblems(first, problems)
  reportVisualProblems(second, problems)
  assert.equal(visualProblemsSnapshot().length, 1, 'identical mounts collapse to one entry')
  clearVisualProblems(first)
  assert.equal(visualProblemsSnapshot().length, 1, 'unmounting one mount keeps the other entry')
  clearVisualProblems(second)
  assert.equal(visualProblemsSnapshot().length, 0)
})
