import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { ANIMATED_CHARTS, ANIMATED_EFFECTS, ANIMATED_UTILITIES } from '../src/lib/animated.ts'
import { GALLERY } from '../src/lib/visuals.ts'

// Round 16 area E: Visualizations pane chart layout + tooltips.
// The animated chart picker was a flex-wrap flow of 34x34 tiles with
// three 88x54 geo tiles inline, so every tile after a geo tile sat
// out of line and rows had uneven heights. Chart tooltips also
// carried extra text ("(new in PowerBIN)", catalog notes, "Add …" /
// "Switch visual to …"). Now: one uniform grid (same 6 columns as
// the gallery, fixed row height, tiles stretch to their cell, the
// geo caption is contained inside the tile) and every chart tile's
// data-tip + aria-label is exactly the chart name (round17c: native
// title= never showed on inert/disabled tiles, so the pane renders
// its own name-only tooltip from data-tip; title= would double it).

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const pane = src('../src/components/panes/VisualizationsPane.svelte')

test('chart tile tooltips and aria-labels are the chart name only', () => {
  // Gallery (fidelity visuals), animated charts, effects, utilities.
  assert.match(pane, /aria-label=\{g\.label\}[\s\S]*?data-tip=\{g\.label\}/)
  assert.match(pane, /data-tip=\{c\.label\}/)
  assert.match(pane, /aria-label=\{c\.label\}/)
  assert.equal((pane.match(/data-tip=\{e\.label\}/g) ?? []).length, 2, 'effect tiles + chips')
  assert.match(pane, /data-tip=\{u\.label\} aria-label=\{u\.label\}/)
  // No bla-bla in any chart tooltip.
  assert.ok(!/new in PowerBIN/i.test(pane), 'no "new in PowerBIN" tooltip text')
  assert.ok(!pane.includes('c.note') && !pane.includes('e.note') && !pane.includes('u.note'), 'catalog notes stay out of tooltips')
  assert.ok(!/data-tip=\{[^}]*Switch visual to/.test(pane), 'no action-verb tooltip')
  assert.ok(!/aria-label=\{`[^`]*\$\{g\.label\}`\}/.test(pane), 'gallery aria-label is the name, not a sentence')
  // Catalog names themselves carry no marketing suffix.
  for (const c of [...ANIMATED_CHARTS, ...ANIMATED_EFFECTS, ...ANIMATED_UTILITIES, ...GALLERY]) {
    assert.ok(c.label.trim().length > 0, 'label present')
    assert.ok(!/new in powerbin/i.test(c.label), c.label)
  }
})

test('animated chart picker is a uniform grid, geo caption contained', () => {
  const grid = /\.animated-grid \{([^}]*)\}/.exec(pane)?.[1] ?? ''
  assert.match(grid, /display: grid/)
  assert.match(grid, /grid-template-columns: repeat\(5, minmax\(0, 1fr\)\)/, 'five equal columns: geo captions fit whole')
  assert.match(grid, /grid-auto-rows: 44px/, 'fixed row height')
  assert.ok(!/flex-wrap/.test(grid), 'no flex-wrap flow')
  const tile = /\.animated-tile \{([^}]*)\}/.exec(pane)?.[1] ?? ''
  assert.match(tile, /width: 100%/)
  assert.match(tile, /height: 100%/)
  assert.match(tile, /min-width: 0/)
  assert.match(tile, /overflow: hidden/)
  // The old wide geo tile is gone; its caption ellipsises inside.
  assert.ok(!/\.animated-tile\.geo-tile \{[^}]*width: 88px/.test(pane), 'no 88px geo tile')
  const caption = /\.geo-tile-label \{([^}]*)\}/.exec(pane)?.[1] ?? ''
  assert.match(caption, /max-width: 100%/)
  assert.match(caption, /text-overflow: ellipsis/)
  assert.match(caption, /white-space: nowrap/)
  assert.match(caption, /font-size: 6\.8px/, 'caption sized to the tile, not truncated')
  // Tooltip beside the tile (left, pane is at the right edge), never
  // centred below it over the next row.
  assert.match(pane, /el\.closest\('\.viz'\)/, 'tooltip anchors outside the pane, off the grid')
  assert.match(pane, /translate\(-100%, -50%\)/)
  assert.ok(!pane.includes("translate(-50%, 0)"), 'no below-tile tooltip')
  for (const word of ['PowerBA', 'Bklit', 'Choropleth']) {
    assert.ok(pane.includes(`<span class="geo-tile-label">${word}</span>`), `${word} caption`)
  }
})

test('fidelity gallery shares the same aligned grid geometry', () => {
  const gallery = /\.gallery \{([^}]*)\}/.exec(pane)?.[1] ?? ''
  assert.match(gallery, /grid-template-columns: repeat\(6, minmax\(0, 1fr\)\)/)
  assert.match(gallery, /grid-auto-rows: 32px/)
  const tile = /\.tile \{([^}]*)\}/.exec(pane)?.[1] ?? ''
  assert.match(tile, /width: 100%/)
  assert.match(tile, /height: 100%/)
  assert.match(tile, /min-width: 0/)
})

test('view mode has no Visualizations pane (nothing to invent there)', () => {
  const app = src('../src/App.svelte')
  // Panes render only outside view mode; the pane itself is the
  // single chart-palette surface, so its name-only tooltips are the
  // whole catalog-tooltip surface in both modes.
  assert.match(app, /\{#if doc && !viewMode\}[\s\S]*?<VisualizationsPane/)
  assert.equal((app.match(/<VisualizationsPane/g) ?? []).length, 1)
  // The view-side chart catalogs (/visuals, /designs) keep their
  // picker tooltips name-only too.
  for (const page of ['visuals.html', 'designs.html']) {
    const html = src(`../../crates/powerbin-web/docs/${page}`)
    assert.ok(html.includes("b.title=label;b.setAttribute('aria-label',label);"), page)
    assert.ok(!html.includes("label+' utility layer'"), page)
    assert.ok(!/new in PowerBIN/i.test(html), page)
  }
})
