// Round-sixteen retest, area A (persistence/draft registry/page identity):
// Reloading a blank report resurrected 3 old pages with the tab order
// scrambled, and filters leaked between documents/pages.
//
// Root cause: a bare-name document (blank report, upload) keyed its
// draft slot by `session:<docId>`, and backend docIds are a per-process
// counter (`d1`, `d2`, …) that resets on every server restart/deploy.
// The registry lives in localStorage, so the first blank report after
// a restart inherited the previous blank's slot: its restore path
// (reload reopened the old 3-page draft) and its draft folder (the
// converting auto-save wrote the new 1-page project into the old
// folder without deleting the old page folders; the reader then
// appended those unlisted pages after `pageOrder` — old pages back,
// tab order scrambled, their filters with them).
//
// The same bare name (`Untitled`) also keyed the view-restore entry
// and the style scope, and the page-filters effect was keyed only by
// report/page object ids, which repeat across documents.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  documentIdentity,
  draftSlotForDocument,
  newDraftSessionToken,
  restorePathForBoot,
  reusableDraftDir,
  upsertDraftSlot,
} from '../src/lib/autosave.ts'
import { filterStateKey, viewRestoreStorageKey } from '../src/lib/canvasEdit.ts'
import { readingNeighbour, readingPage, readingPages } from '../src/lib/dashboard.ts'

const app = readFileSync(new URL('../src/App.svelte', import.meta.url), 'utf8')

test('blank identity: same docId in a new page load is a different document', () => {
  const before = documentIdentity({ publishedSlug: null, path: 'Untitled', docId: 'd1', sessionToken: 'boot-a' })
  const after = documentIdentity({ publishedSlug: null, path: 'Untitled', docId: 'd1', sessionToken: 'boot-b' })
  assert.notEqual(before, after)
  // Same page load, same document: stable, so show/auto-save/save-as agree.
  assert.equal(
    documentIdentity({ publishedSlug: null, path: 'Untitled', docId: 'd1', sessionToken: 'boot-a' }),
    before,
  )
  // File-backed and published identities do not depend on the token:
  // a reopened draft must find its slot again after a reload.
  assert.equal(
    documentIdentity({ publishedSlug: null, path: '/drafts/a/Report.pbip', docId: 'd1', sessionToken: 'boot-b' }),
    'path:/drafts/a/Report.pbip',
  )
  assert.equal(
    documentIdentity({ publishedSlug: 'sales', path: 'Untitled', docId: 'd1', sessionToken: 'boot-b' }),
    'slug:sales',
  )
  assert.notEqual(newDraftSessionToken(), newDraftSessionToken())
})

test('reload blank report: no inherited slot, path or folder from the old blank', () => {
  // Boot A: blank report d1 auto-saved a 3-page draft.
  const oldIdentity = documentIdentity({ publishedSlug: null, path: 'Untitled', docId: 'd1', sessionToken: 'boot-a' })
  let registry = upsertDraftSlot({}, oldIdentity, { path: '/drafts/old/Report.pbip', dir: '/drafts/old' })
  // Server restarted (docId counter back to d1), page reloaded, user
  // creates a fresh blank report: it must claim an empty slot.
  const newIdentity = documentIdentity({ publishedSlug: null, path: 'Untitled', docId: 'd1', sessionToken: 'boot-b' })
  assert.equal(draftSlotForDocument(registry, newIdentity, 'Untitled'), null)
  registry = upsertDraftSlot(registry, newIdentity, { path: null, dir: null })
  // Reload reopens nothing (the blank never auto-saved), not the old draft.
  assert.equal(restorePathForBoot({ registry, lastIdentity: newIdentity, legacyPath: '/drafts/old/Report.pbip' }), null)
  // Its converting auto-save allocates a fresh folder, never the old one
  // (writing into it merged the old page folders into the new project).
  assert.equal(
    reusableDraftDir({ identity: newIdentity, path: 'Untitled', slot: null, legacyDir: '/drafts/old', legacyOwner: oldIdentity }),
    null,
  )
  // The old draft itself is untouched and still restorable by its path.
  assert.deepEqual(draftSlotForDocument(registry, 'path:/drafts/old/Report.pbip', '/drafts/old/Report.pbip'), {
    path: '/drafts/old/Report.pbip',
    dir: '/drafts/old',
  })
})

test('draft slot lookup: a bare name never matches another slot by path', () => {
  const registry = upsertDraftSlot({}, 'session:boot-a:d1', { path: 'Untitled', dir: '/drafts/old' })
  assert.equal(draftSlotForDocument(registry, 'session:boot-b:d1', 'Untitled'), null)
  assert.equal(draftSlotForDocument(registry, 'session:boot-b:d2', 'Sales.xlsx'), null)
})

