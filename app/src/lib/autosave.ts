// Auto-save race guard: a pending debounce must never write edits the
// user just discarded (Open -> Don't save -> file chooser), and a write
// already in flight must settle before the discard prompt is offered.
export class AutosaveGate {
  private seq = 0
  private suppressed = new Set<string>()
  private inFlight: Promise<void> | null = null

  /** Token for a scheduled run; stale tokens must not write. */
  schedule(_docId: string | number, _revision: number): number {
    return ++this.seq
  }

  /** Invalidate every pending scheduled run (prompt opening). */
  cancelPending(): void {
    this.seq++
  }

  /** Don't save: suppress this exact revision until a new edit. */
  discard(docId: string | number, revision: number): void {
    this.suppressed.add(`${docId}:${revision}`)
    this.cancelPending()
  }

  /** A new edit re-arms auto-save for that document. */
  edited(docId: string | number): void {
    for (const k of [...this.suppressed]) if (k.startsWith(`${docId}:`)) this.suppressed.delete(k)
  }

  isSuppressed(docId: string | number, revision: number): boolean {
    return this.suppressed.has(`${docId}:${revision}`)
  }

  /** Track the running write so confirmDiscard can await it. */
  track(p: Promise<void>): Promise<void> {
    this.inFlight = p.finally(() => { if (this.inFlight === tracked) this.inFlight = null })
    const tracked = this.inFlight
    return tracked
  }

  async settle(): Promise<void> {
    if (this.inFlight) await this.inFlight.catch(() => {})
  }

  get busy(): boolean {
    return this.inFlight !== null
  }
}

/** Signature of the persistable reading state: slicer selections only.
 * The cross-filter is not saved with the file, so it must not mark the
 * reading state dirty or trigger an auto-save by itself. */
export function readingStateSignature(
  selections: Array<{ kind: string; visual: string; summary: string; values?: string[] }>,
): string {
  return selections
    .filter((s) => s.kind === 'slicer')
    .map((s) => `${s.visual}=${s.summary}|${(s.values ?? []).join(',')}`)
    .sort()
    .join('\n')
}

/**
 * Tracks whether the reading state (slicer selections, changed
 * filters) differs from what the file was last saved with, so a pure
 * selection change auto-saves too: before, only document edits
 * scheduled auto-save and its dirty check skipped a clean document,
 * so a selection made without any edit was lost on reload.
 */
export class ReadingStateTracker {
  private savedSignature: string | null = null
  private scheduledSignature: string | null = null
  private currentSignature = ''
  private dirty = false

  get isDirty(): boolean {
    return this.dirty
  }

  /** Signature of the newest observed reading state (capture before a write). */
  get signature(): string {
    return this.currentSignature
  }

  /** A render landed. Returns true when auto-save should be scheduled
   * (once per new signature, not on every scroll render). */
  observe(signature: string, isDefault: boolean): boolean {
    this.currentSignature = signature
    // The first render after an open is the state the file was saved
    // with, selected slicer included: treating a non-default saved
    // selection (South) as a fresh change scheduled an auto-save of a
    // state nobody changed, and that write raced the reader's next
    // click. A dashboard interaction marked dirty before any render
    // is a real change and keeps its dirty flag.
    if (this.savedSignature === null && !this.dirty) {
      this.savedSignature = signature
      this.scheduledSignature = signature
      return false
    }
    if (isDefault || signature === this.savedSignature) {
      this.savedSignature = signature
      this.dirty = false
      return false
    }
    this.dirty = true
    if (signature === this.scheduledSignature) return false
    this.scheduledSignature = signature
    return true
  }

  /** A selection changed outside the canvas renders (dashboard). */
  markDirty(): boolean {
    if (this.dirty) return false
    this.dirty = true
    return true
  }

  /**
   * The reading state was written to the file. `savedSignature` is the
   * signature captured when the write started: a selection made while
   * the write was in flight was not in it, so it stays dirty (and
   * re-arms scheduling) instead of being marked saved sight unseen.
   * Returns whether unsaved reading state remains.
   */
  markSaved(savedSignature?: string): boolean {
    const saved = savedSignature ?? this.currentSignature
    this.savedSignature = saved
    this.scheduledSignature = saved
    this.dirty = this.currentSignature !== saved
    if (this.dirty) this.scheduledSignature = null
    return this.dirty
  }

  reset(): void {
    this.savedSignature = null
    this.scheduledSignature = null
    this.currentSignature = ''
    this.dirty = false
  }
}

/**
 * Stable signature of a page's reader state (slicer selections, cross-filter
 * and effective filters). A slicer click does not dirty the document, so
 * auto-save keyed on document edits alone never persisted the selection and
 * a reload restored "All"; the app compares this signature against the
 * first render of the page (the saved state) and auto-saves on a change.
 */
export function selectionSignature(
  selections: Array<{ visual: string; kind: string; summary?: string; values?: string[] }>,
  effectiveFilters: unknown,
): string {
  const sorted = [...selections]
    .sort((a, b) => `${a.visual}|${a.kind}`.localeCompare(`${b.visual}|${b.kind}`))
    .map((s) => [s.visual, s.kind, s.summary ?? '', ...(s.values ?? [])])
  return JSON.stringify([sorted, effectiveFilters ?? null])
}

/**
 * What a reload must reopen after `summary` is shown, and whether the
 * remembered draft folder still belongs to it. The draft keys are one
 * global slot: they used to be written only by auto-save, so opening
 * document B after editing document A (or closing A) left A's draft
 * in the slot and a reload restored A, not the document on screen.
 * Showing a document now claims the slot for itself: a file-backed
 * document restores from its own path, a blank one restores nothing
 * until auto-save materialises its draft, and a draft folder from a
 * different document is dropped so the next auto-save cannot write
 * this document over the previous one's draft. Published dashboards
 * restore from their slug and never touch the slot.
 */
export function draftRestoreForShow(input: {
  isWeb: boolean
  publishedSlug: string | null
  path: string
  draftDir: string | null
}): { restorePath: string | null; clearDraftDir: boolean } | null {
  if (!input.isWeb || input.publishedSlug) return null
  const fileBacked = /[/\\]/.test(input.path)
  const inDraftDir =
    !!input.draftDir && input.path.startsWith(input.draftDir.replace(/[/\\]+$/, '') + '/')
  return {
    restorePath: fileBacked ? input.path : null,
    clearDraftDir: !!input.draftDir && !inDraftDir,
  }
}
