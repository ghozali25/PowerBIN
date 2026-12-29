import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { editorClickAction, parseHit } from '../src/lib/canvas.ts'
import {
  draftError,
  draftFromEditor,
  draftIsUnchanged,
  relativePeriodLabel,
  type FilterEditorState,
} from '../src/lib/filterEditor.ts'
import { editModeUrl, isEditModeSearch } from '../src/lib/publish.ts'

// Round 22c (shell/interaction): editor click selects first, Filters
// pane editors, publish flow, dashboard list, loading/Problems/
// Visualizations/Get-data shell.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const app = src('../src/App.svelte')
const canvas = src('../src/components/views/ReportCanvas.svelte')
const dashboardView = src('../src/components/views/DashboardView.svelte')
const filtersPane = src('../src/components/panes/FiltersPane.svelte')
const vizPane = src('../src/components/panes/VisualizationsPane.svelte')
const backstage = src('../src/components/shell/Backstage.svelte')
const ribbon = src('../src/components/shell/Ribbon.svelte')
const statusBar = src('../src/components/shell/StatusBar.svelte')
const landingJs = src('../../crates/powerbin-web/landing/js/main.js')
const landingCss = src('../../crates/powerbin-web/landing/css/style.css')

const editor = (patch: Partial<FilterEditorState>): FilterEditorState => ({
  mode: 'categorical',
  dataType: 'string',
  isMeasure: false,
  values: [],
  valuesTruncated: false,
  inverted: false,
  advanced: null,
  between: null,
  relative: null,
  ...patch,
})

test('editor click: data/title/empty select first, second click interacts', () => {
  const hit = (kind: string, visual = 'Sales') => ({ id: 'x', visual, kind: kind as never })
  // Unselected visual: data point and legend only select it.
  assert.equal(editorClickAction(true, null, hit('dataPoint')), 'select-only')
  assert.equal(editorClickAction(true, 'Other', hit('legend')), 'select-only')
  // Already selected: the intentional cross-filter path.
  assert.equal(editorClickAction(true, 'Sales', hit('dataPoint')), 'interact')
  assert.equal(editorClickAction(true, 'Sales', hit('legend')), 'interact')
  // Title/background and empty canvas never clear a cross-filter in
  // the editor (Esc / Filters pane / re-click point clear it).
  assert.equal(editorClickAction(true, 'Sales', hit('visual')), 'select-only')
  assert.equal(editorClickAction(true, 'Sales', null), 'select-only')
  // Controls stay controls on the first click.
  assert.equal(editorClickAction(true, null, hit('slicerItem')), 'interact')
  assert.equal(editorClickAction(true, null, hit('button')), 'interact')
  assert.equal(editorClickAction(true, null, hit('navItem')), 'interact')
  // Reader surface (sample / no edit rights): click cross-filters.
  assert.equal(editorClickAction(false, null, hit('dataPoint')), 'interact')
  assert.equal(editorClickAction(false, null, null), 'interact')
  // The canvas wires the gate into fidelity, animated and legend clicks.
  assert.ok(canvas.includes('editorClickAction(canEdit, selectedName, hit ??'), 'fidelity gate')
  assert.ok(canvas.includes("editorClickAction(canEdit, selectedName, { id: '', visual: visualName, kind: 'dataPoint' })"), 'animated gate')
  assert.ok(canvas.includes("kind: 'legend'"), 'legend gate')
})

test('fidelity legend hit parses instead of clearing the cross-filter', () => {
  assert.deepEqual(parseHit('Sales|legend|2'), { id: 'Sales|legend|2', visual: 'Sales', kind: 'legend', series: 2 })
})

test('view mode click still cross-filters (DashboardView untouched gate)', () => {
  assert.ok(dashboardView.includes('backend.canvasClick(report.id, page.id, hitId, mods)'))
  assert.ok(dashboardView.includes('Clear cross-filter'))
  assert.ok(!dashboardView.includes('editorClickAction'))
})

