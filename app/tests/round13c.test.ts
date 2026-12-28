// Round-thirteen area C: range slicer slider (viewer + editor), Acme
// slicer clipping, Year label truncation.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  clampThumb,
  draftThumbValue,
  isoToOaDate,
  rangeEnds,
  slicerKind,
  thumbPercent,
} from '../src/lib/slicerRange.ts'
import { slicerControlScale, slicerFitScale } from '../src/lib/dashboard.ts'
import { chartData, renderAnimated, slicerLayout } from '../src/lib/animated.ts'

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')

test('range modes classify as range, not the pill list', () => {
  for (const mode of ['Between', 'Before', 'After', 'Single', 'between', ' BEFORE ']) {
    assert.equal(slicerKind(mode), 'range', mode)
  }
  assert.equal(slicerKind('Relative'), 'relative')
  assert.equal(slicerKind('RelativeTime'), 'relative')
  assert.equal(slicerKind('RelativeDatePicker'), 'range')
  assert.equal(slicerKind('RelativeDatePicker', false, true), 'relative')
  assert.equal(slicerKind('Dropdown'), 'list')
  assert.equal(slicerKind('Basic'), 'list')
  // Mode-less numeric/date slicer: kind comes from the hydrated interaction.
  assert.equal(slicerKind(null, true), 'range')
  assert.equal(slicerKind(null, false, true), 'relative')
  assert.equal(slicerKind(null), 'list')
  assert.deepEqual(rangeEnds('Between'), { showLow: true, showHigh: true })
  assert.deepEqual(rangeEnds('Before'), { showLow: false, showHigh: true })
  assert.deepEqual(rangeEnds('After'), { showLow: true, showHigh: false })
  assert.deepEqual(rangeEnds('Single'), { showLow: true, showHigh: false })
  assert.deepEqual(rangeEnds('Between', true), { showLow: true, showHigh: false })
})

test('dual-thumb values clamp to the data range and each other', () => {
  const price = { min: 10, max: 500, integer: false, isDate: false }
  assert.equal(clampThumb(price, 'low', 5, 200), 10)
  assert.equal(clampThumb(price, 'low', 300, 200), 200, 'low thumb stops at high thumb')
  assert.equal(clampThumb(price, 'high', 100, 200), 200, 'high thumb stops at low thumb')
  assert.equal(clampThumb(price, 'high', 999, 200), 500)
  const date = { min: isoToOaDate('2024-01-01'), max: isoToOaDate('2026-12-31'), integer: false, isDate: true }
  assert.equal(clampThumb(date, 'low', date.min + 10.6, date.max), date.min + 11, 'dates snap to whole days')
  assert.equal(thumbPercent(price, 10), 0)
  assert.equal(thumbPercent(price, 255), 50)
  assert.equal(thumbPercent(price, 999), 100)
  // Draft boxes drive the thumbs; empty/unparseable falls back to the applied bound.
  assert.equal(draftThumbValue(price, '120', 10), 120)
  assert.equal(draftThumbValue(price, '', 42), 42)
  assert.equal(draftThumbValue(price, 'soon', 42), 42)
  assert.equal(draftThumbValue(date, '2025-06-15', date.min), isoToOaDate('2025-06-15'))
  assert.equal(draftThumbValue({ ...price, min: null }, '120', 10), null, 'no bounds, no slider position')
})

test('viewer renders a dual-thumb slider wired to setRange; editor handles are box-independent', () => {
  const dash = src('../src/components/views/DashboardView.svelte')
  assert.ok(dash.includes("kindOf(v) === 'range'"), 'range kind, not exact Between')
  assert.ok(dash.includes('rangeInfo'), 'hydrated bounds kept for the slider')
  assert.equal((dash.match(/type="range" class="range-thumb"/g) ?? []).length, 2, 'two thumbs')
  assert.ok(dash.includes('onchange={() => void applyRange(v)}'), 'release applies via setRange path')
  assert.ok(dash.includes('sliderInput(v,'), 'drag updates the boxes live')
  assert.ok(dash.includes('range-slider-empty'), 'slider row reserved while bounds hydrate')
  const canvas = src('../src/components/views/ReportCanvas.svelte')
  assert.ok(canvas.includes('rangeEndsFor(r)'), 'editor handles from ends, not the box loop')
  const rust = src('../../crates/pbi-render/src/visuals/slicer.rs')
  assert.ok(rust.includes('range_fit(avail'), 'editor track fits short visuals')
})

test('short Acme cards fit-scale instead of clipping (round-12 scale kept when tall)', () => {
  // Tall card: exact round-12 behaviour.
  assert.equal(slicerFitScale(0.6, false, 300, 54), slicerControlScale(0.6))
  assert.equal(slicerFitScale(1, false, 300, 80), 1)
  assert.equal(slicerFitScale(0.6, true, 38, 54), 1, 'stacked unchanged')
  // Year/Region 64px at board 0.6: card 38.4px, controls must fit it.
  const fit = slicerFitScale(0.6, false, 64 * 0.6, 54)
  assert.ok(54 * fit <= 64 * 0.6 + 0.001, `list controls ${54 * fit} fit card ${64 * 0.6}`)
  assert.ok(fit < slicerControlScale(0.6), 'below the 0.72 floor that clipped')
  // Order-date range 64px at board 1: slider stack fits the card.
  const rangeFit = slicerFitScale(1, false, 64, 80)
  assert.ok(80 * rangeFit <= 64 + 0.001)
  const dash = src('../src/components/views/DashboardView.svelte')
  assert.ok(dash.includes('.slicer-option { box-sizing: border-box;'), 'pill max-width includes padding')
  assert.ok(dash.includes('slicer-short'), 'short card: one whole pill row')
  assert.ok(dash.includes('clear-short'), 'Clear shortens so the title keeps its room')
})

test('Acme Year/Region pills stay inside the visual bounds, Year label whole', () => {
  const cases: Array<[string, string[], number, number]> = [
    ['Year', ['2023', '2024', '2025', '2026'], 360, 64],
    ['Region', ['Central', 'East', 'North', 'South', 'West', 'Online'], 220, 64],
    ['Year', ['2023', '2024', '2025', '2026'], 217, 39],
    ['Region', ['Central', 'East', 'North', 'South', 'West'], 160, 48],
  ]
  for (const [title, labels, w, h] of cases) {
    const layout = slicerLayout('slicerpanel', labels, w, h, 10, title)
    const rows = Math.ceil(layout.shown.length / layout.cols)
    const bottom = 10 + layout.labelH + rows * layout.pillH + Math.max(0, rows - 1) * layout.gap
    assert.ok(bottom <= h - 5, `${title} ${w}x${h}: pills bottom ${bottom} within ${h}`)
    assert.ok(layout.pad + layout.cols * layout.bw + (layout.cols - 1) * layout.gap <= w + 0.001,
      `${title} ${w}x${h}: pills right edge within card`)
    assert.ok(layout.font <= layout.pillH * 0.6 + 0.001, 'font fits the pill')
    const data = chartData(`${title}\n${labels.join('\n')}\n`)
    const svg = renderAnimated('slicerpanel', data, { width: w, height: h, title })
    for (const label of layout.shown) {
      assert.ok(svg.includes(`>${label}<`), `${title} ${w}x${h}: pill label ${label} whole, not truncated`)
    }
    if (layout.showLabel) {
      assert.ok(svg.includes(`>${title.toUpperCase()}<`), `${title} ${w}x${h}: header label whole`)
    }
  }
})
