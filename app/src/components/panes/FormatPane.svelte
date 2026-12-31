<script lang="ts">
  import { tick } from 'svelte'
  import { ops, type FormatCatalogOut, type FormatPropertyOut, type JsonValue } from '../../lib/ops'
  import { colorHex, coverageKey, coverageOf, createEditQueue, enumIndex, enumPlaceholder, formatSections, isSatisfied, shownValue, valueForKey, type FormatCoverage } from '../../lib/formatPane'

  // Editable Format pane (M19 slice 1): sections generated from `report.visual.formatCatalog`,
  // one typed editor per property, each change one undoable `report.visual.setProperty` /
  // `resetProperty` edit. Planned properties are kept in the file but not drawn yet.
  let {
    docId,
    reportName = null,
    pageName,
    visualName,
    /** Changes whenever the visual may have changed (selection, edits, undo): reloads the catalog. */
    refreshKey,
    tab,
    search = '',
    canEdit = false,
    onsupported,
    onedited,
    onstatus,
  }: {
    docId: string
    reportName?: string | null
    pageName: string
    visualName: string
    refreshKey: unknown
    tab: 'visual' | 'general'
    search?: string
    canEdit?: boolean
    /** Reports what the catalog covers (`null`: the visual type has no catalog, or it failed to load). */
    onsupported?: (coverage: FormatCoverage | null) => void
    onedited?: () => Promise<void> | void
    onstatus?: (message: string, isError?: boolean) => void
  } = $props()

  // Keyed by the visual it was loaded for: selecting another visual
  // must not keep this catalog's sections (a matrix's labels over a
  // slicer) on screen while the new one loads. A reload for the same
  // visual keeps showing it; only the identity gates the display.
  let loaded = $state.raw<{ key: string; value: FormatCatalogOut } | null>(null)
  let loadedError = $state.raw<{ key: string; value: string } | null>(null)
  const catalog = $derived(valueForKey(loaded, coverageKey(pageName, visualName)))
  const error = $derived(valueForKey(loadedError, coverageKey(pageName, visualName)))
  let busy = $state(false)
  // Editors stay enabled while an edit is in flight (disabling them loses keyboard focus), so
  // later edits queue behind it instead of being dropped.
  const edits = createEditQueue(
    (n) => (busy = n > 0),
    (e) => {
      onstatus?.(e instanceof Error ? e.message : String(e), true)
      void load()
    },
  )
  let open = $state<Record<string, boolean>>({})
  let seq = 0

  const target = $derived({ docId, report: reportName ?? undefined, page: pageName, visual: visualName })

  async function load() {
    const mine = ++seq
    const key = coverageKey(pageName, visualName)
    const r = await ops.reportVisualFormatCatalog(target)
    if (mine !== seq) return
    if (r.ok) {
      loaded = { key, value: r.value }
      loadedError = null
      onsupported?.(coverageOf(key, r.value))
    } else {
      loaded = null
      loadedError = { key, value: r.error }
      onsupported?.(null)
    }
  }

  $effect(() => {
    void refreshKey
    void target
    void load()
  })

  const sections = $derived(catalog ? formatSections(catalog.properties, tab, search) : [])

  function apply(p: FormatPropertyOut, value: JsonValue | undefined, selector?: JsonValue): Promise<void> {
    if (!canEdit) return Promise.resolve()
    // Capture the visual this edit belongs to: a queued edit that ran
    // after the selection moved applied to the newly selected visual.
    const at = { ...target }
    return edits.run(async () => {
      if (!canEdit) return load()
      const common = { ...at, object: p.object, property: p.property, ...(selector !== undefined ? { selector } : {}) }
      const r = value === undefined ? await ops.reportVisualResetProperty(common) : await ops.reportVisualSetProperty({ ...common, value })
      if (!r.ok) {
        onstatus?.(r.error, true)
        // The control already shows the rejected value: reload so it shows the stored one.
        await load()
        return
      }
      await onedited?.()
      await load()
      // Status last: it must describe the settled canvas/pane, not
      // announce the change over the pre-edit screen.
      onstatus?.(`${value === undefined ? 'Reset' : 'Set'} ${p.section} ${p.label}`, false)
    })
  }

  function commitNumber(p: FormatPropertyOut, input: HTMLInputElement) {
    const text = input.value.trim()
    if (text === '') return void apply(p, undefined)
    const n = Number(text)
    if (!Number.isFinite(n) || (p.min != null && n < p.min) || (p.max != null && n > p.max)) {
      onstatus?.(!Number.isFinite(n) ? `${p.label}: not a number` : `${p.label}: must be between ${p.min ?? '-∞'} and ${p.max ?? '∞'}`, true)
      void load()
      return
    }
    void apply(p, n)
  }

  function commitHex(p: FormatPropertyOut, text: string, selector?: JsonValue) {
    const t = text.trim()
    if (t !== '' && !/^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(t)) {
      onstatus?.(`${p.label}: use a #RRGGBB color`, true)
      void load()
      return
    }
    if (t === '') return void apply(p, undefined, selector)
    void apply(p, t.startsWith('#') ? t : `#${t}`, selector)
  }

  const fid = (p: FormatPropertyOut, suffix = '') => `fmt-${p.id.replace(/[^A-Za-z0-9]/g, '-')}${suffix}`

  // A Reset button disables itself once the property is cleared: keep keyboard focus in the
  // pane by moving it to the property's editor.
  async function resetAndRefocus(p: FormatPropertyOut) {
    await apply(p, undefined)
    await tick()
    const a = document.activeElement
    if (a && a !== document.body && !(a instanceof HTMLButtonElement && a.disabled)) return
    ;(document.getElementById(fid(p)) ?? document.getElementById(fid(p, '-hex')))?.focus()
  }
