// The ribbon of each view, as in Power BI Desktop (tab, group and button names and order from
// Microsoft Learn: see app/docs/desktop-ui-reference.md). Commands PowerBIN implements are
// enabled and wired to `RibbonContext.act`; everything else is shown disabled with the "Not
// available in PowerBIN (yet)" tooltip.

import { isWeb } from './web.ts'
import type { BlobMapDto, ColumnDto, MeasureDto, ReportThemeDto, TableDto } from './bindings.ts'
import { dataTypeLabel } from './data.ts'
import { groupBlocker } from './groups.ts'
import { calcGroupBlocker } from './calcGroups.ts'
import { fieldParameterBlocker } from './fieldParameters.ts'
import { rolesBlocker } from './roles.ts'
import {
  DATA_CATEGORIES,
  DATA_TYPES,
  SUMMARIZE_BY,
  dataCategoryValue,
  dataTypeBlocker,
  dateTableBlocker,
  dateTableMenu,
  enterDataBlocker,
  homeTableOptions,
  isDateTable,
  newColumnBlocker,
  newMeasureBlocker,
  newMeasureTable,
  newTableBlocker,
  summarizeByValue,
  withCurrent,
} from './modeling.ts'
import { sortByChoices, type ColumnToolsField } from './tableview.ts'
import {
  KIND_LABELS,
  MAX_DECIMALS,
  currencyOptions,
  decimalsApply,
  decimalsValue,
  formatChange,
  formatOptions,
  formatValue,
  percentApplies,
  setCurrency,
  setThousands,
  stepDecimals,
  thousandsApplies,
  togglePercent,
  type FormatCatalog,
  type FormatChange,
  type FormatState,
} from './formatString.ts'
import { button, field, group, row, small, stack, type MenuItem, type RibbonControl, type RibbonGroup, type RibbonTab, type ViewId, type ZoomMode } from './shell.ts'
import { quickMeasureBlocker, quickMeasures, type QuickMeasure } from './quickMeasure.ts'
import { PAGE_COLORS, PAGE_SIZES, SHAPES, buttonSpec, shapeSpec, sparklineSpec, type InsertSpec } from './insertVisual.ts'

/** The model object selected in the Data pane, for the contextual tabs. */
export type RibbonSelection =
  | { kind: 'measure'; measure: MeasureDto; table: TableDto }
  | { kind: 'column'; column: ColumnDto; table: TableDto }
  | { kind: 'table'; table: TableDto }

/** The measure or column a Formatting change applies to. */
export type FormatTarget = { kind: 'measure'; measure: MeasureDto } | { kind: 'column'; column: ColumnDto }

export interface RibbonActions {
  refresh: () => void
  transformData: () => void
  editParameters: () => void
  chooseBlobMap: () => void
  clearBlobMap: () => void
  loadCsv: (table: string) => void
  manageRelationships: () => void
  setZoomMode: (mode: ZoomMode) => void
  togglePane: (pane: 'filters' | 'bookmarks' | 'selection' | 'properties' | 'performance' | 'syncSlicers') => void
  setCanvasMode: (mode: 'wireframe' | 'outline') => void
  /** "Reset to default": the report's saved slicer selections, no cross-filter. */
  resetToDefault: () => void
  daxComment: (add: boolean) => void
  refreshTable: (table: string) => void
  setTableMode: (mode: 'grid' | 'schema') => void
  columnStats: (column: string) => void
  parsePeople: (column: string) => void
  about: () => void
  /** AI: the Suggest a measure dialog. */
  suggestMeasure: () => void
  /** AI: the Explain with AI pane for a measure. */
  explainMeasure: (measure: MeasureDto, table: TableDto) => void
  /** File → Options and settings → Options → AI. */
  aiOptions: () => void
  /** Modeling → View as: the "View as roles" dialog. */
  viewAs: () => void
  /** Modeling → Manage roles: the "Manage roles" dialog (create, rename, delete roles; table filters; members). */
  manageRoles: () => void
  /** Modeling → Perspectives: the Perspectives dialog (create, rename, delete perspectives; their tables and members). */
  perspectives: () => void
  /** Modeling → Translations: the Translations dialog (cultures; translated captions, descriptions and display folders). */
  translations: () => void
  /** New column: a calculated column of `table`, written in the formula bar. */
  newColumn: (table: TableDto) => void
  /** New measure: a measure whose home table is `table`, written in the formula bar. */
  newMeasure: (table: TableDto) => void
  /** New table: a calculated table, written in the formula bar. */
  newTable: () => void
  /** Calculation group: a new calculation group, shown in the Model view with its first item in the formula bar. */
  newCalcGroup: () => void
  /** New parameter → Fields: the Parameters dialog for a new field parameter (M11.2). */
  newFieldParameter: () => void
  /** New parameter → Numeric range: the Parameters dialog for a what-if parameter (M11.3). */
  newWhatIf: () => void
  /** Edit the selected field parameter's fields in the Parameters dialog. */
  editFieldParameter: (tableId: number) => void
  /** Enter data: the Create Table dialog (a static table typed or pasted in). */
  enterData: () => void
  /** Measure tools → Home table: moves `measure` to the table named `table`. */
  moveMeasure: (measure: MeasureDto, table: string) => void
  /** Mark as date table / Date table settings: the dialog for `table`. */
  markDateTable: (table: TableDto) => void
  /** Column tools: changes one property of `column` (one undo step; a refusal shows in the status bar). */
  editColumn: (column: ColumnDto, field: ColumnToolsField, value: string) => void
  /** Column tools / Table tools → Name: renames the object (`model.object.rename`). */
  rename: (objectId: number, name: string, newName: string) => void
  /** New group / Edit groups: the Groups dialog for `column` of `table`. */
  dataGroups: (table: TableDto, column: ColumnDto) => void
  /** Measure tools / Column tools → Formatting: applies a format change (one undo step; a refusal shows in the status bar). */
  applyFormat: (target: FormatTarget, change: FormatChange) => void
  /** Measure tools → KPI: the KPI dialog of `measure`. */
  openKpi: (measure: MeasureDto) => void
  /** Home → Style → Convert Style: page visuals Fidelity <-> Animated. */
  convertStyle: (mode: 'fidelity' | 'animated') => void
  /** Share > Publish (web): publish the open document as a shareable dashboard. */
  publish: () => void
  /** Get data: import an Excel workbook or CSV as a new table. */
  getData: () => void
  /** Get data from a Google Sheets / Excel online link. */
  getDataUrl: () => void
  /** Open a Power BI file from disk / upload. */
  openPowerBi: () => void
  /** Recent sources: the File backstage with recent files. */
  recentSources: () => void
  /** Insert → New page. */
  newPage: () => void
  /** Insert → New visual / Text box: add a visual of this PBIR type to the page. */
  addVisual: (visualType: string) => void
  /** Help links / documentation (opens in a new tab). */
  openLink: (url: string) => void
  /** Command palette: focus the title-bar command search. */
  commandPalette: () => void
  /** Optimize → Refresh visuals: recompute visuals now. */
  refreshVisuals: () => void
  /** Design → Download theme: save the current theme as JSON. */
  downloadTheme: () => void
  /** View → Gridlines toggle. */
  toggleGridlines: () => void
  /** Clipboard: copy / cut the selected visual; paste the clipboard visual. */
  copyVisual: () => void
  cutVisual: () => void
  pasteVisual: () => void
  /** Format painter: arm with the selected visual, or paint onto it when armed. */
  formatPainter: () => void
  /** Quick measure: create the templated measure. */
  quickMeasure: (qm: QuickMeasure) => void
  /** Insert → Buttons / Shapes / Sparklines, Optimize → Apply all slicers button. */
  insertSpec: (spec: InsertSpec, label: string) => void
  /** Insert → Image: pick an image file and insert it. */
  insertImage: () => void
  /** Design → Page size / Page background / Wallpaper. */
  pageSize: (width: number, height: number) => void
  pageColor: (kind: 'background' | 'wallpaper', color: string) => void
  /** View → Snap to grid / Lock objects / Mobile layout toggles. */
  toggleSnap: () => void
  toggleLock: () => void
  toggleMobile: () => void
  /** Optimize → Pause visuals toggle. */
  togglePause: () => void
  /** DAX view → Format / Find / Replace. */
  daxFormat: () => void
  daxFind: () => void
  daxReplace: () => void
}

