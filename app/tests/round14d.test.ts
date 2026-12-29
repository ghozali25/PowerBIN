import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { chartData, renderAnimated, visualDataReady, visualDataRetryDelay } from '../src/lib/animated.ts'
import { documentTitle, saveStateLabel } from '../src/lib/autosave.ts'
import { paneResetKey } from '../src/lib/paneScroll.ts'

// Round 14 area D: (1) stale render held 2-4s with a fabricated
// Count=1 while real values were in flight; (2) autosave
// title/status/guidance claimed saved / dropped the renamed title /
// promised a folder the browser cannot open; (3) pane scroll
// carried across a page switch (or reset where it should not).

test('labels-only payload: no visual may draw a fabricated Count', () => {
  const labelsOnly = chartData('Category,Sales\nOnline,\nRetail,\n')
  // Roles the old value-role allowlist did not name, and unknown
  // kinds: their transient payload drew Count=1 per label.
  for (const fields of [
    [{ role: 'Category', kind: 'column' }, { role: 'Analyze', kind: 'unknown' }],
    [{ role: 'Category', kind: 'column' }, { role: 'Target', kind: 'column' }],
    [{ role: 'Location', kind: 'column' }, { role: 'Size', kind: 'unknown' }],
    [], // unknown binding is not category-only
  ]) {
    assert.equal(visualDataReady('bar', fields, labelsOnly), false, JSON.stringify(fields))
  }
  // Category-only has no true value either (round 15): the
  // summarized rows are distinct categories, so Count=1 fabricated
  // the axis and tooltip. Real series are ready.
  assert.equal(visualDataReady('bar', [{ role: 'Category', kind: 'column' }], labelsOnly), false)
  assert.equal(visualDataReady('bar',
    [{ role: 'Category', kind: 'column' }, { role: 'Legend', kind: 'column' }], labelsOnly), false)
  assert.equal(visualDataReady('bar',
    [{ role: 'Category', kind: 'column' }, { role: 'Analyze', kind: 'unknown' }],
    chartData('Category,Sales\nOnline,10\nRetail,5\n')), true)
  // The defence in the renderer: expectSeries never invents Count.
  const svg = renderAnimated('bar', labelsOnly, { width: 400, height: 300, expectSeries: true })
  assert.ok(!svg.includes('Count'), 'no fabricated Count series')
})

test('stale hold is capped near 2s, early retries sooner', () => {
  const delays = [0, 1, 2, 3, 4, 5].map(visualDataRetryDelay)
  assert.deepEqual(delays, [150, 300, 600, 1000, null, null])
  const total = delays.filter((d): d is number => d !== null).reduce((a, b) => a + b, 0)
  assert.ok(total <= 2100, `stale hold ${total}ms (was up to ~11.6s)`)
  const visual = readFileSync(new URL('../src/components/AnimatedVisual.svelte', import.meta.url), 'utf8')
  assert.ok(!visual.includes('400 + attempt * 300'), 'old 8-attempt backoff gone')
  assert.ok(!visual.includes('500 + attempt * 500'), 'old error/empty backoff gone')
  assert.equal(visual.match(/visualDataRetryDelay\(attempt\)/g)?.length, 3,
    'not-ready, error and empty retries share the capped schedule')
})

test('a save does not re-render the page it just wrote', () => {
  const app = readFileSync(new URL('../src/App.svelte', import.meta.url), 'utf8')
  assert.ok(app.includes("if (source === 'save') await historyRefresh"),
    'afterEdit(save) skips the data-version bump / full refetch')
})

test('save state: unsaved work never reads as saved', () => {
  const base = { isSample: false, saving: false, saveError: '', savedAt: '14:02', dirty: false, pending: false }
  assert.equal(saveStateLabel(base), 'Saved 14:02')
  assert.equal(saveStateLabel({ ...base, dirty: true, pending: true }), 'Auto-save pending…')
  assert.equal(saveStateLabel({ ...base, dirty: true }), 'Unsaved changes')
  assert.equal(saveStateLabel({ ...base, dirty: true, saveError: 'x' }), 'Auto-save failed')
  assert.equal(saveStateLabel({ ...base, saving: true, dirty: true }), 'Saving…')
  assert.equal(saveStateLabel({ ...base, savedAt: '' }), 'Auto-save on')
  assert.equal(saveStateLabel({ ...base, isSample: true, dirty: true }), 'Sample · read-only')
  const app = readFileSync(new URL('../src/App.svelte', import.meta.url), 'utf8')
  assert.ok(app.includes('saveStateLabel({ isSample, saving, saveError, savedAt'),
    'title bar uses the shared label')
  assert.ok(app.includes('if (autosaveTimer) { clearTimeout(autosaveTimer); autosaveTimer = null }\n    autosavePending = false'),
    'clearing the debounce also clears the pending label (and does not recurse)')
  assert.ok(app.includes('let selectionDirty = $state(false)'),
    'selection dirtiness is reactive, so the label updates on a slicer click')
})

