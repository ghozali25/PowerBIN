import { cleanFileName } from './format.ts'

/** One File → Recent entry (web, per-browser). */
export interface RecentEntry {
  path: string
  fileName: string
  exists: boolean
  openedAtMs: number
}

/**
 * Identity of a recent file on the web. An upload lands under a fresh
 * timestamped storage path (`<millis>-FMCG.pbix`), so deduping uploads
 * by path kept one Recent row per upload of the same file — identical
 * rows, since the stamp is cleaned from the display name; uploads are
 * the cleaned name. Every other path is itself: two auto-saved drafts
 * are both `Untitled.pbip` in different draft folders, and deduping by
 * name collapsed them into one row, so the older draft could never be
 * reopened from Recent (and removing one removed both).
 */
export function recentIdentity(pathOrName: string): string {
  const base = pathOrName.split(/[\\/]/).pop() ?? pathOrName
  if (/^\d{10,}-/.test(base)) return cleanFileName(pathOrName).toLowerCase()
  return `path:${pathOrName.replaceAll('\\', '/').toLowerCase()}`
}

/** Newest-first list with duplicate identities collapsed to the newest. */
export function dedupeRecent(list: readonly RecentEntry[]): RecentEntry[] {
  const seen = new Set<string>()
  return list.filter((r) => {
    const id = recentIdentity(r.path)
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
      ...cleaned.filter((r) => recentIdentity(r.path) !== id),
    ].slice(0, 20)
  }
  if (command === 'removeRecentFile') {
    if (!path) return []
    const id = recentIdentity(path)
    return cleaned.filter((r) => recentIdentity(r.path) !== id)
  }
  return cleaned
}
