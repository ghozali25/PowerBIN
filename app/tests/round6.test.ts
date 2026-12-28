import assert from 'node:assert/strict'
import test from 'node:test'
import { chartData, hoverPoints, renderAnimated, visualDataReady } from '../src/lib/animated.ts'
import { acceptRender, nextPointSelection, syncPointSelection } from '../src/lib/canvasEdit.ts'

test('repaint accept: newer document revision wins even if generation restarted (undo/bind/delete)', () => {
  const shown = { generation: 40, documentRevision: 7 }
  // Stale pre-edit render finishing late: higher generation, older revision.
  assert.equal(acceptRender(shown, { generation: 41, documentRevision: 6 }), false)
  // Undo/bind render from a restarted page entry: lower generation, newer revision.
  assert.equal(acceptRender(shown, { generation: 1, documentRevision: 8 }), true)
  // Same revision: out-of-order older generation dropped, newer accepted.
  assert.equal(acceptRender(shown, { generation: 39, documentRevision: 7 }), false)
  assert.equal(acceptRender(shown, { generation: 41, documentRevision: 7 }), true)
  assert.equal(acceptRender(null, { generation: 1, documentRevision: 1 }), true)
})

test('click item isolates, ctrl/cmd adds, plain re-click clears', () => {
  assert.deepEqual(nextPointSelection([], 2, false), [2])
  assert.deepEqual(nextPointSelection([0, 1], 2, false), [2])
  assert.deepEqual(nextPointSelection([2], 2, false), [])
  assert.deepEqual(nextPointSelection([2], 3, true), [2, 3])
  assert.deepEqual(nextPointSelection([2, 3], 2, true), [3])
})

test('local highlight syncs with backend selections (clear/filter/undo never leaves stale isolate)', () => {
  const local = { bars: [1] }
  assert.deepEqual(syncPointSelection(local, []), {})
  assert.deepEqual(syncPointSelection(local, [{ kind: 'slicer', visual: 'region' }]), {})
  assert.deepEqual(syncPointSelection(local, [{ kind: 'crossFilter', visual: 'other' }]), {})
  assert.deepEqual(syncPointSelection(local, [{ kind: 'crossFilter', visual: 'bars' }]), local)
})

test('transient Count: labels-only with any measure well is not ready', () => {
  const data = chartData('Category,Sales\nOnline,\nRetail,\n')
  for (const role of ['Y', 'Y2', 'Values', 'Data', 'Indicator', 'Size', 'X', 'Goal', 'TargetValue'])
    assert.equal(visualDataReady('bar', [{ role, kind: 'column' }], data), false, role)
  assert.equal(visualDataReady('bar', [{ role: 'Category', kind: 'column' }], data), false, 'category-only: no fabricated Count (round 15)')
})

test('legend indices are source rows (sunburst drawn order), click highlights that category', () => {
  const data = chartData('Category,Sales\nSmall,1\nBig,100\nMid,10\n')
  const svg = renderAnimated('sunburst', data, { width: 600, height: 400 })
  const pairs = [...svg.matchAll(/data-legend-index="(\d+)" data-legend-label="([^"]+)"/g)]
    .map((m) => [Number(m[1]), m[2]] as const)
  assert.ok(pairs.length >= 3, svg.slice(0, 400))
  for (const [index, label] of pairs) assert.equal(data.labels[index], label)
})

test('sort visual: preserveOrder keeps backend order for time/share/table', () => {
  const months = chartData('Month,Sales\nMar,30\nJan,10\nFeb,20\n')
  const bar = renderAnimated('bar', months, { width: 600, height: 400, preserveOrder: true })
  const order = [...bar.matchAll(/data-src-index="(\d+)"/g)].map((m) => months.labels[Number(m[1])])
  assert.deepEqual([...new Set(order)].slice(0, 3), ['Mar', 'Jan', 'Feb'])
  const pts = hoverPoints('bar', months, { width: 600, height: 400, preserveOrder: true })
  assert.deepEqual(pts.map((p) => p.label), ['Mar', 'Jan', 'Feb'])
  const pieData = chartData('Category,Sales\nSmall,1\nBig,100\nMid,10\n')
  const pie = renderAnimated('pie', pieData, { width: 600, height: 400, preserveOrder: true })
  const legendOrder = [...pie.matchAll(/data-legend-label="([^"]+)"/g)].map((m) => m[1])
  assert.deepEqual(legendOrder.slice(0, 3), ['Small', 'Big', 'Mid'])
})
