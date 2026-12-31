import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  documentIdentity,
  parseTitleRegistry,
  titleForDocument,
  withDocumentTitle,
} from '../src/lib/autosave.ts'
import { applyWebRecent, recentIdentity } from '../src/lib/recentFiles.ts'
import { DEFAULT_ZOOM_CHOICE, zoomChoiceForDocument, zoomStorageKey } from '../src/lib/shell.ts'

// Round 27 slice D: persistence. Rename did not persist through a
// Data/PBIP reload, and an Untitled document's zoom reset to ~50%
// instead of the 100% default. Audit: save/reload PBIX/PBIP/TMDL,
// rename table/column/measure/page/visual, zoom per document,
// recent/autosave.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

test('two Untitled drafts are two Recent entries, uploads still dedupe', () => {
  let list = applyWebRecent([], 'addRecentFile', '/data/drafts/a1/Untitled.pbip', 1000)
  list = applyWebRecent(list, 'addRecentFile', '/data/drafts/b2/Untitled.pbip', 2000)
  assert.equal(list.length, 2, 'same file name, different drafts: both stay')
  assert.equal(list[0].path, '/data/drafts/b2/Untitled.pbip')
  // Removing one draft leaves the other.
  const after = applyWebRecent(list, 'removeRecentFile', '/data/drafts/b2/Untitled.pbip', 3000)
  assert.deepEqual(after.map((r) => r.path), ['/data/drafts/a1/Untitled.pbip'])
  // Re-uploading the same file still collapses to one row.
  let uploads = applyWebRecent([], 'addRecentFile', '/srv/uploads/1735689600000-FMCG.pbix', 1000)
  uploads = applyWebRecent(uploads, 'addRecentFile', '/srv/uploads/1735776000000-FMCG.pbix', 2000)
  assert.equal(uploads.length, 1)
  assert.equal(recentIdentity('/data/drafts/a1/Untitled.pbip') === recentIdentity('/data/drafts/b2/Untitled.pbip'), false)
})

test('a renamed title is stored per identity and found after materialising', () => {
  const session = documentIdentity({ publishedSlug: null, path: 'Untitled', docId: 'd1', sessionToken: 'boot-a' })
  const draftPath = '/data/drafts/a1/Untitled.pbip'
  const byPath = documentIdentity({ publishedSlug: null, path: draftPath, docId: 'd9' })
  let registry = withDocumentTitle({}, [session], 'Sales 2027')
  assert.equal(titleForDocument(registry, [session]), 'Sales 2027')
  // The draft materialises: the title is also stored by path, so a
  // reload (path identity, new docId, new session token) finds it.
  registry = withDocumentTitle(registry, [byPath], 'Sales 2027')
  const reloaded = parseTitleRegistry(JSON.stringify(registry))
  assert.equal(titleForDocument(reloaded, [byPath]), 'Sales 2027')
  assert.equal(titleForDocument(reloaded, ['session:boot-b:d1']), null, 'another blank stays Untitled')
  assert.deepEqual(parseTitleRegistry('not json'), {})
  assert.deepEqual(parseTitleRegistry('{"a":1,"b":"  ","c":"Ok"}'), { c: 'Ok' })
})

test('a document with no saved zoom opens at 100%, Untitled saves no shared zoom', () => {
  assert.deepEqual(DEFAULT_ZOOM_CHOICE, { mode: 'actual', percent: 100 })
  assert.deepEqual(zoomChoiceForDocument(null), { mode: 'actual', percent: 100 })
  assert.equal(zoomStorageKey('Untitled'), null, 'bare name must not leak a zoom to the next blank')
  assert.equal(zoomStorageKey('/data/drafts/a1/Untitled.pbip'), 'powerbin.zoom./data/drafts/a1/Untitled.pbip')
})

test('Data pane renames table, column and measure in place', () => {
  const pane = src('../src/components/panes/DataPane.svelte')
  assert.match(pane, /renaming === table\.id/)
  assert.match(pane, /renaming === c\.id/)
  assert.match(pane, /renaming === f\.item\.id/)
  const app = src('../src/App.svelte')
  // Context menu entries for all three, committing through the same
  // auto-saved rename as Table/Column tools.
  assert.match(app, /Rename table '\$\{t\.name\}'/)
  assert.match(app, /Rename measure '\$\{m\.name\}'/)
  assert.match(app, /Rename column '\$\{c\.name\}'/)
  assert.match(app, /const error = await renameObject\(id, object\.name, name\.trim\(\)\)/)
})

test('zoom is per document: Model view does not auto-fit to ~50%', () => {
  const model = src('../src/components/views/ModelView.svelte')
  assert.match(model, /only the status bar's Fit button/)
  assert.doesNotMatch(model, /Fit on first show/)
  const app = src('../src/App.svelte')
  assert.match(app, /modelZoom = 100/)
})

test('page-hide flush covers a published dashboard in Edit mode', () => {
  const app = src('../src/App.svelte')
  assert.match(app, /const flushBeacon = \(\) => \{\n      if \(!isWeb \|\| viewMode \|\| isSample \|\| !doc\) return/)
  assert.match(app, /slug: publishedSlug, edit: true/)
})
