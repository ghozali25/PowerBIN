import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import type { TableDto } from '../src/lib/bindings.ts'
import { isEnterDataTable, isTransformableTable } from '../src/lib/enterData.ts'
import {
  pqChangeType,
  pqFilterRows,
  pqRemoveDuplicates,
  pqReplaceValues,
  type PqTable,
} from '../src/lib/powerQuery.ts'
import { publishFormProblem, slugProblem } from '../src/lib/publish.ts'

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const T = (rows: (string | null)[][]): PqTable => ({ columns: [{ name: 'A', type: 'text' }], rows })

const table = (
  kind: TableDto['kind'],
  expression: string | null,
  mode = 'import',
  hidden = false,
): Pick<TableDto, 'kind' | 'partitions' | 'hidden'> => ({
  kind,
  hidden,
  partitions: [
    { id: 1, name: 'P', kind: 'm', sourceType: 'm', mode, expression, queryGroup: null },
  ],
})

test('Power Query Transform offers PBIX import tables, not only Enter data', () => {
  const pbix = table('regular', 'let Source = Excel.Workbook(File.Contents("sales.xlsx")) in Source')
  assert.equal(isEnterDataTable(pbix), false)
  assert.equal(isTransformableTable(pbix), true)
  // Calculated, DirectQuery, hidden (local date) tables stay out.
  assert.equal(isTransformableTable(table('calculatedTable', 'SUMMARIZE(Sales)')), false)
  assert.equal(isTransformableTable(table('regular', 'let Source = Sql.Database("s","d") in Source', 'directQuery')), false)
  assert.equal(isTransformableTable(table('regular', 'let Source = #table({}, {}) in Source', 'import', true)), false)
  assert.equal(isTransformableTable(table('remote', null)), false)

  const dialog = src('../src/components/PowerQueryDialog.svelte')
  assert.match(dialog, /isTransformableTable/)
  // Applying to a source-query table says the query is replaced.
  assert.match(dialog, /replaces this table's source query with the \{table\.rows\.length\} transformed rows/)
  // A failed load shows the picked table, not the previous one.
  assert.match(dialog, /cannot be transformed here: its loaded rows cannot be materialised/)
})

test('PQ numbers: sign before currency, cross-type filters, date duplicates', () => {
  assert.deepEqual(pqChangeType(T([['-$1,200'], ['$-300'], ['-€300']]), 0, 'decimalNumber').rows, [
    ['-1200'],
    ['-300'],
    ['-300'],
  ])
  // A numeric filter never matches a date cell by text comparison.
  assert.deepEqual(pqFilterRows(T([['2026-01-01'], ['5'], ['-2'], ['bad']]), 0, 'gt', '0').rows, [['5']])
  assert.deepEqual(pqFilterRows(T([['2026-01-01'], ['5']]), 0, 'notEquals', '0').rows, [
    ['2026-01-01'],
    ['5'],
  ])
  // A date filter never matches a numeric cell.
  assert.deepEqual(pqFilterRows(T([['2026-06-01'], ['99999']]), 0, 'gt', '2026-01-01').rows, [
    ['2026-06-01'],
  ])
  // One date, two spellings: one row after Remove duplicates.
  assert.deepEqual(pqRemoveDuplicates(T([['2026-01-01'], ['1/1/2026'], ['2026-01-02']]), 0).rows, [
    ['2026-01-01'],
    ['2026-01-02'],
  ])
  // Substring replace that empties the cell leaves a blank, not ''.
  assert.deepEqual(pqReplaceValues(T([['aaa'], ['aba']]), 0, 'a', '', false).rows, [[null], ['b']])
})

test('publish slug/title rules match the server before submitting', () => {
  assert.match(slugProblem('a'.repeat(65)) ?? '', /64/)
  assert.equal(slugProblem('a'.repeat(64)), null)
  assert.match(slugProblem('acme-outfitters') ?? '', /sample/)
  assert.match(publishFormProblem('x'.repeat(121), 'ok-slug') ?? '', /120/)
  assert.equal(publishFormProblem('x'.repeat(120), 'ok-slug'), null)
  const backstage = src('../src/components/shell/Backstage.svelte')
  assert.match(backstage, /maxlength="120"/)
  assert.match(backstage, /maxlength="64"/)
})

test('export PBIX is labelled and the server flushes unsaved edits', () => {
  const app = src('../src/App.svelte')
  assert.match(app, /Export\{doc\?\.summary\.format === 'pbix' \? ' PBIX' : ''\}/)
  const web = src('../../crates/powerbin-web/src/main.rs')
  assert.match(web, /flush_unsaved_pbix/)
  assert.match(web, /export would not include the unsaved model\/Power Query edits/)
  assert.match(web, /filename\*=UTF-8/)
  // Publish/delete/export of one slug are serialised.
  assert.match(web, /publish_lock/)
  // File → Export offers PBIX in the web editor, not only PBIP/PBIT.
  const backstage = src('../src/components/shell/Backstage.svelte')
  assert.match(backstage, /Power BI file \(PBIX\)/)
  assert.match(app, /exportServerFile\(doc\.summary\.path/)
  assert.match(web, /\/api\/export-file/)
  // Re-publishing your own slug updates it instead of "already taken".
  assert.match(app, /Re-publishing your own slug updates it/)
  assert.match(web, /own_file/)
})
