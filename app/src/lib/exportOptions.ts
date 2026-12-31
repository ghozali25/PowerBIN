// Export choices of the published-dashboard view bar.
//
// The view bar used to offer a single Export PBIX link (a disabled
// button for the sample, whose title tooltip never shows on a disabled
// button): the other formats were simply missing, with no reason
// anywhere. Every format is listed now; the ones the web view cannot
// run carry their reason as the item title (hover) and as the
// unavailable message shown when the item is clicked.

import type { MenuItem } from './shell.ts'
import { NOT_AVAILABLE } from './shell.ts'

export const SAMPLE_EXPORT_REASON =
  'Sample is read-only: export is disabled. Open your own file to export it.'
export const WEB_FOLDER_EXPORT_REASON =
  'Not available in the web version yet: no local folder picker in the browser. Use Save as in Edit mode (the project is written on this server) or the desktop app / CLI.'
export const WEB_SAVE_DIALOG_EXPORT_REASON =
  'Not available in the web version yet: no local save dialog in the browser. Use Save as in Edit mode (the project is written on this server) or the desktop app / CLI.'

export interface ViewExportContext {
  /** Bundled read-only sample: every export is refused, with the reason. */
  isSample: boolean
  /** Format of the open document (`pbix`, `pbip`, …), `null` before it loads. */
  format: string | null
  /** The document finished loading, so the download has a file behind it. */
  docReady: boolean
  /** Downloads the PBIX / source file (the old Export link's target). */
  onDownload: () => void
}

/** The view bar's Export menu: PBIX first, then the formats the web
 * view cannot run, each with its reason instead of silently missing. */
export function viewExportOptions(ctx: ViewExportContext): MenuItem[] {
  const pbix = ctx.format === 'pbix'
  const downloadLabel = pbix ? 'Power BI file (PBIX)' : 'Source file'
  const downloadReason = ctx.isSample
    ? SAMPLE_EXPORT_REASON
    : !ctx.docReady
      ? 'The dashboard is still loading: export is available once it has loaded.'
      : null
  const unavailable = (label: string, reason: string): MenuItem => ({
    label,
    icon: 'document',
    enabled: false,
    title: reason,
    unavailable: reason,
  })
  return [
    downloadReason
      ? unavailable(downloadLabel, downloadReason)
      : {
          label: downloadLabel,
          icon: 'document',
          title: pbix
            ? 'Download this dashboard as a PBIX file, unsaved report edits included'
            : 'Download the source file',
          onclick: ctx.onDownload,
        },
    unavailable('Power BI project (PBIP)', ctx.isSample ? SAMPLE_EXPORT_REASON : WEB_FOLDER_EXPORT_REASON),
    unavailable('Power BI template (PBIT)', ctx.isSample ? SAMPLE_EXPORT_REASON : WEB_SAVE_DIALOG_EXPORT_REASON),
    unavailable('Export to PDF', ctx.isSample ? SAMPLE_EXPORT_REASON : NOT_AVAILABLE),
  ]
}
