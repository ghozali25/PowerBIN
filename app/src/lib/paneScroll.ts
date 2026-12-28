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
