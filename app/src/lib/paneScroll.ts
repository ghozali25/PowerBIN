/** A scrollable element, structurally (for tests without a DOM). */
export interface ScrollableLike {
  scrollTop: number
  scrollLeft: number
  querySelectorAll?: (selector: string) => Iterable<ScrollableLike>
}

/**
 * Resets a pane's scroll (its content box and every scrollable
 * descendant, e.g. the Data tree) to the top. Pane components stay
 * mounted across documents, so without this the Visualizations
 * gallery stayed scrolled down from the previous document and its
 * icons were hidden above the fold in the next one.
 */
export function resetPaneScroll(root: ScrollableLike | null | undefined): void {
  if (!root) return
  root.scrollTop = 0
  root.scrollLeft = 0
  for (const el of root.querySelectorAll?.('*') ?? []) {
    if (el.scrollTop) el.scrollTop = 0
    if (el.scrollLeft) el.scrollLeft = 0
  }
}

/** Which identity a pane's scroll position belongs to. Page-scoped
 * panes (Filters, Selection, Performance) list the current page's
 * objects: keying their reset on the document alone carried the
 * scroll position across a page switch, so the new page's pane
 * opened mid-list (or blank past its shorter end). Report-scoped
 * panes (Bookmarks, Sync slicers) reset on a report switch but keep
 * their place across pages of the same report. Document panes
 * (Data, Visualizations gallery) keep their scroll across pages:
 * resetting the gallery on every page switch lost the user's place
 * in a list that did not change. Names, not ids: ids churn across
 * edit/undo of the same page and would reset on every edit. */
export type PaneScope = 'document' | 'report' | 'page'

export function paneResetKey(
  scope: PaneScope,
  docId: string | null,
  reportName: string | null,
  pageName: string | null,
): string | null {
  if (!docId) return null
  if (scope === 'page') return `${docId}\0${reportName ?? ''}\0${pageName ?? ''}`
  if (scope === 'report') return `${docId}\0${reportName ?? ''}`
  return docId
}
