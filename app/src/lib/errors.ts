import { cleanFileName } from './format.ts'

/**
 * Never show a server filesystem path, an internal storage name or the
 * internal engine/command names in the UI. Paths collapse to the clean
 * file name (`/srv/uploads/1735689600000-FMCG.pbix` -> `FMCG.pbix`);
 * registry tokens (`doc.saveAs`), autosave temp files and the
 * `Internal error:` / `cannot save:` plumbing prefixes are dropped.
 */
export function sanitizeMessage(message: string): string {
  return message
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
    return "Auto-save can't store model edits in a PBIX file. Undo the model edit, or use Save as project to keep it; your edits are still here."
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
