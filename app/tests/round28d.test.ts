import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { redactLocalPathsForDisplay, sanitizeMessage } from '../src/lib/errors.ts'
import { statusHint, statusMessage, tableTooltip } from '../src/lib/data.ts'

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

test('PQ M display hides the local CSV path, keeps the file name', () => {
  const m =
    'let\n    Source = Csv.Document(File.Contents("C:\\Users\\Ahmad Ghozali\\My Documents\\Q1 sales.csv"), [Delimiter = ","]),\n    #"Promoted Headers" = Table.PromoteHeaders(Source)\nin\n    #"Promoted Headers"'
  const shown = redactLocalPathsForDisplay(m)
  assert.match(shown, /File\.Contents\("…\\Q1 sales\.csv"\)/)
  assert.doesNotMatch(shown, /Ahmad|My Documents|C:\\Users/)
  // Display-only: the original M is untouched for execution/export.
  assert.match(m, /C:\\Users\\Ahmad Ghozali/)
})

test('PQ source shapes: Excel, Folder, UNC, Unix, parameter, comment', () => {
  assert.equal(
    redactLocalPathsForDisplay('Excel.Workbook(File.Contents("D:\\Data\\2026\\book.xlsx"))'),
    'Excel.Workbook(File.Contents("…\\book.xlsx"))',
  )
  assert.equal(redactLocalPathsForDisplay('Folder.Files("C:\\Users\\king\\data")'), 'Folder.Files("…\\data")')
  assert.equal(
    redactLocalPathsForDisplay('File.Contents("\\\\fileserver\\share\\team\\sales.csv")'),
    'File.Contents("…\\sales.csv")',
  )
  assert.equal(
    redactLocalPathsForDisplay('File.Contents("/home/king/docs/sales.csv")'),
    'File.Contents("…/sales.csv")',
  )
  assert.equal(
    redactLocalPathsForDisplay('File.Contents("/srv/uploads/1735689600000-sales.csv")'),
    'File.Contents("…/sales.csv")',
  )
  assert.equal(
    redactLocalPathsForDisplay('"C:\\Users\\king\\sales.csv" meta [IsParameterQuery = true]'),
    '"…\\sales.csv" meta [IsParameterQuery = true]',
  )
  assert.equal(
    redactLocalPathsForDisplay('// source: C:\\Users\\king\\Documents\\sales.csv weekly'),
    '// source: …\\sales.csv weekly',
  )
  assert.equal(
    redactLocalPathsForDisplay('File.Contents("%USERPROFILE%\\Documents\\sales.csv")'),
    'File.Contents("…\\sales.csv")',
  )
})

test('non-local sources stay readable; URL secrets do not', () => {
  const blob = 'AzureStorage.Blobs("https://acct.blob.core.windows.net/sales"){[Name = "sales/orders.csv"]}[Content]'
  assert.equal(redactLocalPathsForDisplay(blob), blob)
  assert.equal(
    redactLocalPathsForDisplay('Web.Contents("https://example.com/data/sales.csv?sig=SECRET&v=1")'),
    'Web.Contents("https://example.com/data/sales.csv?sig=…&v=1")',
  )
  assert.equal(redactLocalPathsForDisplay('File.Contents("sales.csv")'), 'File.Contents("sales.csv")')
  assert.equal(
    redactLocalPathsForDisplay('Table.SelectRows(Source, each [Region] = "East/West")'),
    'Table.SelectRows(Source, each [Region] = "East/West")',
  )
  assert.equal(redactLocalPathsForDisplay('Sql.Database("srv.database.windows.net", "SalesDB")'),
    'Sql.Database("srv.database.windows.net", "SalesDB")')
})

test('sanitizeMessage: quoted Windows path with spaces, URL intact', () => {
  assert.equal(
    sanitizeMessage('cannot open "C:\\Users\\Ahmad Ghozali\\My Documents\\sales.csv" today'),
    'cannot open "sales.csv" today',
  )
  assert.equal(
    sanitizeMessage('offline: no blob mapping for AzureStorage.Blobs("https://acct.blob.core.windows.net/sales")'),
    'offline: no blob mapping for AzureStorage.Blobs("https://acct.blob.core.windows.net/sales")',
  )
})

test('refresh status surfaces redact the source path', () => {
  const status = {
    state: 'error',
    message: 'unsupported M function `File.Contents` for C:\\Users\\king\\Documents\\sales.csv',
    hint: 'check C:\\Users\\king\\Documents\\sales.csv',
  }
  assert.doesNotMatch(statusMessage(status) ?? '', /king|Documents/)
  assert.match(statusMessage(status) ?? '', /…\\sales\.csv/)
  assert.doesNotMatch(statusHint(status) ?? '', /king|Documents/)
  const tip = tableTooltip({
    name: 'Sales',
    loaded: false,
    rows: 0,
    columns: 0,
    derivedColumns: [],
    lastRefresh: {
      name: 'Sales',
      kind: 'm',
      rows: 0,
      durationMs: 1,
      status,
      columns: [],
    },
  } as never)
  assert.doesNotMatch(tip, /king|Documents/)
})

test('display surfaces redact; execution and copy keep the original M', () => {
  const codeView = src('../src/components/CodeView.svelte')
  assert.match(codeView, /redactLocalPathsForDisplay\(text\)/)
  assert.match(codeView, /navigator\.clipboard\.writeText\(text\)/)
  assert.match(codeView, /local paths hidden/)
  const panel = src('../src/components/views/MPreviewPanel.svelte')
  // Formula bar + tooltip redacted, preview still runs the raw code.
  assert.match(panel, /redactLocalPathsForDisplay\(preview\.formula\)/)
  assert.match(panel, /text: queryText/)
  assert.doesNotMatch(panel, /redactLocalPathsForDisplay\(code\)/)
  // Properties/TMDL/Queries all render through CodeView.
  for (const rel of [
    '../src/components/PropertiesPane.svelte',
    '../src/components/views/TmdlView.svelte',
    '../src/components/views/QueriesView.svelte',
  ]) {
    assert.match(src(rel), /<CodeView/, rel)
  }
  // Dialog tooltips no longer carry the full chosen path.
  for (const rel of ['../src/components/CsvDialog.svelte', '../src/components/GetDataDialog.svelte']) {
    assert.doesNotMatch(src(rel), /title=\{path\}/, rel)
    assert.match(src(rel), /title=\{path \? cleanFileName\(path\)/, rel)
  }
  // Backend progress/description labels use the cleaned file name;
  // the read itself still uses the real path.
  const data = src('../../crates/pbi-ops/src/commands/data.rs')
  assert.match(data, /display_file_name\(&p\.path\)/)
  assert.match(data, /Imported from \{\}/)
  assert.doesNotMatch(data, /path\.display\(\)/)
})
