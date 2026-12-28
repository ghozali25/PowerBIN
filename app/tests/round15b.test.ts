// Round-fifteen area B: shadcn slicer multi-select lost on reload,
// dropdown reading as single-select, checkboxes unchecked though
// selected, and the second slicer's empty Field well with flipped
// checkboxes.
//
// Roots fixed:
// - SelectionOut carried no inverted flag, so the dashboard hydrate
//   drew an inverted ("Select all" minus …) slicer's excluded values
//   as the checked ones.
// - A report with an Apply button staged dashboard selections as
//   pending; the dashboard has no Apply button, so they were never
//   applied/persisted and the next hydrate reverted a multi-select
//   to the old applied single value.
// - Hydrate protection ended when the hydrate started, so a hydrate
//   reading the pre-apply state overwrote a fresh local selection.
// - A slicer whose field is stored under a role other than `Values`
//   showed an empty Field well and persist refused its selection.
// - The Format pane had no Single select / Multi-select with Ctrl
//   toggles, so a dropdown could not leave Ctrl multi-select there.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  isDropdownSlicer,
  mergeSlicerStates,
  slicerDropdownSummary,
  slicerCheckedValues,
  slicerOptionChecked,
  slicerSelectedCount,
  slicerStatesFromSelections,
  toggleMultiValue,
} from '../src/lib/dashboard.ts'
import { buildWellRows, fallbackWellSpecs } from '../src/lib/canvasEdit.ts'
import { readingStateSignature } from '../src/lib/autosave.ts'

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const dashboard = () => src('../src/components/views/DashboardView.svelte')

test('inverted slicer: excluded values are unchecked, the rest checked', () => {
  const states = slicerStatesFromSelections([
    { kind: 'slicer', visual: 'month', values: ['Jan'], inverted: true },
    { kind: 'slicer', visual: 'year', values: ['2024', '2025'], inverted: false },
    { kind: 'crossFilter', visual: 'chart', values: ['Jan'] },
  ])
  assert.deepEqual(states.month, { values: ['Jan'], inverted: true })
  const months = ['Jan', 'Feb', 'Mar']
  assert.equal(slicerOptionChecked(states.month, 'Jan'), false)
  assert.equal(slicerOptionChecked(states.month, 'Feb'), true)
  assert.deepEqual(slicerCheckedValues(months, states.month), ['Feb', 'Mar'])
  assert.equal(slicerSelectedCount(months, states.month), 2)
  assert.equal(slicerSelectedCount(['2024', '2025', '2026'], states.year), 2)
  // Inverted with nothing excluded = everything checked, still a state.
  const all = slicerStatesFromSelections([
    { kind: 'slicer', visual: 'month', values: [], inverted: true },
  ])
  assert.deepEqual(slicerCheckedValues(months, all.month), months)
  // Toggling an inverted slicer converts through the checked list.
  const next = toggleMultiValue(slicerCheckedValues(months, states.month), 'Feb', false)
  assert.deepEqual(next, ['Mar'])
})

test('hydrate never reverts a local multi-select to the old single value', () => {
  const local = { year: { values: ['2024', '2025'], inverted: false } }
  // Hydrate read the pre-apply applied selection (single 2024).
  const stale = { year: { values: ['2024'], inverted: false } }
  const merged = mergeSlicerStates(local, stale, new Set(['year']))
  assert.deepEqual(merged.state.year.values, ['2024', '2025'])
  assert.deepEqual(merged.confirmed, [])
  // A hydrate confirming the local state ends the protection, so a
  // later sync/reset flows through again.
  const confirmed = mergeSlicerStates(local, local, new Set(['year']))
  assert.deepEqual(confirmed.confirmed, ['year'])
  const reset = mergeSlicerStates(local, {}, new Set())
  assert.deepEqual(reset.state, {})
  // Local clear vs stale hydrated selection stays cleared.
  const cleared = mergeSlicerStates(
    { year: { values: [], inverted: false } },
    stale,
    new Set(['year']),
  )
  assert.deepEqual(cleared.state, {})
})

