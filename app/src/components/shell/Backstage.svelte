<script module lang="ts">
  export type BackstageSection = 'home' | 'open' | 'export' | 'compare' | 'publish' | 'options' | 'about'
</script>

<script lang="ts">
  import Icon, { type IconName } from '../Icon.svelte'
  import type { BlobMapDto, RecentFileDto } from '../../lib/bindings'
  import { cleanFileName, cleanPathForDisplay } from '../../lib/format'
  import { modal } from '../../lib/modal'
  import { NOT_AVAILABLE } from '../../lib/shell'
  import { publishFormProblem, slugProblem, slugifyTitle } from '../../lib/publish'
  import { SAMPLE_EXPORT_REASON, WEB_FOLDER_EXPORT_REASON, WEB_SAVE_DIALOG_EXPORT_REASON } from '../../lib/exportOptions'
  import { isWeb } from '../../lib/web'

  // File menu (backstage), as in Desktop: a left command column and a content page. Save writes
  // the edits into the opened PBIP project and Save as into a new one (`doc.save`, `doc.saveAs`);
  // Export writes new files (PBIP project, PBIT template) through the registry's `convert.*`
  // commands and leaves the document as it is. Compare (not in Desktop) diffs the document, unsaved
  // edits included, with its files on disk or another file or folder (`doc.diff`).
  let {
    section,
    recent,
    blobMap,
    version,
    hasDoc,
    hasBackend,
    onsection,
    onback,
    onopen,
    onopenpath,
    onremoverecent,
    onchooseblobmap,
    onclearblobmap,
    onclosedoc,
    onsave,
    onsaveas,
    canExport = false,
    docFormat = null,
    onexport,
    onexportpbix,
    oncompare = null,
    onoptions,
    aiEnabled = false,
    onnew,
    ongetdata,
    onimport,
    onpublish,
    oncopypublishlink,
    publishedSlug = null,
    publishTitle = '',
    publishing = false,
    readOnlySample = false,
  }: {
    section: BackstageSection
    recent: RecentFileDto[]
    blobMap: BlobMapDto | null
    version: string
    hasDoc: boolean
    hasBackend: boolean
    onsection: (s: BackstageSection) => void
    onback: () => void
    onopen: (kind: 'file' | 'folder') => void
    onopenpath: (path: string) => void
    onremoverecent: (path: string | null) => void
    onchooseblobmap: () => void
    onclearblobmap: () => void
    onclosedoc: () => void
    /** File → Save (Ctrl+S): `null` disables it. */
    onsave?: (() => void) | null
    /** File → Save as (Ctrl+Shift+S): `null` disables it. */
    onsaveas?: (() => void) | null
    /** The open document can be written as PBIP / PBIT (it has a local model). */
    canExport?: boolean
    /** Format of the open document (`pbix`, `pbip`, …), for Export PBIX. */
    docFormat?: string | null
    onexport?: (kind: 'pbip' | 'pbit') => void
    /** File → Export → PBIX (web download of the open PBIX). */
    onexportpbix?: () => void
    /** File → Compare: with the files on disk or a picked file or folder; `null` without a document. */
    oncompare?: ((against: 'disk' | 'file' | 'folder') => void) | null
    /** Options and settings → Options (the AI page). */
    onoptions?: () => void
    /** The opt-in AI features are on (shown on the Options entry). */
    aiEnabled?: boolean
    onnew?: () => void
    ongetdata?: () => void
    onimport?: () => void
    /** Publish form submitted with the chosen title and slug. */
    onpublish?: (title: string, slug: string) => void
    /** Copy the already-published link of the open document. */
    oncopypublishlink?: () => void
    /** Slug the open document is already published under (URL slug, or
     * the slug this tab just published it under), else `null`. */
    publishedSlug?: string | null
    /** Title the publish form starts with (renamed title, else file name). */
    publishTitle?: string
    /** A publish request is in flight: the form stays, disabled. */
    publishing?: boolean
    /** Bundled sample: New/Save/Publish are disabled, no auto-save claim. */
    readOnlySample?: boolean
  } = $props()

  type Nav = { id: string; label: string; icon: IconName; section?: BackstageSection; enabled: boolean; onclick?: () => void; title?: string }

  const nav = $derived<Array<Nav | null>>([
    { id: 'home', label: 'Home', icon: 'home', section: 'home', enabled: true },
    { id: 'new', label: 'New', icon: 'document', enabled: hasBackend && !readOnlySample, onclick: () => onnew?.(), title: readOnlySample ? 'Sample is read-only: open your own file first' : 'Blank report: empty model, one page' },
    { id: 'open', label: 'Open', icon: 'open', section: 'open', enabled: true },
    { id: 'save', label: 'Save', icon: 'save', enabled: !!onsave && !readOnlySample, onclick: () => onsave?.(), title: readOnlySample ? 'Sample is read-only: Save is disabled' : 'Save the edits into the project (Ctrl+S)' },
    { id: 'saveas', label: 'Save as', icon: 'save', enabled: !!onsaveas && !readOnlySample, onclick: () => onsaveas?.(), title: readOnlySample ? 'Sample is read-only: Save as is disabled' : 'Save as a new Power BI project (PBIP) folder (Ctrl+Shift+S)' },
    null,
    { id: 'getdata', label: 'Get data', icon: 'getData', enabled: hasBackend, onclick: () => ongetdata?.(), title: 'Import an Excel workbook, CSV, or Google Sheets / Excel online link as a new table' },
    { id: 'import', label: 'Import', icon: 'importTheme', enabled: true, onclick: () => onimport?.(), title: 'About importing' },
    { id: 'export', label: 'Export', icon: 'export', section: 'export', enabled: true },
    { id: 'compare', label: 'Compare', icon: 'arrowBoth', section: 'compare', enabled: true },
    { id: 'publish', label: 'Publish', icon: 'publish', section: 'publish', enabled: hasDoc && !readOnlySample, title: readOnlySample ? 'Sample is read-only: Publish is disabled' : !hasDoc ? 'Publish: open a document first' : isWeb ? 'Publish this dashboard to a shareable URL on this server' : 'Publish needs the PowerBIN web server: the desktop app has no server to publish to' },
    null,
    { id: 'options', label: 'Options and settings', icon: 'settings', section: 'options', enabled: true },
    { id: 'about', label: 'Get help', icon: 'help', section: 'about', enabled: true },
    { id: 'close', label: 'Close', icon: 'exit', enabled: hasDoc, onclick: onclosedoc },
  ])

  function when(ms: number): string {
    if (!ms) return ''
    const d = new Date(ms)
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
  }

  function keydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation()
      onback()
    }
  }

  function dirName(path: string): string {
    const i = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
    return i > 0 ? path.slice(0, i) : path
  }

  // Publish form (inline, not three sequential prompts): the slug
  // follows the title until the user edits the slug itself. State lives
  // here so switching sections and back keeps what was typed, and a
  // refused slug (taken) keeps the form instead of starting over.
  let formTitle = $state(publishTitle)
  let formSlug = $state(slugifyTitle(publishTitle))
  let slugEdited = $state(false)
  let titleEdited = $state(false)
  // The title can arrive after this page mounts (document still
  // opening): follow it until the user types their own, instead of
  // leaving the faint placeholder as the only title on screen.
  $effect(() => {
    if (!titleEdited && publishTitle && publishTitle !== formTitle) {
      formTitle = publishTitle
      if (!slugEdited) formSlug = slugifyTitle(publishTitle)
    }
  })
  const formProblem = $derived(publishFormProblem(formTitle, formSlug))
  const origin = typeof location !== 'undefined' ? location.origin : ''
  const previewSlug = $derived(formSlug.trim().toLowerCase() || 'my-dashboard')

  function titleInput(event: Event) {
    titleEdited = true
    formTitle = (event.currentTarget as HTMLInputElement).value
    if (!slugEdited) formSlug = slugifyTitle(formTitle)
  }

  function slugInput(event: Event) {
    slugEdited = true
    formSlug = (event.currentTarget as HTMLInputElement).value.toLowerCase()
  }

  function submitPublish(event: SubmitEvent) {
    event.preventDefault()
    if (formProblem || publishing) return
    onpublish?.(formTitle.trim(), formSlug.trim().toLowerCase())
  }
