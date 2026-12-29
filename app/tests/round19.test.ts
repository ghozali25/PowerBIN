import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { dataPointHitAt } from '../src/lib/canvas.ts'
import { flushSaveRequest } from '../src/lib/autosave.ts'

// King 2026-12-29 editor retest: Excel reload hilang, Total Revenue
// crushed at Fit, klik visual tidak cross-filter.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const canvas = src('../src/components/views/ReportCanvas.svelte')
const app = src('../src/App.svelte')

test('klik label data visual tetap cross-filter datum di bawahnya', () => {
  const bars = [
    { id: 'v1|dataPoint|0|0', rect: { x: 139, y: 401, width: 52, height: 77 } },
    { id: 'v1|dataPoint|0|1', rect: { x: 214, y: 427, width: 52, height: 52 } },
    { id: 'v2|dataPoint|0|0', rect: { x: 139, y: 401, width: 52, height: 77 } },
  ]
  // The January data label sits inside bar 0's box, in the visual group.
  assert.equal(dataPointHitAt(bars, 'v1', 165, 440)?.index, 0)
  assert.equal(dataPointHitAt(bars, 'v1', 240, 450)?.index, 1)
  // Between bars / another visual's datum: no upgrade.
  assert.equal(dataPointHitAt(bars, 'v1', 203, 443), null)
  assert.match(canvas, /dataPointHitAt\(candidates, hit\.visual, event\.clientX, event\.clientY\)/)
})

test('animated layer render page units, scale zoom (Fit tidak crushed)', () => {
  assert.match(canvas, /class="animated-scale"/)
  assert.match(canvas, /style:width="\{info\.rect\.width\}px"/)
  assert.match(canvas, /style:transform="scale\(\{zoom\}\)"/)
  assert.match(canvas, /\.animated-scale \{[^}]*transform-origin: 0 0;/s)
})

test('reload di dalam debounce autosave tetap menulis dokumen (beacon)', () => {
  // Bare-name Excel draft: saveAs into its own allocated folder.
  assert.deepEqual(
    flushSaveRequest({ docId: 'd6', format: 'pbip', path: 'Untitled', draftDir: '/data/drafts/1' }),
    { id: 'doc.saveAs', params: { docId: 'd6', outDir: '/data/drafts/1', overwrite: true } },
  )
  // Materialised draft / opened PBIX: save in place.
  assert.deepEqual(
    flushSaveRequest({ docId: 'd6', format: 'pbip', path: '/data/drafts/1/Untitled.pbip', draftDir: '/data/drafts/1' }),
    { id: 'doc.save', params: { docId: 'd6', overwrite: true } },
  )
  assert.equal(
    flushSaveRequest({ docId: 'd6', format: 'pbix', path: 'book.pbix', draftDir: null }),
    null,
  )
  assert.match(app, /navigator\.sendBeacon\?\.\('\/api\/ops'/)
  assert.match(app, /window\.addEventListener\('pagehide', flushBeacon\)/)
})
