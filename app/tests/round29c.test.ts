import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { sanitizeMessage } from '../src/lib/errors.ts'

// Round 29 slice C: Save as PBIP wrote only the model, so tables behind
// a File.Contents query reloaded empty and the editor document, moved
// to the project, lost its data. The backend now stores those loaded
// rows in the project as static tables (or refuses the conversion
// before writing anything) and reports it in the save result's
// warnings; the manual Save as toast must show that note, readable and
// without internal tokens or local paths. The row-level proof is the
// Rust test save_as_stores_rows_behind_file_contents_and_reload_keeps_them.

const MATERIALIZED =
  "the loaded rows of 'Sales' were stored in the project as static tables, because their source queries cannot run here; reloading the project shows the same rows, and refreshing no longer re-reads the original source"

test('materialized-rows note survives sanitising intact', () => {
  const shown = sanitizeMessage(`Saved as Mini.pbip. Note: ${MATERIALIZED}.`)
  assert.ok(shown.includes("'Sales'"), shown)
  assert.ok(shown.includes('stored in the project as static tables'), shown)
  assert.ok(shown.includes('reloading the project shows the same rows'), shown)
  assert.doesNotMatch(shown, /doc\.saveAs|File\.Contents|DashCraft/)
})

test('refusal wording names the remedy and that nothing changed', () => {
  const shown = sanitizeMessage(
    "table 'Sales' has not been loaded, and its data in the embedded storage would not be carried into a PBIP project; refresh or load the table first, then save as a project again — nothing was written and the document is unchanged",
  )
  assert.ok(shown.includes('refresh or load the table first'), shown)
  assert.ok(shown.includes('document is unchanged'), shown)
})

test('manual Save as toast includes the backend warnings', () => {
  const app = readFileSync(new URL('../src/App.svelte', import.meta.url), 'utf8')
  assert.ok(
    app.includes('saved.warnings.map((w) => ` Note: ${w}.`)'),
    'save-as toast reads warnings',
  )
})
