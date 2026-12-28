// The Problems tab of the diagnostics panel (M10.11): the linter's findings on the document as
// edited. `doc.lint` runs after each edit, debounced (a burst of edits lints once) and as the
// `latest` request (a newer run cancels the older one); the backend lints off the UI thread.

import type { FindingOut } from './ops.gen.ts'

/** A lint finding as the panel shows it. */
export interface Problem {
  rule: string
  severity: 'error' | 'warning' | 'info'
  message: string
  suggestion: string | null
  /** The model or report object to select, when the finding names one. */
  objectId: number | null
  /** `file:line` of the finding, when it has one. */
  origin: string | null
}

const RANK: Record<Problem['severity'], number> = { error: 0, warning: 1, info: 2 }

function severityOf(s: string): Problem['severity'] {
  const lower = s.toLowerCase()
  return lower === 'error' || lower === 'warning' ? lower : 'info'
}

/**
 * The findings as problems: errors first, then warnings and notes, each
 * in the linter's order. Exact duplicates (same rule, severity, message,
 * origin and object — the linter can report one broken reference from
 * several checks) collapse to one problem, so the count is the number
 * of distinct problems to fix.
 */
export function toProblems(findings: FindingOut[]): Problem[] {
  const seen = new Set<string>()
  return findings
    .map((f, i) => {
      const origin = f.origin ? `${f.origin.path}${f.origin.line != null ? `:${f.origin.line}` : ''}` : null
      return {
        i,
        p: { rule: f.rule, severity: severityOf(f.severity), message: f.message, suggestion: f.suggestion ?? null, objectId: f.object ?? null, origin },
      }
    })
    .filter(({ p }) => {
      const key = [p.rule, p.severity, p.message, p.origin ?? '', p.objectId ?? ''].join('\0')
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .sort((a, b) => RANK[a.p.severity] - RANK[b.p.severity] || a.i - b.i)
    .map((x) => x.p)
}

/** The tab's label: "Problems (3)", or "Problems" with none. */
export function problemsLabel(problems: Problem[]): string {
  return problems.length > 0 ? `Problems (${problems.length})` : 'Problems'
}

/** "2 errors, 1 warning" (the counts that are not zero), or "No problems". */
export function problemsSummary(problems: Problem[]): string {
  const counts = { error: 0, warning: 0, info: 0 }
  for (const p of problems) counts[p.severity] += 1
  const parts: string[] = []
  if (counts.error > 0) parts.push(`${counts.error} ${counts.error === 1 ? 'error' : 'errors'}`)
  if (counts.warning > 0) parts.push(`${counts.warning} ${counts.warning === 1 ? 'warning' : 'warnings'}`)
  if (counts.info > 0) parts.push(`${counts.info} ${counts.info === 1 ? 'note' : 'notes'}`)
  return parts.length > 0 ? parts.join(', ') : 'No problems'
}

/** Runs `run` once `delay` ms after the last `schedule()`; `cancel()` drops a pending run. */
export function debounce(run: () => void, delay: number): { schedule: () => void; cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | null = null
  const cancel = () => {
    if (timer != null) clearTimeout(timer)
    timer = null
  }
  return {
    schedule() {
      cancel()
      timer = setTimeout(() => {
        timer = null
        run()
      }, delay)
    },
    cancel,
  }
}

/* ------------------------------------------------------------------ */
/* Visual fallback diagnostics (round 11): the linter only sees the    */
/* model, so a visual silently drawn as a fallback — non-geographic    */
/* categories as a ranked list, the geo island replaced by SVG, a      */
/* hatched no-data majority, an empty/stale card, truncated labels —   */
/* never reached Problems. Renderers report their fallback state here; */
/* App merges it with the lint findings, deduped.                      */
/* ------------------------------------------------------------------ */

export type VisualFallbackKind =
  | 'non-geo' | 'svg-fallback' | 'no-data-majority' | 'empty' | 'truncated-labels'

export interface VisualFallback {
  kind: VisualFallbackKind
  /** Visual title or chart name, as the user sees it. */
  visual: string
  chart: string
  /** Categories drawn / matched, when the kind counts them. */
  total?: number
  matched?: number
  /** World countries with no data / all world countries (hatch). */
  noData?: number
  worldTotal?: number
  /** Labels truncated at the current tile size. */
  truncated?: number
  detail?: string
}

const FALLBACK_RULE: Record<VisualFallbackKind, { rule: string; severity: Problem['severity'] }> = {
  'non-geo': { rule: 'VIS001', severity: 'warning' },
  'svg-fallback': { rule: 'VIS002', severity: 'info' },
  'no-data-majority': { rule: 'VIS003', severity: 'info' },
  'empty': { rule: 'VIS004', severity: 'warning' },
  'truncated-labels': { rule: 'VIS005', severity: 'info' },
}

/** One problem per fallback, actionable, counts from the real data.
 * A no-data majority under 90% of the world is normal sparse data
 * and stays silent; the rest always speak because the user picked a
 * map/chart and got something else. */
export function visualFallbackProblems(fallbacks: VisualFallback[]): Problem[] {
  const out: Problem[] = []
  for (const f of fallbacks) {
    const { rule, severity } = FALLBACK_RULE[f.kind]
    let message: string
    let suggestion: string
    switch (f.kind) {
      case 'non-geo':
        message = `"${f.visual}": categories are not geographic`
          + (f.total != null ? ` (${f.matched ?? 0} of ${f.total} matched a country or place)` : '')
          + ', so a ranked list is drawn instead of a map.'
        suggestion = 'Bind a country or city field to the category, or change the visual to a bar chart.'
        break
      case 'svg-fallback':
        message = `"${f.visual}": the map could not load${f.detail ? ` (${f.detail})` : ''}, so a simplified drawing is shown instead.`
        suggestion = 'Check the connection and refresh the visual; values and cross-filter still work.'
        break
      case 'no-data-majority': {
        const share = f.worldTotal ? (f.noData ?? 0) / f.worldTotal : 0
        if (share < 0.9) continue
        message = `"${f.visual}": only ${f.matched ?? 0} of ${f.worldTotal} countries have data; the rest are hatched as no data.`
        suggestion = 'That is expected for a few countries; check the category field if more should match.'
        break
      }
      case 'empty':
        message = `"${f.visual}": no values to draw${f.detail ? ` (${f.detail})` : ''}.`
        suggestion = 'Check filters and slicers, or refresh the data.'
        break
      case 'truncated-labels':
        message = `"${f.visual}": ${f.truncated ?? 0} of ${f.total ?? 0} category labels are truncated at this size.`
        suggestion = 'Make the visual wider, or shorten the category names.'
        break
    }
    out.push({ rule, severity, message, suggestion, objectId: null, origin: null })
  }
  return out
}

/** Lint + visual problems as one list: severity order, exact
 * duplicates collapsed (the island and the SVG host can both report
 * the same fallback for one visual). */
export function mergeProblems(lint: Problem[], visual: Problem[]): Problem[] {
  const seen = new Set<string>()
  return [...lint, ...visual]
    .filter((p) => {
      const key = [p.rule, p.severity, p.message].join('\0')
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .sort((a, b) => RANK[a.severity] - RANK[b.severity])
}

/* Registry: each mounted visual reports under its own key and clears
 * on unmount, so Problems tracks what is actually on screen. */
const visualRegistry = new Map<string, Problem[]>()
const visualListeners = new Set<() => void>()

function notifyVisualProblems(): void {
  for (const fn of visualListeners) fn()
}

export function reportVisualProblems(key: string, problems: Problem[]): void {
  const prev = visualRegistry.get(key)
  const same = prev != null && prev.length === problems.length
    && prev.every((p, i) => p.rule === problems[i].rule && p.message === problems[i].message)
  if (same) return
  if (problems.length) visualRegistry.set(key, problems)
  else visualRegistry.delete(key)
  notifyVisualProblems()
}

export function clearVisualProblems(key: string): void {
  if (visualRegistry.delete(key)) notifyVisualProblems()
}

export function visualProblemsSnapshot(): Problem[] {
  return [...visualRegistry.values()].flat()
}

export function subscribeVisualProblems(fn: () => void): () => void {
  visualListeners.add(fn)
  return () => { visualListeners.delete(fn) }
}
