// Paint sequencing for toasts. A success toast fired in the same task as
// the state change it announces paints before the UI it describes:
// SweetAlert inserts its DOM synchronously, while Svelte commits the new
// state in a microtask and the canvas repaints a frame later, so the user
// read "Imported …" over the old screen. Toasts therefore wait for the
// commit (`tick`) and one painted frame — sequencing, not a cosmetic
// delay: the toast appears in the first frame after the change is on
// screen, never before it.

/** Schedules `cb` for the next animation frame. */
export type FrameScheduler = (cb: () => void) => void

const defaultFrame: FrameScheduler = (cb) => {
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => cb())
  else setTimeout(cb, 0)
}

/**
 * Resolves after the browser has painted the current DOM: the first
 * frame callback runs before that frame's paint, the second runs after
 * it, so awaiting two frames means the committed state is on screen.
 */
export function afterPaint(frame: FrameScheduler = defaultFrame): Promise<void> {
  return new Promise((resolve) => frame(() => frame(resolve)))
}

/**
 * Serialises toast display behind the UI commit + paint. Every toast
 * goes through one gate so their order is the order they were raised in
 * (an error raised after a success can never be overwritten by that
 * success arriving late), and none is shown before the state change it
 * announces has been committed and painted.
 */
export class ToastGate {
  private chain: Promise<void> = Promise.resolve()
  private commit: () => Promise<void>
  private frame: FrameScheduler

  constructor(commit: () => Promise<void>, frame: FrameScheduler = defaultFrame) {
    this.commit = commit
    this.frame = frame
  }

  show(display: () => void): void {
    this.chain = this.chain.then(async () => {
      try {
        await this.commit()
        await afterPaint(this.frame)
      } catch {
        // A failed commit/paint wait must not swallow the message or
        // wedge every later toast behind a rejected chain.
      }
      display()
    })
  }
}
