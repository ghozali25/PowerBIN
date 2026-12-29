// Round-seventeen retest, area B (persistence/reload): an Excel
// import and an opened PBIX vanished on reload (blank/other document
// back), after round 16a scoped bare-name identities by a per-page-
// load token.
//
// Root causes: (1) a bare-name document's slot path is only written
// after its converting auto-save answers, so a reload inside the
// debounce/during the save found a slot with a draft folder but no
// path and reopened nothing, over a draft already on disk; import
// only scheduled the debounced auto-save. (2) The last-document
// pointer was one browser-wide localStorage key: a blank/other
// document shown in another tab/load claimed it, and reloading the
// Excel/PBIX tab reopened that document. (3) Showing the document
// already open did not claim the pointer at all. The fix: restore
// falls back to the slot's own draft folder, the pointer is kept
// per tab (sessionStorage survives the tab's reload), every show
// claims its slot, and import auto-saves immediately. An explicit
// blank (no path, no folder) still reopens nothing, and a fresh
// blank in a new load still inherits no slot (round 16a).

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  documentIdentity,
  draftSlotForDocument,
  lastIdentityForBoot,
  restorePathForBoot,
  slotForShow,
  upsertDraftSlot,
} from '../src/lib/autosave.ts'

const app = readFileSync(new URL('../src/App.svelte', import.meta.url), 'utf8')

test('excel reload: interrupted converting auto-save restores its draft folder', () => {
  // Blank report in this load, Excel imported into it: identity is
  // the token-scoped session identity, slot claimed empty at show.
  const excel = documentIdentity({ publishedSlug: null, path: 'Untitled', docId: 'd4', sessionToken: 'boot-a' })
  let registry = upsertDraftSlot({}, excel, slotForShow('Untitled', null))
  assert.deepEqual(registry[excel], { path: null, dir: null })
  // Auto-save allocated the draft folder and recorded it before
  // saveAs; the reload landed before saveAs answered, so no path yet.
  registry = upsertDraftSlot(registry, excel, { path: null, dir: '/drafts/1735' })
  // Reload (new token): the stored identity still finds the slot, and
  // the restore opens the draft folder instead of a blank screen.
  assert.equal(
    restorePathForBoot({ registry, lastIdentity: excel, legacyPath: null }),
    '/drafts/1735',
  )
  // Once the save lands, the path wins over the folder.
  registry = upsertDraftSlot(registry, excel, { path: '/drafts/1735/Untitled.pbip', dir: '/drafts/1735' })
  assert.equal(
    restorePathForBoot({ registry, lastIdentity: excel, legacyPath: null }),
    '/drafts/1735/Untitled.pbip',
  )
  // Reopened from the draft path, re-showing claims the same slot:
  // path and folder preserved, so the next reload lands here again.
  const reopened = documentIdentity({
    publishedSlug: null,
    path: '/drafts/1735/Untitled.pbip',
    docId: 'd9',
    sessionToken: 'boot-b',
  })
  const slot = draftSlotForDocument(registry, reopened, '/drafts/1735/Untitled.pbip')
  assert.deepEqual(slotForShow('/drafts/1735/Untitled.pbip', slot), {
    path: '/drafts/1735/Untitled.pbip',
    dir: '/drafts/1735',
  })
})

test('pbix reload: file-backed slot claimed at show, other tab cannot steal it', () => {
  const pbixPath = '/data/uploads/1735-Sales.pbix'
  const pbix = documentIdentity({ publishedSlug: null, path: pbixPath, docId: 'd2', sessionToken: 'boot-a' })
  let registry = upsertDraftSlot({}, pbix, slotForShow(pbixPath, null))
  assert.deepEqual(registry[pbix], { path: pbixPath, dir: null })
  // Another tab/load shows an explicit blank: it claims the shared
  // browser-wide pointer and an empty slot of its own.
  const blank = documentIdentity({ publishedSlug: null, path: 'Untitled', docId: 'd1', sessionToken: 'boot-c' })
  registry = upsertDraftSlot(registry, blank, slotForShow('Untitled', null))
  // Reloading the PBIX tab: its per-tab pointer still names the PBIX,
  // so it reopens the PBIX, not the other tab's blank.
  const last = lastIdentityForBoot(pbix, blank)
  assert.equal(last, pbix)
  assert.equal(restorePathForBoot({ registry, lastIdentity: last, legacyPath: null }), pbixPath)
  // A fresh tab (no per-tab pointer) keeps the old behaviour: the
  // browser-wide pointer, here the explicit blank, reopens nothing.
  assert.equal(lastIdentityForBoot(null, blank), blank)
  assert.equal(
    restorePathForBoot({ registry, lastIdentity: lastIdentityForBoot(null, blank), legacyPath: pbixPath }),
    null,
  )
})

test('blank stays blank: explicit blank reopens nothing, inherits no slot', () => {
  // Previous load's Excel draft is in the registry.
  const old = documentIdentity({ publishedSlug: null, path: 'Untitled', docId: 'd1', sessionToken: 'boot-a' })
  let registry = upsertDraftSlot({}, old, { path: '/drafts/old/Untitled.pbip', dir: '/drafts/old' })
  // New load, same docId, explicit blank: fresh identity, empty slot,
  // reload reopens nothing (not the old draft, not its folder).
  const blank = documentIdentity({ publishedSlug: null, path: 'Untitled', docId: 'd1', sessionToken: 'boot-b' })
  assert.equal(draftSlotForDocument(registry, blank, 'Untitled'), null)
  registry = upsertDraftSlot(registry, blank, slotForShow('Untitled', null))
  assert.equal(
    restorePathForBoot({ registry, lastIdentity: lastIdentityForBoot(blank, old), legacyPath: '/drafts/old/Untitled.pbip' }),
    null,
  )
  // The old draft itself is untouched for when it is reopened.
  assert.equal(restorePathForBoot({ registry, lastIdentity: old, legacyPath: null }), '/drafts/old/Untitled.pbip')
})

test('app wiring: per-tab pointer, claim on every show, immediate import save', () => {
  // Pointer written per tab and read tab-first at boot; close clears it.
  assert.match(app, /sessionStorage\.setItem\(DRAFT_IDENTITY_KEY, identity\)/)
  assert.match(app, /lastIdentityForBoot\(\s+sessionStorage\.getItem\(DRAFT_IDENTITY_KEY\)/)
  assert.match(app, /sessionStorage\.removeItem\(DRAFT_IDENTITY_KEY\)/)
  // Showing a document claims its slot outside the new-document
  // branch, through the tested helper.
  const show = app.slice(app.indexOf('function showDocument'), app.indexOf('let dashboardInteractSeq'))
  assert.match(show, /writeDraftSlot\(identity, slotForShow\(summary\.path, slot\)\)/)
  assert.ok(show.indexOf('slotForShow') > show.indexOf('timelineVersion++'), show)
  // Import materialises the draft immediately, not after the debounce.
  const imported = app.slice(app.indexOf('async function spreadsheetImported'), app.indexOf('async function closeDocument'))
  assert.match(imported, /clearAutosaveTimer\(\)\s+void autosaveGate\.track\(requestAutosave\(\)\)/)
})
