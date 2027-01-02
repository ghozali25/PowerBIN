// Round-fifteen area C: Filters pane read-only + Sales/Date labels
// leaking across documents, Relative/Between stuck (cannot clear or
// change, count blank), and mixed date formats in one UI.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { canvasRenderIsCurrent, canvasStateKey, shouldClearCanvasState } from '../src/lib/canvasEdit.ts'
import {
  canonicalSummaryDates,
  dropdownSummary,
  isDropdownMode,
  filterCardValues,
  friendlyFilterSummary,
  parseFilterCardInput,
  slicerStateKey,
} from '../src/lib/dashboard.ts'
import {
  DEFAULT_RELATIVE_DURATION,
  canonicalDateLabel,
  normalizeRangeText,
  parseDate,
  shouldAdoptRelativeDraft,
} from '../src/lib/slicerRange.ts'

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

test('filter state does not leak across documents with the same names/ids', () => {
  // Same report/page names, different document: state must drop.
  const a = canvasStateKey('Report', 'Sales', 'd1')
  assert.equal(shouldClearCanvasState(a, canvasStateKey('Report', 'Sales', 'd1')), false)
  assert.equal(shouldClearCanvasState(a, canvasStateKey('Report', 'Sales', 'd2')), true)
  // Same report/page ids, different document: viewer slicer state resets.
  assert.notEqual(slicerStateKey('d1', 1, 2), slicerStateKey('d2', 1, 2))
  assert.equal(slicerStateKey('d1', 1, 2), slicerStateKey('d1', 1, 2))
  // A late render of the previous document is dropped, even with the
  // same report/page names (its Sales/Date selections stay out).
  const stale = { docId: 'd1', report: 'Report', page: 'Sales' }
  assert.equal(canvasRenderIsCurrent(stale, 'd2', 'Report', 'Sales'), false)
  assert.equal(canvasRenderIsCurrent(stale, 'd1', 'Report', 'Sales'), true)
  assert.equal(canvasRenderIsCurrent(stale, null, 'Report', 'Sales'), false)
  const app = src('../src/App.svelte')
  assert.match(app, /canvasRenderIsCurrent\(dto, doc\?\.summary\.docId/)
  assert.match(app, /canvasStateKey\(report\?\.name \?\? null, page\?\.name \?\? null, doc\?\.summary\.docId/)
  // Filters pane remounts per document (search/open/drafts are local).
  assert.match(app, /\{#key `\$\{documentGeneration\}:\$\{doc\?\.summary\.docId \?\? ''\}`\}\s*\n\s*<FiltersPane/)
  const dash = src('../src/components/views/DashboardView.svelte')
  assert.match(dash, /slicerStateKey\(docId, report\.id, page\.id\)/)
  // Every name-keyed map resets, not just some of them.
  for (const reset of ['slicerOptions = {}', 'pointOptions = {}', 'relativeDraft = {}', 'rangeIsDate = {}', 'dirtyDraft = {}', 'optionsError = {}']) {
    assert.ok(dash.includes(reset), reset)
  }
})

test('Filters pane cards are editable through report.filter.set', () => {
  assert.deepEqual(filterCardValues('Stores[Region] IN {"West", "East"}'), {
    values: ['West', 'East'],
    inverted: false,
  })
  assert.deepEqual(filterCardValues("Date[Day] IN {dt\"2025-03-01T00:00:00\"}"), {
    values: ['2025-03-01'],
    inverted: false,
  })
  assert.deepEqual(filterCardValues('Stores[Region] NOT IN {"West"}'), {
    values: ['West'],
    inverted: true,
  })
  assert.equal(filterCardValues('All values (no condition)'), null)
  assert.equal(filterCardValues('Sales[Amount] >= 100'), null)
  assert.deepEqual(parseFilterCardInput('West, East\nWest, 3/1/2025'), ['West', 'East', '2025-03-01'])
  assert.deepEqual(parseFilterCardInput(''), [])
  const pane = src('../src/components/panes/FiltersPane.svelte')
  assert.match(pane, /onsetfilter/)
  // Round 16b: the typed-values fallback (distinct list unavailable)
  // parses into the structured draft; the editor no longer seeds
  // from the truncated summary.
  assert.match(pane, /values: parseFilterCardInput\(\(e\.target as HTMLInputElement\)\.value\)/)
  assert.match(pane, /draftFromEditor\(f\.editor\)/)
  const app = src('../src/App.svelte')
  assert.match(app, /ops\.reportFilterSet\(/)
  // The registry command exists and converts by field type.
  const ops = src('../../crates/pbi-ops/src/commands/report_edit.rs')
  assert.match(ops, /id: "report\.filter\.set"/)
  assert.match(ops, /fn filter_literal/)
  assert.match(src('../../crates/pbi-ops/src/commands/mod.rs'), /ReportFilterSet/)
})

test('relative draft adopts after confirm and clear unsticks it; count never blank', () => {
  const draft = { anchor: 'last', duration: 3, period: 'months', includeToday: true, time: false }
  assert.equal(shouldAdoptRelativeDraft(false, draft, { ...draft, duration: 1 }), true)
  assert.equal(shouldAdoptRelativeDraft(true, draft, { ...draft, duration: 1 }), false)
  assert.equal(shouldAdoptRelativeDraft(true, draft, draft), true)
  assert.equal(DEFAULT_RELATIVE_DURATION, 1)
  const dash = src('../src/components/views/DashboardView.svelte')
  assert.match(dash, /shouldAdoptRelativeDraft\(!!dirtyDraft\[it\.visual\]/)
  // Clear only mutates local state after the engine accepted, and
  // clears the dirty flag so the next hydrate can adopt.
  assert.match(dash, /async function clearRelative[\s\S]*?dirtyDraft = \{ \.\.\.dirtyDraft, \[v\.name\]: false \}/)
  assert.match(dash, /async function clearRange[\s\S]*?dirtyDraft = \{ \.\.\.dirtyDraft, \[v\.name\]: false \}/)
  assert.doesNotMatch(dash, /duration: 3, period: 'months'/)
  // Editor count box and renderer both default instead of blank.
  assert.match(src('../src/components/views/ReportCanvas.svelte'), /value=\{rel\.duration \?\? DEFAULT_RELATIVE_DURATION\}/)
  const slicer = src('../../crates/pbi-render/src/visuals/slicer.rs')
  assert.match(slicer, /\.or\(Some\(1\)\)/)
})

test('between bounds report unset as null, so clearing one end cannot resurrect the other', () => {
  const slicer = src('../../crates/pbi-render/src/visuals/slicer.rs')
  assert.match(slicer, /low_value: lo,\s*\n\s*high_value: hi,/)
  assert.doesNotMatch(slicer, /low_value: Some\(lo_v\)/)
})

test('one canonical date label across the filter/slicer UI', () => {
  for (const [input, iso] of [
    ['2025-03-01', '2025-03-01'],
    ['2025-03-01T00:00:00', '2025-03-01'],
    ['dt"2025-03-01T00:00:00"', '2025-03-01'],
    ['3/1/2025', '2025-03-01'],
    ['2025/03/01', '2025-03-01'],
    ['01-Mar-2025', '2025-03-01'],
    ['Mar 1, 2025', '2025-03-01'],
  ] as const) {
    assert.equal(parseDate(input), iso, input)
    assert.equal(canonicalDateLabel(input), iso, input)
    assert.equal(normalizeRangeText(true, input), iso, input)
  }
  // Non-dates and bare numbers are never guessed into serial dates.
  assert.equal(canonicalDateLabel('West'), 'West')
  assert.equal(canonicalDateLabel('2025'), '2025')
  assert.equal(canonicalDateLabel('43981'), '43981')
  assert.equal(normalizeRangeText(true, '43981'), '2020-05-30')
  // Filters pane summary dates are ISO, not dt"…".
  assert.equal(friendlyFilterSummary("Date[Day] IN {dt\"2025-03-01T00:00:00\"}", 'Categorical'), 'is 2025-03-01')
  assert.equal(friendlyFilterSummary('Stores[Region] IN {"West", "East"}', 'Categorical'), 'is West or East')
  assert.equal(canonicalSummaryDates('is 3/1/2025 or 01-Mar-2025'), 'is 2025-03-01 or 2025-03-01')
  // Renderer box text is ISO too (no column-format or m/d/yyyy mix).
  const slicer = src('../../crates/pbi-render/src/visuals/slicer.rs')
  assert.match(slicer, /oa_date_label\(43981\.0\), "2020-05-30"/)
  assert.doesNotMatch(slicer, /format!\("\{m\}\/\{d\}\/\{y\}"\)/)
})

test('dropdown slicer style is a real shadcn dropdown, not pills', () => {
  assert.equal(isDropdownMode('Dropdown'), true)
  assert.equal(isDropdownMode(' dropdown '), true)
  assert.equal(isDropdownMode('Basic'), false)
  assert.equal(isDropdownMode(null), false)
  assert.equal(dropdownSummary([]), 'All')
  assert.equal(dropdownSummary(['West']), 'West')
  assert.equal(dropdownSummary(['West', 'East']), 'West, East')
  assert.equal(dropdownSummary(['West', 'East', 'North']), '3 selected')
  const dash = src('../src/components/views/DashboardView.svelte')
  assert.match(dash, /isDropdownMode\(v\.slicerMode\)/)
  assert.match(dash, /class="[^"]*dropdown-btn[^"]*"[\s\S]*?aria-haspopup="listbox"[\s\S]*?aria-expanded/)
  assert.match(dash, /class="dropdown-chevron"/)
  assert.match(dash, /class="dropdown-popover" role="listbox" aria-multiselectable="true"/)
  assert.match(dash, /class="dropdown-item"[\s\S]*?type="checkbox"[\s\S]*?toggleSlicer/)
  assert.match(dash, /\.(dropdown-btn|dropdown-trigger) \{[^}]*border: 1px solid var\(--input\)/)
  assert.match(dash, /\.dropdown-popover \{[^}]*box-shadow:/)
  assert.match(dash, /\.card\.dropdown-open \{ overflow: visible/)
})