export interface RibbonContext {
  view: ViewId
  hasDoc: boolean
  hasBackend: boolean
  /** A local semantic model is loaded. */
  localModel: boolean
  /** The document's model can be edited (local, not read-only). */
  canEdit: boolean
  /** Why editing is off (read-only sample), shown instead of generic reasons. */
  readOnlyReason?: string | null
  canRefresh: boolean
  refreshing: boolean
  blobMap: BlobMapDto | null
  /** Tables "Load CSV manually…" can fill. */
  csvTables: string[]
  hasParameters: boolean
  hasReport: boolean
  theme: ReportThemeDto | null
  zoomMode: ZoomMode
  panes: { filters: boolean; bookmarks: boolean; selection: boolean; properties: boolean; performance: boolean; syncSlicers: boolean }
  /** The visual selected on the canvas (Clipboard / Format painter state). */
  visual: { name: string; title: string; isGroup: boolean; visualType: string } | null
  /** A copied/cut visual waiting for Paste. */
  clipboard: { label: string; cut: boolean } | null
  /** Format painter source visual name while armed. */
  formatPainter: string | null
  /** Pages of the report (Insert → Buttons → Page navigation). */
  pages: { name: string; displayName: string }[]
  /** View toggles: gridlines, snap to grid, lock objects, mobile layout. */
  gridlines: boolean
  snap: boolean
  lockObjects: boolean
  mobileLayout: boolean
  /** Optimize → Pause visuals is on. */
  paused: boolean
  canvasMode: 'wireframe' | 'outline'
  /** The canvas has slicer selections or a cross-filter that differ from the report's saved state. */
  canReset: boolean
  /** Data pane selection (contextual tabs in the Report view). */
  selection: RibbonSelection | null
  /** The model's tables (New measure's default home table, Home table choices). */
  tables: TableDto[]
  /** Table view: the table shown, its grid mode and the selected grid column. */
  table: TableDto | null
  tableCanLoadCsv: boolean
  tableMode: 'grid' | 'schema'
  column: { name: string; dataType: string; derived: boolean; formatString: string | null } | null
  /** The opt-in AI features can run (enabled with a provider); else why not (tooltip). */
  ai: { ready: boolean; reason: string | null }
  /** The currencies and date/time formats of the Formatting controls (`model.format.catalog`; `null` until loaded). */
  formatCatalog: FormatCatalog | null
  /**
   * Row-level security and perspectives: the model's role and perspective counts (`null` until
   * known) and whether "View as" is active.
   */
  security: { roles: number | null; perspectives: number | null; cultures?: number | null; active: boolean; label: string }
  /** The selected table when it is a field parameter (`model.fieldParameter.get`), else `null`. */
  fieldParameter: { tableId: number; name: string } | null
  act: RibbonActions
}

/** Honest explanations for commands PowerBIN cannot run; clicking the button shows this. */
export const UNAVAILABLE_REASONS: Record<string, string> = {
  onelake: 'OneLake catalog needs a Microsoft Fabric account and network access; PowerBIN is offline/self-hosted and cannot connect to OneLake. Alternative: download the file and open it with Get data.',
  'sql-server': 'Live SQL Server connections are not available in PowerBIN (offline engine, no network database access). Alternative: export the data to CSV and use Get data, or refresh through a blob map.',
  dataverse: 'Dataverse needs a Microsoft Power Platform account and network access; PowerBIN cannot connect to it. Alternative: export to CSV/PBIX and open it with Get data.',
  sensitivity: 'Sensitivity labels are a Microsoft 365 / Purview feature; PowerBIN has no M365 account to apply them. Your file stays unlabelled and fully usable offline.',
  publish: 'Publish needs the PowerBIN web server: open this dashboard on your PowerBIN site, then Share → Publish gives it a shareable URL. The desktop app has no server to publish to.',
  'more-visuals': 'The AppSource custom-visual marketplace needs a Microsoft account; PowerBIN cannot install custom visuals. Alternative: the built-in gallery plus Animated charts (PowerBA) in the Visualizations pane.',
  'key-influencers': 'Key influencers is a Power BI AI visual that needs the Microsoft service; PowerBIN cannot run it. Alternative: analyze with DAX measures or AI → Explain measure.',
  'decomposition-tree': 'Decomposition tree is a Power BI AI visual that needs the Microsoft service; PowerBIN cannot run it. Alternative: drill through a bar chart or matrix.',
  qna: 'Q&A needs the Microsoft Power BI service (natural-language engine); PowerBIN cannot run it offline.',
  narrative: 'Narrative (smart narrative) needs the Microsoft Power BI AI service; PowerBIN cannot generate it offline.',
  paginated: 'Paginated reports need Power BI Report Builder / the Microsoft service; PowerBIN opens PBIX/PBIP reports only.',
  'power-apps': 'Power Apps needs a Microsoft Power Platform account; PowerBIN cannot embed or run Power Apps.',
  'power-automate': 'Power Automate needs a Microsoft Power Platform account; PowerBIN cannot run flows.',
  'change-detection': 'Page refresh / change detection needs a DirectQuery connection to a live source; PowerBIN models are offline imports.',
  'qna-setup': 'Q&A setup needs the Microsoft Power BI service; PowerBIN has no Q&A engine.',
  language: 'Q&A language settings need the Microsoft Power BI service. For model translations use Modeling → Translations.',
  'linguistic-schema': 'The linguistic schema is for Power BI Q&A, which needs the Microsoft service; PowerBIN cannot use it.',
  'theme-gallery': 'Applying another theme is not available in PowerBIN yet: the current report theme is shown on the left and Download theme saves it as JSON. Page background and wallpaper colors next to it do work.',
  'customize-theme': 'Customize theme is not available in PowerBIN yet. The report keeps the theme saved in the file; Download theme exports it for editing elsewhere.',
  'import-theme': 'Import theme is not available in PowerBIN yet. A theme already saved in the file is applied as-is; Download theme exports the current one.',
  'optimization-presets': 'Optimization presets are not available in PowerBIN yet.',
}
const reason = (id: string) => UNAVAILABLE_REASONS[id] ?? 'Not available in PowerBIN (yet).'
const off = (id: string, label: string, icon: Parameters<typeof button>[2]) => button(id, label, icon, { title: reason(id), unavailable: reason(id) })
const offSmall = (id: string, label: string, icon: Parameters<typeof button>[2]) => small(id, label, icon, { title: reason(id), unavailable: reason(id) })

/**
 * Clipboard, enabled by state (BIcraft's command scheme): Copy/Cut/Format
 * painter need a selected visual on an editable page; Paste needs a copied
 * or cut visual. Disabled buttons say exactly what is missing.
 */
function clipboard(ctx: RibbonContext): RibbonGroup {
  const v = ctx.visual
  const editable = ctx.view === 'report' && ctx.hasReport && ctx.canEdit
  const noVisual = ctx.view !== 'report'
    ? 'Clipboard works on visuals in the Report view.'
    : !ctx.hasReport
    ? 'Open a report page first, then select a visual.'
    : !ctx.canEdit
      ? (ctx.readOnlyReason ?? 'Clipboard needs an editable document with a local model.')
      : 'Select a visual on the canvas first.'
  const groupBlocker = v?.isGroup ? 'Visual groups cannot be copied; ungroup first (right-click the group).' : null
  const painterArmed = ctx.formatPainter !== null
  const painterTarget = painterArmed && v !== null && v.name !== ctx.formatPainter
  return group(
    'clipboard',
    'Clipboard',
    button('paste', 'Paste', 'paste', {
      enabled: editable && ctx.clipboard !== null,
      title: ctx.clipboard ? `Paste ${ctx.clipboard.label}${ctx.clipboard.cut ? ' (move)' : ''} onto this page` : undefined,
      unavailable: !editable ? noVisual : 'Nothing to paste yet: Copy or Cut a visual first.',
      onclick: ctx.act.pasteVisual,
    }),
    stack(
      'clip-stack',
      small('cut', 'Cut', 'cut', {
        enabled: editable && v !== null && !v.isGroup,
        title: v ? `Cut ${v.title}: Paste moves it to the page you paste on` : undefined,
        unavailable: groupBlocker ?? noVisual,
        onclick: ctx.act.cutVisual,
      }),
      small('copy', 'Copy', 'copy', {
        enabled: editable && v !== null && !v.isGroup,
        title: v ? `Copy ${v.title} (fields, filters and formatting)` : undefined,
        unavailable: groupBlocker ?? noVisual,
        onclick: ctx.act.copyVisual,
      }),
      small('format-painter', 'Format painter', 'formatPainter', {
        enabled: editable && v !== null,
        pressed: painterArmed,
        title: painterTarget
          ? `Paint the copied formatting onto ${v.title}`
          : painterArmed
            ? 'Format painter is armed: select another visual, then click Format painter again to paint it (click with the source selected to cancel)'
            : v
              ? `Copy the formatting of ${v.title}, then paint it onto another visual`
              : undefined,
        unavailable: noVisual,
        onclick: ctx.act.formatPainter,
      }),
    ),
  )
}

/** Quick measure: templates the current selection can feed (menu), else why not. */
function quickMeasure(ctx: RibbonContext) {
  const editable = ctx.hasBackend && ctx.localModel && ctx.canEdit
  const blocker = quickMeasureBlocker(ctx.selection, ctx.tables, editable)
  const items = blocker === null ? quickMeasures(ctx.selection, ctx.tables) : []
  return button('quick-measure', 'Quick measure', 'quickMeasure', {
    enabled: blocker === null,
    title: ctx.readOnlyReason ?? blocker ?? 'Quick measure: a templated measure from the selected measure or numeric column',
    unavailable: ctx.readOnlyReason ?? blocker ?? undefined,
    menu: items.length > 0 ? items.map((qm): MenuItem => ({ label: qm.label, title: qm.expression, onclick: () => ctx.act.quickMeasure(qm) })) : undefined,
  })
}

