import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { TrailingRunner, draftRestoreForShow } from '../src/lib/autosave.ts'
import { compactCount, filterSummary } from '../src/lib/data.ts'
import { formatDax } from '../src/lib/daxText.ts'
import { formulaText, parseFormula } from '../src/lib/editing.ts'
import { enterDataParams, inferType, paste, promoteHeaders } from '../src/lib/enterData.ts'
import { definitionError } from '../src/lib/functions.ts'
import { isSpreadsheetUrl, spreadsheetDownloadUrl } from '../src/lib/getData.ts'
import { multiEdits, newMeasureTable } from '../src/lib/modeling.ts'
import {
  pqAddColumn,
  pqChangeType,
  pqFilterRows,
  pqInsertColumn,
  pqRemoveDuplicates,
  pqRenameColumn,
  pqReplaceValues,
  pqSortRows,
  pqValueFits,
  type PqTable,
} from '../src/lib/powerQuery.ts'
import { dedupeProblems } from '../src/lib/problems.ts'
import { filterMentions } from '../src/lib/tableview.ts'

const T = (type: PqTable['columns'][number]['type'], rows: (string | null)[][]): PqTable => ({
  columns: [{ name: 'A', type }],
  rows,
})
const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

test('PQ change type converts values instead of blanking them', () => {
  assert.deepEqual(pqChangeType(T('percentage', [['25%'], ['0.5%']]), 0, 'decimalNumber').rows, [['0.25'], ['0.005']])
  assert.deepEqual(pqChangeType(T('decimalNumber', [['0.25'], ['1']]), 0, 'percentage').rows, [['25%'], ['100%']])
  assert.deepEqual(pqChangeType(T('wholeNumber', [['1'], ['0']]), 0, 'trueFalse').rows, [['TRUE'], ['FALSE']])
  assert.deepEqual(pqChangeType(T('trueFalse', [['TRUE'], ['false']]), 0, 'wholeNumber').rows, [['1'], ['0']])
  assert.deepEqual(
    pqChangeType(T('text', [['$1,200.50'], ['1.200,50'], ['(300)'], ['bad']]), 0, 'decimalNumber').rows,
    [['1200.5'], ['1200.5'], ['-300'], [null]],
  )
  assert.deepEqual(pqChangeType(T('decimalNumber', [['1.9'], ['-1.9']]), 0, 'wholeNumber').rows, [['1'], ['-1']])
  assert.deepEqual(pqChangeType(T('date', [['2026-01-02']]), 0, 'dateTime').rows, [['2026-01-02 00:00:00']])
  assert.deepEqual(pqChangeType(T('dateTime', [['2026-01-02 03:04:05']]), 0, 'date').rows, [['2026-01-02']])
  const same = T('text', [['x']])
  assert.equal(pqChangeType(same, 0, 'text'), same, 'same type is a no-op')
  assert.equal(pqRenameColumn(same, 0, 'A'), same, 'rename to same name is a no-op')
})

test('PQ date/time validation rejects impossible values', () => {
  assert.equal(pqValueFits('date', '2026-02-31'), false)
  assert.equal(pqValueFits('date', '02/29/2024'), true)
  assert.equal(pqValueFits('date', '02/29/2026'), false)
  assert.equal(pqValueFits('time', '25:99'), false)
  assert.equal(pqValueFits('time', '11:59 PM'), true)
  assert.equal(pqValueFits('dateTime', '2026-01-01 25:99'), false)
})

test('PQ filter: blank means blank, money/percent/date compare as values', () => {
  const rows: (string | null)[][] = [['0'], [''], ['x']]
  assert.deepEqual(pqFilterRows(T('text', rows), 0, 'equals', '').rows, [['']])
  assert.deepEqual(pqFilterRows(T('text', [['$1,200'], ['900']]), 0, 'gt', '1000').rows, [['$1,200']])
  assert.deepEqual(pqFilterRows(T('text', [['25%'], ['0.25'], ['50%']]), 0, 'equals', '0.25').rows, [['25%'], ['0.25']])
  assert.deepEqual(
    pqFilterRows(T('text', [['12/31/2025'], ['01/01/2026']]), 0, 'lt', '2026-01-01').rows,
    [['12/31/2025']],
  )
})

