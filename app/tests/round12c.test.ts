// Round-twelve, area C: reload flash. (1) The welcome card painted
// while the reload restore was still deciding, then the restored
// document replaced it. (2) Seven sequential shell-init awaits ran in
// front of the restore, prolonging the wrong surface. (3) The canvas
// first paint was a blank white page (fieldless hints over it) until
// the first render landed, and a previous page's render could paint
// over the new page for a frame (stale frame).

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { centreSurface, restoreHeading } from '../src/lib/boot.ts'
import { firstPaintPlaceholders, shownRender } from '../src/lib/canvasEdit.ts'

const app = readFileSync(new URL('../src/App.svelte', import.meta.url), 'utf8')
const canvas = readFileSync(
  new URL('../src/components/views/ReportCanvas.svelte', import.meta.url),
  'utf8',
)

// (1) Welcome is unreachable until the restore has decided.
test('boot: restoring from the first frame, welcome only after a restore that found nothing', () => {
  assert.equal(centreSurface(false, true), 'restoring', 'mount with no document yet')
  assert.equal(centreSurface(false, false), 'welcome', 'restore found nothing / document closed')
  assert.equal(centreSurface(true, true), 'document', 'restored document wins at once')
  assert.equal(centreSurface(true, false), 'document')
  assert.equal(restoreHeading(null), 'Loading PowerBIN…', 'same words as the index.html boot card')
  assert.equal(restoreHeading('fm-cg'), 'Loading dashboard…')
  assert.match(app, /let restoring = \$state\(true\)/, 'restoring is the initial state, not set later')
  assert.match(
    app,
    /centreSurface\(!!doc, restoring\) === 'restoring'/,
    'the centre gates on the restore, not on publishedSlug/busy',
  )
  assert.doesNotMatch(app, /!doc && publishedSlug && busy/, 'old published-only loading gate is gone')
  assert.match(app, /restoring = false/, 'restore decision clears the gate (finally)')
})

// (2) Restore first; shell init beside it; a user open during the
// restore is not clobbered by the stale workspace/draft document.
test('boot: restore runs before shell init and loses to a user open', () => {
  const restoreAt = app.indexOf('backend.currentDocument()')
  const versionAt = app.indexOf('backend.appVersion()')
  assert.ok(restoreAt > 0 && versionAt > 0)
  assert.ok(
    app.indexOf('const init = (async () => {') < restoreAt,
    'init is started, not awaited, before the restore',
  )
  assert.doesNotMatch(
    app.slice(app.indexOf('const init = (async () => {'), restoreAt),
    /await init/,
    'nothing awaits shell init in front of the restore',
  )
  assert.match(app, /const restoreSeq = openSeq/, 'restore captures the open sequence')
  assert.match(
    app,
    /if \(openSeq === restoreSeq\) \{\s*\n\s*\+\+openSeq\s*\n\s*showDocument\(current\)/,
    'a user open/close during the restore wins over the workspace document',
  )
  assert.match(app, /busy && !\(!doc && restoring\)/, 'busy overlay never duplicates the restoring card')
})

// (3a) A previous page's render never paints over the new page.
test('canvas: shownRender gates every painted layer to the page on screen', () => {
  const dto = { report: 'R', page: 'A', generation: 3 }
  assert.equal(shownRender(dto, 'R', 'A'), dto)
  assert.equal(shownRender(dto, 'R', 'B'), null, 'page switch: old render is stale, paints nothing')
  assert.equal(shownRender(dto, 'Other', 'A'), null)
  assert.equal(shownRender(null, 'R', 'A'), null)
  assert.match(canvas, /const shownPage = \$derived\(shownRender\(rendered, report\.name, page\.name\)\)/)
  assert.match(canvas, /\{#if shownPage\}/, 'animated layers gate on shown')
  assert.doesNotMatch(canvas, /canvasLayers\(rendered\.visuals/, 'layers never read the raw render')
  assert.match(canvas, /const dto = shownPage/, 'SVG insertion reads the gated render')
  assert.match(canvas, /shownPage \? page\.visuals\.filter/, 'fieldless hints wait for the first render')
})

// (3b) First paint shows the page's shape, not a blank white page.
test('canvas: first-paint placeholders come from the document rects', () => {
  const visuals = [
    { name: 'chart', position: { x: 10, y: 20, width: 300, height: 200 }, hidden: false, isGroup: false, parentGroup: null, visualType: 'bar', title: null },
    { name: 'hidden-one', position: { x: 0, y: 0, width: 100, height: 100 }, hidden: true, isGroup: false, parentGroup: null, visualType: 'card', title: null },
    { name: 'group', position: { x: 0, y: 220, width: 400, height: 150 }, hidden: false, isGroup: true, parentGroup: null, visualType: 'group', title: null },
    { name: 'child', position: { x: 5, y: 5, width: 90, height: 90 }, hidden: false, isGroup: false, parentGroup: 'group', visualType: 'card', title: null },
    { name: 'zero', position: { x: 0, y: 0, width: 0, height: 50 }, hidden: false, isGroup: false, parentGroup: null, visualType: 'card', title: null },
  ]
  assert.deepEqual(firstPaintPlaceholders(visuals), [
    { name: 'chart', rect: { x: 10, y: 20, width: 300, height: 200 } },
    { name: 'group', rect: { x: 0, y: 220, width: 400, height: 150 } },
  ])
  assert.match(canvas, /\{#if !shownPage && !failure\}/, 'placeholders until the first render of this page')
  assert.match(canvas, /firstPaintPlaceholders\(page\.visuals\)/)
  assert.doesNotMatch(canvas, /class="shimmer"/, 'full-page white shimmer flash is gone')
  assert.match(canvas, /slow && shownPage/, 'Updating chip only over a shown render')
})
