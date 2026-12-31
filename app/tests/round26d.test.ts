import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

// Round 26 slice D: home/dashboard list, Designs + Visuals catalogs,
// settings, mobile/PC. Mobile nav links were display:none with no
// hamburger (Visuals/Designs/Open app unreachable), the dashboard
// actions menu had no keyboard path and stayed open behind the
// rename/delete dialog, the sample row had no menu at all, search
// empties had no way back, and the phone table pushed actions behind
// a horizontal scroll. Catalog search counted only leaf cards, so
// "Bklit Catalog" read "0 of 38 shown" beside the visible section,
// and the palette silently capped at the first 30 cards (15 visuals
// unreachable). Options' disabled pages were 1.6:1 grey with the
// reason only in an unfocusable tooltip, and the page column crushed
// the settings page on phones.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const landingHtml = src('../../crates/powerbin-web/landing/index.html')
const landingCss = src('../../crates/powerbin-web/landing/css/style.css')
const landingJs = src('../../crates/powerbin-web/landing/js/main.js')
const visuals = src('../../crates/powerbin-web/docs/visuals.html')
const designs = src('../../crates/powerbin-web/docs/designs.html')
const options = src('../src/components/ai/OptionsDialog.svelte')

test('home: dashboard list keeps 5/page, search/sort/open/rename/delete wiring', () => {
  assert.ok(landingJs.includes('const PAGE_SIZE = 5'))
  assert.ok(landingJs.includes("data-sort=\"title\"") || landingHtml.includes('data-sort="title"'))
  assert.ok(landingHtml.includes('data-sort="source"') && landingHtml.includes('data-sort="updated"'))
  assert.ok(landingJs.includes('Open view') && landingJs.includes('data-rename') && landingJs.includes('dash-del'))
  assert.ok(landingJs.includes("aria-current=\"page\"") || landingJs.includes('aria-current'))
  // Count is announced; the search box has a real background token.
  assert.ok(landingHtml.includes('id="dashCount" role="status" aria-live="polite"'))
  assert.ok(!landingCss.includes('background:var(--bg);'))
  assert.ok(landingCss.includes('background:var(--bg-1);color:inherit'))
})

test('home: mobile nav reachable, phone table keeps actions on screen', () => {
  assert.ok(!/@media \(max-width:1080px\)\{\s*\.nav-links\{display:none\}/.test(landingCss))
  assert.ok(landingCss.includes('.nav-links{display:flex;order:3;flex:1 1 100%'))
  assert.ok(landingCss.includes('.dash-table th:nth-child(2),.dash-table td:nth-child(2)'))
  assert.ok(landingCss.includes('.dash-table-wrap{min-height:0}'))
  // Copy URL is in the actions menu, so hiding the URL column loses nothing.
  assert.ok(landingJs.includes('data-copy="${esc(url)}">Copy URL</button>'))
})

test('home: actions menu keyboard path, sample menu with named disabled items', () => {
  assert.ok(landingJs.includes("e.key === 'ArrowDown' || e.key === 'ArrowUp'"))
  assert.ok(landingJs.includes("menu.querySelector('button:not(:disabled), a')?.focus()"))
  assert.ok(landingJs.includes('openBtn.focus()'))
  assert.ok(landingJs.includes('The bundled sample cannot be renamed'))
  assert.ok(landingJs.includes('The bundled sample cannot be deleted'))
  // Menu closes before the rename/delete/copy dialogs, not behind them.
  assert.ok((landingJs.match(/closeDashMenus\(\);/g) || []).length >= 4)
  // Empty search and load failure both offer the way back.
  assert.ok(landingJs.includes('dash-empty-clear">Clear search</button>'))
  assert.ok(landingJs.includes('id="dashRetry">Retry</button>'))
  assert.ok(landingJs.includes("refreshBtn.setAttribute('aria-busy', 'true')"))
})

test('catalogs: search counts every card, palette lists every card', () => {
  for (const page of [visuals, designs]) {
    assert.ok(!page.includes('.slice(0, 30)'), 'palette cap removed')
    assert.ok(page.includes('const total = cards.length;'))
    assert.ok(page.includes('if (show && hits.has(c)) n++;'))
    assert.ok(page.includes('id="docsCount" role="status" aria-live="polite"'))
    assert.ok(page.includes('id="docsClearSearch"'))
    assert.ok(page.includes('aria-modal="true"'))
    assert.ok(page.includes("kbd.textContent = 'Ctrl K'"))
    // Dark home surface stays: same background token as the landing.
    assert.ok(page.includes('#060a14'))
  }
  // Visuals lead count matches the card list (globe first, table last).
  assert.ok(visuals.includes('45 visuals on sample data.'))
  const cards = visuals.slice(visuals.indexOf('const cards=['), visuals.indexOf('const grid=')).match(/\['/g) || []
  assert.equal(cards.length, 45)
  assert.ok(visuals.indexOf('Globe Chart PowerBA') < visuals.indexOf("'Table'"))
  // Chart host fits the 334px catalog render instead of clipping it.
  assert.ok(visuals.includes('.chart{height:340px'))
  // Designs sections globe -> last, theme/design/utility selectors pressed-state.
  for (const h of ['KPI Card', 'Globe Chart PowerBA', 'Globe Chart Bklit', 'Bklit Catalog', 'Effects', 'Linear Gauge'])
    assert.ok(designs.includes(`<h2>${h}</h2>`), h)
  assert.ok(designs.includes("b.setAttribute('aria-pressed'"))
  assert.ok(designs.includes('role="group" aria-label="${label} theme"'))
})

test('settings: disabled pages readable with the reason named, phone layout stacks', () => {
  assert.ok(!options.includes('color: var(--color-text-disabled)'))
  assert.ok(options.includes('aria-label={`${name} — ${NOT_AVAILABLE}`}'))
  assert.ok(options.includes('@media (max-width: 640px)'))
  assert.ok(options.includes('flex-direction: column'))
  assert.ok(options.includes('calc(100dvh - 180px)'))
})
