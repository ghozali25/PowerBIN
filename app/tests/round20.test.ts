import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { facingEntries } from '../src/lib/geo.ts'

// Round 20: unslop UI on home/designs/visuals/landing, dark theme
// locked, PowerBA facing contract, shadcn pagination + actions.

const read = (rel: string) =>
  readFileSync(new URL(rel, import.meta.url), 'utf8')
const landing = read('../../crates/powerbin-web/landing/index.html')
const landingCss = read('../../crates/powerbin-web/landing/css/style.css')
const landingJs = read('../../crates/powerbin-web/landing/js/main.js')
const designs = read('../../crates/powerbin-web/docs/designs.html')
const visuals = read('../../crates/powerbin-web/docs/visuals.html')
const powerbaUi = read('../../crates/powerbin-web/docs/js/powerba-ui.js')

test('dark locked: no light query, storage or theme toggle', () => {
  for (const page of [designs, visuals]) {
    assert.ok(page.includes('<html lang="en" data-theme="dark">'))
    assert.ok(!page.includes('data-theme=light'), 'no light theme block')
    assert.ok(!page.includes('docsThemeBtn'), 'no theme toggle button')
    assert.ok(!page.includes('powerba-theme'), 'no stored theme')
    // One home token block, same values as the landing.
    assert.ok(page.includes('--bg-0:#060a14'), 'home tokens present')
    assert.ok(page.includes('color-scheme:dark'))
  }
  assert.ok(!powerbaUi.includes('pbaTheme'), 'no docs theme toggle')
  assert.ok(!powerbaUi.includes('powerbaToggleTheme'))
  assert.ok(powerbaUi.includes("dataset.theme='dark'"))
  // Landing tokens defined once, no override block.
  assert.equal(landingCss.match(/--bg-0:/g)?.length, 1)
  assert.ok(landingCss.includes('--bg-0:#060a14'))
  assert.ok(landingCss.includes('color-scheme:dark'))
})

test('unslop: no eyebrow, filler, fake badge or arrow/emoji actions', () => {
  for (const src of [landing, designs, visuals]) {
    assert.ok(!src.includes('class="crumbs"'), 'no breadcrumb eyebrow')
    assert.ok(!src.includes('wordmark'), 'no footer wordmark')
    assert.ok(!src.includes('class="live"'), 'no fake live dot')
    assert.ok(!src.includes('—'), 'no em dash in page copy')
  }
  assert.ok(!landing.includes('telemetry'), 'no repeated hero strip')
  assert.ok(!landing.includes('scroll-cue'), 'no scroll cue')
  assert.ok(!landing.includes('fill-text'), 'no statement filler')
  assert.ok(!landingCss.includes('.eyebrow'))
  assert.ok(landing.includes('<h1 class="display">Open Power BI files in your browser</h1>'))
  assert.ok(designs.includes('<h1 class="display">Designs</h1>'))
  assert.ok(visuals.includes('<h1 class="display">Visuals</h1>'))
  assert.ok(!landingJs.includes('🗑') && !landingJs.includes('↗')
    && !landingJs.includes('✎'), 'text actions, no glyph buttons')
})

test('pagination is shadcn nav/list, ghost and outline, chevron SVG', () => {
  assert.ok(landing.includes(
    '<nav class="dash-pager" id="dashPager" aria-label="Dashboard pages"></nav>'))
  assert.ok(landingJs.includes('<ul class="dash-pager-list">'))
  assert.ok(landingJs.includes('dash-ghost'), 'ghost prev/next and pages')
  assert.ok(landingJs.includes('dash-outline'), 'outline current page')
  assert.ok(landingJs.includes('m15 18-6-6 6-6'), 'chevron-left SVG')
  assert.ok(landingJs.includes('m9 18 6-6-6-6'), 'chevron-right SVG')
  assert.ok(!landingJs.includes('‹ Prev') && !landingJs.includes('Next ›'),
    'no text chevrons')
})

test('dashboard actions: Open ghost plus dropdown menu', () => {
  assert.ok(landingJs.includes('class="dash-act dash-ghost" href="/d/${esc(d.slug)}">Open view</a>'))
  assert.ok(landingJs.includes('data-menu aria-haspopup="menu"'))
  assert.ok(landingJs.includes('class="dash-menu" role="menu"'))
  for (const item of ['>Rename</button>', '>Edit</a>', '>Delete</button>'])
    assert.ok(landingJs.includes(item), item)
})

test('facing panel: top four, centre first, passive everywhere', () => {
  const entries = [
    { key: 'AUS', label: 'Australia', value: 300, coordinates: [134, -25] as [number, number] },
    { key: 'CAN', label: 'Canada', value: 500, coordinates: [-106, 57] as [number, number] },
    { key: 'USA', label: 'United States', value: 900, coordinates: [-98, 39] as [number, number] },
    { key: 'CHN', label: 'China', value: 800, coordinates: [105, 35] as [number, number] },
    { key: 'JPN', label: 'Japan', value: 100, coordinates: [138, 37] as [number, number] },
  ]
  const rows = facingEntries(entries, [120, 50], 90)
  assert.equal(rows.length, 4)
  assert.equal(rows[0].key, 'JPN', 'closest to centre first')
  const groupC = read('../src/bklit/bklit-group-c.tsx')
  assert.ok(groupC.includes('pointerEvents: "none"'), 'island panel passive')
  assert.ok(!groupC.includes('Hide facing viewer panel'), 'no close button')
  assert.ok(!groupC.includes('Fly to ${r.label}'), 'rows do not fly')
  const animated = read('../src/components/AnimatedVisual.svelte')
  assert.ok(!animated.includes('facing-toggle'), 'no SVG panel toggle')
  const svg = read('../src/lib/animated.ts')
  assert.ok(svg.includes('data-facing-panel="1" pointer-events="none"'))
})
