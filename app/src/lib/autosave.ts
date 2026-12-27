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

  /** A render landed. Returns true when auto-save should be scheduled
   * (once per new signature, not on every scroll render). */
  observe(signature: string, isDefault: boolean): boolean {
    this.currentSignature = signature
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

  /** The reading state was written to the file. */
  markSaved(): void {
    this.savedSignature = this.currentSignature
    this.scheduledSignature = this.currentSignature
    this.dirty = false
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
