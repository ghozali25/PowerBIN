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