test('dashboard applies a staged pending selection and seeds inverted', () => {
  const d = dashboard()
  assert.match(d, /i\.visual === v\.name && i\.pending/)
  assert.match(d, /backend\.applySlicers\(report\.id, page\.id, v\.name\)/)
  assert.match(d, /slicerStatesFromSelections\(r\.value\.selections\)/)
  assert.match(d, /mergeSlicerStates\(localStates,/)
  assert.match(d, /slicerSelectionInverted/)
  // Rust carries the flag the hydrate reads.
  const canvas = src('../../crates/pbi-ops/src/canvas.rs')
  assert.match(canvas, /pub inverted: bool/)
  assert.match(canvas, /inverted: sel\.inverted/)
  assert.match(src('../src/lib/ops.gen.ts'), /inverted: boolean/)
})

test('second slicer: bound field shows in the Field well whatever its role', () => {
  const fields = [{ role: 'Category', kind: 'column', displayName: 'Month' }]
  const rows = buildWellRows(fields, fallbackWellSpecs('slicer'))
  assert.equal(rows.length, 1)
  assert.equal(rows[0].role, 'Values')
  assert.equal(rows[0].displayName, 'Field')
  assert.deepEqual(rows[0].items.map((i) => i.dto.displayName), ['Month'])
  // Multi-well visuals keep unknown roles as their own row.
  const chart = buildWellRows(
    [{ role: 'Play', kind: 'column', displayName: 'Month' }],
    fallbackWellSpecs('barChart'),
  )
  assert.ok(chart.some((r) => r.role === 'Play' && r.items.length === 1))
  // Backend mirrors: slicer_fields falls back to the stored role so
  // persist accepts the selection; remove/move resolve the well role.
  const interaction = src('../../crates/pbi-render/src/query/interaction.rs')
  assert.match(interaction, /all = visual\.projections\.iter\(\)\.collect\(\)/)
  const edit = src('../../crates/pbi-ops/src/commands/report_edit.rs')
  assert.match(edit, /fn resolve_well_role/)
  assert.match(edit, /let role = resolve_well_role\(visual, &p\.role\)/)
})

test('format pane can set Single select and Multi-select with Ctrl', () => {
  const catalog = src('../../crates/pbi-pbir/src/format_catalog.rs')
  assert.match(catalog, /"strictSingleSelect",\s*\n\s*"Single select"/)
  assert.match(catalog, /"singleSelect",\s*\n\s*"Multi-select with Ctrl"/)
})

test('autosave signature tells inverted from explicit selections', () => {
  const explicit = readingStateSignature([
    { kind: 'slicer', visual: 'month', summary: 'is Jan', values: ['Jan'], inverted: false },
  ])
  const inverted = readingStateSignature([
    { kind: 'slicer', visual: 'month', summary: 'is Jan', values: ['Jan'], inverted: true },
  ])
  assert.notEqual(explicit, inverted)
})

test('dropdown style is a real shadcn dropdown, not pills', () => {
  assert.equal(isDropdownSlicer('Dropdown'), true)
  assert.equal(isDropdownSlicer(' dropdown '), true)
  assert.equal(isDropdownSlicer('Basic'), false)
  assert.equal(isDropdownSlicer(null), false)
  const years = ['2023', '2024', '2025']
  assert.equal(slicerDropdownSummary(years, undefined), 'All')
  assert.equal(slicerDropdownSummary(years, { values: ['2024'], inverted: false }), '2024')
  assert.equal(
    slicerDropdownSummary(years, { values: ['2024', '2025'], inverted: false }),
    '2 selected',
  )
  assert.equal(slicerDropdownSummary(years, { values: ['2023'], inverted: true }), '2 selected')
  const d = dashboard()
  assert.match(d, /isDropdownMode\(v\.slicerMode\)/)
  assert.match(d, /class="[^"]*dropdown-trigger[^"]*"/)
  assert.match(d, /aria-haspopup="listbox"/)
  assert.match(d, /aria-multiselectable="true"/)
  assert.match(d, /class="dropdown-chevron"/)
  assert.match(d, /m6 9 6 6 6-6/)
  assert.match(d, /class="dropdown-popover"/)
  assert.match(d, /class="dropdown-checkbox"/)
  assert.match(d, /\.dropdown-popover \{[^}]*box-shadow:/)
  assert.match(d, /\.dropdown-trigger \{[^}]*border: 1px solid var\(--input\)/)
  assert.match(d, /data-slicer-dropdown/)
})
