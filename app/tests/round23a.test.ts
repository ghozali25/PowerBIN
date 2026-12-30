import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { chartData, fieldFormats, renderAnimated } from '../src/lib/animated.ts'
import {
  defaultWellForField,
  fallbackWellSpecs,
  remapFieldsForVisualType,
  wellBindState,
} from '../src/lib/canvasEdit.ts'

// Round 23 area A audit: conversion lag, Table/Matrix fields, table
// measure, slicer editor.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const texts = (svg: string) =>
  [...svg.matchAll(/<text[^>]*>(?:<title>[^<]*<\/title>)?([^<]*)<\/text>/g)].map((m) => m[1])

test('conversion redraws cached data, reset does not redraw old type', () => {
  const visual = src('../src/components/AnimatedVisual.svelte')
  assert.ok(visual.includes('dataCache?.key === dataKey'),
    'style-only conversion reuses the drawn payload')
  assert.ok(visual.includes('attempt === 0 && dataCache'),
    'retries still refetch')
  assert.ok(visual.includes('dataCache = { key: dataKey'),
    'only a drawn payload is cached')
  const pane = src('../src/components/panes/VisualizationsPane.svelte')
  assert.ok(pane.includes('resetStyleChart(reportName, page.name, visual.name, defaultFidelity, { notify: false })'),
    'silent reset during fidelity conversion')
  assert.ok(pane.includes('notifyStyleChange(reportName, page.name, visual.name)'),
    'notify once the conversion settles')
  assert.ok(pane.includes('else if (prevStyle) setStyle'),
    'failed conversion restores the previous style')
})

test('pending wells mirror backend remap for table/matrix/slicer', () => {
  const chartFields = [
    { role: 'Category', kind: 'column', displayName: 'Region' },
    { role: 'Y', kind: 'measure', displayName: 'Revenue' },
  ]
  assert.deepEqual(
    remapFieldsForVisualType(chartFields, 'tableEx').map((f) => [f.role, f.displayName]),
    [['Values', 'Region'], ['Values', 'Revenue']],
    'no stray Category/Y wells under a table',
  )
  const tableFields = [
    { role: 'Values', kind: 'measure', displayName: 'Revenue' },
    { role: 'Values', kind: 'column', displayName: 'Region' },
    { role: 'Values', kind: 'column', displayName: 'Category' },
  ]
  assert.deepEqual(
    remapFieldsForVisualType(tableFields, 'pivotTable').map((f) => [f.role, f.displayName]),
    [['Rows', 'Region'], ['Rows', 'Category'], ['Values', 'Revenue']],
    'table columns become matrix rows, measure stays values',
  )
  assert.deepEqual(
    remapFieldsForVisualType(tableFields, 'slicer').map((f) => [f.role, f.displayName]),
    [['Values', 'Region']],
    'slicer keeps first column, drops the measure',
  )
  const pane = src('../src/components/panes/VisualizationsPane.svelte')
  assert.ok(pane.includes('remapFieldsForVisualType(visual?.fields ?? [], pendingType)'))
})

test('default well: matrix third category to Rows, slicer measure refused', () => {
  const matrix = fallbackWellSpecs('pivotTable')
  assert.equal(
    defaultWellForField(matrix, [{ role: 'Rows' }, { role: 'Columns' }], false, { visualType: 'pivotTable' }),
    'Rows',
  )
  const slicer = fallbackWellSpecs('slicer')
  assert.equal(defaultWellForField(slicer, [], true, { visualType: 'slicer', isMeasure: true }), null)
  assert.equal(
    defaultWellForField(slicer, [], true, { visualType: 'slicer', isMeasure: false }),
    'Values',
    'summarizing numeric column still slices',
  )
})

