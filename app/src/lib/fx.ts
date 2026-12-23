// Bklit effects, ported faithfully from ali's PowerBA canvas implementations
// (js/bklit-catalog.js: particleLine, fxLightband, fxAurora, fxGlitch,
// fxGlyph, fxSparks, fxGlow). These are live requestAnimationFrame loops
// drawn on a transparent canvas over the chart — particles travel the line,
// the light band sweeps, aurora strands wave, glitch bars tear, glyphs rain
// inside the slices, sparks orbit the ring, the warm glow pulses. Static
// SVG dots are not an effect; this is the real thing.

import type { ChartData } from './animated.ts'

const PAL = ['#118dff', '#12b5a5', '#ff8a3d', '#7c5cff', '#e5488c', '#f5b301', '#22a06b', '#4cc3ff', '#8d6e63', '#90a4ae']

export const FX_IDS = ['particle', 'fx-lightband', 'fx-aurora', 'fx-glitch', 'fx-glyph', 'fx-sparks', 'fx-glow'] as const

type Ctx = CanvasRenderingContext2D

function smooth(ctx: Ctx, pts: [number, number][]) {
  ctx.beginPath()
  pts.forEach((p, i) => {
    if (!i) ctx.moveTo(p[0], p[1])
    else {
      const q = pts[i - 1]
      const mx = (q[0] + p[0]) / 2
      ctx.bezierCurveTo(mx, q[1], mx, p[1], p[0], p[1])
    }
  })
}

function grad(ctx: Ctx, y0: number, y1: number, c: string, a: number) {
  const g = ctx.createLinearGradient(0, y0, 0, y1)
  g.addColorStop(0, c + Math.round(a * 255).toString(16).padStart(2, '0'))
  g.addColorStop(1, c + '05')
  return g
}

interface Frame {
  ctx: Ctx
  w: number
  h: number
  vals: number[]
  labels: string[]
  max: number
  pal: string[]
  top: number
  pointer?: { x: number; y: number } | null
}

function axes(f: Frame) {
  const L = 52, R = 18, T = f.top + 6, B = 26
  return { L, R, T, B, pw: f.w - L - R, ph: f.h - T - B }
}
function linePts(f: Frame): { a: ReturnType<typeof axes>; pts: [number, number][] } {
  const a = axes(f)
  const n = Math.max(f.vals.length, 2)
  return {
    a,
    pts: f.vals.map((v, i) => [a.L + (a.pw * i) / (n - 1), a.T + a.ph - (a.ph * v) / f.max] as [number, number]),
  }
}
function at(pts: [number, number][], fr: number): [number, number] {
  const x = fr * (pts.length - 1)
  const i = Math.min(pts.length - 2, Math.max(0, Math.floor(x)))
  const r = x - i
  return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * r, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * r]
}

/** Particle Line: 46 particles stream along the series line. */
function particle(f: Frame, t: number) {
  const { a, pts } = linePts(f)
  void a
  smooth(f.ctx, pts)
  f.ctx.strokeStyle = f.pal[3] + '55'
  f.ctx.lineWidth = 2
  f.ctx.stroke()
  for (let i = 0; i < 46; i++) {
    const fr = (t * 0.0016 + i / 46) % 1
    let [x, y] = at(pts, fr)
    // Drag across the line (bklit Fig. 01): particles near the pointer
    // scatter away from it, then settle back onto the line.
    if (f.pointer) {
      const dx = x - f.pointer.x
      const dy = y - f.pointer.y
      const d = Math.hypot(dx, dy)
      if (d < 80 && d > 0.01) {
        const push = ((80 - d) / 80) * 46
        x += (dx / d) * push + Math.sin(t * 0.01 + i * 2.7) * 6
        y += (dy / d) * push + Math.cos(t * 0.013 + i * 1.9) * 6
      }
    }
    f.ctx.fillStyle = f.pal[i % 4]
    f.ctx.globalAlpha = 0.35 + 0.65 * Math.sin(fr * Math.PI)
    f.ctx.beginPath()
    f.ctx.arc(x, y, 2.4, 0, 7)
    f.ctx.fill()
  }
  f.ctx.globalAlpha = 1
}

