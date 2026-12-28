import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  DEFAULT_ZOOM_CHOICE,
  parseZoomChoice,
  zoomChoiceForDocument,
  zoomStorageKey,
} from '../src/lib/shell.ts'

// Round 12 area D: a document opened at ~51% zoom. The initial mode
// was fitPage and an effect re-applied the page's saved displayOption
// (FitToPage) on every page change, so a 1280px page shrank to fit
// the canvas. A document now opens at Actual size (100%); only a zoom
// choice the user saved for that document overrides it.

test('default zoom is Actual size, 100%', () => {
  assert.deepEqual(DEFAULT_ZOOM_CHOICE, { mode: 'actual', percent: 100 })
})

test('new, opened and reloaded documents without a saved choice open at 100%', () => {
  assert.deepEqual(zoomChoiceForDocument(null), { mode: 'actual', percent: 100 })
  assert.deepEqual(zoomChoiceForDocument(''), { mode: 'actual', percent: 100 })
  // A saved value this build cannot read is no choice at all.
  assert.deepEqual(zoomChoiceForDocument('not json'), { mode: 'actual', percent: 100 })
  assert.deepEqual(zoomChoiceForDocument('{"mode":"huge","percent":300}'), { mode: 'actual', percent: 100 })
  assert.deepEqual(zoomChoiceForDocument('{"percent":51}'), { mode: 'actual', percent: 100 })
})

test('a saved user zoom choice is respected on reopen and reload', () => {
  assert.deepEqual(zoomChoiceForDocument('{"mode":"custom","percent":150}'), { mode: 'custom', percent: 150 })
  assert.deepEqual(zoomChoiceForDocument('{"mode":"fitPage","percent":100}'), { mode: 'fitPage', percent: 100 })
  assert.deepEqual(zoomChoiceForDocument('{"mode":"fitWidth","percent":80}'), { mode: 'fitWidth', percent: 80 })
  assert.deepEqual(zoomChoiceForDocument('{"mode":"actual","percent":100}'), { mode: 'actual', percent: 100 })
  // Round trip: what the app saves is what it reads back.
  const saved = JSON.stringify({ mode: 'custom', percent: 62.5 })
  assert.deepEqual(parseZoomChoice(saved), { mode: 'custom', percent: 62.5 })
})

test('saved percent is clamped to the slider range, missing percent is 100', () => {
  assert.deepEqual(parseZoomChoice('{"mode":"custom","percent":900}'), { mode: 'custom', percent: 400 })
  assert.deepEqual(parseZoomChoice('{"mode":"custom","percent":2}'), { mode: 'custom', percent: 10 })
  assert.deepEqual(parseZoomChoice('{"mode":"custom"}'), { mode: 'custom', percent: 100 })
  assert.deepEqual(parseZoomChoice('{"mode":"custom","percent":"150"}'), { mode: 'custom', percent: 100 })
  assert.equal(parseZoomChoice(null), null)
})

test('zoom choices are stored per document, never for a new unsaved one', () => {
  assert.equal(zoomStorageKey('/home/king/FMCG.pbix'), 'powerbin.zoom./home/king/FMCG.pbix')
  assert.equal(zoomStorageKey('C:\\reports\\FMCG.pbix'), 'powerbin.zoom.C:\\reports\\FMCG.pbix')
  assert.equal(zoomStorageKey('FMCG.pbix'), 'powerbin.zoom.FMCG.pbix')
  assert.equal(zoomStorageKey('my-dashboard', 'slug'), 'powerbin.zoom.my-dashboard')
  // A blank document's path is the bare name every new document
  // shares: no key, so it always opens at 100% and a zoom picked in
  // one blank report cannot leak into the next.
  assert.equal(zoomStorageKey('Untitled'), null)
  assert.equal(zoomStorageKey(''), null)
})

test('App opens at the default and never derives zoom from displayOption', () => {
  const app = readFileSync(new URL('../src/App.svelte', import.meta.url), 'utf8')
  assert.match(app, /let zoomMode = \$state<ZoomMode>\(DEFAULT_ZOOM_CHOICE\.mode\)/)
  assert.match(app, /const choice = zoomChoiceForDocument\(saved\)/)
  // The old effect forced fitPage/fitWidth from the page's saved
  // Page view setting; that was the 51% on open.
  assert.doesNotMatch(app, /page\?\.displayOption/)
  const dashboard = readFileSync(new URL('../src/components/views/DashboardView.svelte', import.meta.url), 'utf8')
  assert.match(dashboard, /zoomMode = 'actual'/)
})