</script>

{#snippet colorEditor(p: FormatPropertyOut, value: JsonValue | null | undefined, label: string, selector?: JsonValue, autoHex?: string)}
  {@const hex = colorHex(value, catalog?.themeColors ?? []) ?? autoHex ?? null}
  <div class="color" role="group" aria-label={label}>
    <div class="swatches">
      {#each catalog?.themeColors ?? [] as c (c.colorId)}
        {@const selected = (typeof value === 'object' && value !== null && !Array.isArray(value) && value.themeColor === c.colorId) || (value == null && autoHex != null && c.hex.toUpperCase() === autoHex.toUpperCase())}
        <button
          type="button"
          class="swatch-btn"
          class:selected
          style:background={c.hex}
          disabled={!canEdit}
          aria-label={`${label}: ${c.label} (${c.hex})`}
          aria-pressed={selected}
          title={`${c.label} ${c.hex}`}
          onclick={() => void apply(p, { themeColor: c.colorId, percent: 0 }, selector)}
        ></button>
      {/each}
    </div>
    <div class="hex-row">
      <input
        type="color"
        value={hex ?? '#808080'}
        disabled={!canEdit}
        aria-label={`${label}: custom color`}
        onchange={(e) => commitHex(p, (e.currentTarget as HTMLInputElement).value, selector)}
      />
      <input
        class="hex"
        id={selector === undefined ? fid(p, '-hex') : undefined}
        type="text"
        value={hex ?? ''}
        placeholder={autoHex ? `${autoHex} (auto)` : 'Auto'}
        spellcheck="false"
        disabled={!canEdit}
        aria-label={`${label}: hex color`}
        onchange={(e) => commitHex(p, (e.currentTarget as HTMLInputElement).value, selector)}
      />
    </div>
  </div>
{/snippet}

{#if busy}<span class="format-busy" hidden></span>{/if}
{#if error}
  <p class="error" role="alert">{error}</p>
{:else if !catalog}
  <p class="hint">Loading…</p>
{:else if catalog.supported}
  {#each sections as s, si (s.key)}
    <!-- First section open by default: every section collapsed buried
         the settings (a slicer's only section read as no settings). -->
    <details class="card" open={search.trim() !== '' || (open[s.key] ?? si === 0)} ontoggle={(e) => { if (search.trim() === '') open[s.key] = (e.currentTarget as HTMLDetailsElement).open }}>
      <summary>{s.title}</summary>
      <div class="rows">
        {#each s.properties as p (p.id)}
          {@const value = shownValue(p)}
          <!-- A search hit shows even when its parent toggle is off:
               hiding it made the searched setting unfindable. -->
          {#if search.trim() !== '' || isSatisfied(p, catalog?.properties ?? [])}
            <div class="row" class:planned={p.status === 'planned'}>
              <div class="head">
                {#if p.kind === 'bool'}
                  <!-- Check box first, then its label (the order screen readers and the checker expect). -->
                  <input
                    id={fid(p)}
                    type="checkbox"
                    role="switch"
                    checked={value === true}
                    disabled={!canEdit}
                    onchange={(e) => void apply(p, (e.currentTarget as HTMLInputElement).checked)}
                  />
                  <label for={fid(p)}>{p.label}</label>
                {:else if p.kind === 'color'}
                  <span class="name">{p.label}</span>
                {:else}
                  <label for={fid(p)}>{p.label}</label>
                {/if}
                {#if p.status === 'planned'}<span class="badge" title="Saved in the report; PowerBIN does not draw it yet">Not drawn yet</span>{/if}
                {#if p.selector === 'none'}
                  <button
                    type="button"
                    class="reset"
                    disabled={!canEdit || (p.value == null && !p.unrecognized)}
                    aria-label={`Reset ${s.title} ${p.label}`}
                    title="Reset to default"
                    onclick={() => void resetAndRefocus(p)}
                  >Reset</button>
                {/if}
              </div>
              {#if p.unrecognized}
                <p class="note" id={fid(p, '-note')}>Set by an expression (kept as it is).</p>
              {/if}
              {#if p.kind === 'bool'}
                <!-- drawn in the head -->
              {:else if p.kind === 'number' || p.kind === 'integer' || p.kind === 'fontSize'}
                <input
                  id={fid(p)}
                  type="number"
                  min={p.min ?? undefined}
                  max={p.max ?? undefined}
                  step={p.kind === 'number' ? 'any' : 1}
                  value={typeof value === 'number' ? value : ''}
                  placeholder="Auto"
                  disabled={!canEdit}
                  onchange={(e) => commitNumber(p, e.currentTarget as HTMLInputElement)}
                />
              {:else if p.kind === 'text'}
                <input
                  id={fid(p)}
                  type="text"
                  value={typeof value === 'string' ? value : ''}
                  placeholder="Auto"
                  disabled={!canEdit}
                  onchange={(e) => {
                    const t = (e.currentTarget as HTMLInputElement).value
                    void apply(p, t === '' ? undefined : t)
                  }}
                />
              {:else if p.kind === 'enum'}
                {@const current = enumIndex(p, value)}
                <select
                  id={fid(p)}
                  disabled={!canEdit}
                  onchange={(e) => {
                    const v = (e.currentTarget as HTMLSelectElement).value
                    if (v === '') void apply(p, undefined)
                    else {
                      const o = p.options?.[Number(v)]
                      if (o) void apply(p, o.value)
                    }
                  }}
                >
                  <option value="" selected={current < 0}>{current < 0 ? enumPlaceholder(value) : 'Auto (default)'}</option>
                  {#each p.options ?? [] as o, i (i)}
                    <option value={String(i)} selected={i === current}>{o.label}</option>
                  {/each}
                </select>
              {:else if p.kind === 'fontFamily'}
                {@const family = typeof value === 'string' ? value : null}
                {@const fonts = catalog?.fonts ?? []}
                <select
                  id={fid(p)}
                  disabled={!canEdit}
                  aria-describedby={p.fontWarning ? fid(p, '-warn') : undefined}
                  onchange={(e) => {
                    const v = (e.currentTarget as HTMLSelectElement).value
                    void apply(p, v === '' ? undefined : v)
                  }}
                >
                  <option value="" selected={!family || !fonts.some((f) => f.toLowerCase() === family.toLowerCase())}>{family && !fonts.some((f) => f.toLowerCase() === family.toLowerCase()) ? `${family} (substitute font)` : 'Auto (theme)'}</option>
                  {#each fonts as f (f)}
                    <option value={f} selected={family?.toLowerCase() === f.toLowerCase()}>{f}</option>
                  {/each}
                </select>
                {#if p.fontWarning}<p class="warn" id={fid(p, '-warn')}>⚠ {p.fontWarning}</p>{/if}
              {:else if p.kind === 'color'}
                {#if p.selector === 'perMeasure'}
                  {#each p.series ?? [] as ser, i (i)}
                    <div class="series">
                      <div class="head">
                        <span>{ser.label}</span>
                        <button
                          type="button"
                          class="reset"
                          disabled={!canEdit || ser.value == null}
                          aria-label={`Reset ${p.label} of ${ser.label}`}
                          onclick={() => void apply(p, undefined, ser.selector)}
                        >Reset</button>
                      </div>
                      {@render colorEditor(p, ser.value, `${p.label} of ${ser.label}`, ser.selector, catalog?.themeColors?.[2 + i]?.hex)}
                    </div>
                  {:else}
                    <p class="note">Add a measure to set series colors.</p>
                  {/each}
                {:else}
                  {@render colorEditor(p, value, `${s.title} ${p.label}`)}
                {/if}
              {/if}
            </div>
          {/if}
        {/each}
      </div>
    </details>
  {:else}
    <p class="hint">{search.trim() ? 'No matching settings.' : 'No settings on this tab.'}</p>
  {/each}
{/if}

<style>
  .card {
    border-bottom: 1px solid var(--color-border);
  }

  summary {
    padding: 8px 2px;
    font-weight: 600;
    cursor: pointer;
  }

  summary:focus-visible,
  button:focus-visible,
  input:focus-visible,
  select:focus-visible {
    outline: 2px solid var(--color-focus, var(--color-brand));
    outline-offset: 1px;
  }

  .rows {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 2px 4px 10px 8px;
    font-size: 12px;
  }

  .row {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .head {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .head label,
  .head .name,
  .series .head span:first-child {
    flex: 1;
    color: var(--color-text-muted);
  }

  .badge {
    padding: 0 4px;
    border: 1px solid var(--color-border-strong);
    border-radius: 3px;
    color: var(--color-text-muted);
    font-size: 10px;
  }

  .reset {
    min-width: 24px;
    min-height: 24px;
    padding: 0 4px;
    border: none;
    background: transparent;
    color: var(--color-link, var(--color-brand));
    font-size: 11px;
    cursor: pointer;
  }

  .reset:disabled {
    color: var(--color-text-subtle);
    cursor: default;
  }

  input[type='text'],
  input[type='number'],
  select {
    height: 24px;
    min-width: 0;
    padding: 0 6px;
    border: 1px solid var(--color-border-strong);
    border-bottom-color: var(--color-border-accessible, var(--color-border-strong));
    border-radius: 3px;
    background: var(--color-surface, transparent);
    color: var(--color-text);
    font-size: 12px;
  }

  input[type='checkbox'] {
    margin: 0;
  }

  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 3px;
  }

  .swatch-btn {
    width: 24px;
    height: 24px;
    padding: 0;
    border: 1px solid var(--color-border-strong);
    border-radius: 2px;
    cursor: pointer;
  }

  .swatch-btn.selected {
    outline: 2px solid var(--color-text);
    outline-offset: 1px;
  }

  .hex-row {
    display: flex;
    gap: 4px;
    margin-top: 4px;
  }

  .hex-row input[type='color'] {
    width: 28px;
    height: 24px;
    padding: 0;
    border: 1px solid var(--color-border-strong);
  }

  .hex {
    flex: 1;
  }

  .series {
    margin: 2px 0 4px;
  }

  .note,
  .warn {
    margin: 0;
    color: var(--color-text-muted);
    font-size: 11px;
  }

  .warn {
    color: var(--color-warning-text, var(--color-text));
  }

  .planned .head label {
    font-style: italic;
  }

  .hint {
    margin: 10px 0;
    color: var(--color-text-subtle);
    font-size: 12px;
    font-style: italic;
  }

  .error {
    color: var(--color-danger);
    font-size: 12px;
  }
</style>
