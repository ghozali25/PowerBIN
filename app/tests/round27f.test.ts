import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  crossAfterUnchanged,
  crossFilterIndices,
  crossLabelWantedAfterClick,
  crossWantedAfterClick,
  pointClickVerdict,
} from '../src/lib/dashboard.ts'
import { moveActive } from '../src/lib/daxEditor.ts'
import { findAll, formatDax, resultToTsv } from '../src/lib/daxText.ts'
import { autoLayout } from '../src/lib/diagram.ts'
import { nextVisualPlacement } from '../src/lib/canvasEdit.ts'
import { draftProblem, joinableColumns } from '../src/lib/modeling.ts'

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

// Round 27 slice F: Ctrl/Cmd multi-select cross-filter + audit of home
// list, ribbon/menu, Visualizations, model/relationship, DAX,
// drill/tooltip, export/publish/view, settings/theme/mobile.

test('ctrl multi-select: add second, remove one of several, remove last', () => {
  const one = { visual: 'chart', values: ['Camping'] }
  const two = { visual: 'chart', values: ['Camping', 'Hiking'] }
  // Ctrl-click Hiking adds it.
  assert.equal(crossWantedAfterClick(one, 'chart', 'Hiking', true), true)
  assert.equal(crossLabelWantedAfterClick(one, 'chart', 'Hiking', true), true)
  assert.equal(pointClickVerdict({
    pageReturned: true, wantCross: true, sel: two, visual: 'chart', label: 'Hiking',
    expectLabel: crossLabelWantedAfterClick(one, 'chart', 'Hiking', true),
  }), 'ok')
  // Ctrl-click Hiking again removes only Hiking: cross-filter stays,
  // label must be gone. This was judged "mismatch" and the viewer
  // cleared the whole selection with an error.
  assert.equal(crossWantedAfterClick(two, 'chart', 'Hiking', true), true)
  assert.equal(crossLabelWantedAfterClick(two, 'chart', 'Hiking', true), false)
  assert.equal(pointClickVerdict({
    pageReturned: true, wantCross: true, sel: one, visual: 'chart', label: 'Hiking',
    expectLabel: crossLabelWantedAfterClick(two, 'chart', 'Hiking', true),
  }), 'ok')
  // Still present after a removal click is a real mismatch.
  assert.equal(pointClickVerdict({
    pageReturned: true, wantCross: true, sel: two, visual: 'chart', label: 'Hiking',
    expectLabel: false,
  }), 'mismatch')
  // Ctrl-click the only selected category clears the cross-filter.
  assert.equal(crossWantedAfterClick(one, 'chart', 'Camping', true), false)
  assert.equal(pointClickVerdict({
    pageReturned: true, wantCross: false, sel: null, visual: 'chart', label: 'Camping',
    expectLabel: crossLabelWantedAfterClick(one, 'chart', 'Camping', true),
  }), 'ok')
  // Plain click on one of several isolates it (label stays).
  assert.equal(crossLabelWantedAfterClick(two, 'chart', 'Hiking', false), true)
})

test('unchanged additive click keeps the whole multi-select', () => {
  const one = { visual: 'chart', values: ['Camping'] }
  assert.deepEqual(
    crossAfterUnchanged(one, 'chart', 'Hiking', true, true),
    { visual: 'chart', values: ['Camping', 'Hiking'] },
  )
  assert.deepEqual(
    crossAfterUnchanged(one, 'chart', 'Hiking', false, true),
    { visual: 'chart', values: ['Hiking'] },
  )
  assert.equal(crossAfterUnchanged(one, 'chart', 'Camping', true, false), null)
})

test('comma in a category name highlights its own bar, not the parts', () => {
  assert.deepEqual(
    crossFilterIndices(['North, West'], ['North', 'West', 'North, West']),
    [2],
  )
  // Joined multi-field values still match by component.
  assert.deepEqual(crossFilterIndices(['Camping, Online'], ['Apparel', 'Camping']), [1])
})

