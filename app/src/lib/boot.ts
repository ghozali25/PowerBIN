// First paint after a page reload (leaf module: no backend imports).
//
// The document the user was on is restored asynchronously (the backend
// workspace, a startup path, or the saved draft), but the shell mounts
// synchronously with no document. Painting the welcome card in that
// gap flashed "Open a Power BI file" on every reload before the
// restored document replaced it. The centre surface is therefore
// 'restoring' from the first frame until the restore decision has
// landed; only a restore that found nothing may show the welcome card.

/** What the centre of the shell shows before/without a document. */
export type CentreSurface = 'restoring' | 'welcome' | 'document'

/**
 * The centre surface for the current state. A shown document always
 * wins (a restore finishing late must not blank it), and the welcome
 * card is reachable only once restoring has finished with no document:
 * closing a document later is not a restore, so it lands on welcome
 * at once.
 */
export function centreSurface(hasDocument: boolean, restoring: boolean): CentreSurface {
  if (hasDocument) return 'document'
  return restoring ? 'restoring' : 'welcome'
}

/** Heading of the restoring card; matches the boot skeleton in
 * index.html so the skeleton-to-app swap paints the same words. */
export function restoreHeading(publishedSlug: string | null): string {
  return publishedSlug ? 'Loading dashboard…' : 'Loading PowerBIN…'
}