function data(ctx: RibbonContext): RibbonGroup {
  return group(
    'data',
    'Data',
    button('get-data', 'Get data', 'getData', {
      enabled: ctx.hasBackend && !ctx.readOnlyReason,
      split: true,
      title: ctx.readOnlyReason ?? 'Get data: Excel workbook, CSV, Google Sheets / Excel online link, or a Power BI file',
      unavailable: ctx.readOnlyReason ?? 'Get data needs the PowerBIN backend (desktop app or web server).',
      onclick: ctx.act.getData,
      menu: [
        { label: 'Excel workbook / CSV file…', icon: 'excel', enabled: ctx.hasBackend && !ctx.readOnlyReason, unavailable: ctx.readOnlyReason ?? 'Get data needs the PowerBIN backend (desktop app or web server).', onclick: ctx.act.getData },
        { label: 'Google Sheets / Excel online link…', icon: 'getData', enabled: ctx.hasBackend && !ctx.readOnlyReason, unavailable: ctx.readOnlyReason ?? 'Get data needs the PowerBIN backend (desktop app or web server).', onclick: ctx.act.getDataUrl },
        { label: 'Power BI file (PBIX, PBIP, PBIT, TMDL)…', icon: 'getData', enabled: ctx.hasBackend && !ctx.readOnlyReason, unavailable: ctx.readOnlyReason ?? 'Get data needs the PowerBIN backend (desktop app or web server).', onclick: ctx.act.openPowerBi },
      ],
    }),
    button('excel', 'Excel workbook', 'excel', { enabled: ctx.hasBackend && !ctx.readOnlyReason, title: ctx.readOnlyReason ?? 'Import an Excel workbook (.xlsx) or CSV as a new table', unavailable: ctx.readOnlyReason ?? 'Excel import needs the PowerBIN backend (desktop app or web server).', onclick: ctx.act.getData }),
    off('onelake', 'OneLake catalog', 'onelake'),
    off('sql-server', 'SQL Server', 'sqlServer'),
    enterData(ctx),
    off('dataverse', 'Dataverse', 'dataverse'),
    button('recent-sources', 'Recent sources', 'recentSources', { enabled: true, title: 'Recent files you opened in PowerBIN', onclick: ctx.act.recentSources }),
  )
}

function queries(ctx: RibbonContext): RibbonGroup {
  const { act } = ctx
  const menu: MenuItem[] = [
    { label: 'Transform data', icon: 'transformData', enabled: ctx.localModel && !ctx.readOnlyReason, title: ctx.readOnlyReason ?? 'Power Query Editor: transform imported tables, M queries, parameters, DAX', unavailable: ctx.readOnlyReason ?? undefined, onclick: act.transformData },
    { label: 'Data source settings', icon: 'blob', enabled: ctx.hasBackend && !ctx.refreshing && !ctx.readOnlyReason, title: ctx.readOnlyReason ?? 'Blob map…: AzureStorage.Blobs URLs → local files (no network)', unavailable: ctx.readOnlyReason ?? undefined, onclick: act.chooseBlobMap },
    ...(ctx.blobMap?.path ? [{ label: 'Stop using the blob map', icon: 'close' as const, enabled: !ctx.refreshing, onclick: act.clearBlobMap }] : []),
    { label: 'Edit parameters', icon: 'parameter', enabled: ctx.hasParameters && !ctx.readOnlyReason, title: ctx.readOnlyReason ?? 'Show the parameters', unavailable: ctx.readOnlyReason ?? undefined, onclick: act.editParameters },
    { separator: true, label: '' },
    { header: true, label: 'Load CSV' },
    { label: 'New table from CSV / Excel…', icon: 'csv', enabled: ctx.hasBackend && !ctx.refreshing && !ctx.readOnlyReason, unavailable: ctx.readOnlyReason ?? (ctx.refreshing ? 'A refresh is running; wait for it to finish.' : 'Load CSV needs the PowerBIN backend.'), onclick: act.getData },
    ...(ctx.csvTables.length > 0
      ? ctx.csvTables.map((t): MenuItem => ({ label: `Replace ${t}…`, icon: 'csv', enabled: ctx.hasBackend && !ctx.refreshing && !ctx.readOnlyReason, unavailable: ctx.readOnlyReason ?? (ctx.refreshing ? 'A refresh is running; wait for it to finish.' : 'Load CSV needs the PowerBIN backend.'), onclick: () => act.loadCsv(t) }))
      : []),
  ]
  return group(
    'queries',
    'Queries',
    button('transform-data', 'Transform data', 'transformData', {
      enabled: ctx.localModel && !ctx.readOnlyReason,
      split: true,
      menu,
      title: ctx.readOnlyReason ?? 'Transform data: the Power Query Editor. The arrow has Data source settings (blob map), Edit parameters and Load CSV…',
      unavailable: ctx.readOnlyReason ?? undefined,
      onclick: act.transformData,
    }),
    button('refresh', 'Refresh', 'refresh', {
      enabled: ctx.canRefresh && !ctx.refreshing && !ctx.readOnlyReason,
      title: ctx.readOnlyReason ?? (ctx.refreshing ? 'A refresh is running' : 'Refresh all tables offline: M queries (through the blob map), then calculated columns and tables'),
      unavailable: ctx.readOnlyReason ?? undefined,
      onclick: act.refresh,
    }),
  )
}

/** Home → Calculations: New measure and Quick measure (not available). */
function calculations(ctx: RibbonContext): RibbonGroup {
  const quick = quickMeasure(ctx)
  return ctx.view === 'model' ? group('calculations', 'Calculations', newMeasure(ctx), quick, calcGroup(ctx)) : group('calculations', 'Calculations', newMeasure(ctx), quick)
}

/**
 * PowerBIN's opt-in AI features (pbi-ai; neutral name, Fluent "Sparkle" icon). Visible but
 * disabled until AI is turned on with a provider in Options; "AI options" always opens them.
 */
function aiGroup(ctx: RibbonContext, measure: { measure: MeasureDto; table: TableDto } | null): RibbonGroup {
  const { act } = ctx
  const offTitle = ctx.ai.reason ?? undefined
  const suggestTitle = !ctx.ai.ready
    ? offTitle
    : ctx.localModel
      ? 'Suggest a measure (AI): describe it in plain language and get DAX, checked locally. Never written to the model.'
      : 'Needs a document with a local model'
  const explainTitle = !ctx.ai.ready
    ? offTitle
    : !ctx.localModel
      ? 'Needs a document with a local model'
      : measure
        ? `Explain ${measure.measure.name} with AI: what it computes, filter context, dependencies, caveats`
        : 'Select a measure in the Data pane first'
  return group(
    'ai',
    'AI',
    button('ai-suggest-measure', 'Suggest a measure', 'ai', { enabled: ctx.ai.ready && ctx.localModel, title: suggestTitle, onclick: act.suggestMeasure }),
    stack(
      'ai-stack',
      small('ai-explain-measure', 'Explain measure', 'ai', {
        enabled: ctx.ai.ready && ctx.localModel && measure !== null,
        title: explainTitle,
        onclick: () => measure && act.explainMeasure(measure.measure, measure.table),
      }),
      small('ai-options', 'AI options', 'settings', { enabled: ctx.hasBackend, title: 'File → Options and settings → Options → AI: turn AI on, providers, keys, consents', onclick: act.aiOptions }),
    ),
  )
}

function selectedMeasure(ctx: RibbonContext): { measure: MeasureDto; table: TableDto } | null {
  return ctx.selection?.kind === 'measure' ? { measure: ctx.selection.measure, table: ctx.selection.table } : null
}

function manageRelationships(ctx: RibbonContext) {
  return button('manage-relationships', 'Manage relationships', 'manageRelationships', {
    enabled: ctx.localModel,
    title: ctx.readOnlyReason ? `${ctx.readOnlyReason} Relationships can be viewed, not changed.` : 'Manage relationships: create, edit and delete relationships',
    onclick: ctx.act.manageRelationships,
  })
}

/** New column: a calculated column of `table` (Table view: the table shown; else the Data pane selection's). */
function newColumn(ctx: RibbonContext, table: TableDto | null = ctx.view === 'table' ? ctx.table : (ctx.selection?.table ?? null)) {
  const blocker = newColumnBlocker(table, ctx.canEdit)
  return button('new-column', 'New column', 'newColumn', {
    enabled: blocker === null,
    title: ctx.readOnlyReason ?? blocker ?? `Add a calculated column to '${table?.name}': write its DAX formula in the formula bar`,
    unavailable: ctx.readOnlyReason ?? blocker ?? undefined,
    onclick: () => {
      if (table) ctx.act.newColumn(table)
    },
  })
}

/**
 * New measure: a measure of `preferred` (Table view: the table shown; else the Data pane
 * selection's), else of the first visible table that can hold measures.
 */
