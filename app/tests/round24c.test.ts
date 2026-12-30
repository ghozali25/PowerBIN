import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  slicerAllChecked,
  slicerCheckedValues,
  slicerDropdownSummary,
  slicerOptionChecked,
} from '../src/lib/dashboard.ts'
import { dropdownIntentAfterClick, dropdownsToReopen, editorClickAction, parseHit } from '../src/lib/canvas.ts'

// Round 24 area C: slicer editor audit (FMCG Year/Country dropdowns).
// Editor and published viewer must read the same slicer state the same
// way; the dropdown survives Updating rerenders; first click selects.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const canvas = src('../src/components/views/ReportCanvas.svelte')
const dashboard = src('../src/components/views/DashboardView.svelte')
const years = ['2019', '2020', '2021', '2022']

test('All/nothing-checked is not all-checked in either surface', () => {
  // FMCG saved state: inverted property, no filter. Viewer draws
  // nothing checked; clicking 2021 selects only 2021.
  assert.equal(slicerAllChecked(years, undefined), false)
  assert.equal(slicerAllChecked(years, { values: [], inverted: false }), false)
  assert.deepEqual(slicerCheckedValues(years, { values: ['2021'], inverted: false }), ['2021'])
  assert.equal(slicerOptionChecked({ values: ['2021'], inverted: false }, '2021'), true)
  assert.equal(slicerDropdownSummary(years, undefined), 'All')
  // Explicit select-all: every row checked, summary still All, and
  // unchecking one excludes only it.
  const all = { values: [] as string[], inverted: true }
  assert.equal(slicerAllChecked(years, all), true)
  assert.equal(slicerDropdownSummary(years, all), 'All')
  assert.deepEqual(slicerCheckedValues(years, { values: ['2021'], inverted: true }), ['2019', '2020', '2022'])
  assert.equal(slicerDropdownSummary(years, { values: ['2021'], inverted: true }), '3 selected')
})

test('backend all-checked comes from the selection, not the persisted property', () => {
  const render = src('../../crates/pbi-render/src/visuals/slicer.rs')
  const ops = src('../../crates/pbi-ops/src/canvas.rs')
  assert.ok(render.includes('let all_checked = slicer.all_selected && slicer.inverted;'))
  assert.ok(ops.includes('let all_checked = current.is_all() && current.inverted;'))
  assert.ok(!render.includes('inverted_mode || slicer.inverted'))
  assert.ok(!ops.includes('inverted_mode || current.inverted'))
})

test('published dropdown offers the editor Select all row and All footer', () => {
  assert.ok(dashboard.includes('v.slicerSelectAll && slicerChoices(v).length > 0'))
  assert.ok(dashboard.includes('toggleSelectAll(v)'))
  assert.ok(dashboard.includes("backend.setSlicer(report.id, page.id, v.name, [], true)"))
  assert.ok(dashboard.includes("slicerCount(v) === 0 ? 'All'"))
  const dto = src('../../crates/pbi-views/src/dto.rs')
  const mapping = src('../../crates/pbi-views/src/mapping.rs')
  assert.ok(dto.includes('pub slicer_select_all: bool'))
  assert.ok(mapping.includes('selectAllCheckboxEnabled'))
})

test('editor popup paints above the selection chrome', () => {
  // Selected slicer's outline/handles (chrome z 3) clipped the popup's
  // Select all row when the overlay sat at z 2.
  assert.match(canvas, /\.overlay-layer \{\s*z-index: 4;/)
  assert.match(canvas, /\.chrome-layer \{\s*z-index: 3;/)
})

test('dropdown intent survives Updating rerenders, explicit close wins', () => {
  const open = dropdownIntentAfterClick(new Set(), parseHit('year|button'), new Set())
  assert.deepEqual([...open], ['year'])
  // A rerender landing closed (Updating/autosave) reopens it once.
  const closed = [{ visual: 'year', dropdownOpen: false, slicerMode: 'dropdown' }]
  assert.deepEqual(dropdownsToReopen(open, closed), ['year'])
  assert.deepEqual(dropdownsToReopen(open, closed, new Set(['year'])), [], 'no double toggle')
  // Item click keeps intent; button/Esc/outside clear it.
  assert.deepEqual([...dropdownIntentAfterClick(open, parseHit('year|slicerItem|2'), open)], ['year'])
  assert.deepEqual([...dropdownIntentAfterClick(open, parseHit('year|button'), open)], [])
  assert.deepEqual([...dropdownIntentAfterClick(open, null, open)], [])
})

test('first click cross-filters a chart, slicer controls act at once', () => {
  const hit = (kind: string, visual = 'Sales') => ({ id: 'x', visual, kind: kind as never })
  assert.equal(editorClickAction(true, null, hit('dataPoint')), 'interact')
  assert.equal(editorClickAction(true, 'Sales', hit('dataPoint')), 'interact')
  assert.equal(editorClickAction(true, null, hit('slicerItem', 'Year')), 'interact')
  assert.equal(editorClickAction(true, null, hit('button', 'Year')), 'interact')
})
