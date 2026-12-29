import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { editModeUrl } from '../src/lib/publish.ts'

// Round 21c: landing table/pagination on exact shadcn metrics, the
// published edit URL stays in sync with Edit/Back-to-view, and the
// reading-view Filters pane shows slicer/selection cards and edits
// unlocked cards on the sample too (server allows it; save stays shut).

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const landingJs = src('../../crates/powerbin-web/landing/js/main.js')
const landingCss = src('../../crates/powerbin-web/landing/css/style.css')
const app = src('../src/App.svelte')
const backstage = src('../src/components/shell/Backstage.svelte')
const dashboardView = src('../src/components/views/DashboardView.svelte')

test('pagination uses shadcn Pagination metrics and ellipsis icon', () => {
  // nav w-full justify-center, list gap-1 (4px).
  assert.match(landingCss, /\.dash-pager\{display:flex;justify-content:center;width:100%/)
  assert.match(landingCss, /\.dash-pager-list\{display:flex;gap:4px/)
  // Page links h-9 w-9 px-0; Previous/Next h-9 px-4 gap-1.
  assert.match(landingCss, /\.dash-pager \.dash-act\{height:36px;margin-right:0\}/)
  assert.match(landingCss, /\.dash-pager-num\{width:36px;padding:0\}/)
  assert.match(landingCss, /\.dash-pager-step\{padding:0 16px;gap:4px\}/)
  assert.ok(landingJs.includes('dash-pager-num'), 'numbered links sized')
  assert.ok(landingJs.includes('dash-pager-step'), 'prev/next sized')
  // Ellipsis is the MoreHorizontal icon in a 36px box, not a text glyph.
  assert.match(landingCss, /\.dash-pager-gap\{display:flex;width:36px;height:36px;align-items:center;justify-content:center\}/)
  assert.ok(landingJs.includes('dash-pager-gap'), 'ellipsis box rendered')
  assert.ok(!landingJs.includes("pageNums.push('…')"), 'no text ellipsis marker')
  // Active page: outline + shadow-sm; disabled: opacity-50, no pointer.
  assert.match(landingCss, /\.dash-outline\{[^}]*box-shadow:0 1px 2px/)
  assert.match(landingCss, /\.dash-pager \.dash-act:disabled\{opacity:\.5;pointer-events:none\}/)
  // Focus ring on every table/pager action (shadcn button).
  assert.match(landingCss, /\.dash-act:focus-visible\{outline:none;box-shadow:0 0 0 3px/)
})

test('dashboard table uses shadcn Table metrics', () => {
  // Wrapper rounded border; header h-12 px-4; cells p-4; row hover;
  // last row border removed.
  assert.match(landingCss, /\.dash-table-wrap\{overflow-x:auto;border:1px solid var\(--line\);border-radius:8px;min-height:368px\}/)
  assert.match(landingCss, /\.dash-table th\{[^}]*height:48px;padding:0 16px/)
  assert.match(landingCss, /\.dash-table td\{padding:16px/)
  assert.match(landingCss, /\.dash-table tbody tr:hover\{background:rgb\(255 255 255\/\.04\)\}/)
  assert.match(landingCss, /\.dash-table tbody tr:last-child td\{border-bottom:0\}/)
  // Search is the shadcn Input: h-9, px-3, rounded-md, focus ring.
  assert.match(landingCss, /\.dash-toolbar input\[type=search\]\{[^}]*height:36px;padding:4px 12px;border-radius:6px/)
  assert.match(landingCss, /\.dash-toolbar input\[type=search\]:focus-visible\{outline:none;box-shadow:0 0 0 3px/)
  // Row actions are shadcn sm/icon buttons: h-8, menu trigger w-8.
  assert.match(landingCss, /\.dash-act\{[^}]*height:32px;padding:0 12px;[^}]*border-radius:6px/)
  assert.ok(landingJs.includes('dash-act dash-ghost dash-icon'), 'icon menu trigger')
  assert.match(landingCss, /\.dash-icon\{width:32px;min-width:32px;padding:0\}/)
})

test('publish success offers view and edit URLs', () => {
  assert.ok(
    landingJs.includes('href="/d/${esc(body.data.slug)}?edit=1">Edit</a>'),
    'landing publish result links Edit (?edit=1)',
  )
  // Backstage: Open dashboard is the shareable view URL; Edit is separate.
  assert.ok(backstage.includes('href={`/d/${publishedSlug}`}>Open view</a>'))
  assert.ok(backstage.includes('href={`/d/${publishedSlug}?edit=1`}>Edit dashboard</a>'))
})

test('editModeUrl toggles only the edit param', () => {
  assert.equal(editModeUrl('https://x.test/d/sales', true), 'https://x.test/d/sales?edit=1')
  assert.equal(editModeUrl('https://x.test/d/sales?edit=1', false), 'https://x.test/d/sales')
  assert.equal(
    editModeUrl('https://x.test/d/sales?page=2&edit=1', true),
    'https://x.test/d/sales?page=2&edit=1',
  )
  assert.equal(
    editModeUrl('https://x.test/d/sales?page=2', false),
    'https://x.test/d/sales?page=2',
  )
})

test('Edit and Back to view sync the URL so reload keeps the mode', () => {
  assert.match(app, /history\.replaceState\(null, '', editModeUrl\(location\.href, !on\)\)/)
})

test('reading-view Filters pane gets selections, clear and visual scope', () => {
  // DashboardView reports the rendered selections up.
  assert.ok(dashboardView.includes('onselections?:'), 'callback prop')
  assert.ok(dashboardView.includes('onselections?.(r.value.selections)'), 'reported on hydrate')
  // The view-mode pane receives them plus clear/select and the visual.
  const viewPane = app.slice(app.indexOf('{#if doc && viewMode'), app.indexOf('{#if doc && !viewMode}'))
  assert.ok(viewPane.includes('selections={viewSelections}'), 'slicer/selection cards in view')
  assert.ok(viewPane.includes('onclearselection='), 'clear works in view')
  assert.ok(viewPane.includes('onselectvisualname={selectVisualByName}'), 'card title selects visual')
  assert.ok(viewPane.includes('visual={selectedVisual}'), 'visual filter scope in view')
})

test('sample filter cards edit in view mode; save stays refused', () => {
  // canFilterEdit no longer excludes the sample: the server treats
  // report.filter.set/clear as view-safe and refuses only doc.save.
  assert.match(app, /canFilterEdit = \$derived\(backend\.hasBackend && localModel && doc !== null\)/)
  const web = src('../../crates/powerbin-web/src/main.rs')
  assert.ok(web.includes('"report.filter.set" | "report.filter.clear"'), 'view-safe on server')
})