function newMeasure(ctx: RibbonContext, preferred: TableDto | null = ctx.view === 'table' ? ctx.table : (ctx.selection?.table ?? null)) {
  const table = newMeasureTable(ctx.tables, preferred)
  const blocker = newMeasureBlocker(table, ctx.canEdit)
  return button('new-measure', 'New measure', 'newMeasure', {
    enabled: blocker === null,
    title: ctx.readOnlyReason ?? blocker ?? `Add a measure to '${table?.name}': write its DAX formula in the formula bar`,
    unavailable: ctx.readOnlyReason ?? blocker ?? undefined,
    onclick: () => {
      if (table) ctx.act.newMeasure(table)
    },
  })
}

/** New table: a calculated table written in the formula bar. */
function newTable(ctx: RibbonContext) {
  const blocker = newTableBlocker(ctx.canEdit)
  return button('new-table', 'New table', 'newTable', {
    enabled: blocker === null,
    title: ctx.readOnlyReason ?? blocker ?? 'Add a calculated table: write its DAX table expression in the formula bar',
    onclick: ctx.act.newTable,
  })
}

/** Calculation group (Modeling, Model view Home): a new calculation group with one item (M11.1). */
function calcGroup(ctx: RibbonContext) {
  const blocker = calcGroupBlocker(ctx.canEdit)
  return button('calculation-group', 'Calculation group', 'calcGroup', {
    enabled: blocker === null,
    title: ctx.readOnlyReason ?? blocker ?? 'Add a calculation group: items that change how measures calculate (time intelligence, currency); turns on Discourage implicit measures',
    onclick: ctx.act.newCalcGroup,
  })
}

/** New parameter (Modeling): Numeric range, a what-if parameter (M11.3), and Fields, a field parameter (M11.2); edits the selected field parameter. */
function newParameter(ctx: RibbonContext) {
  const blocker = fieldParameterBlocker(ctx.canEdit)
  const fp = ctx.fieldParameter
  return button('new-parameter', 'New parameter', 'newParameter', {
    enabled: blocker === null,
    title: ctx.readOnlyReason ?? blocker ?? 'New parameter: a numeric range or fields report readers can switch',
    menu: [
      {
        label: 'Numeric range',
        icon: 'newParameter',
        enabled: blocker === null,
        title: blocker ?? 'Add a what-if parameter: a range of numbers, a measure returning the selected one and a slider',
        onclick: ctx.act.newWhatIf,
      },
      {
        label: 'Fields',
        icon: 'newParameter',
        enabled: blocker === null,
        title: blocker ?? 'Add a field parameter: pick measures or columns, their order and display names',
        onclick: ctx.act.newFieldParameter,
      },
      {
        label: fp ? `Edit fields of '${fp.name}'` : 'Edit fields',
        icon: 'settings',
        enabled: blocker === null && fp !== null,
        title: blocker ?? (fp ? `Change the fields, order and display names of '${fp.name}'` : 'Select a field parameter in the Data pane first'),
        onclick: () => {
          if (fp) ctx.act.editFieldParameter(fp.tableId)
        },
      },
    ],
  })
}

/** Table tools → Calendars → Mark as date table: a dropdown with Mark as date table and Date table settings. */
function markDateTable(ctx: RibbonContext, t: TableDto) {
  const editable = ctx.canEdit
  const blocker = dateTableBlocker(t, editable)
  return button('mark-date-table', 'Mark as date table', 'markDateTable', {
    enabled: blocker === null,
    title: blocker ?? (isDateTable(t) ? `'${t.name}' is marked as a date table: change its date column or unmark it` : `Mark '${t.name}' as a date table: choose its date column`),
    menu: dateTableMenu(t, editable, ctx.act.markDateTable),
  })
}

/** Column tools → Groups → Data groups: New data group, or Edit data groups of a group column. */
function dataGroups(ctx: RibbonContext, target: { table: TableDto; column: ColumnDto } | null) {
  const blocker = target ? groupBlocker(target.table, target.column, ctx.canEdit) : 'Select a column of the model first'
  const isGroup = target?.column.isGroup ?? false
  const name = target?.column.name ?? ''
  const open = () => {
    if (target) ctx.act.dataGroups(target.table, target.column)
  }
  return button('data-groups', 'Data groups', 'dataGroups', {
    enabled: blocker === null,
    title: blocker ?? (isGroup ? `Edit the groups of '${name}'` : `Group the values of '${name}' into a new column (lists or bins)`),
    menu: [
      {
        label: 'New data group',
        icon: 'dataGroups',
        enabled: blocker === null && !isGroup,
        title: blocker ?? (isGroup ? `'${name}' is a group column: edit its groups` : `Group the values of '${name}' into a new column`),
        onclick: open,
      },
      {
        label: 'Edit data groups',
        icon: 'settings',
        enabled: blocker === null && isGroup,
        title: blocker ?? (isGroup ? `Edit the groups of '${name}'` : `'${name}' is not a group column`),
        onclick: open,
      },
    ],
  })
}

/** Enter data: a static table typed or pasted into the Create Table dialog. */
function enterData(ctx: RibbonContext) {
  const blocker = enterDataBlocker(ctx.canEdit)
  return button('enter-data', 'Enter data', 'enterData', {
    enabled: blocker === null,
    title: ctx.readOnlyReason ?? blocker ?? 'Enter data: type or paste a small table and load it into the model',
    onclick: ctx.act.enterData,
  })
}

/**
 * Security: Manage roles (`security.role.*`), View as (row-level security, perspectives and
 * cultures, `security.viewAs`), Perspectives (`model.perspective.*`) and Translations
 * (`model.culture.*`, `model.translation.set`); the last two are PowerBIN additions: Desktop has
 * no perspective or translation editor.
 */
function security(ctx: RibbonContext): RibbonGroup {
  const { roles, perspectives, active, label } = ctx.security
  const cultures = ctx.security.cultures ?? null
  const manage = ctx.readOnlyReason ?? (ctx.hasBackend ? rolesBlocker(ctx.localModel) : 'Manage roles needs the desktop app')
  const enabled = ctx.hasBackend && ctx.localModel && ((roles ?? 0) > 0 || (perspectives ?? 0) > 0 || (cultures ?? 0) > 0)
  const title = !ctx.hasBackend
    ? undefined
    : !ctx.localModel
      ? 'View as: needs a document with a local model'
      : roles == null
        ? 'View as: reading the roles…'
        : roles === 0 && (perspectives ?? 0) === 0 && (cultures ?? 0) === 0
          ? 'View as: this model has no roles (row-level security), perspectives or cultures'
          : active
            ? `View as roles: now viewing as ${label}. Change the roles or the user, or stop viewing`
            : 'View as roles: see the report and the data as members of security roles and / or another user (row-level security; nothing is saved)'
  return group(
    'security',
    'Security',
    button('manage-roles', 'Manage roles', 'manageRoles', {
      enabled: manage === null && roles != null,
      title: manage ?? (roles == null ? 'Manage roles: reading the roles…' : 'Manage roles: create, rename and delete security roles and set their table filters (row-level security)'),
      onclick: ctx.act.manageRoles,
    }),
    button('view-as', 'View as', 'viewAs', { enabled, pressed: active, title, onclick: ctx.act.viewAs }),
    button('perspectives', 'Perspectives', 'perspectives', {
      enabled: manage === null && perspectives != null,
      title: manage
        ? manage.replace('Manage roles', 'Perspectives')
        : perspectives == null
          ? 'Perspectives: reading the perspectives…'
          : 'Perspectives: named subsets of the tables, columns, measures and hierarchies (View as one to see only its objects in the Data pane; not security)',
      onclick: ctx.act.perspectives,
    }),
    button('translations', 'Translations', 'language', {
      enabled: manage === null && cultures != null,
      title: manage
        ? manage.replace('Manage roles', 'Translations')
        : cultures == null
          ? 'Translations: reading the cultures…'
          : 'Translations: cultures with translated captions, descriptions and display folders (View as a culture to see its captions)',
      onclick: ctx.act.translations,
    }),
  )
}

function share(ctx: RibbonContext): RibbonGroup[] {
  const publish =
    isWeb && ctx.hasDoc && ctx.readOnlyReason
      ? button('publish', 'Publish', 'publish', {
          enabled: false,
          title: ctx.readOnlyReason,
          unavailable: ctx.readOnlyReason,
        })
      : isWeb && ctx.hasDoc
      ? button('publish', 'Publish', 'publish', {
          enabled: true,
          title: 'Publish this dashboard to its own shareable URL on this server',
          onclick: ctx.act.publish,
        })
      : isWeb
        ? button('publish', 'Publish', 'publish', {
            enabled: false,
            title: 'Publish: open a document first, then publish it to a shareable URL on this server',
            unavailable: 'Open a document first, then Share → Publish gives it a shareable URL on this server.',
          })
        : off('publish', 'Publish', 'publish')
  return [group('sensitivity', 'Sensitivity', off('sensitivity', 'Sensitivity', 'sensitivity')), group('share', 'Share', publish)]
}

