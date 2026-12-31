import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { partialSaveWarning, saveStateLabel, warnBeforeUnload } from '../src/lib/autosave.ts'
import { autosaveErrorMessage } from '../src/lib/errors.ts'

// Round 28 area C: on a PBIX, an Enter-data table / YoY measure /
// added page vanished on reload while a page rename persisted. The
// model edits cannot go into the PBIX (embedded DataModel read-only),
// but the report edits now persist, the partial save warns with the
// Save as project remedy in a bar, and leaving the page asks first.

test('partial save warning comes from the save result warnings', () => {
  assert.equal(partialSaveWarning({ warnings: ['  model edits unsaved  '] }), 'model edits unsaved')
  assert.equal(partialSaveWarning({ warnings: [] }), null)
  assert.equal(partialSaveWarning({}), null)
  assert.equal(partialSaveWarning(null), null)
  assert.equal(partialSaveWarning(undefined), null)
})

test('title bar says report saved, model edits unsaved, not failed or saved', () => {
  const base = {
    isSample: false,
    saving: false,
    saveError: 'model edits unsaved',
    savedAt: '14:02',
    dirty: true,
    pending: false,
  }
  assert.equal(
    saveStateLabel({ ...base, partial: true }),
    'Report saved · model edits unsaved',
  )
  assert.equal(saveStateLabel(base), 'Auto-save failed')
  // Once the model edits are saved (Save as project) the label is the
  // plain saved time again, partial flag or not.
  assert.equal(
    saveStateLabel({ ...base, partial: true, dirty: false, saveError: '' }),
    'Saved 14:02',
  )
})

test('leaving asks only when edits exist that no auto-save could write', () => {
  const base = { isWeb: true, viewMode: false, isSample: false, dirty: true, saveError: 'x' }
  assert.equal(warnBeforeUnload(base), true)
  // A pending auto-save flushes via the page-hide beacon: no prompt.
  assert.equal(warnBeforeUnload({ ...base, saveError: '' }), false)
  assert.equal(warnBeforeUnload({ ...base, dirty: false }), false)
  assert.equal(warnBeforeUnload({ ...base, viewMode: true }), false)
  assert.equal(warnBeforeUnload({ ...base, isSample: true }), false)
  assert.equal(warnBeforeUnload({ ...base, isWeb: false }), false)
})

test('model-edit refusal names Save as project and the reload loss', () => {
  const message = autosaveErrorMessage(
    'auto-save cannot write model edits into a PBIX: its embedded data model is read-only here',
  )
  assert.match(message, /Save as project/)
  assert.match(message, /reloading this page loses them/)
})

test('app wires the partial warning, the bar and the leave prompt', () => {
  const app = readFileSync(new URL('../src/App.svelte', import.meta.url), 'utf8')
  assert.ok(app.includes('partialWarning = partialSaveWarning(r.value)'), 'autosave reads warnings')
  assert.ok(
    app.includes('if (!partialWarning && (await documentDirty())) scheduleAutosave()'),
    'partial save does not reschedule itself forever',
  )
  assert.ok(app.includes('class="bar save-warning"'), 'warning bar exists')
  assert.ok(app.includes('Save as project…'), 'bar offers Save as project')
  assert.ok(app.includes("window.addEventListener('beforeunload', warnOnLeave)"), 'leave prompt')
  assert.ok(app.includes("'Model edits are not in the PBIX file'"), 'manual Save explains')
})