test('PQ sort: formatted numbers and US dates sort by value, blanks last', () => {
  assert.deepEqual(
    pqSortRows(T('text', [['$800'], ['900'], [null], ['bad']]), 0, 'asc').rows.map((r) => r[0]),
    ['$800', '900', 'bad', null],
  )
  assert.deepEqual(
    pqSortRows(T('text', [['01/01/2026'], ['12/31/2025']]), 0, 'asc').rows.map((r) => r[0]),
    ['12/31/2025', '01/01/2026'],
  )
})

test('PQ replace/dedupe/insert/add-column edges', () => {
  assert.deepEqual(pqReplaceValues(T('text', [['Hello hello']]), 0, 'hello', 'bye', false).rows, [['bye bye']])
  assert.deepEqual(pqReplaceValues(T('text', [['x']]), 0, 'x', '').rows, [[null]])
  assert.deepEqual(
    pqRemoveDuplicates(T('text', [['1'], ['1.0'], ['$1'], ['2']]), 0).rows,
    [['1'], ['2']],
  )
  const two: PqTable = { columns: [{ name: 'Column', type: 'text' }, { name: 'B', type: 'text' }], rows: [['a', 'b']] }
  const inserted = pqInsertColumn(two, 0)
  assert.deepEqual(inserted.columns.map((c) => c.name), ['Column', 'Column 2', 'B'])
  assert.deepEqual(inserted.rows, [['a', null, 'b']])
  assert.equal(pqAddColumn(T('text', []), 'B', '"x"').columns[1].type, 'text')
  assert.equal(pqAddColumn(T('text', [[null]]), 'B', '[A] & "x"').columns[1].type, 'text')
  assert.equal(pqAddColumn(T('text', []), 'B', '1 + 2').columns[1].type, 'decimalNumber')
})

test('Get data link validation is host-based', () => {
  assert.equal(
    spreadsheetDownloadUrl('https://docs.google.com/spreadsheets/d/e/2PACX-abc/pubhtml'),
    'https://docs.google.com/spreadsheets/d/e/2PACX-abc/pub?output=csv',
  )
  assert.equal(spreadsheetDownloadUrl('https://evil.example/?x=sharepoint.com'), 'https://evil.example/?x=sharepoint.com')
  assert.equal(isSpreadsheetUrl('https://evil.example/?x=sharepoint.com'), false)
  assert.equal(isSpreadsheetUrl('https://drive.google.com/drive/folders/ABC'), false)
  assert.equal(isSpreadsheetUrl('https://example.com/data.csv'), true)
  assert.equal(isSpreadsheetUrl('http://docs.google.com/spreadsheets/d/abc'), false)
  assert.equal(
    spreadsheetDownloadUrl('https://view.officeapps.live.com/op/view.aspx?src=x#page=1'),
    'https://view.officeapps.live.com/op/view.aspx?src=x&download=1',
  )
  assert.equal(
    spreadsheetDownloadUrl('https://onedrive.live.com/view.aspx?download=0'),
    'https://onedrive.live.com/view.aspx?download=1',
  )
})

test('Enter data type detection keeps codes and rejects impossible dates', () => {
  assert.equal(inferType(['001', '002']), 'text')
  assert.equal(inferType(['2026-02-31']), 'text')
  assert.equal(inferType(['2026-01-01 25:99']), 'text')
  assert.equal(inferType(['1e999']), 'text')
  assert.equal(inferType(['10', '20']), 'wholeNumber')
  assert.deepEqual(
    enterDataParams({ columns: [{ name: 'A', type: 'text' }], rows: [[' '], ['x']] }).rows,
    [[null], ['x']],
  )
  assert.equal(promoteHeaders({ columns: [{ name: 'A', type: null }, { name: 'B', type: null }], rows: [['X']] }).columns[1].name, 'Column2')
  const grid = { columns: [{ name: 'A', type: null }], rows: [['']] }
  assert.equal(paste(grid, -1, 0, [['x']]), grid)
})

