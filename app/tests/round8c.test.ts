import assert from 'node:assert/strict'
import test from 'node:test'
import { openLoadAction, openLoadSource } from '../src/lib/openLoad.ts'
import { autosaveErrorMessage, sanitizeMessage } from '../src/lib/errors.ts'
import { cleanFileName, cleanPathForDisplay, displayDocName } from '../src/lib/format.ts'

const summary = (over: Record<string, unknown> = {}) => ({
  format: 'pbix',
  onOpen: 'none',
  counts: { tables: 3 },
  modelStatus: { availability: 'local' },
  cache: null,
  ...over,
})

test('open-load: a PBIX loads its saved data automatically, no manual Refresh', () => {
  assert.equal(openLoadSource(summary()), 'cache')
  assert.equal(openLoadSource(summary({ onOpen: 'embedded' })), 'cache')
  assert.equal(openLoadSource(summary({ format: 'abf' })), 'cache')
  assert.equal(openLoadSource(summary({ format: 'pbit' })), 'query')
  assert.equal(openLoadSource(summary({ format: 'pbip', cache: { entry: '.pbi/cache.abf' } })), 'cache')
  assert.equal(openLoadSource(summary({ format: 'pbip' })), null)
  assert.equal(openLoadSource(summary({ modelStatus: { availability: 'remote' } })), null)
  assert.equal(openLoadSource(summary({ counts: { tables: 0 } })), null)
})

test('open-load action: unknown status still loads, a running refresh queues', () => {
  assert.equal(openLoadAction(summary(), null, false), 'load')
  assert.equal(openLoadAction(summary(), false, false), 'load')
  assert.equal(openLoadAction(summary(), true, false), 'skip')
  assert.equal(openLoadAction(summary(), false, true), 'queue')
  assert.equal(openLoadAction(summary({ format: 'pbip' }), false, false), 'skip')
})

test('autosave errors: friendly and actionable, never raw internals', () => {
  const raw =
    "Not supported: This document can't be saved in place. Save it as a new PBIP project instead (doc.saveAs)."
  const shown = autosaveErrorMessage(raw)
  assert.match(shown, /Save as project/)
  assert.doesNotMatch(shown, /doc\.saveAs|Not supported|Internal/)
  assert.match(
    autosaveErrorMessage('auto-save cannot write model edits into a PBIX: its embedded data model is read-only here'),
    /Model edits can't be stored in a PBIX/,
  )
  assert.match(autosaveErrorMessage('legacy layout: visuals cannot be saved yet'), /Save as project/)
  assert.match(autosaveErrorMessage('the bundled sample is read-only'), /read-only/)
  const generic = autosaveErrorMessage(
    'Internal error: cannot save: /srv/data/uploads/1735689600000-FMCG.pbix .autosave-123-456.tmp DashCraft panic',
  )
  assert.equal(generic, "Auto-save couldn't write the file. Your edits are still here; try Save again.")
})

test('sanitizeMessage: no paths, timestamped names or internal tokens', () => {
  assert.equal(
    sanitizeMessage('failed at /srv/data/uploads/1735689600000-FMCG.pbix today (doc.saveAs)'),
    'failed at FMCG.pbix today',
  )
  assert.equal(sanitizeMessage('Internal error: cannot save: 1735689600000-FMCG.pbix'), 'FMCG.pbix')
  assert.equal(sanitizeMessage('plain error'), 'plain error')
})

test('clean names: timestamped storage names never reach the UI', () => {
  assert.equal(cleanFileName('1735689600000-FMCG.pbix'), 'FMCG.pbix')
  assert.equal(cleanFileName('/srv/data/uploads/1735689600000-My Report.pbix'), 'My Report.pbix')
  assert.equal(cleanFileName('C:\\data\\uploads\\1735689600000-FMCG.pbix'), 'FMCG.pbix')
  assert.equal(displayDocName('1735689600000-FMCG.pbix'), 'FMCG')
  assert.equal(cleanFileName('1735689600000'), 'Draft')
  assert.equal(
    cleanPathForDisplay('/srv/data/drafts/1735689600000/1735689600001-FMCG.pbip'),
    '/srv/data/drafts/Draft/FMCG.pbip',
  )
  assert.equal(cleanFileName('2026-report.pbix'), '2026-report.pbix')
  assert.equal(cleanFileName('123456789-report.pbix'), '123456789-report.pbix')
  assert.equal(cleanFileName('FMCG.pbix'), 'FMCG.pbix')
})
