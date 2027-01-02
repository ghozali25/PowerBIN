import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { dropdownIntentAfterClick, dropdownToggleHit, editorClickAction } from '../src/lib/canvas.ts'
import {
  detachSnapshot,
  detachedAppUrl,
  isSameShownDocument,
  restoredPublishedUrl,
} from '../src/lib/publishedContext.ts'

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

// Round 31 slice A: detach happened before open/new/Get data proved
// it could succeed, with no way back. A failed open stranded the
// sample detached at /app (editable, untitled, refresh restoring an
// older draft); a failed blank creation under Get data fell through
// and opened the import dialog over the sample; and docIds repeat
// across workspaces, so the first file opened after detaching could
// inherit the sample's canvas/slicer state when both were `d1`.

test('detach snapshot captures slug, path, title, mode and address', () => {
  const snap = detachSnapshot({
    slug: 'acme-outfitters',
    path: '/srv/sample/AcmeOutfitters.pbip',
    title: 'Acme Outfitters',
    viewMode: false,
    href: 'https://example.test/d/acme-outfitters?edit=1',
  })
  assert.deepEqual(snap, {
    slug: 'acme-outfitters',
    path: '/srv/sample/AcmeOutfitters.pbip',
    title: 'Acme Outfitters',
    viewMode: false,
    href: 'https://example.test/d/acme-outfitters?edit=1',
  })
  // Nothing published: nothing to detach, nothing to roll back.
  assert.equal(
    detachSnapshot({ slug: null, path: null, title: null, viewMode: false, href: 'https://example.test/app' }),
    null,
  )
})

test('rollback address restores the published page and mode for refresh', () => {
  const edit = detachSnapshot({
    slug: 'acme-outfitters',
    path: null,
    title: null,
    viewMode: false,
    href: 'https://example.test/d/acme-outfitters?edit=1',
  })!
  // Detach moved the address to /app; rollback returns the exact
  // pre-detach address, so a refresh reopens the sample in Edit
  // (read-only) instead of an older draft at /app.
  assert.equal(detachedAppUrl(edit.href), 'https://example.test/app')
  assert.equal(restoredPublishedUrl(edit), 'https://example.test/d/acme-outfitters?edit=1')
  const view = { ...edit, viewMode: true, href: 'https://example.test/d/acme-outfitters' }
  assert.equal(restoredPublishedUrl(view), 'https://example.test/d/acme-outfitters')
  // A remembered href that no longer names the dashboard is rebuilt
  // from the snapshot, mode included.
  assert.equal(
    restoredPublishedUrl({ ...edit, href: 'https://example.test/app' }),
    'https://example.test/d/acme-outfitters?edit=1',
  )
  assert.equal(
    restoredPublishedUrl({ ...view, href: 'not a url' }),
    '/d/acme-outfitters',
  )
})

test('same docId in another workspace is a different document', () => {
  // The sample's d1 vs the first own file after detach, also d1:
  // not the same document, so canvas/slicer state must not carry.
  assert.equal(
    isSameShownDocument({ slug: 'acme-outfitters', docId: 'd1' }, { slug: null, docId: 'd1' }),
    false,
  )
  assert.equal(
    isSameShownDocument({ slug: null, docId: 'd1' }, { slug: 'fmcg', docId: 'd1' }),
    false,
  )
  // Re-showing the same document in its own context still is.
  assert.equal(
    isSameShownDocument({ slug: 'acme-outfitters', docId: 'd1' }, { slug: 'acme-outfitters', docId: 'd1' }),
    true,
  )
  assert.equal(isSameShownDocument({ slug: null, docId: 'd2' }, { slug: null, docId: 'd2' }), true)
  assert.equal(isSameShownDocument(null, { slug: null, docId: 'd1' }), false)
  assert.equal(
    isSameShownDocument({ slug: null, docId: 'd1' }, { slug: null, docId: 'd2' }),
    false,
  )
})