test('relative period label is singular for 1 and for this', () => {
  assert.equal(relativePeriodLabel('days', 1, 'last'), 'Day')
  assert.equal(relativePeriodLabel('days', 3, 'last'), 'Days')
  assert.equal(relativePeriodLabel('days', 30, 'this'), 'Day')
  assert.equal(relativePeriodLabel('calendarWeeks', 1, 'next'), 'Week (Calendar)')
  assert.equal(relativePeriodLabel('calendarMonths', 2, 'last'), 'Months (Calendar)')
  assert.ok(filtersPane.includes('relativePeriodLabel(period.value, draft.duration, draft.anchor)'))
})

test('advanced boolean draft starts applicable; date bounds fit date inputs', () => {
  const bool = draftFromEditor(editor({ mode: 'advanced', dataType: 'boolean', advanced: { logic: 'and', conditions: [{ operator: 'is', value: null }] } }))
  assert.equal(bool.value, 'true')
  assert.equal(draftError(bool, editor({ dataType: 'boolean' })), null)
  const between = draftFromEditor(editor({ mode: 'between', dataType: 'dateTime', between: { lower: '2026-01-01T00:00:00', upper: '2026-01-31T23:59:59' } }))
  assert.equal(between.lower, '2026-01-01')
  assert.equal(between.upper, '2026-01-31')
})

test('filter validation rejects non-numeric, impossible dates, fractional duration', () => {
  const num = editor({ dataType: 'double' })
  const adv = draftFromEditor(editor({ mode: 'advanced', dataType: 'double', advanced: { logic: 'and', conditions: [{ operator: 'gt', value: 'abc' }] } }))
  assert.match(draftError(adv, num) ?? '', /number/)
  const badDate = draftFromEditor(editor({ mode: 'between', dataType: 'dateTime', between: { lower: '2026-99-99', upper: '2026-12-31' } }))
  assert.match(draftError(badDate, editor({ dataType: 'dateTime' })) ?? '', /date/)
  const rel = draftFromEditor(editor({ mode: 'relative', dataType: 'dateTime', relative: { anchor: 'last', duration: 1.5, period: 'days', includeToday: true } }))
  assert.match(draftError(rel, editor({ dataType: 'dateTime' })) ?? '', /whole/)
})

test('unchanged draft cannot Apply or Clear (no autosave churn)', () => {
  const state = editor({ values: ['A'], inverted: false })
  assert.equal(draftIsUnchanged(draftFromEditor(state), state), true)
  assert.equal(draftIsUnchanged({ ...draftFromEditor(state), values: ['B'] }, state), false)
  const all = editor({ values: [] })
  assert.equal(draftIsUnchanged(draftFromEditor(all), all), true)
  assert.ok(filtersPane.includes('disabled={error != null || unchanged}'), 'Apply gated')
  assert.ok(filtersPane.includes('disabled={unchanged && draft.mode ==='), 'Clear gated')
})

