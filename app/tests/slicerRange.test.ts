// Tests of the range and relative date slicer controls (src/lib/slicerRange.ts). Run by `npm run check`.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { handleX, isoToOaDate, oaDateToIso, parseRangeInput, periodFor, relativePeriods, step, valueAt } from '../src/lib/slicerRange.ts'

const track = { x: 100, y: 50, width: 200, height: 10 }

test('OADate day numbers convert to and from ISO dates', () => {
  assert.equal(oaDateToIso(45658), '2025-01-01')
  assert.equal(oaDateToIso(45658.75), '2025-01-01')
  assert.equal(isoToOaDate('2025-01-01'), 45658)
  assert.equal(isoToOaDate('1899-12-30'), 0)
})

test('typed bounds parse as dates or numbers', () => {
  const date = { isDate: true }
  const number = { isDate: false }
  assert.equal(parseRangeInput(date, '2025-03-01'), '2025-03-01')
  assert.equal(parseRangeInput(date, '3/1/2025'), '2025-03-01')
  assert.equal(parseRangeInput(date, '2/30/2025'), null)
  assert.equal(parseRangeInput(date, 'soon'), null)
  assert.equal(parseRangeInput(number, '1,250.5'), 1250.5)
  assert.equal(parseRangeInput(number, ''), null)
  assert.equal(parseRangeInput(number, 'x'), null)
})

test('handles map values to the track and back', () => {
  const range = { track, min: 0, max: 50, integer: true, isDate: false }
  assert.equal(handleX(range, 25), 200)
  assert.equal(handleX(range, 80), 300)
  assert.equal(valueAt(range, 200), 25)
  assert.equal(valueAt(range, 203), 26)
  assert.equal(valueAt(range, 0), 0)
  assert.equal(valueAt({ ...range, integer: false }, 203), 25.75)
  assert.equal(valueAt({ ...range, track: null }, 200), null)
  assert.equal(step(range), 1)
  assert.equal(step({ ...range, integer: false }), 0.5)
})

test('relative periods follow the anchor and the time mode', () => {
  assert.deepEqual(
    relativePeriods('this', false).map((p) => p.value),
    ['days', 'weeks', 'months', 'years'],
  )
  assert.equal(relativePeriods('last', false).length, 7)
  assert.deepEqual(
    relativePeriods('next', true).map((p) => p.label),
    ['Minutes', 'Hours'],
  )
  assert.equal(periodFor('this', false, 'calendarMonths'), 'months')
  assert.equal(periodFor('last', false, 'calendarMonths'), 'calendarMonths')
  assert.equal(periodFor('last', true, 'years'), 'minutes')
})

// Viewer helpers (src/lib/dashboard.ts): legend routing, cross-filter hit
// ids, slicer state merge, Blank/Year values, reading-view pages.
import {
  hitIdCandidates,
  hitIdForPattern,
  hitPatternOf,
  mergeSlicerValues,
  readingNeighbour,
  readingPage,
  readingPages,
  slicerOptionsFromRows,
  slicerWireValue,
  svgOnlyForVisual,
} from '../src/lib/dashboard.ts'

test('multi-series and target visuals route to the legend renderer', () => {
  assert.equal(svgOnlyForVisual('hundredPercentStackedColumnChart', 5), false) // Loyalty mix stacked island
  assert.equal(svgOnlyForVisual('gauge', 3), true) // Stores target/stretch
  assert.equal(svgOnlyForVisual('clusteredBarChart', 3), false) // Sales + Target island grouped
  assert.equal(svgOnlyForVisual('clusteredBarChart', 2), false)
  assert.equal(svgOnlyForVisual('donutChart', 2), false) // bklit pie counting centre
  assert.equal(svgOnlyForVisual('pieChart', 2), false)
  assert.equal(svgOnlyForVisual('kpi', 3), true)
})

test('cross-filter hit ids are deterministic, never fuzzy-matched', () => {
  assert.deepEqual(hitIdCandidates('v', 1), ['v|dataPoint|0|1', 'v|dataPoint|1|0'])
  assert.deepEqual(hitIdCandidates('v', 11, hitIdForPattern('v', 11, 'index-first')), [
    'v|dataPoint|11|0',
    'v|dataPoint|0|11',
  ])
  assert.equal(hitPatternOf('v|dataPoint|0|3', 'v', 3), 'series-first')
  assert.equal(hitPatternOf('v|dataPoint|3|0', 'v', 3), 'index-first')
})

test('hydrate never clobbers a slicer changed after it started (Year)', () => {
  const local = { Year: ['2025'], Region: ['West'] }
  const hydrated = { Region: ['East'] }
  assert.deepEqual(mergeSlicerValues(local, hydrated, new Set(['Year'])), {
    Region: ['East'],
    Year: ['2025'],
  })
  assert.deepEqual(mergeSlicerValues({ Year: [] }, { Year: ['2024'] }, new Set(['Year'])), {})
})

test('Blank stays an option and Year stays numeric, codes stay text', () => {
  assert.deepEqual(slicerOptionsFromRows([[''], ['Gold'], ['Gold'], [' ']]), ['(Blank)', 'Gold'])
  assert.equal(slicerWireValue('2025'), 2025)
  assert.equal(slicerWireValue('007'), '007')
  assert.equal(slicerWireValue('2025-06'), '2025-06')
  assert.equal(slicerWireValue('(Blank)'), '(Blank)')
})

test('reading view skips hidden pages but drillthrough still opens one', () => {
  const pages = [
    { id: 1, name: 'home', hidden: false },
    { id: 2, name: 'detail', hidden: true },
    { id: 3, name: 'stores', hidden: false },
  ]
  assert.deepEqual(readingPages(pages).map((p) => p.id), [1, 3])
  assert.equal(readingPage(pages, null, 'detail')?.id, 1)
  assert.equal(readingPage(pages, 2, 'home')?.id, 2)
  assert.equal(readingNeighbour(pages, 1, 1)?.id, 3)
  assert.equal(readingNeighbour(pages, 3, 1), null)
})