test('view and editor judge additive clicks by the label expectation', () => {
  const dash = src('../src/components/views/DashboardView.svelte')
  assert.equal(dash.match(/expectLabel: crossLabelWantedAfterClick/g)?.length, 2)
  assert.match(dash, /crossAfterUnchanged\(beforeCross/)
  const canvas = src('../src/components/views/ReportCanvas.svelte')
  assert.equal(canvas.match(/expectLabel: crossLabelWantedAfterClick/g)?.length, 2)
  // Drill mode does not leak to a same-named visual on the next page.
  assert.match(canvas, /drillMode = \[\]/)
  // Tooltip page clamps inside a phone viewport.
  assert.match(canvas, /max-width: calc\(100vw - 8px\)/)
})

test('DAX: unicode identifiers survive Format, find maps folded indices', () => {
  const formatted = formatDax('EVALUATE SUMMARIZECOLUMNS(Café[Montant], "Total", SUM(Café[Montant]))')
  assert.ok(formatted.includes('Café[Montant]'), formatted)
  assert.ok(!formatted.includes('Caf é'), formatted)
  // İ folds to two code units; match indices stay in original offsets.
  assert.deepEqual(findAll('İstanbul İ', 'i'), [{ start: 0, end: 1 }, { start: 9, end: 10 }])
  // Completion list: Up with no selection lands on the last item.
  assert.equal(moveActive(-1, 5, 'ArrowUp'), 4)
  assert.equal(moveActive(-1, 5, 'ArrowDown'), 0)
  assert.equal(moveActive(-1, 5, 'PageUp'), 4)
})

test('DAX result copy: formula-looking cells stay data', () => {
  const tsv = resultToTsv([{ name: 'A' }], [
    [{ text: '=2+5', isBlank: false }],
    [{ text: '-5', isBlank: false }],
    [{ text: '@SUM(A1)', isBlank: false }],
  ])
  assert.equal(tsv, "A\n'=2+5\n-5\n'@SUM(A1)")
})

test('model diagram: self and cycle relationships do not inflate layout', () => {
  const tables = [{ name: 'A', rows: 3 }, { name: 'B', rows: 3 }, { name: 'C', rows: 3 }]
  const self = autoLayout(tables, [{ fromTable: 'A', toTable: 'A', cardinality: 'manyToOne' }])
  assert.equal(self.get('A')?.x, 40)
  const cycle = autoLayout(tables, [
    { fromTable: 'A', toTable: 'B', cardinality: 'manyToOne' },
    { fromTable: 'B', toTable: 'A', cardinality: 'manyToOne' },
  ])
  assert.equal(cycle.get('A')?.x, 40)
  assert.equal(cycle.get('B')?.x, 414)
})

test('relationship form: same table refused, column list ignores case', () => {
  const draft = {
    fromTable: 'Sales', fromColumn: 'RegionId', toTable: 'sales', toColumn: 'Id',
    cardinality: 'manyToOne' as const, crossFilter: 'single' as const, active: true, securityBoth: false,
  }
  assert.match(draftProblem(draft) ?? '', /two different tables/)
  const tables = [{ name: 'Sales', columns: [{ name: 'Id', kind: 'data' }, { name: 'RowNumber', kind: 'rowNumber' }] }]
  assert.deepEqual(joinableColumns(tables as never, 'SALES'), ['Id'])
})

test('new visual placement stays inside a small page', () => {
  const rect = nextVisualPlacement({ width: 160, height: 120, count: 0 })
  assert.ok(rect.x >= 0 && rect.y >= 0, JSON.stringify(rect))
  assert.ok(rect.x + rect.width <= 160 && rect.y + rect.height <= 120, JSON.stringify(rect))
})

test('shell keyboard: menu, page tabs, ribbon tabs, title search', () => {
  const menu = src('../src/components/shell/Menu.svelte')
  assert.match(menu, /'Home', 'End'/)
  assert.match(menu, /closeAndRefocus/)
  const tabs = src('../src/components/shell/PageTabs.svelte')
  assert.match(tabs, /tabKeydown/)
  const ribbon = src('../src/components/shell/Ribbon.svelte')
  assert.match(ribbon, /buttons\[nextIndex\]\?\.focus\(\)/)
  const title = src('../src/components/shell/TitleBar.svelte')
  assert.match(title, /words\.every/)
  assert.match(title, /aria-activedescendant/)
})

test('home list: token search, pager focus, rename length', () => {
  const main = src('../../crates/powerbin-web/landing/js/main.js')
  assert.match(main, /words\.every\(\(w\) => hay\.includes\(w\)\)/)
  assert.match(main, /data-page="\$\{dashPage\}"\]`\)\?\.focus\(\)/)
  assert.match(main, /at most 120 characters/)
  const pkg = src('../package.json')
  assert.match(pkg, /round27f\.test\.ts/)
})