/** Light Band: a glowing band of light travels along the area line. */
function lightband(f: Frame, t: number) {
  const { a, pts } = linePts(f)
  smooth(f.ctx, pts)
  f.ctx.lineTo(a.L + a.pw, a.T + a.ph)
  f.ctx.lineTo(a.L, a.T + a.ph)
  f.ctx.closePath()
  f.ctx.fillStyle = grad(f.ctx, a.T, a.T + a.ph, f.pal[3], 0.35)
  f.ctx.fill()
  smooth(f.ctx, pts)
  f.ctx.strokeStyle = f.pal[3]
  f.ctx.lineWidth = 2.5
  f.ctx.stroke()
  const fr = (t * 0.00022) % 1
  const [x, y] = at(pts, fr)
  const g = f.ctx.createRadialGradient(x, y, 0, x, y, 90)
  g.addColorStop(0, 'rgba(255,255,255,.85)')
  g.addColorStop(0.35, 'rgba(167,139,250,.45)')
  g.addColorStop(1, 'rgba(167,139,250,0)')
  f.ctx.fillStyle = g
  f.ctx.beginPath()
  f.ctx.arc(x, y, 90, 0, 7)
  f.ctx.fill()
  f.ctx.fillStyle = '#fff'
  f.ctx.beginPath()
  f.ctx.arc(x, y, 4, 0, 7)
  f.ctx.fill()
}

/** Aurora Strands: four glowing strands wave around the series line. */
function aurora(f: Frame, t: number) {
  const { a, pts } = linePts(f)
  const cols = ['#22d3ee', '#a78bfa', '#34d399', '#f472b6']
  cols.forEach((c, k) => {
    f.ctx.beginPath()
    pts.forEach((p, i) => {
      const y = Math.max(a.T + 3, Math.min(a.T + a.ph - 3, p[1] + Math.sin(t * 0.0016 + i * 0.55 + k * 1.7) * (7 + k * 4)))
      if (i) f.ctx.lineTo(p[0], y)
      else f.ctx.moveTo(p[0], y)
    })
    f.ctx.strokeStyle = c
    f.ctx.globalAlpha = 0.75
    f.ctx.lineWidth = 2.4
    f.ctx.shadowColor = c
    f.ctx.shadowBlur = 13
    f.ctx.stroke()
  })
  f.ctx.globalAlpha = 1
  f.ctx.shadowBlur = 0
  smooth(f.ctx, pts)
  f.ctx.strokeStyle = '#173f5f'
  f.ctx.lineWidth = 1.6
  f.ctx.stroke()
}

/** Glitch Bars: RGB-split bars that tear sideways in bursts. */
function glitch(f: Frame, t: number) {
  const a = axes(f)
  const bw = (a.pw / f.vals.length) * 0.55
  f.vals.forEach((v, i) => {
    const x = a.L + (a.pw * (i + 0.5)) / f.vals.length - bw / 2
    const bh = (a.ph * v) / f.max
    const y = a.T + a.ph - bh
    const tear = Math.sin(t * 0.004 + i * 2.3) > 0.72 ? ((i * 37) % 13) - 6 : 0
    ;([['#ff004c', -3], ['#00e5ff', 3], [f.pal[0], 0]] as [string, number][]).forEach(([c, off]) => {
      f.ctx.globalAlpha = off ? 0.55 : 0.92
      f.ctx.fillStyle = c
      f.ctx.beginPath()
      f.ctx.roundRect(x + off + tear, y, bw, bh, [4, 4, 0, 0])
      f.ctx.fill()
    })
    f.ctx.globalAlpha = 1
    if (tear) {
      f.ctx.fillStyle = 'rgba(255,255,255,.5)'
      f.ctx.fillRect(x - 4, y + bh * 0.35, bw + 8, 2)
    }
  })
}

