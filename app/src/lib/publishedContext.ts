// Leaving a published dashboard's context (leaf module: no imports).
//
// The slug in /d/<slug> is the identity of the published document: it
// keys the server workspace every request runs in, the registry title
// in the title bar, the auto-save target, and — for the bundled
// sample — read-only. Opening your own file from that editor used to
// keep all of it: the file landed in the sample workspace, stayed
// read-only, and kept the sample's title (and, on a non-sample
// dashboard, auto-save would have written over the published file).
// Opening anything but the published document itself therefore
// detaches first: requests go to the default workspace, the title is
// the file's own, and the address becomes /app.

/** Same server path, ignoring slash spelling and a trailing slash. */
export function sameServerPath(a: string, b: string): boolean {
  const norm = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '')
  return norm(a) === norm(b)
}

/**
 * Whether opening `openingPath` must leave the published context:
 * there is a slug, and the path is not the published document's own
 * (the startup auto-open and a Recent click on the same file stay).
 * An unknown published path detaches too: keeping the slug is the
 * unsafe side.
 */
export function shouldDetachPublished(input: {
  publishedSlug: string | null
  publishedPath: string | null
  openingPath: string
}): boolean {
  if (!input.publishedSlug) return false
  if (!input.publishedPath) return true
  return !sameServerPath(input.openingPath, input.publishedPath)
}

/** The /app address a detached editor shows, origin kept. */
export function detachedAppUrl(href: string): string {
  try {
    const url = new URL(href)
    url.pathname = '/app'
    url.search = ''
    url.hash = ''
    return url.toString()
  } catch {
    return '/app'
  }
}

/**
 * The published context as it was before a detach, kept until the
 * open/new that needed the detach has actually succeeded. Detaching
 * first is required (the open must run in the default workspace),
 * but a failed open used to strand the still-shown published
 * document detached: the sample lost its read-only state, title and
 * slug, the address stayed /app, and a refresh then restored some
 * older draft instead of the sample. The snapshot rolls all of it
 * back; it is dropped once the new document is on screen.
 */
export interface PublishedDetachSnapshot {
  slug: string
  path: string | null
  title: string | null
  viewMode: boolean
  href: string
}

/** Snapshot of the context about to detach, or `null` when there is none. */
export function detachSnapshot(input: {
  slug: string | null
  path: string | null
  title: string | null
  viewMode: boolean
  href: string
}): PublishedDetachSnapshot | null {
  if (!input.slug) return null
  return { slug: input.slug, path: input.path, title: input.title, viewMode: input.viewMode, href: input.href }
}

/**
 * The address a rollback returns to: the exact pre-detach address
 * (view vs `?edit=1` included, so a refresh after a failed open
 * lands back on the published document in the same mode), rebuilt
 * from the snapshot when the remembered href no longer names it.
 */
export function restoredPublishedUrl(snapshot: PublishedDetachSnapshot): string {
  try {
    const url = new URL(snapshot.href)
    if (url.pathname === `/d/${snapshot.slug}` || url.pathname === `/d/${snapshot.slug}/`) return url.toString()
    url.pathname = `/d/${snapshot.slug}`
    url.search = snapshot.viewMode ? '' : '?edit=1'
    url.hash = ''
    return url.toString()
  } catch {
    return `/d/${snapshot.slug}${snapshot.viewMode ? '' : '?edit=1'}`
  }
}

/**
 * Whether the document about to be shown is the one already shown.
 * DocIds are per-workspace counters, so the sample's `d1` and the
 * first document opened after detaching can both be `d1`: comparing
 * docIds alone treated the user's file as the sample re-shown and
 * kept its canvas (dropdown intent, search edit, animated
 * selection), zoom and statuses. The workspace slug is part of the
 * identity; the same document re-shown in the same context (reload,
 * recovery) still counts as the same.
 */
export function isSameShownDocument(
  previous: { slug: string | null; docId: string } | null,
  next: { slug: string | null; docId: string },
): boolean {
  return previous !== null && previous.slug === next.slug && previous.docId === next.docId
}
