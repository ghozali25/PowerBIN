// Round 27 slice B: Power Query / Get data / Enter data audit.
// Applied Steps leaked between documents (the steps scope was the
// display-cleaned path: every draft cleaned to …/drafts/Draft/Report.pbip),
// the transform dialog opened the first table instead of the selected
// one and its Queries tab the first query instead of that table's M
// partition, a TSV paste on dialog open never reached the grid handler,
// and Undo stayed disabled after Enter data while the auto-save ran.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { documentIdentity } from '../src/lib/autosave.ts'
import { emptyGrid, enterDataParams, paste, promoteHeaders, setColumnType } from '../src/lib/enterData.ts'
import { cleanPathForDisplay } from '../src/lib/format.ts'
import { previewRows } from '../src/lib/getData.ts'
import {
  appendPqSteps,
  clearPqSteps,
  loadPqSteps,
  pqAddColumn,
  pqAddColumnProblem,
  pqChangeType,
  pqReplaceValues,
  renamePqSteps,
  type PqTable,
} from '../src/lib/powerQuery.ts'

const app = readFileSync(new URL('../src/App.svelte', import.meta.url), 'utf8')
const pqDialog = readFileSync(new URL('../src/components/PowerQueryDialog.svelte', import.meta.url), 'utf8')
const enterDialog = readFileSync(new URL('../src/components/EnterDataDialog.svelte', import.meta.url), 'utf8')

function withStorage(run: () => void) {
  const store = new Map<string, string>()
  const g = globalThis as { localStorage?: unknown }
  const before = g.localStorage
  g.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  }
  try {
    run()
  } finally {
    g.localStorage = before
  }
}

