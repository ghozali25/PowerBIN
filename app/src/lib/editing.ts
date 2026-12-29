// Pure helpers of the app's editing UI (formula bar, Properties pane, Quick Access Toolbar, File →
// Save / Save as): no backend calls, so they are unit-tested with `node --test`.

/**
 * The formula bar's text for an object: `Name = expression`, as Power BI Desktop shows it. A name
 * that would not parse back (contains `=`, starts with `[`, outer spaces) is bracketed.
 */
export function formulaText(name: string, expression: string): string {
  const shown = name.includes('=') || name.startsWith('[') || name.trim() !== name || /[\r\n]/.test(name) ? `[${name.replaceAll(']', ']]')}]` : name
  return `${shown} = ${expression.replace(/^\s*\n/, '')}`
}

export type ParsedFormula = { ok: true; name: string; expression: string } | { ok: false; error: string }

/** The name of a formula and the index of the `=` after it. */
export type ScannedName = { ok: true; name: string; eq: number } | { ok: false; error: string }

/**
 * Finds the name of `Name = expression`: up to the first `=`, or bracketed (`[Total = Sales] =`,
 * `]]` escapes `]`).
 */
export function scanFormulaName(text: string): ScannedName {
  const lead = text.length - text.trimStart().length
  if (text.startsWith('[', lead)) {
    let i = lead + 1
    while (i < text.length) {
      if (text[i] === ']') {
        if (text[i + 1] === ']') {
          i += 2
          continue
        }
        const after = text.slice(i + 1)
        const eq = i + 1 + (after.length - after.trimStart().length)
        if (text[eq] !== '=') return { ok: false, error: 'Write the formula as Name = expression.' }
        return { ok: true, name: text.slice(lead + 1, i).replaceAll(']]', ']'), eq }
      }
      i++
    }
    return { ok: false, error: 'The name’s “[” has no closing “]”.' }
  }
  const eq = text.indexOf('=')
  if (eq < 0) return { ok: false, error: 'Write the formula as Name = expression.' }
  return { ok: true, name: text.slice(0, eq).trim(), eq }
}

/**
 * Splits the formula bar's `Name = expression`. The name ends at the first `=`, or is bracketed
 * (`[Total = Sales] = …`, `]]` escapes `]`); the expression keeps its line breaks and indentation.
 */
export function parseFormula(text: string): ParsedFormula {
  const scanned = scanFormulaName(text)
  if (!scanned.ok) return scanned
  const { name, eq } = scanned
  if (!name.trim()) return { ok: false, error: 'The formula needs a name before “=”.' }
  // A bracketed name may span lines (formulaText brackets such names
  // so they round-trip); a bare one cannot be told from the expression.
  if (/[\r\n]/.test(name) && !text.trimStart().startsWith('[')) return { ok: false, error: 'The name before “=” must be on one line.' }
  const expression = text.slice(eq + 1).replace(/^[ \t]*(\r\n?|\n)?/, '').trimEnd()
  if (!expression.trim()) return { ok: false, error: 'The formula needs an expression after “=”.' }
  return { ok: true, name, expression }
}

/** Where the DAX expression of `Name = expression` starts (just after the `=`), or `null`. */
export function expressionStart(text: string): number | null {
  const scanned = scanFormulaName(text)
  return scanned.ok ? scanned.eq + 1 : null
}

/** The window title: the file name (`*` while there are unsaved edits) and the app name. */
export function windowTitle(fileName: string | null, dirty: boolean): string {
  return fileName ? `${dirty ? '*' : ''}${fileName} - PowerBIN` : 'PowerBIN'
}

/**
 * Whether File → Save writes the opened files in place: only a PBIP project (`doc.save`); any
 * other format is saved as a new PBIP project (`doc.saveAs`).
 */
export function canSaveInPlace(format: string | null | undefined): boolean {
  return format === 'pbip'
}

