import assert from 'node:assert/strict'
import test from 'node:test'
import { AutosaveGate } from '../src/lib/autosave.ts'
import { chartData, renderAnimated, visualDataReady, catalogRows } from '../src/lib/animated.ts'
import { geocodePlace, normalizePlace, parsePlaceLabel, sphericalCentre, declutterLabels } from '../src/lib/geo.ts'

test('autosave discard suppresses revision, new edit re-arms', async () => {
  const g = new AutosaveGate()
  g.discard(1, 5)
  assert.equal(g.isSuppressed(1, 5), true)
  assert.equal(g.isSuppressed(1, 6), false)
  g.edited(1)
  assert.equal(g.isSuppressed(1, 5), false)
  let done = false
  const p = g.track(new Promise<void>((r) => setTimeout(() => { done = true; r() }, 10)))
  assert.equal(g.busy, true)
  await g.settle()
  await p
  assert.equal(done, true)
  assert.equal(g.busy, false)
})

test('transient labels-only measure is not ready, never Count=1', () => {
  const data = chartData('Category,Sales\nOnline,\nRetail,\n')
  assert.deepEqual(data.labels, ['Online', 'Retail'])
  assert.equal(data.series.length, 0)
  const fields = [{ role: 'Category', kind: 'column' }, { role: 'Values', kind: 'aggregation', aggregation: 'sum' }]
  assert.equal(visualDataReady('pie', fields, data), false)
  const svg = renderAnimated('pie', data, { width: 400, height: 300, expectSeries: true })
  assert.ok(!svg.includes('Count'))
  assert.ok(svg.includes('Loading'))
  const ready = chartData('Category,Sales\nOnline,10\nRetail,5\n')
  assert.equal(visualDataReady('pie', fields, ready), true)
  assert.equal(visualDataReady('table', fields, data), true)
})

test('legend indices carry original row, small slice selectable', () => {
  const labels = ['Big', 'Mid', 'Tiny']
  const rows = catalogRows(labels, [{ name: 'Sales', values: [1000, 100, 1] }], [2, 0, 1])
  assert.deepEqual(rows.map((r) => r.sourceIndex), [2, 0, 1])
  const svg = renderAnimated('pie', { labels, series: [{ name: 'Sales', values: [1000, 100, 1] }], headers: ['Category', 'Sales'], rows: [] },
    { width: 600, height: 400 })
  for (const lab of labels) assert.ok(svg.includes(`data-legend-label="${lab}"`), lab)
})

test('geocode suffix, alias, spherical centre, declutter', () => {
  const portlands = [
    { name: 'Portland', admin: 'Oregon', country: 'United States', iso2: 'US', coordinates: [-122.6, 45.5] as [number, number] },
    { name: 'Portland', admin: 'Maine', country: 'United States', iso2: 'US', coordinates: [-70.2, 43.6] as [number, number] },
  ]
  assert.equal(geocodePlace('Portland, ME', portlands)?.admin, 'Maine')
  assert.equal(geocodePlace('Portland, OR', portlands)?.admin, 'Oregon')
  assert.equal(parsePlaceLabel('Seattle, WA').city, 'seattle')
  assert.equal(normalizePlace('São Paulo'), 'sao paulo')
  assert.equal(normalizePlace('NYC'), 'new york')
  const centre = sphericalCentre([
    { coordinates: [178, -17], value: 10 },
    { coordinates: [-172, -43], value: 10 },
  ])!
  assert.ok(Math.abs(Math.abs(centre[0]) - 180) < 20, String(centre))
  const placed = declutterLabels([
    { x: 100, y: 100, value: 10, text: 'Seattle' },
    { x: 102, y: 101, value: 9, text: 'Portland' },
    { x: 104, y: 99, value: 8, text: 'Boise' },
  ], 305, 255)
  for (let i = 0; i < placed.length; i++)
    for (let j = i + 1; j < placed.length; j++) {
      const a = placed[i].box, b = placed[j].box
      assert.ok(!(a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y))
    }
})