test('applied steps are scoped by document identity, not the cleaned display path', () => {
  // The leak: two drafts / two uploads of one name clean to one path.
  assert.equal(
    cleanPathForDisplay('/srv/data/drafts/1735689600000/Report.pbip'),
    cleanPathForDisplay('/srv/data/drafts/1799999999999/Report.pbip'),
  )
  const a = documentIdentity({ publishedSlug: null, path: '/srv/data/drafts/1735689600000/Report.pbip', docId: 'd1' })
  const b = documentIdentity({ publishedSlug: null, path: '/srv/data/drafts/1799999999999/Report.pbip', docId: 'd1' })
  assert.notEqual(a, b)
  withStorage(() => {
    appendPqSteps(a, 'Sales', ['Added column DoubleAmount = [Amount] * 2'])
    assert.deepEqual(loadPqSteps(a, 'Sales'), ['Added column DoubleAmount = [Amount] * 2'])
    assert.deepEqual(loadPqSteps(b, 'Sales'), [], 'another document, same table name: no steps')
    // Rename moves the steps with the table; a namesake starts clean.
    renamePqSteps(a, 'Sales', 'Orders')
    assert.deepEqual(loadPqSteps(a, 'Sales'), [])
    assert.deepEqual(loadPqSteps(a, 'Orders'), ['Added column DoubleAmount = [Amount] * 2'])
    clearPqSteps(a, 'Orders')
    assert.deepEqual(loadPqSteps(a, 'Orders'), [])
  })
  // App wires the identity scope everywhere steps are stored, and
  // clears/moves them on create, import, rename and delete.
  assert.match(app, /function pqScopeOf/)
  assert.match(app, /scope=\{pqScopeOf\(doc\.summary\)\}/)
  assert.doesNotMatch(app, /clearPqSteps\(scopeOf\(/)
  assert.doesNotMatch(app, /pqApplied\.push\(\{ scope: scopeOf\(/)
  assert.match(app, /renamePqSteps\(pqScopeOf\(doc\.summary\), name, out\.newName\)/)
  assert.match(app, /check\.kind === 'table' && doc\) clearPqSteps\(pqScopeOf/)
})

test('transform opens the selected table and Queries its M partition', () => {
  assert.match(app, /isTransformableTable\(t\)\)\n\s+powerQuery = \{ initial: null, tableId: picked\?\.id \?\? null \}/)
  assert.match(pqDialog, /initialTable/)
  assert.match(pqDialog, /editableTables\.find\(\(t\) => t\.id === initialTable\)/)
  assert.match(pqDialog, /function showQueries\(\)/)
  assert.match(pqDialog, /selected = partition\.id/)
  // The added column rides Close & Apply into the M partition params.
  const sales: PqTable = {
    columns: [
      { name: 'Region', type: 'text' },
      { name: 'Amount', type: 'wholeNumber' },
    ],
    rows: [
      ['North', '10'],
      ['South', '20'],
    ],
  }
  const added = pqAddColumn(sales, 'DoubleAmount', '[Amount] * 2')
  const params = enterDataParams({ columns: added.columns, rows: added.rows.map((r) => r.map((v) => v ?? '')) })
  assert.deepEqual(params.columns.map((c) => c.name), ['Region', 'Amount', 'DoubleAmount'])
  assert.deepEqual(params.rows, [
    ['North', '10', '20'],
    ['South', '20', '40'],
  ])
  // A calculated column / measure of that name blocks the add up front.
  assert.match(pqAddColumnProblem(sales, 'DoubleAmount', '[Amount] * 2', ['DoubleAmount']) ?? '', /already exists/)
})

test('a TSV paste reaches the grid wherever focus sits in the dialog', () => {
  // Focus opens on the dialog element, outside .content: the handler
  // must be on the window or the paste never bubbles through it.
  assert.match(enterDialog, /<svelte:window onpaste=\{onpaste\} \/>/)
  assert.doesNotMatch(enterDialog, /class="content" bind:this=\{body\} onpaste/)
  // A ragged paste clears the rest of its rectangle.
  const g = {
    columns: [
      { name: 'A', type: null },
      { name: 'B', type: null },
      { name: 'C', type: null },
    ],
    rows: [
      ['1', '2', '3'],
      ['4', '5', '6'],
    ],
  }
  assert.deepEqual(paste(g, 0, 0, [['x', 'y'], ['z']]).rows, [
    ['x', 'y', '3'],
    ['z', '', '6'],
  ])
  // Promoting headers re-detects types instead of failing Load.
  const typed = setColumnType(
    { columns: [{ name: 'Column1', type: null }], rows: [['Name'], ['abc']] },
    0,
    'wholeNumber',
  )
  assert.equal(promoteHeaders(typed).columns[0].type, null)
  assert.deepEqual(promoteHeaders(typed).rows, [['abc']])
  void emptyGrid
})

test('undo is not disabled by the auto-save after Enter data', () => {
  assert.doesNotMatch(app, /undo: \{ enabled: canEdit && !saving/)
  assert.doesNotMatch(app, /redo: \{ enabled: canEdit && !saving/)
  // A timeline doc step enables Undo even while the shown history
  // lags, and stepping re-reads the history before refusing.
  assert.match(app, /history\?\.canUndo \?\? true/)
  assert.match(app, /step\?\.kind === 'doc' && !\(direction === 'undo'/)
  // Net-zero Close & Apply / unchanged Edit data invent no undo step.
  assert.match(app, /afterEdit\(result\.value\.changed \? 'edit' : 'save', label\)/)
  assert.match(app, /tableId !== null && !result\.value\.changed/)
})

test('audit: percentage to text, substring space replace, preview rows', () => {
  const pct: PqTable = { columns: [{ name: 'P', type: 'percentage' }], rows: [['25%'], ['150%'], [null]] }
  assert.deepEqual(pqChangeType(pct, 0, 'text').rows, [['0.25'], ['1.5'], [null]])
  const text: PqTable = { columns: [{ name: 'A', type: 'text' }], rows: [['a b c'], [' ']] }
  assert.deepEqual(pqReplaceValues(text, 0, ' ', '-', false).rows, [['a-b-c'], ['-']])
  assert.equal(pqReplaceValues(text, 0, ' ', '-'), text, 'whole-cell whitespace find still refused')
  assert.equal(previewRows({ kind: 'sheet', rowCountHint: -1 }, true), null)
  assert.equal(previewRows({ kind: 'sheet', rowCountHint: 0 }, false), 1)
})