test('well bind state: duplicate, full, replace, measure-blocked', () => {
  const table = { role: 'Values', displayName: 'Columns', maxFields: 64, acceptsMeasures: true,
    items: [{ dto: { table: 'Sales', field: 'Revenue' } }] }
  assert.equal(wellBindState(table, { label: 'Revenue', ref: 'Sales[Revenue]', isMeasure: true }), 'duplicate')
  assert.equal(wellBindState(table, { label: 'Cost', ref: 'Sales[Cost]', isMeasure: true }), 'bind')
  const slicer = { role: 'Values', displayName: 'Field', maxFields: 1, acceptsMeasures: false,
    items: [{ dto: { table: 'Sales', field: 'Region' } }] }
  assert.equal(wellBindState(slicer, { label: 'Category', ref: 'Sales[Category]', isMeasure: false }), 'replace')
  assert.equal(wellBindState(slicer, { label: 'Revenue', ref: 'Sales[Revenue]', isMeasure: true }), 'measure-blocked')
  const rows = { role: 'Rows', displayName: 'Rows', maxFields: 1, acceptsMeasures: false,
    items: [{ dto: { table: 'Sales', field: 'Region' } }] }
  assert.equal(wellBindState(rows, { label: 'Category', ref: 'Sales[Category]', isMeasure: false }), 'replace')
  const full = { ...rows, maxFields: 16, items: Array.from({ length: 16 }, (_, i) => ({ dto: { table: 'Sales', field: `F${i}` } })) }
  assert.equal(wellBindState(full, { label: 'Category', ref: 'Sales[Category]', isMeasure: false }), 'full')
  const pane = src('../src/components/panes/VisualizationsPane.svelte')
  assert.ok(pane.includes('wellBindState(w, selectedField)'))
  assert.ok(pane.includes('moveBoundTo(w.role, item.roleIndex, o.role'),
    'chip can move across wells (Rows/Columns/Values)')
})

test('table keeps distinct measures with identical values, drops true duplicates', () => {
  const csv = 'Region,Sales,Sales LY\nNorth,10,10\nSouth,20,20\n'
  const svg = renderAnimated('table', chartData(csv), { width: 420, height: 220, title: null })
  const t = texts(svg)
  assert.ok(t.includes('Sales') && t.includes('Sales LY'), `both measures shown: ${t}`)
  const dup = renderAnimated('table',
    chartData('Region,Sales,Sales\nNorth,10,10\nSouth,20,20\n'),
    { width: 420, height: 220, title: null })
  assert.equal(texts(dup).filter((x) => x === 'Sales').length, 1,
    'same header + same values is one duplicate export column')
})

test('table measure grand-total row from backend totals, formatted', () => {
  const csv = 'Region,Revenue,Margin\nNorth,1000,0.10\nSouth,2000,0.20\n'
  const svg = renderAnimated('table', chartData(csv), {
    width: 460, height: 240, title: null,
    formats: { Revenue: '$#,0', Margin: '0.0%' },
    totals: [{ name: 'Revenue', value: 3000 }, { name: 'Margin', value: 0.15 }],
  })
  const t = texts(svg)
  assert.ok(t.includes('Total'), `total row label: ${t}`)
  assert.ok(t.includes('$3,000'), `measure total formatted exact: ${t}`)
  assert.ok(t.includes('15.0%'), `percent total is the backend value, not a row sum: ${t}`)
  const noTotals = renderAnimated('table', chartData(csv), { width: 460, height: 240, title: null })
  assert.ok(!texts(noTotals).includes('Total'), 'no invented total without backend totals')
  const visual = src('../src/components/AnimatedVisual.svelte')
  assert.ok(visual.includes('totals: r.value.totals'), 'totals reach render + hover')
})

test('field formats alias every aggregation header', () => {
  const formats = fieldFormats([
    { displayName: 'Order ID', field: 'Order ID', formatString: '#,0', aggregation: 'countNonNull' },
    { displayName: 'Amount', field: 'Amount', formatString: '$#,0.00', aggregation: 'median' },
    { displayName: 'Margin', field: 'Margin', formatString: '0.0%', aggregation: 'avg' },
  ])
  assert.equal(formats['Count of Order ID'], '#,0')
  assert.equal(formats['Median of Amount'], '$#,0.00')
  assert.equal(formats['Average of Margin'], '0.0%')
})