test('view restore: bare-name documents do not share a restore entry', () => {
  const a = viewRestoreStorageKey({ publishedSlug: null, path: 'Untitled', docId: 'd1', sessionToken: 'boot-a' })
  const b = viewRestoreStorageKey({ publishedSlug: null, path: 'Untitled', docId: 'd1', sessionToken: 'boot-b' })
  assert.notEqual(a, b)
  // File-backed/published keys keep their legacy form, so a reload of a
  // saved document still lands on the page it was left on.
  assert.equal(
    viewRestoreStorageKey({ publishedSlug: null, path: '/drafts/a/Report.pbip', docId: 'd9', sessionToken: 'boot-b' }),
    'powerbin.view./drafts/a/Report.pbip',
  )
  assert.equal(
    viewRestoreStorageKey({ publishedSlug: 'sales', path: '/x/y.pbip', docId: 'd9', sessionToken: 'boot-b' }),
    'powerbin.view.sales',
  )
})

test('page filters: key includes the document, not just report/page ids', () => {
  // Object ids repeat across documents (both blanks: report 1, page 2);
  // keying only on them kept the previous document filters on screen.
  assert.notEqual(filterStateKey('d1', 1, 2), filterStateKey('d2', 1, 2))
  assert.notEqual(filterStateKey('d1', 1, 2), filterStateKey('d1', 1, 3))
  assert.equal(filterStateKey('d1', 1, 2), filterStateKey('d1', 1, 2))
})

test('app wiring: one session token, used for identity, view restore and style scope', () => {
  assert.match(app, /const draftSessionToken = newDraftSessionToken\(\)/)
  // Every draft identity goes through the token-aware helper.
  for (const call of app.match(/documentIdentity\(\{[^}]*\}\)/g) ?? [])
    assert.match(call, /sessionToken: draftSessionToken/, call)
  // View restore and style scope are not keyed by the bare name.
  assert.match(app, /viewRestoreStorageKey\(/)
  assert.doesNotMatch(app, /const viewRestoreKey = \(path: string\) => `powerbin\.view\./)
  assert.doesNotMatch(app, /setStyleScope\(publishedSlug \?\? cleanPathForDisplay\(summary\.path\)\)/)
  // The page-filters effect re-runs (and drops stale answers) per document.
  const effect = app.slice(app.indexOf("// The page's filter state"), app.indexOf("// The page's saved Page view"))
  assert.match(effect, /filterStateKey\(doc\?\.summary\.docId/)
  assert.match(effect, /docId !== doc\?\.summary\.docId/)
})

// View mode (published /d/<slug>, DashboardView + reading tabs): the
// fix must hold there too, not only in the editor.
test('view mode: tab order is the report order, hidden pages dropped', () => {
  const pages = [
    { id: 1, name: 'overview', hidden: false },
    { id: 2, name: 'detail', hidden: true },
    { id: 3, name: 'sales', hidden: false },
    { id: 4, name: 'returns', hidden: false },
  ]
  assert.deepEqual(readingPages(pages).map((p) => p.name), ['overview', 'sales', 'returns'])
  // Neighbour navigation follows the same visible order.
  assert.equal(readingNeighbour(pages, 1, 1)?.name, 'sales')
  assert.equal(readingNeighbour(pages, 3, -1)?.name, 'overview')
  // Opens on the start page; a hidden start page never opens the viewer.
  assert.equal(readingPage(pages, null, 'sales')?.name, 'sales')
  assert.equal(readingPage(pages, null, 'detail')?.name, 'overview')
  // An explicitly navigated (drillthrough) hidden page still wins.
  assert.equal(readingPage(pages, 2, 'sales')?.name, 'detail')
})

test('view mode: slug identity and view restore are token-independent', () => {
  // A published dashboard reloads under its slug in both modes: the
  // session token must not split editor/view identity or lose the
  // page the viewer was left on.
  for (const token of ['boot-a', 'boot-b']) {
    assert.equal(
      documentIdentity({ publishedSlug: 'sales', path: '/srv/sales/Report.pbip', docId: 'd1', sessionToken: token }),
      'slug:sales',
    )
    assert.equal(
      viewRestoreStorageKey({ publishedSlug: 'sales', path: '/srv/sales/Report.pbip', docId: 'd1', sessionToken: token }),
      'powerbin.view.sales',
    )
  }
})

test('view mode wiring: reading tabs, doc-keyed dashboard, no autosave', () => {
  assert.match(app, /const tabPages = \$derived\(report \? \(viewMode \? readingPages\(report\.pages\) : report\.pages\) : \[\]\)/)
  assert.match(app, /pages=\{tabPages\}/)
  assert.match(app, /reading=\{viewMode\}/)
  // DashboardView is remounted per document, so slicer/filter state
  // cannot carry into another document with the same page ids.
  assert.match(app, /\{#key `\${documentGeneration}:\${doc\.summary\.docId}`\}[\s\S]{0,200}<DashboardView docId=\{doc\.summary\.docId\}/)
  // Filter changes in view mode never auto-save into the file/draft.
  assert.match(app, /function scheduleAutosave\(\) \{\s+if \(!isWeb \|\| viewMode/)
  // The page-filters read is document-keyed in both modes (one effect).
  assert.match(app, /filterStateKey\(doc\?\.summary\.docId/)
})
