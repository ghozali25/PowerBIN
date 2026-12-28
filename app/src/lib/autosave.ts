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
  // One entry per page (report\0page): a single global signature let
  // navigating back to a default page mark the whole reading state
  // clean, cancelling a slicer selection made on another page whose
  // auto-save debounce had not fired yet — reload restored All.
  private pages = new Map<
    string,
    { saved: string | null; scheduled: string | null; current: string; dirty: boolean }
  >()

  private page(key: string) {
    let entry = this.pages.get(key)
    if (!entry) {
      entry = { saved: null, scheduled: null, current: '', dirty: false }
      this.pages.set(key, entry)
    }
    return entry
  }

  get isDirty(): boolean {
    return [...this.pages.values()].some((e) => e.dirty)
  }

  /** Encoded snapshot of every page's newest signature (capture before a write). */
  get signature(): string {
    return JSON.stringify(
      [...this.pages.entries()].map(([k, e]) => [k, e.current]).sort((a, b) => a[0].localeCompare(b[0])),
    )
  }

  /** A render landed. Returns true when auto-save should be scheduled
   * (once per new signature, not on every scroll render). */
  observe(signature: string, isDefault: boolean, pageKey = ''): boolean {
    const entry = this.page(pageKey)
    entry.current = signature
    // The first render after an open is the state the file was saved
    // with, selected slicer included: treating a non-default saved
    // selection (South) as a fresh change scheduled an auto-save of a
    // state nobody changed, and that write raced the reader's next
    // click. A dashboard interaction marked dirty before any render
    // is a real change and keeps its dirty flag.
    if (entry.saved === null && !entry.dirty) {
      entry.saved = signature
      entry.scheduled = signature
      return false
    }
    if (isDefault || signature === entry.saved) {
      entry.saved = signature
      entry.dirty = false
      return false
    }
    entry.dirty = true
    if (signature === entry.scheduled) return false
    entry.scheduled = signature
    return true
  }

  /** A selection changed outside the canvas renders (dashboard). */
  markDirty(pageKey = ''): boolean {
    const entry = this.page(pageKey)
    if (entry.dirty) return false
    entry.dirty = true
    return true
  }

  /**
   * The reading state was written to the file. `savedSignature` is the
   * snapshot captured when the write started: a selection made while
   * the write was in flight was not in it, so its page stays dirty
   * (and re-arms scheduling) instead of being marked saved sight
   * unseen. Returns whether unsaved reading state remains.
   */
  markSaved(savedSignature?: string): boolean {
    let snapshot: Array<[string, string]> | null = null
    if (savedSignature !== undefined) {
      try {
        const parsed = JSON.parse(savedSignature) as unknown
        if (Array.isArray(parsed)) snapshot = parsed as Array<[string, string]>
      } catch {
        snapshot = null
      }
    }
    if (snapshot === null) {
      // No snapshot (or a legacy raw signature): the current state of
      // every page is what was written.
      for (const entry of this.pages.values()) {
        entry.saved = entry.current
        entry.scheduled = entry.current
        entry.dirty = false
      }
      return false
    }
    for (const [key, sig] of snapshot) {
      const entry = this.page(key)
      entry.saved = sig
      entry.scheduled = sig
      entry.dirty = entry.current !== sig
      if (entry.dirty) entry.scheduled = null
    }
    return this.isDirty
  }

  reset(): void {
    this.pages.clear()
  }
}

/**
 * Runs an auto-save task, queueing one trailing run when a request
 * arrives while a write is in flight. The old guard (`if (saving)
 * return`) dropped that request outright: a slicer click during a
 * multi-second PBIX write, whose debounce fired mid-write, was never
 * saved until the next edit — a reload in between lost it.
 */
export class TrailingRunner {
  private running = false
  private queuedTask: (() => Promise<void>) | null = null

  get busy(): boolean {
    return this.running
  }

  /** Runs `task` now, or queues it as the single trailing run. */
  async run(task: () => Promise<void>): Promise<'ran' | 'queued'> {
    if (this.running) {
      this.queuedTask = task
      return 'queued'
    }
    this.running = true
    try {
      let next: (() => Promise<void>) | null = task
      while (next) {
        const current = next
        next = null
        await current()
        next = this.queuedTask
        this.queuedTask = null
      }
      return 'ran'
    } finally {
      this.running = false
      this.queuedTask = null
    }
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
