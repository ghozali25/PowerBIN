<script lang="ts">
  import { onMount } from 'svelte'
  import Icon from '../Icon.svelte'
  import type { MenuItem } from '../../lib/shell'

  // Popup menu (ribbon dropdowns, context menus): fixed at (x, y), kept inside the window,
  // closed by Esc, a click outside or choosing an item.
  let {
    items,
    x,
    y,
    onclose,
    label = 'Menu',
    onunavailable,
  }: { items: MenuItem[]; x: number; y: number; onclose: () => void; label?: string; onunavailable?: (label: string, reason: string) => void } = $props()

  let menu = $state<HTMLDivElement | null>(null)
  let left = $state(0)
  let top = $state(0)

  $effect(() => {
    const el = menu
    if (!el) return
    const rect = el.getBoundingClientRect()
    left = Math.max(4, Math.min(x, window.innerWidth - rect.width - 4))
    top = Math.max(4, Math.min(y, window.innerHeight - rect.height - 4))
  })

  let opener: HTMLElement | null = null
  onMount(() => {
    // Esc/Tab return focus to the button that opened the menu instead
    // of dropping it on <body> (keyboard users lost their place).
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    menu?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
    const down = (event: MouseEvent) => {
      if (menu && !menu.contains(event.target as Node)) onclose()
    }
    // Registered after the click that opened the menu has finished.
    const timer = setTimeout(() => window.addEventListener('mousedown', down, true))
    return () => {
      clearTimeout(timer)
      window.removeEventListener('mousedown', down, true)
    }
  })

  function closeAndRefocus() {
    onclose()
    opener?.focus()
  }

  function keydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation()
      closeAndRefocus()
      return
    }
    if (event.key === 'Tab') {
      // Tab leaves the menu: close it instead of leaving it floating
      // over the canvas while focus moves on behind it.
      closeAndRefocus()
      return
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const buttons = [...(menu?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])]
    if (!buttons.length) return
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const next =
      event.key === 'Home' ? 0
      : event.key === 'End' ? buttons.length - 1
      : event.key === 'ArrowDown' ? (i + 1) % buttons.length
      : (i - 1 + buttons.length) % buttons.length
    buttons[next]?.focus()
  }

  /** Esc closes the menu even when no item has the focus (every item disabled). */
  function windowKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation()
      closeAndRefocus()
    }
  }

  function choose(item: MenuItem) {
    onclose()
    if (item.enabled === false) {
      onunavailable?.(item.label, item.unavailable ?? item.title ?? 'Not available in PowerBIN (yet).')
      return
    }
    item.onclick?.()
  }
</script>

<svelte:window onkeydown={windowKeydown} onresize={onclose} />

<div class="menu" role="menu" aria-label={label} tabindex="-1" bind:this={menu} style:left={`${left}px`} style:top={`${top}px`} onkeydown={keydown}>
  {#each items as item, i (i)}
    {#if item.separator}
      <hr />
    {:else if item.header}
      <div class="header">{item.label}</div>
    {:else}
      <button role="menuitem" class:unavailable={item.enabled === false} aria-disabled={item.enabled === false} title={item.title} onclick={() => choose(item)}>
        <span class="check">{#if item.checked}<Icon name="check" size={14} />{/if}</span>
        {#if item.icon}<Icon name={item.icon} size={16} />{:else}<span class="no-icon"></span>{/if}
        <span class="text">{item.label}</span>
      </button>
    {/if}
  {/each}
</div>

<style>
  .menu {
    position: fixed;
    z-index: 300;
    display: flex;
    flex-direction: column;
    /* Never wider than the window: at a narrow width the 200px
       floor pushed the menu's right edge (and its labels) off
       screen, where the clamp in the effect could not pull it back. */
    min-width: min(200px, calc(100vw - 8px));
    max-width: min(360px, calc(100vw - 8px));
    max-height: calc(100vh - 8px);
    overflow: auto;
    padding: 4px 0;
    border: 1px solid var(--color-border-strong);
    border-radius: 4px;
    background: var(--color-pane);
    box-shadow: 0 8px 16px rgb(0 0 0 / 0.14), 0 0 2px rgb(0 0 0 / 0.12);
    font-size: 13px;
  }

  .menu:focus {
    outline: none;
  }

  button {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 30px;
    padding: 4px 14px 4px 6px;
    border: none;
    background: transparent;
    text-align: left;
    cursor: pointer;
  }

  button:hover:not(.unavailable),
  button:focus-visible {
    background: var(--color-hover);
    outline: none;
  }

  button.unavailable {
    /* Readable grey, not the disabled ink: the label plus its reason
       (title / click message) is the explanation for the dead item. */
    color: var(--color-text-muted);
    cursor: default;
  }

  .check {
    display: inline-flex;
    flex: none;
    width: 14px;
    color: var(--color-brand);
  }

  .no-icon {
    flex: none;
    width: 16px;
  }

  .text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .header {
    padding: 6px 14px 2px 44px;
    overflow: hidden;
    color: var(--color-text-muted);
    font-size: 12px;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  hr {
    width: 100%;
    margin: 4px 0;
    border: none;
    border-top: 1px solid var(--color-border);
  }
</style>
