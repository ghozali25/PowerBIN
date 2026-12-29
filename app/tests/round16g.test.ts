import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  baseDatumFilter,
  chartData,
  DATUM_HOVER_FILTER,
  datumHoverFilter,
  PIE_HOVER_SHADOW,
  renderAnimated,
} from '../src/lib/animated.ts'

// Round 16 area G: Acme view-mode donut "Sales by channel" — the hover
// shadow thickened on every hover. Root: the SVG fallback highlight
// effect read the datum's LIVE inline filter as its "base" and composed
// the hover layers on top, so each hover appended another
// brightness/saturate/drop-shadow layer and mouse-leave restored the
// accumulated stack as the base. Short cards (view-mode dashboard
// scale, renderH < 170) force this SVG path; taller editor cards run
// the bklit island. Both must be one idempotent hover state.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const count = (s: string, sub: string) => s.split(sub).length - 1

test('hover filter composition is idempotent across repeated hovers', () => {
  // Simulate the effect loop: each pass reads the current inline style,
  // strips to base, composes the hover filter, writes it back.
  let style = 'animation-delay:0ms'
  const seen = new Set<string>()
  for (let pass = 0; pass < 8; pass++) {
    const filter = datumHoverFilter(baseDatumFilter(style), true, true)
    seen.add(filter)
    style = `animation-delay:0ms;filter:${filter}`
  }
  assert.equal(seen.size, 1, `one stable hover filter, got ${[...seen].join(' | ')}`)
  const [only] = seen
  assert.equal(count(only, 'brightness('), 1, 'one brightness layer')
  assert.equal(count(only, 'drop-shadow('), 1, 'one shadow layer')
})

test('browser-normalized filter readback still strips to base', () => {
  // Chrome re-serializes `drop-shadow(0 0 7px rgba(23,63,95,.45))` as
  // `drop-shadow(rgba(23, 63, 95, 0.45) 0px 0px 7px)` in the style
  // attribute; the strip must recognise that form or the shadow stacks
  // (proven live: 7 layers after 6 hovers before this pattern).
  const normalized = 'brightness(1.13) saturate(1.18) drop-shadow(rgba(23, 63, 95, 0.45) 0px 0px 7px)'
  assert.equal(baseDatumFilter(`filter:${normalized}`), '')
  const stacked = Array(7).fill('drop-shadow(rgba(23, 63, 95, 0.45) 0px 0px 7px)').join(' ')
  assert.equal(baseDatumFilter(`filter:${stacked}`), '')
  // Design Glow shadow (different colour/blur) survives the strip.
  assert.equal(
    baseDatumFilter('filter:drop-shadow(rgba(17, 141, 255, 0.65) 0px 0px 6px)'),
    'drop-shadow(rgba(17, 141, 255, 0.65) 0px 0px 6px)',
  )
})

test('mouse-leave restores exactly the baked-in base filter', () => {
  // No design glow: leave clears the filter entirely.
  let style = 'animation-delay:70ms'
  for (let pass = 0; pass < 5; pass++)
    style = `filter:${datumHoverFilter(baseDatumFilter(style), true, true)}`
  assert.equal(datumHoverFilter(baseDatumFilter(style), false, true), '')

  // Design 'Glow' bakes its own drop-shadow into the datum style:
  // hover adds exactly one shadow beside it, leave returns to it alone.
  const glow = 'drop-shadow(0 0 6px rgba(17,141,255,.65))'
  let g = `animation-delay:0ms;filter:${glow}`
  for (let pass = 0; pass < 5; pass++) {
    const f = datumHoverFilter(baseDatumFilter(g), true, true)
    assert.equal(count(f, 'drop-shadow('), 2, 'hover shadow + design glow, never more')
    assert.equal(count(f, 'brightness('), 1)
    g = `filter:${f}`
  }
  assert.equal(datumHoverFilter(baseDatumFilter(g), false, true), glow)
})

test('non-pie datums get the lift without the slice shadow', () => {
  let style: string | null = null
  for (let pass = 0; pass < 4; pass++) {
    const f = datumHoverFilter(baseDatumFilter(style), true)
    assert.equal(f, DATUM_HOVER_FILTER)
    style = `filter:${f}`
  }
  assert.ok(!DATUM_HOVER_FILTER.includes('drop-shadow'))
  assert.equal(count(PIE_HOVER_SHADOW, 'drop-shadow('), 1)
  assert.equal(baseDatumFilter('filter:none'), '')
  assert.equal(baseDatumFilter(undefined), '')
})

test('short-card donut SVG slices carry data-mid and no baked hover shadow', () => {
  // View-mode sized card: the SVG fallback the bug lived in.
  const csv = 'Channel,Sales\nOnline,42000\nRetail,31000\nWholesale,18000\nPartner,9000\n'
  const svg = renderAnimated('pie', chartData(csv), {
    width: 300, height: 150, title: 'Sales by channel', design: 'Donut',
  })
  const slices = [...svg.matchAll(/<path class="pop datum"[^>]*>/g)].map((m) => m[0])
  assert.equal(slices.length, 4, 'four channel slices')
  for (const s of slices) {
    assert.ok(s.includes('data-mid='), 'slice pop angle present')
    assert.ok(!s.includes(PIE_HOVER_SHADOW), 'hover shadow is not baked in')
    assert.ok(!s.includes('brightness('), 'hover lift is not baked in')
  }
})

test('AnimatedVisual composes the filter once from the stripped base', () => {
  const svelte = src('../src/components/AnimatedVisual.svelte')
  assert.ok(svelte.includes('baseDatumFilter(el.getAttribute'), 'base is stripped, not live-read')
  assert.equal(count(svelte, 'el.style.filter ='), 1, 'single filter assignment per datum')
  assert.ok(!svelte.includes('drop-shadow(0 0 7px'), 'shadow lives in the shared helper only')
  // Leave path clears the pop transform too.
  assert.ok(svelte.includes("el.style.transform = ''"), 'transform reset on leave')
})

test('island pie/donut hover is one guarded state with a chart-leave reset', () => {
  const slice = src('../src/bklit/bklit-src/charts/pie-slice.tsx')
  assert.ok(slice.includes('if (hoveredIndex === index) setHoveredIndex(null)'),
    'slice leave only clears its own hover')
  // Glow is a single style value swapped none <-> one drop-shadow,
  // never appended: every filter write is that exact ternary.
  const writes = [...slice.matchAll(/showGlow && isHovered\s*\? `drop-shadow\(0 0 12px \$\{(?:glowColor|color)\}\)`\s*: "none"/g)]
  assert.ok(writes.length >= 4, `all slice paths share the single-glow ternary (${writes.length})`)
  assert.equal(count(slice, 'drop-shadow('), writes.length, 'no extra shadow layers')

  const groupB = src('../src/bklit/bklit-group-b.tsx')
  assert.ok(groupB.includes('onMouseLeave={() => setHover(null)}'),
    'catalog/editor pie+legend leave clears hover')
  const entry = src('../src/bklit/bklit-entry.tsx')
  assert.ok(entry.includes('onMouseLeave={() => setHover(null)}'),
    'donut island leave clears hover')
  assert.ok(entry.includes('if (hover === i) setHover(null)'),
    'donut legend leave is guarded')
  const legendItem = src('../src/bklit/bklit-src/charts/legend/legend-item.tsx')
  assert.ok(legendItem.includes('if (hoveredIndex === index) setHoveredIndex(null)'),
    'legend leave only clears its own hover')
})