function homeTab(ctx: RibbonContext): RibbonTab {
  const groups: RibbonGroup[] = [clipboard(ctx)]
  switch (ctx.view) {
    case 'report':
      groups.push(
        data(ctx),
        queries(ctx),
        group('insert', 'Insert', newVisual(ctx), textBox(ctx), off('more-visuals', 'More visuals', 'moreVisuals')),
        calculations(ctx),
        group(
          'style',
          'Style',
          button('convert-animated', 'Animated', 'vLine', {
            enabled: ctx.hasReport && !ctx.readOnlyReason,
            title: ctx.readOnlyReason ?? 'Convert Style: draw this page with animated PowerBA charts (data, filters and slicers unchanged)',
            unavailable: ctx.readOnlyReason ?? undefined,
            onclick: () => ctx.act.convertStyle('animated'),
          }),
          button('convert-fidelity', 'Fidelity', 'vColumn', {
            enabled: ctx.hasReport && !ctx.readOnlyReason,
            title: ctx.readOnlyReason ?? 'Convert Style: back to the exact PBIX look',
            unavailable: ctx.readOnlyReason ?? undefined,
            onclick: () => ctx.act.convertStyle('fidelity'),
          }),
        ),
        aiGroup(ctx, selectedMeasure(ctx)),
        ...share(ctx),
      )
      break
    case 'table':
      groups.push(data(ctx), queries(ctx), calculations(ctx), aiGroup(ctx, selectedMeasure(ctx)), ...share(ctx))
      break
    case 'model':
      groups.push(
        data(ctx),
        queries(ctx),
        group('relationships', 'Relationships', manageRelationships(ctx)),
        calculations(ctx),
        aiGroup(ctx, selectedMeasure(ctx)),
        security(ctx),
        ...share(ctx),
      )
      break
    case 'dax':
    case 'tmdl': {
      const editable = ctx.view === 'dax'
      groups.push(
        group(
          'editing',
          'Editing',
          button('format', 'Format', 'format', { enabled: editable, title: editable ? 'Format the DAX query (indent, keywords)' : 'Format works in the DAX view', unavailable: editable ? undefined : 'Format works in the DAX view; TMDL is read-only here.', onclick: ctx.act.daxFormat }),
          button('comment', 'Comment', 'comment', { enabled: editable, title: editable ? 'Comment the selected lines (Ctrl+/)' : undefined, onclick: () => ctx.act.daxComment(true) }),
          button('uncomment', 'Uncomment', 'uncomment', { enabled: editable, title: editable ? 'Uncomment the selected lines (Ctrl+/)' : undefined, onclick: () => ctx.act.daxComment(false) }),
          button('find', 'Find', 'find', { enabled: editable, title: editable ? 'Find in the DAX query (Ctrl+F)' : 'Find works in the DAX view', unavailable: editable ? undefined : 'Find works in the DAX view; TMDL is read-only here.', onclick: ctx.act.daxFind }),
          button('replace', 'Replace', 'replace', { enabled: editable, title: editable ? 'Find and replace in the DAX query' : 'Replace works in the DAX view', unavailable: editable ? undefined : 'Replace works in the DAX view; TMDL is read-only here.', onclick: ctx.act.daxReplace }),
          button('command-palette', 'Command palette', 'commandPalette', { enabled: true, title: 'Search commands (Alt+Q)', onclick: ctx.act.commandPalette }),
        ),
      )
      break
    }
  }
  return { id: 'home', label: 'Home', groups }
}

function newVisual(ctx: RibbonContext) {
  const types: [string, string][] = [['clusteredColumnChart', 'Clustered column chart'], ['clusteredBarChart', 'Clustered bar chart'], ['lineChart', 'Line chart'], ['areaChart', 'Area chart'], ['pieChart', 'Pie chart'], ['donutChart', 'Donut chart'], ['cardVisual', 'Card'], ['gauge', 'Gauge'], ['slicer', 'Slicer'], ['tableEx', 'Table'], ['pivotTable', 'Matrix']]
  return button('new-visual', 'New visual', 'newVisual', {
    enabled: ctx.hasReport && ctx.canEdit,
    title: 'New visual: add a visual to this page, then add fields in the Visualizations pane',
    unavailable: ctx.hasReport ? (ctx.readOnlyReason ?? 'New visual needs an editable document with a local model.') : 'Open a report first, then add visuals to its page.',
    menu: types.map(([visualType, label]): MenuItem => ({ label, enabled: ctx.hasReport && ctx.canEdit, unavailable: 'New visual needs an editable report page.', onclick: () => ctx.act.addVisual(visualType) })),
  })
}

function textBox(ctx: RibbonContext) {
  return button('text-box', 'Text box', 'textBox', {
    enabled: ctx.hasReport && ctx.canEdit,
    title: 'Text box: add a text box to this page',
    unavailable: ctx.hasReport ? 'Text box needs an editable document with a local model.' : 'Open a report first, then add a text box to its page.',
    onclick: () => ctx.act.addVisual('textbox'),
  })
}

const insertBlocker = (ctx: RibbonContext, what: string) =>
  ctx.hasReport && ctx.canEdit ? null : ctx.hasReport ? `${what} needs an editable document with a local model.` : `Open a report first, then insert ${what.toLowerCase()} on its page.`

function insertButtons(ctx: RibbonContext) {
  const blocker = insertBlocker(ctx, 'Buttons')
  const item = (label: string, spec: ReturnType<typeof buttonSpec>): MenuItem => ({
    label,
    enabled: blocker === null,
    unavailable: blocker ?? undefined,
    onclick: () => ctx.act.insertSpec(spec, label),
  })
  return button('buttons', 'Buttons', 'buttons', {
    enabled: blocker === null,
    title: blocker ?? 'Buttons: Back, page navigation, apply/clear slicers, or a blank button',
    unavailable: blocker ?? undefined,
    menu: [
      item('Back', buttonSpec({ kind: 'back' })),
      ...ctx.pages.map((pg) => item(`Go to ${pg.displayName}`, buttonSpec({ kind: 'page', pageName: pg.name, label: pg.displayName }))),
      item('Apply all slicers', buttonSpec({ kind: 'applyAllSlicers' })),
      item('Clear all slicers', buttonSpec({ kind: 'clearAllSlicers' })),
      item('Blank', buttonSpec({ kind: 'blank' })),
    ],
  })
}

function insertShapes(ctx: RibbonContext) {
  const blocker = insertBlocker(ctx, 'Shapes')
  return button('shapes', 'Shapes', 'shapes', {
    enabled: blocker === null,
    title: blocker ?? 'Shapes: insert a shape; format it in the Format pane',
    unavailable: blocker ?? undefined,
    menu: SHAPES.map((sh): MenuItem => ({
      label: sh.label,
      enabled: blocker === null,
      unavailable: blocker ?? undefined,
      onclick: () => ctx.act.insertSpec(shapeSpec(sh.id), sh.label),
    })),
  })
}

function insertImage(ctx: RibbonContext) {
  const blocker = insertBlocker(ctx, 'Image')
  return button('image', 'Image', 'image', {
    enabled: blocker === null,
    title: blocker ?? 'Image: pick an image file from disk and insert it on this page',
    unavailable: blocker ?? undefined,
    onclick: ctx.act.insertImage,
  })
}

function insertSparkline(ctx: RibbonContext) {
  const blocker = insertBlocker(ctx, 'Sparkline')
  return button('add-sparkline', 'Add', 'sparklines', {
    enabled: blocker === null,
    title: blocker ?? 'Add a sparkline: a small line chart without title or axes; add fields in the Visualizations pane',
    unavailable: blocker ?? undefined,
    onclick: () => ctx.act.insertSpec(sparklineSpec(), 'Sparkline'),
  })
}

function insertTab(ctx: RibbonContext): RibbonTab {
  return {
    id: 'insert',
    label: 'Insert',
    groups: [
      group('pages', 'Pages', button('new-page', 'New page', 'newPage', { enabled: ctx.hasReport && ctx.canEdit, title: 'New page: add a page to this report', unavailable: ctx.hasReport ? (ctx.readOnlyReason ?? 'New page needs an editable document with a local model.') : 'Open a report first, then add pages to it.', onclick: ctx.act.newPage })),
      group('visuals', 'Visuals', newVisual(ctx), off('more-visuals', 'More visuals', 'moreVisuals')),
      group(
        'ai-visuals',
        'AI visuals',
        off('key-influencers', 'Key influencers', 'keyInfluencers'),
        off('decomposition-tree', 'Decomposition tree', 'decompositionTree'),
        off('qna', 'Q&A', 'qna'),
        off('narrative', 'Narrative', 'narrative'),
      ),
      group('power-platform', 'Power Platform', off('paginated', 'Paginated report', 'paginated'), off('power-apps', 'Power Apps', 'powerApps'), off('power-automate', 'Power Automate', 'powerAutomate')),
      group('elements', 'Elements', textBox(ctx), insertButtons(ctx), insertShapes(ctx), insertImage(ctx)),
      group('sparklines', 'Sparklines', insertSparkline(ctx)),
    ],
  }
}

