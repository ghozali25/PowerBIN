<script lang="ts">
  import { onMount, tick, untrack } from 'svelte'
  import type { ExplainTarget } from './components/ai/ExplainPane.svelte'
  import CsvDialog from './components/CsvDialog.svelte'
  import GetDataDialog from './components/GetDataDialog.svelte'
  import Modal from './components/Modal.svelte'
  import DeleteDialog from './components/DeleteDialog.svelte'
  import DiagnosticsPanel from './components/DiagnosticsPanel.svelte'
  import DropOverlay from './components/DropOverlay.svelte'
  import Icon from './components/Icon.svelte'
  import PowerQueryDialog from './components/PowerQueryDialog.svelte'
  import PropertiesPane, { type CalcGroupPropertyEdit, type CalcItemField, type FormatPropertyEdit, type MultiPropertyEdit, type PropertyEdit, type SynonymsPropertyEdit } from './components/PropertiesPane.svelte'
  import { synonymFields, synonymsMessage, synonymsParams, type SynonymField, type SynonymObject } from './lib/synonyms'
  import RefreshPanel from './components/RefreshPanel.svelte'
  import RelationshipsDialog from './components/RelationshipsDialog.svelte'
  import DateTableDialog from './components/DateTableDialog.svelte'
  import EnterDataDialog from './components/EnterDataDialog.svelte'
  import GroupDialog from './components/GroupDialog.svelte'
  import FieldParameterDialog from './components/FieldParameterDialog.svelte'
  import NumericRangeDialog from './components/NumericRangeDialog.svelte'
  import KpiDialog from './components/KpiDialog.svelte'
  import Toasts, { type Toast } from './components/Toasts.svelte'
  import ViewAsDialog from './components/ViewAsDialog.svelte'
  import ManageRolesDialog from './components/ManageRolesDialog.svelte'
  import PerspectivesDialog from './components/PerspectivesDialog.svelte'
  import TranslationsDialog from './components/TranslationsDialog.svelte'
  import DataPane, { fieldKey, type DataTarget } from './components/panes/DataPane.svelte'
  import ModelExplorer from './components/panes/ModelExplorer.svelte'
  import BookmarksPane from './components/panes/BookmarksPane.svelte'
  import FiltersPane from './components/panes/FiltersPane.svelte'
  import SelectionPane from './components/panes/SelectionPane.svelte'
  import VisualizationsPane, { type SelectedModelField } from './components/panes/VisualizationsPane.svelte'
  import Backstage, { type BackstageSection } from './components/shell/Backstage.svelte'
  import FormulaBar from './components/shell/FormulaBar.svelte'
  import PageTabs from './components/shell/PageTabs.svelte'
  import Pane from './components/shell/Pane.svelte'
  import Ribbon from './components/shell/Ribbon.svelte'
  import Menu from './components/shell/Menu.svelte'
  import StatusBar, { type DataStatus, type StatusZoom } from './components/shell/StatusBar.svelte'
  import TitleBar, { type QatAction, type SearchItem } from './components/shell/TitleBar.svelte'
  import ViewRail from './components/shell/ViewRail.svelte'
  import DaxQueryView, { newTab, type DaxTab } from './components/views/DaxQueryView.svelte'
  import ModelView from './components/views/ModelView.svelte'
  import ReportView from './components/views/ReportView.svelte'
  import DashboardView from './components/views/DashboardView.svelte'
  import TableView, { type TableInfo } from './components/views/TableView.svelte'
  import TmdlView from './components/views/TmdlView.svelte'
  import * as ai from './lib/ai'
  import * as backend from './lib/backend'
  import { AutosaveGate, ReadingStateTracker, TrailingRunner, documentIdentity, partialSaveWarning, warnBeforeUnload, documentTitle, flushSaveRequest, lastIdentityForBoot, newDraftSessionToken, parseTitleRegistry, saveStateLabel, draftSlotForDocument, parseDraftRegistry, readingStateSignature, restorePathForBoot, reusableDraftDir, selectionSignature, slotForShow, titleForDocument, upsertDraftSlot, withDocumentTitle, type DraftSlot } from './lib/autosave'
  import { appendPqSteps, clearPqSteps, migratePqSteps, removePqSteps, renamePqSteps } from './lib/powerQuery'
  import { editModeUrl, isEditModeSearch, publishedSlugFor, type PublishedLink } from './lib/publish'
  import { viewExportOptions } from './lib/exportOptions'
  import { dashboardSlug, detachDashboardSlug, exportServerFile, isWeb, newDraftDir, publishDashboard, reattachDashboardSlug, renameDashboard, setEditMode } from './lib/web'
  import { detachSnapshot, detachedAppUrl, isSameShownDocument, restoredPublishedUrl, shouldDetachPublished, type PublishedDetachSnapshot } from './lib/publishedContext'
  import { swalInfo, swalPrompt, swalToast } from './lib/swal'
  import type {
    BlobMapDto,
    BookmarkOut,
    CanvasAction,
    ColumnDto,
    CsvLoad,
    DocumentHistory,
    Edit,
    FilterSpec,
    HierarchyDto,
    MeasureDto,
    MeasureValue,
    ObjectDetailsDto,
    PageDto,
    RecentFileDto,
    RefreshSource,
    RenderedPage,
    SecurityRoles,
    TableDto,
    TableStatus,
    TmdlViewDto,
    ViewAsResult,
  } from './lib/backend'
  import { applyProgress, applyReport, dismissRecoveryNote, newRun, openLoadAction, openLoadSource, projectDirOf, runProgress, stopRun, visibleRecoveryNote, type RefreshRun } from './lib/data'
  import * as editing from './lib/editing'
  import * as modeling from './lib/modeling'
  import * as enterData from './lib/enterData'
  import * as tableview from './lib/tableview'
  import * as groups from './lib/groups'
  import * as calcGroups from './lib/calcGroups'
  import * as fieldParameters from './lib/fieldParameters'
  import * as whatIf from './lib/whatIf'
  import { columnDeleteBlocker, relationshipName, type DeleteKind, type DeletionCheck } from './lib/deletion'
  import { debounce, mergeProblems, subscribeVisualProblems, toProblems, visualProblemsSnapshot, type Problem } from './lib/problems'
  import { securedTree } from './lib/ols'
  import { perspectiveTree, viewAsLabel } from './lib/perspectives'
  import { viewTranslations } from './lib/translations'
  import * as formats from './lib/formatString'
  import { anyDataLoaded, cleanFileName, cleanPathForDisplay, displayDocName, formatTimestamp, plural } from './lib/format'
  import { daxColumnRef, daxTableRef, findHierarchy, ownerTables, type LoadedDocument, type SelectedId } from './lib/model'
  import { ops, type AiPreviewParams, type AiStatusOut, type CalcGroupOut, type CreateWhatIfParams, type CultureEditOut, type DateTableValidationOut, type EnterDataOut, type DependentOut, type DiagramOperation, type FieldParameterFieldParam, type FieldParameterOut, type GroupGetOut, type KpiGetOut, type KpiSetParams, type ModelCulturesOut, type ModelDiagramOut, type ModelSynonymsOut, type PerspectiveEditOut, type PerspectiveOut, type RelationshipEditParam, type RoleEditOut } from './lib/ops'
  import { buildRibbon, type FormatTarget, type RibbonSelection } from './lib/ribbon'
  import { adoptStyleScope, clearStyleHistory, convertPage, getStyleScope, migrateStyleScope, onStyleHistoryChange, redoStyleChange, setStyleScope, styleHistoryState, undoStyleChange } from './lib/animated'
  import { uniqueMeasureName, type QuickMeasure } from './lib/quickMeasure'
  import { imageSpec, type InsertSpec } from './lib/insertVisual'
  import { GALLERY } from './lib/visuals'
  import { LatestWins, canvasRenderIsCurrent, canvasStateKey, dataLoadState, defaultWellForField, deleteVisualKey, fallbackWellSpecs, filterStateKey, idByName, nextVisualPlacement, parseViewRestore, resolveViewRestore, shouldClearCanvasState, viewRestoreStorageKey } from './lib/canvasEdit'
  import { centreSurface, restoreHeading } from './lib/boot'
  import { autosaveErrorMessage, sanitizeMessage } from './lib/errors'
  import { DEFAULT_ZOOM_CHOICE, paneResetKey, tabButtons, zoomChoiceForDocument, zoomStorageKey, type MenuItem, type ViewId, type ZoomMode } from './lib/shell'
  import { pagePositionLabel, readingNeighbour, readingPage, readingPages } from './lib/dashboard'
  import { ToastGate } from './lib/paint'
  import { parseColumnRef, type FilterSetPayload } from './lib/filterEditor'

  // ---------------------------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------------------------

  // DTOs are replaced wholesale, never mutated: no deep reactivity needed.
  let doc = $state.raw<LoadedDocument | null>(null)
  /** The reload restore (backend workspace, startup path, saved draft)
   * has not decided yet. True from the first frame: painting the
   * welcome card while it runs flashed "Open a Power BI file" on every
   * reload before the restored document replaced it. */
  let restoring = $state(true)
  let activeView = $state<ViewId>('report')
  let selected = $state<SelectedId>(null)
  let lastTableId = $state<number | null>(null)
  let details = $state.raw<ObjectDetailsDto | null>(null)
  let detailsLoading = $state(false)
  let detailsError = $state<string | null>(null)
  let busy = $state(false)
  let busyLabel = $state('')
  let dragActive = $state(false)
  let diagnosticsOpen = $state(false)
  let diagnosticsTab = $state<'diagnostics' | 'problems' | 'detection'>('diagnostics')
  /** The linter's findings on the document as edited (`doc.lint` after each edit); `null` until it ran. */
  let problems = $state.raw<Problem[] | null>(null)
  /** Fallback diagnostics reported by mounted visuals (non-geo list,
   * SVG map, empty card…): merged into Problems beside the lint
   * findings, which alone never saw a silent fallback. */
  let visualProblems = $state.raw<Problem[]>([])
  $effect(() => subscribeVisualProblems(() => { visualProblems = visualProblemsSnapshot() }))
  const allProblems = $derived(
    problems === null && visualProblems.length === 0
      ? null
      : mergeProblems(problems ?? [], visualProblems),
  )
  let linting = $state(false)
  /** A burst of edits (typing in the formula bar, undo after undo) lints once. */
  const LINT_DELAY_MS = 400
  let version = $state('')
  let status = $state<{ message: string; isError: boolean }>({ message: 'Ready', isError: false })
  let toasts = $state<Toast[]>([])

  // Shell: ribbon, backstage (File), panes.
  let ribbonTab = $state('home')
  let ribbonCollapsed = $state(false)
  let backstage = $state<BackstageSection | null>(null)
  // Published /d/<slug>: view mode by default (portfolio visitors cannot
  // edit); explicit Edit enables the editor and auto-saves to the server.
  // Mutable: opening your own file from a published editor (the
  // read-only sample included) detaches to /app instead of inheriting
  // the slug's workspace, title, auto-save target and read-only state.
  const initialSlug = dashboardSlug()
  let publishedSlug = $state<string | null>(initialSlug)
  /** Server path of the published document itself, once fetched. */
  let publishedPath = $state<string | null>(null)
  /** Per-page-load token scoping bare-name document identities: docIds
   * repeat after a server restart, so `session:d1` alone let a fresh
   * blank report inherit the previous blank's draft slot, folder,
   * view restore and styles (reload resurrected its pages). */
  const draftSessionToken = newDraftSessionToken()
  /** Draft-slot identity of a document summary (token-scoped). */
  function identityOf(summary: { path: string; docId: string }): string {
    return documentIdentity({ publishedSlug, path: summary.path, docId: summary.docId, sessionToken: draftSessionToken })
  }
  /** Style/Power-Query scope of a document: slug, else its cleaned
   * path, else its session identity — never the shared bare name. */
  function scopeOf(summary: { path: string; docId: string }): string {
    if (publishedSlug) return publishedSlug
    return /[/\\]/.test(summary.path) ? cleanPathForDisplay(summary.path) : identityOf(summary)
  }
  /** Power Query steps scope: the document identity itself, never the
   * display path. `cleanPathForDisplay` strips the server's storage
   * stamps, so every materialised draft cleaned to
   * `…/drafts/Draft/Report.pbip` and two uploads of one file name to
   * one path: a table's Applied Steps leaked into every other
   * document with a table of that name. */
  function pqScopeOf(summary: { path: string; docId: string }): string {
    return identityOf(summary)
  }
  /** Registry title of the published dashboard (rename target; slug stays). */
  let publishedTitle = $state<string | null>(null)
  /** Title renamed before publishing: shown in the title bar and
   * offered as the Publish title (it used to be discarded). */
  let pendingTitle = $state<string | null>(null)
  /** Dashboard this tab published the open document as, when the user
   * stayed on this page instead of opening /d/<slug>: without it the
   * new link was forgotten and Publish offered the form again (the
   * same slug then failed as taken). Guarded per document by
   * `publishedSlugFor`, so another document never inherits the link. */
  let publishedLink = $state<PublishedLink | null>(null)
  let publishing = $state(false)
  const currentPublishedSlug = $derived(
    publishedSlugFor(publishedLink, doc?.summary ?? null, publishedSlug),
  )
  let viewMode = $state(initialSlug !== null && !isEditModeSearch(location.search))
  // ?edit=1 lands straight in the editor: tell the server too, or every
  // mutating op is refused as "view mode" until Edit is clicked again.
  setEditMode(initialSlug !== null && isEditModeSearch(location.search))
  /** The bundled sample is truly read-only in Edit: no edits, save, publish or rename. */
  const isSample = $derived(publishedSlug === 'acme-outfitters')
  /** A detach plus the title/link state it cleared, for rollback. */
  type DetachRollback = PublishedDetachSnapshot & {
    pendingTitle: string | null
    publishedLink: PublishedLink | null
  }
  /** Leave the published context: own files run in the default
   * workspace under their own title, at /app. Returns the snapshot
   * the caller rolls back with when the open/new it detached for
   * fails, so the published document still on screen keeps its
   * slug, title, mode and (for the sample) read-only state. */
  function detachPublished(): DetachRollback | null {
    const snapshot = detachSnapshot({
      slug: publishedSlug,
      path: publishedPath,
      title: publishedTitle,
      viewMode,
      href: location.href,
    })
    if (!snapshot) return null
    const rollback: DetachRollback = { ...snapshot, pendingTitle, publishedLink }
    publishedSlug = null
    publishedPath = null
    publishedTitle = null
    pendingTitle = null
    publishedLink = null
    viewMode = false
    detachDashboardSlug()
    window.history.replaceState(null, '', detachedAppUrl(location.href))
    return rollback
  }
  /** Undo a detach whose open/new failed (a newer context wins). */
  function rollbackPublished(rollback: DetachRollback | null) {
    if (!rollback || publishedSlug !== null) return
    publishedSlug = rollback.slug
    publishedPath = rollback.path
    publishedTitle = rollback.title
    pendingTitle = rollback.pendingTitle
    publishedLink = rollback.publishedLink
    viewMode = rollback.viewMode
    window.history.replaceState(null, '', restoredPublishedUrl(rollback))
    reattachDashboardSlug()
    setEditMode(!rollback.viewMode)
  }
  /** Detach before opening anything but the published document itself. */
  async function detachForOpen(path: string): Promise<DetachRollback | null> {
    if (!publishedSlug) return null
    if (!publishedPath) {
      try {
        const info = (await (await fetch(`/api/dashboards/${publishedSlug}`)).json()) as {
          data?: { path?: string; title?: string }
        }
        publishedPath = info.data?.path ?? null
        if (info.data?.title) publishedTitle = info.data.title
      } catch {
        // Unknown published path: detach, the safe side.
      }
    }
    return shouldDetachPublished({ publishedSlug, publishedPath, openingPath: path })
      ? detachPublished()
      : null
  }
  if (initialSlug) {
    busy = true
    busyLabel = 'Loading dashboard…'
  }
  function setViewMode(on: boolean) {
    viewMode = on
    setEditMode(!on && publishedSlug !== null)
    // Keep the address in sync: Edit is ?edit=1, view has no edit
    // param. Without this a reload after Edit reopened view mode
    // (and Back to view from ?edit=1 reopened the editor).
    if (publishedSlug) window.history.replaceState(null, '', editModeUrl(location.href, !on))
    // View mode is the report surface: leaving TMDL/Model/DAX active here
    // showed a blank canvas with no rail to get back.
    activeView = 'report'
    if (on && report && page?.hidden) pageId = readingPage(report.pages, null, report.startPage)?.id ?? null
    // No reload on Back to view: reopening + refreshing blanked the canvas
    // for seconds. The same document is shown; a pending auto-save still
    // fires, and the read-only sample cannot be dirty.
  }
  // The registry title (not the file name) heads the published dashboard.
  $effect(() => {
    const slug = publishedSlug
    if (!slug) return
    void fetch(`/api/dashboards/${slug}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((info: { data?: { title?: string; path?: string } } | null) => {
        if (publishedSlug !== slug) return
        if (info?.data?.title) publishedTitle = info.data.title
        if (info?.data?.path) publishedPath = info.data.path
      })
      .catch(() => {})
  })
  let recent = $state.raw<RecentFileDto[]>([])
  let gridlines = $state(false)
  // Ribbon wave state: clipboard visual, format painter, view toggles, pause,
  // and the performance analyzer's render log.
  let clipboardVisual = $state<{ report: string; page: string; visual: string; label: string; cut: boolean } | null>(null)
  let formatPainterSource = $state<{ page: string; visual: string; label: string } | null>(null)
  let snapToGrid = $state(false)
  let lockObjects = $state(false)
  let mobileLayout = $state(false)
  let visualsPaused = $state(false)
  let pausedDataVersion = $state(0)
  let renderLog = $state<{ page: string; ms: number; visuals: number; at: string }[]>([])
  let renderStartedAt = 0
  let panes = $state({ filters: true, bookmarks: false, selection: false, properties: false, performance: false, syncSlicers: false })
  let collapsed = $state({ filters: false, viz: false, data: false, bookmarks: false, selection: false, properties: false, explain: false, performance: false, syncSlicers: false })

  // Data session: table statuses, a version bumped on every data change, the refresh run.
  let statuses = $state.raw<TableStatus[]>([])
  /** The first table-status answer for this document has landed: until
   * then the data status is unknown, never "No data loaded". */
  let statusesKnown = $state(false)
  let dataVersion = $state(0)
  let run = $state.raw<RefreshRun | null>(null)
  let refreshPanelOpen = $state(false)
  let blobMap = $state.raw<BlobMapDto | null>(null)
  let csvTarget = $state<{ table: string; reason: string | null } | null>(null)
  let getDataDialog = $state<{ initial: 'file' | 'url' } | null>(null)
  // The data shown comes from the PBIP local data cache (`.pbi/cache.abf`), loaded on open.
  let cacheNote = $state<{ asOf: string | null } | null>(null)
  // Old PBIP recovery: tables whose source cannot run here, with rows
  // only in the local cache (migrate) or nowhere (missing). Dismissed
  // per document and exact note (see recoveryDismissKey): another
  // document shows its own note, and a changed note (cache lost, a
  // table newly unrunnable) shows again instead of staying hidden.
  let recoveryDismissed = $state.raw<ReadonlySet<string>>(new Set())
  const recoveryNote = $derived(doc ? visibleRecoveryNote(doc.summary, recoveryDismissed) : null)
  // A template (PBIT) with parameters was refreshed on open with the values saved in it.
  let templateNote = $state(false)

  // Report view.
  let reportId = $state<number | null>(null)
  let pageId = $state<number | null>(null)
  let selectedVisualId = $state<number | null>(null)
  // Actual size (100%) until a document with a saved zoom choice is
  // shown (showDocument applies it); never fit-to-page by default.
  let zoomMode = $state<ZoomMode>(DEFAULT_ZOOM_CHOICE.mode)
  let zoomPercent = $state(DEFAULT_ZOOM_CHOICE.percent)
  let effectiveZoom = $state(100)
  let canvasMode = $state<'wireframe' | 'outline'>('wireframe')
  let pageFilters = $state.raw<FilterSpec | null>(null)
  let measureValues = $state.raw<Map<number, string> | null>(null)
  // Interactive canvas: the last render of the current page (selections, effective filters,
  // Reset to default), a render made outside the canvas, the page navigation history (Back
  // buttons) and a web link waiting for the user (never opened automatically).
  let canvasInfo = $state.raw<RenderedPage | null>(null)
  let canvasIncoming = $state.raw<RenderedPage | null>(null)
  let canvasFilters = $state.raw<FilterSpec | null>(null)
  /** Pages left by navigation and drillthrough, for Back (a cross-report drillthrough changes the report). */
  let navHistory = $state<{ report: number; page: number }[]>([])
  let webLink = $state<string | null>(null)
  // Bookmarks pane: the report's bookmarks (loaded when the pane opens), the last one applied and
  // the slideshow's position.
  let bookmarks = $state.raw<BookmarkOut[] | null>(null)
  let bookmarksError = $state<string | null>(null)
  let bookmarksKey: string | null = null
  let activeBookmark = $state<string | null>(null)
  let slideshow = $state<number | null>(null)
  let slideshowBar = $state<HTMLDivElement | null>(null)

  // Table view.
  let tableMode = $state<'grid' | 'schema'>('grid')
  let tableInfo = $state.raw<TableInfo | null>(null)
  let parsePeopleRequest = $state<string | null>(null)

  // Model view.
  let diagram = $state.raw<ModelDiagramOut | null>(null)
  let modelZoom = $state(100)
  let modelFitToken = $state(0)

  // DAX query view (tabs survive view switches).
  let daxTabs = $state<DaxTab[]>([])
  let daxActive = $state(1)
  let daxSeq = 0
  let daxView = $state<ReturnType<typeof DaxQueryView>>()

  // TMDL view.
  let tmdl = $state.raw<TmdlViewDto | null>(null)
  let tmdlError = $state<string | null>(null)
  let tmdlLoading = $state(false)
  let tmdlSeq = 0
  let tmdlPath = $state<string | null>(null)

  // Dialogs.
  let powerQuery = $state<{ initial: number | null; tableId?: number | null } | null>(null)
  let relationshipsOpen = $state(false)
  /** A column dropped on a column in the Model view: the Create relationship dialog, prefilled. */
  let relationshipDraft = $state<modeling.RelationshipDraft | null>(null)
  /** The Model view's Data pane shows the tables (`tables`) or the Model explorer (`model`). */
  let dataPaneTab = $state<'tables' | 'model'>('tables')
  /** Mark as date table / Date table settings: the table's id. */
  let dateTableId = $state<number | null>(null)
  /** Enter data: the Create Table dialog, for a new table or an Enter-data table's content. */
  let enterDataDialog = $state.raw<{ key: number; tableId: number | null; name: string; grid: enterData.EnterDataGrid } | null>(null)
  let enterDataSeq = 0
  /** New group / Edit groups: the Groups dialog for a column (model.group.get) and the table's other names. */
  let groupDialog = $state.raw<{ key: number; info: GroupGetOut; taken: string[] } | null>(null)
  let groupSeq = 0
  /** Modeling → New parameter → Fields: the Parameters dialog, for a new field parameter (`info` null) or an existing one (M11.2). */
  let fieldParamDialog = $state.raw<{ key: number; info: FieldParameterOut | null } | null>(null)
  let fieldParamSeq = 0
  /** Modeling → New parameter → Numeric range: the dialog (`key` remounts it). */
  let whatIfDialog = $state.raw<{ key: number; page: { report: string; page: string; displayName: string } | null } | null>(null)
  /** The selected (or Table view) table when it is a field parameter (`model.fieldParameter.get`). */
  let fieldParameter = $state.raw<{ tableId: number; name: string } | null>(null)
  /** The KPI dialog: the measure and its KPI (`model.measure.kpi.get`). */
  let kpiDialog = $state.raw<{ measureId: number; name: string; current: KpiGetOut; measures: string[] } | null>(null)
  /** The currencies and date/time formats of the Formatting controls (`model.format.catalog`). */
  let formatCatalog = $state.raw<formats.FormatCatalog | null>(null)
  /** The measure whose formula bar shows its format string expression (Measure / Format list). */
  let formulaFormatOf = $state<number | null>(null)

  // Editing: undo / redo and unsaved edits (`doc.history`), a save in progress, and a question
  // waiting for the user (save before closing, a file changed on disk, Save as).
  type Choice = { id: string; label: string; primary?: boolean }
  let history = $state.raw<DocumentHistory | null>(null)
  /** Document edits and style picks in the order the user made them:
   * Ctrl+Z steps the newest of either, with its own label. */
  const undoTimeline = new editing.UndoTimeline()
  let timelineVersion = $state(0)
  let styleHist = $state.raw(styleHistoryState())
  $effect(() =>
    onStyleHistoryChange((label) => {
      undoTimeline.push({ kind: 'style', label })
      timelineVersion++
      styleHist = styleHistoryState()
    }),
  )
  let saving = $state(false)
  let question = $state.raw<{ title: string; text: string[]; choices: Choice[]; resolve: (id: string | null) => void } | null>(null)
  let stepping = false
  /** The delete confirmation waiting for the user (M10.1): the dry run's answer. */
  let deletion = $state.raw<{ check: DeletionCheck; resolve: (confirmed: boolean) => void } | null>(null)

  /** The formula bar's object: a measure, a calculated column, a calculated table or a calculation item (`id`: its group's table), or a new one not created yet. */
  type Formula = { id: number; target: 'measure' | 'column' | 'table' | 'calcItem' | 'new'; name: string; expression: string; kind: string; formatStringDefinition?: string | null }
  /** The selected calculation group (`model.calcGroup.get`) and calculation item (M11.1); items have no object id. */
  let calcGroup = $state.raw<CalcGroupOut | null>(null)
  let calcItem = $state.raw<{ tableId: number; name: string } | null>(null)
  /**
   * New column, New measure or New table: what to create, its home table (not for a table) and its
   * starting name, until the formula bar commits (`model.column.create`, `model.measure.create`,
   * `model.table.create`) or cancels.
   */
  type NewObject = { key: number; kind: 'column' | 'measure' | 'table'; table: string | null; name: string }
  const NEW_OBJECT_KINDS: Record<NewObject['kind'], string> = { column: 'Calculated column', measure: 'Measure', table: 'Calculated table' }
  let newObject = $state.raw<NewObject | null>(null)
  let newObjectSeq = 0
  /** The Data pane's multi-selection (Ctrl/Shift+click): two or more fields, edited together. */
  let multiSelected = $state.raw<number[]>([])
  /** The hierarchy or level renamed in place in the Data pane. */
  let renaming = $state<number | null>(null)
  type PropertyField = Parameters<PropertyEdit['commit']>[0]
  const FIELD_NAMES: Record<PropertyField, string> = { description: 'description', displayFolder: 'display folder', formatString: 'format string' }

  function fieldPatch(field: PropertyField, value: string): { description?: string; displayFolder?: string; formatString?: string } {
    return { [field]: value }
  }

  // Row-level security (Modeling → View as): the model's roles and the view in effect.
  let security = $state.raw<SecurityRoles | null>(null)
  let viewAsOpen = $state(false)
  let manageRolesOpen = $state(false)
  let perspectivesOpen = $state(false)
  /** The model's perspectives (`model.perspectives`), `null` until read. */
  let perspectives = $state.raw<PerspectiveOut[] | null>(null)
  let translationsOpen = $state(false)
  /** The model's cultures and translatable objects (`model.cultures`), `null` until read. */
  let cultures = $state.raw<ModelCulturesOut | null>(null)
  /** The model's Q&A synonyms per culture (`model.synonyms`), `null` until read. */
  let synonyms = $state.raw<ModelSynonymsOut | null>(null)
  let stoppingViewAs = $state(false)

  // Opt-in AI (pbi-ai; off by default): status, Options → AI, the Explain pane, Suggest a measure
  // and the consent dialog (the only place a consent is granted, after showing the request).
  let aiStatus = $state.raw<AiStatusOut | null>(null)
  let aiDemo = $state(false)
  let optionsOpen = $state(false)
  let optionsPage = $state<'ai' | 'autoRecovery' | 'dataLoad'>('ai')
  /** Unsaved edits of an earlier session that ended without saving (Document recovery). */
  let recovery = $state.raw<backend.RecoveryJournal[] | null>(null)
  /** The journal being restored or discarded. */
  let recoveryPending = $state<string | null>(null)
  /** Project files of the open PBIP project changed on disk by another program (the notification bar). */
  let external = $state.raw<{ docId: string; changes: backend.FileChange[]; key: string } | null>(null)
  /** The external changes "Keep mine" dismissed (their key); the bar comes back when others appear. */
  let externalKept = $state<string | null>(null)
  let reloading = $state(false)
  /** Compare: the document against its files on disk or another file or folder (`against`, its
   *  name shown); `diff` is `null` while it runs. */
  let compare = $state.raw<{ docId: string; against: string | null; diff: backend.DocumentDiff | null; error: string | null } | null>(null)
  let externalChecking = false
  let externalEpoch = 0
  /** A document that does not track its files (not a PBIP project folder): not polled again. */
  let externalUntracked: string | null = null
  const EXTERNAL_POLL_MS = 1500
  /** How long after a focus move an outcome goes to the status bar (`announce`). */
  const ANNOUNCE_DELAY_MS = 500
  let explainTarget = $state.raw<ExplainTarget | null>(null)
  let explainSeq = 0
  let suggestOpen = $state(false)
  let consentRequest = $state.raw<{ need: ai.ConsentNeeded; preview: AiPreviewParams; resolve: (granted: boolean) => void } | null>(null)

  // Monotonic request counters: responses for superseded requests are dropped.
  let openSeq = 0
  let detailsSeq = 0
  let filterSeq = 0

  // ---------------------------------------------------------------------------------------------
  // Derived
  // ---------------------------------------------------------------------------------------------

  const owners = $derived(doc ? ownerTables(doc.tree) : new Map<number, TableDto>())
  // Under View as, the Data pane leaves out what the roles' object-level security hides (M11.5)
  // and, viewing a perspective, lists only its objects (M11.6).
  const tree = $derived(doc ? perspectiveTree(securedTree(doc.tree, security?.viewAs), security?.viewAs) : null)
  // Viewing as a culture, it shows that culture's translated captions (M11.7).
  const translations = $derived(viewTranslations(security?.viewAs))
  const dataTable = $derived(doc ? (doc.tree.tables.find((t) => t.id === lastTableId) ?? doc.tree.tables[0] ?? null) : null)
  const modelStatus = $derived(doc?.summary.modelStatus ?? null)
  const localModel = $derived(modelStatus?.availability === 'local')
  const refreshing = $derived(run?.outcome === 'running')
  const canRefresh = $derived(backend.hasBackend && !busy && localModel && (doc?.summary.counts.tables ?? 0) > 0)
  const dataLoaded = $derived(anyDataLoaded(statuses))
  /** Tri-state for surfaces that must not claim "No data loaded"
   * while the first status answer (or a refresh) is still in flight. */
  const dataLoadedState = $derived<boolean | null>(dataLoaded ? true : statusesKnown && !refreshing ? false : null)
  const hasMeasures = $derived((doc?.summary.counts.measures ?? 0) > 0 && localModel)
  const runCounts = $derived(run ? runProgress(run) : null)

  const reports = $derived(doc?.reports ?? [])
  const report = $derived(reports.find((r) => r.id === reportId) ?? reports[0] ?? null)
  const page = $derived.by((): PageDto | null => {
    if (!report) return null
    if (viewMode) return readingPage(report.pages, pageId, report.startPage)
    return report.pages.find((p) => p.id === pageId) ?? report.pages.find((p) => p.name === report.startPage) ?? report.pages[0] ?? null
  })
  const pageIndex = $derived(report && page ? report.pages.indexOf(page) : -1)
  /** The pages the tabs list, in tab order: every page while editing,
   *  only the visible ones in the reading view. The status bar counts
   *  over this same list, so its "Page N of M" always matches the tab
   *  the user is looking at. */
  const tabPages = $derived(report ? (viewMode ? readingPages(report.pages) : report.pages) : [])
  const selectedVisual = $derived(page?.visuals.find((v) => v.id === selectedVisualId) ?? null)
  const usedFields = $derived.by(() => {
    if (activeView !== 'report') return null
    const set = new Set<string>()
    for (const f of selectedVisual?.fields ?? []) if (f.table && f.field) set.add(fieldKey(f.table, f.field))
    return set
  })

  /** The selected model object, for the contextual tabs and the formula bar. */
  const selection = $derived.by((): RibbonSelection | null => {
    if (selected == null) return null
    const table = owners.get(selected)
    if (!table) return null
    if (table.id === selected) return { kind: 'table', table }
    const measure = table.measures.find((m) => m.id === selected)
    if (measure) return { kind: 'measure', measure, table }
    const column = table.columns.find((c) => c.id === selected)
    return column ? { kind: 'column', column, table } : null
  })

  const formula = $derived.by((): Formula | null => {
    // A calculation item is edited in the formula bar of the Model view too (Desktop).
    const item = calcItem && calcGroup?.tableId === calcItem.tableId ? calcGroup.items.find((i) => i.name === calcItem?.name) : undefined
    if (item && calcGroup && !newObject && (activeView === 'model' || activeView === 'report' || activeView === 'table')) {
      return { id: calcGroup.tableId, target: 'calcItem', name: item.name, expression: item.expression, kind: 'Calculation item' }
    }
    if (activeView !== 'report' && activeView !== 'table') return null
    // Negative ids: a new object never shares a model object's formula bar instance.
    if (newObject) return { id: -newObject.key, target: 'new', name: newObject.name, expression: '', kind: NEW_OBJECT_KINDS[newObject.kind] }
    const s = selection
    if (s?.kind === 'measure') return { id: s.measure.id, target: 'measure', name: s.measure.name, expression: s.measure.expression, kind: 'Measure', formatStringDefinition: s.measure.formatStringDefinition }
    if (s?.kind === 'column' && s.column.kind === 'calculated' && s.column.expression != null) {
      return { id: s.column.id, target: 'column', name: s.column.name, expression: s.column.expression, kind: 'Calculated column' }
    }
    if (s?.kind === 'table' && s.table.expression != null) return { id: s.table.id, target: 'table', name: s.table.name, expression: s.table.expression, kind: 'Calculated table' }
    return null
  })

  /** The formula bar shows the selected measure's format string expression (Desktop: Format in the list at its left). */
  const formulaFormat = $derived(formula?.target === 'measure' && formula.formatStringDefinition != null && formulaFormatOf === formula.id)

  /** Edits go through the registry's `model.*` / `doc.*` commands: they need a local model. */
  const canEdit = $derived(backend.hasBackend && localModel && doc !== null && !viewMode && !isSample)
  /** Filter cards edit in reading (view) mode too, as in Power BI:
   *  only locked cards and adding cards stay authoring-only. Gating
   *  the editor on `canEdit` made every card read-only in the live
   *  viewer, which is the surface readers actually use. */
  // The sample is included: filter cards are reading interaction (the
  // server treats report.filter.set/clear as view-safe and refuses
  // only doc.save for the sample; auto-save is gated on isSample).
  // Excluding it left every sample card dead in the viewer.
  const canFilterEdit = $derived(backend.hasBackend && localModel && doc !== null)
  const defaultFidelity = $derived(doc?.summary.format === 'pbix' || doc?.summary.format === 'pbit')
  const readOnlyReason = $derived(isSample ? 'Sample is read-only: open your own file to edit, save or publish.' : null)
  /** View-bar Export menu position (`null`: closed). Every format is
   * listed; the ones the web view cannot run explain why instead of
   * being missing, and the sample's Export opens the menu with the
   * read-only reason instead of a disabled button whose title never
   * shows. */
  let viewExportMenu = $state<{ x: number; y: number } | null>(null)
  let viewExportClosedAt = 0
  function openViewExport(event: MouseEvent) {
    // Menu closes on mousedown-capture, so the click that follows a
    // close-by-button would reopen it without this guard.
    if (Date.now() - viewExportClosedAt < 350) return
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
    viewExportMenu = viewExportMenu ? null : { x: rect.left, y: rect.bottom + 4 }
  }
  function downloadViewExport() {
    if (!publishedSlug) return
    const a = document.createElement('a')
    a.href = `/api/dashboards/${publishedSlug}/export`
    a.download = ''
    document.body.append(a)
    a.click()
    a.remove()
  }

  const selectedField = $derived.by((): SelectedModelField | null => {
    const s = selection
    if (!s || s.kind === 'table') return null
    if (s.kind === 'column') {
      if (s.column.kind === 'rowNumber') return null
      return { label: s.column.name, ref: daxColumnRef(s.table.name, s.column.name), isMeasure: false }
    }
    return { label: s.measure.name, ref: daxColumnRef(s.table.name, s.measure.name), isMeasure: true }
  })

  /** The Properties pane's editable fields of the selected measure, column, hierarchy or table. */
  const propertyEdit = $derived.by((): PropertyEdit | null => {
    const s = selection
    if (canEdit && doc && selected != null && !s) {
      const found = findHierarchy(doc.tree, selected)
      return found && !found.level ? hierarchyEdit(found.table, found.hierarchy) : null
    }
    if (!canEdit || !s) return null
    if (s.kind === 'measure') {
      const m = s.measure
      const commit = (field: PropertyField, value: string) => applyEdits([{ type: 'updateMeasure', measureId: m.id, ...fieldPatch(field, value) }], `Change the ${FIELD_NAMES[field]} of measure '${m.name}'`)
      const homeTable = { value: s.table.name, options: modeling.homeTableOptions(doc?.tree.tables ?? [], s.table.name), commit: (table: string) => moveMeasure(m, table) }
      const dynamic = m.formatStringDefinition != null
      const format = formatEdit({ kind: 'measure', measure: m }, { owner: { kind: 'measure', dynamic }, controls: m.format, formatString: m.formatString })
      const formatExpression = dynamic
        ? { value: m.formatStringDefinition, commit: (text: string) => applyEdits([formats.formatExpressionEdit(m.id, text)], formats.formatLabel('measure', m.name, true)) }
        : undefined
      const kpi = { has: m.hasKpi, open: () => void openKpi(m) }
      const synonyms = synonymsEdit({ table: s.table.name, measure: m.name })
      return { id: m.id, description: m.description, displayFolder: m.displayFolder, formatString: dynamic ? undefined : m.formatString, commit, homeTable, format, formatExpression, kpi, synonyms }
    }
    if (s.kind === 'column') {
      const c = s.column
      if (c.kind === 'rowNumber') return null
      const commit = (field: PropertyField, value: string) => applyEdits([{ type: 'updateColumn', columnId: c.id, ...fieldPatch(field, value) }], `Change the ${FIELD_NAMES[field]} of column '${c.name}'`)
      const values = { dataType: c.dataType, isHidden: String(c.hidden), sortByColumn: c.sortByColumn ?? '', summarizeBy: modeling.summarizeByValue(c.summarizeBy), dataCategory: modeling.dataCategoryValue(c.dataCategory), isKey: String(c.isKey) }
      const column = {
        values,
        dataTypeOptions: modeling.withCurrent(modeling.DATA_TYPES, values.dataType),
        dataTypeDisabledReason: modeling.dataTypeBlocker(c),
        sortByOptions: modeling.withCurrent(modeling.sortByOptions(s.table, c), values.sortByColumn),
        summarizeByOptions: modeling.withCurrent(modeling.SUMMARIZE_BY, values.summarizeBy),
        dataCategoryOptions: modeling.withCurrent(modeling.DATA_CATEGORIES, values.dataCategory),
        commit: (field: modeling.ColumnField, value: string) => applyEdits([modeling.columnPatch(c.id, field, value)], `Change the ${modeling.COLUMN_FIELD_NAMES[field]} of column '${c.name}'`),
      }
      const format = formatEdit({ kind: 'column', column: c }, { owner: { kind: 'column', dataType: c.dataType }, controls: c.format, formatString: c.formatString })
      const synonyms = synonymsEdit({ table: s.table.name, column: c.name })
      return { id: c.id, description: c.description, displayFolder: c.displayFolder, formatString: c.formatString, commit, column, format, synonyms }
    }
    const t = s.table
    const commit = (_field: PropertyField, value: string) => applyEdits([{ type: 'updateTable', tableId: t.id, description: value }], `Change the description of table '${t.name}'`)
    const group = t.kind === 'calculationGroup' && calcGroup?.tableId === t.id ? calcGroupEdit(calcGroup) : undefined
    return { id: t.id, description: t.description, commit, calcGroup: group, synonyms: synonymsEdit({ table: t.name }) }
  })

  /** Applies a hierarchy action as one undo step (`null`: nothing to change). */
  function applyHierarchyChange(change: modeling.HierarchyChange | null): Promise<string | null> {
    return change ? applyEdits([change.edit], change.label) : Promise.resolve(null)
  }

  /** The Properties pane's hierarchy editor: name, description, display folder, hidden and levels (`model.hierarchy.update`). */
  function hierarchyEdit(table: TableDto, h: HierarchyDto): PropertyEdit {
    const commit = (field: PropertyField, value: string) => {
      if (field === 'formatString') return Promise.resolve('A hierarchy has no format string.')
      const patch = field === 'description' ? { description: value } : { displayFolder: value }
      return applyEdits([{ type: 'updateHierarchy', hierarchyId: h.id, ...patch }], `Change the ${FIELD_NAMES[field]} of hierarchy '${h.name}'`)
    }
    const named = (name: string, run: () => Promise<string | null>) => (name.trim() === '' ? Promise.resolve('Enter a name.') : run())
    return {
      id: h.id,
      description: h.description ?? null,
      displayFolder: h.displayFolder ?? null,
      commit,
      hierarchy: {
        name: h.name,
        hidden: h.hidden,
        levels: h.levels.map((l) => ({ id: l.id, name: l.name, column: l.column })),
        columnOptions: modeling.levelColumnOptions(table, h),
        rename: (name) => named(name, () => applyHierarchyChange(modeling.renameHierarchyChange(h, name))),
        setHidden: (hidden) => (hidden === h.hidden ? Promise.resolve(null) : applyEdits([{ type: 'updateHierarchy', hierarchyId: h.id, isHidden: hidden }], `${hidden ? 'Hide' : 'Unhide'} hierarchy '${h.name}'`)),
        renameLevel: (levelId, name) => named(name, () => applyHierarchyChange(modeling.renameLevelChange(h, levelId, name))),
        moveLevel: (levelId, delta) => applyHierarchyChange(modeling.moveLevelChange(h, levelId, delta)),
        removeLevel: (levelId) => applyHierarchyChange(modeling.removeLevelChange(h, levelId)),
        addLevel: (column) => (column === '' ? Promise.resolve(null) : applyHierarchyChange(modeling.addLevelChange(h, column))),
      },
    }
  }

  /** The Properties pane for a multi-selection: the shared properties, each edit one undo step. */
  const multiEdit = $derived.by((): MultiPropertyEdit | null => {
    if (!canEdit || !doc || multiSelected.length < 2) return null
    const targets = modeling.multiTargets(doc.tree.tables, multiSelected)
    if (targets.length < 2) return null
    const fields: modeling.MultiField[] = ['description', 'displayFolder', 'formatString', 'isHidden']
    return {
      summary: modeling.multiSummary(targets),
      values: Object.fromEntries(fields.map((f) => [f, modeling.sharedValue(targets, f)])) as Record<modeling.MultiField, string | null>,
      formatString: modeling.multiFieldApplies(targets, 'formatString'),
      commit: (field, value) => {
        const edits = modeling.multiEdits(targets, field, value)
        return edits.length === 0 ? Promise.resolve(null) : applyEdits(edits, modeling.multiLabel(targets, field, value))
      },
    }
  })

  const isMac = typeof navigator !== 'undefined' && navigator.userAgent.includes('Mac')

  /** The Quick Access Toolbar: Save, Undo and Redo with the step they act on. */
  const qat = $derived.by((): { save: QatAction; undo: QatAction; redo: QatAction } => {
    void timelineVersion
    const titles = editing.historyTitles(history, isMac)
    // The newest step of either history decides the button: a design
    // pick after a document edit is what Ctrl+Z undoes, and its label
    // is what the tooltip must say. An empty timeline (fresh open)
    // falls back to the backend history alone.
    const undoStep = undoTimeline.peekUndo()
    const redoStep = undoTimeline.peekRedo()
    const mod = isMac ? '⌘' : 'Ctrl+'
    const undoTitle = undoStep
      ? `Undo ${undoStep.label ?? (undoStep.kind === 'style' ? styleHist.undoLabel : history?.undoLabel) ?? 'the last edit'} (${mod}Z)`
      : titles.undo
    const redoTitle = redoStep
      ? `Redo ${redoStep.label ?? (redoStep.kind === 'style' ? styleHist.redoLabel : history?.redoLabel) ?? 'the last undone edit'} (${isMac ? '⌘⇧Z' : 'Ctrl+Y'})`
      : titles.redo
    const canUndo = undoStep ? (undoStep.kind === 'style' ? styleHist.canUndo : (history?.canUndo ?? true)) : (history?.canUndo ?? false)
    const canRedo = redoStep ? (redoStep.kind === 'style' ? styleHist.canRedo : (history?.canRedo ?? true)) : undoTimeline.isEmpty && (history?.canRedo ?? false)
    return {
      save: { enabled: canEdit && !saving, title: isSample ? 'Sample is read-only: Save is disabled' : `Save (${isMac ? '⌘S' : 'Ctrl+S'})`, run: () => void saveDocument() },
      undo: { enabled: canEdit && canUndo, title: isSample ? 'Sample is read-only: nothing to undo' : undoTitle, run: () => void stepHistory('undo') },
      redo: { enabled: canEdit && canRedo, title: isSample ? 'Sample is read-only: nothing to redo' : redoTitle, run: () => void stepHistory('redo') },
    }
  })

  const aiAvailability = $derived(ai.availability(aiStatus))

  /** "Explain with AI" for a measure: enabled once AI is on with a provider and the model is local. */
  function explainAction(measure: MeasureDto, table: TableDto): { enabled: boolean; title: string; run: () => void } {
    const enabled = aiAvailability.ready && localModel
    const title = !aiAvailability.ready ? (aiAvailability.reason ?? ai.AI_OFF_TITLE) : localModel ? `Explain ${measure.name} with AI` : 'Needs a document with a local model'
    return { enabled, title, run: () => explainMeasure(measure, table) }
  }

  const measureExplain = $derived(selection?.kind === 'measure' ? explainAction(selection.measure, selection.table) : null)


  const viewing = $derived(security?.viewAs.active ? security.viewAs : null)

  const csvTables = $derived(statuses.filter((s) => s.canLoadCsv).map((s) => s.name))
  const tableStatus = $derived(dataTable ? (statuses.find((s) => s.name === dataTable.name) ?? null) : null)

  const ribbonTabsBase = $derived(
    buildRibbon({
      view: activeView,
      hasDoc: doc !== null,
      hasBackend: backend.hasBackend,
      localModel,
      canEdit,
      readOnlyReason,
      canRefresh,
      refreshing,
      blobMap,
      csvTables,
      hasParameters: (doc?.tree.expressions ?? []).some((e) => e.isParameter),
      hasReport: report !== null && page !== null,
      theme: report?.theme ?? null,
      zoomMode,
      panes,
      visual: selectedVisual ? { name: selectedVisual.name, title: selectedVisual.title ?? selectedVisual.visualType, isGroup: selectedVisual.isGroup, visualType: selectedVisual.visualType } : null,
      clipboard: clipboardVisual ? { label: clipboardVisual.label, cut: clipboardVisual.cut } : null,
      formatPainter: formatPainterSource?.visual ?? null,
      pages: (report?.pages ?? []).map((pg) => ({ name: pg.name, displayName: pg.displayName })),
      gridlines,
      snap: snapToGrid,
      lockObjects,
      mobileLayout,
      paused: visualsPaused,
      canvasMode,
      canReset: canvasInfo !== null && !canvasInfo.isDefault,
      selection,
      tables: doc?.tree.tables ?? [],
      table: activeView === 'table' ? dataTable : null,
      tableCanLoadCsv: tableStatus?.canLoadCsv ?? false,
      tableMode,
      column: tableInfo?.column
        ? { name: tableInfo.column.name, dataType: tableInfo.column.dataType, derived: tableInfo.column.kind === 'derived', formatString: tableInfo.column.formatString }
        : null,
      ai: aiAvailability,
      formatCatalog,
      security: { roles: security ? security.roles.length : null, perspectives: perspectives ? perspectives.length : null, cultures: cultures ? cultures.cultures.length : null, active: viewing !== null, label: viewing ? viewAsLabel(viewing) : '' },
      fieldParameter,
      act: {
        refresh: () => void startRefresh(null),
        transformData: () => {
          // Transform the table the user selected, not the first
          // transformable one: adding DoubleAmount to the wrong table
          // left the selected table's M partition without it.
          const picked = doc?.tree.tables.find((t) => t.id === selected && enterData.isTransformableTable(t))
          powerQuery = { initial: null, tableId: picked?.id ?? null }
        },
        editParameters: () => (powerQuery = { initial: doc?.tree.expressions.find((e) => e.isParameter)?.id ?? null }),
        chooseBlobMap: () => void chooseBlobMap(),
        clearBlobMap: () => void clearBlobMap(),
        loadCsv: (table) => (csvTarget = { table, reason: reasonOf(table) }),
        manageRelationships: () => (relationshipsOpen = true),
        setZoomMode: (m) => (zoomMode = m),
        togglePane: (p) => {
          panes = { ...panes, [p]: !panes[p] }
          if (panes[p]) {
            collapsed = { ...collapsed, [p]: false }
            // An extra pane must not crush the canvas to ~35% and cut the
            // page tabs: Filters collapses to its strip to make room.
            if (p !== 'filters') collapsed = { ...collapsed, filters: true }
          }
        },
        setCanvasMode: (m) => (canvasMode = m),
        resetToDefault: () => void resetCanvas(),
        daxComment: (add) => daxView?.comment(add),
        refreshTable: (name) => void startRefresh([name]),
        setTableMode: (m) => (tableMode = m),
        columnStats: (name) => {
          const id = dataTable?.columns.find((c) => c.name === name)?.id
          if (id != null) void select(id)
        },
        parsePeople: (name) => (parsePeopleRequest = name),
        about: () => (backstage = 'about'),
        suggestMeasure: () => (suggestOpen = true),
        explainMeasure: (m, t) => explainMeasure(m, t),
        aiOptions: () => openAiOptions(),
        viewAs: () => (viewAsOpen = true),
        manageRoles: () => (manageRolesOpen = true),
        perspectives: () => (perspectivesOpen = true),
        translations: () => (translationsOpen = true),
        newColumn: (t) => startNewColumn(t),
        newMeasure: (t) => startNewMeasure(t),
        newTable: () => startNewTable(),
        newCalcGroup: () => void newCalcGroup(),
        newFieldParameter: () => void openFieldParameter(null),
        newWhatIf: openWhatIf,
        editFieldParameter: (tableId) => void openFieldParameter(tableId),
        enterData: () => startEnterData(),
        moveMeasure: (m, table) =>
          void moveMeasure(m, table).then((error) => {
            if (error) fail(error)
          }),
        markDateTable: (t) => openDateTable(t),
        editColumn: (c, field, value) => {
          const { edit, label } = tableview.columnToolsEdit(c, field, value)
          void applyEdits([edit], label).then((error) => {
            if (error) fail(error)
          })
        },
        rename: (id, name, newName) =>
          void renameObject(id, name, newName).then((error) => {
            if (error) fail(error)
          }),
        dataGroups: (t, c) => void openGroups(t, c),
        applyFormat: (target, change) =>
          void applyFormat(target, change).then((error) => {
            if (error) fail(error)
          }),
        openKpi: (m) => void openKpi(m),
        convertStyle: (mode) => {
          if (!canEdit) { status = { message: 'Read-only: style conversion is disabled', isError: true }; return }
          if (report && page) { convertPage(report.name, page.name, mode); status = { message: mode === 'fidelity' ? 'Fidelity style restored for the page' : 'Animated style applied to the page', isError: false } }
        },
        publish: () => openPublish(),
        getData: () => void openGetData('file'),
        getDataUrl: () => void openGetData('url'),
        openPowerBi: () => void pickAndOpen('file'),
        recentSources: () => openBackstage('home'),
        newPage: () => void addPage(),
        addVisual: (visualType) => void addVisualFromRibbon(visualType),
        openLink: (url) => window.open(url, '_blank', 'noopener'),
        commandPalette: () => document.querySelector<HTMLInputElement>('.title-bar .search input')?.focus(),
        refreshVisuals: () => { visualsPaused = false; dataVersion += 1; renderStartedAt = performance.now(); status = { message: 'Visuals refreshed', isError: false } },
        downloadTheme: () => {
          const blob = new Blob([JSON.stringify(report?.theme ?? {}, null, 2)], { type: 'application/json' })
          const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'powerbin-theme.json'; a.click(); URL.revokeObjectURL(a.href)
        },
        toggleGridlines: () => (gridlines = !gridlines),
        copyVisual: () => copyCutVisual(false),
        cutVisual: () => copyCutVisual(true),
        pasteVisual: () => void pasteVisual(),
        formatPainter: () => void formatPainter(),
        quickMeasure: (qm) => void createQuickMeasure(qm),
        insertSpec: (spec, label) => void insertSpec(spec, label),
        insertImage: () => insertImage(),
        pageSize: (width, height) => void updatePage({ width, height }, `Page size ${width} × ${height}`),
        pageColor: (kind, color) =>
          void updatePage(
            kind === 'background' ? { backgroundColor: color } : { wallpaperColor: color },
            color ? `${kind === 'background' ? 'Page background' : 'Wallpaper'} ${color}` : `${kind === 'background' ? 'Page background' : 'Wallpaper'} cleared`,
          ),
        toggleSnap: () => (snapToGrid = !snapToGrid),
        toggleLock: () => (lockObjects = !lockObjects),
        toggleMobile: () => (mobileLayout = !mobileLayout),
        togglePause: () => {
          visualsPaused = !visualsPaused
          if (visualsPaused) pausedDataVersion = dataVersion
          status = { message: visualsPaused ? 'Visuals paused: refreshes wait for Refresh visuals' : 'Visuals resumed', isError: false }
        },
        daxFormat: () => daxView?.format(),
        daxFind: () => daxView?.openFind(false),
        daxReplace: () => daxView?.openFind(true),
      },
    }),
  )

  // Keep the ribbon on an existing tab when the view or the selection changes.
  $effect(() => {
    const ids = ribbonTabs.map((t) => t.id)
    if (!ids.includes(untrack(() => ribbonTab))) ribbonTab = 'home'
  })

  const ribbonTabs = $derived(
    publishedSlug && !viewMode
      ? ribbonTabsBase.map((t) => t.id === 'home' ? { ...t, groups: [...t.groups, { id: 'backToView', label: 'View mode', controls: [{ kind: 'button' as const, id: 'backToView', label: 'Back to view', icon: 'eye' as const, size: 'large' as const, enabled: true, title: 'Back to view mode', onclick: () => setViewMode(true) }] }] } : t)
      : ribbonTabsBase,
  )
  // Selecting a grid column in Table view opens its Column tools tab
  // (the tab existed but stayed hidden behind Home). Keyed by table + id:
  // a same-named column of another table is a new selection. Re-clicking
  // the already-selected column fires no selection change, so TableView
  // also reports every column click (oncolumnclick below) — otherwise the
  // tab stayed on Home after the user had visited it once.
  let lastGridColumn: string | null = null
  $effect(() => {
    const column = activeView === 'table' ? (tableInfo?.column ?? null) : null
    const key = column ? `${dataTable?.name ?? ''}|${column.id ?? column.name}` : null
    if (key && key !== lastGridColumn) ribbonTab = 'column-tools'
    lastGridColumn = key
  })
  /** Sync slicers rows with their same-field partners on other pages. */
  const slicerRows = $derived.by(() => {
    const rows = (report?.pages ?? []).flatMap((pg) =>
      pg.visuals
        .filter((v) => v.visualType === 'slicer' || v.visualType === 'advancedSlicerVisual')
        .map((v) => ({ page: pg, visual: v, field: v.fields[0]?.field ?? v.title ?? 'Slicer' })),
    )
    return rows.map((r) => ({ ...r, partners: rows.filter((o) => o !== r && o.field === r.field && o.page.name !== r.page.name) }))
  })
  const displayTitle = $derived(documentTitle({
    publishedTitle,
    pendingTitle,
    fileName: doc ? displayDocName(doc.summary.fileName) : null,
  }))
  const windowTitle = $derived(editing.windowTitle(displayTitle, !isSample && (history?.dirty ?? false)))
  $effect(() => {
    void backend.setWindowTitle(windowTitle)
  })

  // External changes: poll the open project's files (a cheap stat scan in the backend) while the
  // window is visible, so a change by Git, an editor or Desktop shows within two seconds.
  $effect(() => {
    const docId = doc?.summary.docId
    if (!docId || !backend.hasBackend) return
    const timer = setInterval(() => {
      if (!document.hidden) void checkExternal(docId)
    }, EXTERNAL_POLL_MS)
    return () => clearInterval(timer)
  })
  // A save rewrites the files and the baseline: drop checks that started before it changed.
  $effect(() => {
    void saving
    externalEpoch += 1
  })
  const externalBar = $derived(external && external.docId === doc?.summary.docId && external.key !== externalKept ? external : null)

  const searchItems = $derived.by((): SearchItem[] => {
    const items: SearchItem[] = [
      { kind: 'command', label: 'Open…', detail: 'File', icon: 'open', enabled: backend.hasBackend, run: () => void pickAndOpen('file') },
      { kind: 'command', label: 'Open folder…', detail: 'File', icon: 'folder', enabled: backend.hasBackend, run: () => void pickAndOpen('folder') },
      { kind: 'command', label: 'Save', detail: 'File', icon: 'save', enabled: canEdit && !saving, run: () => void saveDocument() },
      { kind: 'command', label: 'Save as…', detail: 'File', icon: 'save', enabled: canEdit && !saving, run: () => void saveAsProject() },
      { kind: 'command', label: 'Report view', detail: 'Views', icon: 'report', enabled: true, run: () => setView('report') },
      { kind: 'command', label: 'Table view', detail: 'Views', icon: 'data', enabled: doc !== null, run: () => setView('table') },
      { kind: 'command', label: 'Model view', detail: 'Views', icon: 'model', enabled: doc !== null, run: () => setView('model') },
      { kind: 'command', label: 'DAX query view', detail: 'Views', icon: 'document', enabled: doc !== null, run: () => setView('dax') },
      { kind: 'command', label: 'TMDL view', detail: 'Views', icon: 'document', enabled: doc !== null, run: () => setView('tmdl') },
    ]
    const seen = new Set<string>()
    for (const tab of ribbonTabs) {
      for (const b of tabButtons(tab)) {
        if (seen.has(b.label)) continue
        seen.add(b.label)
        items.push({ kind: 'command', label: b.label, detail: tab.label, icon: b.icon, enabled: b.enabled && !!(b.onclick ?? b.menu), run: () => (b.onclick ? b.onclick() : (ribbonTab = tab.id)) })
      }
    }
    for (const g of GALLERY) {
      items.push({ kind: 'command', label: `Add ${g.label}`, detail: 'Visuals', icon: g.icon, enabled: canEdit, run: () => void addVisualFromRibbon(g.types[0]) })
    }
    items.push({ kind: 'command', label: 'Add Globe chart', detail: 'Visuals · Map with the Globe style', icon: 'vMap', enabled: canEdit, run: () => void addVisualFromRibbon('map') })
    for (const t of doc?.tree.tables ?? []) {
      items.push({ kind: 'field', label: t.name, detail: 'Table', icon: 'table', enabled: true, run: () => void select(t.id) })
      for (const m of t.measures) items.push({ kind: 'field', label: m.name, detail: `Measure · ${t.name}`, icon: 'measure', enabled: true, run: () => void select(m.id) })
      for (const c of t.columns) {
        if (c.kind !== 'rowNumber') items.push({ kind: 'field', label: c.name, detail: `Column · ${t.name}`, icon: c.kind === 'calculated' ? 'calcColumn' : 'column', enabled: true, run: () => void select(c.id) })
      }
    }
    return items
  })

  const statusText = $derived.by(() => {
    if (!doc) return ''
    switch (activeView) {
      case 'report':
        // Counted over the tab list (visible pages only in the reading
        // view); a hidden drillthrough page has no tab position, so it
        // is named instead of numbered against a list it is not in.
        return report && page ? (pagePositionLabel(tabPages, page.id) ?? page.displayName) : ''
      case 'table': {
        if (!dataTable) return ''
        if (!tableInfo) return `Table: ${dataTable.name}`
        return tableview.tableStatusText({
          table: dataTable.name,
          rows: tableInfo.totalRows,
          tableRows: tableStatus?.loaded ? tableStatus.rows : null,
          filtered: tableInfo.filtered,
          column: tableInfo.column?.name ?? null,
          distinct: tableInfo.distinct,
        })
      }
      case 'model':
        return `${plural(doc.summary.counts.tables, 'table')}, ${plural(doc.summary.counts.relationships, 'relationship')}`
      case 'dax': {
        const t = daxTabs.find((x) => x.id === daxActive)
        if (!t) return ''
        if (t.running) return `${t.name}: running…`
        if (t.error) return `${t.name}: error`
        if (t.cancelled) return `${t.name}: cancelled`
        const r = t.result?.tables[t.resultIndex] ?? t.result?.tables[0]
        return r && t.result ? `${t.name}: ${plural(r.totalRows, 'row')} in ${t.result.durationMs.toLocaleString()} ms` : t.name
      }
      case 'tmdl':
        return tmdlPath ?? ''
    }
  })

  const statusZoom = $derived.by((): StatusZoom | null => {
    if (activeView === 'report' && page && (canvasMode === 'wireframe' || viewMode || mobileLayout)) {
      return {
        percent: effectiveZoom,
        onzoom: (p) => {
          zoomPercent = p
          zoomMode = 'custom'
        },
        onfit: () => (zoomMode = 'fitPage'),
        fitTitle: 'Fit to page',
      }
    }
    if (activeView === 'model' && localModel) {
      return { percent: modelZoom, onzoom: (p) => (modelZoom = p), onfit: () => (modelFitToken += 1), fitTitle: 'Fit to screen' }
    }
    return null
  })

  const dataStatus = $derived.by((): DataStatus | null => {
    if (!doc || !localModel) return null
    if (run && refreshing) {
      return { label: `Refreshing ${runCounts?.done ?? 0}/${runCounts?.total || '…'}`, title: 'Refresh in progress: show the details', tone: 'warn', onclick: () => (refreshPanelOpen = true) }
    }
    if (run && (run.outcome === 'failed' || run.outcome === 'error')) {
      const failed = run.entries.filter((e) => e.state === 'error' || e.state === 'partial').length
      return { label: `Refresh: ${plural(failed || 1, 'error')}`, title: 'The last refresh had errors: show them', tone: 'error', onclick: () => (refreshPanelOpen = true) }
    }
    if (cacheNote) return { label: 'Cached data', title: `Loaded from .pbi/cache.abf${cacheNote.asOf ? ` (as of ${cacheNote.asOf})` : ''}`, tone: 'warn' }
    if (dataLoaded) {
      const loaded = statuses.filter((s) => s.loaded || s.rows > 0)
      return { label: 'Data loaded', title: loaded.map((s) => `${s.name}: ${s.rows.toLocaleString()} rows`).join('\n'), tone: 'ok' }
    }
    if (dataLoadState(statusesKnown, dataLoaded, refreshing) === 'unknown') {
      return { label: 'Loading data…', title: 'Checking the loaded data', tone: 'warn' }
    }
    return { label: 'No data loaded', title: 'Use Home → Refresh to load the data offline', tone: 'none' }
  })

  // ---------------------------------------------------------------------------------------------
  // Documents
  // ---------------------------------------------------------------------------------------------

  // Toasts wait for the state commit + one painted frame (see
  // lib/paint): fired synchronously, a success toast painted over the
  // old screen while the change it announced was still committing.
  const toastGate = new ToastGate(() => tick())
  function toast(kind: Toast['kind'], message: string) {
    toastGate.show(() => swalToast(kind, message))
  }

  function dismiss(id: number) {
    toasts = toasts.filter((t) => t.id !== id)
  }

  function fail(message: string) {
    const clean = sanitizeMessage(message)
    status = { message: clean, isError: true }
    toast('error', clean)
  }

  /** Share > Publish (web): already published copies the link, else the
   * File -> Publish form (title + slug + link preview in one place). */
  /** The remembered slug may have been deleted from the dashboard
   *  list since this tab published it: re-check the registry and
   *  forget a stale link instead of copying a dead URL. The URL slug
   *  of a /d/ page is the server's own and needs no check. */
  async function verifyPublishedLink(): Promise<boolean> {
    const slug = currentPublishedSlug
    if (!slug || publishedSlug) return slug !== null
    try {
      const res = await fetch(`/api/dashboards/${slug}`)
      if (res.ok) return true
      if (res.status === 404) {
        publishedLink = null
        toast('warning', `The published dashboard /d/${slug} no longer exists. Publish again to recreate the link.`)
        return false
      }
    } catch {
      // Registry unreachable: keep the link rather than forgetting it.
    }
    return true
  }

  async function openPublish() {
    if (!doc) return
    if (isSample) { toast('warning', 'Sample is read-only: Publish is disabled. Open your own file to publish it.'); return }
    if (currentPublishedSlug && (await verifyPublishedLink())) {
      void copyPublishedLink()
      return
    }
    backstage = 'publish'
  }

  async function copyPublishedLink() {
    const slug = currentPublishedSlug
    if (!slug) return
    const url = `${location.origin}/d/${slug}`
    try {
      await navigator.clipboard.writeText(url)
      toast('info', `Published link copied: ${url}`)
    } catch {
      toast('info', `Published link: ${url}`)
    }
  }

  /** Publish form submitted: this document gets its own /d/<slug> URL.
   * Success stays on the Publish page, which now shows the link with
   * Copy/Open; failure keeps the form and what was typed. */
  async function submitPublish(title: string, slug: string) {
    if (!doc || publishing) return
    if (isSample) { toast('warning', 'Sample is read-only: Publish is disabled. Open your own file to publish it.'); return }
    publishing = true
    try {
      // A new document may not exist on disk yet: save it as a draft first.
      if (!(await saveDocument())) return
      if (!doc) return
      const scope = getStyleScope()
      const pqScope = pqScopeOf(doc.summary)
      // Re-publishing your own slug updates it: the slug is taken by
      // this same document (same published path, or the same source
      // file name after a re-upload), not by someone else's dashboard.
      let overwrite = currentPublishedSlug === slug
      if (!overwrite) {
        try {
          const existing = (await (await fetch(`/api/dashboards/${slug}`)).json()) as {
            status?: string
            data?: { path?: string; source?: string }
          }
          if (
            existing.status === 'ok' &&
            (existing.data?.path === doc.summary.path ||
              (existing.data?.source && cleanFileName(existing.data.source) === cleanFileName(doc.summary.fileName)))
          ) {
            overwrite = true
          }
        } catch {
          // Registry unreachable: publish as new and let the server decide.
        }
      }
      const published = await publishDashboard(slug, title, doc.summary.path, overwrite)
      pendingTitle = title
      publishedLink = { slug: published.slug, docId: doc.summary.docId, path: doc.summary.path }
      migratePqSteps(pqScope, `slug:${published.slug}`)
      migrateStyleScope(scope, published.slug)
      const url = `${location.origin}${published.url}`
      try {
        await navigator.clipboard.writeText(url)
        toast('info', overwrite ? `Updated: ${url} (copied)` : `Published: ${url} (copied)`)
      } catch {
        toast('info', overwrite ? `Updated: ${url}` : `Published: ${url}`)
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      fail(
        /already exists/i.test(message)
          ? `Slug "${slug}" is already taken. Choose a different slug.`
          : `Publish failed: ${message}`,
      )
    } finally {
      publishing = false
    }
  }

  function defaultQuery(): string {
    const t = doc?.tree.tables.find((x) => x.measures.length > 0) ?? null
    const m = t?.measures[0]
    const first = doc?.tree.tables[0]
    const body = m ? `ROW("${m.name.replaceAll('"', '""')}", [${m.name.replaceAll(']', ']]')}])` : first ? `ROW("Rows", COUNTROWS(${daxTableRef(first.name)}))` : '{ 1 }'
    return `// Write a DAX query and press Run (F5 or Ctrl+Enter). Right-click a table, column or measure\n// in the Data pane for quick queries. Queries are read-only.\nEVALUATE\n\t${body}\n`
  }

  function resetViews() {
    selected = null
    newObject = null
    calcItem = null
    calcGroup = null
    multiSelected = []
    renaming = null
    lastTableId = null
    details = null
    detailsError = null
    reportId = null
    pageId = null
    selectedVisualId = null
    pageFilters = null
    measureValues = null
    canvasInfo = null
    canvasIncoming = null
    canvasFilters = null
    navHistory = []
    webLink = null
    tableInfo = null
    diagram = null
    tmdl = null
    tmdlError = null
    tmdlPath = null
    tmdlSeq += 1
    daxSeq = 1
    daxTabs = [newTab(1, defaultQuery())]
    daxActive = 1
    powerQuery = null
    relationshipsOpen = false
    dateTableId = null
    enterDataDialog = null
    groupDialog = null
    fieldParamDialog = null
    whatIfDialog = null
    fieldParameter = null
    viewAsOpen = false
    manageRolesOpen = false
    perspectivesOpen = false
    translationsOpen = false
    explainTarget = null
    suggestOpen = false
  }

  const viewRestoreKey = (summary: { path: string; docId: string }) =>
    viewRestoreStorageKey({ publishedSlug, path: summary.path, docId: summary.docId, sessionToken: draftSessionToken })

  /** Workspace slug the shown document was opened under (its docId's
   * namespace), and a generation bumped for every different document
   * shown: docIds repeat across workspaces, so keying the canvas by
   * docId alone kept the sample's canvas state (slicer dropdown
   * intent, search edit, animated selection) for the first file
   * opened after detaching when both were `d1`. */
  let shownSlug: string | null = null
  let documentGeneration = $state(0)

  /** Shows an opened document; the previously shown one is closed in the backend. */
  function showDocument(views: LoadedDocument) {
    const summary = views.summary
    const previous = doc?.summary.docId
    const previousSlug = shownSlug
    const sameDoc = isSameShownDocument(
      previous ? { slug: previousSlug, docId: previous } : null,
      { slug: publishedSlug, docId: summary.docId },
    )
    if (!sameDoc) documentGeneration++
    shownSlug = publishedSlug
    // Where the user was (report/page/visual by name), kept across a
    // page reload so the reopened document lands on the same visual
    // with its saved selections, not the start page.
    const wasOn = sameDoc && report && page
      ? { report: report.name, page: page.name, visual: selectedVisual?.name ?? null }
      : parseViewRestore(sessionStorage.getItem(viewRestoreKey(summary)))
    backend.setCurrent(views, publishedSlug ?? '')
    // Styles are scoped to this document (slug, else cleaned path):
    // another file with the same report/page/visual names must not
    // inherit this document's per-visual styles, or vice versa.
    setStyleScope(scopeOf(summary))
    doc = views
    if (!sameDoc) {
      // A new, opened or reloaded document starts at Actual size
      // (100%), unless the user saved a zoom choice for this document
      // before — that choice wins. The same document shown again
      // (edit/undo) keeps the zoom already on screen.
      const key = zoomStorageKey(publishedSlug ?? summary.path, publishedSlug ? 'slug' : 'path')
      let saved: string | null = null
      try {
        saved = key ? localStorage.getItem(key) : null
      } catch {
        // Storage blocked: open at 100%.
      }
      const choice = zoomChoiceForDocument(saved)
      zoomMode = choice.mode
      zoomPercent = choice.percent
      effectiveZoom = choice.mode === 'custom' ? choice.percent : 100
      // The Model view zoom is per document too: it was one global
      // value, so a diagram fitted to ~50% in one document left the
      // next document (a blank Untitled included) opening at 50%
      // instead of the 100% default.
      modelZoom = 100
      clearStyleHistory()
      styleHist = styleHistoryState()
      undoTimeline.clear()
      timelineVersion++
    }
    // A reload must reopen the document on screen, not the last
    // auto-saved draft of a document opened before it. Each document
    // owns a draft slot keyed by its identity: showing this one
    // points the reload at its slot and leaves every other
    // document's draft (an Excel import's folder, say) untouched for
    // when it is reopened. Claimed on every show, not only a new
    // document: re-showing the document already open (recovery, a
    // reopen that landed on the same docId) must still point this
    // tab's reload at it, or the pointer kept naming whatever
    // document claimed it before and the reload lost this one.
    if (isWeb && !publishedSlug) {
      try {
        const identity = identityOf(summary)
        const slot = draftSlotForDocument(readDraftRegistry(), identity, summary.path)
        writeDraftSlot(identity, slotForShow(summary.path, slot))
      } catch {
        // Storage blocked: reload falls back to the welcome screen.
      }
    }
    // The user already chose to save or discard the previous document's edits (`confirmDiscard`).
    // Only in the same workspace: after a detach the previous document
    // lives under its slug, and closing its docId here would close the
    // new document when both workspaces use the same id.
    if (previous && previousSlug === publishedSlug && previous !== summary.docId)
      void backend.closeDocument(previous, true, publishedSlug ?? '')
    const keptCanvas = sameDoc ? { info: canvasInfo, filters: canvasFilters } : null
    resetViews()
    if (keptCanvas) {
      canvasInfo = keptCanvas.info
      canvasFilters = keptCanvas.filters
    }
    const restored = resolveViewRestore(wasOn, views.reports)
    if (restored) {
      reportId = restored.reportId
      pageId = restored.pageId
      selectedVisualId = restored.visualId
    }
    if (!sameDoc) readingTracker.reset()
    clearExternal()
    externalUntracked = null
    compare = null
    history = null
    void refreshHistory()
    run = null
    refreshPanelOpen = false
    csvTarget = null
    cacheNote = null
    templateNote = false
    backstage = null
    if (!sameDoc) {
      statuses = []
      statusesKnown = false
      statusesGeneration = -1
      statusesSeq++
    }
    saveError = ''
    partialSave = false
    savedAt = ''
    if (!sameDoc) {
      // A title renamed before publishing survives a reload: it is
      // stored per document identity (the draft path once the draft
      // materialised), not only in memory.
      pendingTitle = null
      if (isWeb && !publishedSlug) {
        try {
          const identity = identityOf(summary)
          const slot = draftSlotForDocument(readDraftRegistry(), identity, summary.path)
          pendingTitle = titleForDocument(parseTitleRegistry(localStorage.getItem(TITLE_KEY)), [
            identity,
            slot?.path ? documentIdentity({ publishedSlug: null, path: slot.path, docId: summary.docId, sessionToken: draftSessionToken }) : null,
          ])
        } catch {
          // Storage blocked: the file name shows, as before.
        }
      }
    }
    selectionBaseline.clear()
    selectionLatest.clear()
    selectionDirty = false
    clearAutosaveTimer()
    security = null
    perspectives = null
    cultures = null
    synonyms = null
    dataVersion += 1
    clearProblems()
    lintSoon.schedule()
    void loadSecurity(summary.docId)
    void loadDiagram(summary.docId)
    void refreshRecent()
    const c = summary.counts
    status = {
      message: `Opened ${cleanFileName(summary.fileName)}: ${plural(c.tables, 'table')}, ${plural(c.measures, 'measure')}, ${plural(c.reports, 'report')}`,
      isError: false,
    }
    if (summary.diagnostics.errors > 0) {
      toast('warning', `${plural(summary.diagnostics.errors, 'error')} while reading ${cleanFileName(summary.fileName)}. See the diagnostics panel.`)
    }
    if (c.reports === 0 && activeView === 'report') activeView = 'model'
    // Load what Power BI Desktop shows on open: a PBIX's saved data and a PBIP's local data cache
    // (no M), or a template's refresh (a PBIT saves no data). A PBIP without a cache stays empty.
    // The status answer comes first: a document adopted after a webview
    // reload already has its data, and refreshing it again could only
    // replace correct values (or fail over them).
    void (async () => {
      // The status answer for THIS document decides, never the derived
      // `dataLoaded` (which can still describe the previous document, or
      // stay unknown when the read failed): a PBIX must show its saved
      // data without a manual Refresh. Unknown still loads; a refresh
      // already running queues the load instead of dropping it.
      const loaded = await loadStatuses(summary.docId)
      if (summary.docId !== doc?.summary.docId || !backend.hasBackend) return
      const source = openLoadSource(summary)
      if (!source || openLoadAction(summary, loaded, refreshing) === 'skip') return
      templateNote = summary.format === 'pbit' && source === 'query' && views.tree.expressions.some((e) => e.isParameter)
      void startRefresh(null, source, true)
    })()
  }

  /** Opens `path`; asks first about unsaved edits unless the caller did (`confirmed`). */
  async function openPath(path: string, confirmed = false) {
    if (!confirmed && !(await confirmDiscard())) return
    const detached = await detachForOpen(path)
    const openContext = publishedSlug ?? ''
    const seq = ++openSeq
    busy = true
    busyLabel = `Opening ${cleanFileName(path)}…`
    status = { message: busyLabel, isError: false }
    try {
      const opened = await backend.openDocument(path)
      if (seq !== openSeq) {
        // A newer open (or a close) superseded this one and owns the
        // context now: drop this document, never roll back over it.
        if (opened.ok) void backend.closeDocument(opened.value.summary.docId, false, openContext)
        return
      }
      if (!opened.ok) {
        // The published document is still on screen: give it its
        // slug, title, mode and read-only state back instead of
        // stranding it detached at /app.
        rollbackPublished(detached)
        fail(opened.error)
        return
      }
      showDocument(opened.value)
    } catch (e) {
      if (seq === openSeq) {
        rollbackPublished(detached)
        fail(`Open failed: ${e instanceof Error ? e.message : String(e)}`)
      }
    } finally {
      if (seq === openSeq) busy = false
    }
  }

  /** Blank report, detaching from a published context first.
   * `false` when cancelled or creation failed (the detach is then
   * rolled back, so callers must not fall through to the document
   * still on screen — Get data imported into the sample that way). */
  async function newBlankDocument(): Promise<boolean> {
    if (!(await confirmDiscard())) return false
    const detached = detachPublished()
    busy = true
    busyLabel = 'Creating blank report…'
    try {
      const opened = await backend.newDocument()
      if (!opened.ok) {
        rollbackPublished(detached)
        fail(opened.error)
        return false
      }
      showDocument(opened.value)
      activeView = 'report'
      if (isWeb && !publishedSlug) {
        savedAt = ''
        saveError = ''
        partialSave = false
      }
      return true
    } catch (e) {
      rollbackPublished(detached)
      fail(`New blank report failed: ${e instanceof Error ? e.message : String(e)}`)
      return false
    } finally {
      busy = false
    }
  }

  /** Home → Get data / Excel workbook: always ends with the dialog
   * open (or a visible reason it cannot). Gating on `canEdit` alone
   * made the enabled ribbon button a no-op whenever the open
   * document had no local model or the shell was still in view
   * mode: `canEdit` bundles both, while the button is enabled on
   * backend alone. Leave view mode, and import into a blank
   * document when there is nothing editable to import into
   * (`newBlankDocument` still asks about unsaved edits first). */
  async function openGetData(initial: 'file' | 'url') {
    if (!backend.hasBackend) {
      fail('Get data needs the PowerBIN backend (desktop app or web server).')
      return
    }
    // The backstage (z-index above the dialog) must not cover it.
    backstage = null
    if (isSample || !doc || !localModel) {
      // Importing your own data leaves the sample (and any document
      // with nothing editable to import into): a blank report in
      // the default workspace, editable and auto-saved as a draft.
      // `newBlankDocument` detaches itself and rolls the detach
      // back when creation fails or is cancelled; falling through
      // then would open the dialog over the sample, editable.
      if (!(await newBlankDocument())) return
    } else if (viewMode) setViewMode(false)
    if (!doc) return
    if (!canEdit) {
      fail('Get data needs a document with a local model: keep the current document or discard it to import into a blank report.')
      return
    }
    activeView = 'report'
    getDataDialog = { initial }
  }

  /** A spreadsheet table was imported: select it and show the report. */
  async function spreadsheetImported(result: EnterDataOut) {
    getDataDialog = null
    // A fresh import must not inherit a deleted table's steps.
    if (doc) clearPqSteps(pqScopeOf(doc.summary), result.name)
    selected = result.tableId
    run = null
    cacheNote = null
    newObject = null
    activeView = 'report'
    // The status announces the imported table: it lands only after the
    // reload has put that table on screen, not over the closing dialog.
    await settleStatus(`Imported '${result.name}': ${result.rows} rows, ${result.columns.length} columns`, () => afterEdit())
    // Materialise the draft now, not after the auto-save debounce: an
    // imported table is the document's whole content, and a reload
    // inside the debounce (or during the converting save) reopened a
    // blank report because the bare-name slot had no path yet.
    if (isWeb && !viewMode && !isSample && doc && !publishedSlug) {
      // Allocate this document's draft folder up front: the page-hide
      // beacon write needs a folder to saveAs into, and a reload
      // before the auto-save chain allocated one had nowhere to land.
      const identity = identityOf(doc.summary)
      const slot = draftSlotForDocument(readDraftRegistry(), identity, doc.summary.path)
      if (!slot?.dir && !/[/\\]/.test(doc.summary.path)) {
        const dir = await newDraftDir().catch(() => null)
        if (dir) writeDraftSlot(identity, { path: slot?.path ?? null, dir })
      }
      clearAutosaveTimer()
      void autosaveGate.track(requestAutosave())
    }
    toast('info', `Imported '${result.name}' (${result.rows} rows). Add a Card or chart and bind its fields.`)
  }

  async function closeDocument() {
    if (!(await confirmDiscard())) return
    ++openSeq
    busy = false
    backstage = null
    await backend.closeDocument(undefined, true)
    setStyleScope(null)
    doc = null
    shownSlug = null
    clearStyleHistory()
    styleHist = styleHistoryState()
    undoTimeline.clear()
    timelineVersion++
    if (isWeb && !publishedSlug) {
      // Closed means closed: a reload must not reopen it. The
      // per-document slots stay, so reopening it from Recent still
      // finds its own draft folder.
      try {
        localStorage.removeItem(DRAFT_PATH_KEY)
        localStorage.removeItem(DRAFT_IDENTITY_KEY)
        sessionStorage.removeItem(DRAFT_IDENTITY_KEY)
      } catch {
        // Storage blocked: nothing was remembered either.
      }
    }
    history = null
    pendingTitle = null
    resetViews()
    clearExternal()
    compare = null
    diagnosticsOpen = false
    clearProblems()
    statuses = []
    statusesKnown = false
    security = null
    perspectives = null
    cultures = null
    synonyms = null
    run = null
    refreshPanelOpen = false
    csvTarget = null
    cacheNote = null
    templateNote = false
    status = { message: 'Ready', isError: false }
  }

  async function refreshRecent() {
    recent = await backend.recentFiles()
  }

  async function removeRecent(path: string | null) {
    recent = await backend.removeRecentFile(path)
  }

  let statusesGeneration = -1
  let statusesSeq = 0
  /** Reloads table statuses; resolves whether any table has data
   * (`null`: the read failed, so the caller must not assume either way).
   * Only the newest read applies: model edits (Enter data, an import)
   * materialise rows without bumping the data generation, so an older
   * read resolving late used to overwrite the fresh statuses with its
   * pre-edit answer and strand the status bar on "No data loaded"
   * over data that was already there. */
  async function loadStatuses(docId = doc?.summary.docId, attempt = 0): Promise<boolean | null> {
    const seq = ++statusesSeq
    const result = await backend.tableStatus()
    if (docId !== doc?.summary.docId) return null
    if (!result.ok) {
      // One retry: a failed status read must not leave "No data
      // loaded" standing over data that is already there.
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 800))
        if (docId === doc?.summary.docId) return loadStatuses(docId, 1)
      }
      return null
    }
    if (seq !== statusesSeq) return anyDataLoaded(statuses)
    if (result.value.generation < statusesGeneration) return anyDataLoaded(statuses)
    statusesGeneration = result.value.generation
    statuses = result.value.tables
    statusesKnown = true
    return anyDataLoaded(statuses)
  }

  /** The model's roles, perspectives, cultures, synonyms and the "View as" state (`security.roles`, `model.perspectives`, `model.cultures`, `model.synonyms`; no data needed). */
  async function loadSecurity(docId = doc?.summary.docId) {
    if (!docId || !backend.hasBackend || doc?.summary.modelStatus.availability !== 'local') return
    const [result, list, translated, terms] = await Promise.all([backend.securityRoles(), backend.perspectives(), backend.cultures(), backend.synonyms()])
    if (docId !== doc?.summary.docId) return
    security = result.ok ? result.value : null
    perspectives = list.ok ? list.value : null
    cultures = translated.ok ? translated.value : null
    synonyms = terms.ok ? terms.value : null
  }

  /** The Properties pane's Synonyms fields of a table, column or measure (`model.synonyms.set`, one undo step each). */
  function synonymsEdit(o: SynonymObject): SynonymsPropertyEdit | undefined {
    const fields = synonymFields(synonyms, o)
    if (fields.length === 0) return undefined
    return { fields, commit: (field, text) => setSynonyms(o, field, text) }
  }

  async function setSynonyms(o: SynonymObject, field: SynonymField, text: string): Promise<string | null> {
    if (!canEdit || !doc) return 'This document cannot be edited: it has no local model.'
    const params = synonymsParams(doc.summary.docId, field, o, text)
    const result = await ops.modelSynonymsSet(params)
    if (!result.ok) return result.error
    await settleStatus(synonymsMessage(o, result.value.culture?.name ?? field.culture, result.value.synonyms.length), () => afterEdit())
    return null
  }

  async function loadDiagram(docId: string) {
    const result = await ops.modelDiagram({ docId }, { latest: 'model-diagram' })
    if (docId === doc?.summary.docId && result.ok) diagram = result.value
  }

  /** Applies Model view layout edits (`model.diagram.update`) as one undo step. */
  async function updateDiagram(operations: DiagramOperation[], label: string): Promise<ModelDiagramOut | null> {
    if (!canEdit || !doc) return null
    const docId = doc.summary.docId
    const result = await ops.modelDiagramUpdate({ docId, operations, label })
    if (docId !== doc?.summary.docId) return null
    if (!result.ok) {
      fail(result.error)
      return null
    }
    diagram = result.value.diagram
    status = { message: label, isError: false }
    undoTimeline.push({ kind: 'doc', label })
    timelineVersion++
    autosaveGate.edited(docId)
    scheduleAutosave()
    await refreshHistory()
    return result.value.diagram
  }

  async function loadTmdl() {
    if (!doc || tmdl || tmdlLoading) return
    const docId = doc.summary.docId
    const mine = ++tmdlSeq
    tmdlLoading = true
    const result = await backend.tmdlView()
    if (mine !== tmdlSeq) {
      // Invalidated mid-load (edit/save): the result is stale; reload fresh
      // instead of showing pre-edit scripts until the next edit.
      tmdlLoading = false
      if (activeView === 'tmdl') void loadTmdl()
      return
    }
    tmdlLoading = false
    if (docId !== doc?.summary.docId) return
    if (result.ok) {
      tmdl = result.value
      tmdlError = null
      const table = owners.get(selected ?? -1)
      tmdlPath = (table && result.value.files.find((f) => f.table === table.name)?.path) ?? tmdlPath
    } else tmdlError = result.error
  }

  /** Table data changed (refresh, CSV load, derived column, View as): reload statuses and views. */
  async function dataChanged() {
    dataVersion += 1
    // A refresh re-applies an active view; it may now fail closed (`viewAs.error`).
    if (security?.viewAs.active) void loadSecurity()
    lintSoon.schedule()
    await loadStatuses()
  }

  // ---------------------------------------------------------------------------------------------
  // Linter after edits (M10.11): `doc.lint` of the document as edited, in the backend (off the UI
  // thread), debounced and cancellable (a newer run supersedes an older one); the findings show
  // in the diagnostics panel's Problems tab and the status bar.
  // ---------------------------------------------------------------------------------------------

  const lintSoon = debounce(() => void lintDocument(), LINT_DELAY_MS)
  let lintSeq = 0

  async function lintDocument() {
    const docId = doc?.summary.docId
    if (!docId || !backend.hasBackend) return
    const seq = ++lintSeq
    linting = true
    const result = await ops.docLint({ docId }, { latest: 'lint' })
    // A newer run (or a close) superseded this one: its answer is dropped.
    if (seq !== lintSeq || docId !== doc?.summary.docId) return
    linting = false
    // A lint that fails keeps the last findings; the status bar is for the user's own actions.
    if (result.ok) problems = toProblems(result.value.findings)
  }

  function clearProblems() {
    lintSoon.cancel()
    ++lintSeq
    problems = null
    linting = false
  }

  // ---------------------------------------------------------------------------------------------
  // Editing: formula bar, Properties pane, undo / redo, File → Save / Save as
  // ---------------------------------------------------------------------------------------------

  // Overlapping history/view reloads: only the newest started one may
  // apply (see LatestWins) — an older read resolving late repainted the
  // previous step's fields and undo/redo labels until the next action.
  const historyGate = new editing.HistoryGate<DocumentHistory>()
  const viewReloads = new LatestWins()

  async function refreshHistory() {
    const docId = doc?.summary.docId
    if (!docId || !backend.hasBackend) return
    const token = historyGate.next()
    const result = await backend.history()
    if (docId !== doc?.summary.docId) {
      historyGate.fail(token, history)
      return
    }
    const apply = result.ok ? historyGate.offer(token, history, result.value) : historyGate.fail(token, history)
    if (apply) history = apply
  }

  /**
   * Run `settle` (the views reload that moves tabs/canvas to the new
   * state), then announce `message` in the status bar. Announcing
   * first left "Added Page 2" / "Renamed page…" / "Undid …" standing
   * over the old tab and canvas until the reload landed — the status
   * described a screen the user could not see yet. A status set while
   * settling (a reload failure) wins over the success message.
   */
  async function settleStatus(message: string, settle: () => Promise<void>): Promise<void> {
    const before = status
    await settle()
    if (status === before) status = { message, isError: false }
  }

  /** The document changed (edit, undo, redo, Save as): reload its views and keep the selection.
   * `source` keeps the undo timeline honest: a save-as conversion is
   * not a new undo step, and undo/redo move the pointer in
   * stepHistory, not here. */
  async function afterEdit(source: 'edit' | 'undo' | 'redo' | 'save' = 'edit', label?: string) {
    if (!doc) return
    // The edit is already applied in the backend: schedule its
    // auto-save now, not after the views reload. The reload can be
    // superseded by a newer one (an edit made during an auto-save's
    // own afterEdit('save'), say) and the early return below then
    // dropped the schedule entirely — the page/slicer/Power Query
    // edit was never written and a reload lost it. The debounce and
    // the fresh dirty check in autosave() keep this from writing a
    // clean document.
    autosaveGate.edited(doc.summary.docId)
    scheduleAutosave()
    if (source === 'edit') {
      undoTimeline.push({ kind: 'doc', label })
      timelineVersion++
    }
    const mine = viewReloads.next()
    const docId = doc.summary.docId
    const selectedVisualName = selectedVisual?.name ?? null
    const reportName = report?.name ?? null
    const pageName = page?.name ?? null
    // A selected model object the edit removed (a deleted hierarchy, a removed level) is unselected.
    const selectedModelObject = selected != null && owners.has(selected)
    // History labels refresh in parallel with the views reload, not after
    // it: serialising them left undo/redo one step behind on screen.
    const historyRefresh = refreshHistory()
    const views = await backend.loadViews(docId)
    if (docId !== doc?.summary.docId) return
    // A newer edit's reload started while this one read: its views are
    // the latest, and applying these would repaint the previous step
    // (bound fields, wells, canvas) until the next action. The edit
    // itself still needs its auto-save (scheduled above; re-arm here
    // in case the newer reload was a save that already wrote).
    if (!viewReloads.isCurrent(mine)) {
      scheduleAutosave()
      return
    }
    if (!views.ok) {
      fail(views.error)
      scheduleAutosave()
      return
    }
    backend.setCurrent(views.value, publishedSlug ?? '')
    // Save as / draft materialisation moved the document: its styles
    // follow it to the new path instead of resetting on reload.
    // adoptStyleScope migrates BEFORE switching; the old order set
    // the new scope first, so the migration check below it could
    // never fire and every design reverted at the draft path.
    const scope = scopeOf(views.value.summary)
    const previousPqScope = doc ? pqScopeOf(doc.summary) : null
    adoptStyleScope(scope)
    // Draft materialisation / Save as moved this same document: its
    // steps follow its identity to the new path.
    if (previousPqScope !== null) migratePqSteps(previousPqScope, pqScopeOf(views.value.summary))
    doc = views.value
    tmdl = null
    tmdlError = null
    tmdlSeq += 1
    if (activeView === 'tmdl') void loadTmdl()
    void loadDiagram(docId)
    void loadSecurity(docId)
    if (selected != null && selectedModelObject && !owners.has(selected)) {
      selected = null
      details = null
      detailsError = null
      ++detailsSeq
    } else if (selected != null) void select(selected)
    // Report/page/visual ids can change across an edit or undo (a
    // restored page or visual is a new object): remap by name so the
    // canvas stays on the same page instead of falling back to the
    // start page with the selections wiped.
    const nextReportId = idByName(views.value.reports, reportName)
    if (nextReportId != null) reportId = nextReportId
    const nextPage = views.value.reports.find((r) => r.id === reportId)?.pages ?? []
    const nextPageId = idByName(nextPage, pageName)
    if (nextPageId != null) pageId = nextPageId
    if (selectedVisualName) {
      const restored = page?.visuals.find((v) => v.name === selectedVisualName)
      if (restored && restored.id !== selectedVisualId) selectedVisualId = restored.id
      else if (!restored) selectedVisualId = null
    }
    // A save writes the same data back: bumping the data version
    // here re-rendered the whole page and refetched every animated
    // visual after each converting auto-save / Save as, holding
    // stale values (and labels-only Count=1 payloads) on screen
    // for seconds over a document that had not changed.
    if (source === 'save') await historyRefresh
    else await Promise.all([historyRefresh, dataChanged()])
    if (doc) autosaveGate.edited(doc.summary.docId)
    scheduleAutosave()
  }

  // Auto-save (web): published dashboards save back to their slug;
  // unpublished documents save to a stable server draft (remembered in
  // this browser and reopened on reload), so Enter data and imported
  // tables are not lost. Edits are written after a short debounce.
  let autosaveTimer: ReturnType<typeof setTimeout> | null = null
  const autosaveGate = new AutosaveGate()
  /** Reading state (slicer selections, changed filters) not yet saved
   * with the file: a selection-only change auto-saves too. */
  const readingTracker = new ReadingStateTracker()
  /** Dashboard interactions, counted so each one is a distinct
   * reading-state change for the tracker (see markDirty). */
  let dashboardInteractSeq = 0
  // Reader state (slicer/filter selections) per page: the first render is
  // the saved baseline; a later change is unsaved reader state that
  // auto-save must persist even though the document itself is not dirty,
  // or a reload restores the slicers to All.
  const selectionBaseline = new Map<string, string>()
  const selectionLatest = new Map<string, string>()
  let selectionDirty = $state(false)
  /** Encoded per-page selection snapshot, captured before a write. */
  function selectionSnapshot(): string {
    return JSON.stringify([...selectionLatest.entries()].sort((a, b) => a[0].localeCompare(b[0])))
  }
  function refreshSelectionDirty() {
    selectionDirty = [...selectionLatest.entries()].some(
      ([key, sig]) => selectionBaseline.has(key) && selectionBaseline.get(key) !== sig,
    )
    return selectionDirty
  }
  function noteSelectionSaved(snapshotAtStart: string) {
    // Only the pages in the snapshot were written; clearing every
    // baseline (the old code) also forgave a selection made on
    // another page during the write.
    try {
      for (const [key, sig] of JSON.parse(snapshotAtStart) as Array<[string, string]>)
        selectionBaseline.set(key, sig)
    } catch {
      // Unreadable snapshot: keep baselines; dirty state re-derives.
    }
    if (refreshSelectionDirty()) scheduleAutosave()
  }
  let savedAt = $state('')
  let saveError = $state('')
  /** The last write saved the report edits but not the model edits
   * (PBIX write-back): saveError holds the warning, the bar offers
   * Save as project, and leaving the page asks first. */
  let partialSave = $state(false)
  /** An auto-save debounce is counting down (title-bar state). */
  let autosavePending = $state(false)
  const TITLE_KEY = 'powerbin.documentTitles'
  const DRAFT_DIR_KEY = 'powerbin.draftDir'
  const DRAFT_PATH_KEY = 'powerbin.draftPath'
  const DRAFT_REGISTRY_KEY = 'powerbin.drafts'
  const DRAFT_IDENTITY_KEY = 'powerbin.draftIdentity'
  const DRAFT_DIR_OWNER_KEY = 'powerbin.draftDirOwner'

  function readDraftRegistry() {
    try {
      return parseDraftRegistry(localStorage.getItem(DRAFT_REGISTRY_KEY))
    } catch {
      return {}
    }
  }

  /** Records `identity`'s draft slot and points the reload at it; the
   * legacy keys mirror the slot for older builds. Other documents'
   * slots are never touched. The pointer is also kept per tab
   * (sessionStorage survives this tab's reload): the localStorage
   * pointer is shared by every tab, so a blank/other document shown
   * elsewhere claimed it and reloading this tab lost its document. */
  function writeDraftSlot(identity: string, slot: DraftSlot) {
    const registry = upsertDraftSlot(readDraftRegistry(), identity, slot)
    localStorage.setItem(DRAFT_REGISTRY_KEY, JSON.stringify(registry))
    localStorage.setItem(DRAFT_IDENTITY_KEY, identity)
    try {
      sessionStorage.setItem(DRAFT_IDENTITY_KEY, identity)
    } catch {
      // Storage blocked: the browser-wide pointer still applies.
    }
    if (slot.path) localStorage.setItem(DRAFT_PATH_KEY, slot.path)
    else localStorage.removeItem(DRAFT_PATH_KEY)
    if (slot.dir) {
      localStorage.setItem(DRAFT_DIR_KEY, slot.dir)
      localStorage.setItem(DRAFT_DIR_OWNER_KEY, identity)
    } else {
      localStorage.removeItem(DRAFT_DIR_KEY)
      localStorage.removeItem(DRAFT_DIR_OWNER_KEY)
    }
  }

  function currentDraftIdentity(): string | null {
    return doc
      ? identityOf(doc.summary)
      : null
  }
  function clearAutosaveTimer() {
    if (autosaveTimer) { clearTimeout(autosaveTimer); autosaveTimer = null }
    autosavePending = false
  }
  /** Allocate this document's draft folder before the debounce fires:
   * the page-hide beacon can only saveAs into a folder that already
   * exists in the slot, so a PBIT/blank/Excel document edited and
   * reloaded inside its first debounce had nowhere to land (the
   * spreadsheet import already allocated up front; a plain edit did
   * not). File-backed PBIP/PBIX save in place and need no folder. */
  let draftDirAllocating = ''
  function ensureDraftDir() {
    if (!isWeb || viewMode || isSample || !doc || publishedSlug) return
    const summary = doc.summary
    if ((editing.canSaveInPlace(summary.format) || summary.format === 'pbix') && /[/\\]/.test(summary.path)) return
    const identity = identityOf(summary)
    const slot = draftSlotForDocument(readDraftRegistry(), identity, summary.path)
    if (slot?.dir || draftDirAllocating === identity) return
    draftDirAllocating = identity
    void newDraftDir()
      .then((dir) => {
        if (dir && doc && identityOf(doc.summary) === identity) {
          const current = draftSlotForDocument(readDraftRegistry(), identity, doc.summary.path)
          if (!current?.dir) writeDraftSlot(identity, { path: current?.path ?? null, dir })
        }
      })
      .catch(() => null)
      .finally(() => {
        if (draftDirAllocating === identity) draftDirAllocating = ''
      })
  }
  function scheduleAutosave() {
    if (!isWeb || viewMode || isSample || !doc) return
    if (autosaveTimer) clearTimeout(autosaveTimer)
    const docId = doc.summary.docId
    const revision = history?.revision ?? 0
    if (autosaveGate.isSuppressed(docId, revision)) { autosavePending = false; return }
    ensureDraftDir()
    autosavePending = true
    autosaveTimer = setTimeout(() => {
      autosaveTimer = null
      autosavePending = false
      if (docId !== doc?.summary.docId || autosaveGate.isSuppressed(docId, history?.revision ?? 0)) return
      void autosaveGate.track(requestAutosave())
    }, 2000)
  }
  // One trailing auto-save queues behind a write in flight instead
  // of being dropped by the `saving` guard (a selection made during
  // a multi-second PBIX write was then never saved until the next
  // edit, and a reload in between lost it).
  const autosaveRunner = new TrailingRunner()
  function requestAutosave(): Promise<void> {
    return autosaveRunner.run(autosave).then(() => undefined)
  }
  let persistSkippedWarned = ''
  function warnPersistSkipped(skipped: string[]) {
    if (skipped.length === 0) return
    const message = `Slicer selection not saved with the file: ${skipped[0]}`
    if (message === persistSkippedWarned) return
    persistSkippedWarned = message
    toast('warning', message)
  }
  /** Whether the backend document has unsaved edits, read fresh: the
   * shown `history` can be a stale clean answer from before the edit
   * (its refresh races the edit's), and trusting it skipped the
   * auto-save of a page/Power Query edit until the next edit — a
   * reload in between lost it. Falls back to the shown history when
   * the read fails. */
  async function documentDirty(): Promise<boolean> {
    const result = await backend.history()
    if (result.ok) {
      if (editing.acceptHistory(history, result.value)) history = result.value
      return result.value.dirty
    }
    return history?.dirty ?? false
  }

  async function autosave() {
    if (!doc || isSample) return
    // A manual save in flight: wait it out, then re-check dirtiness
    // (it may have written this very state).
    while (saving) await new Promise((r) => setTimeout(r, 100))
    if (!doc) return
    const docId = doc.summary.docId
    if (!(await documentDirty()) && !readingTracker.isDirty && !selectionDirty) return
    if (docId !== doc?.summary.docId) return
    if (!publishedSlug) return autosaveDraft()
    saving = true
    const sigAtStart = selectionSnapshot()
    const readingSigAtStart = readingTracker.signature
    let persistSkipped: string[] = []
    let okSaved = false
    let failure = ''
    let partialWarning: string | null = null
    try {
      const persisted = await backend.persistState()
      if (!persisted.ok) throw new Error(persisted.error)
      persistSkipped = persisted.value.skipped
      if ((editing.canSaveInPlace(doc.summary.format) || doc.summary.format === 'pbix') && doc.summary.path.includes('/')) {
        // PBIP saves in place; a published PBIX saves back into its own
        // .pbix on the server (report edits only, embedded data kept).
        // Converting it to a PBIP project here — the old auto-save —
        // dropped the embedded data and left every visual "No data".
        const r = await backend.save(true)
        okSaved = r.ok
        if (!r.ok) failure = r.error
        else partialWarning = partialSaveWarning(r.value)
      } else {
        // Other formats (PBIT etc., no embedded data to lose): write the
        // project into the published folder and point the registry at
        // it, so reloads open the saved version.
        const info = (await (await fetch(`/api/dashboards/${publishedSlug}`)).json()) as {
          data?: { path?: string; title?: string }
        }
        const path = info.data?.path ?? ''
        const dir = path.replace(/\/[^/]+$/, '')
        const r = await backend.saveAs(dir, true)
        if (!r.ok) failure = r.error
        if (r.ok) {
          const pbip = `${r.value.projectDir.replace(/[\\/]+$/, '')}/${r.value.pbipFile}`
          await publishDashboard(publishedSlug, info.data?.title ?? publishedSlug, pbip, true)
          okSaved = true
        }
      }
    } catch (e) {
      failure = e instanceof Error ? e.message : String(e)
    } finally {
      saving = false
    }
    if (docId !== doc?.summary.docId) return
    if (okSaved) {
      // A selection made during the write was not in it: it stays
      // dirty and auto-saves again instead of vanishing on reload.
      // So does a document edit made during the write, whose own
      // schedule the write may have superseded — unless the write was
      // partial (model edits a PBIX cannot hold): the document stays
      // dirty by design, and rescheduling would rewrite the PBIX
      // every debounce until the user acts. The next edit schedules
      // again; the bar and the leave-page prompt carry the warning.
      if (readingTracker.markSaved(readingSigAtStart)) scheduleAutosave()
      noteSelectionSaved(sigAtStart)
      if (!partialWarning && (await documentDirty())) scheduleAutosave()
      warnPersistSkipped(persistSkipped)
      savedAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      if (partialWarning) {
        const changed = partialWarning !== saveError
        saveError = partialWarning
        partialSave = true
        status = { message: partialWarning, isError: true }
        if (changed) toast('warning', partialWarning)
      } else {
        saveError = ''
        partialSave = false
        status = { message: `Saved ${savedAt}`, isError: false }
      }
      void refreshHistory()
    } else {
      // Never fail silently: the indicator must not keep claiming
      // "Auto-save on" when the edit was not written (e.g. a legacy
      // PBIX layout whose visuals cannot be saved yet).
      const clean = autosaveErrorMessage(failure || 'unknown error')
      const changed = clean !== saveError
      saveError = clean
      partialSave = false
      status = { message: saveError, isError: true }
      if (changed) toast('error', saveError)
    }
  }

  /** Auto-save an unpublished web document into its server draft. */
  async function autosaveDraft() {
    if (!doc) return
    // A save in flight: wait it out instead of dropping this write
    // (a manual Save during an auto-save reported success while the
    // draft was never written).
    while (saving) await new Promise((r) => setTimeout(r, 100))
    if (!doc) return
    const docId = doc.summary.docId
    const identity = currentDraftIdentity()
    const sigAtStart = selectionSnapshot()
    const readingSigAtStart = readingTracker.signature
    saving = true
    let failure = ''
    let partialWarning: string | null = null
    let persistSkipped: string[] = []
    try {
      const persisted = await backend.persistState()
      if (!persisted.ok) throw new Error(persisted.error)
      persistSkipped = persisted.value.skipped
      if ((editing.canSaveInPlace(doc.summary.format) || doc.summary.format === 'pbix') && doc.summary.path.includes('/')) {
        // PBIP in place; PBIX back into its own file (embedded data
        // kept) — converting a PBIX draft to PBIP would drop its data.
        const r = await backend.save(true)
        if (!r.ok) failure = r.error
        else partialWarning = partialSaveWarning(r.value)
        if (r.ok && identity) {
          const slot = draftSlotForDocument(readDraftRegistry(), identity, doc.summary.path)
          writeDraftSlot(identity, { path: doc.summary.path, dir: slot?.dir ?? null })
        }
      } else {
        // Only this document's own draft folder may be reused: the
        // shared slot let a converting PBIX write its project into
        // the Excel draft's folder and overwrite it.
        const slot = identity
          ? draftSlotForDocument(readDraftRegistry(), identity, doc.summary.path)
          : null
        let dir = identity
          ? reusableDraftDir({
              identity,
              path: doc.summary.path,
              slot,
              legacyDir: localStorage.getItem(DRAFT_DIR_KEY),
              legacyOwner: localStorage.getItem(DRAFT_DIR_OWNER_KEY),
            })
          : null
        if (!dir) dir = await newDraftDir()
        if (identity) writeDraftSlot(identity, { path: slot?.path ?? null, dir })
        const r = await backend.saveAs(dir, true)
        if (!r.ok) failure = r.error
        else {
          const pbip = `${r.value.projectDir.replace(/[\\/]+$/, '')}/${r.value.pbipFile}`
          if (identity) writeDraftSlot(identity, { path: pbip, dir })
          // The document is a PBIP project now; refresh its summary.
          saving = false
          await afterEdit('save')
          saving = true
        }
      }
    } catch (e) {
      failure = e instanceof Error ? e.message : String(e)
    } finally {
      saving = false
    }
    if (docId !== doc?.summary.docId) return
    if (!failure) {
      if (readingTracker.markSaved(readingSigAtStart)) scheduleAutosave()
      noteSelectionSaved(sigAtStart)
      warnPersistSkipped(persistSkipped)
      savedAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      await documentSaved()
      if (partialWarning) {
        // documentSaved cleared the warning state; restore it: the
        // model edits are still unsaved (see autosave()).
        const changed = partialWarning !== saveError
        saveError = partialWarning
        partialSave = true
        status = { message: partialWarning, isError: true }
        if (changed) toast('warning', partialWarning)
      } else {
        saveError = ''
        partialSave = false
        status = { message: `Saved draft ${savedAt}`, isError: false }
        // An edit made during the write was not in it.
        if (docId === doc?.summary.docId && (await documentDirty())) scheduleAutosave()
      }
    } else {
      const clean = autosaveErrorMessage(failure)
      const changed = clean !== saveError
      saveError = clean
      partialSave = false
      status = { message: saveError, isError: true }
      if (changed) toast('error', saveError)
    }
  }

  /** Rename the dashboard/document title (slug unchanged). */
  async function renameTitle(name?: string) {
    if (!doc) return
    const current = displayTitle ?? displayDocName(doc.summary.fileName)
    const title = (name ?? (await swalPrompt(publishedSlug ? 'Rename dashboard' : 'Rename document', current, publishedSlug ? 'Dashboard title' : 'Document title')))?.trim()
    if (!title || title === current) return
    if (publishedSlug) {
      try {
        await renameDashboard(publishedSlug, title)
        publishedTitle = title
        toast('info', `Renamed to "${title}"`)
        status = { message: `Renamed to ${title}`, isError: false }
      } catch (e) {
        fail(e instanceof Error ? e.message : String(e))
      }
    } else {
      pendingTitle = title
      if (isWeb) {
        try {
          const identity = identityOf(doc.summary)
          const slot = draftSlotForDocument(readDraftRegistry(), identity, doc.summary.path)
          const registry = withDocumentTitle(parseTitleRegistry(localStorage.getItem(TITLE_KEY)), [
            identity,
            slot?.path ? documentIdentity({ publishedSlug: null, path: slot.path, docId: doc.summary.docId, sessionToken: draftSessionToken }) : null,
          ], title)
          localStorage.setItem(TITLE_KEY, JSON.stringify(registry))
        } catch {
          // Storage blocked: the title lasts for this session only.
        }
      }
      toast('info', `Title set to "${title}" — Publish will offer it as the dashboard title`)
      status = { message: `Title: ${title} (not published yet)`, isError: false }
    }
  }

  /** Options → CURRENT FILE (Auto date/time) changed the document as one undo step. */
  async function fileOptionChanged(message: string) {
    await settleStatus(message, () => afterEdit())
  }

  /** Applies `edits` as one undo step; resolves an error message, or `null` once the views show it. */
  async function applyEdits(edits: Edit[], label: string): Promise<string | null> {
    if (!canEdit) return 'This document cannot be edited: it has no local model.'
    const result = await backend.applyEdits(edits, label)
    if (!result.ok) return result.error
    const warnings = [...(result.value.warnings ?? [])]
    if (edits.some((edit) => edit.type === 'updateColumn' && edit.dataType != null)) {
      warnings.push(...modeling.conversionWarnings(result.value.recalculated ?? []))
    }
    await settleStatus(label, () => afterEdit())
    if (warnings.length > 0) toast('warning', `${label}.${warnings.map((w) => ` Note: ${w}.`).join('')}`)
    return null
  }

  /**
   * Rename (Table view column menu, Column tools and Table tools → Name): `model.object.rename`,
   * one undo step; DAX, M and report fields that use the object follow. Resolves an error or `null`.
   */
  async function renameObject(objectId: number, name: string, newName: string): Promise<string | null> {
    if (!canEdit || !doc) return 'This document cannot be edited: it has no local model.'
    const isTable = doc.tree.tables.some((t) => t.id === objectId)
    const result = await ops.modelObjectRename({ docId: doc.summary.docId, objectId, newName })
    if (!result.ok) return result.error
    const out = result.value
    const rewritten = out.rewrites.length + (out.mRewrites?.length ?? 0)
    if (isTable) renamePqSteps(pqScopeOf(doc.summary), name, out.newName)
    await settleStatus(
      `Renamed '${name}' to '${out.newName}'${rewritten > 0 ? ` (${plural(rewritten, 'expression')} updated)` : ''}`,
      () => afterEdit(),
    )
    if (out.warnings.length > 0) toast('warning', `Renamed '${name}'.${out.warnings.map((w) => ` Note: ${w}.`).join('')}`)
    return null
  }

  /**
   * Delete (the Data pane's "Delete from model", the Table view's column menu, the Model view's
   * Delete key, the Properties pane; M10.1): the dry run of `model.<kind>.delete` says what refers
   * to the object and breaks and what goes with it, the shared delete confirmation lists them
   * grouped by kind, and Delete applies it as one undo step (a column's relationships, hierarchy
   * levels and sort orders go with it: `cascade`). The backend's refusal (a data column) shows in
   * the status bar.
   */
  async function deleteObject(kind: DeleteKind, id: number) {
    if (!canEdit || !doc) {
      fail('This document cannot be edited: it has no local model.')
      return
    }
    const docId = doc.summary.docId
    const check = await checkDelete(docId, kind, id)
    if (typeof check === 'string') {
      fail(check)
      return
    }
    if (docId !== doc?.summary.docId || !(await confirmDelete(check)) || docId !== doc?.summary.docId) return
    const error = await applyDelete(docId, check)
    if (error) {
      fail(error)
      return
    }
    if (selected === check.id) {
      selected = null
      details = null
      detailsError = null
      ++detailsSeq
    }
    // A later table reusing this name must not inherit its steps.
    if (check.kind === 'table' && doc) clearPqSteps(pqScopeOf(doc.summary), check.name)
    await settleStatus(
      check.kind === 'relationship' ? `Deleted the relationship ${check.name}` : `Deleted ${check.kind} '${check.name}'`,
      () => afterEdit(),
    )
  }

  /** The dry run of a delete: what refers to the object and what goes with it, or an error message. */
  async function checkDelete(docId: string, kind: DeleteKind, id: number): Promise<DeletionCheck | string> {
    if (kind === 'measure') {
      const r = await ops.modelMeasureDelete({ docId, measureId: id, dryRun: true })
      if (!r.ok) return r.error
      return { kind, id, name: r.value.name, table: r.value.table, dependents: r.value.dependents ?? [], removed: [], warnings: r.value.warnings, cascade: false }
    }
    if (kind === 'relationship') {
      const r = await ops.modelRelationshipDelete({ docId, relationshipId: id, dryRun: true })
      if (!r.ok) return r.error
      return { kind, id, name: relationshipName(r.value.from, r.value.to), table: null, dependents: r.value.dependents ?? [], removed: [], warnings: r.value.warnings, cascade: false }
    }
    const r =
      kind === 'table'
        ? await ops.modelTableDelete({ docId, tableId: id, dryRun: true })
        : kind === 'column'
          ? await ops.modelColumnDelete({ docId, columnId: id, dryRun: true })
          : await ops.modelHierarchyDelete({ docId, hierarchyId: id, dryRun: true })
    if (!r.ok) return r.error
    const v = r.value
    return { kind, id, name: v.name, table: kind === 'table' ? null : v.table, dependents: v.dependents, removed: v.removed, warnings: v.warnings, cascade: v.requiresCascade }
  }

  /** The delete itself, one undo step; resolves an error message, or `null`. */
  async function applyDelete(docId: string, check: DeletionCheck): Promise<string | null> {
    const id = check.id
    const r =
      check.kind === 'table'
        ? await ops.modelTableDelete({ docId, tableId: id })
        : check.kind === 'column'
          ? await ops.modelColumnDelete({ docId, columnId: id, cascade: check.cascade })
          : check.kind === 'measure'
            ? await ops.modelMeasureDelete({ docId, measureId: id })
            : check.kind === 'hierarchy'
              ? await ops.modelHierarchyDelete({ docId, hierarchyId: id })
              : await ops.modelRelationshipDelete({ docId, relationshipId: id })
    return r.ok ? null : r.error
  }

  /** Shows the delete confirmation; resolves `true` for Delete, `false` for Cancel or Esc. */
  function confirmDelete(check: DeletionCheck): Promise<boolean> {
    backstage = null
    return new Promise((resolve) => {
      deletion?.resolve(false)
      deletion = { check, resolve }
    })
  }

  function answerDelete(confirmed: boolean) {
    const d = deletion
    deletion = null
    d?.resolve(confirmed)
  }

  /** What the app can delete: a table, column, measure, hierarchy or relationship, with its name. */
  function deleteTargetOf(id: number): { kind: DeleteKind; name: string; blocker: string | null } | null {
    if (!doc) return null
    const relationship = doc.tree.relationships.find((r) => r.id === id)
    if (relationship) {
      const name = relationshipName({ table: relationship.fromTable, column: relationship.fromColumn }, { table: relationship.toTable, column: relationship.toColumn })
      return { kind: 'relationship', name, blocker: null }
    }
    const table = owners.get(id)
    if (!table) return null
    if (table.id === id) return { kind: 'table', name: table.name, blocker: null }
    const column = table.columns.find((c) => c.id === id)
    if (column) return { kind: 'column', name: column.name, blocker: columnDeleteBlocker(column) }
    const measure = table.measures.find((m) => m.id === id)
    if (measure) return { kind: 'measure', name: measure.name, blocker: null }
    const hierarchy = table.hierarchies.find((h) => h.id === id)
    return hierarchy ? { kind: 'hierarchy', name: hierarchy.name, blocker: null } : null
  }

  /** "Delete from model" of the Data pane's context menu and the Properties pane. */
  function deleteAction(id: number): { id: number; enabled: boolean; title: string; run: () => void } | null {
    const target = deleteTargetOf(id)
    if (!target) return null
    const blocker = canEdit ? target.blocker : 'Needs a document with a local model'
    const what = target.kind === 'relationship' ? `the relationship ${target.name}` : `the ${target.kind} '${target.name}'`
    return { id, enabled: blocker === null, title: blocker ?? `Delete ${what} from the model`, run: () => void deleteObject(target.kind, id) }
  }

  function deleteItem(id: number): MenuItem[] {
    const action = deleteAction(id)
    return action ? [{ label: 'Delete from model', icon: 'close', enabled: action.enabled, title: action.title, onclick: action.run }] : []
  }

  /** Manage relationships: `model.relationship.validate` of a change before it is applied. */
  async function validateRelationship(check: RelationshipEditParam): Promise<modeling.Validation | string> {
    if (!canEdit || !doc) return 'This document cannot be edited: it has no local model.'
    const result = await ops.modelRelationshipValidate({ docId: doc.summary.docId, edit: check })
    if (!result.ok) return result.error
    return {
      errors: result.value.errors.map((i) => i.message),
      warnings: result.value.warnings.map((i) => i.message),
      suggested: modeling.suggestionOf(result.value.suggested),
    }
  }

  /** Manage relationships → Delete: what uses the relationship (`model.relationship.delete` dry run). */
  async function relationshipDependents(relationshipId: number): Promise<DependentOut[] | string> {
    if (!canEdit || !doc) return 'This document cannot be edited: it has no local model.'
    const result = await ops.modelRelationshipDelete({ docId: doc.summary.docId, relationshipId, dryRun: true })
    return result.ok ? (result.value.dependents ?? []) : result.error
  }

  /** Manage relationships → Autodetect: `model.relationship.detect` creates what it finds, one undo step. */
  async function detectRelationships(): Promise<string> {
    if (!canEdit || !doc) return 'This document cannot be edited: it has no local model.'
    const docId = doc.summary.docId
    const result = await ops.modelRelationshipDetect({ docId, apply: true })
    if (!result.ok) return result.error
    const found = result.value.relationships.length
    const message = modeling.detectMessage(found)
    const unloaded = result.value.unloaded.length > 0 ? ` Not looked at (no data loaded; refresh first): ${result.value.unloaded.join(', ')}.` : ''
    if (docId !== doc?.summary.docId) return message
    if (result.value.applied) {
      await settleStatus(`Autodetect: ${message}`, () => afterEdit())
    }
    return `${message}${unloaded}`
  }

  /** The formula bar's `Name = expression`: a rename and the new expression as one undo step. */
  async function commitFormula(text: string): Promise<string | null> {
    const f = formula
    if (!f) return 'Select a measure, calculated column or calculated table first.'
    if (f.target === 'new') return commitNewObject(text)
    if (f.target === 'calcItem') return commitCalcItemFormula(f, text)
    const parsed = editing.parseFormula(text)
    if (!parsed.ok) return parsed.error
    const before = editing.parseFormula(editing.formulaText(f.name, f.expression))
    const renamed = parsed.name !== f.name
    const edits: Edit[] = renamed ? [{ type: 'renameObject', objectId: f.id, newName: parsed.name }] : []
    if (!before.ok || before.expression !== parsed.expression) {
      const expression = parsed.expression
      edits.push(
        f.target === 'measure'
          ? { type: 'updateMeasure', measureId: f.id, expression }
          : f.target === 'column'
            ? { type: 'updateColumn', columnId: f.id, expression }
            : { type: 'updateTable', tableId: f.id, expression },
      )
    }
    if (edits.length === 0) return null
    const what = f.kind.toLowerCase()
    return applyEdits(edits, renamed && edits.length === 1 ? `Rename ${what} '${f.name}'` : `Edit ${what} '${f.name}'`)
  }

  /**
   * New column (Modeling, Table tools, Column tools, Data pane): the formula bar opens on
   * `Column = ` for `table`, in the Table view unless the Report view shows it. Nothing is created
   * until the formula commits.
   */
  function startNewColumn(table: TableDto) {
    const blocker = modeling.newColumnBlocker(table, canEdit)
    if (blocker) {
      status = { message: blocker, isError: true }
      return
    }
    if (activeView !== 'report' && activeView !== 'table') setView('table')
    void select(table.id)
    newObject = { key: ++newObjectSeq, kind: 'column', table: table.name, name: modeling.newColumnName(table) }
  }

  /**
   * New measure (Home, Modeling, Table tools, Measure tools, Data pane): the formula bar opens on
   * `Measure = ` for `preferred` (else the first visible table that can hold measures), in the
   * Report view unless the Table view shows. Nothing is created until the formula commits.
   */
  function startNewMeasure(preferred: TableDto | null) {
    const tables = doc?.tree.tables ?? []
    const table = modeling.newMeasureTable(tables, preferred)
    const blocker = modeling.newMeasureBlocker(table, canEdit)
    if (blocker || !table) {
      status = { message: blocker ?? 'The model has no table to hold a measure', isError: true }
      return
    }
    if (activeView !== 'report' && activeView !== 'table') setView(report ? 'report' : 'table')
    void select(table.id)
    newObject = { key: ++newObjectSeq, kind: 'measure', table: table.name, name: modeling.newMeasureName(tables, table) }
  }

  /** New table (Home, Modeling, Table tools): the formula bar opens on `Table = `; nothing is created until it commits. */
  function startNewTable() {
    const blocker = modeling.newTableBlocker(canEdit)
    if (blocker) {
      status = { message: blocker, isError: true }
      return
    }
    if (activeView !== 'report' && activeView !== 'table') setView('table')
    newObject = { key: ++newObjectSeq, kind: 'table', table: null, name: modeling.newTableName(doc?.tree.tables ?? [], doc?.tree.expressions ?? []) }
  }

  /** Creates the formula bar's new column, measure or table (`model.*.create`, one undo step) and selects it. */
  async function commitNewObject(text: string): Promise<string | null> {
    const pending = newObject
    if (!pending || !doc) return 'Choose New column, New measure or New table again: the object to create is gone.'
    if (!canEdit) return 'This document cannot be edited: it has no local model.'
    const parsed = editing.parseFormula(text)
    if (!parsed.ok) return parsed.error
    const docId = doc.summary.docId
    const { name, expression } = parsed
    let created: { id: number; label: string; warnings: string[] }
    if (pending.kind === 'column') {
      const result = await ops.modelColumnCreate({ docId, table: pending.table ?? '', name, expression })
      if (!result.ok) return modeling.newColumnError(result.error)
      created = { id: result.value.columnId, label: `Create column '${result.value.name}'`, warnings: modeling.conversionWarnings(result.value.recalculated ?? []) }
    } else if (pending.kind === 'measure') {
      const result = await ops.modelMeasureCreate({ docId, table: pending.table ?? '', name, expression })
      if (!result.ok) return result.error
      created = { id: result.value.measureId, label: `Create measure '${result.value.name}'`, warnings: [] }
    } else {
      const result = await ops.modelTableCreate({ docId, name, expression })
      if (!result.ok) return result.error
      created = { id: result.value.tableId, label: `Create table '${result.value.name}'`, warnings: modeling.conversionWarnings(result.value.recalculated ?? []) }
    }
    if (docId !== doc?.summary.docId) return null
    // Selected away while it was being created: keep that selection.
    if (newObject?.key !== pending.key) {
      await settleStatus(created.label, () => afterEdit())
    } else {
      // `afterEdit` selects it once the views list it: the formula bar goes from the pending
      // object to the created one without closing in between.
      selected = created.id
      await settleStatus(created.label, () => afterEdit())
      if (newObject?.key === pending.key) newObject = null
    }
    if (created.warnings.length > 0) toast('warning', `${created.label}.${created.warnings.map((w) => ` Note: ${w}.`).join('')}`)
    return null
  }

  /**
   * Measure tools / Column tools → Formatting and the Properties pane: a format change as one undo
   * step. Format → Dynamic gives the measure a format string expression (its static format string
   * as DAX text) and shows it in the formula bar. Resolves an error message, or `null`.
   */
  async function applyFormat(target: FormatTarget, change: formats.FormatChange): Promise<string | null> {
    if (change === null) return null
    if ('error' in change) return change.error
    if (target.kind === 'column') {
      if (!('spec' in change)) return 'A column format cannot be dynamic'
      return applyEdits([formats.columnFormatEdit(target.column.id, change.spec)], formats.formatLabel('column', target.column.name))
    }
    const m = target.measure
    if ('dynamic' in change) {
      const error = await applyEdits([formats.dynamicEdit(m.id, m.formatString)], formats.formatLabel('measure', m.name, true))
      if (!error) formulaFormatOf = m.id
      return error
    }
    return applyEdits([formats.measureFormatEdit(m.id, change.spec, m.formatStringDefinition != null)], formats.formatLabel('measure', m.name))
  }

  /** The Formatting controls' currencies and date/time formats (`model.format.catalog`; no document needed). */
  async function loadFormatCatalog() {
    if (!backend.hasBackend || formatCatalog) return
    const result = await ops.modelFormatCatalog({})
    if (result.ok) formatCatalog = { currencies: result.value.currencies, dateTimeFormats: result.value.dateTimeFormats }
  }

  /** The Properties pane's Formatting fields of a measure or column. */
  function formatEdit(target: FormatTarget, state: formats.FormatState): FormatPropertyEdit {
    return {
      fields: formats.formatFields(state, formatCatalog),
      commit: (control, value) => applyFormat(target, formats.formatChange(state, control, value, formatCatalog)),
    }
  }

  /** The formula bar's Format mode: the measure's format string expression as one undo step (empty: a static format again). */
  function commitFormatExpression(text: string): Promise<string | null> {
    const f = formula
    if (!f || f.target !== 'measure') return Promise.resolve('Select a measure first.')
    return applyEdits([formats.formatExpressionEdit(f.id, text)], formats.formatLabel('measure', f.name, true))
  }

  /** Measure tools → KPI and the Properties pane: the KPI dialog with the measure's KPI. */
  async function openKpi(measure: MeasureDto) {
    if (!canEdit || !doc) {
      fail('This document cannot be edited: it has no local model.')
      return
    }
    const docId = doc.summary.docId
    const result = await ops.modelMeasureKpiGet({ docId, measureId: measure.id })
    if (!result.ok) {
      fail(result.error)
      return
    }
    if (docId !== doc?.summary.docId) return
    const measures = doc.tree.tables.flatMap((t) => t.measures.map((m) => m.name)).filter((n) => n !== measure.name)
    kpiDialog = { measureId: measure.id, name: measure.name, current: result.value, measures }
  }

  /** The KPI dialog's OK or Remove KPI: `model.measure.kpi.set` as one undo step. */
  async function applyKpi(measureId: number, name: string, params: Omit<KpiSetParams, 'docId' | 'measureId'>): Promise<string | null> {
    if (!canEdit || !doc) return 'This document cannot be edited: it has no local model.'
    const result = await ops.modelMeasureKpiSet({ ...params, docId: doc.summary.docId, measureId })
    if (!result.ok) return result.error
    const label = params.remove ? `Remove the KPI of measure '${name}'` : `Change the KPI of measure '${name}'`
    await settleStatus(label, () => afterEdit())
    if (result.value.warnings.length > 0) toast('warning', `${label}.${result.value.warnings.map((w) => ` Note: ${w}.`).join('')}`)
    return null
  }

  /** Measure tools and the Properties pane's Home table: moves `measure` to `homeTable` (one undo step). */
  function moveMeasure(measure: MeasureDto, homeTable: string): Promise<string | null> {
    return applyEdits([{ type: 'moveMeasure', measureId: measure.id, homeTable }], `Change the home table of measure '${measure.name}'`)
  }

  /** Mark as date table / Date table settings (Table tools → Calendars, the Data pane's table menu). */
  function openDateTable(table: TableDto) {
    const blocker = modeling.dateTableBlocker(table, canEdit)
    if (blocker) {
      status = { message: blocker, isError: true }
      return
    }
    dateTableId = table.id
  }

  /** The dialog's check of a date column: `model.table.markAsDate` with `dryRun`. */
  async function validateDateTable(tableId: number, dateColumn: string): Promise<DateTableValidationOut | string> {
    if (!canEdit || !doc) return 'This document cannot be edited: it has no local model.'
    const result = await ops.modelTableMarkAsDate({ docId: doc.summary.docId, tableId, dateColumn, dryRun: true })
    if (!result.ok) return result.error
    return result.value.validation ?? 'The date column could not be validated.'
  }

  /** Marks (`dateColumn`) or unmarks (`null`) a date table as one undo step; resolves an error message, or `null`. */
  async function applyDateTable(tableId: number, dateColumn: string | null, label: string): Promise<string | null> {
    if (!canEdit || !doc) return 'This document cannot be edited: it has no local model.'
    const result = await ops.modelTableMarkAsDate({ docId: doc.summary.docId, tableId, dateColumn })
    if (!result.ok) return result.error
    if (!result.value.changed) return null
    await settleStatus(label, () => afterEdit())
    return null
  }

  /** Home → Enter data: the Create Table dialog for a new table named "Table" (or the first free "Table N"). */
  function startEnterData() {
    const blocker = modeling.enterDataBlocker(canEdit)
    if (blocker) {
      status = { message: blocker, isError: true }
      return
    }
    const name = modeling.newTableName(doc?.tree.tables ?? [], doc?.tree.expressions ?? [])
    enterDataDialog = { key: ++enterDataSeq, tableId: null, name, grid: enterData.emptyGrid() }
  }

  /** The Data pane's Edit data: the Create Table dialog with an Enter-data table's content (`model.enterData.get`). */
  async function editData(table: TableDto) {
    if (!doc || !canEdit) return
    const docId = doc.summary.docId
    const result = await ops.modelEnterDataGet({ docId, tableId: table.id })
    if (docId !== doc?.summary.docId) return
    if (!result.ok) {
      fail(result.error)
      return
    }
    if (!result.value.enterData) {
      fail(`'${table.name}' is not an Enter data table: its query does not hold typed-in rows.`)
      return
    }
    enterDataDialog = { key: ++enterDataSeq, tableId: table.id, name: result.value.name, grid: enterData.gridOf(result.value) }
  }

  /**
   * Load in the Create Table dialog: creates the table (`model.enterData`) or replaces an Enter-data
   * table's content (`model.enterData.update`) as one undo step, then selects the table.
   */
  async function loadEnterData(tableId: number | null, name: string, content: ReturnType<typeof enterData.enterDataParams>): Promise<string | null> {
    if (!doc || !canEdit) return 'This document cannot be edited: it has no local model.'
    const docId = doc.summary.docId
    const result = tableId === null ? await ops.modelEnterData({ docId, name, ...content }) : await ops.modelEnterDataUpdate({ docId, tableId, ...content })
    if (!result.ok) return result.error
    if (docId !== doc?.summary.docId) return null
    if (tableId !== null && !result.value.changed) {
      status = { message: `No changes to '${result.value.name}'`, isError: false }
      return null
    }
    // Edit data replaces the content outside Power Query, and a new
    // table must not inherit a deleted namesake's steps.
    clearPqSteps(pqScopeOf(doc.summary), result.value.name)
    selected = result.value.tableId
    newObject = null
    await settleStatus(tableId === null ? `Create table '${result.value.name}'` : `Edit data of '${result.value.name}'`, () => afterEdit())
    return null
  }

  /** Close & Apply batches this session, for keeping the stored
   * Applied Steps in step with Undo/Redo of the apply itself. */
  const pqApplied: { scope: string; table: string; steps: string[] }[] = []
  const pqUndone: { scope: string; table: string; steps: string[] }[] = []

  /** Power Query Close & Apply: replace an imported table's rows/columns as one undo step. */
  async function applyPowerQuery(
    tableId: number,
    content: ReturnType<typeof enterData.enterDataParams>,
    steps: string[] = [],
    replacesSourceQuery = false,
  ): Promise<string | null> {
    if (!doc || !canEdit) return 'This document cannot be edited: it has no local model.'
    const docId = doc.summary.docId
    const result = await ops.modelEnterDataUpdate({ docId, tableId, ...content })
    if (!result.ok) return result.error
    if (docId !== doc?.summary.docId) return null
    // One undo step for the whole Close & Apply, labelled as what the
    // user did (the backend step alone reads "Change table 'X'").
    const label = `Power Query changes to '${result.value.name}'`
    pqApplied.push({ scope: pqScopeOf(doc.summary), table: result.value.name, steps: [...steps] })
    pqUndone.length = 0
    selected = result.value.tableId
    // Net-zero steps changed nothing in the backend: no undo step is
    // recorded there, so the timeline must not invent one either.
    await settleStatus(
      (steps.length > 0 ? `Applied ${label} (${steps.join('; ')})` : `Applied ${label}`) +
        (replacesSourceQuery ? '. The source query was replaced by these rows; Undo (Ctrl+Z) brings it back.' : ''),
      () => afterEdit(result.value.changed ? 'edit' : 'save', label),
    )
    return null
  }

  /** New group / Edit groups of a column (Data pane, Table view, Column tools): the Groups dialog with `model.group.get`. */
  async function openGroups(table: TableDto, column: ColumnDto) {
    if (!doc) return
    const blocker = groups.groupBlocker(table, column, canEdit)
    if (blocker) {
      fail(blocker)
      return
    }
    const docId = doc.summary.docId
    const result = await ops.modelGroupGet({ docId, columnId: column.id })
    if (docId !== doc?.summary.docId) return
    if (!result.ok) {
      fail(result.error)
      return
    }
    const own = result.value.isGroup ? result.value.name.toLowerCase() : null
    const taken = [...table.columns.map((c) => c.name), ...table.measures.map((m) => m.name)].filter((n) => n.toLowerCase() !== own)
    groupDialog = { key: ++groupSeq, info: result.value, taken }
  }

  /** OK in the Groups dialog: creates the group column (`model.group.create`) or redefines it (`model.group.update`), then selects it. */
  async function applyGroup(info: GroupGetOut, params: groups.GroupDefinitionParams): Promise<string | null> {
    if (!doc || !canEdit) return 'This document cannot be edited: it has no local model.'
    const docId = doc.summary.docId
    const request = { docId, columnId: info.columnId, ...params }
    const result = info.isGroup ? await ops.modelGroupUpdate(request) : await ops.modelGroupCreate(request)
    if (!result.ok) return result.error
    if (docId !== doc?.summary.docId) return null
    selected = result.value.columnId
    newObject = null
    await settleStatus(info.isGroup ? `Edit group '${result.value.name}'` : `New group '${result.value.name}'`, () => afterEdit())
    return null
  }

  // Whether the selected table (the shown one in the Table view) is a field parameter
  // (`model.fieldParameter.get`), again after every edit, undo and redo.
  const fieldParamCandidate = $derived.by(() => {
    const t = activeView === 'table' ? dataTable : (selection?.table ?? null)
    return t && t.kind === 'calculatedTable' ? t.id : null
  })
  $effect(() => {
    const tableId = fieldParamCandidate
    const docId = doc?.summary.docId
    void history?.revision
    if (tableId == null || !docId || !localModel) {
      fieldParameter = null
      return
    }
    let stale = false
    void ops.modelFieldParameterGet({ docId, tableId }, { latest: 'field-parameter' }).then((result) => {
      if (!stale) fieldParameter = result.ok ? { tableId: result.value.tableId, name: result.value.name } : null
    })
    return () => {
      stale = true
    }
  })

  /** Modeling → New parameter → Fields (`tableId` null) or Edit fields: the Parameters dialog. */
  async function openFieldParameter(tableId: number | null) {
    const blocker = fieldParameters.fieldParameterBlocker(canEdit)
    if (blocker || !doc) {
      fail(blocker ?? 'Open a document first.')
      return
    }
    if (tableId === null) {
      fieldParamDialog = { key: ++fieldParamSeq, info: null }
      return
    }
    const docId = doc.summary.docId
    const result = await ops.modelFieldParameterGet({ docId, tableId })
    if (docId !== doc?.summary.docId) return
    if (!result.ok) {
      fail(result.error)
      return
    }
    fieldParamDialog = { key: ++fieldParamSeq, info: result.value }
  }

  /** OK in the Parameters dialog: creates the field parameter or redefines it (one undo step), then selects its table. */
  async function applyFieldParameter(info: FieldParameterOut | null, name: string, fields: FieldParameterFieldParam[]): Promise<string | null> {
    if (!doc || !canEdit) return 'This document cannot be edited: it has no local model.'
    const docId = doc.summary.docId
    const result = info === null ? await ops.modelFieldParameterCreate({ docId, name, fields }) : await ops.modelFieldParameterUpdate({ docId, tableId: info.tableId, fields })
    if (!result.ok) return result.error
    if (docId !== doc?.summary.docId) return null
    const p = result.value.parameter
    newObject = null
    await settleStatus(info === null ? `New field parameter '${p.name}'` : `Edit field parameter '${p.name}'`, async () => {
      await afterEdit()
      await select(p.tableId)
    })
    return null
  }

  /** Modeling → New parameter → Numeric range: the Parameters dialog; in the Report view it can add a slider to the page shown. */
  function openWhatIf() {
    const blocker = whatIf.whatIfBlocker(canEdit)
    if (blocker || !doc) {
      fail(blocker ?? 'Open a document first.')
      return
    }
    const target = activeView === 'report' && report && page ? { report: report.name, page: page.name, displayName: page.displayName } : null
    whatIfDialog = { key: ++fieldParamSeq, page: target }
  }

  /** Create in the numeric range dialog: the table, measure and slider in one undo step, then selects the table. */
  async function applyWhatIf(target: { report: string; page: string } | null, params: Omit<CreateWhatIfParams, 'docId'>): Promise<string | null> {
    if (!doc || !canEdit) return 'This document cannot be edited: it has no local model.'
    const docId = doc.summary.docId
    const addSlicer = params.addSlicer === true && target !== null
    const result = await ops.modelWhatIfCreate({ ...params, docId, addSlicer, report: addSlicer ? target?.report : null, page: addSlicer ? target?.page : null })
    if (!result.ok) return result.error
    if (docId !== doc?.summary.docId) return null
    const p = result.value.parameter
    const warning = result.value.warnings?.[0]
    newObject = null
    await settleStatus(warning ? `New what-if parameter '${p.name}': ${warning}` : `New what-if parameter '${p.name}'`, async () => {
      await afterEdit()
      await select(p.tableId)
    })
    return null
  }

  // The selected calculation group's items and expressions (`model.calcGroup.get`), again after
  // every edit, undo and redo; an item selection that no longer exists is dropped.
  const calcGroupTableId = $derived(selection?.kind === 'table' && selection.table.kind === 'calculationGroup' ? selection.table.id : null)
  $effect(() => {
    const tableId = calcGroupTableId
    const docId = doc?.summary.docId
    void history?.revision
    if (tableId == null || !docId || !localModel) {
      calcGroup = null
      return
    }
    let stale = false
    void ops.modelCalcGroupGet({ docId, tableId }, { latest: 'calc-group' }).then((result) => {
      if (stale) return
      calcGroup = result.ok ? result.value : null
      const item = calcItem
      if (item && (!calcGroup || calcGroup.tableId !== item.tableId || !calcGroup.items.some((i) => i.name === item.name))) calcItem = null
    })
    return () => {
      stale = true
    }
  })

  /** Selects a calculation item (Model explorer, Properties pane): its group's properties, its expression in the formula bar. */
  async function selectCalcItem(tableId: number, name: string) {
    newObject = null
    if (selected !== tableId) await select(tableId)
    calcItem = { tableId, name }
  }

  type CalcEditResult = Awaited<ReturnType<typeof ops.modelCalcItemUpdate>>

  /**
   * Runs one calculation group or item edit (one undo step), shows the group it returns and its
   * warnings; `item` selects that item afterwards (`null` none, `undefined` keeps the selection).
   */
  async function calcEdit(label: string, run: (docId: string) => Promise<CalcEditResult>, item?: string | null): Promise<string | null> {
    if (!canEdit || !doc) return 'This document cannot be edited: it has no local model.'
    const docId = doc.summary.docId
    const result = await run(docId)
    if (!result.ok) return result.error
    if (docId !== doc?.summary.docId) return null
    const group = result.value.group
    calcGroup = group
    if (item !== undefined) calcItem = item === null ? null : { tableId: group.tableId, name: item }
    const warnings = result.value.warnings ?? []
    await settleStatus(label, () => afterEdit())
    if (warnings.length > 0) toast('warning', `${label}.${warnings.map((w) => ` Note: ${w}.`).join('')}`)
    return null
  }

  const CALC_ITEM_FIELDS: Record<CalcItemField, string> = { name: 'name', expression: 'expression', description: 'description', formatStringDefinition: 'format string expression' }

  /** The Properties pane's calculation group editor: precedence, selection expressions and items. */
  function calcGroupEdit(g: CalcGroupOut): CalcGroupPropertyEdit {
    const target = { tableId: g.tableId }
    const done = Promise.resolve(null)
    return {
      group: g,
      selectedItem: calcItem?.tableId === g.tableId ? calcItem.name : null,
      selectItem: (name) => (calcItem = name === null ? null : { tableId: g.tableId, name }),
      setPrecedence: (text) => {
        const parsed = calcGroups.parsePrecedence(text)
        if (!parsed.ok) return Promise.resolve(parsed.error)
        if (parsed.value === g.precedence) return done
        return calcEdit(calcGroups.groupLabel(g, 'precedence'), (docId) => ops.modelCalcGroupUpdate({ docId, ...target, precedence: parsed.value }))
      },
      setSelection: (kind, field, text) => {
        const change = calcGroups.selectionChange(g[kind], field, text)
        if (!change.ok) return Promise.resolve(change.error)
        const what = calcGroups.SELECTION_LABELS[kind].toLowerCase()
        return calcEdit(calcGroups.groupLabel(g, field === 'expression' ? what : `${what}'s format string`), (docId) => ops.modelCalcGroupUpdate({ docId, ...target, [kind]: change.value }))
      },
      newItem: () => {
        const name = calcGroups.nextItemName(g.items)
        return calcEdit(`New calculation item '${name}'`, (docId) => ops.modelCalcItemCreate({ docId, ...target, name, expression: calcGroups.NEW_ITEM_EXPRESSION }), name)
      },
      updateItem: (item, field, value) => {
        if (field === 'name' && value.trim() === '') return Promise.resolve('Enter a name.')
        if (field === 'expression' && value.trim() === '') return Promise.resolve('Write the DAX expression.')
        const next = field === 'name' ? value.trim() : value
        const label = field === 'name' ? `Rename calculation item '${item}'` : `Change the ${CALC_ITEM_FIELDS[field]} of calculation item '${item}'`
        const keep = field === 'name' && calcItem?.name === item ? next : undefined
        return calcEdit(label, (docId) => ops.modelCalcItemUpdate({ docId, ...target, item, [field]: next }), keep)
      },
      moveItem: (item, delta) => {
        const index = calcGroups.moveIndex(g.items, item, delta)
        return index === null ? done : calcEdit(`Move calculation item '${item}'`, (docId) => ops.modelCalcItemMove({ docId, ...target, item, index }))
      },
      deleteItem: (item) => calcEdit(`Delete calculation item '${item}'`, (docId) => ops.modelCalcItemDelete({ docId, ...target, item }), calcItem?.name === item ? null : undefined),
    }
  }

  /** The formula bar of a calculation item: `Name = expression` renames it and sets its DAX as one undo step. */
  function commitCalcItemFormula(f: Formula, text: string): Promise<string | null> {
    const parsed = editing.parseFormula(text)
    if (!parsed.ok) return Promise.resolve(parsed.error)
    const before = editing.parseFormula(editing.formulaText(f.name, f.expression))
    const patch = calcGroups.itemFormulaPatch({ name: f.name, expression: before.ok ? before.expression : f.expression }, parsed.name, parsed.expression)
    if (patch.name === undefined && patch.expression === undefined) return Promise.resolve(null)
    const keep = patch.name ?? f.name
    return calcEdit(calcGroups.itemFormulaLabel(f.name, patch), (docId) => ops.modelCalcItemUpdate({ docId, tableId: f.id, item: f.name, ...patch }), keep)
  }

  /** Modeling → Calculation group: creates one (one undo step), then shows it in the Model view with its first item in the formula bar. */
  async function newCalcGroup() {
    const blocker = calcGroups.calcGroupBlocker(canEdit)
    if (blocker || !doc) {
      fail(blocker ?? 'Open a document first.')
      return
    }
    const docId = doc.summary.docId
    const result = await ops.modelCalcGroupCreate({ docId })
    if (!result.ok) {
      fail(result.error)
      return
    }
    if (docId !== doc?.summary.docId) return
    const g = result.value.group
    calcGroup = g
    newObject = null
    await settleStatus(`New calculation group '${g.name}'`, async () => {
      await afterEdit()
      setView('model')
      dataPaneTab = 'model'
      await select(g.tableId)
    })
    const first = g.items[0]
    calcItem = first ? { tableId: g.tableId, name: first.name } : null
  }

  /** The New group / Edit groups menu item of a column (`null` for columns that cannot be grouped). */
  function groupItem(table: TableDto, column: ColumnDto): MenuItem | null {
    if (column.kind === 'rowNumber') return null
    const blocker = groups.groupBlocker(table, column, canEdit)
    const label = groups.groupMenuLabel(column)
    return {
      label,
      icon: 'dataGroups',
      enabled: blocker === null,
      title: blocker ?? (column.isGroup ? `Edit the groups of '${column.name}'` : `Group the values of '${column.name}' into a new column (lists or bins)`),
      onclick: () => void openGroups(table, column),
    }
  }

  async function reportEdited(opts?: { selectVisual?: string }) {
    await afterEdit()
    if (opts?.selectVisual && !selectVisualByName(opts.selectVisual)) {
      status = { message: 'Visual added, but it could not be selected — click it on the canvas', isError: true }
    }
  }

  function findVisualById(visualId: number) {
    return page?.visuals.find((v) => v.id === visualId) ?? null
  }

  async function moveVisual(visualId: number, x: number, y: number) {
    if (lockObjects) { status = { message: 'Objects are locked (View → Lock objects)', isError: true }; return }
    const v = findVisualById(visualId)
    if (!canEdit || !doc || !report || !page || !v) return
    const r = await ops.reportVisualMove({ docId: doc.summary.docId, report: report.name, page: page.name, visual: v.name, x, y })
    if (!r.ok) {
      fail(r.error)
      return
    }
    await settleStatus('Moved visual', () => afterEdit())
  }

  async function resizeVisual(visualId: number, x: number, y: number, width: number, height: number) {
    if (lockObjects) { status = { message: 'Objects are locked (View → Lock objects)', isError: true }; return }
    const v = findVisualById(visualId)
    if (!canEdit || !doc || !report || !page || !v) return
    const docId = doc.summary.docId
    const moved = x !== v.position.x || y !== v.position.y
    const resized = width !== v.position.width || height !== v.position.height
    if (!moved && !resized) return
    // One command, so a resize from the left or top edge is a single undo step.
    const rr = await ops.reportVisualResize({
      docId,
      report: report.name,
      page: page.name,
      visual: v.name,
      width,
      height,
      ...(moved ? { x, y } : {}),
    })
    if (!rr.ok) {
      fail(rr.error)
      return
    }
    await settleStatus('Resized visual', () => afterEdit())
  }

  async function toggleField(table: string, field: string, isValue: boolean, isUsed: boolean, isMeasure = false) {
    if (!canEdit || !doc || !report || !page || !selectedVisual) {
      status = { message: 'Select a visual first, then check a field to bind it', isError: true }
      return
    }
    const visual = selectedVisual
    if (isUsed) {
      const counts = new Map<string, number>()
      let target: { role: string; index: number } | null = null
      for (const f of visual.fields) {
        const idx = counts.get(f.role) ?? 0
        counts.set(f.role, idx + 1)
        if (f.table?.toLowerCase() === table.toLowerCase() && f.field?.toLowerCase() === field.toLowerCase()) target = { role: f.role, index: idx }
      }
      if (!target) return
      const r = await ops.reportVisualRemoveField({ docId: doc.summary.docId, report: report.name, page: page.name, visual: visual.name, role: target.role, index: target.index })
      if (!r.ok) { fail(r.error); return }
      await settleStatus(`Removed ${field} from visual`, () => afterEdit())
      return
    } else {
      const role = defaultWellForField(fallbackWellSpecs(visual.visualType), visual.fields, isValue, { visualType: visual.visualType, isMeasure })
      if (!role) {
        fail(isMeasure
          ? `${field} is a measure: a slicer filters by a column, so pick a column for its Field well.`
          : 'This visual has no field well for that field.')
        return
      }
      const r = await ops.reportVisualAddField({ docId: doc.summary.docId, report: report.name, page: page.name, visual: visual.name, role, field: daxColumnRef(table, field) })
      if (!r.ok) { fail(r.error); return }
      await settleStatus(`Added ${field} to visual`, () => afterEdit())
    }
  }

  async function deleteVisual(visualId: number) {
    if (lockObjects) { status = { message: 'Objects are locked (View → Lock objects)', isError: true }; return }
    const v = findVisualById(visualId)
    if (!canEdit || !doc || !report || !page || !v) return
    const r = await ops.reportVisualDelete({ docId: doc.summary.docId, report: report.name, page: page.name, visual: v.name })
    if (!r.ok) {
      fail(r.error)
      return
    }
    if (selectedVisualId === visualId) selectedVisualId = null
    await settleStatus('Deleted visual', () => afterEdit())
  }

  async function ungroupVisual(name: string) {
    if (!canEdit || !doc || !report || !page) return
    const r = await ops.reportVisualUngroup({ docId: doc.summary.docId, report: report.name, page: page.name, visual: name })
    if (!r.ok) {
      fail(r.error)
      return
    }
    selectedVisualId = null
    await settleStatus('Ungrouped — each visual can now be selected and moved on its own', () => afterEdit())
  }

  async function addVisualFromRibbon(visualType: string) {
    if (!canEdit || !doc || !report || !page) return
    const rect = nextVisualPlacement({ width: page.width, height: page.height, count: page.visuals.length, existing: page.visuals.map((v) => v.position) })
    const r = await ops.reportVisualAdd({ docId: doc.summary.docId, report: report.name, page: page.name, visualType, ...rect })
    if (!r.ok) {
      fail(r.error)
      return
    }
    await afterEdit()
    // A superseded reload (newer edit in flight) leaves the old page in
    // place, so the new visual is not findable yet: reload once more and
    // select against the fresh page instead of leaving it unselected.
    let selectedNew = selectVisualByName(r.value.visual)
    if (!selectedNew) {
      await afterEdit()
      selectedNew = selectVisualByName(r.value.visual)
    }
    status = {
      message: selectedNew
        ? `Added ${visualType} visual — add fields in the Visualizations pane`
        : `Added ${visualType} visual, but it could not be selected — click it on the canvas`,
      isError: !selectedNew,
    }
  }

  // --- Ribbon wave: Clipboard, Format painter, Quick measure, Insert, Design ---

  function copyCutVisual(cut: boolean) {
    if (!report || !page || !selectedVisual) return
    const label = selectedVisual.title ?? selectedVisual.visualType
    clipboardVisual = { report: report.name, page: page.name, visual: selectedVisual.name, label, cut }
    status = { message: `${cut ? 'Cut' : 'Copied'} ${label}: Paste ${cut ? 'moves' : 'copies'} it onto the current page`, isError: false }
  }

  async function pasteVisual() {
    const clip = clipboardVisual
    if (!canEdit || !doc || !report || !page || !clip) return
    const r = await ops.reportVisualDuplicate({
      docId: doc.summary.docId,
      report: clip.report,
      page: clip.page,
      visual: clip.visual,
      targetPage: page.name,
    })
    if (!r.ok) {
      fail(r.error)
      clipboardVisual = null
      return
    }
    if (clip.cut) {
      const del = await ops.reportVisualDelete({ docId: doc.summary.docId, report: clip.report, page: clip.page, visual: clip.visual })
      if (!del.ok) fail(del.error)
      clipboardVisual = null
    }
    await settleStatus(`Pasted ${clip.label}`, () => afterEdit())
    selectVisualByName(r.value.visual)
  }

  async function formatPainter() {
    if (!canEdit || !doc || !report || !page || !selectedVisual) return
    const armed = formatPainterSource
    if (!armed) {
      formatPainterSource = { page: page.name, visual: selectedVisual.name, label: selectedVisual.title ?? selectedVisual.visualType }
      status = { message: `Format painter armed from ${formatPainterSource.label}: select another visual and click Format painter again`, isError: false }
      return
    }
    if (armed.visual === selectedVisual.name && armed.page === page.name) {
      formatPainterSource = null
      status = { message: 'Format painter cancelled', isError: false }
      return
    }
    const r = await ops.reportVisualCopyFormat({
      docId: doc.summary.docId,
      report: report.name,
      page: page.name,
      sourcePage: armed.page,
      source: armed.visual,
      target: selectedVisual.name,
    })
    formatPainterSource = null
    if (!r.ok) {
      fail(r.error)
      return
    }
    await settleStatus(`Painted the formatting of ${armed.label} onto ${selectedVisual.title ?? selectedVisual.visualType}`, () => afterEdit())
  }

  async function createQuickMeasure(qm: QuickMeasure) {
    if (!canEdit || !doc) return
    const name = uniqueMeasureName(qm.name, doc.tree.tables)
    const r = await ops.modelMeasureCreate({ docId: doc.summary.docId, table: qm.table, name, expression: qm.expression })
    if (!r.ok) {
      fail(r.error)
      return
    }
    selected = r.value.measureId
    await settleStatus(`Created measure '${name}' = ${qm.expression}`, () => afterEdit())
  }

  async function insertSpec(spec: InsertSpec, label: string) {
    if (!canEdit || !doc || !report || !page) return
    const rect = nextVisualPlacement({
      width: page.width,
      height: page.height,
      count: page.visuals.length,
      existing: page.visuals.map((v) => v.position),
      widthWanted: spec.width,
      heightWanted: spec.height,
    })
    const r = await ops.reportVisualAdd({
      docId: doc.summary.docId,
      report: report.name,
      page: page.name,
      visualType: spec.visualType,
      ...rect,
      ...(spec.objects ? { objects: spec.objects } : {}),
      ...(spec.containerObjects ? { containerObjects: spec.containerObjects } : {}),
    })
    if (!r.ok) {
      fail(r.error)
      return
    }
    await settleStatus(`Inserted ${label}`, () => afterEdit())
    selectVisualByName(r.value.visual)
  }

  function insertImage() {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/png,image/jpeg,image/gif,image/webp,image/bmp,image/svg+xml'
    input.onchange = () => {
      const file = input.files?.[0]
      if (!file) return
      if (file.size > 8 * 1024 * 1024) {
        fail('Image is larger than 8 MiB; pick a smaller image.')
        return
      }
      const reader = new FileReader()
      reader.onload = () => void insertSpec(imageSpec(String(reader.result)), file.name)
      reader.onerror = () => fail('Could not read the image file.')
      reader.readAsDataURL(file)
    }
    input.click()
  }

  async function updatePage(patch: { width?: number; height?: number; backgroundColor?: string; wallpaperColor?: string }, label: string) {
    if (!canEdit || !doc || !report || !page) return
    const r = await ops.reportPageUpdate({ docId: doc.summary.docId, report: report.name, page: page.name, ...patch })
    if (!r.ok) {
      fail(r.error)
      return
    }
    await settleStatus(label, () => afterEdit())
  }

  /** Sync slicers pane: sync/unsync every slicer over the selected slicer's field. */
  async function setSlicerSync(visualName: string, pageName: string, enabled: boolean) {
    if (!canEdit || !doc || !report) return
    const r = await ops.reportVisualSetSyncGroup({ docId: doc.summary.docId, report: report.name, page: pageName, visual: visualName, enabled })
    if (!r.ok) {
      fail(r.error)
      return
    }
    await settleStatus(
      enabled ? `Synced ${r.value.synced} slicer(s) for ${r.value.groupName} across pages` : 'Slicers unsynced',
      () => afterEdit(),
    )
  }

  /** Filters pane eraser: clear one filter card's condition (card stays).
   *  The target (document, report, page, visual) is captured before the
   *  await: completing against whatever document/page is shown by then
   *  leaked the edit's status, undo step and reload into it. */
  async function clearFilterCard(scope: 'report' | 'page' | 'visual', filter: { name: string; displayName: string | null; field: string | null }) {
    if (!canFilterEdit || !doc || !report || !page) return
    const docId = doc.summary.docId
    const r = await ops.reportFilterClear({
      docId,
      report: report.name,
      page: page.name,
      visual: scope === 'visual' ? (selectedVisual?.name ?? null) : null,
      scope,
      filter: filter.name,
    })
    if (docId !== doc?.summary.docId) return
    if (!r.ok) {
      fail(r.error)
      return
    }
    // Keep the shown selections/filters until the post-edit render
    // lands (afterEdit bumps the data version once): clearing them
    // here blanked the Filters pane and repainted against the old page.
    await settleStatus(
      `Cleared filter '${filter.displayName ?? filter.field?.replace(/^'?([^'[]*)'?\[(.*)\]$/, '$2') ?? filter.name}'`,
      () => afterEdit(),
    )
  }

  async function addFilterCard(scope: 'report' | 'page' | 'visual') {
    if (!canEdit || !doc || !report || !page || !selectedField) return
    const docId = doc.summary.docId
    const label = selectedField.label
    const r = await ops.reportFilterAdd({
      docId, report: report.name, page: page.name,
      visual: scope === 'visual' ? (selectedVisual?.name ?? null) : null,
      scope, field: selectedField.ref,
    })
    if (docId !== doc?.summary.docId) return
    if (!r.ok) { fail(r.error); return }
    await settleStatus(`Added filter '${label}'`, () => afterEdit())
  }

  /** Filters pane card editor: apply a Basic/Advanced/Between/Relative draft. */
  async function setFilterCard(scope: 'report' | 'page' | 'visual', filter: { name: string; displayName: string | null; field: string | null }, payload: FilterSetPayload) {
    if (!canFilterEdit || !doc || !report || !page) return
    const docId = doc.summary.docId
    const r = await ops.reportFilterSet({
      docId,
      report: report.name,
      page: page.name,
      visual: scope === 'visual' ? (selectedVisual?.name ?? null) : null,
      scope,
      filter: filter.name,
      ...payload,
    })
    if (docId !== doc?.summary.docId) return
    if (!r.ok) {
      fail(r.error)
      return
    }
    const label = filter.displayName ?? filter.name
    await settleStatus(
      payload.mode === 'categorical' && payload.values.length === 0
        ? `Cleared filter '${label}'`
        : `Filter '${label}' updated (${payload.mode})`,
      () => afterEdit(),
    )
  }

  /** Distinct values for a card's Basic dropdown, from the column's
   *  loaded data (`model.group.get`); null when the field is not a
   *  plain column or its data is not loaded, so the pane falls back
   *  to typed values instead of inventing a list. */
  async function loadFilterDistinct(filter: { field: string | null }): Promise<{ values: string[]; truncated: boolean } | null> {
    if (!doc || !backend.hasBackend) return null
    const ref = parseColumnRef(filter.field)
    if (!ref) return null
    const docId = doc.summary.docId
    const r = await ops.modelGroupGet({ docId, table: ref.table, column: ref.column, limit: 1000 })
    if (docId !== doc?.summary.docId || !r.ok || !r.value.loaded) return null
    const values = r.value.values.map((v) =>
      v === null ? '(Blank)' : typeof v === 'boolean' ? String(v) : String(v).replace(/T00:00:00$/, ''),
    )
    return { values, truncated: r.value.truncated }
  }

  /** Bookmarks pane Add: capture the current page + slicer selections. */
  async function addBookmark() {
    if (!canEdit || !doc || !report || !page) return
    const name = (await swalPrompt('Add bookmark', `Bookmark ${(bookmarks?.length ?? 0) + 1}`, 'Bookmark name'))?.trim()
    if (!name) return
    const r = await ops.reportBookmarkAdd({ docId: doc.summary.docId, report: report.name, page: page.name, displayName: name })
    if (!r.ok) {
      fail(r.error)
      return
    }
    // The bookmarks effect reloads the list when the history revision moves.
    await settleStatus(`Added bookmark '${r.value.displayName}' (current page and slicer selections)`, () => afterEdit())
  }

  async function addPage() {
    if (!canEdit || !doc || !report) return
    const r = await ops.reportPageAdd({ docId: doc.summary.docId, report: report.name })
    if (!r.ok) {
      fail(r.error)
      return
    }
    await settleStatus(`Added ${r.value.displayName}`, async () => {
      await afterEdit()
      const created = report?.pages.find((p) => p.name === r.value.page)
      if (created) selectPage(created.id)
    })
  }

  async function renamePage(pageName: string, displayName: string) {
    if (!canEdit || !doc || !report) return
    const r = await ops.reportPageRename({ docId: doc.summary.docId, report: report.name, page: pageName, displayName })
    if (!r.ok) {
      fail(r.error)
      return
    }
    await settleStatus(`Renamed page to ${r.value.displayName}`, () => afterEdit())
  }

  async function deletePage(pageName: string) {
    if (!canEdit || !doc || !report) return
    const r = await ops.reportPageDelete({ docId: doc.summary.docId, report: report.name, page: pageName })
    if (!r.ok) {
      fail(r.error)
      return
    }
    await settleStatus('Deleted page', () => afterEdit())
  }

  /** Undo / Redo (Quick Access Toolbar, Ctrl+Z, Ctrl+Y) of the newest step. */
  const stepQueue: Array<'undo' | 'redo'> = []
  async function stepHistory(direction: 'undo' | 'redo') {
    if (!canEdit) return
    if (stepping) {
      stepQueue.push(direction)
      return
    }
    stepping = true
    // An auto-save in flight (persist + write, ~seconds) must not
    // swallow the Ctrl+Z: wait for it, then undo the real edit. The
    // persist itself is not an undo step (backend), so one press
    // restores a just-deleted visual.
    if (saving) {
      await autosaveGate.settle()
      while (saving) await new Promise((r) => setTimeout(r, 50))
      await refreshHistory()
    }
    // The newest step the user made, whichever history holds it: a
    // design pick undoes the design, not the document edit before it.
    const step = direction === 'undo' ? undoTimeline.peekUndo() : undoTimeline.peekRedo()
    if (step?.kind === 'style') {
      const label = direction === 'undo' ? undoStyleChange() : redoStyleChange()
      styleHist = styleHistoryState()
      if (label) {
        if (direction === 'undo') undoTimeline.commitUndo()
        else undoTimeline.commitRedo()
        timelineVersion++
        status = { message: `${direction === 'undo' ? 'Undid' : 'Redid'} ${label}`, isError: false }
      }
      stepping = false
      const next = stepQueue.shift()
      if (next) void stepHistory(next)
      return
    }
    // The shown history can lag the edit (its refresh raced or
    // failed): a timeline doc step means there is something to undo,
    // so re-read before refusing. Enter data's Load left Undo
    // disabled this way while the backend could undo.
    if (step?.kind === 'doc' && !(direction === 'undo' ? history?.canUndo : history?.canRedo)) {
      await refreshHistory()
    }
    const h = history
    if (!canEdit || !(direction === 'undo' ? h?.canUndo : h?.canRedo)) {
      stepping = false
      stepQueue.length = 0
      return
    }
    const label = step?.label ?? (direction === 'undo' ? h?.undoLabel : h?.redoLabel) ?? 'the last edit'
    const result = direction === 'undo' ? await backend.undo() : await backend.redo()
    if (result.ok) {
      // Undo/Redo of a Close & Apply also rolls its stored Applied
      // Steps back/forward; otherwise the dialog kept listing steps
      // whose rows were undone.
      if (label.startsWith("Power Query changes to '")) {
        if (direction === 'undo') {
          const batch = pqApplied.pop()
          if (batch) {
            removePqSteps(batch.scope, batch.table, batch.steps)
            pqUndone.push(batch)
          }
        } else {
          const batch = pqUndone.pop()
          if (batch) {
            appendPqSteps(batch.scope, batch.table, batch.steps)
            pqApplied.push(batch)
          }
        }
      }
      if (step) {
        if (direction === 'undo') undoTimeline.commitUndo()
        else undoTimeline.commitRedo()
        timelineVersion++
      }
      await settleStatus(`${direction === 'undo' ? 'Undid' : 'Redid'} ${label}`, () => afterEdit(direction))
    } else fail(result.error)
    stepping = false
    const next = stepQueue.shift()
    if (next) void stepHistory(next)
  }


  /** Shows a question dialog; resolves the chosen id, or `null` when it is dismissed (Esc, ✕). */
  function ask(title: string, text: string[], choices: Choice[]): Promise<string | null> {
    backstage = null
    return new Promise((resolve) => {
      question?.resolve(null)
      question = { title, text, choices, resolve }
    })
  }

  function answer(id: string | null) {
    const q = question
    question = null
    q?.resolve(id)
  }

  /**
   * Before unsaved edits would be lost (close, open another file, quit) asks Save, Don't save or
   * Cancel, as Desktop does. Resolves `true` to go on: saved, or the edits are to be discarded.
   */
  async function confirmDiscard(): Promise<boolean> {
    if (!doc || !backend.hasBackend || isSample) return true
    // Stop the debounce first: a pending auto-save must not write edits
    // while the prompt/chooser is open, and an in-flight write settles
    // before Don't save is offered for it.
    clearAutosaveTimer()
    autosaveGate.cancelPending()
    await autosaveGate.settle()
    const docId = doc.summary.docId
    const result = await backend.history()
    if (!result.ok || docId !== doc?.summary.docId) return true
    // A slicer selection is not a document edit, so history stays
    // clean while the selection is still only in the debounce: it
    // used to be dropped here (timer cleared, baseline reset by the
    // next document) and the reload restored All. Flush the pending
    // auto-save instead; only a failed flush asks.
    const readingDirty = readingTracker.isDirty || selectionDirty
    if (!result.value.dirty && readingDirty && isWeb && !viewMode) {
      await autosaveGate.track(requestAutosave())
      if (docId !== doc?.summary.docId) return true
      if (!readingTracker.isDirty && !selectionDirty) return true
    }
    if (!result.value.dirty && (viewMode || !readingDirty)) return true
    if (editing.acceptHistory(history, result.value)) history = result.value
    const choice = await ask('Unsaved changes', [`Do you want to save your changes to ${cleanFileName(doc.summary.fileName)}?`, "Don't save discards every edit since the last save."], [
      { id: 'save', label: 'Save', primary: true },
      { id: 'discard', label: "Don't save" },
      { id: 'cancel', label: 'Cancel' },
    ])
    if (choice === 'save') return saveDocument()
    if (choice === 'discard') {
      autosaveGate.discard(docId, result.value.revision)
      return true
    }
    scheduleAutosave()
    return false
  }

  /** Edits were written to disk: the TMDL view shows the files again, the title loses its `*`. */
  async function documentSaved() {
    // Not markSaved() here: it marked the CURRENT signature saved,
    // forgiving a selection made during the write that the write did
    // not include (defeating the snapshot markSaved in auto-save).
    // Callers mark the snapshot they actually wrote.
    clearExternal()
    // A manual Save stamps the title bar too: it kept showing
    // "Auto-save on" (or an older auto-save time) after Ctrl+S.
    saveError = ''
    partialSave = false
    savedAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    tmdl = null
    tmdlError = null
    tmdlSeq += 1
    if (activeView === 'tmdl') void loadTmdl()
    await refreshHistory()
  }

  /**
   * File → Save (Ctrl+S): writes the edits into the opened PBIP project; any other format is saved
   * as a new project (Save as) after saying so. Resolves `true` once saved.
   */
  async function saveDocument(): Promise<boolean> {
    if (isSample) {
      toast('info', 'Sample is read-only: changes are not saved. Open your own file to keep edits.')
      return false
    }
    if (!doc || !canEdit || saving) return false
    // A published PBIX saves back into its own .pbix on the server, like
    // auto-save; only an unpublished PBIX goes through Save as project.
    const publishedPbix = isWeb && publishedSlug !== null && doc.summary.format === 'pbix'
    if (isWeb && !publishedSlug && !editing.canSaveInPlace(doc.summary.format)) {
      // Save the draft now (Enter data / imported rows included); it
      // reopens on reload and Publish gives it a shareable URL.
      await autosaveDraft()
      return !saveError
    }
    if (!editing.canSaveInPlace(doc.summary.format) && !publishedPbix) return saveAsProject(true)
    const fileName = cleanFileName(doc.summary.fileName)
    const readingSigAtStart = readingTracker.signature
    const selectionSigAtStart = selectionSnapshot()
    saving = true
    status = { message: `Saving ${fileName}…`, isError: false }
    // Like Desktop, the file keeps the slicer and filter state it is saved with.
    const state = await backend.persistState()
    if (!state.ok) {
      saving = false
      fail(state.error)
      return false
    }
    let result = await backend.save()
    if (!result.ok && result.kind === 'conflict') {
      const choice = await ask(
        'Files changed on disk',
        [result.error, 'Overwrite replaces them with this document. Cancel keeps them; your edits stay unsaved here.'],
        [
          { id: 'overwrite', label: 'Overwrite' },
          { id: 'cancel', label: 'Cancel', primary: true },
        ],
      )
      if (choice !== 'overwrite') {
        saving = false
        status = { message: 'Save cancelled', isError: false }
        return false
      }
      result = await backend.save(true)
    }
    saving = false
    if (!result.ok) {
      if (editing.needsSaveAs(result)) return saveAsProject(true)
      fail(result.error)
      return false
    }
    const saved = result.value
    const partialWarning = partialSaveWarning(saved)
    if (partialWarning) {
      // Ctrl+S wrote the report edits into the PBIX; the model edits
      // have nowhere to go there. Say so now, with the remedy as the
      // primary choice, instead of a plain "Saved" the reload then
      // contradicts.
      saveError = partialWarning
      partialSave = true
      status = { message: partialWarning, isError: true }
      await refreshHistory()
      const choice = await ask(
        'Model edits are not in the PBIX file',
        [partialWarning],
        [
          { id: 'saveAs', label: 'Save as project…', primary: true },
          { id: 'keep', label: 'Keep editing' },
        ],
      )
      if (choice === 'saveAs') return saveAsProject()
      return false
    }
    const deleted = saved.deleted.length > 0 ? `, ${plural(saved.deleted.length, 'file')} deleted` : ''
    status = { message: `Saved ${fileName}: ${plural(saved.written.length, 'file')} written${deleted}`, isError: false }
    if (readingTracker.markSaved(readingSigAtStart)) scheduleAutosave()
    noteSelectionSaved(selectionSigAtStart)
    warnPersistSkipped(state.value.skipped)
    await documentSaved()
    return true
  }

  /**
   * File → Save as (Ctrl+Shift+S): the document, edits included, as a new PBIP project, which it
   * then is. With `explain`, says first why (File → Save of a PBIX, PBIT, BIM, …).
   */
  async function saveAsProject(explain = false): Promise<boolean> {
    if (!doc || !canEdit || saving) return false
    const summary = doc.summary
    if (explain) {
      const choice = await ask(
        'Save as a Power BI project',
        [
          `PowerBIN saves edits as a Power BI project (PBIP) folder; ${cleanFileName(summary.fileName)} stays unchanged.`,
          'Embedded PBIX data is not carried over; Enter data and imported Excel/CSV tables are stored in the project and kept.',
        ],
        [
          { id: 'saveAs', label: 'Save as project…', primary: true },
          { id: 'cancel', label: 'Cancel' },
        ],
      )
      if (choice !== 'saveAs') return false
    }
    let folder: string | null
    try {
      folder = isWeb ? await newDraftDir() : await backend.pickFolder('Save as a Power BI project: choose an empty folder')
    } catch (e) {
      fail(`Folder dialog failed: ${String(e)}`)
      return false
    }
    if (!folder) return false
    saving = true
    status = { message: isWeb ? 'Saving as a project…' : `Saving as a project in ${cleanPathForDisplay(folder)}…`, isError: false }
    const readingSigAtStart = readingTracker.signature
    const selectionSigAtStart = selectionSnapshot()
    const state = await backend.persistState()
    if (!state.ok) {
      saving = false
      fail(state.error)
      return false
    }
    let result = await backend.saveAs(folder)
    if (!result.ok && editing.folderNotEmpty(result)) {
      const choice = await ask(
        'Folder not empty',
        [`${cleanPathForDisplay(folder)} is not empty.`, 'Saving into it replaces the files the project writes and keeps the other files.'],
        [
          { id: 'overwrite', label: 'Save into it' },
          { id: 'cancel', label: 'Cancel', primary: true },
        ],
      )
      if (choice !== 'overwrite') {
        saving = false
        status = { message: 'Save cancelled', isError: false }
        return false
      }
      result = await backend.saveAs(folder, true)
    }
    saving = false
    if (!result.ok) {
      fail(result.error)
      return false
    }
    const saved = result.value
    if (isWeb && !publishedSlug) {
      const identity = identityOf(summary)
      writeDraftSlot(identity, {
        path: `${saved.projectDir.replace(/[\\/]+$/, '')}/${saved.pbipFile}`,
        dir: folder,
      })
    }
    if (readingTracker.markSaved(readingSigAtStart)) scheduleAutosave()
    noteSelectionSaved(selectionSigAtStart)
    warnPersistSkipped(state.value.skipped)
    clearExternal()
    externalUntracked = null
    await afterEdit('save')
    saveError = ''
    partialSave = false
    savedAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    void refreshRecent()
    status = { message: isWeb ? `Saved as ${cleanFileName(saved.pbipFile)}` : `Saved as ${cleanFileName(saved.pbipFile)} in ${cleanPathForDisplay(saved.projectDir)}`, isError: false }
    toast(saved.warnings.length > 0 ? 'warning' : 'info', sanitizeMessage(`Saved as ${cleanFileName(saved.pbipFile)}.${saved.warnings.map((w) => ` Note: ${w}.`).join('')}`))
    return true
  }

  /** Old PBIP migration: store the cache-loaded rows in the project
   * itself (save-as into its own folder, which materialises tables
   * whose source cannot run here), so reopening no longer depends on
   * `.pbi/cache.abf`. Explicit only: it replaces the source query
   * with a static table, which a silent save must never do. */
  async function migrateCachedRows() {
    if (!doc || !canEdit || saving) return
    const summary = doc.summary
    const dir = projectDirOf(summary)
    if (!dir) {
      fail('This document has no project folder to store the rows in. Use Save as project instead.')
      return
    }
    saving = true
    status = { message: 'Storing the loaded rows in the project…', isError: false }
    try {
      const state = await backend.persistState()
      if (!state.ok) {
        fail(state.error)
        return
      }
      const result = await backend.saveAs(dir, true)
      if (!result.ok) {
        fail(result.error)
        return
      }
      const saved = result.value
      if (isWeb && !publishedSlug) {
        const identity = identityOf(summary)
        writeDraftSlot(identity, {
          path: `${saved.projectDir.replace(/[\\/]+$/, '')}/${saved.pbipFile}`,
          dir,
        })
      }
      cacheNote = null
      clearExternal()
      externalUntracked = null
      saving = false
      await afterEdit('save')
      saveError = ''
      partialSave = false
      savedAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      void refreshRecent()
      status = { message: `Stored the loaded rows in ${cleanFileName(saved.pbipFile)}`, isError: false }
      toast(saved.warnings.length > 0 ? 'warning' : 'info', sanitizeMessage(`Stored the loaded rows in ${cleanFileName(saved.pbipFile)}.${saved.warnings.map((w) => ` Note: ${w}.`).join('')}`))
    } finally {
      saving = false
    }
  }

  // ---------------------------------------------------------------------------------------------
  // Row-level security: View as
  // ---------------------------------------------------------------------------------------------

  /** A view was applied or stopped: every view re-queries (canvas, grid, measures, Data pane). */
  function viewAsApplied(result: ViewAsResult) {
    viewAsOpen = false
    if (security) security = { ...security, viewAs: result.viewAs }
    const view = result.viewAs
    const message = view.active ? `Now viewing as ${viewAsLabel(view)}` : 'Stopped viewing as: all rows and objects are shown again'
    void settleStatus(message, () => dataChanged()).then(() => toast('info', message))
  }

  /** Modeling → Manage roles applied a role edit (one undo step): an active view follows it at once. */
  async function rolesChanged(result: RoleEditOut, message: string) {
    if (security) security = { ...security, viewAs: result.viewAs }
    await settleStatus(message, () => afterEdit())
  }

  /** Modeling → Perspectives applied a perspective edit (one undo step): a view of it follows at once. */
  async function perspectivesChanged(result: PerspectiveEditOut, message: string) {
    if (security) security = { ...security, viewAs: result.viewAs }
    await settleStatus(message, () => afterEdit())
  }

  /** Model explorer → Functions applied a function edit (one undo step). */
  async function functionsChanged(message: string) {
    await settleStatus(message, () => afterEdit())
  }

  /** Modeling → Translations applied a culture or translation edit (one undo step): a view of the culture follows at once. */
  async function translationsChanged(result: CultureEditOut, message: string) {
    if (security) security = { ...security, viewAs: result.viewAs }
    await settleStatus(message, () => afterEdit())
  }

  async function stopViewAs() {
    if (stoppingViewAs) return
    stoppingViewAs = true
    const result = await backend.viewAs([], null)
    stoppingViewAs = false
    if (result.ok) viewAsApplied(result.value)
    else fail(result.error)
  }

  function reasonOf(table: string): string | null {
    const s = statuses.find((x) => x.name === table)?.lastRefresh?.status
    return s && s.state === 'error' ? (s.message ?? null) : null
  }

  // ---------------------------------------------------------------------------------------------
  // Refresh, blob map, CSV
  // ---------------------------------------------------------------------------------------------

  /** An automatic open-load that arrived while another refresh ran: it
   * queues here instead of being dropped (dropping it stranded the new
   * document on "No data" until a manual Refresh). */
  let pendingOpenLoad: { docId: string; source: RefreshSource } | null = null
  function drainPendingOpenLoad() {
    const pending = pendingOpenLoad
    pendingOpenLoad = null
    if (!pending || pending.docId !== doc?.summary.docId || refreshing) return
    if (anyDataLoaded(statuses)) return
    void startRefresh(null, pending.source, true)
  }

  async function startRefresh(tables: string[] | null, source: RefreshSource = 'query', auto = false) {
    if (!doc) return
    if (refreshing) {
      if (auto && tables === null) pendingOpenLoad = { docId: doc.summary.docId, source }
      return
    }
    const docId = doc.summary.docId
    const fromCache = source === 'cache'
    // `cache` without a PBIP cache is the data saved in a PBIX: Desktop shows it without a note.
    const pbipCache = fromCache && doc.summary.cache !== null
    const asOf = formatTimestamp(doc.summary.cache?.modified)
    run = newRun(docId, tables)
    // Loading saved data is quick and quiet: the panel opens only if something fails.
    // In published view mode the status bar already reports the refresh;
    // auto-opening the panel added a second loading surface over the board.
    refreshPanelOpen = !fromCache && !viewMode
    status = {
      message: pbipCache ? 'Loading cached data…' : fromCache ? 'Loading data…' : tables ? `Refreshing ${tables.join(', ')}…` : 'Refreshing all tables…',
      isError: false,
    }
    let doneToast: string | null = null
    // Announced after dataChanged() below, with the toast: setting it
    // here left "Loaded …" beside a "No data loaded" chip and stale
    // visuals until the statuses reload landed.
    let doneStatus: { message: string; isError: boolean } | null = null
    const result = await backend.refresh(tables, source, (event) => {
      if (run && run.outcome === 'running' && run.docId === docId) run = applyProgress(run, event)
    })
    if (!run || run.docId !== docId || doc?.summary.docId !== docId) {
      drainPendingOpenLoad()
      return
    }
    if (result.ok) {
      const report = result.value
      run = applyReport(run, report)
      const failed = report.tables.filter((t) => t.status.state !== 'ok' || t.columns.some((c) => c.status.state !== 'ok')).length
      const seconds = (report.durationMs / 1000).toFixed(1)
      if (pbipCache) cacheNote = { asOf }
      else if (report.ok && tables === null) cacheNote = null
      // The Data pane hides hidden tables, so a bare count reads as a
      // mismatch ("Refreshed 11" vs 10 rows): name the hidden ones.
      const hiddenNames = new Set((doc?.tree.tables ?? []).filter((t) => t.hidden).map((t) => t.name))
      const hiddenCount = report.tables.filter((t) => hiddenNames.has(t.name)).length
      const tableCount = `${plural(report.tables.length, 'table')}${hiddenCount ? ` (${hiddenCount} hidden)` : ''}`
      const done = pbipCache
        ? `Loaded cached data${asOf ? ` (as of ${asOf})` : ''}: ${tableCount} in ${seconds} s`
        : fromCache
          ? `Loaded ${tableCount} in ${seconds} s`
          : `Refreshed ${tableCount} in ${seconds} s`
      if (report.ok) {
        doneStatus = { message: done, isError: false }
        refreshPanelOpen = false
        // Fired after dataChanged() below: the toast says the data is
        // loaded, so the repainted visuals must already show it.
        doneToast = done
      } else {
        doneStatus = {
          message: `${pbipCache ? 'Cached data loaded' : fromCache ? 'Data loaded' : 'Refresh finished'} in ${seconds} s: ${plural(failed, 'table')} with errors`,
          isError: true,
        }
        refreshPanelOpen = true
      }
    } else if (result.kind === 'cancelled') {
      run = stopRun(run, 'cancelled')
      doneStatus = { message: 'Refresh cancelled — the previous data is kept', isError: false }
    } else {
      run = stopRun(run, 'error', result.error)
      fail(result.error)
    }
    await dataChanged()
    if (doneStatus) status = doneStatus
    if (doneToast) toast('info', doneToast)
    drainPendingOpenLoad()
  }

  async function cancelRefresh() {
    if (!run || run.outcome !== 'running') return
    run = { ...run, cancelling: true }
    const result = await backend.cancelRefresh()
    if (!result.ok) fail(result.error)
  }

  async function chooseBlobMap() {
    try {
      const path = await backend.pickFile('Choose a blob map (blob-map.json)', [{ name: 'Blob map', extensions: ['json'] }])
      if (!path) return
      const result = await backend.setBlobMap(path)
      if (!result.ok) {
        fail(result.error)
        return
      }
      blobMap = result.value
      toast('info', `Blob map ${cleanFileName(path)} will be used by the next refresh.`)
    } catch (e) {
      fail(`Open dialog failed: ${String(e)}`)
    }
  }

  async function clearBlobMap() {
    const result = await backend.setBlobMap(null)
    if (result.ok) {
      blobMap = result.value
      toast('info', 'Blob map cleared: blob sources are offline.')
    } else fail(result.error)
  }

  function csvLoaded(table: string, result: CsvLoad) {
    csvTarget = null
    if (run) run = applyReport(run, result.report, false)
    const warnings = result.report.diagnostics.filter((d) => d.severity !== 'info')
    const message = `Loaded ${plural(result.rows, 'row')} into ${table} from CSV`
    const kind = warnings.length > 0 ? 'warning' : 'info'
    const text = `${message}${warnings.length > 0 ? ` (${plural(warnings.length, 'warning')}: ${warnings[0].message})` : ''}.`
    void settleStatus(message, () => dataChanged()).then(() => toast(kind, text))
  }

  // ---------------------------------------------------------------------------------------------
  // Selection and navigation
  // ---------------------------------------------------------------------------------------------

  function setView(view: ViewId) {
    // Model view's Properties pane is about model objects: a visual (or page /
    // filter) selected on the canvas must not linger there as stale context.
    if (view === 'model' && selected != null && !owners.has(selected)) {
      const table = dataTable
      if (table) void select(table.id)
      else {
        selected = null
        details = null
        detailsError = null
      }
    }
    activeView = view
    backstage = null
    // Only the Report and Table views have the formula bar.
    if (view !== 'report' && view !== 'table') newObject = null
    if (view === 'tmdl') void loadTmdl()
  }

  function showTable(name: string) {
    const table = doc?.tree.tables.find((t) => t.name === name)
    if (!table) return
    setView('table')
    void select(table.id)
  }

  async function select(id: number) {
    selected = id
    if (calcItem && calcItem.tableId !== id) calcItem = null
    multiSelected = []
    // Selecting another object drops a new column, measure or table that was not committed.
    newObject = null
    const owner = owners.get(id)
    if (owner) {
      lastTableId = owner.id
      if (activeView === 'tmdl' && tmdl) tmdlPath = tmdl.files.find((f) => f.table === owner.name)?.path ?? tmdlPath
    }
    const seq = ++detailsSeq
    detailsLoading = true
    detailsError = null
    const result = await backend.objectDetails(id)
    if (seq !== detailsSeq) return
    detailsLoading = false
    if (result.ok) {
      details = result.value
    } else {
      details = null
      detailsError = result.error
    }
  }

  function selectVisual(id: number | null) {
    selectedVisualId = id
    if (id != null) void select(id)
  }

  /** Data pane Ctrl/Shift+click: two or more fields are edited together in the Properties pane. */
  function selectMany(ids: number[]) {
    if (ids.length === 1) {
      void select(ids[0])
      return
    }
    ++detailsSeq
    selected = null
    details = null
    detailsError = null
    detailsLoading = false
    newObject = null
    multiSelected = ids
    if (ids.length > 0) {
      const owner = owners.get(ids[ids.length - 1])
      if (owner) lastTableId = owner.id
    }
  }

  /** The Data pane's in-place rename (Enter or leaving the field):
   *  a hierarchy or level through its hierarchy edit, a table, column
   *  or measure through `model.object.rename` — the same undoable,
   *  auto-saved edit as Table/Column tools → Name, so the new name is
   *  in the PBIP/PBIX the auto-save writes and survives a reload. The
   *  Data pane used to offer rename only for hierarchies: a table,
   *  column or measure could not be renamed from the pane at all. */
  async function commitRename(name: string | null) {
    const id = renaming
    renaming = null
    if (id == null || name == null || !doc) return
    if (name.trim() === '') {
      fail('Enter a name.')
      return
    }
    const found = findHierarchy(doc.tree, id)
    if (found) {
      const change = found.level ? modeling.renameLevelChange(found.hierarchy, found.level.id, name) : modeling.renameHierarchyChange(found.hierarchy, name)
      const error = await applyHierarchyChange(change)
      if (error) fail(error)
      return
    }
    const object = doc.tree.tables.flatMap((t) => [t, ...t.columns, ...t.measures]).find((o) => o.id === id)
    if (!object || name.trim() === object.name) return
    const error = await renameObject(id, object.name, name.trim())
    if (error) fail(error)
  }

  /** Shows a page of the current report; the page left is pushed on the Back history. */
  function selectPage(id: number, remember = true) {
    showPage(report?.id ?? null, id, remember)
  }

  /** Shows page `id` of report `toReport` (another report after a cross-report drillthrough). */
  function showPage(toReport: number | null, id: number, remember = true) {
    const current = report && page ? { report: report.id, page: page.id } : null
    if (remember && current && (current.page !== id || current.report !== toReport)) navHistory = [...navHistory.slice(-49), current]
    if (toReport != null) reportId = toReport
    pageId = id
    selectedVisualId = null
  }

  function selectReport(id: number) {
    reportId = id
    pageId = null
    selectedVisualId = null
    navHistory = []
  }

  // ---------------------------------------------------------------------------------------------
  // Interactive canvas
  // ---------------------------------------------------------------------------------------------

  // A new page starts without canvas state until its first render.
  // Keyed by report/page NAME: ids change across edit/undo/reload of
  // the same page, and clearing on id churn wiped the saved
  // selections and filters the panes were showing.
  let canvasKey: string | null = null
  $effect(() => {
    const key = canvasStateKey(report?.name ?? null, page?.name ?? null, doc?.summary.docId ?? null)
    untrack(() => {
      if (shouldClearCanvasState(canvasKey, key)) {
        canvasKey = key
        canvasInfo = null
        canvasIncoming = null
        canvasFilters = null
      }
    })
  })

  // Remember where the user is, for the next page reload.
  $effect(() => {
    const summary = doc?.summary
    const restore = report && page
      ? { report: report.name, page: page.name, visual: selectedVisual?.name ?? null }
      : null
    if (summary && restore) {
      try {
        sessionStorage.setItem(viewRestoreKey(summary), JSON.stringify(restore))
      } catch {
        // Storage blocked: reload falls back to the start page.
      }
    }
  })

  function canvasRendered(dto: RenderedPage) {
    // Document id too: a late render of the previous document (same
    // report/page names) painted its Sales/Date selections into the
    // Filters pane of the document just opened.
    if (!canvasRenderIsCurrent(dto, doc?.summary.docId, report?.name, page?.name)) return
    if (renderStartedAt > 0) {
      const ms = Math.round(performance.now() - renderStartedAt)
      renderStartedAt = 0
      renderLog = [{ page: dto.pageDisplayName, ms, visuals: dto.visuals.length, at: new Date().toLocaleTimeString() }, ...renderLog].slice(0, 20)
    }
    if (!canvasInfo && dto.warnings.length > 0) toast('warning', `Saved slicer selection not applied: ${dto.warnings[0]}`)
    canvasInfo = dto
    // A selection/filter change with no document edit still has to
    // reach the file, or a reload loses it.
    if (readingTracker.observe(readingStateSignature(dto.selections), dto.isDefault, `${dto.report}\0${dto.page}`) && doc) {
      autosaveGate.edited(doc.summary.docId)
      scheduleAutosave()
    }
    // Only a changed filter context re-evaluates the Measures panel (not every scroll).
    if (JSON.stringify(dto.effectiveFilters) !== JSON.stringify(canvasFilters)) canvasFilters = dto.effectiveFilters
    // Reader state changed since the saved baseline: persist it (auto-save
    // writes the slicer/filter state into the file) so reload restores it.
    const selectionKey = `${doc?.summary.docId ?? ''}|${dto.report}|${dto.page}`
    const selectionSig = selectionSignature(dto.selections, dto.effectiveFilters)
    const previousSig = selectionLatest.get(selectionKey)
    selectionLatest.set(selectionKey, selectionSig)
    // The baseline is the saved state, so only a default render may
    // set it. A first observed render that is already non-default
    // (a range set before this page was ever rendered here, a render
    // dropped by the load gate) baselined the change as saved and a
    // reload lost it; an empty baseline keeps it dirty until a write
    // actually includes it.
    if (!selectionBaseline.has(selectionKey)) {
      selectionBaseline.set(selectionKey, dto.isDefault ? selectionSig : '')
      if (refreshSelectionDirty()) scheduleAutosave()
    }
    // Only a changed signature schedules: re-scheduling on every
    // scroll render would push the debounce out forever.
    else if (previousSig !== selectionSig && refreshSelectionDirty()) scheduleAutosave()
    else refreshSelectionDirty()
  }

  function canvasAction(action: CanvasAction) {
    switch (action.kind) {
      case 'back': {
        const previous = navHistory.at(-1)
        if (previous == null || !reports.some((r) => r.id === previous.report && r.pages.some((p) => p.id === previous.page))) {
          toast('info', 'There is no previous page to go back to.')
          return
        }
        navHistory = navHistory.slice(0, -1)
        showPage(previous.report, previous.page, false)
        break
      }
      case 'navigate': {
        const target = report ? backend.pageIdOf(report.id, action.page) : null
        if (target != null) selectPage(target)
        else toast('info', `The page ${action.displayName} is not in this report.`)
        break
      }
      case 'webUrl':
        webLink = action.url
        break
      case 'bookmark': {
        // The backend has already applied the bookmark's slicer and cross-filter state.
        if (action.page != null && action.page !== page?.name) {
          const target = report ? backend.pageIdOf(report.id, action.page) : null
          if (target != null) selectPage(target)
        }
        activeBookmark = action.name
        status = { message: bookmarkMessage(action.displayName, action.notApplied ?? []), isError: false }
        break
      }
      case 'drillthrough': {
        // The backend has already filtered the drillthrough page; Back returns to this one.
        const toReport = action.report ? backend.reportIdOf(action.report) : (report?.id ?? null)
        const target = toReport != null ? backend.pageIdOf(toReport, action.page) : null
        if (toReport == null || target == null) {
          toast('info', `The page ${action.displayName} is not in ${action.report ? `the report ${action.report}` : 'this report'}.`)
          break
        }
        showPage(toReport, target)
        const skipped = action.notApplied ?? []
        status = {
          message: `Drilled through to ${action.displayName}${skipped.length > 0 ? `; filters not kept: ${skipped.join(', ')}` : ''}`,
          isError: false,
        }
        break
      }
      case 'notAvailable':
        toast('info', action.message)
        break
    }
  }

  function bookmarkMessage(name: string, skipped: string[]): string {
    return `Bookmark ${name} applied${skipped.length > 0 ? `; not applied yet: ${skipped.join(', ')}` : ''}`
  }

  // The Bookmarks pane lists the current report's bookmarks; they are read when it opens.
  $effect(() => {
    const key = doc && report ? `${doc.summary.docId}:${report.id}:${history?.revision ?? 0}` : null
    const open = panes.bookmarks
    untrack(() => {
      if (key !== bookmarksKey) {
        const sameReport = key != null && bookmarksKey != null && key.split(':').slice(0, 2).join(':') === bookmarksKey.split(':').slice(0, 2).join(':')
        bookmarksKey = key
        bookmarks = null
        bookmarksError = null
        if (!sameReport) {
          activeBookmark = null
          slideshow = null
        }
      }
      if (key != null && open && bookmarks == null && bookmarksError == null && report) void loadBookmarks(report.id, key)
    })
  })

  async function loadBookmarks(reportId: number, key: string) {
    const result = await backend.reportBookmarks(reportId)
    if (key !== bookmarksKey || bookmarks != null) return
    if (result.ok) bookmarks = result.value
    else if (result.kind !== 'cancelled') bookmarksError = result.error
  }

  /** Applies a bookmark from the Bookmarks pane or the slideshow (as a bookmark button does). */
  async function applyBookmark(name: string) {
    if (!report || !page) return
    const result = await backend.applyBookmark(report.id, page.id, name)
    if (!result.ok) {
      if (result.kind !== 'cancelled') fail(result.error)
      return
    }
    const out = result.value
    activeBookmark = out.bookmark
    const target = out.navigated ? backend.pageIdOf(report.id, out.rendered.page) : null
    // A new page renders itself with the bookmark's state; the current one takes the render.
    if (target != null) selectPage(target)
    else canvasIncoming = out.rendered
    status = { message: bookmarkMessage(out.displayName, out.notApplied), isError: false }
  }

  /** View: shows the bookmarks one after the other from the first, with a bar to step through them. */
  async function startSlideshow() {
    if (!bookmarks || bookmarks.length === 0) return
    slideshow = 0
    await applyBookmark(bookmarks[0].name)
    await tick()
    slideshowBar?.querySelector<HTMLButtonElement>('button.next:not(:disabled), button.exit')?.focus()
  }

  async function stepSlideshow(delta: number) {
    if (slideshow == null || !bookmarks) return
    const next = slideshow + delta
    if (next < 0 || next >= bookmarks.length) return
    slideshow = next
    await tick()
    // At the first or last bookmark the pressed button turns disabled: keep the focus in the bar.
    const focused = document.activeElement
    if (slideshowBar && (!slideshowBar.contains(focused) || (focused as HTMLButtonElement).disabled)) slideshowBar.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
    await applyBookmark(bookmarks[next].name)
  }

  function exitSlideshow() {
    slideshow = null
    status = { message: 'Bookmark slideshow closed', isError: false }
    document.querySelector<HTMLButtonElement>('.bookmarks button.view')?.focus()
  }

  function slideshowKey(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation()
      event.preventDefault()
      exitSlideshow()
    }
  }

  async function resetCanvas() {
    if (!report || !page) return
    const result = await backend.resetPage(report.id, page.id)
    if (result.ok) {
      canvasIncoming = result.value
      status = { message: 'Reset to default: the report’s saved slicer selections', isError: false }
    } else if (result.kind !== 'cancelled') fail(result.error)
  }

  async function clearCanvasSelection(visual: string) {
    if (!report || !page) return
    const result = await backend.clearSelections(report.id, page.id, visual)
    if (result.ok) canvasIncoming = result.value
    else if (result.kind !== 'cancelled') fail(result.error)
  }

  function selectVisualByName(name: string): boolean {
    const v = page?.visuals.find((x) => x.name === name)
    if (!v) return false
    selectVisual(v.id)
    return true
  }

  async function copyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url)
      toast('info', 'Link copied.')
    } catch {
      toast('warning', 'The link could not be copied; select it and copy it manually.')
    }
  }

  /** A field chip of the Visualizations pane: select the model object it refers to. */
  function selectField(table: string | null, field: string | null) {
    if (!table || !field) return
    const t = doc?.tree.tables.find((x) => x.name.toLowerCase() === table.toLowerCase())
    const item = t?.measures.find((m) => m.name.toLowerCase() === field.toLowerCase()) ?? t?.columns.find((c) => c.name.toLowerCase() === field.toLowerCase())
    if (item) void select(item.id)
  }

  // The page's filter state (report + page filters) for the canvas (renderer slot).
  $effect(() => {
    const docId = doc?.summary.docId ?? null
    const r = report?.id ?? null
    const p = page?.id ?? null
    // Document in the key: report/page object ids repeat across
    // documents, so keying on them alone did not re-run this effect
    // when a new document landed with the same ids and names, and the
    // previous document's filters stayed on screen.
    void filterStateKey(doc?.summary.docId, r, p)
    void report?.name
    void page?.name
    const mine = ++filterSeq
    // Keep the shown filters until the new answer lands (atomic swap);
    // blanking them repainted the canvas filterless for a frame.
    if (r == null || !localModel || !backend.hasBackend) {
      pageFilters = null
      return
    }
    void backend.reportFilters(r, p).then((result) => {
      if (mine !== filterSeq || docId !== doc?.summary.docId) return
      pageFilters = result.ok ? result.value : null
    })
  })

  // The page's saved Page view setting (`displayOption`, usually
  // FitToPage) deliberately does not set the zoom: a document opens
  // at Actual size (100%) or the user's saved choice for it
  // (showDocument), and switching pages never stomps a zoom the user
  // picked. Fit is still View → Page view / the status bar button.
  //
  // Remember the user's zoom choice for this document, so reopening
  // or reloading it lands on the same zoom instead of back at 100%.
  $effect(() => {
    const path = doc?.summary.path
    const choice = { mode: zoomMode, percent: zoomPercent }
    if (!path) return
    const key = zoomStorageKey(publishedSlug ?? path, publishedSlug ? 'slug' : 'path')
    if (!key) return
    try {
      localStorage.setItem(key, JSON.stringify(choice))
    } catch {
      // Storage blocked: the choice lasts for this session only.
    }
  })

  // A renamed title follows the document when its draft materialises
  // (session identity → draft path), so a reload finds it by path.
  $effect(() => {
    const summary = doc?.summary
    const title = pendingTitle
    if (!isWeb || publishedSlug || !summary || !title || !/[\\/]/.test(summary.path)) return
    try {
      const identity = identityOf(summary)
      const registry = parseTitleRegistry(localStorage.getItem(TITLE_KEY))
      if (registry[identity] !== title) {
        localStorage.setItem(TITLE_KEY, JSON.stringify(withDocumentTitle(registry, [identity], title)))
      }
    } catch {
      // Storage blocked: the title lasts for this session only.
    }
  })

  function onMeasures(values: MeasureValue[]) {
    measureValues = new Map(values.filter((m) => m.id != null && m.error == null).map((m) => [m.id as number, m.formatted ?? '']))
  }

  function quickQuery(text: string) {
    if (activeView !== 'dax') setView('dax')
    queueMicrotask(() => daxView?.addQuery(text, true))
  }

  function dataContext(target: DataTarget): MenuItem[] {
    const items: MenuItem[] = []
    if (target.kind === 'table') {
      const t = target.table
      const s = statuses.find((x) => x.name === t.name)
      items.push(
        ...properties(t.id),
        { label: 'Rename', enabled: canEdit && t.kind !== 'remote', title: t.kind === 'remote' ? 'A remote table cannot be renamed offline' : canEdit ? `Rename table '${t.name}'; DAX, M and report fields follow` : 'Needs a document with a local model', onclick: () => (renaming = t.id) },
        newMeasureItem(t),
        newColumnItem(t),
        ...modeling.dateTableMenu(t, canEdit, openDateTable),
        ...(enterData.isEnterDataTable(t)
          ? [
              {
                label: 'Edit data',
                icon: 'enterData' as const,
                enabled: canEdit,
                title: canEdit ? `Edit the rows of '${t.name}' in the Create Table dialog` : 'Edit data needs a document with a local model',
                onclick: () => void editData(t),
              },
            ]
          : []),
        ...deleteItem(t.id),
        { separator: true, label: '' },
        { label: 'Refresh data', icon: 'refresh', enabled: canRefresh && !refreshing && t.kind !== 'remote', onclick: () => void startRefresh([t.name]) },
        { label: 'Load CSV manually…', icon: 'csv', enabled: (s?.canLoadCsv ?? false) && backend.hasBackend && !refreshing, onclick: () => (csvTarget = { table: t.name, reason: reasonOf(t.name) }) },
        { label: 'View data', icon: 'data', onclick: () => showTable(t.name) },
        { separator: true, label: '' },
        { header: true, label: 'Quick queries' },
        { label: 'Show top 100 rows', icon: 'play', enabled: localModel, onclick: () => quickQuery(`EVALUATE\n\tTOPN(100, ${daxTableRef(t.name)})\n`) },
      )
    } else if (target.kind === 'level') {
      const { hierarchy: h, level } = target
      const index = h.levels.findIndex((l) => l.id === level.id)
      const hierarchyAction = (change: modeling.HierarchyChange | null) => () => void applyHierarchyChange(change).then((error) => error && fail(error))
      items.push(
        ...properties(h.id),
        { label: 'Rename', enabled: canEdit, title: canEdit ? `Rename level '${level.name}'` : 'Needs a document with a local model', onclick: () => (renaming = level.id) },
        { label: 'Remove from hierarchy', icon: 'close', enabled: canEdit, title: h.levels.length === 1 ? `Deletes '${h.name}': it has no other level` : `Remove '${level.name}' from '${h.name}'`, onclick: hierarchyAction(modeling.removeLevelChange(h, level.id)) },
        { separator: true, label: '' },
        { label: 'Move up', icon: 'chevronUp', enabled: canEdit && index > 0, onclick: hierarchyAction(modeling.moveLevelChange(h, level.id, -1)) },
        { label: 'Move down', icon: 'chevronDown', enabled: canEdit && index >= 0 && index < h.levels.length - 1, onclick: hierarchyAction(modeling.moveLevelChange(h, level.id, 1)) },
      )
    } else if (target.field.kind === 'measure') {
      const m = target.field.item
      const name = m.name.replaceAll(']', ']]')
      const explain = explainAction(m, target.table)
      items.push(
        ...properties(m.id),
        { label: 'Rename', enabled: canEdit, title: canEdit ? `Rename measure '${m.name}'; DAX and report fields follow` : 'Needs a document with a local model', onclick: () => (renaming = m.id) },
        newMeasureItem(target.table),
        newColumnItem(target.table),
        ...deleteItem(m.id),
        { separator: true, label: '' },
        { label: 'Explain with AI', icon: 'ai', enabled: explain.enabled, title: explain.title, onclick: explain.run },
        { separator: true, label: '' },
        { header: true, label: 'Quick queries' },
        { label: 'Evaluate', icon: 'play', enabled: localModel, onclick: () => quickQuery(`EVALUATE\n\tROW("${m.name.replaceAll('"', '""')}", [${name}])\n`) },
        {
          label: 'Define and evaluate',
          icon: 'play',
          enabled: localModel,
          onclick: () => quickQuery(`DEFINE\n\tMEASURE ${daxColumnRef(target.table.name, m.name)} =\n\t\t${m.expression.trim().replaceAll('\n', '\n\t\t')}\n\nEVALUATE\n\tROW("${m.name.replaceAll('"', '""')}", [${name}])\n`),
        },
      )
    } else if (target.field.kind === 'column') {
      const c = target.field.item
      const table = target.table
      const group = groupItem(table, c)
      items.push(
        ...properties(c.id),
        { label: 'Rename', enabled: canEdit && c.kind !== 'rowNumber', title: c.kind === 'rowNumber' ? 'The row-number column cannot be renamed' : canEdit ? `Rename column '${c.name}'; DAX and report fields follow` : 'Needs a document with a local model', onclick: () => (renaming = c.id) },
        newMeasureItem(table),
        newColumnItem(table),
        ...(group ? [group] : []),
        { label: 'View data', icon: 'data', onclick: () => showTable(table.name) },
        ...deleteItem(c.id),
        { separator: true, label: '' },
        {
          label: 'Create hierarchy',
          icon: 'hierarchy',
          enabled: canEdit && c.kind !== 'rowNumber',
          title: canEdit ? `A new hierarchy of '${table.name}' with '${c.name}' as its level` : 'Needs a document with a local model',
          onclick: () => void createHierarchy(table, c.name),
        },
      )
      if (table.hierarchies.length > 0) {
        items.push({ header: true, label: 'Add to hierarchy' })
        for (const h of table.hierarchies) {
          const blocker = modeling.addLevelBlocker(h, c.name)
          items.push({
            label: h.name,
            icon: 'hierarchy',
            enabled: canEdit && blocker === null,
            title: blocker ?? `Add '${c.name}' to '${h.name}' as its bottom level`,
            onclick: () => void applyHierarchyChange(modeling.addLevelChange(h, c.name)).then((error) => error && fail(error)),
          })
        }
      }
      items.push(
        { separator: true, label: '' },
        { header: true, label: 'Quick queries' },
        { label: 'Show data preview', icon: 'play', enabled: localModel, onclick: () => quickQuery(`EVALUATE\n\tTOPN(100, DISTINCT(${daxColumnRef(table.name, c.name)}))\n`) },
      )
    } else {
      const h = target.field.item
      items.push(
        ...properties(h.id),
        { label: 'Rename', enabled: canEdit, title: canEdit ? `Rename hierarchy '${h.name}'` : 'Needs a document with a local model', onclick: () => (renaming = h.id) },
        ...deleteItem(h.id),
      )
    }
    return items
  }

  /** "New measure" of the Data pane context menu: a measure whose home table is `table`. */
  function newMeasureItem(table: TableDto): MenuItem {
    const blocker = modeling.newMeasureBlocker(table, canEdit)
    return { label: 'New measure', icon: 'newMeasure', enabled: blocker === null, title: blocker ?? `Add a measure to '${table.name}'`, onclick: () => startNewMeasure(table) }
  }

  /** Column → Create hierarchy: "<column> Hierarchy" with the column as its level, then selected. */
  async function createHierarchy(table: TableDto, column: string) {
    const change = modeling.createHierarchyChange(table, column)
    const error = await applyEdits([change.edit], change.label)
    if (error) {
      fail(error)
      return
    }
    const created = doc?.tree.tables.find((t) => t.name === table.name)?.hierarchies.find((h) => h.name === change.name)
    if (created) void select(created.id)
  }


  /** "New column" of the Data pane context menu: a calculated column of `table`. */
  function newColumnItem(table: TableDto): MenuItem {
    const blocker = modeling.newColumnBlocker(table, canEdit)
    return { label: 'New column', icon: 'newColumn', enabled: blocker === null, title: blocker ?? `Add a calculated column to '${table.name}'`, onclick: () => startNewColumn(table) }
  }

  /** "Properties" for the Data pane context menu (the Model view always shows the pane). */
  function properties(id: number): MenuItem[] {
    if (activeView === 'model') return []
    return [
      {
        label: 'Properties',
        icon: 'settings',
        onclick: () => {
          void select(id)
          panes = { ...panes, properties: true }
          collapsed = { ...collapsed, properties: false }
        },
      },
      { separator: true, label: '' },
    ]
  }

  // ---------------------------------------------------------------------------------------------
  // AI (opt-in)
  // ---------------------------------------------------------------------------------------------

  async function refreshAi() {
    aiStatus = await ai.loadStatus()
  }

  function openAiOptions() {
    backstage = null
    optionsPage = 'ai'
    optionsOpen = true
  }

  // ---------------------------------------------------------------------------------------------
  // Document recovery (Auto recovery journals of a session that ended without saving)
  // ---------------------------------------------------------------------------------------------

  /** Shows Document recovery when an earlier session left unsaved edits; hides it when none are left. */
  async function checkRecovery() {
    if (!backend.hasBackend) return
    const listed = await backend.recoverableEdits()
    recovery = listed.ok && listed.value.journals.length > 0 ? listed.value.journals : null
  }

  async function restoreRecovery(id: string) {
    if (!(await confirmDiscard())) return
    const seq = ++openSeq
    recoveryPending = id
    let done: string | null = null
    busy = true
    busyLabel = 'Restoring unsaved edits…'
    status = { message: busyLabel, isError: false }
    try {
      const restored = await backend.restoreRecovery(id)
      if (seq !== openSeq) {
        if (restored.ok) void backend.closeDocument(restored.value.views.summary.docId, true)
        return
      }
      if (!restored.ok) {
        fail(restored.error)
        return
      }
      const { views, failed, replayed, edits } = restored.value
      showDocument(views)
      const name = cleanFileName(views.summary.fileName)
      if (failed) {
        toast('warning', `Restored ${replayed} of ${plural(edits, 'edit')} of ${name}: ${failed.command} failed (${failed.message}). Its recovery file is kept until you discard it.`)
      } else {
        done = `Restored ${plural(edits, 'unsaved edit')} of ${name}: save to keep them`
      }
    } finally {
      recoveryPending = null
      if (seq === openSeq) busy = false
      await checkRecovery()
    }
    // Said once Document recovery has closed and the focus has moved.
    if (done && seq === openSeq) {
      await focusAfterBar()
      void announce(done)
    }
  }

  async function discardRecovery(journal: backend.RecoveryJournal) {
    const name = journal.path ? cleanFileName(journal.path) : 'this file'
    const choice = await ask('Discard unsaved edits', [`Delete the ${plural(journal.edits, 'unsaved edit')} of ${name}?`, 'They cannot be restored afterwards.'], [
      { id: 'discard', label: 'Discard', primary: true },
      { id: 'cancel', label: 'Cancel' },
    ])
    if (choice !== 'discard') return
    recoveryPending = journal.recoveryId
    try {
      const discarded = await backend.discardRecovery(journal.recoveryId)
      if (!discarded.ok) fail(discarded.error)
    } finally {
      recoveryPending = null
      await checkRecovery()
    }
  }

  // ---------------------------------------------------------------------------------------------
  // External changes (another program changed the open project's files): Reload, Keep mine, Compare
  // ---------------------------------------------------------------------------------------------

  function clearExternal() {
    external = null
    externalKept = null
    externalEpoch += 1
  }

  /** Checks the open project's files for external changes and shows or hides the notification bar. */
  async function checkExternal(docId: string) {
    if (externalChecking || saving || reloading || externalUntracked === docId || docId !== doc?.summary.docId) return
    externalChecking = true
    const epoch = externalEpoch
    try {
      const result = await backend.externalChanges(docId)
      if (epoch !== externalEpoch || docId !== doc?.summary.docId || !result.ok) return
      if (result.value === null) {
        externalUntracked = docId
        return
      }
      const changes = result.value
      if (changes.length === 0) {
        if (external) clearExternal()
        return
      }
      const key = changes.map((c) => `${c.change}:${c.path}`).join('\n')
      if (external?.key !== key) {
        external = { docId, changes, key }
        // The bar's own status role is not announced when it appears with its text: the status
        // bar's live region says it, once the bar is in place (NVDA may drop a live-region change
        // made in the same frame as the bar's insertion).
        const what = changes.length === 1 ? `${changes[0].path} was` : `${changes.length} project files were`
        const message = `Files changed on disk: ${what} changed by another program. Reload, Keep mine or Compare in the bar below the ribbon.`
        void (async () => {
          await new Promise((resolve) => setTimeout(resolve, ANNOUNCE_DELAY_MS))
          if (external?.key === key) status = { message, isError: false }
        })()
      }
    } finally {
      externalChecking = false
    }
  }

  /** Reload: rereads the project from disk (asking first when unsaved edits would be discarded). */
  async function reloadFromDisk() {
    if (!doc || reloading || saving) return
    const docId = doc.summary.docId
    const fileName = cleanFileName(doc.summary.fileName)
    compare = null
    const h = await backend.history()
    if (docId !== doc?.summary.docId) return
    const dirty = h.ok && h.value.dirty
    if (dirty) {
      const choice = await ask(
        'Reload from disk',
        [`Reloading rereads ${fileName} from disk and discards your unsaved edits.`, 'Keep mine keeps them instead; Save then asks before overwriting the files on disk.'],
        [
          { id: 'reload', label: 'Reload and discard edits' },
          { id: 'cancel', label: 'Cancel', primary: true },
        ],
      )
      if (choice !== 'reload' || docId !== doc?.summary.docId) return
    }
    const seq = ++openSeq
    reloading = true
    externalEpoch += 1
    busy = true
    busyLabel = `Reloading ${fileName}…`
    status = { message: busyLabel, isError: false }
    try {
      const result = await backend.reloadDocument(dirty)
      if (seq !== openSeq) return
      if (!result.ok) {
        fail(result.error)
        return
      }
      showDocument(result.value)
      await focusAfterBar()
      if (seq === openSeq) void announce(`Reloaded ${fileName} from disk`)
    } finally {
      reloading = false
      if (seq === openSeq) busy = false
    }
  }

  /** Keep mine: hides the bar for these changes; Save asks before overwriting them. */
  function keepMine() {
    compare = null
    externalKept = external?.key ?? null
    status = { message: 'Kept your version: Save asks before overwriting the files changed on disk', isError: false }
    void focusAfterBar()
  }

  /**
   * The bar or a dialog left with the focused button: focus goes to the ribbon tab (before the
   * bar), not the page.
   */
  async function focusAfterBar() {
    await new Promise((resolve) => setTimeout(resolve))
    const now = document.activeElement
    if (now && now !== document.body && now.isConnected) return
    document.querySelector<HTMLElement>('.ribbon [role="tab"][aria-selected="true"]')?.focus()
  }

  /**
   * Shows an outcome in the status bar once a focus move has been spoken: VoiceOver and Orca drop
   * a live-region change made just before the focus moves.
   */
  async function announce(message: string) {
    await new Promise((resolve) => setTimeout(resolve, ANNOUNCE_DELAY_MS))
    status = { message, isError: false }
  }

  /** Compare: the document, unsaved edits included, object by object with its files on disk. */
  async function compareWithDisk() {
    if (!doc) return
    backstage = null
    const request = { docId: doc.summary.docId, against: null, diff: null, error: null }
    compare = request
    const result = await backend.diffWithDisk()
    if (compare !== request) return
    compare = result.ok ? { ...request, diff: result.value } : { ...request, error: result.error }
  }

  /** File > Compare: the document, unsaved edits included, with another file or folder the user picks. */
  async function compareWithPath(kind: 'file' | 'folder') {
    if (!doc) return
    const docId = doc.summary.docId
    let path: string | null
    try {
      path = await backend.pickPath(kind, kind === 'folder' ? 'Compare with a PBIP or TMDL folder' : 'Compare with a Power BI file')
    } catch (e) {
      fail(`Open dialog failed: ${String(e)}`)
      return
    }
    if (!path || docId !== doc?.summary.docId) return
    backstage = null
    // The other side's label: its name, with its folder when it is named as this document.
    const parts = path.split(/[\\/]/).filter((s) => s)
    const base = cleanFileName(parts.at(-1) ?? path)
    const name = base === cleanFileName(doc.summary.fileName) && parts.length > 1 ? `${cleanFileName(parts.at(-2) ?? '')}/${base}` : base
    const request = { docId, against: name, diff: null, error: null }
    compare = request
    const result = await backend.diffWithPath(path)
    if (compare !== request) return
    compare = result.ok ? { ...request, diff: result.value } : { ...request, error: result.error }
  }

  /** Opens the Explain with AI pane for `measure` (a new request each time). */
  function explainMeasure(measure: MeasureDto, table: TableDto) {
    if (!doc) return
    explainTarget = { docId: doc.summary.docId, table: table.name, measure: measure.name, expression: measure.expression, seq: ++explainSeq }
    collapsed = { ...collapsed, explain: false }
  }

  /** Shows the consent dialog; resolves `true` only after "Allow and send" recorded the consent. */
  const askConsent: ai.AskConsent = (need, preview) =>
    new Promise<boolean>((resolve) => {
      consentRequest?.resolve(false)
      consentRequest = { need, preview, resolve }
    })

  function consentDone(granted: boolean) {
    const request = consentRequest
    consentRequest = null
    request?.resolve(granted)
    if (granted) void refreshAi()
  }

  /** File → Export: the document as a PBIP project or a PBIT template (`convert.*`). */
  async function exportDocument(kind: 'pbip' | 'pbit') {
    if (!doc) return
    const stem = displayDocName(doc.summary.fileName)
    try {
      if (kind === 'pbip') {
        const folder = await backend.pickFolder('Export as a Power BI project: choose an empty folder')
        if (!folder) return
        const result = await backend.exportPbip(folder)
        if (result.ok) toast('info', `Exported ${plural(result.value.files.length, 'file')} to ${cleanPathForDisplay(folder)}.`)
        else fail(result.error)
      } else {
        const path = await backend.pickSavePath('Export as a Power BI template', `${stem}.pbit`, [{ name: 'Power BI template', extensions: ['pbit'] }])
        if (!path) return
        const result = await backend.exportPbit(path, report?.id ?? null)
        if (result.ok) toast('info', `Exported the template of ${result.value.report} to ${cleanFileName(path)}.`)
        else fail(result.error)
      }
      backstage = null
    } catch (e) {
      fail(`Export failed: ${String(e)}`)
    }
  }

  /** File → Export → Power BI file (PBIX), web: download the open
   * PBIX with its unsaved report edits; model/Power Query edits are
   * refused by the server instead of silently left out. */
  async function exportPbix() {
    if (!doc) return
    try {
      // No saveDocument first: an unpublished PBIX would convert to a
      // PBIP draft. The server flushes unsaved report edits into the
      // PBIX itself before serving it.
      await exportServerFile(doc.summary.path, cleanFileName(doc.summary.fileName))
      toast('info', `Exported ${cleanFileName(doc.summary.fileName)}.`)
      backstage = null
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e))
    }
  }

  async function pickAndOpen(kind: 'file' | 'folder') {
    if (!(await confirmDiscard())) return
    try {
      // Busy overlay only once a file is picked and the upload starts;
      // showing it before the picker flashed "Uploading…" behind the
      // dialog in /app (and left it up on cancel paths).
      const path = await backend.pickPath(kind, undefined, () => {
        busy = true
        busyLabel = kind === 'file' ? 'Uploading file…' : 'Opening folder…'
        status = { message: busyLabel, isError: false }
      })
      if (path) await openPath(path, true)
      else busy = false
    } catch (e) {
      busy = false
      fail(`Open dialog failed: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  function openBackstage(section: BackstageSection = doc ? 'open' : 'home') {
    backstage = section
    void refreshRecent()
    if (section === 'publish') void verifyPublishedLink()
  }

  /** Delete deletes the selected model object from the Model view and the Data pane, not from a text field or a dialog. */
  function deleteKeyTarget(target: EventTarget | null): boolean {
    if (!canEdit || question || deletion || !(target instanceof Element)) return false
    if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return false
    if (target.closest('[aria-modal="true"]') || document.querySelector('[aria-modal="true"]')) return false
    return activeView === 'model' || target.closest('[role="tree"]') !== null
  }

  function handleKeydown(event: KeyboardEvent) {
    const mod = event.metaKey || event.ctrlKey
    const shortcut = editing.editShortcut(event)
    if (shortcut) {
      // Ctrl+S never reaches the webview; Ctrl+Z / Ctrl+Y stay with a text field (`editShortcut`).
      if (shortcut === 'save' || shortcut === 'saveAs' || canEdit) event.preventDefault()
      if (!canEdit || question || deletion) return
      if (shortcut === 'save') void saveDocument()
      else if (shortcut === 'saveAs') void saveAsProject()
      else void stepHistory(shortcut)
    } else if (mod && !event.altKey && event.key.toLowerCase() === 'o') {
      event.preventDefault()
      if (backend.hasBackend) void pickAndOpen(event.shiftKey ? 'folder' : 'file')
    } else if (event.ctrlKey && event.key === 'F1') {
      event.preventDefault()
      ribbonCollapsed = !ribbonCollapsed
    } else if (mod && (event.key === 'PageDown' || event.key === 'PageUp') && activeView === 'report' && report && page && pageIndex >= 0) {
      event.preventDefault()
      const next = viewMode
        ? readingNeighbour(report.pages, page.id, event.key === 'PageDown' ? 1 : -1)
        : report.pages[pageIndex + (event.key === 'PageDown' ? 1 : -1)]
      if (next) selectPage(next.id)
    } else if (event.key === 'F5' && activeView === 'dax') {
      event.preventDefault()
      void daxView?.run()
    } else if (!mod && !event.altKey && !event.defaultPrevented && selectedVisualId != null && deleteVisualKey({
      key: event.key, activeView, hasVisual: true,
      targetTag: event.target instanceof HTMLElement ? event.target.tagName : '',
      inTree: event.target instanceof Element && event.target.closest('[role="tree"]') !== null,
      inModal: !!document.querySelector('[aria-modal="true"]'),
      editable: canEdit && !lockObjects && !question && !deletion,
    })) {
      event.preventDefault()
      void deleteVisual(selectedVisualId)
    } else if (event.key === 'Delete' && !mod && !event.altKey && !event.shiftKey && !event.defaultPrevented && selected != null && deleteKeyTarget(event.target)) {
      // Delete on the Model view or the Data pane: the selected table, field or relationship.
      const action = deleteAction(selected)
      if (action?.enabled) {
        event.preventDefault()
        action.run()
      }
    } else if (event.key === 'Escape') {
      if (backstage) backstage = null
      else if (diagnosticsOpen) diagnosticsOpen = false
    }
  }

  onMount(() => {
    let disposed = false
    let unlisten: (() => void) | undefined
    let unlistenOpen: (() => void) | undefined
    let unlistenClose: (() => void) | undefined
    daxTabs = [newTab(1, defaultQuery())]
    daxSeq = 1
    // A reload inside the auto-save debounce must not lose the last
    // edit or slicer selection: flush on page hide (best effort —
    // the browser may still cut the write short).
    const flushOnHide = () => {
      if (!isWeb || viewMode || isSample || !doc) return
      clearAutosaveTimer()
      // Always ask: autosave re-reads dirtiness fresh, while the
      // shown history can be stale-clean over an edit still in the
      // debounce — gating on it here lost that edit on reload.
      void autosaveGate.track(requestAutosave())
    }
    // Page hide proper (reload/close): the chained auto-save above
    // never reaches its save request before unload. Send the one
    // write that matters as a beacon instead — an Excel import or
    // chart made inside the debounce survived only when the debounce
    // happened to fire before the reload.
    const flushBeacon = () => {
      if (!isWeb || viewMode || isSample || !doc) return
      if (!autosavePending && !saving && !autosaveGate.busy && !(history?.dirty ?? false) && !selectionDirty) return
      clearAutosaveTimer()
      const identity = identityOf(doc.summary)
      const slot = draftSlotForDocument(readDraftRegistry(), identity, doc.summary.path)
      const req = flushSaveRequest({
        docId: doc.summary.docId,
        format: doc.summary.format,
        path: doc.summary.path,
        draftDir: slot?.dir ?? null,
      })
      if (!req) return
      // A published dashboard in Edit mode flushes too (it used to be
      // skipped entirely, so a rename inside the debounce was lost on
      // reload): the beacon carries the slug and edit flag the ops
      // endpoint keys the workspace and the save permission on.
      const body = JSON.stringify({
        requestId: `flush-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        id: req.id,
        params: req.params,
        ...(publishedSlug ? { slug: publishedSlug, edit: true } : {}),
      })
      navigator.sendBeacon?.('/api/ops', new Blob([body], { type: 'application/json' }))
    }
    window.addEventListener('pagehide', flushBeacon)
    // Edits no auto-save could write (model edits on a PBIX, a failed
    // write) exist only in this session: ask before a reload/close
    // discards them, instead of losing them silently. A pending
    // auto-save does not ask; the beacon above flushes it.
    const warnOnLeave = (event: BeforeUnloadEvent) => {
      if (warnBeforeUnload({ isWeb, viewMode, isSample, dirty: history?.dirty ?? false, saveError }))
        event.preventDefault()
    }
    window.addEventListener('beforeunload', warnOnLeave)
    // Tab hidden (switch, minimise, mobile background): flush now
    // while the write can still complete, not at pagehide.
    const flushOnHidden = () => { if (document.visibilityState === 'hidden') flushOnHide() }
    document.addEventListener('visibilitychange', flushOnHidden)

    // Shell init (version, AI, listeners, blob map, recent) runs beside
    // the restore, never in front of it: seven sequential awaits before
    // the restore decision kept the wrong surface up for their whole
    // round-trip time on every reload.
    const init = (async () => {
      try {
        version = await backend.appVersion()
        aiDemo = await ai.demoMode()
        void refreshAi()
        void loadFormatCatalog()
        const stopOpen = await backend.onOpenFileRequested((path) => void openPath(path))
        if (disposed) stopOpen()
        else unlistenOpen = stopOpen
        // Closing the window (✕, Alt+F4) asks about unsaved edits first.
        const stopClose = await backend.onCloseRequested(() => confirmDiscard())
        if (disposed) stopClose()
        else unlistenClose = stopClose
        blobMap = await backend.blobMap()
        if (blobMap?.error) toast('warning', `Blob map not used: ${blobMap.error}`)
        if (!backend.hasBackend) {
          status = { message: 'Browser preview: start with `npm run tauri dev` to open files.', isError: false }
        }
        void refreshRecent()
        const fn = await backend.onFileDrop({
          hover: (active) => (dragActive = active),
          drop: (paths) => {
            // One document at a time: take the first dropped path.
            if (paths.length > 0) void openPath(paths[0])
          },
        })
        if (disposed) fn()
        else unlisten = fn
      } catch (e) {
        fail(`Startup failed: ${String(e)}`)
      }
    })()

    void (async () => {
      // A document the user opens (or closes) while the restore is in
      // flight wins: the restore must not clobber it with the stale
      // workspace/draft document when its answer lands.
      const restoreSeq = openSeq
      try {
        // After a webview reload the backend workspace still holds the document: show it
        // without reparsing.
        const current = await backend.currentDocument()
        if (disposed) return
        if (current) {
          if (openSeq === restoreSeq) {
            ++openSeq
            showDocument(current)
          }
        } else if (openSeq === restoreSeq) {
          const startup = await backend.startupPath()
          if (startup && !disposed && openSeq === restoreSeq) await openPath(startup)
          else if (isWeb && !publishedSlug && !disposed && openSeq === restoreSeq) {
            const draft = restorePathForBoot({
              registry: readDraftRegistry(),
              // This tab's document first: the browser-wide pointer
              // may name a blank/other document another tab showed.
              lastIdentity: lastIdentityForBoot(
                sessionStorage.getItem(DRAFT_IDENTITY_KEY),
                localStorage.getItem(DRAFT_IDENTITY_KEY),
              ),
              legacyPath: localStorage.getItem(DRAFT_PATH_KEY),
            })
            if (draft) {
              await openPath(draft)
              if (doc) status = { message: 'Reopened your saved draft', isError: false }
            }
          }
        }
      } catch (e) {
        fail(`Startup failed: ${String(e)}`)
      } finally {
        // The restore has decided: a document, or the welcome card.
        restoring = false
        if (publishedSlug && busyLabel === 'Loading dashboard…') busy = false
      }
      await init
      // Unsaved edits left by a session that ended without saving (Auto recovery).
      if (!disposed) await checkRecovery()
    })()

    return () => {
      window.removeEventListener('pagehide', flushBeacon)
      window.removeEventListener('beforeunload', warnOnLeave)
      document.removeEventListener('visibilitychange', flushOnHidden)
      disposed = true
      unlisten?.()
      unlistenOpen?.()
      unlistenClose?.()
    }
  })