/** `doc.save`'s "use doc.saveAs" refusal: the document has to be saved as a new project. */
export function needsSaveAs(error: { kind: string; error: string }): boolean {
  return error.kind === 'unsupported' && error.error.includes('doc.saveAs')
}

/** `doc.saveAs`'s refusal of a non-empty folder (retried with `overwrite` after asking). */
export function folderNotEmpty(error: { kind: string; error: string }): boolean {
  return error.kind === 'io' && error.error.includes('is not empty')
}

/** Undo / redo availability as `doc.history` returns it. */
export interface HistoryState {
  revision?: number
  dirty: boolean
  canUndo: boolean
  canRedo: boolean
  undoLabel?: string | null
  redoLabel?: string | null
}

/** Quick Access Toolbar tooltips: `Undo Change measure 'Total' (Ctrl+Z)`. */
/**
 * Whether a `doc.history` answer may replace the shown one. History
 * reads race edits and each other (auto-save, after-edit and undo all
 * refresh it): an answer read before the latest edit carries the
 * previous undo/redo labels, and applying it after the fresh answer
 * left the buttons describing the step before last. Revisions only
 * move forward within a document, so an older answer is dropped; an
 * equal revision (save, persist) may still update `dirty`.
 */
export function acceptHistory(shown: HistoryState | null, next: HistoryState): boolean {
  if (!shown || shown.revision == null || next.revision == null) return true
  return next.revision >= shown.revision
}

/**
 * Sequencing for overlapping `doc.history` refreshes. Token order alone
 * (latest-started wins) left the undo/redo labels one step behind whenever
 * the newest refresh failed or was cancelled: the older refresh carrying
 * the fresh label had already been dropped for not being newest, and
 * nothing re-read until the next action. The gate holds an answer that
 * lands while a newer refresh is pending and releases it if that refresh
 * fails; the revision guard still drops answers older than the shown
 * state. Every token ends in exactly one `offer` or `fail`.
 */
export class HistoryGate<T extends HistoryState = HistoryState> {
  #seq = 0
  #pending = new Set<number>()
  #held: { token: number; state: T } | null = null

  /** Starts a refresh; returns its token. */
  next(): number {
    const token = ++this.#seq
    this.#pending.add(token)
    return token
  }

  #newerPending(token: number): boolean {
    for (const pending of this.#pending) if (pending > token) return true
    return false
  }

  /**
   * The refresh for `token` answered `next`: returns the state to show
   * now, or `null` when a newer refresh is still pending (the answer is
   * held as the fallback) or the revision guard drops it.
   */
  offer(token: number, shown: T | null, next: T): T | null {
    this.#pending.delete(token)
    if (!acceptHistory(shown, next)) {
      // A stale answer must not strand a fresher held one: release it
      // once nothing newer is pending.
      return this.#newerPending(token) ? null : this.#release(shown)
    }
    if (this.#newerPending(token)) {
      if (!this.#held || token > this.#held.token) this.#held = { token, state: next }
      return null
    }
    // Reads race each other, not just edits: the newest-started refresh
    // can snapshot the document before the edit the held answer already
    // saw. Revision decides, not start order: applying the lower
    // revision here repainted the previous undo label (and canUndo
    // false) over the fresh one until the next action.
    const held = this.#held
    this.#held = null
    if (
      held &&
      held.state.revision != null &&
      next.revision != null &&
      held.state.revision > next.revision &&
      acceptHistory(shown, held.state)
    )
      return held.state
    return next
  }

  #release(shown: T | null): T | null {
    const held = this.#held
    this.#held = null
    return held && acceptHistory(shown, held.state) ? held.state : null
  }

