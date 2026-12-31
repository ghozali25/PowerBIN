// Share > Publish helpers: slug rules and which published link (if any)
// belongs to the document on screen.
//
// The stale-link bug: publishing an unpublished document and choosing
// "stay here" left the page URL at `/`, so nothing remembered the new
// slug. File -> Publish offered the publish form again and re-publishing
// the same slug failed as "already taken" — the link the user had just
// created was unreachable from the UI. The App now remembers the link
// together with the document it was published from, and this module
// decides whether that memory still applies: a different document must
// never inherit the previous document's link.

/** URL slug suggested from a dashboard title. */
export function slugifyTitle(title: string): string {
  return (
    title
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60)
      .replace(/-+$/g, '') || 'dashboard'
  )
}

const SLUG_SHAPE = /^[a-z0-9][a-z0-9-]*[a-z0-9]$|^[a-z0-9]$/

/** Why this slug cannot be published, or `null` when it can. */
export function slugProblem(slug: string): string | null {
  const value = slug.trim()
  if (!value) return 'Enter a URL slug.'
  // The server's rules (valid_slug + the bundled sample), checked here
  // so the form says so before publishing instead of failing after.
  if (value.length > 64) return 'Use at most 64 characters in the URL slug.'
  if (value === 'acme-outfitters') return 'That slug is the bundled sample. Choose a different slug.'
  if (!SLUG_SHAPE.test(value)) {
    return 'Use lowercase letters, digits and dashes; start and end with a letter or digit.'
  }
  return null
}

/** Why this title/slug pair cannot be published, or `null` when it can. */
export function publishFormProblem(title: string, slug: string): string | null {
  if (!title.trim()) return 'Enter a dashboard title.'
  // The server counts characters, not UTF-16 units: 61 emoji are 61.
  if ([...title.trim()].length > 120) return 'Use at most 120 characters in the dashboard title.'
  return slugProblem(slug)
}

/**
 * The published-dashboard URL for a mode: Edit carries `?edit=1`, view
 * carries no edit param. Other params survive. Edit / Back-to-view
 * replace the address with this, so a reload (or Copy URL) keeps the
 * mode on screen instead of snapping back to the other one.
 */
/** Only the exact `?edit=1` the Edit links carry opens the editor:
 *  `?edit=0` / `?edit=false` / a bare `?edit` stay in view mode. */
export function isEditModeSearch(search: string): boolean {
  return new URLSearchParams(search).get('edit') === '1'
}

export function editModeUrl(href: string, edit: boolean): string {
  const url = new URL(href)
  if (edit) url.searchParams.set('edit', '1')
  else url.searchParams.delete('edit')
  return url.toString()
}

/** A dashboard published from this tab, and the document it came from. */
export interface PublishedLink {
  slug: string
  docId: string
  path: string
}

/**
 * The published slug that belongs to the open document: the URL slug on
 * a `/d/<slug>` page, else the slug this tab published the open document
 * under. The remembered link applies only to the same document (same
 * docId, or the same file reopened — a path with a directory in it; a
 * bare name like `Untitled` is shared by every blank report and proves
 * nothing). Anything else is a stale link from another document.
 */
export function publishedSlugFor(
  link: PublishedLink | null,
  doc: { docId: string; path: string } | null,
  urlSlug: string | null,
): string | null {
  if (urlSlug) return urlSlug
  if (!link || !doc) return null
  if (link.docId === doc.docId) return link.slug
  if (/[/\\]/.test(link.path) && link.path === doc.path) return link.slug
  return null
}