test('DAX format preserves numbers, comments and operators', () => {
  assert.equal(formatDax('Measure = 1.5e10 + .5'), 'MEASURE = 1.5e10 + .5')
  assert.match(formatDax('-- note\nSUM(T[A])'), /^-- note\nSUM\(\n {4}T\[A\]\n\)$/)
  assert.match(formatDax('IF(A == 1, (x) => x, 0)'), /A == 1/)
  assert.match(formatDax('IF(A == 1, (x) => x, 0)'), /\) => x/)
  assert.match(formatDax('SUM(Sales[Amount])'), /Sales\[Amount\]/)
  assert.ok(definitionError('(x) =>'))
  assert.ok(definitionError('(x => x'))
  assert.equal(definitionError('(x) => x * 2'), null)
  assert.deepEqual(parseFormula(formulaText('A\nB', '1')), { ok: true, name: 'A\nB', expression: '1' })
})

test('autosave trailing run survives a failed first write; windows draft dir', async () => {
  const runner = new TrailingRunner()
  const ran: number[] = []
  await assert.rejects(
    Promise.all([
      runner.run(async () => { ran.push(1); throw new Error('write failed') }),
      runner.run(async () => { ran.push(2) }),
    ]),
  )
  assert.deepEqual(ran, [1, 2])
  assert.equal(
    draftRestoreForShow({ isWeb: true, publishedSlug: null, path: 'C:\\drafts\\a\\x.pbip', draftDir: 'C:\\drafts\\a' })?.clearDraftDir,
    false,
  )
})

test('table/problems/modeling small counts stay honest', () => {
  assert.equal(compactCount(999_950), '1.0M')
  assert.equal(compactCount(-15_000), '-15.0K')
  assert.match(filterSummary({ table: 'T', column: 'C', values: ['a"b'], exclude: false } as never), /"a""b"/)
  assert.equal(filterMentions("note = 'Region'", 'Region'), false)
  assert.equal(filterMentions('"Region" = \'West\'', 'Region'), true)
  const problem = { rule: 'R', severity: 'warning' as const, message: 'm', objectId: null, origin: null }
  assert.equal(dedupeProblems([{ ...problem, suggestion: 'a' }, { ...problem, suggestion: 'b' }]).length, 2)
  assert.equal(dedupeProblems([{ ...problem, suggestion: 'a' }, { ...problem, suggestion: 'a' }]).length, 1)
  const tables = [
    { name: 'CG', kind: 'calculationGroup', hidden: false },
    { name: 'Sales', kind: 'regular', hidden: false },
  ] as never[]
  assert.equal((newMeasureTable(tables, tables[0]) as unknown  as { name: string }).name, 'Sales')
  assert.deepEqual(
    multiEdits(
      [{ kind: 'measure', id: 1, name: 'M', hidden: false, description: null, displayFolder: null, formatString: '0.0' }],
      'formatString',
      '',
    ),
    [{ type: 'updateMeasure', measureId: 1, formatString: null }],
  )
})

test('dialogs and landing table carry the round22b guards', () => {
  const pq = src('../src/components/PowerQueryDialog.svelte')
  assert.ok(pq.includes('pqInsertColumn'), 'insert column wired')
  assert.ok(pq.includes('guardDirty'), 'dirty steps are not silently discarded')
  assert.ok(pq.includes('loadSeq'), 'table load race guarded')
  const getData = src('../src/components/GetDataDialog.svelte')
  assert.ok(getData.includes('isSpreadsheetUrl'), 'link validation wired')
  assert.ok(getData.includes('inspectFailed'), 'failed inspect disables Load')
  assert.ok(getData.includes('cleanFileName'), 'upload stamp not in table name')
  const landing = src('../../crates/powerbin-web/landing/js/main.js')
  assert.ok(landing.includes('dashSort'), 'landing table sortable')
  assert.ok(landing.includes('dashLoadSeq'), 'landing load race guarded')
  const app = src('../src/App.svelte')
  assert.ok(app.includes('ensureDraftDir'), 'draft folder allocated before debounce')
})