  /**
   * The refresh for `token` failed or was cancelled: returns the held
   * fallback answer to show, or `null` when a newer refresh is still
   * pending (it decides) or no held answer passes the revision guard.
   */
  fail(token: number, shown: T | null): T | null {
    this.#pending.delete(token)
    if (this.#newerPending(token)) return null
    return this.#release(shown)
  }
}

export function historyTitles(history: HistoryState | null, mac = false): { undo: string; redo: string } {
  const mod = mac ? '⌘' : 'Ctrl+'
  const undo = history?.canUndo ? `Undo ${history.undoLabel ?? 'the last edit'}` : 'Nothing to undo'
  const redo = history?.canRedo ? `Redo ${history.redoLabel ?? 'the last undone edit'}` : 'Nothing to redo'
  return { undo: `${undo} (${mod}Z)`, redo: `${redo} (${mac ? '⌘⇧Z' : 'Ctrl+Y'})` }
}

/** A text field, text area or editable element: its own Ctrl+Z / Ctrl+Y win over the document's. */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false
  const el = target as { tagName?: string; isContentEditable?: boolean; type?: string; readOnly?: boolean }
  if (el.isContentEditable) return true
  const tag = el.tagName?.toUpperCase()
  if (tag === 'TEXTAREA') return !el.readOnly
  if (tag !== 'INPUT') return false
  const type = (el.type ?? 'text').toLowerCase()
  return !el.readOnly && !['button', 'checkbox', 'radio', 'range', 'color', 'file', 'submit', 'reset', 'image'].includes(type)
}

export type EditShortcut = 'save' | 'saveAs' | 'undo' | 'redo'

/** The document shortcut of a key press: Ctrl+S, Ctrl+Shift+S, Ctrl+Z, Ctrl+Y / Ctrl+Shift+Z. */
export function editShortcut(event: { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean; target: EventTarget | null }): EditShortcut | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null
  const key = event.key.toLowerCase()
  if (key === 's') return event.shiftKey ? 'saveAs' : 'save'
  if (isEditableTarget(event.target)) return null
  if (key === 'z') return event.shiftKey ? 'redo' : 'undo'
  if (key === 'y' && !event.shiftKey) return 'redo'
  return null
}

/**
 * Alt+Q, which focuses the title bar search as in Desktop. Matched by the physical key too: on
 * macOS Option+Q types `œ`, so `key` alone never matches there.
 */
export function isSearchShortcut(event: { key: string; code?: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean }): boolean {
  return event.altKey && !event.ctrlKey && !event.metaKey && (event.key.toLowerCase() === 'q' || event.code === 'KeyQ')
}

/** Edited text of a Properties pane field: `undefined` when unchanged, `''` clears the value. */
export function changedValue(original: string | null | undefined, edited: string): string | undefined {
  const before = original ?? ''
  const after = edited.trim() === '' ? '' : edited
  return after === before ? undefined : after
}

/** One undoable step: a document edit (backend history) or a style
 * change (animated style metadata, kept outside the document). */
export interface UndoStep {
  kind: 'doc' | 'style'
  /** Label override for the step (Power Query apply, design pick). */
  label?: string
}

/**
 * The order the user made undoable steps in, across the two histories
 * that hold them. Style changes are not document commands, so without
 * this timeline Ctrl+Z after a design pick undid the previous document
 * edit instead, and the toolbar kept describing that edit. A new step
 * truncates the redo side, whichever history it belonged to; the
 * pointer only moves when a step actually undoes/redoes. An empty
 * timeline (fresh open, adopted document) falls back to the backend
 * history in the caller.
 */
export class UndoTimeline {
  #steps: UndoStep[] = []
  #at = 0

  push(step: UndoStep): void {
    this.#steps.length = this.#at
    this.#steps.push(step)
    this.#at++
  }

  peekUndo(): UndoStep | null {
    return this.#at > 0 ? this.#steps[this.#at - 1] : null
  }

  peekRedo(): UndoStep | null {
    return this.#at < this.#steps.length ? this.#steps[this.#at] : null
  }

  commitUndo(): void {
    if (this.#at > 0) this.#at--
  }

  commitRedo(): void {
    if (this.#at < this.#steps.length) this.#at++
  }

  get isEmpty(): boolean {
    return this.#steps.length === 0
  }

  clear(): void {
    this.#steps = []
    this.#at = 0
  }
}