function modelingTab(ctx: RibbonContext): RibbonTab {
  return {
    id: 'modeling',
    label: 'Modeling',
    groups: [
      group('relationships', 'Relationships', manageRelationships(ctx)),
      group(
        'calculations',
        'Calculations',
        newMeasure(ctx),
        quickMeasure(ctx),
        newColumn(ctx),
        newTable(ctx),
        calcGroup(ctx),
      ),
      aiGroup(ctx, selectedMeasure(ctx)),
      group('parameters', 'Parameters', newParameter(ctx)),
      group('page-refresh', 'Page refresh', off('change-detection', 'Change detection', 'pageRefresh')),
      security(ctx),
      group(
        'qna',
        'Q&A',
        off('qna-setup', 'Q&A setup', 'qnaSetup'),
        stack('qna-stack', offSmall('language', 'Language', 'language'), offSmall('linguistic-schema', 'Linguistic schema', 'linguisticSchema')),
      ),
    ],
  }
}

function pageSize(ctx: RibbonContext) {
  const blocker = insertBlocker(ctx, 'Page size')
  return button('page-size', 'Page size', 'pageSize', {
    enabled: blocker === null,
    title: blocker ?? 'Page size: resize this page (visuals keep their positions)',
    unavailable: blocker ?? undefined,
    menu: PAGE_SIZES.map((ps): MenuItem => ({
      label: ps.label,
      enabled: blocker === null,
      unavailable: blocker ?? undefined,
      onclick: () => ctx.act.pageSize(ps.width, ps.height),
    })),
  })
}

function pageColor(ctx: RibbonContext, kind: 'background' | 'wallpaper') {
  const label = kind === 'background' ? 'Page background' : 'Wallpaper'
  const blocker = insertBlocker(ctx, label)
  return button(kind === 'background' ? 'page-background' : 'wallpaper', label, kind === 'background' ? 'pageBackground' : 'wallpaper', {
    enabled: blocker === null,
    title: blocker ?? (kind === 'background' ? 'Page background color of this page' : 'Wallpaper: the canvas color around this page'),
    unavailable: blocker ?? undefined,
    menu: PAGE_COLORS.map((c): MenuItem => ({
      label: c.label,
      enabled: blocker === null,
      unavailable: blocker ?? undefined,
      onclick: () => ctx.act.pageColor(kind, c.color),
    })),
  })
}

function designTab(ctx: RibbonContext): RibbonTab {
  return {
    id: 'design',
    label: 'Design',
    groups: [
      group(
        'themes',
        'Themes',
        { kind: 'themes', id: 'theme-gallery-view', theme: ctx.theme },
        off('theme-gallery', 'Theme gallery', 'themeGallery'),
        stack('theme-stack', offSmall('customize-theme', 'Customize theme', 'customizeTheme'), small('download-theme', 'Download theme', 'downloadTheme', { enabled: ctx.theme !== null, title: 'Download the current report theme as JSON', unavailable: 'Open a report with a theme first.', onclick: ctx.act.downloadTheme }), offSmall('import-theme', 'Import theme', 'importTheme')),
      ),
      group('customize-page', 'Customize page', pageSize(ctx), pageColor(ctx, 'background'), pageColor(ctx, 'wallpaper')),
      group(
        'design-help',
        'Help',
        button('theme-help', 'How to create a theme', 'help', {
          enabled: true,
          title: 'PowerBIN designs gallery: themes and page designs',
          onclick: () => ctx.act.openLink('/designs'),
        }),
      ),
    ],
  }
}

function viewTab(ctx: RibbonContext): RibbonTab {
  const { act } = ctx
  const mode = (m: ZoomMode, label: string): MenuItem => ({ label, checked: ctx.zoomMode === m, enabled: ctx.hasReport, unavailable: 'Open a report page first.', onclick: () => act.setZoomMode(m) })
  return {
    id: 'view',
    label: 'View',
    groups: [
      group(
        'scale',
        'Scale to fit',
        button('page-view', 'Page view', 'pageView', {
          enabled: ctx.hasReport,
          title: 'Page view: Fit to page, Fit to width, Actual size',
          menu: [mode('fitPage', 'Fit to page'), mode('fitWidth', 'Fit to width'), mode('actual', 'Actual size')],
        }),
      ),
      group(
        'mobile',
        'Mobile',
        button('mobile-layout', 'Mobile layout', 'mobileLayout', {
          enabled: ctx.hasReport,
          pressed: ctx.mobileLayout,
          title: 'Mobile layout: preview this page at phone width (420 px); click again for the full canvas',
          unavailable: 'Open a report page first.',
          onclick: ctx.act.toggleMobile,
        }),
      ),
      group(
        'page-options',
        'Page options',
        stack(
          'page-options-stack',
          small('gridlines', 'Gridlines', 'gridlines', { enabled: ctx.hasReport, pressed: ctx.gridlines, title: 'Show or hide canvas gridlines', unavailable: 'Open a report page first.', onclick: ctx.act.toggleGridlines }),
          small('snap-to-grid', 'Snap to grid', 'snapToGrid', { enabled: ctx.hasReport, pressed: ctx.snap, title: 'Snap moved/resized visuals to an 8 px grid', unavailable: 'Open a report page first.', onclick: ctx.act.toggleSnap }),
          small('lock-objects', 'Lock objects', 'lockObjects', { enabled: ctx.hasReport, pressed: ctx.lockObjects, title: 'Lock objects: visuals cannot be moved, resized or deleted until unlocked', unavailable: 'Open a report page first.', onclick: ctx.act.toggleLock }),
        ),
      ),
      group(
        'show-panes',
        'Show panes',
        button('pane-filters', 'Filters', 'filter', { enabled: ctx.hasReport, pressed: ctx.panes.filters, title: 'Show or hide the Filters pane', onclick: () => act.togglePane('filters') }),
        button('pane-bookmarks', 'Bookmarks', 'bookmarks', { enabled: ctx.hasReport, pressed: ctx.panes.bookmarks, title: 'Show or hide the Bookmarks pane', onclick: () => act.togglePane('bookmarks') }),
        button('pane-selection', 'Selection', 'selection', { enabled: ctx.hasReport, pressed: ctx.panes.selection, title: 'Show or hide the Selection pane', onclick: () => act.togglePane('selection') }),
        button('pane-performance', 'Performance analyzer', 'performance', {
          enabled: ctx.hasReport,
          pressed: ctx.panes.performance,
          title: 'Performance analyzer: page render timings and visual counts',
          unavailable: 'Open a report page first.',
          onclick: () => act.togglePane('performance'),
        }),
        button('pane-sync-slicers', 'Sync slicers', 'syncSlicers', {
          enabled: ctx.hasReport,
          pressed: ctx.panes.syncSlicers,
          title: 'Sync slicers: keep slicer selections in sync across pages',
          unavailable: 'Open a report page first.',
          onclick: () => act.togglePane('syncSlicers'),
        }),
      ),
      group(
        'dashcraft-canvas',
        'PowerBIN',
        button('pane-properties', 'Properties', 'settings', {
          enabled: ctx.hasDoc,
          pressed: ctx.panes.properties,
          title: 'PowerBIN: show the Properties pane (everything about the selected object: properties, DAX / M / JSON, source file)',
          onclick: () => act.togglePane('properties'),
        }),
        button('reset-default', 'Reset to default', 'undo', {
          enabled: ctx.hasReport && ctx.canReset,
          title: ctx.canReset
            ? 'Reset to default: the slicer selections saved in the report, no cross-filter, scroll positions reset'
            : 'Reset to default: the page already shows the report’s saved state',
          onclick: act.resetToDefault,
        }),
        button('canvas-outline', 'Outline', 'hierarchy', {
          enabled: ctx.hasReport,
          pressed: ctx.canvasMode === 'outline',
          title: 'PowerBIN: show the page as a table of visuals (position, fields, filters) instead of the canvas',
          onclick: () => act.setCanvasMode(ctx.canvasMode === 'outline' ? 'wireframe' : 'outline'),
        }),
      ),
    ],
  }
}

function optimizeTab(ctx: RibbonContext): RibbonTab {
  return {
    id: 'optimize',
    label: 'Optimize',
    groups: [
      group(
        'optimize-queries',
        'Queries',
        button('pause-visuals', 'Pause visuals', 'pause', {
          enabled: ctx.hasReport,
          pressed: ctx.paused,
          title: ctx.paused ? 'Visuals are paused: data/filter refreshes wait until Refresh visuals' : 'Pause visuals: hold data/filter refreshes until Refresh visuals',
          unavailable: 'Open a report first.',
          onclick: ctx.act.togglePause,
        }),
        button('refresh-visuals', 'Refresh visuals', 'refresh', { enabled: ctx.hasReport, title: 'Recompute all visuals now (also unpauses)', unavailable: 'Open a report first.', onclick: ctx.act.refreshVisuals }),
      ),
      group('optimize-report', 'Report', off('optimization-presets', 'Optimization presets', 'optimizationPresets')),
      group(
        'review',
        'Review',
        button('performance-analyzer', 'Performance analyzer', 'performance', {
          enabled: ctx.hasReport,
          pressed: ctx.panes.performance,
          title: 'Performance analyzer: page render timings and visual counts',
          unavailable: 'Open a report page first.',
          onclick: () => ctx.act.togglePane('performance'),
        }),
      ),
      group(
        'apply',
        'Apply',
        button('apply-all-slicers', 'Apply all slicers button', 'applySlicers', {
          enabled: ctx.hasReport && ctx.canEdit,
          title: 'Insert an Apply all slicers button on this page (slicers with Apply buttons wait for it)',
          unavailable: insertBlocker(ctx, 'Apply all slicers button') ?? undefined,
          onclick: () => ctx.act.insertSpec(buttonSpec({ kind: 'applyAllSlicers' }), 'Apply all slicers'),
        }),
      ),
    ],
  }
}

