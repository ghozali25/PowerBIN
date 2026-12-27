// Round-nine retest, area A: (1) a measure's format survives a reload
// that hands back the raw number as `formatted`, (8) Enter data parses
// a pasted TSV table on every paste path, (9) the data status never
// claims "No data loaded" over rows/values that are already there.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clipboardPasteText, emptyGrid, isTabularText, pasteTextInto } from '../src/lib/enterData.ts'
import { anyDataLoaded, formatCellValue, hasMeasureValues, measureDisplayValue } from '../src/lib/format.ts'

test('measure format: raw formatted text after reload is re-formatted from the format string', () => {
  assert.equal(measureDisplayValue('0.45', 0.45, '0.0%'), '45.0%')
  assert.equal(measureDisplayValue('1234.5', 1234.5, '$#,0.00'), '$1,234.50')
  assert.equal(measureDisplayValue('1234567', 1234567, '#,0'), '1,234,567')
  assert.equal(measureDisplayValue('', 2500000, '#,0.0,,"M"'), '2.5M')
  assert.equal(measureDisplayValue(null, -1234, '$#,0;($#,0)'), '($1,234)')
  assert.equal(measureDisplayValue('1500', 1500, '"Rp"#,0'), 'Rp1,500')
})

test('measure format: an already-formatted value is never touched', () => {
  assert.equal(measureDisplayValue('45.0%', 0.45, '0.0%'), '45.0%')
  assert.equal(measureDisplayValue('$1,234.50', 1234.5, '$#,0.00'), '$1,234.50')
  assert.equal(measureDisplayValue('1,234', 1234, '#,0'), '1,234')
  assert.equal(measureDisplayValue('', null, '#,0'), '', 'BLANK stays blank')
  assert.equal(measureDisplayValue('abc', 'abc', '#,0'), 'abc', 'text measures keep their text')
  assert.equal(measureDisplayValue('1234.5', 1234.5, null), '1234.5', 'no format string: as-is')
  assert.equal(measureDisplayValue('1234.5', 1234.5, ''), '1234.5')
})

test('formatCellValue: sections, scaling and grouping follow the format string', () => {
  assert.equal(formatCellValue('894300.5'), '894,300.50', 'no format: grouped, 2 decimals')
  assert.equal(formatCellValue('1234.5', '0.00'), '1234.50', 'no comma in format: no grouping')
  assert.equal(formatCellValue('-42', '#,0;-#,0'), '-42')
  assert.equal(formatCellValue('0', '#,0;-#,0;"—"'), '—')
  assert.equal(formatCellValue('0.153', '0.00%'), '15.30%')
})

test('enter data paste: TSV parses into cells and rows from the anchor', () => {
  const g = pasteTextInto(emptyGrid(), 0, 0, 'Region\tSales\r\nNorth\t1200\r\nSouth\t900\r\n')
  assert.deepEqual(g?.columns.map((c) => c.name), ['Column1', 'Column2'])
  assert.deepEqual(g?.rows, [
    ['Region', 'Sales'],
    ['North', '1200'],
    ['South', '900'],
  ])
  const offset = pasteTextInto(emptyGrid(), 1, 0, 'a\tb\nc\td')
  assert.deepEqual(offset?.rows, [
    ['', ''],
    ['a', 'b'],
    ['c', 'd'],
  ])
})

test('enter data paste: plain single-cell text is left to the cell input', () => {
  assert.equal(pasteTextInto(emptyGrid(), 0, 0, 'hello'), null)
  assert.equal(pasteTextInto(emptyGrid(), 0, 0, ''), null)
  assert.equal(isTabularText('a\tb'), true)
  assert.equal(isTabularText('a\nb'), true)
  assert.equal(isTabularText('hello'), false)
})

test('enter data paste: clipboard text falls back to the text type', () => {
  const only = (types: Record<string, string>) => ({ getData: (t: string) => types[t] ?? '' })
  assert.equal(clipboardPasteText(only({ 'text/plain': 'a\tb', text: 'x' })), 'a\tb')
  assert.equal(clipboardPasteText(only({ text: 'a\tb' })), 'a\tb', 'no text/plain: tabs still arrive')
  assert.equal(clipboardPasteText(only({})), '')
  assert.equal(clipboardPasteText(null), '')
  assert.equal(clipboardPasteText(undefined), '')
})

test('data status: rows count as loaded even when the loaded flag lags', () => {
  assert.equal(anyDataLoaded([]), false)
  assert.equal(anyDataLoaded([{ loaded: false, rows: 0 }]), false)
  assert.equal(anyDataLoaded([{ loaded: true, rows: 0 }]), true)
  assert.equal(anyDataLoaded([{ loaded: false, rows: 3 }]), true, 'Enter-data rows are data')
  assert.equal(
    anyDataLoaded([
      { loaded: false, rows: 0 },
      { loaded: false, rows: 12 },
    ]),
    true,
  )
})

test('data status: measure values prove data is loaded', () => {
  assert.equal(hasMeasureValues([]), false)
  assert.equal(hasMeasureValues([{ formatted: '', error: null }]), false)
  assert.equal(hasMeasureValues([{ formatted: null, error: 'boom' }]), false)
  assert.equal(hasMeasureValues([{ formatted: '$1,234', error: null }]), true)
})
