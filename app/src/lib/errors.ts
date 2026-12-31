import { cleanFileName } from './format.ts'

const UNIX_ROOTS = 'home|Users|srv|var|etc|opt|tmp|mnt|Volumes|root|private|data|workspace|usr/local'
const FILE_EXT = 'csv|tsv|xlsx|xlsm|xls|pbix|pbip|pbit|json|txt|parquet|xml|zip|pdf|md|tmdl|bim|pq|m|db|sqlite'

/** Whether a quoted M/DAX/TMDL string is a local filesystem path
 * (drive, UNC, home, known Unix root, parent-relative, or a
 * multi-segment Windows-relative path). URLs, blob names
 * (`sales/orders.csv`), plain file names and ordinary text with a
 * slash (`East/West`) are not local paths and stay readable. */
function isLocalPath(value: string): boolean {
  const v = value.trim()
  if (/^[A-Za-z]:[\\/]/.test(v)) return true
  if (/^\\\\/.test(v)) return true
  if (/^(?:~|\$HOME|\$\{HOME\}|%[A-Za-z_][A-Za-z0-9_]*%)[\\/]/.test(v)) return true
  if (/^(?:\.\.[\\/])+/.test(v)) return true
  if (new RegExp(`^/(?:${UNIX_ROOTS})/`).test(v)) return true
  // Absolute Unix path to a file outside the known roots
  // (`/exports/2026/sales.csv`); a bare `/api/v1` route has no file
  // extension and is left alone.
  if (new RegExp(`^/[^/\\s]+(?:/[^/\\s]+)+\\.(?:${FILE_EXT})$`, 'i').test(v)) return true
  // Windows-relative with at least two separators (`data\2026\sales.csv`).
  if (/^[^\\/:*?"<>|]+\\[^\\]+\\/.test(v)) return true
  return false
}

function redactedPath(value: string): string {
  const sep = value.includes('\\') ? '\\' : '/'
  return `…${sep}${cleanFileName(value.trim().replace(/[\\/]+$/, ''))}`
}

/**
 * Display-only redaction of local filesystem paths in code and
 * messages: `Csv.Document(File.Contents("C:\Users\king\Docs\sales.csv"))`
 * reads as `Csv.Document(File.Contents("…\sales.csv"))`. The file
 * name stays (it identifies the source); the folders, user name,
 * server/share and upload stamp do not. This never mutates the
 * stored M: execution (`m.preview`, Refresh), copy and export keep
 * the original text, so a redacted display cannot break a query.
 * URLs (blob/Web sources) and relative blob names are untouched.
 */
export function redactLocalPathsForDisplay(text: string): string {
  // Quoted strings first: the whole literal is the path, spaces and
  // all (`"C:\Users\Ahmad Ghozali\My Documents\Q1 sales.csv"`).
  let out = text.replace(/"([^"\n]*(?:""[^"\n]*)*)"/g, (whole, inner: string) =>
    isLocalPath(inner) ? `"${redactedPath(inner)}"` : whole,
  )
  out = out.replace(/'([^'\n]+)'/g, (whole, inner: string) =>
    isLocalPath(inner) ? `'${redactedPath(inner)}'` : whole,
  )
  // Unquoted paths (M comments, error text): extension-aware so a
  // path with spaces is taken whole up to its file name.
  const ext = `(?:${FILE_EXT})`
  out = out.replace(
    new RegExp(`(?<![\\w/\\\\])(?:[A-Za-z]:\\\\|\\\\\\\\[^\\\\\\s"'<>|]+\\\\|%[A-Za-z_][A-Za-z0-9_]*%\\\\|~\\\\|(?:\\.\\.)+\\\\|/(?:${UNIX_ROOTS})/)[^\\n"'<>|]*?\\.${ext}\\b`, 'gi'),
    (m) => redactedPath(m),
  )
  // A Web/blob source URL is not a local path and stays readable,
  // but a credential in its query (`?sig=…`, SAS) is not display text.
  out = out.replace(
    /([?&](?:sig|signature|token|access_token|key|api_key|password|secret|auth|sas)=)[^&\s"']+/gi,
    '$1…',
  )
  // Unquoted folder paths without a file extension (Folder.Files
  // comments, `C:\Users\king\data`): segment-wise, no spaces.
  out = out.replace(
    new RegExp(`(?<![\\w/\\\\])(?:[A-Za-z]:\\\\(?:[^\\\\\\s"'<>|]+\\\\)+[^\\\\\\s"'<>|]+|\\\\\\\\[^\\\\\\s"'<>|]+(?:\\\\[^\\\\\\s"'<>|]+)+|/(?:${UNIX_ROOTS})(?:/[^/\\s"'<>|]+)+)`, 'g'),
    (m) => redactedPath(m),
  )
  return out
}

/**
 * Never show a server filesystem path, an internal storage name or the
 * internal engine/command names in the UI. Paths collapse to the clean
 * file name (`/srv/uploads/1735689600000-FMCG.pbix` -> `FMCG.pbix`);
 * registry tokens (`doc.saveAs`), autosave temp files and the
 * `Internal error:` / `cannot save:` plumbing prefixes are dropped.
 */
export function sanitizeMessage(message: string): string {
  // URLs are source identifiers, not local paths: hold them aside so
  // the path stripping below cannot mangle `https://host/container`
  // into `https:/container` (their query secrets are already hidden
  // by the redaction).
  const urls: string[] = []
  const held = redactLocalPathsForDisplay(message).replace(/https?:\/\/[^\s"'<>]+/gi, (url) => {
    urls.push(url)
    return `\u0000${urls.length - 1}\u0000`
  })
  return held
    .replace(/…[\\/]/g, '')
    .replace(/\.autosave-[\w.-]+\.tmp\b/g, 'the file')
    .replace(/\b\d{10,}[-_]+(?=[^\s/\\])/g, '')
    .replace(/(?:\/[\w. -]+)+\//g, '')
    .replace(/\/[\w.-]+(?=\s|$)/g, '')
    .replace(/[A-Za-z]:\\(?:[^\\\s]+\\)+/g, '')
    .replace(/\s*\(doc\.(?:saveAs|save|open|close|reload)\)/g, '')
    .replace(/\bdoc\.(?:saveAs|save|open|close|reload)\b/g, 'Save as project')
    .replace(/\bcannot save:\s*/gi, '')
    .replace(/\b(?:Internal error|Not supported|Invalid request|I\/O error):\s*/g, '')
    .replace(/\bDashCraft\b/g, 'PowerBIN')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([.,;:])/g, '$1')
    .trim()
    .replace(/\u0000(\d+)\u0000/g, (_, i: string) => urls[Number(i)] ?? '')
}

/**
 * What auto-save tells the user when a write fails: one short, actionable
 * sentence, never the raw backend error. The raw text named internal
 * commands, server paths, timestamped storage names and layout internals
 * (`Auto-save failed: Not supported: ... (doc.saveAs)`), which reads as a
 * crash and gives the user nothing to do. Known refusals keep their
 * remedy; anything else (I/O, internal, unknown) collapses to the same
 * graceful line: the edits are still in the editor either way.
 */
export function autosaveErrorMessage(raw: string): string {
  const m = raw.toLowerCase()
  if (/model edits? (?:into|in) a pbix|embedded (?:data )?model is read-only/.test(m)) {
    return "Model edits can't be stored in a PBIX file. Use Save as project to keep them in a PBIP project; reloading this page loses them."
  }
  if (/more than one report/.test(m)) {
    return "Auto-save can't write more than one report back into a PBIX file. Use Save as project to keep these edits; they are still here."
  }
  if (/read-only|view mode|sample/.test(m)) {
    return 'Auto-save is off for this read-only dashboard.'
  }
  if (/legacy|layout|visuals? (?:cannot|can't) be saved|can't be saved in place|cannot be saved in place|doc\.saveas|save it as a new/.test(m)) {
    return "Auto-save can't write this file back in place. Use Save as project to keep these edits; they are still here."
  }
  return "Auto-save couldn't write the file. Your edits are still here; try Save again."
}

/** A file name inside an error/status sentence, cleaned for display. */
export function cleanNameInMessage(nameOrPath: string): string {
  return cleanFileName(nameOrPath)
}
