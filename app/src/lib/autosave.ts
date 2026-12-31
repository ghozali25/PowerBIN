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
  selections: Array<{ kind: string; visual: string; summary: string; values?: string[]; inverted?: boolean }>,
): string {
  return selections
    .filter((s) => s.kind === 'slicer')
    .map((s) => `${s.visual}=${s.inverted ? 'not:' : ''}${s.summary}|${(s.values ?? []).join(',')}`)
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
    // click. `isDefault` is the backend's word for that (state equals
    // the saved initial state, saved selection included), so only a
    // default first render may become the baseline. A non-default
    // first render means the reader already changed something before
    // this page was ever observed (a range set in the dashboard
    // surface, a render dropped by the load gate): baselining it
    // marked the change saved sight unseen and a reload lost it —
    // the range-slicer variant of the categorical bug. A dashboard
    // interaction marked dirty before any render likewise keeps its
    // dirty flag.
    if (entry.saved === null && !entry.dirty && isDefault) {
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

  /**
   * A selection changed outside the canvas renders (dashboard).
   * `signature` identifies this change (a counter is enough): without
   * it, a second change made while the first auto-save was still in
   * flight neither scheduled another save nor survived `markSaved` —
   * the write that started before it marked the page saved and the
   * newer range/list selection vanished on reload. With a signature,
   * each change is a new current state: it schedules, and a write
   * whose snapshot predates it leaves the page dirty.
   */
  markDirty(pageKey = '', signature?: string): boolean {
    const entry = this.page(pageKey)
    if (signature === undefined) {
      if (entry.dirty) return false
      entry.dirty = true
      return true
    }
    entry.current = signature
    entry.dirty = true
    if (signature === entry.scheduled) return false
    entry.scheduled = signature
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
    let failure: unknown = null
    try {
      let next: (() => Promise<void>) | null = task
      while (next) {
        const current = next
        next = null
        try {
          await current()
        } catch (e) {
          // A failed write must not drop the queued trailing run: the
          // selection/edit that queued behind it still needs saving.
          failure ??= e
        }
        next = this.queuedTask
        this.queuedTask = null
      }
    } finally {
      this.running = false
      this.queuedTask = null
    }
    if (failure !== null) throw failure
    return 'ran'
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
  selections: Array<{ visual: string; kind: string; summary?: string; values?: string[]; inverted?: boolean }>,
  effectiveFilters: unknown,
): string {
  const sorted = [...selections]
    .sort((a, b) => `${a.visual}|${a.kind}`.localeCompare(`${b.visual}|${b.kind}`))
    .map((s) => [s.visual, s.kind, s.inverted ? 'not' : '', s.summary ?? '', ...(s.values ?? [])])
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
  const draftBase = input.draftDir?.replace(/[/\\]+$/, '')
  const inDraftDir =
    !!draftBase && (input.path.startsWith(draftBase + '/') || input.path.startsWith(draftBase + '\\'))
  return {
    restorePath: fileBacked ? input.path : null,
    clearDraftDir: !!input.draftDir && !inDraftDir,
  }
}

/* ------------------------------------------------------------------ */
/* Per-document draft slots (round 13): the draft keys used to be one  */
/* global slot — one draft folder, one restore path — shared by every */
/* document. An Excel import auto-saved into that folder; opening a   */
/* PBIX then claimed the slot, and a PBIX that needed converting     */
/* (bare path, no in-place save) auto-saved INTO the Excel draft     */
/* folder, overwriting its project. Reload then restored whichever   */
/* document wrote last, or a folder whose files were a mix. Each     */
/* document now owns a slot keyed by its identity; the legacy keys   */
/* remain only as a pointer to the document on screen.               */
/* ------------------------------------------------------------------ */

/** One document's server draft: where it reopens from, and the folder
 * a converting auto-save writes its PBIP project into. */
export interface DraftSlot {
  path: string | null
  dir: string | null
}

export type DraftRegistry = Record<string, DraftSlot>

/**
 * A token minted once per page load, part of every bare-name
 * document's identity (see `documentIdentity`). Random, never stored:
 * its whole job is to differ from the token of every earlier load.
 */
export function newDraftSessionToken(): string {
  const uuid = globalThis.crypto?.randomUUID?.()
  if (uuid) return uuid
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`
}

/**
 * The identity a draft slot is keyed by: the published slug, else the
 * file path of a file-backed document, else the session document id
 * scoped by the page-load token. A bare name (`Untitled`, an upload's
 * file name) is shared by every such document, so it must never key a
 * slot — and neither may the bare docId: backend docIds are a
 * per-process counter (`d1`, `d2`, …) that resets on every server
 * restart/deploy, while the registry persists in localStorage, so the
 * first blank report after a restart inherited the previous blank's
 * slot — reload reopened its 3-page draft, and the converting
 * auto-save wrote the new project into its folder, merging the old
 * page folders back in after `pageOrder`. The token makes a session
 * identity unique to this page load; a materialised draft reopens by
 * its path identity, which needs no token. Without a token the legacy
 * form is kept, so pre-token slots stay readable.
 */
export function documentIdentity(input: {
  publishedSlug: string | null
  path: string
  docId: string | number
  sessionToken?: string | null
}): string {
  if (input.publishedSlug) return `slug:${input.publishedSlug}`
  if (/[/\\]/.test(input.path)) return `path:${input.path}`
  return input.sessionToken
    ? `session:${input.sessionToken}:${input.docId}`
    : `session:${input.docId}`
}

/** The stored registry, or an empty one when absent/corrupt. Entries
 * that are not `{path, dir}` string-or-null slots are dropped. */
export function parseDraftRegistry(json: string | null): DraftRegistry {
  if (!json) return {}
  try {
    const parsed = JSON.parse(json) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const out: DraftRegistry = {}
    for (const [identity, slot] of Object.entries(parsed as Record<string, unknown>)) {
      if (!slot || typeof slot !== 'object') continue
      const { path, dir } = slot as Record<string, unknown>
      out[identity] = {
        path: typeof path === 'string' && path ? path : null,
        dir: typeof dir === 'string' && dir ? dir : null,
      }
    }
    return out
  } catch {
    return {}
  }
}

/** The registry with `identity`'s slot replaced (moved to the end, so
 * the cap drops the least recently shown documents first). */
export function upsertDraftSlot(
  registry: DraftRegistry,
  identity: string,
  slot: DraftSlot,
  cap = 20,
): DraftRegistry {
  const next: DraftRegistry = {}
  for (const [key, value] of Object.entries(registry)) if (key !== identity) next[key] = value
  next[identity] = slot
  const keys = Object.keys(next)
  for (const key of keys.slice(0, Math.max(0, keys.length - cap))) delete next[key]
  return next
}

/**
 * The slot of the document being shown: by identity, else by restore
 * path — a blank/Excel document materialises into a draft PBIP, so on
 * reload its identity is the draft path while its slot was written
 * under the session identity; the path still finds it.
 */
export function draftSlotForDocument(
  registry: DraftRegistry,
  identity: string,
  path: string,
): DraftSlot | null {
  if (registry[identity]) return registry[identity]
  // Only a real path may match by path: a bare name (`Untitled`) is
  // shared by every blank report, so matching on it handed a new
  // blank another document's slot.
  if (path && /[/\\]/.test(path)) {
    for (const slot of Object.values(registry)) if (slot.path === path) return slot
  }
  return null
}

/**
 * The draft folder a converting auto-save may reuse, or `null` to
 * allocate a fresh one. Reuse is only ever the document's own folder:
 * its slot's, the legacy folder when the legacy owner is this
 * document, or the legacy folder the document's own path already
 * lives in. Another document's folder is never written into — that
 * overwrite is what clobbered the Excel draft with a PBIX project.
 */
export function reusableDraftDir(input: {
  identity: string
  path: string
  slot: DraftSlot | null
  legacyDir: string | null
  legacyOwner: string | null
}): string | null {
  if (input.slot?.dir) return input.slot.dir
  if (!input.legacyDir) return null
  if (input.legacyOwner === input.identity) return input.legacyDir
  const dir = input.legacyDir.replace(/[/\\]+$/, '')
  if (input.path.startsWith(dir + '/') || input.path.startsWith(dir + '\\')) return input.legacyDir
  return null
}

/**
 * What a reload reopens: the last shown document's own slot. When a
 * last identity is recorded but its slot has no path and no folder
 * (a blank document never auto-saved, a closed document), nothing
 * reopens — falling back to the legacy pointer would resurrect
 * whichever document wrote that shared slot before it. The legacy
 * path is only for browsers that predate the registry.
 *
 * A slot with a folder but no path is a bare-name document (an Excel
 * import into a blank report) whose converting auto-save allocated
 * its draft folder but had not finished — or whose response was lost
 * to the reload itself — when the page went away: the path is only
 * written after `saveAs` answers, so keying the restore on it alone
 * reopened a blank/welcome screen over a draft that was already on
 * disk. The folder is that document's own (never another's: slots
 * are per identity), and the backend opens a PBIP project folder, so
 * the restore falls back to it. An explicit blank has neither path
 * nor folder and still reopens nothing.
 */
export function restorePathForBoot(input: {
  registry: DraftRegistry
  lastIdentity: string | null
  legacyPath: string | null
}): string | null {
  if (input.lastIdentity) {
    const slot = input.registry[input.lastIdentity]
    return slot?.path ?? slot?.dir ?? null
  }
  return input.legacyPath
}

/**
 * Which document a reload reopens: this tab's own last-shown identity
 * (sessionStorage, which survives a reload of the same tab) wins over
 * the browser-wide pointer (localStorage). The registry and the
 * browser-wide pointer are shared by every tab, so a blank report or
 * another document shown in a second tab/load claimed the pointer
 * and reloading the Excel/PBIX tab reopened that blank/other
 * document instead of its own. A fresh tab has no tab identity yet
 * and falls back to the browser-wide pointer, as before.
 */
export function lastIdentityForBoot(
  tabIdentity: string | null,
  storedIdentity: string | null,
): string | null {
  return tabIdentity ?? storedIdentity
}

/**
 * The slot a document claims when it is shown: a file-backed document
 * (an opened PBIX, a materialised draft) restores from its own path;
 * a bare-name document (blank, Excel import before its first
 * auto-save) keeps whatever its slot already materialised, so
 * re-showing it never erases its draft path/folder, and a fresh blank
 * claims an empty slot that reopens nothing.
 */
export function slotForShow(path: string, slot: DraftSlot | null): DraftSlot {
  const fileBacked = /[/\\]/.test(path)
  return {
    path: fileBacked ? path : (slot?.path ?? null),
    dir: slot?.dir ?? null,
  }
}

/**
 * The single registry request that writes the document on page hide.
 * The normal auto-save is a chain (dirty check → persist slicer state
 * → save/saveAs); started from `pagehide`, the browser kills the page
 * before the later requests are even sent, so an Excel import/chart
 * edited inside the debounce was gone after reload although a flush
 * "ran". One `sendBeacon` request survives unload: the document edits
 * are already in the backend session, so `doc.save` (file-backed
 * PBIP/PBIX) or `doc.saveAs` into the document's own draft folder
 * writes them whole. Slicer-state persist is the only step skipped.
 * `null` when there is nowhere to write yet (a bare-name document
 * whose draft folder was never allocated).
 */
export function flushSaveRequest(input: {
  docId: string
  format: string
  path: string
  draftDir: string | null
}): { id: string; params: Record<string, unknown> } | null {
  const fileBacked = /[/\\]/.test(input.path)
  if (fileBacked && (input.format === 'pbip' || input.format === 'pbix'))
    return { id: 'doc.save', params: { docId: input.docId, overwrite: true } }
  if (input.draftDir)
    return {
      id: 'doc.saveAs',
      params: { docId: input.docId, outDir: input.draftDir, overwrite: true },
    }
  return null
}

/**
 * The title-bar save state. It used to read only `saving` /
 * `saveError` / `savedAt`, so an edit sitting in the auto-save
 * debounce (or made after the last write) still showed
 * "Saved 14:02" / "Auto-save on" — the one indicator whose job is
 * to say whether work is safe claimed it was. Unsaved work wins
 * over the last saved time; a failed write wins over both (the
 * edits are still unsaved, and the reason is in the status bar).
 */
export function saveStateLabel(input: {
  isSample: boolean
  saving: boolean
  saveError: string
  savedAt: string
  dirty: boolean
  pending: boolean
  /** The last write persisted the report edits but could not hold the
   * model edits (a PBIX write-back): not a failure, and not saved. */
  partial?: boolean
}): string {
  if (input.isSample) return 'Sample · read-only'
  if (input.saving) return 'Saving…'
  if (input.partial && input.dirty) return 'Report saved · model edits unsaved'
  if (input.saveError) return 'Auto-save failed'
  if (input.dirty) return input.pending ? 'Auto-save pending…' : 'Unsaved changes'
  if (input.savedAt) return `Saved ${input.savedAt}`
  return 'Auto-save on'
}

/**
 * The document title on screen: the published registry title, else
 * a title renamed before publishing, else the file name. The
 * pre-publish rename used to be dropped on the floor — the toast
 * promised it "will be used when you publish" while nothing stored
 * it, the title bar kept the file name, and Publish asked again
 * from the file name.
 */
export function documentTitle(input: {
  publishedTitle: string | null
  pendingTitle: string | null
  fileName: string | null
}): string | null {
  return input.publishedTitle ?? input.pendingTitle ?? input.fileName
}

/** Renamed-but-unpublished document titles, by document identity. */
export type TitleRegistry = Record<string, string>

/** The stored title registry, or an empty one when absent/corrupt. */
export function parseTitleRegistry(json: string | null): TitleRegistry {
  if (!json) return {}
  try {
    const parsed = JSON.parse(json) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const out: TitleRegistry = {}
    for (const [identity, title] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof title === 'string' && title.trim()) out[identity] = title
    }
    return out
  } catch {
    return {}
  }
}

/**
 * The renamed title saved for a document, by any of its identities
 * (session identity before its draft materialises, draft path after).
 * The title used to live only in memory: renaming an Untitled draft
 * and reloading brought "Untitled" back, although the draft itself
 * reopened with every other edit.
 */
export function titleForDocument(
  registry: TitleRegistry,
  identities: readonly (string | null | undefined)[],
): string | null {
  for (const identity of identities) {
    if (identity && registry[identity]) return registry[identity]
  }
  return null
}

/** The registry with `title` saved under every identity (capped). */
export function withDocumentTitle(
  registry: TitleRegistry,
  identities: readonly (string | null | undefined)[],
  title: string,
  cap = 20,
): TitleRegistry {
  const next: TitleRegistry = { ...registry }
  for (const identity of identities) if (identity) next[identity] = title
  const keys = Object.keys(next)
  for (const key of keys.slice(0, Math.max(0, keys.length - cap))) delete next[key]
  return next
}

/**
 * The warning of a partial save (report edits written, model edits a
 * PBIX cannot hold left unsaved), or `null` when the save wrote
 * everything. The save result's `warnings` is the backend's word for
 * it; older results without the field wrote everything they claimed.
 */
export function partialSaveWarning(
  result: { warnings?: string[] } | null | undefined,
): string | null {
  const warning = result?.warnings?.find((w) => w.trim())
  return warning ? warning.trim() : null
}

/**
 * Whether leaving the page now would lose edits no auto-save could
 * write (a failed or partial save with the document still dirty):
 * the one case the page-hide beacon cannot rescue, so the browser
 * must ask before the reload instead of losing the edits silently.
 * A merely pending auto-save does not warn: the beacon flushes it.
 */
export function warnBeforeUnload(input: {
  isWeb: boolean
  viewMode: boolean
  isSample: boolean
  dirty: boolean
  saveError: string
}): boolean {
  return input.isWeb && !input.viewMode && !input.isSample && input.dirty && !!input.saveError
}