test('renamed title survives to the title bar and Publish', () => {
  assert.equal(documentTitle({ publishedTitle: 'Pub', pendingTitle: 'Pend', fileName: 'f' }), 'Pub')
  assert.equal(documentTitle({ publishedTitle: null, pendingTitle: 'Pend', fileName: 'f' }), 'Pend')
  assert.equal(documentTitle({ publishedTitle: null, pendingTitle: null, fileName: 'f' }), 'f')
  assert.equal(documentTitle({ publishedTitle: null, pendingTitle: null, fileName: null }), null)
  const app = readFileSync(new URL('../src/App.svelte', import.meta.url), 'utf8')
  assert.ok(app.includes('pendingTitle = title'), 'rename stores the title')
  assert.ok(app.includes('publishTitle={pendingTitle ?? (doc ? displayDocName'),
    'Publish form offers the renamed title, not the file name again')
  assert.ok(!app.includes('will be used when you publish'),
    'the old promise-without-storage guidance is gone')
  assert.ok(app.includes("publishedSlug ? 'Rename dashboard' : 'Rename document'"),
    'unpublished rename is not labelled a dashboard rename')
})

test('web guidance does not promise a folder the browser cannot open', () => {
  const app = readFileSync(new URL('../src/App.svelte', import.meta.url), 'utf8')
  assert.ok(app.includes('Blank report'), 'welcome offers a blank report on web')
  const backstage = readFileSync(
    new URL('../src/components/shell/Backstage.svelte', import.meta.url), 'utf8')
  assert.ok(!backstage.includes('already on this server'),
    'no claim that Open folder reads a server folder (it uploads a file)')
  assert.ok(backstage.includes('Folders cannot be opened in the browser yet'))
})

test('pane scroll follows the list it shows, not just the document', () => {
  // Page-scoped panes reset on a page switch, not on an edit of the
  // same page (names, not churning ids).
  assert.notEqual(paneResetKey('page', 'd1', 'R', 'P1'), paneResetKey('page', 'd1', 'R', 'P2'))
  assert.equal(paneResetKey('page', 'd1', 'R', 'P1'), paneResetKey('page', 'd1', 'R', 'P1'))
  // Report-scoped panes keep their place across pages, reset on report.
  assert.equal(paneResetKey('report', 'd1', 'R', 'P1'), paneResetKey('report', 'd1', 'R', 'P2'))
  assert.notEqual(paneResetKey('report', 'd1', 'R', 'P1'), paneResetKey('report', 'd1', 'S', 'P1'))
  // Document panes (Data, Visualizations gallery) never reset on a
  // page switch; a new document resets everything.
  assert.equal(paneResetKey('document', 'd1', 'R', 'P1'), paneResetKey('document', 'd1', 'S', 'P2'))
  assert.notEqual(paneResetKey('document', 'd1', 'R', 'P1'), paneResetKey('document', 'd2', 'R', 'P1'))
  assert.equal(paneResetKey('page', null, 'R', 'P1'), null)
  const app = readFileSync(new URL('../src/App.svelte', import.meta.url), 'utf8')
  for (const [scope, title] of [['page', 'Filters'], ['page', 'Selection'],
    ['page', 'Performance analyzer'], ['report', 'Bookmarks'],
    ['report', 'Sync slicers'], ['document', 'Visualizations']] as const) {
    assert.ok(app.includes(`paneResetKey('${scope}', doc?.summary.docId ?? null, report?.name ?? null, page?.name ?? null)} title="${title}"`),
      `${title} pane is ${scope}-scoped`)
  }
  const pane = readFileSync(new URL('../src/components/shell/Pane.svelte', import.meta.url), 'utf8')
  assert.ok(pane.includes('resetOwed'), 'a reset owed while collapsed applies on expand')
})
