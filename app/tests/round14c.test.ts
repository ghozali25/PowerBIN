// Round-fourteen area C: range slicer serial date (43981), Date Picker
// revert, Format Between missing, dashboard clip, Filters dropdown
// sticking/position, shadcn multi-select filter pills (Year/Month) and
// Date Relative layout.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  SLICER_STYLE_OPTIONS,
  effectiveIsDate,
  isDateFormatString,
  normalizeRangeText,
  popupTop,
  rangeBoxText,
  shouldAdoptHydratedDraft,
  slicerKind,
} from '../src/lib/slicerRange.ts'
import { slicerFitScale, toggleMultiValue } from '../src/lib/dashboard.ts'

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const dashboard = () => src('../src/components/views/DashboardView.svelte')
const canvas = () => src('../src/components/views/ReportCanvas.svelte')

test('serial 43981 renders as a date, never as the serial', () => {
  // Excel-imported date column: numeric type, date format.
  assert.equal(isDateFormatString('yyyy-mm-dd'), true)
  assert.equal(isDateFormatString('m/d/yyyy'), true)
  assert.equal(isDateFormatString('dd mmm yyyy'), true)
  assert.equal(isDateFormatString('Short Date'), true)
  assert.equal(isDateFormatString('#,##0'), false)
  assert.equal(isDateFormatString('0.00%'), false)
  assert.equal(isDateFormatString('"$"#,##0'), false)
  assert.equal(isDateFormatString(null), false)
  assert.equal(effectiveIsDate({ isDate: false }, 'yyyy-mm-dd'), true)
  assert.equal(effectiveIsDate({ isDate: false }, '#,##0'), false)
  assert.equal(rangeBoxText(true, 43981), '2020-05-30')
  assert.equal(rangeBoxText(false, 43981), '43981')
  assert.equal(normalizeRangeText(true, '43981'), '2020-05-30')
  assert.equal(normalizeRangeText(true, '5/30/2020'), '2020-05-30')
  assert.equal(normalizeRangeText(false, '43981'), '43981')
  // Rust mirrors: format-driven is_date + date label, ISO bound to serial.
  const slicer = src('../../crates/pbi-render/src/visuals/slicer.rs')
  assert.match(slicer, /format_string\.is_some_and\(is_date_format\)/)
  assert.match(slicer, /oa_date_label\(43981\.0\), "2020-05-30"/) // canonical ISO (round 15c)
  assert.match(src('../../crates/pbi-ops/src/canvas.rs'), /signed_duration_since\(epoch\)/)
})

test('Date Picker value is not reverted by a stale hydrate', () => {
  const draft = { low: '2020-05-30', high: '2021-01-01' }
  assert.equal(shouldAdoptHydratedDraft(true, draft, { low: '', high: '' }), false)
  assert.equal(shouldAdoptHydratedDraft(true, draft, { low: '2019-01-01', high: '' }), false)
  assert.equal(shouldAdoptHydratedDraft(true, draft, draft), true)
  assert.equal(shouldAdoptHydratedDraft(false, draft, { low: '', high: '' }), true)
  const d = dashboard()
  // Picker change applies its own event value, not a possibly stale draft.
  assert.match(d, /onchange=\{\(e\) => void applyRange\(v, \{ low: \(e\.target as HTMLInputElement\)\.value/)
  assert.match(d, /shouldAdoptHydratedDraft/)
  // Editor range box is a real date input for date slicers.
  assert.match(canvas(), /type=\{isDate \? 'date' : 'text'\}/)
})

test('Format pane Style lists Between and the other range styles', () => {
  const values = SLICER_STYLE_OPTIONS.map((o) => o.value)
  for (const v of ['Basic', 'Dropdown', 'Between', 'Before', 'After', 'Relative', 'RelativeTime']) {
    assert.ok(values.includes(v), v)
  }
  assert.equal(slicerKind('Between'), 'range')
  const catalog = src('../../crates/pbi-pbir/src/format_catalog.rs')
  for (const v of ['Between', 'Before', 'After', 'Relative', 'RelativeTime']) {
    assert.match(catalog, new RegExp(`EnumValue::Text\\("${v}"\\)`))
  }
})

test('shadcn filter pills are multi-select', () => {
  let sel: string[] = []
  sel = toggleMultiValue(sel, '2024', true)
  sel = toggleMultiValue(sel, '2025', true)
  sel = toggleMultiValue(sel, 'Jan', true)
  assert.deepEqual(sel, ['2024', '2025', 'Jan'])
  sel = toggleMultiValue(sel, '2025', true) // no duplicates, never replaces
  assert.deepEqual(sel, ['2024', '2025', 'Jan'])
  sel = toggleMultiValue(sel, '2024', false)
  assert.deepEqual(sel, ['2025', 'Jan'])
  const d = dashboard()
  assert.match(d, /toggleMultiValue\(before, opt, checked\)/)
  assert.match(d, /type="checkbox"/)
  assert.match(d, /--primary:/) // local shadcn tokens, no new dependency
  assert.doesNotMatch(src('../package.json'), /bits-ui|shadcn/)
})

test('pill Year/Month and Date Relative layout do not clip', () => {
  const d = dashboard()
  // No fixed 21px pill row; pills size the row, options scroll inside.
  assert.doesNotMatch(d, /height: calc\(21px/)
  assert.match(d, /\.slicer-option \{[^}]*min-height: calc\(24px/)
  assert.match(d, /\.slicer-option \{[^}]*flex: none/)
  // Relative controls are one grid row, never wrapping into clipped rows.
  assert.match(d, /\.relative-controls \{ display: grid; grid-template-columns:/)
  assert.match(d, /class="relative-controls"/)
  // Range date inputs stay on one row (wrapping clipped the slider).
  assert.match(d, /\.range-row \{[^}]*flex-wrap: nowrap/)
  // Fit scale has no floor taller than a very short card.
  assert.ok(slicerFitScale(0.6, false, 30, 84) * 84 <= 30)
  assert.ok(slicerFitScale(1, false, 200, 84) === 1)
})

test('Filters dropdown closes on its own slicer and flips at page bottom', () => {
  assert.equal(popupTop({ y: 100, height: 30 }, 200, 720), 132)
  assert.equal(popupTop({ y: 650, height: 30 }, 200, 720), 448) // above the box
  assert.equal(popupTop({ y: 300, height: 30 }, 800, 720), 0) // clamped
  const c = canvas()
  assert.match(c, /hit\?\.kind === 'visual' && dropdownIntent\.has\(hit\.visual\)\) \{\n\s+reopenFailures\.clear\(\)\n\s+void closeDropdowns\(\)/)
  const slicer = src('../../crates/pbi-render/src/visuals/slicer.rs')
  assert.match(slicer, /b\.y - height - 2\.0/)
  assert.match(src('../../crates/pbi-render/src/visuals/page.rs'), /page\.height/)
})