function helpTab(ctx: RibbonContext): RibbonTab {
  return {
    id: 'help',
    label: 'Help',
    groups: [
      group(
        'help',
        'Help',
        button('guided-learning', 'Guided learning', 'guidedLearning', { enabled: true, onclick: () => ctx.act.openLink('/visuals') }),
        button('documentation', 'Documentation', 'documentation', { enabled: true, title: 'PowerBIN documentation: Visuals catalog', onclick: () => ctx.act.openLink('/visuals') }),
        button('training-videos', 'Training videos', 'training', { enabled: true, onclick: () => ctx.act.openLink('/designs') }),
        button('support', 'Support', 'support', { enabled: true, onclick: () => ctx.act.openLink('https://github.com/ghozali25/PowerBIN/issues') }),
        button('about', 'About', 'about', { enabled: true, title: 'About PowerBIN: version, licenses, notices', onclick: ctx.act.about }),
      ),
      group('community', 'Community', button('blog', 'Blog', 'blog', { enabled: true, onclick: () => ctx.act.openLink('https://github.com/ghozali25/PowerBIN') }), button('community', 'Community', 'community', { enabled: true, onclick: () => ctx.act.openLink('https://github.com/ghozali25/PowerBIN/discussions') }), button('submit-idea', 'Submit an idea', 'idea', { enabled: true, onclick: () => ctx.act.openLink('https://github.com/ghozali25/PowerBIN/issues/new') })),
    ],
  }
}

/** Measure tools → Home table: a list of the tables that can hold the measure (read-only without a local model). */
function homeTable(ctx: RibbonContext, m: MeasureDto, t: TableDto) {
  if (!ctx.hasBackend || !ctx.localModel) return field('home-table', 'Home table', t.name, { icon: 'table', width: 170 })
  return field('home-table', 'Home table', t.name, {
    icon: 'table',
    width: 170,
    title: `Home table of ${m.name}: the table it is listed under`,
    options: homeTableOptions(ctx.tables, t.name),
    onchange: (table) => {
      if (table !== t.name) ctx.act.moveMeasure(m, table)
    },
  })
}

const DYNAMIC_REASON = 'The format is dynamic: its format string expression decides (formula bar → Format)'

/**
 * Measure tools / Column tools → Formatting, as in Desktop: the Format list, then Currency, %,
 * the thousands separator, the decimal buttons and Decimal places (`reason`: why it is read-only).
 */
function formatControls(ctx: RibbonContext, target: FormatTarget, state: FormatState, reason: string | undefined): RibbonControl[] {
  const c = state.controls
  if (reason !== undefined) return [field('format', 'Format', state.formatString ?? 'General', { width: 140, title: reason })]
  const apply = (change: FormatChange) => ctx.act.applyFormat(target, change)
  const spec = (s: ReturnType<typeof setCurrency>) => apply(s ? { spec: s } : null)
  const dynamic = state.owner.kind === 'measure' && state.owner.dynamic
  const why = (applies: boolean, what: string) => (dynamic ? DYNAMIC_REASON : applies ? undefined : `${what} applies to number formats (the format is ${KIND_LABELS[c.kind]})`)
  const numbers = state.owner.kind === 'measure' || ['int64', 'double', 'decimal'].includes(state.owner.dataType)
  const currencyReason = dynamic ? DYNAMIC_REASON : numbers ? undefined : 'Currency formats apply to number columns'
  const current = c.kind === 'currency' ? (c.currency ?? 'en-US') : null
  const currencies = currencyOptions(ctx.formatCatalog, current)
  const currencyMenuReason = currencyReason ?? (currencies.length === 0 ? 'Currencies are still loading; try again in a moment.' : undefined)
  const currency = small('format-currency', 'Currency', 'currency', {
    enabled: currencyMenuReason === undefined,
    title: currencyMenuReason ?? 'Currency format: choose the currency',
    unavailable: currencyMenuReason,
    menu: currencies.length > 0 ? currencies.map((o): MenuItem => ({ label: o.label, checked: o.value === current, onclick: () => spec(setCurrency(c, o.value)) })) : undefined,
  })
  const percentReason = why(percentApplies(c), 'Percentage')
  const percent = small('format-percent', 'Percentage', 'percent', { enabled: percentReason === undefined, pressed: c.kind === 'percentage', title: percentReason ?? 'Percentage format (again: a decimal number)', onclick: () => spec(togglePercent(c)) })
  const thousandsReason = why(thousandsApplies(c), 'The thousands separator')
  const thousands = small('format-thousands', 'Thousands separator', 'thousands', { enabled: thousandsReason === undefined, pressed: c.thousands, title: thousandsReason ?? 'Thousands separator on or off', onclick: () => spec(setThousands(c, !c.thousands)) })
  const decimalsReason = why(decimalsApply(c), 'Decimal places')
  const more = small('format-decimals-up', 'Increase decimals', 'decimalsUp', { enabled: decimalsReason === undefined, title: decimalsReason ?? `One more decimal place (up to ${MAX_DECIMALS})`, onclick: () => spec(stepDecimals(c, 1)) })
  const fewer = small('format-decimals-down', 'Decrease decimals', 'decimalsDown', { enabled: decimalsReason === undefined, title: decimalsReason ?? 'One decimal place fewer', onclick: () => spec(stepDecimals(c, -1)) })
  const shown = decimalsValue(c) || 'Auto'
  const places =
    decimalsReason === undefined
      ? field('decimal-places', 'Decimal places', shown, { width: 50, title: `Decimal places (0 to ${MAX_DECIMALS}): Enter applies`, oncommit: (v) => apply(formatChange(state, 'decimals', v, ctx.formatCatalog)) })
      : field('decimal-places', 'Decimal places', dynamic ? '' : shown, { width: 50, title: decimalsReason })
  return [
    field('format', 'Format', formatValue(state.owner, c), { width: 140, title: 'Format: Desktop\'s presets (a custom format string: Properties pane)', options: formatOptions(state.owner, c), onchange: (v) => apply(formatChange(state, 'kind', v, ctx.formatCatalog)) }),
    row('format-number', currency, percent, thousands, more, fewer),
    places,
  ]
}

function measureTools(ctx: RibbonContext, m: MeasureDto, t: TableDto): RibbonTab {
  const state: FormatState = { owner: { kind: 'measure', dynamic: m.formatStringDefinition != null }, controls: m.format, formatString: m.formatString }
  const reason = ctx.readOnlyReason ?? (!ctx.hasBackend || !ctx.localModel ? READ_ONLY : undefined)
  return {
    id: 'measure-tools',
    label: 'Measure tools',
    contextual: true,
    groups: [
      group('structure', 'Structure', reason === undefined
        ? field('name', 'Name', m.name, { icon: 'tag', width: 170, title: 'Name: Enter applies a new name (DAX and report fields follow), Esc restores it', oncommit: (v) => ctx.act.rename(m.id, m.name, v) })
        : field('name', 'Name', m.name, { icon: 'tag', width: 170, title: reason }), homeTable(ctx, m, t)),
      group('formatting', 'Formatting', ...formatControls(ctx, { kind: 'measure', measure: m }, state, reason), field('display-folder', 'Display folder', m.displayFolder ?? '', { width: 150, title: reason ?? 'Display folder (edit it in the Properties pane)' })),
      group('calculations', 'Calculations', newMeasure(ctx, t), quickMeasure(ctx)),
      group(
        'dashcraft-kpi',
        'PowerBIN',
        button('kpi', 'KPI', 'kpi', {
          enabled: reason === undefined,
          pressed: m.hasKpi,
          title: reason ?? `${m.hasKpi ? 'Edit' : 'Add'} the KPI of ${m.name}: a target, a status with thresholds and graphic, a trend (Desktop has no KPI editor)`,
          onclick: () => ctx.act.openKpi(m),
        }),
      ),
      group(
        'ai',
        'AI',
        button('ai-explain', 'Explain with AI', 'ai', {
          enabled: ctx.ai.ready && ctx.localModel,
          title: ctx.ai.ready ? (ctx.localModel ? `Explain ${m.name} with AI` : 'Needs a document with a local model') : (ctx.ai.reason ?? undefined),
          onclick: () => ctx.act.explainMeasure(m, t),
        }),
      ),
    ],
  }
}