function donutGeom(f: Frame) {
  const total = f.vals.reduce((s, v) => s + v, 0) || 1
  return { total, cx: f.w / 2, cy: f.top + (f.h - f.top) / 2, R: Math.min(f.w, f.h - f.top) / 2 - 18 }
}

/** Glyph Rain: monospace glyphs rain down inside each donut slice. */
function glyph(f: Frame, t: number) {
  const { total, cx, cy, R } = donutGeom(f)
  const glyphs = '01<>#$%&*+='
  let a0 = -Math.PI / 2
  f.vals.forEach((v, i) => {
    const sweep = (v / total) * Math.PI * 2
    f.ctx.beginPath()
    f.ctx.arc(cx, cy, R, a0, a0 + sweep)
    f.ctx.arc(cx, cy, R * 0.58, a0 + sweep, a0, true)
    f.ctx.closePath()
    f.ctx.save()
    f.ctx.clip()
    f.ctx.fillStyle = 'rgba(255,255,255,.75)'
    f.ctx.font = '700 11px monospace'
    f.ctx.textAlign = 'center'
    for (let g = 0; g < 14; g++) {
      const gx = cx - R + ((g * 67 + i * 31) % (R * 2))
      const gy = cy - R + ((t * 0.05 + g * 43 + i * 17) % (R * 2))
      f.ctx.fillText(glyphs[(g + i) % glyphs.length], gx, gy)
    }
    f.ctx.restore()
    a0 += sweep
  })
}

/** Slice Sparks: golden sparks orbit each slice's outer arc. */
function sparks(f: Frame, t: number) {
  const { total, cx, cy, R } = donutGeom(f)
  let a0 = -Math.PI / 2
  f.vals.forEach((v, i) => {
    const sweep = (v / total) * Math.PI * 2
    for (let s = 0; s < 7; s++) {
      const fr = (t * 0.00035 + s / 7 + i * 0.13) % 1
      const ang = a0 + sweep * fr
      const x = cx + Math.cos(ang) * R
      const y = cy + Math.sin(ang) * R
      f.ctx.fillStyle = '#fbbf24'
      f.ctx.shadowColor = '#f59e0b'
      f.ctx.shadowBlur = 9
      f.ctx.beginPath()
      f.ctx.arc(x, y, 2.2, 0, 7)
      f.ctx.fill()
    }
    f.ctx.shadowBlur = 0
    a0 += sweep
  })
}

