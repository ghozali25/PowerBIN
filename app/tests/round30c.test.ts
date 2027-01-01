import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { openLoadSource, projectDirOf, sourceRecoveryNote } from '../src/lib/openLoad.ts'
import { detachedAppUrl, sameServerPath, shouldDetachPublished } from '../src/lib/publishedContext.ts'

// Round 30 slice C: an old PBIP (saved before loaded rows were stored
// in the project) opened with 0 rows behind a File.Contents query,
// and opening your own PBIP from the sample editor inherited the
// sample's read-only state and title. The backend now names the
// unrunnable tables in the summary; with a local cache the UI offers
// the explicit migration, without one it says there are no saved
// rows and what to do. Opening anything but the published document
// itself detaches to /app first.

const UNRUNNABLE = [
  { name: 'Sales', reason: "PowerBIN does not evaluate 'File.Contents'." },
]

test('old PBIP with a rows cache offers migration, naming the table', () => {
  const note = sourceRecoveryNote({
    format: 'pbip',
    cache: { entry: 'Mini.SemanticModel/.pbi/cache.abf' },
    unrunnableTables: UNRUNNABLE,
  })
  assert.equal(note?.kind, 'migrate')
  assert.match(note?.title ?? '', /'Sales'.*local data cache/)
  assert.match(note?.body ?? '', /File\.Contents/)
  assert.match(note?.body ?? '', /0 rows/)
  assert.match(note?.body ?? '', /replaces the source query/)
})

test('old PBIP without a cache says no saved rows and gives the remedy', () => {
  const note = sourceRecoveryNote({ format: 'pbip', cache: null, unrunnableTables: UNRUNNABLE })
  assert.equal(note?.kind, 'missing')
  assert.match(note?.title ?? '', /No saved rows for 'Sales'.*0 rows/)
  assert.match(note?.body ?? '', /no local data cache/)
  assert.match(note?.body ?? '', /original PBIX.*Save as project/)
  assert.match(note?.body ?? '', /Refresh cannot load it/)
})

test('runnable projects and data-carrying formats get no recovery note', () => {
  assert.equal(sourceRecoveryNote({ format: 'pbip', cache: null, unrunnableTables: [] }), null)
  assert.equal(sourceRecoveryNote({ format: 'pbip', cache: null }), null)
  assert.equal(sourceRecoveryNote({ format: 'pbix', cache: null, unrunnableTables: UNRUNNABLE }), null)
  assert.equal(sourceRecoveryNote({ format: 'pbit', cache: null, unrunnableTables: UNRUNNABLE }), null)
})

test('open-load follows the backend: cache, stored rows, or nothing', () => {
  const base = { counts: { tables: 2 }, modelStatus: { availability: 'local' } }
  // Cache present: load it, never the File.Contents query.
  assert.equal(openLoadSource({ ...base, format: 'pbip', onOpen: 'cache', cache: {} }), 'cache')
  // Migrated/stored rows: the backend reports query and they reload.
  assert.equal(openLoadSource({ ...base, format: 'pbip', onOpen: 'query', cache: null }), 'query')
  // Old PBIP, no cache: no auto-refresh into a failed 0-rows load.
  assert.equal(openLoadSource({ ...base, format: 'pbip', onOpen: 'none', cache: null }), null)
})

test('migration target is the project folder', () => {
  assert.equal(projectDirOf({ format: 'pbip', path: '/srv/data/drafts/1/Mini.pbip' }), '/srv/data/drafts/1')
  assert.equal(
    projectDirOf({ format: 'semanticModelFolder', path: '/srv/data/Mini.SemanticModel' }),
    '/srv/data',
  )
  assert.equal(projectDirOf({ format: 'pbip', path: 'Mini.pbip' }), null)
  assert.equal(projectDirOf({ format: 'pbix', path: '/srv/data/Mini.pbix' }), null)
})

test('opening your own file from the sample editor detaches', () => {
  const sample = '/srv/sample/AcmeOutfitters.pbip'
  assert.equal(
    shouldDetachPublished({ publishedSlug: 'acme-outfitters', publishedPath: sample, openingPath: '/srv/data/uploads/1-FMCG.pbip' }),
    true,
  )
  // The startup auto-open of the sample itself stays.
  assert.equal(
    shouldDetachPublished({ publishedSlug: 'acme-outfitters', publishedPath: sample, openingPath: sample }),
    false,
  )
  // No slug: nothing to detach. Unknown published path: detach.
  assert.equal(shouldDetachPublished({ publishedSlug: null, publishedPath: null, openingPath: '/x.pbip' }), false)
  assert.equal(
    shouldDetachPublished({ publishedSlug: 'fmcg', publishedPath: null, openingPath: '/x.pbip' }),
    true,
  )
  assert.ok(sameServerPath('C:\\data\\Mini.pbip', 'C:/data/Mini.pbip/'))
  assert.equal(detachedAppUrl('https://example.test/d/acme-outfitters?edit=1'), 'https://example.test/app')
})

test('app detaches before open/new and shows the recovery banner', () => {
  const app = readFileSync(new URL('../src/App.svelte', import.meta.url), 'utf8')
  assert.ok(app.includes('await detachForOpen(path)'), 'open detaches first')
  assert.ok(app.includes('detachPublished()\n    busy = true'), 'new blank detaches')
  assert.ok(app.includes('Store rows in project'), 'migration action')
  assert.ok(app.includes('migrateCachedRows'), 'migration handler')
  const web = readFileSync(new URL('../src/lib/web.ts', import.meta.url), 'utf8')
  assert.ok(web.includes('detachedFromDashboard'), 'requests stop carrying the slug')
})
