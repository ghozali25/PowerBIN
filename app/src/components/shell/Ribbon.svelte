<script lang="ts">
  import Icon from '../Icon.svelte'
  import Menu from './Menu.svelte'
  import { tick } from 'svelte'
  import { ribbonCompactGroups, ribbonTabScrollLeft, type MenuItem, type RibbonButton, type RibbonGroup, type RibbonTab } from '../../lib/shell'

  // Desktop-style ribbon: File (opens the backstage) + view-dependent tabs (contextual tabs in
  // the accent color), groups of large / small buttons with their label underneath, and the
  // collapse chevron. Collapsed, a tab click shows the body floating over the content. When the
  // window is too narrow, groups collapse from the right into one dropdown button each, as
  // Desktop's ribbon does.
  let {
    tabs,
    active,
    collapsed,
    onselect,
    onfile,
    ontogglecollapse,
    onunavailable,
  }: {
    tabs: RibbonTab[]
    active: string
    collapsed: boolean
    onselect: (id: string) => void
    onfile: () => void
    ontogglecollapse: () => void
    /** A greyed-out button was clicked: explain why it cannot run. */
    onunavailable: (label: string, reason: string) => void
  } = $props()

  let floating = $state(false)
  let menu = $state<{ items: MenuItem[]; x: number; y: number; label: string } | null>(null)
  /** The menu a mousedown just closed, and when: the click that
   *  follows it on the same split button is the reader toggling it
   *  shut, not reopening it (Menu closes on mousedown-capture, so
   *  without this the second click always reopened Get data). */
  let closedMenuLabel = ''
  let closedMenuAt = 0
  function closeMenu() {
    if (menu) { closedMenuLabel = menu.label; closedMenuAt = Date.now() }
    menu = null
  }
  let root = $state<HTMLDivElement | null>(null)

  const tab = $derived(tabs.find((t) => t.id === active) ?? tabs[0] ?? null)
  const showBody = $derived(!collapsed || floating)

  // Group widths measured while expanded, per tab and group; the compacted groups.
  const COMPACT_WIDTH = 74
  const RESERVED = 44
  let body = $state<HTMLDivElement | null>(null)
  let bodyWidth = $state(0)
  let natural = $state<Record<string, number>>({})
  // The measured-width key carries what decides a group's width
  // (button labels/sizes, field label/width, theme name), not just
  // the control count: a contextual tab whose labels changed at
  // the same count kept the old group's width, so the body either
  // clipped its right groups or compacted ones that now fit.
  const controlSig = (g: RibbonGroup) =>
    g.controls.map((c) =>
      c.kind === 'button' ? `b:${c.label}:${c.size}:${c.iconOnly ? 1 : 0}:${c.split ? 1 : 0}`
      : c.kind === 'stack' ? `s:${c.row ? 1 : 0}:${c.items.map((b) => `${b.label}:${b.size}:${b.iconOnly ? 1 : 0}`).join(',')}`
      : c.kind === 'field' ? `f:${c.label}:${c.width ?? 150}`
      : `t:${c.theme?.customTheme ?? c.theme?.name ?? c.theme?.baseTheme ?? ''}`,
    ).join('|')
  const key = (g: RibbonGroup) => `${tab?.id}:${g.id}:${controlSig(g)}`
  const compact = $derived.by(() => {
    if (!tab || bodyWidth <= 0) return new Set<string>()
    const groups = tab.groups
    if (groups.some((g) => natural[key(g)] === undefined)) return new Set<string>()
    // Convert Style and Back to view stay directly clickable: compacting
    // them hid both behind an ambiguous group menu at normal widths.
    return ribbonCompactGroups(
      groups.map((g) => ({ id: g.id, natural: natural[key(g)] })),
      bodyWidth,
      { compactWidth: COMPACT_WIDTH, reserved: RESERVED, keep: ['style', 'backToView'] },
    )
  })

  // Measure the groups rendered expanded (after each render of the body).
  $effect(() => {
    void tab
    void compact
    void showBody
    void tick().then(() => {
      if (!body || !tab) return
      const next = { ...natural }
      let changed = false
      for (const el of body.querySelectorAll<HTMLElement>('.group[data-group]')) {
        if (el.dataset.compact === 'true') continue
        const g = tab.groups.find((x) => x.id === el.dataset.group)
        if (!g) continue
        const w = el.offsetWidth
        if (next[key(g)] !== w) {
          next[key(g)] = w
          changed = true
        }
      }
      if (changed) natural = next
    })
  })

  /** The menu of a compacted group: its buttons (and their own menus), read-only fields. */
  function groupMenu(g: RibbonGroup): MenuItem[] {
    const items: MenuItem[] = []
    const add = (b: RibbonButton) => {
      if (b.menu && !b.split) {
        items.push({ header: true, label: b.label }, ...b.menu)
      } else {
        items.push({ label: b.label, icon: b.icon, enabled: b.enabled, title: b.title, unavailable: b.unavailable, checked: b.pressed, onclick: b.onclick })
        if (b.menu) items.push(...b.menu.map((m) => ({ ...m })))
      }
    }
    for (const c of g.controls) {
      if (c.kind === 'button') add(c)
      else if (c.kind === 'stack') c.items.forEach(add)
      else if (c.kind === 'field' && c.options && c.onchange) {
        const change = c.onchange
        items.push({ header: true, label: c.label }, ...c.options.map((o): MenuItem => ({ label: o.label, checked: o.value === c.value, onclick: () => change(o.value) })))
      } else if (c.kind === 'field') items.push({ label: `${c.label}: ${c.value}`, icon: c.icon, enabled: false, title: c.oncommit ? 'Widen the window to edit it' : 'Read-only' })
      else items.push({ label: `Theme: ${c.theme?.customTheme ?? c.theme?.name ?? c.theme?.baseTheme ?? 'Default'}`, icon: 'themeGallery', enabled: false })
    }
    return items
  }

  function firstIcon(g: RibbonGroup) {
    for (const c of g.controls) {
      if (c.kind === 'button') return c.icon
      if (c.kind === 'stack' && c.items[0]) return c.items[0].icon
    }
    return 'more' as const
  }

  function openGroupMenu(g: RibbonGroup, event: MouseEvent) {
    const r = (event.currentTarget as HTMLElement).getBoundingClientRect()
    menu = { items: groupMenu(g), x: r.left, y: r.bottom + 2, label: g.label }
  }

  function selectTab(id: string) {
    onselect(id)
    if (collapsed) floating = !(floating && id === active)
  }

  function openMenu(b: RibbonButton, anchor: HTMLElement) {
    if (!b.menu) return
    if (menu?.label === b.label || (closedMenuLabel === b.label && Date.now() - closedMenuAt < 350)) {
      menu = null
      closedMenuLabel = ''
      return
    }
    if (!b.menu.some((m) => m.enabled !== false && !m.header && !m.separator)) {
      const first = b.menu.find((m) => !m.header && !m.separator)
      onunavailable(b.label, first?.unavailable ?? first?.title ?? b.unavailable ?? b.title ?? 'Not available in PowerBIN (yet).')
      return
    }
    const r = anchor.getBoundingClientRect()
    menu = { items: b.menu, x: r.left, y: r.bottom + 2, label: b.label }
  }

  function press(b: RibbonButton, event: MouseEvent) {
    if (!b.enabled) {
      onunavailable(b.label, b.unavailable ?? b.title ?? 'Not available in PowerBIN (yet).')
      return
    }
    const anchor = event.currentTarget as HTMLElement
    if (b.menu && !b.split) {
      openMenu(b, anchor.closest('.btn-wrap') ?? anchor)
      return
    }
    b.onclick?.()
    floating = false
  }

  function closeFloating(event: MouseEvent) {
    if (floating && root && !root.contains(event.target as Node)) floating = false
  }

  function tabKeydown(event: KeyboardEvent) {
    if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return
    const ids = tabs.map((t) => t.id)
    if (!ids.length) return
    const i = Math.max(0, ids.indexOf(active))
    const nextIndex =
      event.key === 'Home' ? 0
      : event.key === 'End' ? ids.length - 1
      : (i + (event.key === 'ArrowRight' ? 1 : ids.length - 1)) % ids.length
    const next = ids[nextIndex]
    if (!next) return
    event.preventDefault()
    onselect(next)
    // Focus follows selection: arrows used to switch the tab while
    // focus stayed on the old one, so the next arrow jumped from a
    // tab that was no longer selected.
    const buttons = (event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role="tab"]')
    buttons[nextIndex]?.focus()
  }

  $effect(() => {
    if (!collapsed) floating = false
  })

  // The tab strip scrolls at narrow widths (contextual tabs): keep
  // the selected tab inside it instead of clipped off the right.
  let tabsEl = $state<HTMLDivElement | null>(null)
  function revealSelectedTab() {
    const el = tabsEl
    const sel = el?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
    if (!el || !sel) return
    el.scrollLeft = ribbonTabScrollLeft({
      scrollLeft: el.scrollLeft,
      clientWidth: el.clientWidth,
      tabLeft: sel.offsetLeft - el.offsetLeft,
      tabWidth: sel.offsetWidth,
    })
  }
  $effect(() => {
    void active
    void tabs
    void tick().then(revealSelectedTab)
  })