const READ_ONLY = 'This document cannot be edited: it has no local model.'

/** The grid column of the Table view, or the Data pane's column, for Column tools. */
interface ColumnInfo {
  name: string
  dataType: string
  formatString: string | null
  derived?: boolean
}

/**
 * Column tools: Name, Data type, Format, Summarization, Data category and Sort by column edit
 * `model` (the model column; `null` for a session-only derived column, read-only) as one undo
 * step each; Data groups opens the Groups dialog.
 */
function columnTools(ctx: RibbonContext, c: ColumnInfo, model: ColumnDto | null, table: TableDto | null): RibbonTab {
  const editable = ctx.canEdit && model !== null && model.kind !== 'rowNumber'
  const reason = model === null ? (dataTypeBlocker({ kind: 'derived' }) ?? undefined) : !ctx.canEdit ? (ctx.readOnlyReason ?? READ_ONLY) : undefined
  const edit = (f: ColumnToolsField) => (value: string) => {
    if (model) ctx.act.editColumn(model, f, value)
  }
  const typeBlocker = model ? dataTypeBlocker(model) : dataTypeBlocker({ kind: 'derived' })
  const name =
    editable && model
      ? field('name', 'Name', model.name, { icon: 'tag', width: 160, title: 'Name: Enter applies a new name (DAX and report fields follow), Esc restores it', oncommit: (v) => ctx.act.rename(model.id, model.name, v) })
      : field('name', 'Name', c.name, { icon: 'tag', width: 160, title: reason })
  const dataType =
    editable && model && typeBlocker === null
      ? field('data-type', 'Data type', model.dataType, {
          width: 160,
          title: model.kind === 'data' ? "Data type: the loaded values are converted; a value that does not convert refuses the change" : 'Data type: the column is computed again',
          options: withCurrent(DATA_TYPES, model.dataType),
          onchange: edit('dataType'),
        })
      : field('data-type', 'Data type', dataTypeLabel(c.dataType), { width: 160, title: typeBlocker ?? reason })
  const format =
    editable && model
      ? formatControls(ctx, { kind: 'column', column: model }, { owner: { kind: 'column', dataType: model.dataType }, controls: model.format, formatString: model.formatString }, undefined)
      : [field('format', 'Format', c.formatString ?? 'General', { width: 140, title: reason })]
  const summarizeBy = summarizeByValue(model?.summarizeBy)
  const summarization =
    editable && model
      ? field('summarization', 'Summarization', summarizeBy, { width: 120, options: withCurrent(SUMMARIZE_BY, summarizeBy), onchange: edit('summarizeBy') })
      : field('summarization', 'Summarization', SUMMARIZE_BY.find((o) => o.value === summarizeBy)?.label ?? 'Default', { width: 120, title: reason })
  const category = dataCategoryValue(model?.dataCategory)
  const dataCategory =
    editable && model
      ? field('data-category', 'Data category', category, { width: 120, options: withCurrent(DATA_CATEGORIES, category), onchange: edit('dataCategory') })
      : field('data-category', 'Data category', model?.dataCategory ?? 'Uncategorized', { width: 120, title: reason })
  const sortBy =
    editable && model && table
      ? button('sort-by-column', 'Sort by column', 'sortByColumn', {
          enabled: true,
          title: model.sortByColumn ? `Sorted by ${model.sortByColumn}: choose the column whose values order this one` : 'Choose the column whose values order this one',
          menu: sortByChoices(table, model).map((o): MenuItem => ({ label: o.label, checked: o.checked, onclick: () => edit('sortByColumn')(o.value) })),
        })
      : button('sort-by-column', 'Sort by column', 'sortByColumn', { title: reason ?? 'Not available for this column' })
  const groups: RibbonGroup[] = [
    group('structure', 'Structure', name, dataType),
    group('formatting', 'Formatting', ...format),
    group('properties', 'Properties', summarization, dataCategory),
    group('sort', 'Sort', sortBy),
    group('groups', 'Groups', dataGroups(ctx, model && table ? { table, column: model } : null)),
    group('relationships', 'Relationships', manageRelationships(ctx)),
    group('calculations', 'Calculations', newColumn(ctx)),
  ]
  if (ctx.view === 'table') {
    const text = c.dataType === 'string' && !c.derived
    groups.push(
      group(
        'dashcraft-analyze',
        'PowerBIN',
        button('column-stats', 'Column statistics', 'stats', { enabled: true, title: 'Rows, blanks, distinct values, min and max of this column', onclick: () => ctx.act.columnStats(c.name) }),
        button('parse-people', 'Parse people field', 'people', {
          enabled: text && ctx.hasBackend,
          title: text ? 'Add a session-only "(parsed)" column with the people as First Last; …' : 'Needs a text column',
          onclick: () => ctx.act.parsePeople(c.name),
        }),
      ),
    )
  }
  return { id: 'column-tools', label: 'Column tools', contextual: true, groups }
}

function tableTools(ctx: RibbonContext, t: TableDto): RibbonTab {
  const groups: RibbonGroup[] = [
    group(
      'structure',
      'Structure',
      ctx.canEdit && t.kind !== 'remote'
        ? field('name', 'Name', t.name, { icon: 'tag', width: 170, title: 'Name: Enter applies a new name (DAX, M and report fields follow), Esc restores it', oncommit: (v) => ctx.act.rename(t.id, t.name, v) })
        : field('name', 'Name', t.name, { icon: 'tag', width: 170, title: ctx.canEdit ? 'A remote table cannot be renamed offline' : READ_ONLY }),
    ),
    group('calendars', 'Calendars', markDateTable(ctx, t)),
    group('relationships', 'Relationships', manageRelationships(ctx)),
    group('calculations', 'Calculations', newMeasure(ctx, t), quickMeasure(ctx), newColumn(ctx, t), newTable(ctx)),
  ]
  const fp = ctx.fieldParameter
  if (fp && fp.tableId === t.id) {
    groups.push(
      group(
        'field-parameter',
        'Field parameter',
        button('edit-field-parameter', 'Edit fields', 'newParameter', {
          enabled: ctx.canEdit,
          title: ctx.canEdit ? `Change the fields, order and display names of '${fp.name}'` : READ_ONLY,
          onclick: () => ctx.act.editFieldParameter(fp.tableId),
        }),
      ),
    )
  }
  if (ctx.view === 'table') {
    const remote = t.kind === 'remote'
    groups.push(
      group(
        'dashcraft-data',
        'PowerBIN',
        button('refresh-table', 'Refresh table', 'refresh', {
          enabled: !remote && ctx.canRefresh && !ctx.refreshing && !ctx.readOnlyReason,
          title: ctx.readOnlyReason ?? 'Refresh this table and what depends on it (offline)',
          unavailable: ctx.readOnlyReason ?? undefined,
          onclick: () => ctx.act.refreshTable(t.name),
        }),
        button('load-csv', 'Load CSV…', 'csv', {
          enabled: ctx.tableCanLoadCsv && ctx.hasBackend && !ctx.refreshing && !ctx.readOnlyReason,
          title: ctx.readOnlyReason ?? (ctx.tableCanLoadCsv ? "Replace this table's data with a local CSV" : 'Calculated tables cannot load a CSV'),
          unavailable: ctx.readOnlyReason ?? undefined,
          onclick: () => ctx.act.loadCsv(t.name),
        }),
        stack(
          'table-mode',
          small('mode-rows', 'Rows', 'data', { enabled: true, pressed: ctx.tableMode === 'grid', title: 'Show the rows (data grid)', onclick: () => ctx.act.setTableMode('grid') }),
          small('mode-schema', 'Schema', 'column', { enabled: true, pressed: ctx.tableMode === 'schema', title: 'Show the columns: type, kind, source, format', onclick: () => ctx.act.setTableMode('schema') }),
        ),
      ),
    )
  }
  return { id: 'table-tools', label: 'Table tools', contextual: true, groups }
}

/** The ribbon tabs for the current view and selection (File is rendered by the ribbon). */
export function buildRibbon(ctx: RibbonContext): RibbonTab[] {
  const tabs: RibbonTab[] = [homeTab(ctx)]
  if (ctx.view === 'report') tabs.push(insertTab(ctx), modelingTab(ctx), designTab(ctx), viewTab(ctx), optimizeTab(ctx))
  tabs.push(helpTab(ctx))
  const sel = ctx.selection
  if (ctx.view === 'report' && sel) {
    if (sel.kind === 'measure') tabs.push(measureTools(ctx, sel.measure, sel.table))
    else if (sel.kind === 'column') tabs.push(columnTools(ctx, sel.column, sel.column, sel.table))
    else tabs.push(tableTools(ctx, sel.table))
  }
  if (ctx.view === 'table' && ctx.table) {
    tabs.push(tableTools(ctx, ctx.table))
    if (ctx.column) {
      const model = ctx.column.derived ? null : (ctx.table.columns.find((c) => c.name === ctx.column?.name) ?? null)
      tabs.push(columnTools(ctx, ctx.column, model, ctx.table))
    }
  }
  return tabs
}
