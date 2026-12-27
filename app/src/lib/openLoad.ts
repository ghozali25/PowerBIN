// Automatic data load when a document opens (leaf module: no backend imports).

/** The slice of a document summary the open-load decision needs. */
export interface OpenLoadSummary {
  format: string
  onOpen: string
  counts: { tables: number }
  modelStatus: { availability: string }
  cache?: unknown
}

/**
 * What to load automatically when a document opens, as Power BI Desktop
 * does: a PBIX/ABF shows the data saved in it, a PBIP its local cache, a
 * PBIT refreshes from its source. `null` = nothing to load (no local
 * model, no tables, or a PBIP with neither cache nor embedded data).
 *
 * The format decides for embedded files, not only the backend's
 * `onOpen`: a PBIX whose model came from a schema entry (not the ABF
 * archive) used to report `onOpen: 'none'`, so it opened on "No data"
 * and only a manual Refresh loaded it. A local PBIX with tables always
 * auto-loads; the refresh itself decodes the embedded data.
 */
export function openLoadSource(summary: OpenLoadSummary): 'cache' | 'query' | null {
  if (summary.modelStatus.availability !== 'local' || summary.counts.tables === 0) return null
  if (summary.onOpen === 'query') return 'query'
  if (summary.onOpen === 'embedded' || summary.onOpen === 'cache') return 'cache'
  if (summary.format === 'pbix' || summary.format === 'abf' || summary.format === 'powerPivot') return 'cache'
  if (summary.format === 'pbit') return 'query'
  if (summary.cache) return 'cache'
  return null
}

/**
 * Whether an automatic open-load still has to run. `loaded` is the
 * explicit status answer for this document (`null` = the status read
 * failed): unknown still loads, because a refresh of saved data is
 * idempotent while skipping it strands the page on "No data" until a
 * manual Refresh. A refresh already running (the previous document's)
 * queues instead of dropping the load.
 */
export function openLoadAction(
  summary: OpenLoadSummary,
  loaded: boolean | null,
  refreshing: boolean,
): 'load' | 'queue' | 'skip' {
  if (!openLoadSource(summary) || loaded === true) return 'skip'
  return refreshing ? 'queue' : 'load'
}

