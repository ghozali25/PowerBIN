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
    theme: null,
    zoomMode: 'fitPage',
    panes: { filters: false, bookmarks: false, selection: false, properties: false },
    canvasMode: 'wireframe',
    canReset: false,
    selection: null,
    tables: [],
    table: null,
    tableCanLoadCsv: false,
    tableMode: 'grid',
    column: null,
    ai: { ready: false, reason: 'AI is off' },
    formatCatalog: null,
    security: { roles: 0, perspectives: 0, cultures: 0, active: false, label: '' },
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
  for (const id of ['onelake', 'dataverse', 'sensitivity', 'sql-server', 'excel']) {
    assert.match(UNAVAILABLE_REASONS[id], /PowerBIN|Microsoft|offline/)
    assert.ok(UNAVAILABLE_REASONS[id].length > 60, id)
  }
})
