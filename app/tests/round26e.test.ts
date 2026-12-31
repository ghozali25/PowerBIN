import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { buildRibbon, type RibbonContext } from '../src/lib/ribbon.ts'
import { tabButtons } from '../src/lib/shell.ts'
import { GALLERY, galleryUnavailableReason } from '../src/lib/visuals.ts'
import { buildWellRows, defaultWellForField, fallbackWellSpecs, remapFieldsForVisualType } from '../src/lib/canvasEdit.ts'
import { relationshipEndLegend, relationshipFilterDirection } from '../src/lib/modeling.ts'
import { SLICER_STYLE_OPTIONS, slicerKind } from '../src/lib/slicerRange.ts'

// Round 26 slice E: editor ribbon/menu, Visualizations wells, Format
// pane, Data/model pane, relationships, DAX editor/query, drill,
// tooltip visual, slicer/filter types.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const noop = () => {}
function ctx(view: RibbonContext['view'], patch: Partial<RibbonContext> = {}): RibbonContext {
  return {
    view, hasDoc: true, hasBackend: true, localModel: true, canEdit: true,
    canRefresh: true, refreshing: false, blobMap: null, csvTables: ['Sales'],
    hasParameters: true, hasReport: true,
    theme: { name: 'T', dataColors: [] } as never, zoomMode: 'fitPage',
    panes: { filters: false, bookmarks: false, selection: false, properties: false, performance: false, syncSlicers: false },
    visual: { name: 'v1', title: 'V', isGroup: false, visualType: 'barChart' },
    clipboard: { label: 'V', cut: false }, formatPainter: null,
    pages: [{ name: 'p1', displayName: 'Overview' }],
    gridlines: false, snap: false, lockObjects: false, mobileLayout: false,
    paused: false, canvasMode: 'wireframe', canReset: true,
    selection: {
      kind: 'measure',
      measure: { id: 3, name: 'Total', expression: '1', formatString: null, formatStringDefinition: null, displayFolder: null, hasKpi: false, format: { kind: 'general' } },
      table: { id: 1, name: 'Sales', kind: 'regular', dataCategory: null, columns: [], measures: [] },
    } as never,
    tables: [{ id: 1, name: 'Sales', kind: 'regular', dataCategory: null, columns: [], measures: [{ id: 3, name: 'Total' }] }] as never,
    table: { id: 1, name: 'Sales', kind: 'regular', dataCategory: null, columns: [], measures: [] } as never,
    tableCanLoadCsv: true, tableMode: 'grid',
    column: { name: 'Amt', dataType: 'double', derived: false, formatString: null },
    ai: { ready: true, reason: null }, formatCatalog: null,
    security: { roles: 1, perspectives: 1, cultures: 1, active: false, label: '' },
    fieldParameter: null,
    act: new Proxy({}, { get: () => noop }) as RibbonContext['act'],
    ...patch,
  }
}

test('ribbon: no enabled dead button, no empty menu, disabled always explained (all views/states)', () => {
  const variants: Array<[string, RibbonContext]> = [
    ...(['report', 'table', 'model', 'dax', 'tmdl'] as const).map((v): [string, RibbonContext] => [v, ctx(v)]),
    ['nodoc', ctx('report', { hasDoc: false, hasBackend: false, localModel: false, canEdit: false, hasReport: false, visual: null, clipboard: null, selection: null, tables: [], table: null, column: null, theme: null })],
    ['readonly', ctx('report', { canEdit: false, readOnlyReason: 'Sample is read-only.' })],
    ['refreshing', ctx('report', { refreshing: true })],
    ['ai-off', ctx('report', { ai: { ready: false, reason: 'AI is off' } })],
    ['group', ctx('report', { visual: { name: 'g', title: 'G', isGroup: true, visualType: 'group' } })],
  ]
  for (const [name, c] of variants) {
    for (const tab of buildRibbon(c)) {
      for (const b of tabButtons(tab)) {
        if (b.enabled) assert.ok(b.onclick || (b.menu && b.menu.length > 0), `${name}/${tab.id}/${b.id} enabled dead`)
        else assert.ok(b.unavailable || b.title, `${name}/${tab.id}/${b.id} disabled unexplained`)
        assert.ok(!b.menu || b.menu.length > 0, `${name}/${tab.id}/${b.id} empty menu`)
        for (const m of b.menu ?? []) {
          if (m.header || m.separator) continue
          if (m.enabled === false) assert.ok(m.unavailable || m.title, `${name}/${b.id} menu '${m.label}' unexplained`)
          else assert.ok(m.onclick, `${name}/${b.id} menu '${m.label}' dead`)
        }
      }
    }
  }
  // Currency with the catalog still loading: disabled with the reason,
  // not an enabled button opening an empty menu.
  const currency = buildRibbon(ctx('report')).flatMap((t) => tabButtons(t)).find((b) => b.id === 'format-currency')!
  assert.equal(currency.enabled, false)
  assert.match(currency.unavailable ?? '', /loading/)
})

