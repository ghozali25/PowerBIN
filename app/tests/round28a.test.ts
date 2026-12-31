import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { dashboardStacked } from '../src/lib/dashboard.ts'
import { anyDataLoaded, tableDataLoaded } from '../src/lib/format.ts'
import { coverageKey, valueForKey } from '../src/lib/formatPane.ts'

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

// Round 28 slice A: stale/lagging surfaces — Format pane labels of the
// previous visual, status announced before tab/canvas settle, "No data
// loaded" over loaded data, and the first mobile frame.

test('format pane value shows only for the visual it was loaded for', () => {
  const matrix = { key: coverageKey('Page 1', 'matrix1'), value: ['Matrix labels'] }
  // Slicer selected: the matrix catalog/cards are not shown for it.
  assert.equal(valueForKey(matrix, coverageKey('Page 1', 'slicer1')), null)
  assert.deepEqual(valueForKey(matrix, coverageKey('Page 1', 'matrix1')), ['Matrix labels'])
  assert.equal(valueForKey(matrix, null), null)
  assert.equal(valueForKey(null, coverageKey('Page 1', 'matrix1')), null)
})

test('format pane and visualizations pane key their loaded format', () => {
  const pane = src('../src/components/panes/FormatPane.svelte')
  assert.match(pane, /valueForKey\(loaded, coverageKey\(pageName, visualName\)\)/)
  assert.doesNotMatch(pane, /let catalog = \$state/)
  const viz = src('../src/components/panes/VisualizationsPane.svelte')
  assert.match(viz, /valueForKey\(loadedFormat, visual \? String\(visual\.id\) : null\)/)
  assert.doesNotMatch(viz, /let format = \$state/)
})

test('undo, rename and page status announce after the settle', () => {
  const app = src('../src/App.svelte')
  // The helper announces only after settle, and a failure status set
  // while settling wins.
  assert.match(app, /async function settleStatus[\s\S]*?await settle\(\)\s*\n\s*if \(status === before\)/)
  for (const label of [
    'Added ${r.value.displayName}',
    'Renamed page to ${r.value.displayName}',
    "'Deleted page'",
    "Renamed '${name}' to '${out.newName}'",
  ]) {
    const at = app.indexOf(label)
    assert.ok(at > 0, label)
    assert.match(app.slice(Math.max(0, at - 200), at), /settleStatus\(/, label)
  }
  // Document undo/redo (the style branch above it is synchronous).
  assert.match(app, /await settleStatus\(`\$\{direction === 'undo' \? 'Undid' : 'Redid'\} \$\{label\}`, \(\) => afterEdit\(direction\)\)/)
  // Added Page selects the new tab inside the settle, before the status.
  const addPage = app.slice(app.indexOf('async function addPage()'), app.indexOf('async function renamePage'))
  assert.ok(
    addPage.indexOf('settleStatus') < addPage.indexOf('await afterEdit()') &&
      addPage.indexOf('await afterEdit()') < addPage.indexOf('selectPage(created.id)'),
    addPage,
  )
  assert.doesNotMatch(addPage, /status = \{ message: `Added/)
  // No success status stands before an afterEdit reload anywhere in
  // App: every edit surface announces through settleStatus.
  const lines = app.split('\n')
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].includes('await afterEdit')) continue
    for (let j = Math.max(0, i - 8); j < i; j++) {
      assert.doesNotMatch(lines[j], /\bstatus = \{/, `line ${j + 1}: ${lines[j]}`)
    }
  }
  // Format pane edit status also lands after onedited + reload.
  const pane = src('../src/components/panes/FormatPane.svelte')
  assert.ok(pane.indexOf('await onedited?.()') < pane.indexOf("onstatus?.(`${value === undefined"))
})

test('no-data claims need evidently empty data', () => {
  assert.equal(tableDataLoaded({ loaded: false, rows: 12 }, 0), true)
  assert.equal(tableDataLoaded({ loaded: false, rows: 0 }, 5), true)
  assert.equal(tableDataLoaded({ loaded: true, rows: 0 }, 0), true)
  assert.equal(tableDataLoaded({ loaded: false, rows: 0 }, 0), false)
  assert.equal(tableDataLoaded(null, 0), false)
  assert.equal(anyDataLoaded([{ loaded: false, rows: 3 }]), true)
  const table = src('../src/components/views/TableView.svelte')
  assert.match(table, /!tableDataLoaded\(status, info\.totalRows\)/)
  assert.doesNotMatch(table, /status && !status\.loaded/)
})

test('dax view distinguishes loading data from no data', () => {
  const dax = src('../src/components/views/DaxQueryView.svelte')
  assert.match(dax, /hasData: boolean \| null/)
  assert.match(dax, /hasData === null\}Loading data…/)
  assert.match(dax, /const withoutData = hasData === false/)
  const app = src('../src/App.svelte')
  assert.match(app, /hasData=\{dataLoadedState\}/)
  assert.match(app, /dataLoaded=\{dataLoadedState\}/)
})

test('refresh status announces after statuses reload', () => {
  const app = src('../src/App.svelte')
  const at = app.indexOf('await dataChanged()\n    if (doneStatus) status = doneStatus')
  assert.ok(at > 0)
  assert.doesNotMatch(app, /status = \{ message: done, isError: false \}/)
})

test('mobile board stacks on the first frame', () => {
  // Unmeasured surface (0): the phone viewport decides.
  assert.equal(dashboardStacked(false, 0, 390), true)
  assert.equal(dashboardStacked(false, 0, 1280), false)
  // Measured surface wins over the viewport.
  assert.equal(dashboardStacked(false, 1200, 390), false)
  assert.equal(dashboardStacked(false, 390, 1280), true)
  assert.equal(dashboardStacked(true, 1200, 1280), true)
  const dash = src('../src/components/views/DashboardView.svelte')
  assert.match(dash, /let surfaceW = \$state\(typeof window !== 'undefined' \? window\.innerWidth : 0\)/)
  assert.match(dash, /dashboardStacked\(mobile, surfaceW,/)
  // Cards keyed by page: no reused chart from the previous page.
  assert.match(dash, /displayVisuals as v, i \(`\$\{report\.id\}\|\$\{page\.id\}\|\$\{v\.id\}`\)/)
})
