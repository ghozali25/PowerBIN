import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildRibbon, UNAVAILABLE_REASONS, type RibbonContext } from '../src/lib/ribbon.ts'
import { tabButtons } from '../src/lib/shell.ts'

const noop = () => {}
function ctx(view: RibbonContext['view']): RibbonContext {
  return {
    view,
    hasDoc: true,
    hasBackend: true,
    localModel: true,
    canEdit: true,
    canRefresh: true,
    refreshing: false,
    blobMap: null,
    csvTables: [],
    hasParameters: false,
    hasReport: true,
    theme: { baseTheme: null, customTheme: null, name: 'T', dataColors: [], background: null, foreground: null, tableAccent: null },
    zoomMode: 'fitPage',
    panes: { filters: false, bookmarks: false, selection: false, properties: false, performance: false, syncSlicers: false },
    visual: { name: 'card1', title: 'Total', isGroup: false, visualType: 'cardVisual' },
    clipboard: { label: 'Total', cut: false },
    formatPainter: null,
    pages: [{ name: 'p1', displayName: 'Overview' }],
    gridlines: false,
    snap: false,
    lockObjects: false,
    mobileLayout: false,
    paused: false,
    canvasMode: 'wireframe',
    canReset: true,
    selection: {
      kind: 'measure',
      measure: { id: 3, name: 'Total', expression: '1', formatString: null, formatStringDefinition: null, displayFolder: null, hasKpi: false, format: { kind: 'general' } },
      table: { id: 1, name: 'Sales', kind: 'regular', dataCategory: null, columns: [], measures: [] },
    } as never,
    tables: [{ id: 1, name: 'Sales', kind: 'regular', dataCategory: null, columns: [], measures: [{ id: 3, name: 'Total' }] }] as never,
    table: null,
    tableCanLoadCsv: false,
    tableMode: 'grid',
    column: null,
    ai: { ready: true, reason: null },
    formatCatalog: { currencies: [{ tag: 'en-US', label: '$ English (United States)' }], dateTimeFormats: [] } as never,
    security: { roles: 1, perspectives: 1, cultures: 1, active: false, label: '' },
    fieldParameter: null,
    act: new Proxy({}, { get: () => noop }) as RibbonContext['act'],
  }
}

test('every ribbon button responds: handler/menu when enabled, explanation when not', () => {
  for (const view of ['report', 'table', 'model', 'dax', 'tmdl'] as const) {
    for (const tab of buildRibbon(ctx(view))) {
      for (const b of tabButtons(tab)) {
        if (b.enabled) {
          assert.ok(b.onclick || b.menu, `${view}/${tab.id}/${b.id} enabled without handler`)
        } else {
          assert.ok(b.unavailable || b.title, `${view}/${tab.id}/${b.id} disabled without explanation`)
        }
        for (const m of b.menu ?? []) {
          if (m.header || m.separator) continue
          if (m.enabled === false) assert.ok(m.unavailable || m.title, `${view}/${tab.id}/${b.id} menu '${m.label}' disabled without explanation`)
          else assert.ok(m.onclick, `${view}/${tab.id}/${b.id} menu '${m.label}' enabled without handler`)
        }
      }
    }
  }
})

test('Microsoft-service commands explain themselves honestly', () => {
  for (const id of ['onelake', 'dataverse', 'sensitivity', 'sql-server']) {
    assert.match(UNAVAILABLE_REASONS[id], /PowerBIN|Microsoft|offline/)
    assert.ok(UNAVAILABLE_REASONS[id].length > 60, id)
  }
})

/** Unique button ids of a view and how many are enabled in a rich state. */
function counts(view: RibbonContext['view']) {
  const seen = new Map<string, boolean>()
  let instances = 0
  let enabledInstances = 0
  for (const tab of buildRibbon(ctx(view))) {
    for (const b of tabButtons(tab)) {
      instances++
      if (b.enabled) enabledInstances++
      seen.set(b.id, (seen.get(b.id) ?? false) || b.enabled)
    }
  }
  return { instances, enabledInstances, unique: seen.size, enabled: [...seen.values()].filter(Boolean).length, seen }
}

test('ribbon wave counts: report 48 -> 70 of 91 unique enabled, dax 11 -> 14 of 18', () => {
  // Rich state (measure selected, visual selected, clipboard full, theme set):
  // before this wave report was 101 instances / 55 enabled, 91 unique / 48
  // enabled; dax 18 / 11. The wave activates 21 report ids + format/find/replace.
  const report = counts('report')
  assert.equal(report.unique, 91)
  assert.equal(report.enabled, 70, [...report.seen].filter(([, v]) => !v).map(([k]) => k).join(' '))
  const dax = counts('dax')
  assert.equal(dax.unique, 18)
  assert.equal(dax.enabled, 14)
  for (const id of ['paste', 'cut', 'copy', 'format-painter', 'quick-measure', 'buttons', 'shapes', 'image', 'add-sparkline', 'page-size', 'page-background', 'wallpaper', 'theme-help', 'mobile-layout', 'snap-to-grid', 'lock-objects', 'pane-performance', 'pane-sync-slicers', 'pause-visuals', 'performance-analyzer', 'apply-all-slicers']) {
    assert.equal(report.seen.get(id), true, id)
  }
})

test('enabled-by-state: clipboard/quick-measure explain missing state', () => {
  const bare = ctx('report')
  bare.visual = null
  bare.clipboard = null
  bare.selection = null
  const buttons = new Map(buildRibbon(bare).flatMap((t) => tabButtons(t)).map((b) => [b.id, b]))
  for (const id of ['paste', 'cut', 'copy', 'format-painter', 'quick-measure']) {
    assert.equal(buttons.get(id)?.enabled, false, id)
    assert.ok(buttons.get(id)?.unavailable, id)
  }
  assert.match(buttons.get('paste')!.unavailable!, /Copy or Cut/)
  assert.match(buttons.get('quick-measure')!.unavailable!, /Select a measure/)
})

test('read-only sample: New measure/Animated/Refresh/Transform/Get data disabled with the reason', () => {
  const sample = ctx('report')
  sample.canEdit = false
  sample.readOnlyReason = 'Sample is read-only: open your own file to edit, save or publish.'
  const buttons = buildRibbon(sample).flatMap((t) => tabButtons(t))
  for (const id of ['new-measure', 'new-column', 'quick-measure', 'convert-animated', 'convert-fidelity', 'refresh', 'transform-data', 'get-data', 'excel']) {
    const found = buttons.filter((b) => b.id === id)
    assert.ok(found.length > 0, id)
    for (const b of found) {
      assert.equal(b.enabled, false, `${id} enabled in the read-only sample`)
      assert.match(b.unavailable ?? b.title ?? '', /read-only/, `${id} without the read-only reason`)
    }
  }
  const transform = buttons.find((b) => b.id === 'transform-data')!
  for (const m of transform.menu ?? []) {
    if (m.header || m.separator) continue
    assert.equal(m.enabled, false, `transform menu '${m.label}' enabled in the read-only sample`)
  }
})