test('wells: Tooltips well on chart types, labels, remap keeps tooltip fields out of Values', () => {
  for (const t of ['barChart', 'columnChart', 'lineChart', 'areaChart', 'ribbonChart', 'lineStackedColumnComboChart', 'pieChart', 'donutChart', 'funnel', 'waterfallChart', 'treemap', 'scatterChart', 'map', 'filledMap', 'azureMap', 'gauge', 'kpi']) {
    const wells = fallbackWellSpecs(t)
    assert.ok(wells.some((w) => w.role === 'Tooltips' && w.acceptsMeasures), t)
    // Tooltips is last: a checkbox bind still lands in Values first.
    assert.equal(wells.at(-1)?.role, 'Tooltips', t)
  }
  for (const t of ['cardVisual', 'card', 'multiRowCard', 'slicer', 'tableEx', 'pivotTable', 'textbox']) {
    assert.ok(!fallbackWellSpecs(t).some((w) => w.role === 'Tooltips'), t)
  }
  assert.equal(fallbackWellSpecs('waterfallChart')[0].displayName, 'Category')
  assert.equal(fallbackWellSpecs('funnel')[0].displayName, 'Category')
  assert.equal(fallbackWellSpecs('scatterChart')[0].displayName, 'Details')
  assert.equal(defaultWellForField(fallbackWellSpecs('barChart'), [], true, { isMeasure: true }), 'Y')
  const remapped = remapFieldsForVisualType(
    [{ role: 'Tooltips', kind: 'measure', field: 'Margin' }, { role: 'Category', kind: 'column', field: 'Region' }, { role: 'Y', kind: 'measure', field: 'Sales' }],
    'donutChart',
  )
  assert.equal(remapped.find((f) => f.field === 'Margin')?.role, 'Tooltips')
  const rows = buildWellRows([{ role: 'Tooltips', field: 'Margin' }], fallbackWellSpecs('barChart'))
  assert.equal(rows.find((r) => r.role === 'Tooltips')?.items.length, 1)
  // Rust catalog mirrors the TS fallback.
  const rust = src('../../crates/pbi-model/src/report_wells.rs')
  assert.equal([...rust.matchAll(/well\("Tooltips"/g)].length, 9)
  assert.match(rust, /CATEGORY_VALUE_WELLS/)
})

test('gallery: types PowerBIN cannot run are not insertable, the rest are', () => {
  for (const t of ['scriptVisual', 'pythonVisual', 'keyDriversVisual', 'decompositionTreeVisual', 'qnaVisual', 'aiNarratives', 'paginatedReportVisual', 'scorecard', 'powerApps', 'powerAutomate']) {
    assert.ok(galleryUnavailableReason(t), t)
    assert.ok(GALLERY.some((g) => g.types.includes(t)), `${t} stays in the gallery`)
  }
  for (const g of GALLERY) {
    if (!galleryUnavailableReason(g.types[0])) assert.ok(fallbackWellSpecs(g.types[0]).length > 0, g.types[0])
  }
  const pane = src('../src/components/panes/VisualizationsPane.svelte')
  assert.match(pane, /galleryUnavailableReason\(visualType\)/)
  assert.match(pane, /not available in PowerBIN/)
  // Drill-through: no fake toggles/drop zone.
  assert.ok(!pane.includes('toggle-row'))
  assert.match(pane, /Right-click a data point and choose Drill through/)
})

test('relationship ends and filter direction follow the cardinality', () => {
  assert.equal(relationshipEndLegend('manyToOne', 'from'), 'Many side (from)')
  assert.equal(relationshipEndLegend('manyToOne', 'to'), 'One side (to)')
  assert.equal(relationshipEndLegend('oneToMany', 'from'), 'One side (from)')
  assert.equal(relationshipEndLegend('oneToMany', 'to'), 'Many side (to)')
  assert.equal(relationshipEndLegend('oneToOne', 'to'), 'One side (to)')
  assert.equal(relationshipEndLegend('manyToMany', 'from'), 'Many side (from)')
  const base = { fromTable: 'Orders', toTable: 'Date', crossFilter: 'single' }
  assert.equal(relationshipFilterDirection({ ...base, cardinality: 'manyToOne' }), 'Date filters Orders')
  assert.equal(relationshipFilterDirection({ ...base, cardinality: 'oneToMany' }), 'Orders filters Date')
  assert.equal(relationshipFilterDirection({ ...base, cardinality: 'manyToMany', crossFilter: 'both' }), 'Orders and Date filter each other')
  const dlg = src('../src/components/RelationshipsDialog.svelte')
  assert.match(dlg, /endLegend\(end\.side\)/)
  assert.match(dlg, /finally \{\s+detecting = false/)
  assert.match(src('../src/components/views/ModelView.svelte'), /relationshipFilterDirection\(r\)/)
})

test('slicer styles: Tile and Single value are choosable and render', () => {
  const values = SLICER_STYLE_OPTIONS.map((o) => o.value)
  for (const v of ['Basic', 'Tile', 'Dropdown', 'Between', 'Before', 'After', 'Single', 'Relative', 'RelativeTime']) {
    assert.ok(values.includes(v), v)
  }
  assert.equal(slicerKind('Tile'), 'list')
  assert.equal(slicerKind('Single'), 'range')
  const catalog = src('../../crates/pbi-pbir/src/format_catalog.rs')
  assert.match(catalog, /EnumValue::Text\("Tile"\)/)
  assert.match(catalog, /EnumValue::Text\("Single"\)/)
  assert.match(src('../../crates/pbi-render/src/visuals/slicer.rs'), /Some\("tile"\) => SlicerMode::Tile/)
})

test('format/data/model panes: queued edit target, Auto reset, search twisties, rename settle', () => {
  const format = src('../src/components/panes/FormatPane.svelte')
  assert.match(format, /const at = \{ \.\.\.target \}/)
  assert.match(format, /Auto \(default\)/)
  assert.match(format, /must be between/)
  const data = src('../src/components/panes/DataPane.svelte')
  assert.match(data, /settleRename/)
  assert.match(data, /disabled=\{searching\}/)
  const explorer = src('../src/components/panes/ModelExplorer.svelte')
  assert.match(explorer, /disabled=\{s\.items\.length === 0 \|\| !!query\}/)
  assert.match(explorer, /shown\.length\}\/\$\{s\.items\.length\}/)
})

test('dax query, drill header, tooltip cache', () => {
  const dax = src('../src/components/views/DaxQueryView.svelte')
  assert.match(dax, /tabs\.some\(\(x\) => x\.running\)/)
  assert.match(dax, /Copy failed/)
  assert.match(dax, /of \$\{total\} match/)
  const canvas = src('../src/components/views/ReportCanvas.svelte')
  assert.match(canvas, /tipCache\.clear\(\)/)
  assert.match(canvas, /Already at the top level/)
  assert.match(canvas, /No next level to show/)
})
