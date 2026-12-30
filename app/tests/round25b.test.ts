import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { daxCellDisplay } from '../src/lib/format.ts'
import { chartData, hoverPoints } from '../src/lib/animated.ts'
import { indentLines, resultToTsv, tsvField } from '../src/lib/daxText.ts'
import {
  isCsvDownloadUrl,
  isSpreadsheetUrl,
  spreadsheetDownloadUrl,
  tableNameFromUrl,
} from '../src/lib/getData.ts'

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

test('DAX grid keeps backend precision instead of rounding to 2dp', () => {
  assert.equal(daxCellDisplay('0.1234', null, true), '0.1234')
  assert.equal(daxCellDisplay('0.0001', undefined, true), '0.0001')
  // Already formatted by the backend: shown as sent.
  assert.equal(daxCellDisplay('$894,300.50', '$#,0.00', true), '$894,300.50')
  assert.equal(daxCellDisplay('12.3%', '0.0%', true), '12.3%')
  // Plain number + a format the backend did not apply: formatted here.
  assert.equal(daxCellDisplay('0.123', '0.0%', true), '12.3%')
  assert.equal(daxCellDisplay('2026-01-02', 'yyyy-mm-dd', false), '2026-01-02')
})

test('Copy TSV quotes tab/newline/quote cells', () => {
  assert.equal(tsvField('plain'), 'plain')
  assert.equal(tsvField('a\tb'), '"a\tb"')
  assert.equal(tsvField('say "hi"\nbye'), '"say ""hi""\nbye"')
  const tsv = resultToTsv(
    [{ name: '[Note]' }, { name: '[Amt]' }],
    [[{ text: 'a\tb\nc', isBlank: false }, { text: '', isBlank: true }]],
  )
  assert.equal(tsv, '[Note]\t[Amt]\n"a\tb\nc"\t')
})

test('Tab indents a selection instead of replacing it; Shift+Tab outdents', () => {
  const text = 'EVALUATE\nROW(1)\nROW(2)'
  const indented = indentLines(text, 9, text.length, false)
  assert.equal(indented.text, 'EVALUATE\n\tROW(1)\n\tROW(2)')
  const out = indentLines(indented.text, indented.start, indented.end, true)
  assert.equal(out.text, text)
  assert.equal(indentLines('\n\n', 0, 2, false).text, '\n\n')
})

test('Get data links: common share forms in, folder/docx out', () => {
  assert.equal(isSpreadsheetUrl('https://docs.google.com/spreadsheets/u/0/d/abc/edit#gid=7'), true)
  assert.equal(
    spreadsheetDownloadUrl('https://docs.google.com/spreadsheets/u/0/d/abc/edit#gid=7'),
    'https://docs.google.com/spreadsheets/d/abc/export?format=csv&gid=7',
  )
  assert.equal(isSpreadsheetUrl('https://drive.google.com/open?id=xyz'), true)
  assert.equal(
    spreadsheetDownloadUrl('https://drive.google.com/uc?id=xyz&export=download'),
    'https://docs.google.com/spreadsheets/d/xyz/export?format=csv',
  )
  assert.equal(isSpreadsheetUrl('https://contoso.sharepoint.com/:f:/s/team/folder?e=1'), false)
  assert.equal(isSpreadsheetUrl('https://contoso.sharepoint.com/sites/t/report.docx'), false)
  assert.equal(isSpreadsheetUrl('https://contoso.sharepoint.com/:x:/s/team/abc?e=1'), true)
  // Fragment gid (the open sheet) wins over a stale query gid.
  assert.equal(
    spreadsheetDownloadUrl('https://docs.google.com/spreadsheets/d/abc/edit?gid=9#gid=7'),
    'https://docs.google.com/spreadsheets/d/abc/export?format=csv&gid=7',
  )
  // Desktop can only fetch CSV text; a workbook link must be refused there.
  assert.equal(isCsvDownloadUrl('https://docs.google.com/spreadsheets/d/abc/edit'), true)
  assert.equal(isCsvDownloadUrl('https://example.com/book.xlsx'), false)
  assert.equal(isCsvDownloadUrl('https://contoso.sharepoint.com/:x:/s/team/abc'), false)
  assert.equal(tableNameFromUrl('https://example.com/sales-2026.csv?x=1'), 'sales 2026')
  assert.equal(tableNameFromUrl('https://docs.google.com/spreadsheets/d/abc/edit'), 'Spreadsheet')
})

test('DAX view: stale/error header, tab overflow, quick-query run target', () => {
  const view = src('../src/components/views/DaxQueryView.svelte')
  assert.match(view, /ranText/)
  assert.match(view, /Query changed since this result/)
  assert.match(view, /Ran before data loaded/)
  assert.match(view, /result && !tab\?\.error/)
  assert.match(view, /overflow-x: auto/)
  assert.match(view, /void run\(t\.id\)/)
  assert.match(view, /sanitizeMessage\(outcome\.error\)/)
  assert.match(view, /The query returned 0 rows/)
  assert.match(view, /Copy first/)
  const ops = src('../../crates/pbi-ops/src/commands/data.rs')
  assert.match(ops, /measure_format/)
  assert.match(ops, /dax_result_columns_carry_measure_formats/)
})

test('Get data dialog: busy guard, Enter, inline validation, inspect states', () => {
  const dialog = src('../src/components/GetDataDialog.svelte')
  assert.match(dialog, /onclose=\{close\}/)
  assert.match(dialog, /if \(!busy\) onclose\(\)/)
  assert.match(dialog, /urlInvalid/)
  assert.match(dialog, /Inspecting…/)
  assert.match(dialog, /no readable sheets or tables/)
  assert.match(dialog, /isCsvDownloadUrl/)
  assert.match(dialog, /e\.key === 'Enter' && void importUrl\(\)/)
  const pkg = src('../package.json')
  assert.match(pkg, /round25b\.test\.ts/)
})

test('view mode: no Filters pane, slicer visuals only; editor pane stays', () => {
  const app = src('../src/App.svelte')
  assert.ok(!app.includes('{#if doc && viewMode'), 'no view-mode Filters pane')
  assert.ok(app.includes('{#if panes.filters}'), 'editor Filters pane stays')
})

test('chart click cross-filters first click; empty area and Esc clear', () => {
  const canvas = src('../src/lib/canvas.ts')
  assert.match(canvas, /hit\.kind === 'visual'\) return 'select-only'\n  return 'interact'/)
  const report = src('../src/components/views/ReportCanvas.svelte')
  assert.ok(report.includes("!hit && !fallbackVisual && rendered.selections.some((x) => x.kind === 'crossFilter')"), 'editor empty-area clear')
  const dash = src('../src/components/views/DashboardView.svelte')
  assert.ok(dash.includes("'pivotTable', 'tableEx', 'matrix', 'table'"), 'matrix/table cross-filter in view')
  assert.ok(dash.includes("closest('.board')"), 'view empty-area clear')
  assert.ok(dash.includes('else if (hasCross) void clearCross()'), 'view Esc clear')
  assert.ok(!report.includes('if (!rendered || readOnly) return\n      dropdownIntent'), 'animated cross-filter works read-only')
})

test('donut cross-filter index is value-descending position, not CSV row', () => {
  const d = chartData('Channel,Sales\nOnline,144\nOutlet,87\nRetail,225\n')
  const pts = hoverPoints('pie', d, {})
  assert.deepEqual(pts.map((p) => [p.label, p.index]), [['Retail', 0], ['Online', 1], ['Outlet', 2]])
})