/** Warm Glow: pulsing ember glow from the centre to each radar point. */
function glow(f: Frame, t: number) {
  const cats = f.vals.slice(0, 6)
  const labels = f.labels.slice(0, 6)
  const max = Math.max(...cats, 1)
  const cx = f.w / 2
  const cy = f.top + (f.h - f.top) / 2
  const R = Math.min(f.w, f.h - f.top) / 2 - 42
  const pt = (i: number, fr: number): [number, number] => {
    const a = -Math.PI / 2 + (i / cats.length) * Math.PI * 2
    return [cx + Math.cos(a) * R * fr, cy + Math.sin(a) * R * fr]
  }
  const pulse = 1 + Math.sin(t * 0.002) * 0.15
  const g0 = f.ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.05 * pulse)
  g0.addColorStop(0, 'rgba(251,191,36,.5)')
  g0.addColorStop(0.55, 'rgba(249,115,22,.18)')
  g0.addColorStop(1, 'rgba(249,115,22,0)')
  f.ctx.fillStyle = g0
  f.ctx.beginPath()
  f.ctx.arc(cx, cy, R * 1.05 * pulse, 0, 7)
  f.ctx.fill()
  ;[0.33, 0.66, 1].forEach((fr) => {
    f.ctx.beginPath()
    cats.forEach((_, i) => {
      const [x, y] = pt(i, fr)
      if (i) f.ctx.lineTo(x, y)
      else f.ctx.moveTo(x, y)
    })
    f.ctx.closePath()
    f.ctx.strokeStyle = 'rgba(23,63,95,.12)'
    f.ctx.stroke()
  })
  f.ctx.beginPath()
  cats.forEach((v, i) => {
    const [x, y] = pt(i, 0.25 + (0.75 * v) / max)
    if (i) f.ctx.lineTo(x, y)
    else f.ctx.moveTo(x, y)
  })
  f.ctx.closePath()
  f.ctx.fillStyle = 'rgba(249,115,22,.28)'
  f.ctx.fill()
  f.ctx.strokeStyle = '#f97316'
  f.ctx.lineWidth = 2.5
  f.ctx.shadowColor = '#f59e0b'
  f.ctx.shadowBlur = 14
  f.ctx.stroke()
  f.ctx.shadowBlur = 0
  cats.forEach((v, i) => {
    const [x, y] = pt(i, 0.25 + (0.75 * v) / max)
    const g = f.ctx.createRadialGradient(x, y, 0, x, y, 26 * pulse)
    g.addColorStop(0, 'rgba(251,191,36,.85)')
    g.addColorStop(1, 'rgba(249,115,22,0)')
    f.ctx.fillStyle = g
    f.ctx.beginPath()
    f.ctx.arc(x, y, 26 * pulse, 0, 7)
    f.ctx.fill()
    f.ctx.fillStyle = '#f59e0b'
    f.ctx.beginPath()
    f.ctx.arc(x, y, 4, 0, 7)
    f.ctx.fill()
    const [lx, ly] = pt(i, 1.16)
    f.ctx.fillStyle = '#64748b'
    f.ctx.font = '11px system-ui'
    f.ctx.textAlign = 'center'
    f.ctx.fillText(String(labels[i] ?? ''), lx, ly + 4)
  })
}

const DRAW: Record<string, (f: Frame, t: number) => void> = {
  particle,
  'fx-lightband': lightband,
  'fx-aurora': aurora,
  'fx-glitch': glitch,
  'fx-glyph': glyph,
  'fx-sparks': sparks,
  'fx-glow': glow,
}

/**
 * Start a live effect loop on `canvas`. Returns a stop function.
 * Honors prefers-reduced-motion by drawing one still frame.
 */
export function startEffect(
  canvas: HTMLCanvasElement,
  effectId: string,
  data: ChartData,
  opts: { width: number; height: number; title?: string | null; pal?: string[]; pointer?: () => { x: number; y: number } | null },
): () => void {
  const draw = DRAW[effectId]
  const ctx = canvas.getContext('2d')
  if (!draw || !ctx) return () => {}
  const vals = (data.series[0]?.values ?? []).slice(0, 24)
  if (!vals.length) return () => {}
  const dpr = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1
  canvas.width = Math.max(1, Math.round(opts.width * dpr))
  canvas.height = Math.max(1, Math.round(opts.height * dpr))
  const frame: Frame = {
    ctx,
    w: opts.width,
    h: opts.height,
    vals,
    labels: data.labels,
    max: Math.max(...vals, 1),
    pal: opts.pal ?? PAL,
    top: opts.title ? 30 : 10,
  }
  const render = (t: number) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, frame.w, frame.h)
    frame.pointer = opts.pointer ? opts.pointer() : null
    draw(frame, t)
  }
  const reduced =
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduced) {
    render(0)
    return () => {}
  }
  let raf = 0
  let stopped = false
  const step = (ts: number) => {
    if (stopped) return
    const r = typeof canvas.getBoundingClientRect === 'function' ? canvas.getBoundingClientRect() : null
    const near = !r || (typeof document === 'undefined' || !document.hidden) && r.bottom > -80 && r.top < innerHeight + 80
    if (near) render(ts)
    raf = requestAnimationFrame(step)
  }
  raf = requestAnimationFrame(step)
  return () => {
    stopped = true
    cancelAnimationFrame(raf)
  }
}