</script>

{#snippet recentList(limit: number)}
  {#if recent.length === 0}
    <p class="muted">Files and folders you open appear here.</p>
  {:else}
    <ul class="recent">
      {#each recent.slice(0, limit) as r (r.path)}
        <li class:missing={!r.exists}>
          <button class="recent-item" disabled={!r.exists || !hasBackend} onclick={() => onopenpath(r.path)} title={isWeb ? cleanFileName(r.fileName) : r.exists ? cleanPathForDisplay(r.path) : `${cleanPathForDisplay(r.path)}\n(not found)`}>
            <Icon name={/\.[a-z]+$/i.test(cleanFileName(r.fileName)) ? 'document' : 'folder'} size={20} />
            <span class="recent-text">
              <span class="name">{cleanFileName(r.fileName)}</span>
              <span class="path">{isWeb ? 'On this server' : cleanPathForDisplay(dirName(r.path))}</span>
            </span>
            <span class="date">{r.exists ? when(r.openedAtMs) : 'Not found'}</span>
          </button>
          <button class="remove" onclick={() => onremoverecent(r.path)} title="Remove from the list" aria-label={`Remove ${cleanFileName(r.fileName)} from the list`}>
            <Icon name="close" size={12} />
          </button>
        </li>
      {/each}
    </ul>
  {/if}
{/snippet}

<div class="backstage" role="dialog" aria-modal="true" aria-label="File" tabindex="-1" use:modal onkeydown={keydown}>
  <nav class="side">
    <button class="back" onclick={onback} title="Back (Esc)" aria-label="Back"><Icon name="back" size={20} /></button>
    {#each nav as n, i (n?.id ?? `sep-${i}`)}
      {#if n === null}
        <hr />
      {:else}
        <button
          class="nav-item"
          class:active={n.section === section}
          disabled={!n.enabled}
          title={n.title ?? (n.enabled ? n.label : NOT_AVAILABLE)}
          onclick={() => (n.section ? onsection(n.section) : n.onclick?.())}
        >
          <Icon name={n.icon} size={20} />
          <span>{n.label}</span>
        </button>
      {/if}
    {/each}
  </nav>

  <section class="page" aria-label={nav.find((n) => n?.section === section)?.label ?? 'File'}>
    {#if section === 'home'}
      <h1>Welcome to PowerBIN</h1>
      <p class="lead muted">{isWeb ? 'Opens Power BI files on this PowerBIN server: PBIX, PBIT, PBIP, BIM and TMDL. Files you open are uploaded to this server.' : 'Opens Power BI files offline: PBIX, PBIT, PBIP, BIM and TMDL. Nothing leaves this computer.'}</p>
      <div class="tiles">
        <button class="tile" onclick={() => onopen('file')} disabled={!hasBackend} title="Open a Power BI file (Ctrl+O)">
          <Icon name="open" size={28} />
          <span>Open file</span>
        </button>
        <button class="tile" onclick={() => onopen('folder')} disabled={!hasBackend} title="Open a PBIP or TMDL folder (Ctrl+Shift+O)">
          <Icon name="folder" size={28} />
          <span>Open folder</span>
        </button>
        <button class="tile" onclick={() => onnew?.()} disabled={!hasBackend || readOnlySample} title={readOnlySample ? 'Sample is read-only: open your own file first' : 'Blank report: empty model, one page'}>
          <Icon name="document" size={28} />
          <span>Blank report</span>
        </button>
      </div>
      <h2>Recent</h2>
      {@render recentList(8)}
    {:else if section === 'open'}
      <h1>Open</h1>
      <div class="open-actions">
        <button class="action" onclick={() => onopen('file')} disabled={!hasBackend}>
          <Icon name="open" size={24} />
          <span><strong>{isWeb ? 'Upload from this device' : 'Browse this device'}</strong><span class="muted">PBIX, PBIT, PBIP, BIM, TMDL, ABF, VPAX… (Ctrl+O)</span></span>
        </button>
        <button class="action" onclick={() => onopen('folder')} disabled={!hasBackend}>
          <Icon name="folder" size={24} />
          <span><strong>{isWeb ? 'Upload a file' : 'Open a folder'}</strong><span class="muted">{isWeb ? 'Folders cannot be opened in the browser yet — upload a PBIX, PBIT, PBIP, BIM or TMDL file instead' : 'A PBIP project or TMDL folder (Ctrl+Shift+O)'}</span></span>
        </button>
      </div>
      <h2>
        Recent
        {#if recent.length > 0}<button class="link" onclick={() => onremoverecent(null)}>Clear list</button>{/if}
      </h2>
      {@render recentList(20)}
    {:else if section === 'export'}
      <h1>Export</h1>
      <p class="muted">Writes new files; the opened file is never changed. The PowerBIN command-line tool runs the same commands (<code>convert.pbip</code>, <code>convert.pbit</code>) and also exports data.</p>
      {#if isWeb}<p class="muted">Export PBIX downloads the open file. PBIP/PBIT export to a folder on your device is not available in the web version yet — use Save as (the project is written on this server) or the desktop app / CLI.</p>{/if}
      <div class="open-actions">
        <button class="action" disabled={!isWeb || !hasDoc || docFormat !== 'pbix' || readOnlySample} onclick={() => onexportpbix?.()} title={!isWeb ? 'PBIX export downloads from the PowerBIN web server' : docFormat !== 'pbix' ? 'Open a PBIX file first' : readOnlySample ? 'Sample is read-only' : 'Download this dashboard as a PBIX file, unsaved report edits included'}>
          <Icon name="document" size={24} />
          <span><strong>Power BI file (PBIX)</strong><span class="muted">The open dashboard as a .pbix download, with its embedded data{readOnlySample ? ` — ${SAMPLE_EXPORT_REASON}` : docFormat !== 'pbix' ? ' — open a PBIX file first' : !isWeb ? ' — PBIX export downloads from the PowerBIN web server' : !hasDoc ? ' — open a document first' : ''}</span></span>
        </button>
        <button class="action" disabled={isWeb || !hasBackend || !canExport} onclick={() => onexport?.('pbip')} title={isWeb ? 'Not available in the web version yet: no local folder picker in the browser' : canExport ? 'Choose an empty folder for the project' : 'Open a document with a local model first'}>
          <Icon name="folder" size={24} />
          <span><strong>Power BI project (PBIP)</strong><span class="muted">TMDL model and PBIR reports, into an empty folder{readOnlySample ? ` — ${SAMPLE_EXPORT_REASON}` : isWeb ? ` — ${WEB_FOLDER_EXPORT_REASON}` : !canExport ? ' — open a document with a local model first' : ''}</span></span>
        </button>
        <button class="action" disabled={isWeb || !hasBackend || !canExport} onclick={() => onexport?.('pbit')} title={isWeb ? 'Not available in the web version yet: no local save dialog in the browser' : canExport ? 'Save a template of the current report' : 'Open a document with a local model first'}>
          <Icon name="document" size={24} />
          <span><strong>Power BI template (PBIT)</strong><span class="muted">The model schema and the current report, without data{readOnlySample ? ` — ${SAMPLE_EXPORT_REASON}` : isWeb ? ` — ${WEB_SAVE_DIALOG_EXPORT_REASON}` : !canExport ? ' — open a document with a local model first' : ''}</span></span>
        </button>
        <button class="action" disabled title={NOT_AVAILABLE}>
          <Icon name="document" size={24} />
          <span><strong>Export to PDF</strong><span class="muted">{readOnlySample ? SAMPLE_EXPORT_REASON : NOT_AVAILABLE}</span></span>
        </button>
      </div>
    {:else if section === 'compare'}
      <h1>Compare</h1>
      <p class="muted">Lists what differs between this document, unsaved edits included, and another version of it, object by object: tables, columns, measures, relationships, roles, pages and visuals, with the TMDL or JSON of each change. Nothing is changed. The PowerBIN command-line tool runs the same command (<code>doc.diff</code>).</p>
      <div class="open-actions">
        <button class="action" disabled={!hasBackend || !oncompare} onclick={() => oncompare?.('disk')} title={oncompare ? 'Compare with the saved files' : 'Open a document first'}>
          <Icon name="document" size={24} />
          <span><strong>With the files on disk</strong><span class="muted">Your unsaved edits and any change another program made</span></span>
        </button>
        <button class="action" disabled={!hasBackend || !oncompare} onclick={() => oncompare?.('file')} title={oncompare ? 'Choose a Power BI file to compare with' : 'Open a document first'}>
          <Icon name="open" size={24} />
          <span><strong>With another file</strong><span class="muted">PBIX, PBIT, PBIP, BIM, TMDL…</span></span>
        </button>
        <button class="action" disabled={!hasBackend || !oncompare} onclick={() => oncompare?.('folder')} title={oncompare ? 'Choose a PBIP or TMDL folder to compare with' : 'Open a document first'}>
          <Icon name="folder" size={24} />
          <span><strong>With another folder</strong><span class="muted">A PBIP project or TMDL folder, for example another copy or branch</span></span>
        </button>
      </div>
    {:else if section === 'publish'}
      <h1>Publish</h1>
      {#if !isWeb}
        <p class="muted">Publish needs the PowerBIN web server: open this dashboard on your PowerBIN site, then File → Publish gives it a shareable URL. The desktop app has no server to publish to.</p>
      {:else if !hasDoc}
        <p class="muted">Open a document first, then publish it here.</p>
      {:else if publishedSlug}
        <div class="publish-grid">
          <div class="publish-card">
            <p class="publish-lead">This dashboard is published. Anyone with the link can view it{readOnlySample ? '; this sample is read-only, so Edit mode cannot change or auto-save it' : '; edits you make in Edit mode auto-save to it'}.</p>
            <label class="field">
              <span>Published link</span>
              <input class="publish-input" type="text" readonly value={`${origin}/d/${publishedSlug}`} onclick={(e) => e.currentTarget.select()} />
            </label>
            <div class="publish-buttons">
              <button class="publish-primary" onclick={() => oncopypublishlink?.()}>
                <Icon name="publish" size={18} /> Copy link
              </button>
              <a class="publish-open" href={`/d/${publishedSlug}`}>Open view</a>
              {#if !readOnlySample}<a class="publish-open" href={`/d/${publishedSlug}?edit=1`}>Edit dashboard</a>{/if}
            </div>
          </div>
          <aside class="publish-side">
            <h2>Sharing</h2>
            <p class="muted">The link opens the dashboard in view mode. There is no sign-in: anyone who has the link can view the dashboard and its data.</p>
            <p class="muted">Renaming the dashboard keeps this URL. The slug does not change.</p>
          </aside>
        </div>
      {:else}
        <div class="publish-grid">
          <form class="publish-card" onsubmit={submitPublish}>
            <p class="publish-lead">Publishing saves this document on this server and gives it its own shareable URL.</p>
            <label class="field">
              <span>Dashboard title</span>
              <input class="publish-input" type="text" value={formTitle} oninput={titleInput} placeholder="My dashboard" autocomplete="off" maxlength="120" disabled={publishing} />
            </label>
            <label class="field">
              <span>URL slug</span>
              <input class="publish-input" type="text" value={formSlug} oninput={slugInput} placeholder="my-dashboard" autocomplete="off" spellcheck="false" maxlength="64" disabled={publishing} aria-invalid={slugProblem(formSlug) !== null} />
            </label>
            <p class="publish-problem" role="alert">{formProblem ?? ''}</p>
            <div class="publish-buttons">
              <button class="publish-primary" type="submit" disabled={formProblem !== null || publishing}>
                <Icon name="publish" size={18} /> {publishing ? 'Publishing…' : 'Publish dashboard'}
              </button>
            </div>
          </form>
          <aside class="publish-side">
            <h2>Link preview</h2>
            <p class="publish-preview">{origin}/d/{previewSlug}</p>
            <p class="muted"><strong>Anyone with the link can view the dashboard and its data</strong> — there is no sign-in.</p>
            <p class="muted">After publishing, edits in Edit mode auto-save to this dashboard. A slug that is already taken is refused; nothing is renamed for you.</p>
          </aside>
        </div>
      {/if}
    {:else if section === 'options'}
      <h1>Options and settings</h1>
      <div class="open-actions">
        <button class="action" onclick={onoptions} disabled={!hasBackend || !onoptions}>
          <Icon name="settings" size={24} />
          <span>
            <strong>Options</strong>
            <span class="muted">AI features (opt-in, {aiEnabled ? 'on' : 'off'}): providers, API keys in the OS keychain, consents; the current file's Auto date/time. Other Desktop options are not available.</span>
          </span>
        </button>
        <button class="action" onclick={onchooseblobmap} disabled={!hasBackend}>
          <Icon name="blob" size={24} />
          <span>
            <strong>Data source settings — Blob map…</strong>
            <span class="muted">
              {blobMap?.path
                ? `Azure blob URLs resolve to local files through ${cleanFileName(blobMap.path)}${blobMap.fromEnvironment ? ` (${blobMap.environmentVariable ?? 'DASHCRAFT_BLOB_MAP'})` : ''}.`
                : 'Choose a blob-map.json: AzureStorage.Blobs URLs → local CSV files (no network).'}
            </span>
          </span>
        </button>
        {#if blobMap?.path}
          <button class="action" onclick={onclearblobmap}>
            <Icon name="close" size={24} />
            <span><strong>Stop using the blob map</strong><span class="muted">Blob sources fail offline and offer “Load CSV manually…”.</span></span>
          </button>
        {/if}
      </div>
    {:else}
      <h1>About PowerBIN</h1>
      <p><strong>PowerBIN {version}</strong> — {isWeb ? 'opens Power BI files on this self-hosted server; published dashboards are viewable by anyone with their link.' : 'opens Power BI files offline. Files change only when you save; no telemetry, no network.'}</p>
      <h2>Notice</h2>
      <p class="muted small">PowerBIN is an independent project. It is not affiliated with, endorsed or sponsored by Microsoft. “Power BI” and “Microsoft” are trademarks of Microsoft Corporation, used only to describe which files PowerBIN opens. PowerBIN is not affiliated with storytold/ArtCraft or with other products named “PowerBIN”. The full notice is the <code>NOTICE</code> file installed with the app (<code>licenses/NOTICE</code>). PowerBIN is open source under the MIT License (<code>licenses/LICENSE-MIT</code>) or the Apache License, Version 2.0 (<code>licenses/LICENSE-APACHE</code>), at your option.</p>
      <h2>Third-party assets</h2>
      <ul class="notices">
        <li><strong>Fluent UI System Icons</strong> — MIT License, © Microsoft Corporation (<code>src/assets/icons/LICENSE</code>).</li>
        <li><strong>Selawik</strong> font — SIL Open Font License 1.1, © Microsoft Corporation (<code>src/assets/fonts/OFL.txt</code>).</li>
      </ul>
      <p class="muted small">Every bundled component and its license: <code>licenses/THIRD_PARTY_NOTICES.md</code>.</p>
    {/if}
  </section>
</div>

<style>
  .backstage {
    position: fixed;
    top: var(--titlebar-height);
    right: 0;
    bottom: 0;
    left: 0;
    z-index: 200;
    display: flex;
    background: var(--color-pane);
  }

  .backstage:focus {
    outline: none;
  }

  .side {
    display: flex;
    flex: none;
    flex-direction: column;
    gap: 2px;
    width: 220px;
    padding: 8px 8px 16px;
    overflow: auto;
    background: var(--color-chrome);
    border-right: 1px solid var(--color-border);
  }

  .back {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    margin-bottom: 8px;
    border: none;
    border-radius: 50%;
    background: transparent;
    cursor: pointer;
  }

  .back:hover {
    background: var(--color-hover);
  }

  .nav-item {
    display: flex;
    align-items: center;
    gap: 12px;
    height: 38px;
    padding: 0 12px;
    border: none;
    border-radius: 4px;
    background: transparent;
    font-size: 14px;
    text-align: left;
    cursor: pointer;
  }

  .nav-item:hover:not(:disabled) {
    background: var(--color-hover);
  }

  .nav-item.active {
    background: var(--color-pane);
    box-shadow: inset 3px 0 0 var(--color-brand);
    font-weight: 600;
  }

  .nav-item:disabled {
    color: var(--color-text-disabled);
    cursor: default;
  }

  hr {
    width: 100%;
    margin: 6px 0;
    border: none;
    border-top: 1px solid var(--color-border);
  }

  .page {
    flex: 1;
    min-width: 0;
    padding: 28px 40px;
    overflow: auto;
  }

  h1 {
    margin: 0 0 8px;
    font-size: 28px;
    font-weight: 300;
  }

  h2 {
    display: flex;
    align-items: baseline;
    gap: 16px;
    margin: 28px 0 8px;
    font-size: 16px;
    font-weight: 600;
  }

  .lead {
    margin: 0 0 20px;
    font-size: 14px;
  }

  .tiles {
    display: flex;
    gap: 12px;
  }

  .tile {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    width: 150px;
    height: 104px;
    border: 1px solid var(--color-border);
    border-radius: 6px;
    background: var(--color-pane);
    box-shadow: 0 1px 2px rgb(0 0 0 / 0.08);
    cursor: pointer;
  }

  .tile:hover:not(:disabled) {
    border-color: var(--color-brand);
  }

  .tile:disabled {
    color: var(--color-text-disabled);
    cursor: default;
  }

  .open-actions {
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-width: 640px;
    margin-top: 12px;
  }

  .action {
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 10px 14px;
    border: none;
    border-radius: 4px;
    background: transparent;
    text-align: left;
    cursor: pointer;
  }

  .action > span {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .action:hover:not(:disabled) {
    background: var(--color-hover);
  }

  .action:disabled {
    color: var(--color-text-disabled);
    cursor: default;
  }

  /* The reason a disabled export cannot run stays readable: it is the
     explanation, not decoration. */
  .action:disabled .muted {
    color: var(--color-text-muted);
  }

  .recent {
    max-width: 860px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .recent li {
    display: flex;
    align-items: center;
    border-bottom: 1px solid var(--color-border);
  }

  .recent-item {
    display: flex;
    flex: 1;
    align-items: center;
    gap: 12px;
    min-width: 0;
    padding: 8px 10px;
    border: none;
    background: transparent;
    text-align: left;
    cursor: pointer;
  }

  .recent-item:hover:not(:disabled) {
    background: var(--color-hover);
  }

  .recent-item:disabled {
    cursor: default;
  }

  .missing .recent-item {
    color: var(--color-text-disabled);
  }

  .recent-text {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  .name {
    font-weight: 600;
  }

  .path {
    overflow: hidden;
    color: var(--color-text-muted);
    font-size: 12px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .date {
    flex: none;
    color: var(--color-text-muted);
    font-size: 12px;
  }

  .remove {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: var(--color-text-muted);
    cursor: pointer;
  }

  .remove:hover {
    background: var(--color-hover);
  }

  .link {
    padding: 0;
    border: none;
    background: transparent;
    color: var(--color-brand);
    font-size: 12px;
    font-weight: 400;
    cursor: pointer;
  }

  .notices {
    padding-left: 18px;
    line-height: 1.8;
  }

  .small {
    font-size: 12px;
  }
  /* Publish: form + link preview side by side, so the page is not a
     narrow column with the right half empty. Fixed rows: the
     validation line is always rendered (empty when valid), so typing
     an invalid slug never shifts the button or the preview. */
  .publish-grid {
    display: grid;
    grid-template-columns: minmax(0, 560px) minmax(260px, 1fr);
    gap: 24px;
    align-items: start;
    max-width: 1080px;
    margin-top: 16px;
  }

  .publish-card {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 20px;
    border: 1px solid var(--color-border);
    border-radius: 8px;
    background: #fff;
    color: var(--color-text);
  }

  .publish-lead {
    margin: 0;
    font-size: 14px;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-weight: 600;
  }

  .publish-input {
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    height: 38px;
    padding: 0 12px;
    border: 1px solid var(--color-border-accessible);
    border-radius: 4px;
    background: #fff;
    /* Explicit ink: the bklit Tailwind preflight (loaded with the
       first chart) fades placeholders to 50% currentColor and the UA
       fades disabled/readonly text, which read as a faint field. */
    color: var(--color-text);
    font-weight: 400;
  }

  .publish-input::placeholder {
    color: var(--color-text-muted);
    opacity: 1;
  }

  .publish-input:disabled,
  .publish-input:read-only {
    color: var(--color-text);
    -webkit-text-fill-color: var(--color-text);
    opacity: 1;
  }

  .publish-input[aria-invalid='true'] {
    border-color: var(--color-danger);
  }

  .publish-problem {
    min-height: 1.35em;
    margin: -6px 0 0;
    color: var(--color-danger);
    font-size: 13px;
  }

  .publish-buttons {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
  }

  .publish-primary {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    height: 38px;
    padding: 0 18px;
    border: none;
    border-radius: 4px;
    background: var(--color-accent);
    color: #fff;
    font-weight: 600;
    cursor: pointer;
  }

  .publish-primary:hover:not(:disabled) {
    background: var(--color-accent-dark);
  }

  .publish-primary:disabled {
    background: var(--color-text-disabled);
    cursor: default;
  }

  .publish-open {
    color: var(--color-brand);
    font-weight: 600;
  }

  .publish-side {
    padding: 20px;
    border: 1px solid var(--color-border);
    border-radius: 8px;
    background: var(--color-brand-soft);
  }

  .publish-side h2 {
    margin-top: 0;
  }

  .publish-preview {
    margin: 0 0 12px;
    padding: 10px 12px;
    border: 1px solid var(--color-border);
    border-radius: 4px;
    background: #fff;
    color: var(--color-text);
    font-family: var(--font-mono);
    font-size: 13px;
    overflow-wrap: anywhere;
  }

  @media (max-width: 900px) {
    .publish-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
