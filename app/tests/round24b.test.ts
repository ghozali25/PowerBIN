import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { appendPqSteps, loadPqSteps, pqPreviewErrorText, removePqSteps } from '../src/lib/powerQuery.ts'

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

test('File.Contents preview error says loaded rows, sanitised, no DashCraft', () => {
  const raw =
    'unsupported M function `File.Contents`. PowerBIN never accesses files, databases or the network from M. (/srv/uploads/1735689600000-sales.csv)'
  const withRows = pqPreviewErrorText(raw, true)
  assert.match(withRows.title, /File\.Contents/)
  assert.match(withRows.title, /rows already loaded in the model/)
  assert.doesNotMatch(withRows.detail, /DashCraft|\/srv\/|1735689600000/)
  const noRows = pqPreviewErrorText(raw, false)
  assert.match(noRows.title, /no loaded rows are available/)
  const other = pqPreviewErrorText('Expression.Error: DashCraft broke', false)
  assert.equal(other.title, 'This step could not be evaluated.')
  assert.doesNotMatch(other.detail, /DashCraft/)
})

test('Queries tab previews loaded rows and keeps steps on source errors', () => {
  const panel = src('../src/components/views/MPreviewPanel.svelte')
  assert.match(panel, /tableId,/)
  assert.match(panel, /preview\.error/)
  assert.match(panel, /pqPreviewErrorText\(preview\.error, preview\.loadedRows\)/)
  assert.match(panel, /sanitizeMessage\(res\.error\)/)
  const model = src('../src/lib/model.ts')
  assert.match(model, /tableId: t\.id/)
  const preview = src('../../crates/pbi-m/src/preview.rs')
  assert.match(preview, /pub error: Option<String>/)
  const ops = src('../../crates/pbi-ops/src/commands/m.rs')
  assert.match(ops, /loaded_rows = true/)
  assert.match(ops, /materialized_content/)
  // No stale branding in the M user-facing strings.
  for (const rel of [
    '../../crates/pbi-m/src/merror.rs',
    '../../crates/pbi-m/src/service/diagnostics.rs',
    '../../crates/pbi-m/src/stdlib/mod.rs',
  ]) {
    const text = src(rel)
    assert.doesNotMatch(text, /"DashCraft (?:evaluates|never|does not|cannot)/, rel)
  }
})

test('Applied Steps roll back with Undo of Close & Apply only', () => {
  const store = new Map<string, string>()
  const g = globalThis as { localStorage?: unknown }
  const before = g.localStorage
  g.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
  }
  try {
    appendPqSteps('doc', 'Sales', ['Filtered Region equals East'])
    appendPqSteps('doc', 'Sales', ['Sorted by Amount descending'])
    assert.deepEqual(loadPqSteps('doc', 'Sales'), [
      'Filtered Region equals East',
      'Sorted by Amount descending',
    ])
    // Undo of the newest apply removes only its steps.
    assert.deepEqual(removePqSteps('doc', 'Sales', ['Sorted by Amount descending']), [
      'Filtered Region equals East',
    ])
    // An older batch no longer at the tail is not dropped.
    appendPqSteps('doc', 'Sales', ['Sorted by Amount descending'])
    assert.deepEqual(removePqSteps('doc', 'Sales', ['Filtered Region equals East']), [
      'Filtered Region equals East',
      'Sorted by Amount descending',
    ])
    // Redo re-appends.
    removePqSteps('doc', 'Sales', ['Sorted by Amount descending'])
    appendPqSteps('doc', 'Sales', ['Sorted by Amount descending'])
    assert.equal(loadPqSteps('doc', 'Sales').length, 2)
  } finally {
    g.localStorage = before
  }
  const app = src('../src/App.svelte')
  assert.match(app, /removePqSteps\(batch\.scope, batch\.table, batch\.steps\)/)
  assert.match(app, /Undo \(Ctrl\+Z\) brings it back/)
  const dialog = src('../src/components/PowerQueryDialog.svelte')
  assert.match(dialog, /sanitizeMessage\(result\.error\)/)
  assert.match(dialog, /Undo \(Ctrl\+Z\) after applying brings the source query back/)
})

test('package.json has one test script covering every round', () => {
  const pkg = src('../package.json')
  assert.equal(pkg.match(/"test":/g)?.length, 1)
  for (const round of ['round23a', 'round23b', 'round23c', 'round24b']) {
    assert.match(pkg, new RegExp(`${round}\\.test\\.ts`))
  }
})
