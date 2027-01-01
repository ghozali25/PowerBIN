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