</script>

<svelte:window onmousedown={closeFloating} onresize={revealSelectedTab} />

{#snippet ribbonButton(b: RibbonButton)}
  {@const menuEnabled = !!b.menu && b.menu.some((m) => m.enabled !== false && !m.header && !m.separator)}
  {#if b.split && b.menu && b.size === 'large'}
    <!-- Large split button, as in Desktop: the icon runs the command, the label opens the menu. -->
    <span class="btn-wrap large split">
      <button class="btn split-top" aria-disabled={!b.enabled} class:unavailable={!b.enabled} title={b.title ?? b.label} onclick={(e) => press(b, e)} aria-label={b.label}>
        <Icon name={b.icon} size={32} />
      </button>
      <button
        class="btn split-bottom"
        aria-disabled={!menuEnabled}
        title={`${b.label} options`}
        aria-haspopup="menu"
        aria-expanded={menu?.label === b.label}
        onclick={(e) => openMenu(b, (e.currentTarget as HTMLElement).closest('.btn-wrap') as HTMLElement)}
      >
        <span class="label">{b.label}<span class="caret"><Icon name="chevronDown" size={10} /></span></span>
      </button>
    </span>
  {:else}
    <span class="btn-wrap {b.size}" class:split={b.split && b.menu}>
      <button
        class="btn {b.size}"
        class:pressed={b.pressed}
        aria-disabled={!b.enabled} class:unavailable={!b.enabled}
        title={b.title ?? b.label}
        aria-pressed={b.pressed === undefined ? undefined : b.pressed}
        aria-haspopup={b.menu && !b.split ? 'menu' : undefined}
        onclick={(e) => press(b, e)}
      >
        <Icon name={b.icon} size={b.size === 'large' ? 32 : 16} />
        <span class="label" class:icon-only={b.iconOnly}>
          {b.label}{#if b.menu && !b.split}<span class="caret"><Icon name="chevronDown" size={10} /></span>{/if}
        </span>
        {#if b.iconOnly && b.menu && !b.split}<span class="caret"><Icon name="chevronDown" size={10} /></span>{/if}
      </button>
      {#if b.split && b.menu}
        <button
          class="arrow {b.size}"
          aria-disabled={!menuEnabled}
          title={`${b.label} options`}
          aria-haspopup="menu"
          aria-expanded={menu?.label === b.label}
          aria-label={`${b.label} options`}
          onclick={(e) => openMenu(b, (e.currentTarget as HTMLElement).closest('.btn-wrap') as HTMLElement)}
        >
          <Icon name="chevronDown" size={10} />
        </button>
      {/if}
    </span>
  {/if}
{/snippet}

<div class="ribbon" class:collapsed bind:this={root}>
  <div class="tabs" role="tablist" aria-label="Ribbon" tabindex="-1" onkeydown={tabKeydown} bind:this={tabsEl}>
    <button class="tab file" onclick={onfile} title="File: open, recent files, options and about (backstage)">File</button>
    {#each tabs as t (t.id)}
      <button
        role="tab"
        class="tab"
        class:active={showBody && t.id === tab?.id}
        class:selected={t.id === tab?.id}
        class:contextual={t.contextual}
        aria-selected={t.id === tab?.id}
        onclick={() => selectTab(t.id)}
        ondblclick={ontogglecollapse}
      >
        {t.label}
      </button>
    {/each}
  </div>

  {#if showBody && tab}
    <div class="body" class:floating role="tabpanel" aria-label={tab.label} bind:this={body} bind:clientWidth={bodyWidth}>
      {#each tab.groups as g (g.id)}
        {#if compact.has(g.id)}
          <div class="group" role="group" aria-label={g.label} data-group={g.id} data-compact="true">
            <div class="controls">
              <span class="btn-wrap large">
                <button class="btn large" onclick={(e) => openGroupMenu(g, e)} title={`${g.label} (more commands)`} aria-haspopup="menu">
                  <Icon name={firstIcon(g)} size={32} />
                  <span class="label">{g.label}<span class="caret"><Icon name="chevronDown" size={10} /></span></span>
                </button>
              </span>
            </div>
            <div class="group-label">{g.label}</div>
          </div>
        {:else}
        <div class="group" role="group" aria-label={g.label} data-group={g.id}>
          <div class="controls">
            {#each g.controls as c (c.id)}
              {#if c.kind === 'button'}
                {@render ribbonButton(c)}
              {:else if c.kind === 'stack'}
                <div class="stack" class:row={c.row}>
                  {#each c.items as b (b.id)}
                    {@render ribbonButton(b)}
                  {/each}
                </div>
              {:else if c.kind === 'field' && c.options && c.onchange}
                {@const change = c.onchange}
                <label class="field" title={c.title ?? `${c.label}: ${c.value}`}>
                  {#if c.icon}<Icon name={c.icon} size={16} />{/if}
                  <span class="field-label">{c.label}</span>
                  <!-- The list shows the model's value: a change shows once it is applied, a refused one never. -->
                  <select
                    value={c.value}
                    style:width={`${c.width ?? 150}px`}
                    aria-label={c.label}
                    onchange={(e) => {
                      const next = e.currentTarget.value
                      e.currentTarget.value = c.value
                      change(next)
                    }}
                  >
                    {#each c.options as o (o.value)}
                      <option value={o.value}>{o.label}</option>
                    {/each}
                  </select>
                </label>
              {:else if c.kind === 'field' && c.oncommit}
                {@const commit = c.oncommit}
                <label class="field" title={c.title ?? c.label}>
                  {#if c.icon}<Icon name={c.icon} size={16} />{/if}
                  <span class="field-label">{c.label}</span>
                  <!-- Shows the model's value again after a commit: a change shows once it is applied, a refused one never. -->
                  <input
                    value={c.value}
                    spellcheck="false"
                    autocomplete="off"
                    style:width={`${c.width ?? 150}px`}
                    aria-label={c.label}
                    onkeydown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        e.currentTarget.blur()
                      } else if (e.key === 'Escape') {
                        e.preventDefault()
                        e.currentTarget.value = c.value
                        e.currentTarget.blur()
                      }
                    }}
                    onblur={(e) => {
                      const next = e.currentTarget.value.trim()
                      e.currentTarget.value = c.value
                      if (next !== '' && next !== c.value) commit(next)
                    }}
                  />
                </label>
              {:else if c.kind === 'field'}
                <label class="field" title={c.title ?? `${c.label}: ${c.value} (read-only)`}>
                  {#if c.icon}<Icon name={c.icon} size={16} />{/if}
                  <span class="field-label">{c.label}</span>
                  <input value={c.value} readonly style:width={`${c.width ?? 150}px`} aria-label={c.label} />
                </label>
              {:else if c.kind === 'themes'}
                {@const colors = c.theme?.dataColors ?? []}
                <div class="themes" title={c.theme ? `Current theme: ${c.theme.name ?? c.theme.customTheme ?? c.theme.baseTheme ?? 'default'} (read-only)` : 'No report'}>
                  <div class="theme-tile selected" style:background={c.theme?.background ?? '#ffffff'} style:color={c.theme?.foreground ?? '#252423'}>
                    <span class="aa">Aa</span>
                    <span class="bars">
                      {#each (colors.length > 0 ? colors : ['#c8c8c8', '#b0b0b0', '#989898', '#808080', '#686868', '#505050']).slice(0, 6) as color, i (i)}
                        <span style:background={color} style:height={`${40 + ((i * 37) % 55)}%`}></span>
                      {/each}
                    </span>
                  </div>
                  <span class="theme-name">{c.theme?.customTheme ?? c.theme?.name ?? c.theme?.baseTheme ?? 'Default'}{c.theme?.customTheme ? ' (custom)' : ''}</span>
                </div>
              {/if}
            {/each}
          </div>
          <div class="group-label">{g.label}</div>
        </div>
        {/if}
      {/each}
      <button class="collapse" onclick={ontogglecollapse} title={collapsed ? 'Pin the ribbon (Ctrl+F1)' : 'Collapse the ribbon (Ctrl+F1)'} aria-label={collapsed ? 'Pin the ribbon' : 'Collapse the ribbon'}>
        <Icon name={collapsed ? 'chevronDown' : 'chevronUp'} size={14} />
      </button>
    </div>
  {/if}
</div>

{#if menu}
  <Menu items={menu.items} x={menu.x} y={menu.y} label={menu.label} onclose={closeMenu} {onunavailable} />
{/if}

<style>
  .ribbon {
    position: relative;
    z-index: 40;
    flex: none;
    background: var(--color-ribbon-deep);
    color: var(--color-ribbon-text);
  }

  .tabs {
    display: flex;
    align-items: stretch;
    gap: 2px;
    height: var(--ribbon-tabs-height);
    padding: 0 8px;
    /* Contextual tabs overflow a narrow window: scroll the strip
       (selected tab revealed by revealSelectedTab) instead of
       wrapping labels to two lines or clipping the last tabs. */
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: none;
    background: var(--color-ribbon-deep);
  }

  .tab {
    position: relative;
    flex: none;
    padding: 0 12px;
    white-space: nowrap;
    border: none;
    background: transparent;
    color: var(--color-ribbon-text);
    font-size: 14px;
    cursor: pointer;
  }

  .tab:hover {
    background: var(--color-ribbon-hover);
  }

  /* Selected, not only active: collapsed, .active is off (no body
     shown) and the selected tab lost its underline entirely. */
  .tab.selected::after {
    content: '';
    position: absolute;
    right: 12px;
    bottom: 3px;
    left: 12px;
    height: 3px;
    border-radius: 2px;
    background: var(--color-accent); /* PowerBIN orange active-tab underline */
  }

  .tab.selected {
    font-weight: 600;
  }

  .tab.contextual {
    color: #ffb37a;
  }

  .tab.file {
    padding: 0 14px;
  }

  .body {
    position: relative;
    display: flex;
    align-items: stretch;
    height: var(--ribbon-body-height);
    padding: 4px 6px 0 6px;
    /* Last resort when even every compactable group collapsed
       still overflows (very narrow): scroll to the right groups
       instead of clipping them unreachable. */
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: none;
    border-top: 1px solid var(--color-ribbon-border);
    border-bottom: 1px solid var(--color-ribbon-border);
    background: var(--color-ribbon);
    color: var(--color-ribbon-text);
  }

  .body.floating {
    position: absolute;
    top: var(--ribbon-tabs-height);
    right: 0;
    left: 0;
    box-shadow: 0 6px 12px rgb(0 0 0 / 0.14);
  }

  .group {
    display: flex;
    flex: none;
    flex-direction: column;
    padding: 0 6px;
    border-right: 1px solid var(--color-ribbon-border);
  }

  .controls {
    display: flex;
    flex: 1;
    align-items: flex-start;
    gap: 2px;
    min-height: 0;
  }

  .group-label {
    padding: 2px 0 4px;
    overflow: hidden;
    color: var(--color-ribbon-muted);
    font-size: 11px;
    text-align: center;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* A compacted group is exactly the width the compaction maths
     reserves (COMPACT_WIDTH): a long group label ("Visualizations")
     or two-line button label used to widen it past 74px, so the
     body still overflowed and clipped its right groups. */
  .group[data-compact='true'] {
    width: 74px;
  }

  .group[data-compact='true'] .btn.large {
    max-width: 62px;
  }

  .stack {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .stack.row {
    flex-direction: row;
    margin: 2px 4px;
  }

  .stack.row .btn.small {
    position: relative;
    gap: 0;
    padding: 0 4px;
  }

  /* Icon-only buttons keep their label for screen readers (and the e2e checks). */
  .label.icon-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .btn-wrap {
    display: inline-flex;
    border: 1px solid transparent;
    border-radius: 4px;
  }

  .btn-wrap.large {
    flex-direction: column;
  }

  .btn-wrap.split:hover:has(button:not(.unavailable)) {
    border-color: var(--color-ribbon-border);
  }

  .btn {
    display: flex;
    align-items: center;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: var(--color-ribbon-text);
    cursor: pointer;
  }

  .btn.large {
    flex-direction: column;
    justify-content: flex-start;
    gap: 2px;
    min-width: 46px;
    /* 96px: two-line labels like "How to create a theme" / "Page background"
       were ellipsised at 84px even at 1600px wide. */
    max-width: 96px;
    height: 66px;
    padding: 3px 4px 0;
    font-size: 12px;
    line-height: 1.2;
  }

  .btn.small {
    gap: 6px;
    height: 22px;
    padding: 0 6px 0 4px;
    font-size: 12px;
    white-space: nowrap;
  }

  .btn:hover:not(.unavailable),
  .arrow:hover:not([aria-disabled='true']) {
    background: var(--color-ribbon-hover);
  }

  .btn:active:not(.unavailable),
  .arrow:active:not([aria-disabled='true']) {
    background: var(--color-ribbon-selected);
  }

  .btn.pressed {
    background: var(--color-ribbon-selected);
    box-shadow: inset 0 -2px 0 var(--color-brand);
  }

  .btn.unavailable,
  .arrow[aria-disabled='true'] {
    color: #7286a6;
    cursor: default;
  }

  .btn.large .label {
    display: -webkit-box;
    overflow: hidden;
    text-align: center;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
  }

  .caret {
    display: inline-flex;
    margin-left: 2px;
    vertical-align: middle;
  }

  .arrow {
    display: grid;
    place-items: center;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: var(--color-ribbon-text);
    cursor: pointer;
  }

  .split-top {
    justify-content: center;
    min-width: 54px;
    height: 36px;
    padding-top: 3px;
    border-radius: 4px 4px 0 0;
  }

  .split-bottom {
    justify-content: center;
    max-width: 84px;
    height: 30px;
    padding: 0 4px;
    border-radius: 0 0 4px 4px;
    font-size: 12px;
    line-height: 1.2;
  }

  .split-bottom .label {
    display: -webkit-box;
    overflow: hidden;
    text-align: center;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
  }

  .arrow.small {
    width: 16px;
  }

  .field {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 24px;
    margin: 2px 4px;
    color: var(--color-ribbon-muted);
    font-size: 12px;
  }

  .controls:has(.field) {
    flex-direction: column;
    flex-wrap: wrap;
    max-height: 70px;
    align-content: flex-start;
  }

  .field-label {
    min-width: 72px;
    white-space: nowrap;
  }

  .field input,
  .field select {

    height: 22px;
    padding: 0 6px;
    border: 1px solid var(--color-border-strong);
    border-radius: 3px;
    background: var(--color-ribbon-deep);
    color: var(--color-ribbon-text);
    font-size: 12px;
  }

  .themes {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    padding: 2px 6px 0;
  }

  .theme-tile {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    width: 74px;
    height: 46px;
    padding: 2px 5px 3px;
    border: 1px solid var(--color-border-strong);
    border-radius: 3px;
  }

  .theme-tile.selected {
    outline: 2px solid var(--color-brand);
    outline-offset: 1px;
  }

  .aa {
    font-size: 11px;
    line-height: 1;
  }

  .bars {
    display: flex;
    align-items: flex-end;
    gap: 2px;
    height: 24px;
  }

  .bars span {
    flex: 1;
    border-radius: 1px 1px 0 0;
  }

  .theme-name {
    max-width: 100px;
    overflow: hidden;
    color: var(--color-ribbon-muted);
    font-size: 11px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .collapse {
    /* Sticky, not absolute: the body can scroll horizontally at
       very narrow widths, and an absolute chevron scrolled away
       with the groups instead of staying at the right edge. */
    position: sticky;
    right: 6px;
    align-self: flex-end;
    flex: none;
    margin: 0 0 4px auto;
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    border: none;
    border-radius: 3px;
    /* Opaque: groups scroll under the sticky chevron. */
    background: var(--color-ribbon);
    color: var(--color-ribbon-muted);
    cursor: pointer;
  }

  .collapse:hover {
    background: var(--color-ribbon-hover);
  }
</style>
