import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { publishFormProblem, publishedSlugFor, slugifyTitle, slugProblem } from '../src/lib/publish.ts'

// King 2026-12-29: stale publish link + publish form empty on the right
// / layout jump. Publishing and staying on the page forgot the new
// slug (Publish offered the form again, same slug = "already taken"),
// and the form was three sequential prompts on a page whose right half
// stayed empty.

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const app = src('../src/App.svelte')
const backstage = src('../src/components/shell/Backstage.svelte')

test('slugify + slug validation', () => {
  assert.equal(slugifyTitle('FMCG Sales 2026!'), 'fmcg-sales-2026')
  assert.equal(slugifyTitle('  Café — Q1  '), 'cafe-q1')
  assert.equal(slugifyTitle('!!!'), 'dashboard')
  assert.equal(slugifyTitle('a'.repeat(80)).length, 60)
  assert.equal(slugProblem('my-dashboard'), null)
  assert.equal(slugProblem('a'), null)
  assert.match(slugProblem('') ?? '', /Enter a URL slug/)
  assert.match(slugProblem('My Dashboard') ?? '', /lowercase/)
  assert.match(slugProblem('-lead') ?? '', /lowercase/)
  assert.match(slugProblem('trail-') ?? '', /lowercase/)
  assert.match(publishFormProblem('  ', 'ok-slug') ?? '', /title/)
  assert.equal(publishFormProblem('Sales', 'sales'), null)
})

test('just-published link is remembered for the same document only', () => {
  const link = { slug: 'fmcg-sales', docId: 'd1', path: '/uploads/FMCG.pbix' }
  // Same document, still on `/`: the new link shows instead of the form.
  assert.equal(publishedSlugFor(link, { docId: 'd1', path: '/uploads/FMCG.pbix' }, null), 'fmcg-sales')
  // Same file reopened under a new docId: still its dashboard.
  assert.equal(publishedSlugFor(link, { docId: 'd9', path: '/uploads/FMCG.pbix' }, null), 'fmcg-sales')
  // Another document must not inherit the stale link.
  assert.equal(publishedSlugFor(link, { docId: 'd2', path: '/uploads/Other.pbix' }, null), null)
  assert.equal(publishedSlugFor(link, null, null), null)
  // A bare name is shared by every blank report: no inheritance.
  const blank = { slug: 'blank-one', docId: 'd1', path: 'Untitled' }
  assert.equal(publishedSlugFor(blank, { docId: 'd2', path: 'Untitled' }, null), null)
  // The URL slug of a /d/<slug> page always wins.
  assert.equal(publishedSlugFor(link, { docId: 'd2', path: '/x.pbix' }, 'from-url'), 'from-url')
  assert.equal(publishedSlugFor(null, { docId: 'd1', path: '/x.pbix' }, null), null)
})

test('App remembers the published link and opens the inline form', () => {
  assert.match(app, /publishedLink = \{ slug: published\.slug, docId: doc\.summary\.docId/)
  assert.match(app, /publishedSlugFor\(publishedLink, doc\?\.summary \?\? null, publishedSlug\)/)
  assert.match(app, /publishedSlug=\{currentPublishedSlug\}/)
  // Ribbon Publish: copy when published, else the form page — no
  // sequential title/slug/confirm prompts resizing between steps.
  assert.match(app, /publish: \(\) => openPublish\(\)/)
  assert.ok(!app.includes("swalPrompt('Publish dashboard'"), 'publish prompts are gone')
  assert.ok(!app.includes('Publish again and choose a different slug'), 'stale-link dead end is gone')
})

test('publish form fills the page width without layout jump', () => {
  // Form and link preview side by side (right half used), one column narrow.
  assert.match(backstage, /\.publish-grid \{[^}]*grid-template-columns: minmax\(0, 560px\) minmax\(260px, 1fr\)/)
  assert.match(backstage, /@media \(max-width: 900px\)/)
  assert.match(backstage, /Link preview/)
  // Inputs are full width; validation line is always rendered with a
  // reserved height, so an invalid slug cannot shift the layout.
  assert.match(backstage, /\.publish-input \{[^}]*width: 100%/)
  assert.match(backstage, /\.publish-problem \{[^}]*min-height: 1\.35em/)
  assert.match(backstage, /<p class="publish-problem" role="alert">\{formProblem \?\? ''\}<\/p>/)
  // Slug follows the title until edited by hand.
  assert.match(backstage, /if \(!slugEdited\) formSlug = slugifyTitle\(formTitle\)/)
  // Already-published state shows the link itself, not the form again.
  assert.match(backstage, /\{:else if publishedSlug\}/)
  assert.match(backstage, /value=\{`\$\{origin\}\/d\/\$\{publishedSlug\}`\}/)
  assert.ok(!backstage.includes('dashboardSlug()'), 'Backstage reads the slug prop, not the stale URL')
})
