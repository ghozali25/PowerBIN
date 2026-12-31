import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { isCsvDownloadUrl, isSpreadsheetUrl, spreadsheetDownloadUrl, tableNameFromUrl } from '../src/lib/getData.ts'
import { publishFormProblem } from '../src/lib/publish.ts'
import {
  pqDuplicateColumn,
  pqFill,
  pqKeepTopRows,
  pqMoveColumn,
  pqRemoveBlankRows,
  pqReplaceValues,
  pqTransformText,
  type PqTable,
} from '../src/lib/powerQuery.ts'

// Round 26 slice F: Power Query / Get data / export / publish /
// round-trip audit. Bugs: whitespace replace matched blank cells,
// SharePoint Word/PowerPoint shares accepted as spreadsheets while
// 1drv.ms Excel links and OneDrive view.aspx were refused, .xlsm
// unsupported though the OOXML reader reads it, publish title counted
// UTF-16 units instead of characters, and the PQ ribbon had no
// trim/clean/case, blank-row, keep-top, duplicate/move or fill.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const table = (): PqTable => ({
  columns: [
    { name: 'Name', type: 'text' },
    { name: 'Sales', type: 'decimalNumber' },
  ],
  rows: [
    ['  ada lovelace ', '10'],
    [null, null],
    ['GRACE\tHOPPER', ''],
    ['  ', '30'],
    ['alan turing', '40'],
  ],
})

test('replace with a whitespace find does not replace blank cells', () => {
  const t = table()
  assert.equal(pqReplaceValues(t, 0, ' ', 'X'), t)
  assert.equal(pqReplaceValues(t, 0, '\t', 'X'), t)
  assert.deepEqual(pqReplaceValues(t, 0, 'alan turing', 'Alan').rows[4][0], 'Alan')
})

test('text transforms: trim, clean, case, capitalize', () => {
  const t = table()
  assert.equal(pqTransformText(t, 0, 'trim').rows[0][0], 'ada lovelace')
  assert.equal(pqTransformText(t, 0, 'clean').rows[2][0], 'GRACEHOPPER')
  assert.equal(pqTransformText(t, 0, 'lowercase').rows[2][0], 'grace\thopper')
  assert.equal(pqTransformText(t, 0, 'uppercase').rows[4][0], 'ALAN TURING')
  assert.equal(pqTransformText(t, 0, 'capitalize').rows[0][0], '  Ada Lovelace ')
  assert.equal(pqTransformText(t, 9, 'trim'), t)
})

test('remove blank rows and keep top rows', () => {
  const t = table()
  assert.deepEqual(
    pqRemoveBlankRows(t).rows.map((r) => r[0]),
    ['  ada lovelace ', 'GRACE\tHOPPER', '  ', 'alan turing'],
  )
  assert.equal(pqKeepTopRows(t, 2).rows.length, 2)
  assert.equal(pqKeepTopRows(t, 0).rows.length, 0)
  assert.equal(pqKeepTopRows(t, 5), t)
  assert.equal(pqKeepTopRows(t, -1), t)
  assert.equal(pqKeepTopRows(t, 2.5), t)
})

test('duplicate and move column keep values with their column', () => {
  const t = table()
  const dup = pqDuplicateColumn(t, 1)
  assert.deepEqual(
    dup.columns.map((c) => c.name),
    ['Name', 'Sales', 'Sales - Copy'],
  )
  assert.equal(dup.rows[0][2], '10')
  assert.equal(pqDuplicateColumn(dup, 1).columns[2].name, 'Sales - Copy 2')
  const moved = pqMoveColumn(t, 1, 'left')
  assert.deepEqual(
    moved.columns.map((c) => c.name),
    ['Sales', 'Name'],
  )
  assert.deepEqual(moved.rows[0], ['10', '  ada lovelace '])
  assert.equal(pqMoveColumn(t, 0, 'left'), t)
  assert.equal(pqMoveColumn(t, 1, 'right'), t)
})

test('fill down and up only fill blanks toward a value', () => {
  const t: PqTable = {
    columns: [{ name: 'Region', type: 'text' }],
    rows: [[null], ['North'], [null], [''], ['South'], [null]],
  }
  assert.deepEqual(
    pqFill(t, 0, 'down').rows.flat(),
    [null, 'North', 'North', 'North', 'South', 'South'],
  )
  assert.deepEqual(
    pqFill(t, 0, 'up').rows.flat(),
    ['North', 'North', 'South', 'South', 'South', null],
  )
})

test('get data links: share kinds, short links, xlsm', () => {
  assert.equal(isSpreadsheetUrl('https://contoso.sharepoint.com/:x:/s/site/abc'), true)
  assert.equal(isSpreadsheetUrl('https://contoso.sharepoint.com/:w:/s/site/abc'), false)
  assert.equal(isSpreadsheetUrl('https://contoso.sharepoint.com/:p:/s/site/abc'), false)
  assert.equal(isSpreadsheetUrl('https://contoso.sharepoint.com/:f:/s/site/abc'), false)
  assert.equal(isSpreadsheetUrl('https://1drv.ms/x/s!abc'), true)
  assert.equal(isSpreadsheetUrl('https://1drv.ms/w/s!abc'), false)
  assert.match(spreadsheetDownloadUrl('https://1drv.ms/x/s!abc'), /download=1/)
  assert.equal(isSpreadsheetUrl('https://onedrive.live.com/view.aspx?resid=abc&authkey=x'), true)
  assert.equal(isSpreadsheetUrl('https://onedrive.live.com/view.aspx'), false)
  assert.equal(isSpreadsheetUrl('https://example.com/sales.xlsm'), true)
  assert.equal(tableNameFromUrl('https://example.com/sales-2026.xlsm'), 'sales 2026')
  assert.equal(isCsvDownloadUrl('https://docs.google.com/document/d/abc/edit'), false)
  assert.equal(isCsvDownloadUrl('https://docs.google.com/spreadsheets/d/abc/edit'), true)
})

test('publish title counts characters like the server', () => {
  assert.equal(publishFormProblem('📊'.repeat(61), 'sales'), null)
  assert.match(publishFormProblem('📊'.repeat(121), 'sales') ?? '', /120/)
})

test('dialog and picker expose the new transforms and xlsm', () => {
  const dialog = src('../src/components/PowerQueryDialog.svelte')
  for (const label of ['Duplicate column', 'Move left', 'Fill down', 'Trim', 'Capitalize Each Word', 'Remove blank rows', 'Keep top rows']) {
    assert.ok(dialog.includes(label), label)
  }
  assert.ok(src('../src/components/GetDataDialog.svelte').includes("'xlsm'"))
})
