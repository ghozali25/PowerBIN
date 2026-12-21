import { test } from 'node:test'
import assert from 'node:assert/strict'
import { quickMeasures, quickMeasureBlocker, uniqueMeasureName } from '../src/lib/quickMeasure.ts'
import { findAll, findNext, formatDax, replaceAll } from '../src/lib/daxText.ts'
import { buttonSpec, imageSpec, shapeSpec, sparklineSpec, PAGE_SIZES } from '../src/lib/insertVisual.ts'
import { snapRect } from '../src/lib/canvasEdit.ts'

const col = (name: string, dataType: string, extra: object = {}) =>
  ({ id: 1, name, dataType, kind: 'data', hidden: false, isKey: false, ...extra }) as never
const table = (name: string, columns: unknown[], measures: unknown[] = [], extra: object = {}) =>
  ({ id: 1, name, kind: 'regular', dataCategory: null, columns, measures, ...extra }) as never

const sales = table('Sales', [col('Amount', 'double'), col('Region', 'string')], [{ id: 9, name: 'Total' }])
const dates = table('Date', [col('Date', 'dateTime', { isKey: true })], [], { dataCategory: 'Time' })

test('quick measure: numeric column aggregations, measure share/YTD/YoY with date table', () => {
  const fromColumn = quickMeasures({ kind: 'column', column: (sales as never as { columns: never[] }).columns[0], table: sales }, [sales, dates])
  assert.deepEqual(fromColumn.map((q) => q.expression), [
    "SUM('Sales'[Amount])",
    "AVERAGE('Sales'[Amount])",
    "MAX('Sales'[Amount])",
    "DISTINCTCOUNT('Sales'[Amount])",
    "TOTALYTD(SUM('Sales'[Amount]), 'Date'[Date])",
  ])
  const fromMeasure = quickMeasures({ kind: 'measure', measure: { name: 'Total' } as never, table: sales }, [sales, dates])
  assert.equal(fromMeasure.length, 4)
  assert.match(fromMeasure[0].expression, /ALLSELECTED/)
  assert.match(fromMeasure[3].expression, /SAMEPERIODLASTYEAR/)
  // Without a date table: only share-of-total.
  assert.equal(quickMeasures({ kind: 'measure', measure: { name: 'Total' } as never, table: sales }, [sales]).length, 1)
  // Text column / no selection: blocker explains.
  assert.match(quickMeasureBlocker({ kind: 'column', column: (sales as never as { columns: never[] }).columns[1], table: sales }, [sales], true)!, /numeric/)
  assert.match(quickMeasureBlocker(null, [sales], true)!, /Select/)
  assert.equal(uniqueMeasureName('Total', [sales]), 'Total 2')
})

test('dax format preserves tokens, is idempotent, find/replace work', () => {
  const src = "evaluate summarize('Sales', 'Sales'[Region], \"Total\", [Total]) order by [Region] // keep me"
  const once = formatDax(src)
  assert.match(once, /^EVALUATE/)
  assert.match(once, /\/\/ keep me/)
  assert.equal(formatDax(once), once)
  const strip = (t: string) => t.replace(/\s+/g, '').toLowerCase()
  assert.equal(strip(once), strip(src.replace('evaluate', 'EVALUATE').replace('order by', 'ORDER BY')))
  assert.equal(findAll('SUM(Sales[Amount]) + SUM(x)', 'sum').length, 2)
  assert.deepEqual(findNext('aXbX', 'x', 2), { start: 3, end: 4 })
  assert.deepEqual(replaceAll('aXbX', 'x', 'Y'), { text: 'aYbY', count: 2 })
})

test('insert specs carry renderer-readable objects', () => {
  assert.equal(shapeSpec('oval').visualType, 'basicShape')
  assert.match(JSON.stringify(shapeSpec('oval').objects), /tileShape.*oval/)
  assert.match(JSON.stringify(buttonSpec({ kind: 'page', pageName: 'p2', label: 'Details' }).objects), /PageNavigation.*p2/)
  assert.match(JSON.stringify(buttonSpec({ kind: 'applyAllSlicers' }).objects), /ApplyAllSlicers/)
  assert.match(JSON.stringify(imageSpec('data:image/png;base64,AAA').objects), /data:image\/png/)
  assert.equal(sparklineSpec().visualType, 'lineChart')
  assert.ok(PAGE_SIZES.some((p) => p.width === 1280 && p.height === 720))
})

test('snapRect snaps position and size to the 8px grid inside the page', () => {
  assert.deepEqual(snapRect({ x: 13, y: 27, width: 101, height: 55 }, { width: 640, height: 360 }), {
    x: 16,
    y: 24,
    width: 104,
    height: 56,
  })
  assert.equal(snapRect({ x: 630, y: 0, width: 80, height: 80 }, { width: 640, height: 360 }).x, 560)
})
