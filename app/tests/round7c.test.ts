import assert from 'node:assert/strict'
import test from 'node:test'
import { selectionSignature } from '../src/lib/autosave.ts'
import { dropdownIntentAfterClick, dropdownsToReopen, parseHit } from '../src/lib/canvas.ts'

const hit = (id: string) => parseHit(id)
const open = (...names: string[]) => new Set(names)

test('dropdown intent: first click opens, item keeps open, toggle/Esc-outside closes', () => {
  // First click on the dropdown box opens (intent counts before the render lands).
  let intent = dropdownIntentAfterClick(open(), hit('year|button'), open())
  assert.deepEqual([...intent], ['year'])
  // A render that lands closed (Updating…/refresh race) is reconciled open.
  assert.deepEqual(
    dropdownsToReopen(intent, [{ visual: 'year', dropdownOpen: false, slicerMode: 'dropdown' }]),
    ['year'],
  )
  // Item click (isolate or Ctrl-add) keeps the dropdown open.
  intent = dropdownIntentAfterClick(intent, hit('year|slicerItem|2'), open('year'))
  assert.deepEqual([...intent], ['year'])
  assert.deepEqual(
    dropdownsToReopen(intent, [{ visual: 'year', dropdownOpen: true, slicerMode: 'dropdown' }]),
    [],
  )
  // Selection-change re-render showing it closed reopens; a list slicer or a
  // vanished visual is never reopened.
  assert.deepEqual(
    dropdownsToReopen(intent, [{ visual: 'year', dropdownOpen: false, slicerMode: 'list' }]),
    [],
  )
  assert.deepEqual(dropdownsToReopen(intent, []), [])
  // Toggle button closes; empty canvas and other visuals close too.
  assert.deepEqual([...dropdownIntentAfterClick(intent, hit('year|button'), open('year'))], [])
  assert.deepEqual([...dropdownIntentAfterClick(intent, null, open('year'))], [])
  assert.deepEqual([...dropdownIntentAfterClick(intent, hit('bars|dataPoint|0|1'), open('year'))], [])
  // Second button click during Updating (render not landed) is a close, and
  // opening another slicer replaces the intent.
  const opening = dropdownIntentAfterClick(open(), hit('year|button'), open())
  assert.deepEqual([...dropdownIntentAfterClick(opening, hit('year|button'), open())], [])
  assert.deepEqual([...dropdownIntentAfterClick(opening, hit('region|button'), open('year'))], ['region'])
})

test('selectionSignature: stable across selection order, changes with values', () => {
  const a = selectionSignature(
    [
      { visual: 'year', kind: 'slicer', summary: 'is 2025', values: ['2025'] },
      { visual: 'region', kind: 'slicer', summary: 'is North', values: ['North'] },
    ],
    { filters: [] },
  )
  const b = selectionSignature(
    [
      { visual: 'region', kind: 'slicer', summary: 'is North', values: ['North'] },
      { visual: 'year', kind: 'slicer', summary: 'is 2025', values: ['2025'] },
    ],
    { filters: [] },
  )
  assert.equal(a, b)
  const cleared = selectionSignature([], { filters: [] })
  assert.notEqual(a, cleared, 'clearing back to All is a change that must persist')
  const other = selectionSignature([{ visual: 'year', kind: 'slicer', summary: 'is 2024', values: ['2024'] }], { filters: [] })
  assert.notEqual(a, other)
})