</script>

<svelte:window onkeydown={handleKeydown} />

{#snippet propertiesPane(closable: boolean)}
  <!-- Selection-scoped: another object's properties start at the top. -->
  <Pane resetKey={doc ? `${doc.summary.docId}:${selected ?? ''}` : null}
    title="Properties"
    icon="settings"
    collapsed={collapsed.properties}
    ontogglecollapse={() => (collapsed = { ...collapsed, properties: !collapsed.properties })}
    onclose={closable ? () => (panes = { ...panes, properties: false }) : undefined}
    width={280}
  >
    <PropertiesPane {details} loading={detailsLoading} error={detailsError} explain={measureExplain} remove={details ? deleteAction(details.id) : null} edit={propertyEdit} multi={multiEdit} />
  </Pane>
{/snippet}

{#snippet explainPane()}
  {#if explainTarget}
    <Pane resetKey={doc ? `${doc.summary.docId}:${explainTarget.table}:${explainTarget.measure}` : null}
      title="Explain with AI"
      icon="ai"
      collapsed={collapsed.explain}
      ontogglecollapse={() => (collapsed = { ...collapsed, explain: !collapsed.explain })}
      onclose={() => (explainTarget = null)}
      width={340}
    >
      <!-- The AI UI is a separate chunk, loaded on first use. -->
      {#await import('./components/ai/ExplainPane.svelte') then { default: ExplainPane }}
        <ExplainPane target={explainTarget} ask={askConsent} onoptions={openAiOptions} />
      {/await}
    </Pane>
  {/if}
{/snippet}

{#snippet dataPaneTabs()}
  <div class="pane-tabs" role="tablist" aria-label="Data pane">
    <button role="tab" aria-selected={dataPaneTab === 'tables'} class:active={dataPaneTab === 'tables'} onclick={() => (dataPaneTab = 'tables')}>Tables</button>
    <button role="tab" aria-selected={dataPaneTab === 'model'} class:active={dataPaneTab === 'model'} onclick={() => (dataPaneTab = 'model')}>Model</button>
  </div>
{/snippet}

{#snippet dataPane(initialShowHidden: boolean)}
  <Pane resetKey={paneResetKey('document', doc?.summary.docId ?? null, report?.name ?? null, page?.name ?? null)}
    title="Data"
    icon="getData"
    collapsed={collapsed.data}
    ontogglecollapse={() => (collapsed = { ...collapsed, data: !collapsed.data })}
    header={activeView === 'model' ? dataPaneTabs : undefined}
  >
    {#if activeView === 'model' && dataPaneTab === 'model' && doc}
      <ModelExplorer docId={doc.summary.docId} version={history?.revision ?? 0} {selected} onselect={(id) => void select(id)} selectedItem={calcItem} onselectitem={(tableId, name) => void selectCalcItem(tableId, name)}
        onfunctionschanged={(_, message) => void functionsChanged(message)}
      />
    {:else}
    {#key `${documentGeneration}:${doc?.summary.docId ?? ''}`}
      <DataPane
        {tree}
        {translations}
        {selected}
        onselect={(id) => void select(id)}
        multi={multiSelected}
        onselectmany={selectMany}
        {renaming}
        onrename={(name) => void commitRename(name)}
        {statuses}
        used={usedFields}
        values={measureValues}
        current={activeView === 'table' ? (dataTable?.name ?? null) : null}
        contextItems={dataContext}
        ontogglefield={(t, f, m, u, isMeasure) => void toggleField(t, f, m, u, isMeasure)}
        {initialShowHidden}
      />
    {/key}
    {/if}
  </Pane>
{/snippet}

<div class="shell">
  <TitleBar title={windowTitle} items={searchItems} {qat} docName={doc ? displayTitle : null} saveState={isWeb && !viewMode && doc ? saveStateLabel({ isSample, saving, saveError, savedAt, dirty: (history?.dirty ?? false) || selectionDirty, pending: autosavePending, partial: partialSave }) : ''} onrename={viewMode || isSample ? undefined : (n) => void renameTitle(n)} />
  {#if viewMode}
    <div class="view-bar">
      <span class="view-note">View mode</span><nav class="view-nav"><a href="/">Dashboards</a><a href="/visuals">Visuals</a><a href="/designs">Designs</a><a href="/app">Open app</a></nav>
      {#if publishedSlug}<button class="view-edit view-export" aria-haspopup="menu" aria-expanded={viewExportMenu !== null} title={isSample ? readOnlyReason : 'Export this dashboard'} onclick={openViewExport}>Export{doc?.summary.format === 'pbix' ? ' PBIX' : ''} ▾</button>
      <button class="view-edit view-export" disabled={!doc} onclick={() => { void navigator.clipboard?.writeText(editModeUrl(location.href, false)).then(() => toast('info', 'URL copied')).catch(() => toast('warning', location.href)) }}>Copy URL</button>{/if}
      <button class="view-edit" disabled={!doc} onclick={() => setViewMode(false)}>Edit</button>
    </div>
    {#if viewExportMenu}
      <Menu label="Export" x={viewExportMenu.x} y={viewExportMenu.y}
        items={viewExportOptions({ isSample, format: doc?.summary.format ?? null, docReady: doc !== null, onDownload: downloadViewExport })}
        onclose={() => { viewExportMenu = null; viewExportClosedAt = Date.now() }}
        onunavailable={(label, reason) => toast('warning', `${label}: ${reason}`)} />
    {/if}
  {:else}
    <Ribbon tabs={ribbonTabs} active={ribbonTab} collapsed={ribbonCollapsed} onselect={(id) => (ribbonTab = id)} onfile={() => openBackstage()} ontogglecollapse={() => (ribbonCollapsed = !ribbonCollapsed)} onunavailable={(label, reason) => toast('warning', `${label}: ${reason}`)} />
  {/if}

  {#if externalBar && doc}
    <div class="bar external" role="status" aria-label="Files changed on disk">
      <Icon name="warning" />
      <span>
        <strong>Files changed on disk.</strong>
        {externalBar.changes.length === 1 ? `${externalBar.changes[0].path} was` : `${externalBar.changes.length} project files were`} changed by another program since {history?.dirty ? 'the last save; you also have unsaved edits' : 'you opened or saved the project'}.
      </span>
      <button class="bar-action" onclick={() => void reloadFromDisk()} disabled={reloading || saving} title={history?.dirty ? 'Reread the project from disk (asks first: your unsaved edits are discarded)' : 'Reread the project from disk'}>
        <Icon name="refresh" size={14} />
        Reload
      </button>
      <button class="bar-action plain" onclick={keepMine} disabled={reloading} title="Keep this version; Save asks before overwriting the files changed on disk">Keep mine</button>
      <button class="bar-action plain" onclick={() => void compareWithDisk()} disabled={reloading} title="Compare this document with the files on disk, object by object">Compare</button>
    </div>
  {/if}
  {#if saveError && doc && !viewMode && !isSample && (history?.dirty ?? false)}
    <div class="bar save-warning" role="alert" aria-label="Unsaved edits">
      <Icon name="warning" />
      <span><strong>{partialSave ? 'Model edits unsaved.' : 'Auto-save failed.'}</strong> {saveError}</span>
      <button class="bar-action" onclick={() => void saveAsProject(true)} disabled={!canEdit || saving} title="Write the document, model edits included, as a PBIP project on this server">
        Save as project…
      </button>
    </div>
  {/if}
  {#if viewing && doc}
    <div
      class="bar view-as"
      role="status"
      title={viewing.roles.length > 0 || viewing.userName
        ? 'Every visual, table, measure and DAX query shows only the rows these roles allow (row-level security). Nothing is saved.'
        : viewing.perspective
          ? "The Data pane lists only the perspective's objects. Queries still see the whole model: a perspective is not security. Nothing is saved."
          : "The Data pane and the visuals show the culture's translated captions. Every row is shown. Nothing is saved."}
    >
      <Icon name="viewAs" />
      <span>
        <strong>Now viewing as: {viewing.roles.length > 0 ? viewing.roles.join(', ') : (viewing.userName ?? (viewing.perspective ? `perspective '${viewing.perspective}'` : viewing.culture ? `culture '${viewing.culture}'` : 'no role'))}</strong>
        {#if viewing.perspective && (viewing.roles.length > 0 || viewing.userName)}<span class="view-as-user">Perspective: {viewing.perspective}</span>{/if}
        {#if viewing.culture && (viewing.roles.length > 0 || viewing.userName || viewing.perspective)}<span class="view-as-user">Culture: {viewing.culture}</span>{/if}
        {#if viewing.userName && viewing.roles.length > 0}<span class="view-as-user">Other user: <code>{viewing.userName}</code></span>{/if}
        {#if viewing.error}<span class="view-as-error">The role filters could not be applied, so every table is shown empty: {viewing.error}</span>{/if}
      </span>
      <button class="bar-action" onclick={() => (viewAsOpen = true)} disabled={stoppingViewAs} title="Change the roles, the user, the perspective or the culture">
        <Icon name="viewAs" size={14} />
        View as…
      </button>
      <button class="bar-action plain" onclick={() => void stopViewAs()} disabled={stoppingViewAs} title="Show all rows again">Stop viewing</button>
    </div>
  {/if}

  {#if modelStatus?.availability === 'remote'}
    <div class="bar" role="note" title={modelStatus.description ?? ''}>
      <Icon name="remote" />
      <span>
        <strong>Remote model — not available offline.</strong>
        The report is bound to a semantic model in the Power BI service (<code>byConnection</code>). Pages, visuals and fields are shown; data and the model need a local model.
      </span>
    </div>
  {:else if modelStatus?.availability === 'missing' && (doc?.summary.counts.reports ?? 0) > 0}
    <div class="bar" role="note">
      <Icon name="info" />
      <span>No semantic model was found next to this report; only the report layout is available.</span>
    </div>
  {/if}
  {#if recoveryNote && doc}
    <div class="bar" role="note">
      <Icon name="info" />
      <span>
        <strong>{recoveryNote.title}</strong>
        {recoveryNote.body}
      </span>
      {#if recoveryNote.kind === 'migrate'}
        <button class="bar-action" onclick={() => void migrateCachedRows()} disabled={!canEdit || saving} title={canEdit ? 'Save the project with the loaded rows stored as static tables, replacing the source query that cannot run here' : 'Edit mode on your own file is needed to store the rows in the project'}>
          Store rows in project
        </button>
      {:else}
        <button class="bar-action" onclick={() => void openGetData('file')} disabled={!backend.hasBackend} title="Import the source file (Excel, CSV or a Google Sheets link) as a table">
          Get data
        </button>
      {/if}
      <button class="bar-close" onclick={() => { const note = recoveryNote; if (doc && note) recoveryDismissed = dismissRecoveryNote(recoveryDismissed, doc.summary.path, note) }} title="Hide this note" aria-label="Hide this note">
        <Icon name="close" size={12} />
      </button>
    </div>
  {/if}
  {#if cacheNote && doc && !recoveryNote}
    <div class="bar" role="note" title={doc.summary.cache?.entry ?? ''}>
      <Icon name="info" />
      <span>
        <strong>Loaded cached data{cacheNote.asOf ? ` (as of ${cacheNote.asOf})` : ''}.</strong>
        These are the values of Power BI Desktop's last refresh, stored in <code>.pbi/cache.abf</code>; no queries were run.
      </span>
      <button class="bar-action" onclick={() => startRefresh(null, 'query')} disabled={!canRefresh || refreshing} title="Run the M queries offline (through the blob map) and recompute the calculated columns and tables">
        <Icon name="refresh" size={14} />
        Refresh from source
      </button>
      <button class="bar-close" onclick={() => (cacheNote = null)} title="Hide this note" aria-label="Hide this note">
        <Icon name="close" size={12} />
      </button>
    </div>
  {/if}

  {#if templateNote && doc}
    <div class="bar" role="note">
      <Icon name="info" />
      <span>
        <strong>Loaded with the template's saved parameter values.</strong>
        Power BI Desktop asks for them when it opens a template; PowerBIN does not edit parameters yet.
      </span>
      <button class="bar-action" onclick={() => (powerQuery = { initial: doc?.tree.expressions.find((e) => e.isParameter)?.id ?? null })} title="Show the parameters and their values">
        View parameters
      </button>
      <button class="bar-close" onclick={() => (templateNote = false)} title="Hide this note" aria-label="Hide this note">
        <Icon name="close" size={12} />
      </button>
    </div>
  {/if}

  {#if formula}
    {#key `${formula.target}/${formula.id}/${formula.target === 'calcItem' ? formula.name : ''}`}
      <FormulaBar
        name={formula.name}
        expression={formulaFormat ? (formula.formatStringDefinition ?? '') : formula.expression}
        kind={formula.kind}
        explain={formula.kind === 'Measure' && !formulaFormat ? measureExplain : null}
        oncommit={canEdit ? (formulaFormat ? commitFormatExpression : commitFormula) : null}
        mode={formula.target === 'measure' && formula.formatStringDefinition != null
          ? { value: formulaFormat ? 'format' : 'measure', onchange: (value) => (formulaFormatOf = value === 'format' ? formula.id : null) }
          : null}
        service={canEdit ? backend.daxService : null}
        pending={formula.target === 'new'}
        oncancel={() => (newObject = null)}
      />
    {/key}
  {/if}

  <div class="workspace" aria-busy={busy}>
    {#if !viewMode}<ViewRail active={activeView} onselect={setView} disabled={doc ? [] : ['table', 'model', 'dax', 'tmdl']} />{/if}

    <main class="center">
      {#if centreSurface(!!doc, restoring) === 'restoring'}
        <div class="welcome" role="status" aria-busy="true">
          <div class="welcome-card">
            <h2>{restoreHeading(publishedSlug)}</h2>
            {#if publishedSlug}<p class="muted">Opening {publishedSlug} on this server.</p>{/if}
            <div class="boot-line" style="width:72%"></div>
            <div class="boot-line" style="width:48%"></div>
            <div class="boot-line" style="width:60%"></div>
          </div>
        </div>
      {:else if !doc}
        <div class="welcome">
          <div class="welcome-card">
            <h2>Open a Power BI file</h2>
            <p class="muted">{isWeb ? 'PBIX, PBIT, PBIP, BIM and TMDL files. Uploads open on this PowerBIN server.' : 'PBIX, PBIT, PBIP, BIM and TMDL files, or a PBIP / TMDL folder. Files are read offline.'}</p>
            <div class="welcome-actions">
              <button onclick={() => pickAndOpen('file')} disabled={!backend.hasBackend} title="Ctrl+O"><Icon name="open" size={28} /><span>Open file</span></button>
              {#if isWeb}<button onclick={() => void newBlankDocument()} disabled={!backend.hasBackend} title="Start a blank report"><Icon name="document" size={28} /><span>Blank report</span></button>{:else}<button onclick={() => pickAndOpen('folder')} disabled={!backend.hasBackend} title="Ctrl+Shift+O"><Icon name="folder" size={28} /><span>Open folder</span></button>{/if}
              <button onclick={() => openBackstage('home')}><Icon name="recent" size={28} /><span>Recent files</span></button>
            </div>
            <p class="muted small">{isWeb ? 'Or drop a file on this page to upload and open it.' : 'Or drop a file on the window, or start with powerbin-app <path>.'}</p>
          </div>
        </div>
      {:else}
        {#key `${documentGeneration}:${doc.summary.docId}`}
          {#if activeView === 'report' && (viewMode || mobileLayout) && report && page}
            <DashboardView docId={doc.summary.docId} {report} {page} title={displayTitle ?? displayDocName(doc.summary.fileName)} generation={dataVersion} oninteract={() => { dataVersion += 1; selectionDirty = true; if (readingTracker.markDirty('', String(++dashboardInteractSeq)) && doc) { autosaveGate.edited(doc.summary.docId); scheduleAutosave() } }} {zoomMode} {zoomPercent} onzoom={(p) => (effectiveZoom = p)} mobile={mobileLayout} {defaultFidelity} />
          {:else if activeView === 'report'}
            <ReportView
              {report}
              {page}
              {selectedVisualId}
              onselectvisual={selectVisual}
              onselect={(id) => void select(id)}
              {zoomMode}
              {zoomPercent}
              onzoom={(p) => (effectiveZoom = p)}
              onzoomrequest={(p) => {
                zoomPercent = p
                zoomMode = 'custom'
              }}
              {canvasMode}
              filters={pageFilters}
              dataVersion={visualsPaused ? pausedDataVersion : dataVersion}
              documentRevision={history?.revision ?? 0}
              {gridlines}
              {snapToGrid}
              locked={lockObjects}
              mobile={mobileLayout}
              dataLoaded={dataLoadedState}
              {hasMeasures}
              onmeasures={onMeasures}
              {canvasIncoming}
              {canvasFilters}
              oncanvasrendered={canvasRendered}
              oncanvasaction={canvasAction}
              oncanvaserror={fail}
              {canEdit}
              readOnly={isSample}
              onmovevisual={(id, x, y) => void moveVisual(id, x, y)}
              onresizevisual={(id, x, y, w, h) => void resizeVisual(id, x, y, w, h)}
              ondeletevisual={(id) => void deleteVisual(id)}
              onungroupvisual={(name) => void ungroupVisual(name)}
              {defaultFidelity}
            />
          {:else if activeView === 'table'}
            <TableView
              tables={doc.tree.tables}
              table={dataTable}
              {statuses}
              version={dataVersion}
              {refreshing}
              {selected}
              mode={tableMode}
              {canEdit}
              {canRefresh}
              onselect={(id) => void select(id)}
              oncolumnclick={() => (ribbonTab = 'column-tools')}
              onloadcsv={(table, reason) => (csvTarget = { table, reason })}
              ondatachanged={dataChanged}
              onerror={fail}
              oninfo={(i) => (tableInfo = i)}
              onmessage={(message) => (status = { message, isError: false })}
              onedit={applyEdits}
              onrename={renameObject}
              ondelete={(id) => void deleteObject('column', id)}
              onnewcolumn={startNewColumn}
              onnewmeasure={startNewMeasure}
              onrefresh={(name) => void startRefresh([name])}
              bind:parsePeople={parsePeopleRequest}
              groupItem={(name) => {
                const column = dataTable?.columns.find((c) => c.name === name)
                return dataTable && column ? groupItem(dataTable, column) : null
              }}
            />
          {:else if activeView === 'model'}
            <ModelView
              tree={doc.tree}
              {diagram}
              {selected}
              onselect={(id) => void select(id)}
              zoom={modelZoom}
              onzoom={(p) => (modelZoom = p)}
              fitToken={modelFitToken}
              {canEdit}
              onupdate={updateDiagram}
              onrelate={(draft) => (relationshipDraft = draft)}
              deleteItems={deleteItem}
            />
          {:else if activeView === 'dax'}
            <DaxQueryView bind:this={daxView} bind:tabs={daxTabs} bind:active={daxActive} hasData={dataLoadedState} nextId={() => ++daxSeq} />
          {:else}
            <TmdlView {tmdl} error={tmdlError} loading={tmdlLoading} bind:path={tmdlPath} />
          {/if}
        {/key}
      {/if}
      {#if activeView === 'report' && report && slideshow != null && bookmarks?.[slideshow]}
        {@const current = bookmarks[slideshow]}
        <div class="slideshow" role="group" aria-label="Bookmark slideshow" bind:this={slideshowBar}>
          <button class="prev" onkeydown={slideshowKey} onclick={() => void stepSlideshow(-1)} disabled={slideshow === 0} aria-label="Previous bookmark" title="Previous bookmark">
            <Icon name="chevronLeft" size={16} />
          </button>
          <span class="slide-name">{current.displayName}</span>
          <span class="slide-count">{slideshow + 1} of {bookmarks.length}</span>
          <button class="next" onkeydown={slideshowKey} onclick={() => void stepSlideshow(1)} disabled={slideshow === bookmarks.length - 1} aria-label="Next bookmark" title="Next bookmark">
            <Icon name="chevron" size={16} />
          </button>
          <button class="exit" onkeydown={slideshowKey} onclick={exitSlideshow} aria-label="Exit the bookmark slideshow" title="Exit (Esc)">
            <Icon name="close" size={16} />
          </button>
        </div>
      {/if}
      {#if activeView === 'report' && report}
        <div class="page-nav">
          {#if reports.length > 1}
            <label class="report-pick" title="This project has several reports">
              <Icon name="report" size={14} />
              <select value={report.id} onchange={(e) => selectReport(Number((e.currentTarget as HTMLSelectElement).value))} aria-label="Report">
                {#each reports as r (r.id)}<option value={r.id}>{r.name}</option>{/each}
              </select>
            </label>
          {/if}
          <PageTabs
            pages={tabPages}
            reading={viewMode}
            activeId={page?.id ?? null}
            {canEdit}
            mobile={mobileLayout}
            onmobile={(on) => (mobileLayout = on)}
            onselect={selectPage}
            onaddpage={() => void addPage()}
            onrenamepage={(name, display) => void renamePage(name, display)}
            ondeletepage={(name) => void deletePage(name)}
          />
        </div>
      {/if}
    </main>

    {#if doc && !viewMode}
      {@render explainPane()}
      {#if activeView === 'report'}
        {#if panes.properties}{@render propertiesPane(true)}{/if}
        {#if panes.bookmarks}
          <Pane resetKey={paneResetKey('report', doc?.summary.docId ?? null, report?.name ?? null, page?.name ?? null)} title="Bookmarks" icon="bookmarks" collapsed={collapsed.bookmarks} ontogglecollapse={() => (collapsed = { ...collapsed, bookmarks: !collapsed.bookmarks })} onclose={() => (panes = { ...panes, bookmarks: false })}>
            <BookmarksPane {bookmarks} error={bookmarksError} active={activeBookmark} onapply={(name) => void applyBookmark(name)} onview={() => void startSlideshow()} {canEdit} onadd={() => void addBookmark()} />
          </Pane>
        {/if}
        {#if panes.selection}
          <Pane resetKey={paneResetKey('page', doc?.summary.docId ?? null, report?.name ?? null, page?.name ?? null)} title="Selection" icon="selection" collapsed={collapsed.selection} ontogglecollapse={() => (collapsed = { ...collapsed, selection: !collapsed.selection })} onclose={() => (panes = { ...panes, selection: false })}>
            <SelectionPane {page} selectedId={selectedVisualId} onselect={(id) => selectVisual(id)} />
          </Pane>
        {/if}
        {#if panes.performance}
          <Pane resetKey={paneResetKey('page', doc?.summary.docId ?? null, report?.name ?? null, page?.name ?? null)} title="Performance analyzer" icon="performance" collapsed={collapsed.performance} ontogglecollapse={() => (collapsed = { ...collapsed, performance: !collapsed.performance })} onclose={() => (panes = { ...panes, performance: false })} width={260}>
            <div class="ribbon-pane">
              <p class="muted small">Page: {page?.displayName ?? '—'} · {page?.visuals.length ?? 0} visuals · {page?.width ?? 0} × {page?.height ?? 0}</p>
              <button onclick={() => { visualsPaused = false; dataVersion += 1; renderStartedAt = performance.now() }}>Refresh visuals &amp; measure</button>
              {#if renderLog.length === 0}
                <p class="muted small">No measured render yet. Refresh visuals to time a full page render.</p>
              {:else}
                <table class="ribbon-table"><thead><tr><th>Page</th><th>Render</th><th>Visuals</th><th>At</th></tr></thead>
                <tbody>{#each renderLog as r}<tr><td>{r.page}</td><td>{r.ms} ms</td><td>{r.visuals}</td><td>{r.at}</td></tr>{/each}</tbody></table>
              {/if}
            </div>
          </Pane>
        {/if}
        {#if panes.syncSlicers}
          <Pane resetKey={paneResetKey('report', doc?.summary.docId ?? null, report?.name ?? null, page?.name ?? null)} title="Sync slicers" icon="syncSlicers" collapsed={collapsed.syncSlicers} ontogglecollapse={() => (collapsed = { ...collapsed, syncSlicers: !collapsed.syncSlicers })} onclose={() => (panes = { ...panes, syncSlicers: false })} width={260}>
            <div class="ribbon-pane">
              <p class="muted small">Sync keeps the selection of slicers over the same field in step across pages. A slicer without a same-field partner on another page cannot sync.</p>
              {#each slicerRows as r (`${r.page.name}:${r.visual.name}`)}
                <div class="ribbon-row">
                  <span>
                    {r.page.displayName}: {r.visual.title ?? r.field}
                    <span class="sync-state" class:on={r.visual.syncGroup != null} title={r.visual.syncGroup ? `Synced in group ${r.visual.syncGroup}` : r.partners.length ? `Pairs with ${r.partners.map((o) => o.page.displayName).join(', ')}` : 'No same-field slicer on another page'}>
                      {r.visual.syncGroup != null ? `● Synced${r.visual.syncGroup ? ` (${r.visual.syncGroup})` : ''}` : r.partners.length ? `○ Pairs with ${r.partners.map((o) => o.page.displayName).join(', ')}` : '○ No pair on another page'}
                    </span>
                  </span>
                  {#if r.visual.syncGroup != null}
                    <button disabled={!canEdit} title={readOnlyReason ?? 'Unsync these slicers'} onclick={() => void setSlicerSync(r.visual.name, r.page.name, false)}>Unsync</button>
                  {:else}
                    <button disabled={!canEdit || r.partners.length === 0} title={readOnlyReason ?? (r.partners.length ? `Sync with ${r.partners.map((o) => o.page.displayName).join(', ')}` : 'No same-field slicer on another page to pair with')} onclick={() => void setSlicerSync(r.visual.name, r.page.name, true)}>Sync</button>
                  {/if}
                </div>
              {/each}
              {#if slicerRows.length === 0}
                <p class="muted small">No slicers in this report yet. Insert → New visual → Slicer first.</p>
              {/if}
            </div>
          </Pane>
        {/if}
        {#if panes.filters}
          <Pane resetKey={paneResetKey('page', doc?.summary.docId ?? null, report?.name ?? null, page?.name ?? null)} title="Filters" icon="filter" collapsed={collapsed.filters} ontogglecollapse={() => (collapsed = { ...collapsed, filters: !collapsed.filters })} width={232}>
            {#key `${documentGeneration}:${doc?.summary.docId ?? ''}`}
            <FiltersPane
              {report}
              {page}
              visual={selectedVisual}
              {selected}
              onselect={(id) => void select(id)}
              selections={canvasInfo?.selections ?? []}
              onclearselection={(v) => void clearCanvasSelection(v)}
              onselectvisualname={selectVisualByName}
              {canEdit}
              {canFilterEdit}
              docKey={`${doc?.summary.docId ?? ''}|${report?.name ?? ''}|${page?.name ?? ''}|${selectedVisual?.name ?? ''}`}
              onclearfilter={(scope, f) => void clearFilterCard(scope, f)}
              {selectedField}
              onaddfilter={(scope) => void addFilterCard(scope)}
              onsetfilter={(scope, f, payload) => void setFilterCard(scope, f, payload)}
              onloaddistinct={(f) => loadFilterDistinct(f)}
            />
            {/key}
          </Pane>
        {/if}
        <Pane resetKey={paneResetKey('document', doc?.summary.docId ?? null, report?.name ?? null, page?.name ?? null)} title="Visualizations" icon="report" collapsed={collapsed.viz} ontogglecollapse={() => (collapsed = { ...collapsed, viz: !collapsed.viz })} width={248}>
          {#key `${documentGeneration}:${doc?.summary.docId ?? ''}`}
          <VisualizationsPane
            visual={selectedVisual}
            {page}
            {canEdit}
            docId={doc?.summary.docId ?? null}
            reportName={report?.name ?? null}
            {selectedField}
            onselectfield={selectField}
            onedited={reportEdited}
            onstatus={(message, isError = false) => (status = { message, isError })}
            oncollapse={() => (collapsed = { ...collapsed, viz: true })}
            {defaultFidelity}
          />
          {/key}
        </Pane>
        {@render dataPane(false)}
      {:else if activeView === 'model'}
        {@render propertiesPane(false)}
        {@render dataPane(true)}
      {:else}
        {#if panes.properties}{@render propertiesPane(true)}{/if}
        {@render dataPane(false)}
      {/if}
    {/if}
  </div>

  {#if run && refreshPanelOpen}
    <RefreshPanel
      {run}
      oncancel={cancelRefresh}
      onclose={() => (refreshPanelOpen = false)}
      onloadcsv={(table, reason) => (csvTarget = { table, reason })}
      onselecttable={showTable}
    />
  {/if}

  {#if csvTarget}
    {@const target = csvTarget}
    <CsvDialog table={target.table} reason={target.reason} onclose={() => (csvTarget = null)} onloaded={(result) => csvLoaded(target.table, result)} />
  {/if}

  {#if getDataDialog && doc}
    <GetDataDialog
      docId={doc.summary.docId}
      initial={getDataDialog.initial}
      onclose={() => (getDataDialog = null)}
      onimported={(result) => void spreadsheetImported(result)}
    />
  {/if}

  {#if powerQuery && doc}
    <PowerQueryDialog
      tree={doc.tree}
      docId={doc.summary.docId}
      scope={pqScopeOf(doc.summary)}
      initial={powerQuery.initial}
      initialTable={powerQuery.tableId ?? null}
      {canEdit}
      onapply={applyPowerQuery}
      onclose={() => (powerQuery = null)}
    />
  {/if}

  {#if viewAsOpen && doc && security}
    <ViewAsDialog roles={security.roles} perspectives={perspectives ?? []} cultures={cultures?.cultures ?? []} current={security.viewAs} onclose={() => (viewAsOpen = false)} onapplied={viewAsApplied} />
  {/if}
  {#if perspectivesOpen && doc && perspectives}
    <PerspectivesDialog
      docId={doc.summary.docId}
      {perspectives}
      tables={doc.tree.tables}
      onclose={() => (perspectivesOpen = false)}
      onchanged={(result, message) => void perspectivesChanged(result, message)}
    />
  {/if}
  {#if translationsOpen && doc && cultures}
    <TranslationsDialog docId={doc.summary.docId} data={cultures} onclose={() => (translationsOpen = false)} onchanged={(result, message) => void translationsChanged(result, message)} />
  {/if}
  {#if manageRolesOpen && doc && security}
    <ManageRolesDialog docId={doc.summary.docId} roles={security.roles} tables={doc.tree.tables} onclose={() => (manageRolesOpen = false)} onchanged={(result, message) => void rolesChanged(result, message)} />
  {/if}

  {#if dateTableId != null && doc}
    {@const id = dateTableId}
    {@const target = doc.tree.tables.find((t) => t.id === id)}
    {#if target}
      <DateTableDialog
        table={target}
        validate={(column) => validateDateTable(id, column)}
        apply={(column, label) => applyDateTable(id, column, label)}
        onclose={() => (dateTableId = null)}
      />
    {/if}
  {/if}

  {#if kpiDialog}
    {@const k = kpiDialog}
    <KpiDialog name={k.name} current={k.current} measures={k.measures} apply={(params) => applyKpi(k.measureId, k.name, params)} onclose={() => (kpiDialog = null)} />
  {/if}

  {#if relationshipDraft && doc}
    {@const draft = relationshipDraft}
    <RelationshipsDialog
      relationships={doc.tree.relationships}
      tables={doc.tree.tables}
      {selected}
      {canEdit}
      initial={draft}
      onselect={(id) => void select(id)}
      validate={validateRelationship}
      apply={(edit, label) => applyEdits([edit], label)}
      ondetect={detectRelationships}
      onclose={() => (relationshipDraft = null)}
    />
  {/if}

  {#if relationshipsOpen && doc}
    <RelationshipsDialog
      relationships={doc.tree.relationships}
      tables={doc.tree.tables}
      {selected}
      {canEdit}
      onselect={(id) => void select(id)}
      validate={validateRelationship}
      apply={(edit, label) => applyEdits([edit], label)}
      ondetect={detectRelationships}
      dependents={relationshipDependents}
      onclose={() => (relationshipsOpen = false)}
    />
  {/if}

  {#if enterDataDialog && doc}
    {@const d = enterDataDialog}
    {@const tree = doc.tree}
    {#key d.key}
      <EnterDataDialog
        title={d.tableId === null ? 'Create Table' : `Edit data: ${d.name}`}
        initialName={d.name}
        nameEditable={d.tableId === null}
        initial={d.grid}
        taken={[...tree.tables.map((t) => t.name), ...tree.expressions.map((e) => e.name)]}
        load={(name, content) => loadEnterData(d.tableId, name, content)}
        onclose={() => (enterDataDialog = null)}
      />
    {/key}
  {/if}

  {#if groupDialog && doc}
    {@const g = groupDialog}
    {#key g.key}
      <GroupDialog info={g.info} taken={g.taken} apply={(params) => applyGroup(g.info, params)} onclose={() => (groupDialog = null)} />
    {/key}
  {/if}

  {#if fieldParamDialog && doc}
    {@const fp = fieldParamDialog}
    {#key fp.key}
      <FieldParameterDialog
        info={fp.info}
        tables={doc.tree.tables}
        apply={(name, fields) => applyFieldParameter(fp.info, name, fields)}
        onclose={() => (fieldParamDialog = null)}
      />
    {/key}
  {/if}

  {#if whatIfDialog && doc}
    {@const wi = whatIfDialog}
    {#key wi.key}
      <NumericRangeDialog
        tables={doc.tree.tables.map((t) => t.name)}
        measures={doc.tree.tables.flatMap((t) => t.measures.map((m) => m.name))}
        page={wi.page?.displayName ?? null}
        apply={(params) => applyWhatIf(wi.page, params)}
        onclose={() => (whatIfDialog = null)}
      />
    {/key}
  {/if}

  {#if suggestOpen && doc}
    {@const current = doc}
    {#await import('./components/ai/SuggestMeasureDialog.svelte') then { default: SuggestMeasureDialog }}
      <SuggestMeasureDialog
        docId={current.summary.docId}
        tables={current.tree.tables.filter((t) => t.kind !== 'remote').map((t) => t.name)}
        initialTable={selection?.table.name ?? null}
        status={aiStatus}
        ask={askConsent}
        onclose={() => (suggestOpen = false)}
        onoptions={openAiOptions}
        onopenquery={(query) => {
          suggestOpen = false
          quickQuery(query)
        }}
        ondatachanged={() => void dataChanged()}
      />
    {/await}
  {/if}

  {#if optionsOpen}
    {#await import('./components/ai/OptionsDialog.svelte') then { default: OptionsDialog }}
      <OptionsDialog
        status={aiStatus}
        demo={aiDemo}
        page={optionsPage}
        onstatus={(s) => (aiStatus = s)}
        onclose={() => (optionsOpen = false)}
        docId={doc?.summary.docId ?? null}
        editable={canEdit}
        onfilechanged={fileOptionChanged}
      />
    {/await}
  {/if}

  {#if recovery}
    {@const journals = recovery}
    {#await import('./components/RecoveryDialog.svelte') then { default: RecoveryDialog }}
      <RecoveryDialog
        {journals}
        pending={recoveryPending}
        onrestore={(id) => void restoreRecovery(id)}
        onopensaved={(id) => {
          const path = journals.find((j) => j.recoveryId === id)?.path
          if (!path) return
          recovery = null
          void openPath(path)
        }}
        ondiscard={(id) => {
          const journal = journals.find((j) => j.recoveryId === id)
          if (journal) void discardRecovery(journal)
        }}
        onclose={() => (recovery = null)}
      />
    {/await}
  {/if}

  {#if compare && doc && compare.docId === doc.summary.docId}
    {@const c = compare}
    {#await import('./components/CompareDialog.svelte') then { default: CompareDialog }}
      <CompareDialog
        fileName={cleanFileName(doc.summary.fileName)}
        against={c.against}
        changes={c.against === null && external?.docId === c.docId ? external.changes : []}
        diff={c.diff}
        error={c.error}
        onreload={c.against === null && external?.docId === c.docId ? () => void reloadFromDisk() : null}
        onkeep={c.against === null && external?.docId === c.docId ? keepMine : null}
        onclose={() => (compare = null)}
      />
    {/await}
  {/if}

  {#if consentRequest}
    {@const request = consentRequest}
    {#key request}
      {#await import('./components/ai/ConsentDialog.svelte') then { default: ConsentDialog }}
        <ConsentDialog need={request.need} preview={request.preview} ondone={consentDone} />
      {/await}
    {/key}
  {/if}

  {#if webLink}
    {@const url = webLink}
    <Modal title="Web link" width={480} onclose={() => (webLink = null)}>
      <p>This button opens a web page. PowerBIN works offline and does not open links; copy it to open it in your browser if you trust it:</p>
      <p class="web-link"><code>{url}</code></p>
      {#snippet footer()}
        <button onclick={() => void copyLink(url)}>Copy link</button>
        <button onclick={() => (webLink = null)}>Close</button>
      {/snippet}
    </Modal>
  {/if}

  {#if question}
    {@const q = question}
    {#key q}
      <Modal title={q.title} width={460} onclose={() => answer(null)}>
        {#each q.text as line, i (i)}<p>{line}</p>{/each}
        {#snippet footer()}
          {#each q.choices as choice (choice.id)}
            <button class:primary={choice.primary} onclick={() => answer(choice.id)}>{choice.label}</button>
          {/each}
        {/snippet}
      </Modal>
    {/key}
  {/if}

  {#if deletion}
    {@const d = deletion}
    {#key d}
      <DeleteDialog check={d.check} ondelete={() => answerDelete(true)} oncancel={() => answerDelete(false)} />
    {/key}
  {/if}

  {#if diagnosticsOpen && doc}
    <DiagnosticsPanel
      diagnostics={doc.diagnostics}
      detection={doc.detection}
      problems={allProblems}
      {linting}
      bind:tab={diagnosticsTab}
      onselect={(id) => void select(id)}
      onclose={() => (diagnosticsOpen = false)}
    />
  {/if}

  <StatusBar
    text={statusText}
    message={status.message}
    isError={status.isError}
    summary={doc?.summary ?? null}
    data={dataStatus}
    zoom={statusZoom}
    {version}
    hasBackend={backend.hasBackend}
    {diagnosticsOpen}
    ontoggleDiagnostics={() => (diagnosticsOpen = !diagnosticsOpen)}
    problems={allProblems}
    {linting}
    onproblems={() => {
      // Second click on the open Problems tab closes the panel,
      // like the diagnostics counts toggle next to it.
      if (diagnosticsOpen && diagnosticsTab === 'problems') diagnosticsOpen = false
      else {
        diagnosticsTab = 'problems'
        diagnosticsOpen = true
        // Opening Problems is a request for current findings: lint
        // now instead of showing a stale "checking" state when the
        // on-open run failed or never landed.
        if (allProblems === null) lintSoon.schedule()
      }
    }}
  />
</div>

{#if backstage}
  <Backstage
    section={backstage}
    {recent}
    {blobMap}
    {version}
    hasDoc={doc !== null}
    hasBackend={backend.hasBackend}
    onsection={(s) => { backstage = s; if (s === 'publish') void verifyPublishedLink() }}
    onback={() => (backstage = null)}
    onopen={(kind) => void pickAndOpen(kind)}
    onopenpath={(path) => void openPath(path)}
    onremoverecent={(path) => void removeRecent(path)}
    onchooseblobmap={() => void chooseBlobMap()}
    onclearblobmap={() => void clearBlobMap()}
    onclosedoc={() => void closeDocument()}
    onsave={canEdit && !saving ? () => void saveDocument() : null}
    onsaveas={canEdit && !saving ? () => void saveAsProject() : null}
    canExport={localModel}
    docFormat={doc?.summary.format ?? null}
    onexport={(kind) => void exportDocument(kind)}
    onexportpbix={() => void exportPbix()}
    oncompare={doc ? (kind) => void (kind === 'disk' ? compareWithDisk() : compareWithPath(kind)) : null}
    onoptions={openAiOptions}
    onnew={() => void newBlankDocument()}
    ongetdata={() => void openGetData('file')}
    onimport={() => void swalInfo('Import', 'Import a Power BI file with Open / Get data. Importing themes and custom visuals (.pbiviz) is not available in PowerBIN.')}
    onpublish={(title, slug) => void submitPublish(title, slug)}
    oncopypublishlink={() => void copyPublishedLink()}
    publishedSlug={currentPublishedSlug}
    publishTitle={pendingTitle ?? (doc ? displayDocName(doc.summary.fileName) : '')}
    {publishing}
    readOnlySample={isSample}
    aiEnabled={aiStatus?.enabled ?? false}
  />
{/if}

<!-- The restoring card is the one loading indicator before the
     document arrives; the busy overlay would duplicate it. -->
{#if busy && !(!doc && restoring)}
  <div class="busy" role="progressbar" aria-label={busyLabel}>
    <div class="busy-card">
      <span class="spinner" aria-hidden="true"></span>
      <span>{busyLabel}</span>
    </div>
  </div>
{/if}

<DropOverlay active={dragActive} />
<Toasts {toasts} ondismiss={dismiss} />

<style>
  .view-bar {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 6px 14px;
    background: var(--home-bg-1);
    color: var(--home-fg);
    border-bottom: 1px solid var(--home-line);
  }
  /* margin-right:auto pushes Export/Copy/Edit right as one group.
     (first-of-type on .view-export broke for published dashboards:
     Export is an <a> there, so Copy URL was the first <button> and
     took the auto margin, stranding Export mid-bar.) */
  .view-nav { display: flex; gap: 14px; margin-left: 12px; margin-right: auto; }
  .view-nav a { color: #c7d3e6; text-decoration: none; font-size: 13px; }
  .view-nav a:hover { color: #f97316; }
  .view-note { color: #a9bcd6; font-size: 12px; }
  .view-edit:disabled, .view-edit.disabled { opacity: .55; pointer-events: none; }
  .view-edit {
    margin-left: 8px;
    text-decoration: none;
    font-size: 13px;
    padding: 4px 16px;
    border: none;
    border-radius: 4px;
    background: #f97316;
    color: #fff;
    font-weight: 600;
    cursor: pointer;
  }
  .view-export { background: #24365c; }
  .view-export:hover { background: #2c4470; }
  .view-export:disabled { opacity: .45; cursor: not-allowed; }
  .view-export:disabled:hover { background: #24365c; }
  .shell {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  .web-link code {
    display: block;
    padding: 6px 8px;
    background: var(--color-code-bg);
    font-family: var(--font-mono);
    word-break: break-all;
    user-select: all;
  }

  .bar {
    display: flex;
    flex: none;
    align-items: center;
    gap: 8px;
    padding: 6px 14px;
    border-bottom: 1px solid var(--color-warning-border);
    background: var(--color-warning-bar);
    font-size: 12px;
  }

  .bar-action {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 4px;
    margin-left: auto;
    padding: 3px 10px;
    border: 1px solid var(--color-border-strong);
    border-radius: 4px;
    background: var(--color-pane);
    font-size: 12px;
    cursor: pointer;
  }

  .bar-action.plain {
    margin-left: 0;
  }

  .view-as-user,
  .view-as-error {
    margin-left: 8px;
  }

  .view-as-error {
    color: var(--color-danger);
  }

  .bar-action:hover:not(:disabled) {
    background: var(--color-hover);
  }

  .bar-action:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .bar-close {
    display: inline-grid;
    flex: none;
    place-items: center;
    width: 22px;
    height: 22px;
    border: none;
    border-radius: 3px;
    background: transparent;
    color: var(--color-text-muted);
    cursor: pointer;
  }

  .bar-close:hover {
    background: rgb(0 0 0 / 0.06);
  }

  .workspace {
    display: flex;
    flex: 1;
    align-items: stretch;
    min-height: 0;
    overflow-x: auto;
    /* Explicit: overflow-x:auto alone computes overflow-y to auto,
       so the whole pane row could scroll vertically and a pane's
       own scroll region never reached its last item. Panes scroll
       independently (Pane.svelte .content). */
    overflow-y: hidden;
  }

  .center {
    display: flex;
    flex: 1;
    flex-direction: column;
    /* With every pane open the canvas used to shrink to the 10% zoom floor;
       keep a usable minimum and let the pane row scroll horizontally. */
    min-width: 520px;
    min-height: 0;
    background: var(--color-canvas);
    background-image: var(--home-texture);
    background-size: 28px 28px;
  }

  /* Narrow windows: the canvas minimum scales with the window and the
     panes shrink to their floor (Pane.svelte), so the whole row fits —
     no pane pushed off-screen, page tabs not truncated to initials. */
  @media (min-width: 641px) and (max-width: 1400px) {
    .center {
      min-width: min(520px, 42vw);
    }
    /* The report picker and page tabs share the narrow canvas foot: cap
       the picker and keep tabs readable (the strip scrolls) instead of
       squeezing every tab to a blank sliver. */
    .report-pick select {
      max-width: 110px;
    }
    .page-nav :global(.page-tab) {
      min-width: 76px;
    }
  }

  .center > :global(:first-child) {
    flex: 1;
    min-height: 0;
  }

  .page-nav {
    display: flex;
    flex: none !important;
    min-width: 0;
  }

  .slideshow {
    display: flex;
    flex: none !important;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-width: 0;
    padding: 4px 12px;
    border-top: 1px solid var(--color-border);
    background: var(--color-surface, #fff);
  }

  .slideshow button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border: none;
    border-radius: 4px;
    background: transparent;
    cursor: pointer;
  }

  .slideshow button:hover:not(:disabled) {
    background: var(--color-hover);
  }

  .slideshow button:disabled {
    color: var(--color-text-subtle);
    cursor: default;
  }

  .slideshow .exit {
    margin-left: 16px;
  }

  .slide-name {
    overflow: hidden;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .slide-count {
    color: var(--color-text-muted);
  }

  .page-nav :global(.page-tabs) {
    flex: 1;
    min-width: 0;
  }

  .report-pick {
    display: flex;
    flex: none;
    align-items: center;
    gap: 6px;
    padding: 0 8px;
    border-top: 1px solid var(--color-border);
    border-right: 1px solid var(--color-border);
    background: var(--color-pagetabs);
    color: var(--color-text-muted);
  }

  .report-pick select {
    max-width: 220px;
    border: 1px solid var(--color-border-strong);
    border-radius: 3px;
    background: var(--color-pane);
    font-size: 12px;
  }

  .welcome {
    display: grid;
    place-items: center;
    height: 100%;
    background: var(--color-canvas);
    background-image: var(--home-texture);
    background-size: 28px 28px;
    color: var(--home-fg);
  }

  .welcome-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    max-width: 640px;
    padding: 32px 40px;
    border: 1px solid var(--home-line);
    border-radius: 20px;
    background: radial-gradient(600px circle at 0% 0%, rgb(255 255 255 / 0.045), transparent 45%), var(--home-bg-2);
    box-shadow: none;
    text-align: center;
  }

  .welcome-card h2 {
    margin: 0;
    font-size: 22px;
    font-weight: 600;
  }

  .welcome-card p {
    margin: 0;
  }

  /* Restoring skeleton lines, same shimmer as the index.html boot card
     so the boot-to-app swap does not change the loading surface. */
  .boot-line {
    height: 12px;
    border-radius: 6px;
    margin: 4px 0;
    background: linear-gradient(90deg, #e6edf5 25%, #f4f8fc 50%, #e6edf5 75%);
    background-size: 200% 100%;
    animation: boot-shimmer 1.2s infinite;
  }

  @keyframes boot-shimmer {
    from { background-position: 200% 0; }
    to { background-position: -200% 0; }
  }

  @media (prefers-reduced-motion: reduce) {
    .boot-line { animation: none; }
  }

  .welcome-actions {
    display: flex;
    gap: 12px;
    margin: 16px 0 8px;
  }

  .welcome-actions button {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    width: 140px;
    height: 96px;
    border: 1px solid var(--home-line);
    border-radius: 12px;
    background: var(--home-bg-1);
    color: var(--home-fg);
    cursor: pointer;
  }

  .welcome-actions button:hover:not(:disabled) {
    border-color: var(--home-accent);
    background: #1a1e27;
  }

  .welcome-actions button:disabled {
    color: var(--color-text-disabled);
    cursor: default;
  }

  .small {
    font-size: 12px;
  }

  .busy {
    position: fixed;
    inset: var(--titlebar-height) 0 var(--statusbar-height);
    z-index: 150;
    display: grid;
    place-items: center;
    background: rgb(255 255 255 / 0.55);
  }

  .busy-card {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 14px 20px;
    border: 1px solid var(--color-border-strong);
    border-radius: 6px;
    background: var(--color-pane);
    box-shadow: 0 8px 24px rgb(0 0 0 / 0.12);
  }

  .spinner {
    width: 20px;
    height: 20px;
    border: 3px solid var(--color-border);
    border-top-color: var(--color-brand);
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .spinner {
      animation-duration: 2.4s;
    }
  }

  .pane-tabs {
    display: flex;
    gap: 16px;
    padding: 0 12px;
    border-bottom: 1px solid var(--color-border);
  }

  .pane-tabs button {
    padding: 6px 0;
    border: none;
    border-bottom: 2px solid transparent;
    background: transparent;
    color: var(--color-text-muted);
    font-size: 12px;
    cursor: pointer;
  }

  .pane-tabs button.active {
    border-bottom-color: var(--color-brand);
    color: var(--color-text);
    font-weight: 600;
  }
  .ribbon-pane { padding: 8px; display: flex; flex-direction: column; gap: 8px; }
  .ribbon-row { display: flex; align-items: center; gap: 6px; }
  .ribbon-row span { flex: 1; }
  .sync-state { display: block; font-size: 11px; color: var(--color-text-muted); }
  .sync-state.on { color: var(--color-brand, #f97316); font-weight: 600; }
  .ribbon-table { border-collapse: collapse; font-size: 12px; }
  .ribbon-table th, .ribbon-table td { padding: 2px 6px; text-align: left; }
  /* Mobile viewer (390px), last so it wins over the desktop rules above:
     the view bar wraps instead of pushing Export / Copy URL / Edit off
     the right edge, and the centre column drops its 520px desktop
     minimum (kept for open panes) so the stacked dashboard cards fit
     the viewport instead of clipping at the right edge. */
  @media (max-width: 640px) {
    .view-bar { flex-wrap: wrap; gap: 6px 10px; padding: 6px 10px; }
    .view-nav { flex-wrap: wrap; gap: 4px 12px; margin-left: 0; }
    .view-edit { margin-left: 0; padding: 4px 12px; white-space: nowrap; }
    .view-nav { margin-right: 0; }
    .workspace { overflow-x: hidden; }
    .center { min-width: 0; }
    .report-pick { padding: 0 4px; }
    .report-pick select { max-width: 104px; }
  }
</style>
