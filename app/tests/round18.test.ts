import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

// King 2026-12-29: frontend dashboard list pagination, max 5 per
// page, prev/next + page numbers, reset to page 1 on search/filter.
// The list is the landing page table (crates/powerbin-web/landing);
// editor/view mode have no dashboard list, so this is frontend-only.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const main = src('../../crates/powerbin-web/landing/js/main.js')
const css = src('../../crates/powerbin-web/landing/css/style.css')

test('dashboard list shows at most 5 per page', () => {
  assert.match(main, /const PAGE_SIZE = 5;/)
  assert.match(main, /list\.slice\(\(dashPage - 1\) \* PAGE_SIZE, dashPage \* PAGE_SIZE\)/)
})

test('pager has prev/next and numbered page buttons', () => {
  // shadcn pagination: nav > list, ghost prev/next, chevron SVG.
  assert.match(main, /<ul class="dash-pager-list">/)
  assert.match(main, /data-page="prev"[^>]*>\$\{chevL\}<span>Previous<\/span>/)
  assert.match(main, /data-page="next"[^>]*><span>Next<\/span>\$\{chevR\}/)
  assert.match(main, /data-page="\$\{n\}"/)
  assert.match(main, /aria-current="page"/)
  // Windowed numbers: first, last, current ±1, ellipses between.
  assert.match(main, /n === 1 \|\| n === pages \|\| Math\.abs\(n - dashPage\) <= 1/)
  // Clicking a number jumps to that page; prev/next step by one.
  assert.match(main, /Number\(b\.dataset\.page\)/)
})

test('search resets to the first page', () => {
  assert.match(main, /searchEl\.addEventListener\('input', \(\) => \{ dashPage = 1; renderDashboards\(\); \}\)/)
  // Page is clamped when the filtered list shrinks.
  assert.match(main, /dashPage = Math\.max\(1, Math\.min\(dashPage, pages\)\)/)
})

test('active page and disabled prev/next are styled', () => {
  assert.match(css, /\.dash-outline\{/)
  assert.match(css, /\.dash-pager \.dash-act:disabled\{/)
})

const pba = src('../../crates/powerbin-web/docs/css/powerba-ui.css')
const visuals = src('../../crates/powerbin-web/docs/visuals.html')
const designs = src('../../crates/powerbin-web/docs/designs.html')
const appCss = src('../src/app.css')
const appSvelte = src('../src/App.svelte')
const reportView = src('../src/components/views/ReportView.svelte')

test('visuals/designs default to the home theme', () => {
  for (const page of [visuals, designs]) {
    assert.match(page, /<html lang="en" data-theme="dark">/)
    assert.ok(!page.includes('data-theme=light'), 'dark locked, no light block')
    assert.ok(!page.includes('docsThemeBtn'), 'no theme toggle')
  }
  // Home background + dot texture + grain + container card.
  assert.match(pba, /html\[data-theme=dark\] body\{background:#060a14!important;background-image:radial-gradient\(rgb\(255 255 255\/\.10\) 1px,transparent 1px\)!important;background-size:28px 28px!important/)
  assert.match(pba, /body::before\{[^}]*feTurbulence/)
  assert.match(pba, /\.card[^{]*\{[^}]*#101828!important;[^}]*border-radius:20px!important/)
})

test('editor/view surround uses the home background and texture', () => {
  assert.match(appCss, /--home-bg: #060a14;/)
  assert.match(appCss, /--color-canvas: var\(--home-bg\);/)
  assert.match(appSvelte, /\.center \{[^}]*background-image: var\(--home-texture\);/)
  assert.match(reportView, /\.surround \{[^}]*background-image: var\(--home-texture\);/)
})
