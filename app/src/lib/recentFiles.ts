import { cleanFileName } from './format.ts'

/** One File → Recent entry (web, per-browser). */
export interface RecentEntry {
  path: string
  fileName: string
  exists: boolean
  openedAtMs: number
}

/**
 * Identity of a recent file on the web: the name the person gave it.
 * Every upload lands under a fresh timestamped storage path
 * (`<millis>-FMCG.pbix`), so deduping by path kept one Recent row per
 * upload of the same file — identical rows, since the stamp is cleaned
 * from the display name. The cleaned name is what the list shows, so
 * it is what makes two entries the same entry.
 */
export function recentIdentity(pathOrName: string): string {
  return cleanFileName(pathOrName).toLowerCase()
}

/** Newest-first list with duplicate identities collapsed to the newest. */
export function dedupeRecent(list: readonly RecentEntry[]): RecentEntry[] {
  const seen = new Set<string>()
  return list.filter((r) => {
    const id = recentIdentity(r.fileName || r.path)
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
}

/**
 * Apply one web Recent command to a stored list: reading collapses
 * duplicates stored before identity dedupe existed, adding moves the
 * file to the top as its only entry, removing removes every entry of
 * that identity (a surviving duplicate would resurrect the row).
 */
export function applyWebRecent(
  list: readonly RecentEntry[],
  command: string,
  path: string | null,
  now: number,
): RecentEntry[] {
  const cleaned = dedupeRecent(
    list.map((r) => ({ ...r, fileName: cleanFileName(r.fileName || r.path) })),
  )
  if (command === 'addRecentFile' && path) {
    const id = recentIdentity(path)
    return [
      { path, fileName: cleanFileName(path), exists: true, openedAtMs: now },
      ...cleaned.filter((r) => recentIdentity(r.fileName || r.path) !== id),
    ].slice(0, 20)
  }
  if (command === 'removeRecentFile') {
    if (!path) return []
    const id = recentIdentity(path)
    return cleaned.filter((r) => recentIdentity(r.fileName || r.path) !== id)
  }
  return cleaned
}
