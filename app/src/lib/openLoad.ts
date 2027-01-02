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


/** A table whose source query cannot run here (backend summary). */
export interface UnrunnableTable {
  name: string
  reason: string
}

/** The recovery note for a project whose rows are not in the project. */
export interface SourceRecoveryNote {
  /** `migrate`: rows exist in the local cache and can be stored in
   * the project. `missing`: no saved rows anywhere; the tables open
   * with 0 rows until the original file or source is brought back. */
  kind: 'migrate' | 'missing'
  tables: UnrunnableTable[]
  title: string
  body: string
}

const PROJECT_FORMATS = new Set(['pbip', 'semanticModelFolder', 'tmdlFolder', 'bim'])

/**
 * What to tell the user about a PBIP whose tables read a source that
 * cannot run here (an old project saved before loaded rows were
 * stored in it, behind `File.Contents`). With a local cache the rows
 * load from it and one explicit migration stores them in the project
 * (the source query is replaced, so it is never done silently on
 * save). Without a cache there are no saved rows: say that, name the
 * tables, and give the remedy instead of a silent 0 rows or a Refresh
 * that can only fail. `null` when every query can run here or the
 * format carries its data (PBIX) / is a template (PBIT).
 */
export function sourceRecoveryNote(summary: {
  format: string
  cache?: unknown
  unrunnableTables?: UnrunnableTable[] | null
}): SourceRecoveryNote | null {
  // One entry per table (model names are unique case-insensitively):
  // a duplicated name would be named twice and dismissed as a
  // different note than the same table listed once.
  const seen = new Set<string>()
  const tables = (summary.unrunnableTables ?? []).filter((t) => {
    const key = t.name.toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  if (tables.length === 0 || !PROJECT_FORMATS.has(summary.format)) return null
  const names = tables.map((t) => `'${t.name}'`).join(', ')
  // Every table's own reason: quoting only the first table's reason
  // for all of them hides why the others cannot run (a File.Contents
  // table next to a DirectQuery one needs a different remedy).
  const reasons =
    tables.length === 1
      ? `The source query cannot run here: ${tables[0].reason}`
      : `The source queries cannot run here: ${tables.map((t) => `'${t.name}': ${t.reason}`).join(' ')}`
  if (summary.cache) {
    return {
      kind: 'migrate',
      tables,
      title: `Rows for ${names} come only from the local data cache.`,
      body: `${reasons} A copy of this project without .pbi/cache.abf opens with 0 rows. Store the loaded rows in the project to keep them; that replaces the source query with a static table.`,
    }
  }
  return {
    kind: 'missing',
    tables,
    title: `No saved rows for ${names}: this project opens with 0 rows.`,
    body: `${reasons} The project has no local data cache (.pbi/cache.abf), so Refresh cannot load it. Open the original PBIX and use Save as project, or import the source file with Get data.`,
  }
}

/**
 * What a dismissal covers: this document (by path, so reopening it
 * stays dismissed) showing this exact note. Keying on the path alone
 * hid a changed remedy for good — dismiss the "rows in the cache,
 * store them" note, lose the cache, and the "no saved rows" note for
 * the same path never appeared; a newly unrunnable table was hidden
 * the same way. A different document, or the same document with a
 * different kind/table/reason, is a different key and shows again.
 */
export function recoveryDismissKey(path: string, note: SourceRecoveryNote): string {
  return JSON.stringify([path, note.kind, note.tables.map((t) => [t.name, t.reason])])
}

/** The recovery note to show, unless this exact note was dismissed. */
export function visibleRecoveryNote(
  summary: { path: string; format: string; cache?: unknown; unrunnableTables?: UnrunnableTable[] | null },
  dismissed: ReadonlySet<string>,
): SourceRecoveryNote | null {
  const note = sourceRecoveryNote(summary)
  return note && !dismissed.has(recoveryDismissKey(summary.path, note)) ? note : null
}

/**
 * Dismiss one document's note, keeping every other document's
 * dismissal: the single-slot version forgot document A as soon as
 * document B was dismissed, so A's banner came back on return.
 */
export function dismissRecoveryNote(
  dismissed: ReadonlySet<string>,
  path: string,
  note: SourceRecoveryNote,
): Set<string> {
  return new Set(dismissed).add(recoveryDismissKey(path, note))
}

/**
 * The project folder a migration save-as writes into: the `.pbip`
 * file's folder, or the parent of a `*.SemanticModel` folder. `null`
 * for a bare name or a file that is not a project entry.
 */
export function projectDirOf(summary: { format: string; path: string }): string | null {
  const path = summary.path.replace(/\\/g, '/').replace(/\/+$/, '')
  if (!path.includes('/')) return null
  if (/\.pbip$/i.test(path)) return path.slice(0, path.lastIndexOf('/')) || null
  if (/\.(semanticmodel|report)$/i.test(path)) return path.slice(0, path.lastIndexOf('/')) || null
  if (summary.format === 'tmdlFolder') return path
  return null
}