test('filters pane layout: stacked condition/between/relative, no clipped inputs', () => {
  assert.match(filtersPane, /\.condition-row \{ display: grid; grid-template-columns: minmax\(0, 1fr\);/)
  assert.match(filtersPane, /\.between-row \{ display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/)
  assert.match(filtersPane, /input\[type='date'\] \{ padding: 0 4px; font-size: 11\.5px; \}/)
  assert.match(filtersPane, /\.relative-row \{ display: grid; grid-template-columns: minmax\(0, 1fr\) 56px;/)
  assert.ok(filtersPane.includes('placeholder="From"') && filtersPane.includes('placeholder="To"'))
  // Select all while searching adds the listed values, not hidden ones.
  assert.ok(filtersPane.includes('values: [...new Set([...draft.values, ...listed])]'))
  // Duration can be cleared while typing (empty, not a stuck 0).
  assert.ok(filtersPane.includes("duration: raw === '' ? Number.NaN : Number(raw)"))
})

test('only ?edit=1 opens the editor; Copy URL is the view link', () => {
  assert.equal(isEditModeSearch('?edit=1'), true)
  assert.equal(isEditModeSearch('?edit=0'), false)
  assert.equal(isEditModeSearch('?edit=false'), false)
  assert.equal(isEditModeSearch(''), false)
  assert.ok(app.includes('isEditModeSearch(location.search)'))
  assert.ok(app.includes('writeText(editModeUrl(location.href, false))'), 'copy view URL')
  assert.equal(editModeUrl('https://x.test/d/sales?edit=1', false), 'https://x.test/d/sales')
})

test('publish form: Open view vs Edit, slug lowercased, aria-invalid on slug only', () => {
  assert.ok(backstage.includes('>Open view</a>'))
  assert.ok(backstage.includes('>Edit dashboard</a>'))
  assert.ok(backstage.includes('formSlug = (event.currentTarget as HTMLInputElement).value.toLowerCase()'))
  assert.ok(backstage.includes("aria-invalid={slugProblem(formSlug) !== null}"))
  assert.match(backstage, /\.publish-buttons \{[^}]*flex-wrap: wrap;/)
  assert.ok(landingJs.includes('>Open view</a>'))
  assert.ok(landingJs.includes('Open view</a> · <a href="/d/${esc(body.data.slug)}?edit=1">Edit</a>'))
})

test('stale published link is re-verified and cleared after delete', () => {
  assert.ok(app.includes('verifyPublishedLink'), 'app re-checks remembered slug')
  assert.ok(landingJs.includes("status.textContent = 'That dashboard was deleted.'"), 'landing clears publish status')
})

test('dashboard list: rename error scope, load race, menu flip/escape, height reserve', () => {
  assert.ok(!landingJs.includes("text: (body.error && body.error.message) || String(res.status) });\n    }));\n    rowsEl.querySelectorAll('.dash-del')"), 'rename res out of scope')
  assert.match(landingJs, /dashLoadSeq = 0/, 'load sequence guard')
  assert.ok(landingJs.includes('if (seq !== dashLoadSeq) return'), 'stale load dropped')
  assert.ok(landingJs.includes('menu.style.top'), 'menu positioned')
  assert.ok(landingJs.includes('below + menu.offsetHeight > innerHeight - 8'), 'menu flips up near viewport bottom')
  assert.ok(landingJs.includes("x.setAttribute('aria-expanded', 'false')"), 'escape resets aria')
  assert.match(landingCss, /\.dash-pager\{[^}]*min-height:36px/)
  assert.match(landingCss, /\.dash-table-wrap\{[^}]*min-height:/)
  // Search resets to page 1; render clamps after delete (5 per page).
  assert.ok(landingJs.includes("searchEl.addEventListener('input', () => { dashPage = 1;"))
  assert.ok(landingJs.includes('dashPage = Math.max(1, Math.min(dashPage, pages))'))
  assert.ok(landingJs.includes('const PAGE_SIZE = 5'))
})

test('landing publish slug suffix never makes a double hyphen', () => {
  assert.ok(landingJs.includes(".replace(/-+$/, '')"), 'slugify trims sliced trailing hyphen')
  assert.ok(landingJs.includes("slug.slice(0, 64 - suffix.length).replace(/-+$/, '') + suffix"))
  assert.ok(landingJs.includes('slugEl.value = slugEl.value.toLowerCase()'), 'typed slug lowercased')
  assert.match(landingCss, /\.pub-form input\{[^}]*width:100%;min-width:0;box-sizing:border-box/)
})

test('shell loading header reserves its slot; Problems button state', () => {
  assert.ok(dashboardView.includes('class="page-name loading-slot"'), 'fixed loading slot')
  assert.match(dashboardView, /\.loading-slot \{[^}]*min-width:/)
  assert.ok(statusBar.includes('aria-pressed={diagnosticsOpen}'), 'problems pressed state')
  assert.match(statusBar, /\.problems\.active/)
  assert.ok(statusBar.includes('linting'), 'linting shown, count not stale-silent')
  assert.ok(app.includes('{linting}'), 'app passes linting to status bar')
})

test('visualizations pane: tooltip name only, no New badge, wells scroll only for new visual', () => {
  assert.ok(!vizPane.includes('utility-new'), 'no New badge in grid label')
  assert.ok(vizPane.includes('data-tip="Get more visuals"'), 'more tile uses name-only tip')
  assert.ok(!vizPane.includes('title="Get more visuals"'), 'no native double tooltip')
  assert.ok(vizPane.includes('visual.fields.length === 0'), 'scroll only when fields empty')
})

test('get data split menu toggles and reports expanded', () => {
  assert.ok(ribbon.includes('aria-expanded={menu?.label === b.label}'))
  assert.ok(ribbon.includes('closedMenuAt'), 'second click closes instead of reopening')
})
