import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  dropdownIntentAfterClick,
  dropdownToggleHit,
  editorClickAction,
  parseHit,
} from '../src/lib/canvas.ts'

// Round 28 slice E: slicer dropdown first click in the editor.
// The box/item already acted at once; a header/background/padding
// click resolved to `visual` and only selected, so the dropdown
// opened only on a second click aimed at the box. The whole card is
// the trigger now, in the editor and (title) in the viewer.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const canvas = src('../src/components/views/ReportCanvas.svelte')
const dashboard = src('../src/components/views/DashboardView.svelte')

test('dropdown slicer background maps to its button hit', () => {
  assert.deepEqual(dropdownToggleHit(parseHit('year|visual'), 'dropdown'), {
    id: 'year|button',
    visual: 'year',
    kind: 'button',
  })
  // Escaped visual names keep their encoding; a synthetic fallback
  // hit (no id) encodes the name the same way the renderer does.
  assert.equal(dropdownToggleHit(parseHit('a%7Cb|visual'), 'dropdown')?.id, 'a%7Cb|button')
  assert.equal(
    dropdownToggleHit({ id: '', visual: 'a|b%c', kind: 'visual' }, 'dropdown')?.id,
    'a%7Cb%25c|button',
  )
  // The mapped hit passes the editor gate on the first click, before
  // any selection exists, and toggles intent open then closed.
  const toggle = dropdownToggleHit(parseHit('year|visual'), 'dropdown')
  assert.equal(editorClickAction(true, null, toggle), 'interact')
  const open = dropdownIntentAfterClick(new Set(), toggle, new Set())
  assert.deepEqual([...open], ['year'])
  assert.deepEqual([...dropdownIntentAfterClick(open, toggle, open)], [])
})

test('other slicer modes and visuals keep their own hit', () => {
  for (const mode of ['list', 'tile', 'range', 'relative', null, undefined])
    assert.equal(dropdownToggleHit(parseHit('year|visual'), mode), null, String(mode))
  // Controls and data points are never remapped.
  for (const id of ['year|button', 'year|slicerItem|2', 'sales|dataPoint|0|1', 'sales|legend|0'])
    assert.equal(dropdownToggleHit(parseHit(id), 'dropdown'), null, id)
  assert.equal(dropdownToggleHit(null, 'dropdown'), null)
  // A chart background still only selects in the editor.
  assert.equal(editorClickAction(true, null, parseHit('sales|visual')), 'select-only')
})

test('editor click path wires the toggle before the gate', () => {
  assert.ok(canvas.includes('dropdownToggleHit(rawEffective,'))
  // Round 29d: geometry (open popup, then topmost card) resolves
  // before the DOM hit, superseding the containing.length guard.
  assert.ok(canvas.includes('const hit = popup?.hit ?? toggleHit ?? rawHit'))
  // Search box and popup background still win over the toggle: the
  // search check and the overlay close run on the raw hit first.
  assert.ok(canvas.indexOf('void openSearch(search)') < canvas.indexOf('const toggleHit'))
  assert.ok(canvas.indexOf('inOverlay(event)') < canvas.indexOf('const toggleHit'))
  assert.ok(canvas.includes('slicerCardHitAt(rendered.visuals, rendered.interactions, rendered.hitRegions, point.x, point.y)'))
  // Keyboard Enter/Space on a dropdown slicer toggles too.
  assert.ok(canvas.includes("dropdownToggleHit(\n        { id: '', visual: v.name, kind: 'visual' },"))
})

test('viewer title toggles the dropdown, Clear stays separate', () => {
  assert.ok(dashboard.includes('class:dropdown-title={isDropdownMode(v.slicerMode)}'))
  assert.ok(dashboard.includes('e.stopPropagation(); openDropdown = openDropdown === v.name ? null : v.name'))
  assert.ok(dashboard.includes('.slicer-title.dropdown-title { cursor: pointer; }'))
  // The trigger itself is unchanged: first click opens, Esc/outside close.
  assert.ok(dashboard.includes("onclick={() => (openDropdown = openDropdown === v.name ? null : v.name)}"))
})