test('slicer dropdown first click opens in sample and editor alike', () => {
  // A dropdown slicer's card background maps to its button in both
  // modes, and the button interacts on the first click whether the
  // document is editable or the read-only sample (canEdit false).
  const toggle = dropdownToggleHit({ id: 'Year|visual', visual: 'Year', kind: 'visual' }, 'dropdown')
  assert.deepEqual(toggle, { id: 'Year|button', visual: 'Year', kind: 'button' })
  assert.equal(editorClickAction(true, null, toggle), 'interact')
  assert.equal(editorClickAction(false, null, toggle), 'interact')
  // First click records the intent to open; a second toggles closed.
  const opened = dropdownIntentAfterClick(new Set(), toggle, new Set())
  assert.deepEqual([...opened], ['Year'])
  assert.deepEqual([...dropdownIntentAfterClick(opened, toggle, opened)], [])
  // A list slicer item interacts at once in the editor; in the
  // sample the canvas blocks the item itself (read-only selection)
  // while the dropdown button above stays usable.
  const item = { id: 'Year|slicerItem|0', visual: 'Year', kind: 'slicerItem' as const }
  assert.equal(editorClickAction(true, null, item), 'interact')
  const canvas = src('../src/components/views/ReportCanvas.svelte')
  assert.ok(
    canvas.includes("if (readOnly && hitId && parseHit(hitId)?.kind === 'slicerItem') return"),
    'sample slicer items stay read-only',
  )
})

test('failed open/new rolls the detach back; Get data cannot fall through', () => {
  const app = src('../src/App.svelte')
  // Open: snapshot taken at detach, restored on failure, dropped on
  // success (showDocument). A superseded open never rolls back.
  assert.ok(app.includes('const detached = await detachForOpen(path)'), 'open keeps the snapshot')
  assert.ok(app.includes('rollbackPublished(detached)\n        fail(opened.error)'), 'failed open rolls back')
  // New blank reports failure instead of leaving the sample detached.
  assert.ok(app.includes('async function newBlankDocument(): Promise<boolean>'), 'new reports success')
  assert.ok(app.includes('rollbackPublished(detached)\n        fail(opened.error)\n        return false'), 'failed new rolls back')
  // Get data leaves the sample through newBlankDocument alone: no
  // pre-detach, and a cancelled/failed blank stops before the dialog.
  const getData = app.slice(app.indexOf('async function openGetData'), app.indexOf('async function spreadsheetImported'))
  assert.ok(!getData.includes('detachPublished()'), 'Get data does not pre-detach')
  assert.ok(getData.includes('if (!(await newBlankDocument())) return'), 'Get data stops on failed blank')
  assert.ok(getData.includes('isSample || !doc || !localModel'), 'sample Get data detaches via blank')
  // Rollback restores address + slug requests + edit mode together.
  const rollback = app.slice(app.indexOf('function rollbackPublished'), app.indexOf('async function detachForOpen'))
  assert.ok(rollback.includes('restoredPublishedUrl(rollback)'), 'rollback restores the address')
  assert.ok(rollback.includes('reattachDashboardSlug()'), 'rollback restores slug requests')
  assert.ok(rollback.includes('viewMode = rollback.viewMode'), 'rollback restores the mode')
  const web = src('../src/lib/web.ts')
  assert.ok(web.includes('export function reattachDashboardSlug()'), 'web can reattach')
})

test('canvas and panes remount per shown document, not per docId', () => {
  const app = src('../src/App.svelte')
  assert.ok(app.includes('if (!sameDoc) documentGeneration++'), 'new document bumps the generation')
  assert.ok(!app.includes('{#key doc.summary.docId}'), 'canvas not keyed by docId alone')
  assert.ok(!app.includes('{#key doc?.summary.docId}'), 'panes not keyed by docId alone')
  assert.ok(app.includes('documentGeneration}:${doc.summary.docId}'), 'canvas keyed by generation')
  // The previous document is closed only in its own workspace, and
  // the backend current-document identity carries the workspace too.
  assert.ok(app.includes('previousSlug === publishedSlug'), 'no cross-workspace close')
  const backend = src('../src/lib/backend.ts')
  assert.ok(backend.includes('current.context === context'), 'backend identity includes workspace')
})
