import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  chartData,
  hoverPoints,
  isVisualFetchCancelled,
  pointsLayerVisible,
  renderAnimated,
  visualFetchFailureAction,
} from '../src/lib/animated.ts'

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const av = () => src('../src/components/AnimatedVisual.svelte')

// Round 32 slice A: KPI a11y early point + cancelled/stuck
// Updating + visual/a11y desync.
// Roots: (1) the a11y point layer rendered whenever points
// existed, including over the skeleton/error card after an
// identity/chart switch or terminal failure — values announced
// with no chart on screen, before new data settled; points also
// published before the SVG surface write in drawSvg, and the
// KPI point named the final reading while the card was still
// counting toward it with aria-busy already false.
// (2) Terminal/cancelled fetch paths cleared only `loading`:
// `updating`/`islandPending` from that or a superseded run
// stayed set with no later run guaranteed to clear them
// (stuck skeleton/Updating/aria-busy), and a deliberate
// cancellation over a drawn chart retried the pre-mutation
// query or swapped the chart for a "Cancelled" card.
// (3) Desync: dataCache was written before renderAnimated (a
// throwing payload poisoned every later restyle), the chart
// was recorded as rendered before the island import (a
// cancelled import read as drawn), and the utility overlay
// drew the incoming chart type over the previous chart's data.

test('cancelled fetch over a drawn chart settles, never retries or error-cards', () => {
  for (const error of ['Cancelled', 'request cancelled', 'CANCELLED by lane']) {
    assert.equal(isVisualFetchCancelled(error), true, error)
    assert.equal(
      visualFetchFailureAction({ error, hasChart: true, retryDelay: 150 }),
      'settle-cancelled', error)
    // Even with the retry budget spent: the drawn chart stays.
    assert.equal(
      visualFetchFailureAction({ error, hasChart: true, retryDelay: null }),
      'settle-cancelled', error)
  }
  assert.equal(isVisualFetchCancelled('column Sales not found'), false)
})

test('cancelled before anything drew retries bounded, then terminal', () => {
  assert.equal(
    visualFetchFailureAction({ error: 'Cancelled', hasChart: false, retryDelay: 150 }),
    'retry', 'initial-load lane race holds the skeleton')
  assert.equal(
    visualFetchFailureAction({ error: 'Cancelled', hasChart: false, retryDelay: null }),
    'terminal', 'budget spent: failure card with Retry, not a blank card')
})

test('plain failures keep the old contract: retry over chart, terminal on first load', () => {
  assert.equal(
    visualFetchFailureAction({ error: 'boom', hasChart: true, retryDelay: 300 }),
    'retry')
  assert.equal(
    visualFetchFailureAction({ error: 'boom', hasChart: true, retryDelay: null }),
    'terminal')
  assert.equal(
    visualFetchFailureAction({ error: 'boom', hasChart: false, retryDelay: 150 }),
    'terminal', 'first-load failure cards at once, no skeleton hold')
})

test('a11y point layer only over a drawn surface, never skeleton/error', () => {
  assert.equal(pointsLayerVisible({ hasPoints: true, hasSurface: true, loadError: null }), true,
    'drawn chart: points (stale ones stay, labelled previous)')
  assert.equal(pointsLayerVisible({ hasPoints: true, hasSurface: false, loadError: null }), false,
    'skeleton: previous values must not announce before data settles')
  assert.equal(pointsLayerVisible({ hasPoints: true, hasSurface: true, loadError: 'x' }), false,
    'failure card: no datum buttons over it')
  assert.equal(pointsLayerVisible({ hasPoints: false, hasSurface: true, loadError: null }), false)
  // Component wiring: the layer gates on the helper, not points.length.
  assert.match(av(), /\{#if pointsLayerVisible\(\{ hasPoints: points\.length > 0, hasSurface: !!\(svg \|\| reactMode\), loadError \}\)\}/)
  assert.equal(av().match(/class="point-layer"/g)?.length, 1)
})

test('every terminal/cancelled path settles all busy flags together', () => {
  const s = av()
  assert.match(s, /const settleBusy = \(\) => \{\n\s+loading = false\n\s+updating = false\n\s+islandPending = false\n\s+counting = false\n\s+\}/)
  // settle-cancelled, error terminal, empty terminal, not-ready
  // terminal, render-throw, publish (drawn), effect cleanup
  // (cancelled run): at least these seven call sites.
  assert.ok((s.match(/settleBusy\(\)/g)?.length ?? 0) >= 7,
    `settleBusy call sites: ${s.match(/settleBusy\(\)/g)?.length}`)
  assert.match(s, /if \(action === 'settle-cancelled'\) \{ settleBusy\(\); return \}/)
  // A superseded run's pending/counting state is not inherited.
  assert.match(s, /islandPending = false\n\s+counting = false\n\s+const mine = \+\+seq/)
  // Cancelled terminal never surfaces the raw cancellation text.
  assert.match(s, /isVisualFetchCancelled\(r\.error\) \? 'Values have not loaded yet\.' : r\.error/)
})

test('points publish after the surface, and publishing is the settle point', () => {
  const s = av()
  const drawSvg = s.slice(s.indexOf('const drawSvg = () => {'))
  assert.ok(drawSvg.indexOf('svg = svgStr') < drawSvg.indexOf('publishPoints()'),
    'SVG surface lands before its a11y points')
  const publish = s.slice(s.indexOf('const publishPoints = () => {'), s.indexOf('const prevBoxes'))
  assert.match(publish, /lastRenderedChart = chart\n\s+settleBusy\(\)/,
    'chart recorded as rendered only when it draws, busy flags settled')
  assert.equal(s.match(/publishPoints\(\)/g)?.length, 2,
    'SVG draw + island render publish; data landing does not')
  // Cache after a successful render, not before it.
  assert.ok(s.indexOf('svgStr = renderAnimated(chart, data') < s.indexOf('dataCache = { key: dataKey'),
    'a throwing payload must not poison the style-only cache')
})

test('KPI point names the final reading; host stays aria-busy until count-up lands', () => {
  const data = chartData('Total Sales\n56100')
  const [pt] = hoverPoints('kpi', data, { title: 'Total Sales' })
  assert.equal(`${pt.label}: ${pt.detail}`, 'Total Sales: 56.1K',
    'a11y reading is the settled value, never a count-up frame')
  const svg = renderAnimated('kpi', data, { width: 420, height: 300, title: 'Total Sales' })
  assert.match(svg, /class="countup"/, 'card still counts up visually')
  const s = av()
  assert.match(s, /aria-busy=\{loading \|\| islandPending \|\| pointsStale \|\| counting\}/)
  assert.match(s, /if \(!reduced\(\) && host\.querySelector\('\.countup'\)\) \{\n\s+counting = true/)
  assert.match(s, /setTimeout\(\(\) => \{ if \(mine === seq\) counting = false \}, 1250\)/,
    'only the owning run clears counting; a superseding run resets it at start')
})

test('utility overlay follows the drawn chart, not the incoming pick', () => {
  const s = av()
  assert.match(s, /utilityOverlaySvg\(pointsChart \|\| chartId, lastData/)
  assert.doesNotMatch(s, /utilityOverlaySvg\(chartId, lastData/)
})
