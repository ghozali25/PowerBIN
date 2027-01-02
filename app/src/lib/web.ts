// Web transport: when the UI runs in a plain browser served by
// `powerbin-web` (not Tauri, not the Vite dev server), registry commands go
// over HTTP to `/api/ops` and app commands to `/api/app` — the same shapes
// as the desktop IPC. Published dashboards live at `/d/<slug>`; the SPA
// reads the slug from the URL and auto-opens that dashboard.

import { isTauri } from '@tauri-apps/api/core'

/** True in a plain browser served by powerbin-web. */
export const isWeb: boolean =
  !isTauri() &&
  typeof location !== 'undefined' &&
  /^https?:$/.test(location.protocol) &&
  location.port !== '1420' // Vite dev server: no Rust backend behind it

let detachedFromDashboard = false
/** Published dashboards open in view mode; mutating ops need explicit Edit. */
let editMode = false

/** The published-dashboard slug of `/d/<slug>`, if this page is one. */
export function dashboardSlug(): string | null {
  if (!isWeb || detachedFromDashboard) return null
  const match = /^\/d\/([a-z0-9-]+)\/?$/.exec(location.pathname)
  return match ? match[1] : null
}

/**
 * Leave the published dashboard's context for the rest of this page:
 * opening your own file from a /d/<slug> editor (the read-only sample
 * included) must run in the default workspace, not inherit the
 * dashboard's slug, title and auto-save target. The caller moves the
 * address to /app; this stops every later request carrying the slug.
 */
export function detachDashboardSlug(): void {
  detachedFromDashboard = true
  editMode = false
}

/**
 * Undo a detach whose open/new failed: the caller restores the
 * /d/<slug> address and edit mode, and requests carry the slug
 * again, so the published document still on screen (the read-only
 * sample included) keeps its workspace and read-only state instead
 * of being stranded detached at /app.
 */
export function reattachDashboardSlug(): void {
  detachedFromDashboard = false
}

export function setEditMode(on: boolean): void {
  editMode = on
}
export function isEditMode(): boolean {
  return editMode
}

/** POSTs JSON to a powerbin-web API route and parses the JSON answer. */
export async function webPost<T>(path: string, body: unknown): Promise<T> {
  // Per-dashboard isolation: ops/app requests carry this page's slug so
  // the server runs them in that dashboard's own workspace.
  const slug = dashboardSlug()
  const payload =
    slug && (path === '/api/ops' || path === '/api/app') && body && typeof body === 'object'
      ? { ...(body as Record<string, unknown>), slug, edit: editMode }
      : body
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  })
  return (await response.json()) as T
}

/** GETs a powerbin-web API route and parses the JSON answer. */
export async function webGet<T>(path: string): Promise<T> {
  const response = await fetch(path)
  return (await response.json()) as T
}

type ApiResult<T> = { status: 'ok'; data: T } | { status: 'error'; error: { kind: string; message: string } }

/**
 * Web replacement for the native Open dialog: `<input type=file>`, upload to
 * the server, and return the server path for `doc.open`. `null` when the
 * visitor cancels.
 */
export function pickAndUpload(extensions: string[], onPicked?: () => void): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = extensions.map((e) => `.${e}`).join(',')
    input.oncancel = () => resolve(null)
    input.onchange = async () => {
      const file = input.files?.[0]
      if (!file) return resolve(null)
      // Busy UI starts here, not when the dialog opens: showing the
      // "Uploading…" overlay before the picker flashed it behind the
      // dialog (and on cancel).
      onPicked?.()
      try {
        const form = new FormData()
        form.append('file', file)
        const response = await fetch('/api/upload', { method: 'POST', body: form })
        const result = (await response.json()) as ApiResult<{ path: string }>
        if (result.status === 'ok') resolve(result.data.path)
        else reject(new Error(result.error.message))
      } catch (e) {
        reject(e instanceof Error ? e : new Error(String(e)))
      }
    }
    input.click()
  })
}

/** Share > Publish (web): publish an already-uploaded server file as a dashboard. */
export async function publishDashboard(
  slug: string,
  title: string,
  path: string,
  overwrite = false,
): Promise<{ slug: string; title: string; url: string }> {
  const result = await webPost<ApiResult<{ slug: string; title: string; url: string }>>(
    '/api/dashboards/from-path',
    { slug, title, path, overwrite },
  )
  if (result.status === 'ok') return result.data
  throw new Error(result.error.message)
}


/** Manual save target (web): fresh draft folder on the server for doc.saveAs. */
export async function newDraftDir(): Promise<string> {
  const result = await webPost<ApiResult<{ dir: string }>>('/api/drafts/new', {})
  if (result.status === 'ok') return result.data.dir
  throw new Error(result.error.message)
}

/** Rename a published dashboard's title (slug stays). */
export async function renameDashboard(slug: string, title: string): Promise<void> {
  const response = await fetch(`/api/dashboards/${slug}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ title }),
  })
  const result = (await response.json()) as ApiResult<unknown>
  if (result.status !== 'ok') throw new Error(result.error.message)
}

/** File → Export → PBIX (web): download a server file (the open
 * document's upload/published copy) with unsaved report edits
 * flushed by the server. Throws the server's reason when the export
 * would miss model/Power Query edits. */
export async function exportServerFile(path: string, fileName: string): Promise<void> {
  const response = await fetch('/api/export-file', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ path }),
  })
  if (!response.ok) {
    const result = (await response.json().catch(() => null)) as ApiResult<unknown> | null
    throw new Error(
      result && result.status === 'error' ? result.error.message : `Export failed (${response.status}).`,
    )
  }
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
