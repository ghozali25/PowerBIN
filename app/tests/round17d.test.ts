import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

// Round 17 area D (live retest): Get data was a no-op, the Filters
// dropdown clipped at the pane edge, Problems could not be opened,
// and the right panes would not scroll to their last item.
//   - Get data: the ribbon button is enabled on backend alone, but
//     openGetData gated on canEdit (local model + not view mode), so
//     an enabled click dead-ended; File > Get data opened a file
//     picker behind the backstage instead of the dialog.
//   - Filter clip: the Basic dropdown popover was absolutely
//     positioned inside the pane scroll container and clipped by
//     the scrollport.
//   - Problems: the status-bar button only existed after a lint run
//     landed; the panel table's nowrap Origin column clipped the
//     Message column behind a horizontal scroll.
//   - Pane scroll: .workspace overflow-x:auto computed overflow-y
//     to auto (the row scrolled, not the pane), Pane .content
//     scrolled both axes, and Properties nested a second
//     height:100% scrollport inside the pane's.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const app = src('../src/App.svelte')

test('Get data always reaches the dialog from its triggers', () => {
  const open = app.slice(app.indexOf('async function openGetData'), app.indexOf('async function spreadsheetImported'))
  // View mode and a missing/remote model are resolved, not dead ends.
  assert.match(open, /else if \(viewMode\) setViewMode\(false\)/)
  assert.match(open, /if \(isSample \|\| !doc \|\| !localModel\) \{[\s\S]*?if \(!\(await newBlankDocument\(\)\)\) return/)
  assert.match(open, /getDataDialog = \{ initial \}/)
  // The backstage sits above the dialog: it closes first.
  assert.match(open, /backstage = null/)
  // File > Get data opens the same dialog, not a picker behind it.
  assert.match(app, /ongetdata=\{\(\) => void openGetData\('file'\)\}/)
  assert.doesNotMatch(app, /ongetdata=\{\(\) => void pickAndOpen/)
  // Ribbon triggers still route through openGetData.
  assert.match(app, /getData: \(\) => void openGetData\('file'\)/)
  assert.match(app, /getDataUrl: \(\) => void openGetData\('url'\)/)
})

test('Filters dropdown is in flow, never clipped by the pane scrollport', () => {
  const pane = src('../src/components/panes/FiltersPane.svelte')
  const popover = pane.slice(pane.indexOf('.dropdown-popover {'), pane.indexOf('.dropdown-search {'))
  assert.doesNotMatch(popover, /position:\s*absolute/)
  assert.match(popover, /margin-top: 4px/)
  assert.doesNotMatch(pane, /dropdown-open/)
  assert.match(pane, /\.dropdown-list \{[^}]*overflow-y: auto; overscroll-behavior: contain/)
})

test('Problems is always openable and its table fits the panel', () => {
  const bar = src('../src/components/shell/StatusBar.svelte')
  // Offered whenever a document is open, lint landed or not.
  assert.match(bar, /\{#if summary && onproblems\}/)
  assert.doesNotMatch(bar, /\{#if problems && onproblems\}/)
  assert.match(bar, /problemsLabel\(problems \?\? \[\]\)/)
  // Opening it requests a fresh lint when none has landed; a second
  // click closes, like the diagnostics toggle.
  assert.match(app, /if \(allProblems === null\) lintSoon\.schedule\(\)/)
  assert.match(app, /if \(diagnosticsOpen && diagnosticsTab === 'problems'\) diagnosticsOpen = false/)
  const panel = src('../src/components/DiagnosticsPanel.svelte')
  assert.match(panel, /table-layout: fixed/)
  assert.match(panel, /\.body \{[^}]*overflow-y: auto;[^}]*overscroll-behavior: contain/)
  assert.doesNotMatch(panel, /\.body \{[^}]*overflow: auto/)
})

test('each right pane scrolls independently to its last item', () => {
  // The workspace row must not become the vertical scroller.
  assert.match(app, /\.workspace \{[^}]*overflow-x: auto;[^}]*overflow-y: hidden/)
  const pane = src('../src/components/shell/Pane.svelte')
  assert.match(pane, /\.pane \{[^}]*max-height: 100%;[^}]*overflow: hidden/)
  assert.match(pane, /\.content \{[^}]*overflow-x: hidden;[^}]*overflow-y: auto;[^}]*overscroll-behavior: contain/)
  // Data tree: same single-axis contained scroll.
  const data = src('../src/components/panes/DataPane.svelte')
  assert.match(data, /\.tree-scroll \{[^}]*overflow-x: hidden;[^}]*overflow-y: auto/)
  // Properties must not nest a second height:100% scrollport.
  const props = src('../src/components/PropertiesPane.svelte')
  const root = props.slice(props.indexOf('.properties {'), props.indexOf('.object-header {'))
  assert.doesNotMatch(root, /height: 100%/)
  assert.doesNotMatch(root, /overflow: auto/)
})
