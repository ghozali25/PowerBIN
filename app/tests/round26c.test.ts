import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { canReopenDropdown, dropdownIntentAfterClick, dropdownsToReopen, MAX_DROPDOWN_REOPEN_FAILURES, parseHit } from '../src/lib/canvas.ts'
import { SAMPLE_EXPORT_REASON, viewExportOptions, WEB_FOLDER_EXPORT_REASON } from '../src/lib/exportOptions.ts'

// Round 26 area C: editor slicer dropdown auto-close during Updating…,
// publish field faint, export sample / view export without reasons.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const canvas = src('../src/components/views/ReportCanvas.svelte')
const backstage = src('../src/components/shell/Backstage.svelte')
const app = src('../src/App.svelte')
const appCss = src('../src/app.css')
const menu = src('../src/components/shell/Menu.svelte')

test('editor dropdown reconcile is not exempted for the read-only sample', () => {
  // The sample editor allows the dropdown button toggle, so a rerender
  // landing closed must reopen it there too; the readOnly guard was
  // the auto-close.
  assert.doesNotMatch(canvas, /if \(readOnly \|\| dropdownIntent\.size === 0\) return/)
  assert.match(canvas, /function reconcileDropdowns\(dto: RenderedPage\) \{\n(?:.*\n)*?\s+if \(dropdownIntent\.size === 0\) return/)
  // Intent still survives an Updating rerender and reopens once.
  const open = dropdownIntentAfterClick(new Set(), parseHit('year|button'), new Set())
  const closed = [{ visual: 'year', dropdownOpen: false, slicerMode: 'dropdown' }]
  assert.deepEqual(dropdownsToReopen(open, closed), ['year'])
})

test('a reopen dropped while in flight is replanned, failures are bounded', () => {
  // After the toggle finishes, a still-closed intended dropdown is
  // reconciled again instead of waiting for a next render.
  assert.match(canvas, /reopening\.delete\(visual\)\n(?:.*\n)*?\s+if \(rendered && isShown\(rendered\)\) reconcileDropdowns\(rendered\)/)
  // A rejected render also reconciles against the shown render.
  assert.match(canvas, /!acceptRender\(rendered, dto\)\) \{\n(?:.*\n)*?\s+reconcileDropdowns\(rendered\)/)
  // Only accepted still-closed renders (or a failed request) count
  // against the retry budget; the budget itself is bounded.
  assert.match(canvas, /if \(\(!result \|\| accepted\) && rendered && shouldReopenDropdown/)
  assert.equal(canReopenDropdown(0), true)
  assert.equal(canReopenDropdown(MAX_DROPDOWN_REOPEN_FAILURES - 1), true)
  assert.equal(canReopenDropdown(MAX_DROPDOWN_REOPEN_FAILURES), false)
})

test('publish fields carry explicit ink and placeholder contrast', () => {
  assert.match(backstage, /\.publish-input \{[^}]*color: var\(--color-text\)/)
  assert.match(backstage, /\.publish-input::placeholder \{\s*color: var\(--color-text-muted\);\s*opacity: 1;/)
  assert.match(backstage, /\.publish-input:disabled,\s*\.publish-input:read-only \{[^}]*-webkit-text-fill-color: var\(--color-text\)/)
  assert.match(backstage, /\.publish-card \{[^}]*color: var\(--color-text\)/)
  assert.match(backstage, /\.publish-preview \{[^}]*color: var\(--color-text\)/)
  // A title arriving after mount fills the form until the user types.
  assert.match(backstage, /if \(!titleEdited && publishTitle && publishTitle !== formTitle\)/)
  assert.match(backstage, /function titleInput\(event: Event\) \{\s*titleEdited = true/)
  // Prompt dialogs on the navy popup get an explicit field too.
  assert.match(appCss, /\.powerbin-swal \.swal2-input \{[^}]*color: #f4f7fc/)
  assert.match(appCss, /\.powerbin-swal \.swal2-input::placeholder \{[^}]*opacity: 1/)
})

test('view export lists every format with its reason', () => {
  let downloaded = 0
  const items = viewExportOptions({ isSample: false, format: 'pbix', docReady: true, onDownload: () => downloaded++ })
  assert.deepEqual(items.map((i) => i.label), [
    'Power BI file (PBIX)',
    'Power BI project (PBIP)',
    'Power BI template (PBIT)',
    'Export to PDF',
  ])
  // PBIX still downloads; the rest are disabled with a visible reason
  // (title on hover, unavailable message on click).
  assert.equal(items[0].enabled, undefined)
  items[0].onclick?.()
  assert.equal(downloaded, 1)
  for (const item of items.slice(1)) {
    assert.equal(item.enabled, false, item.label)
    assert.ok(item.title && item.title.length > 10, `${item.label} title reason`)
    assert.equal(item.unavailable, item.title)
  }
  assert.equal(items[1].unavailable, WEB_FOLDER_EXPORT_REASON)
})

test('sample export explains itself instead of a dead disabled button', () => {
  const items = viewExportOptions({ isSample: true, format: 'pbix', docReady: true, onDownload: () => assert.fail('sample must not download') })
  for (const item of items) {
    assert.equal(item.enabled, false, item.label)
    assert.equal(item.unavailable, SAMPLE_EXPORT_REASON)
  }
  // The view bar opens the menu for the sample too (no disabled
  // button whose title tooltip never shows).
  assert.doesNotMatch(app, /view-export" disabled aria-disabled="true" title=\{readOnlyReason\}>Export/)
  assert.match(app, /aria-haspopup="menu" aria-expanded=\{viewExportMenu !== null\}/)
  assert.match(app, /items=\{viewExportOptions\(\{ isSample, format: doc\?\.summary\.format \?\? null, docReady: doc !== null, onDownload: downloadViewExport \}\)\}/)
  assert.match(app, /onunavailable=\{\(label, reason\) => toast\('warning', `\$\{label\}: \$\{reason\}`\)\}/)
  // The download target is unchanged.
  assert.match(app, /a\.href = `\/api\/dashboards\/\$\{publishedSlug\}\/export`/)
})

test('backstage export reasons are visible text, not only disabled titles', () => {
  assert.match(backstage, /SAMPLE_EXPORT_REASON/)
  assert.match(backstage, /WEB_FOLDER_EXPORT_REASON/)
  assert.match(backstage, /WEB_SAVE_DIALOG_EXPORT_REASON/)
  assert.match(backstage, /\.action:disabled \.muted \{\s*color: var\(--color-text-muted\);/)
  assert.match(menu, /button\.unavailable \{(?:.*\n)*?\s+color: var\(--color-text-muted\);/)
})
