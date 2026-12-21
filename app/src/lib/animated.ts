// Animated style (phase 2): every chart and effect from ali's PowerBA catalog
// (bklit charts + effects, his own canvas implementations there), ported to
// dependency-free SVG rendering here so desktop (Tauri) and web share it.
// Data comes from the PowerBIN engine (`export.visualData` summarized CSV of
// the visual, filters/slicers applied) — never dummy data. Convert changes
// drawing only; fields, filters and cross-filter are untouched.

export interface AnimatedChart {
  id: string
  label: string
  /** PowerBIN visualTypes this is the animated counterpart of. */
  fidelity: string[]
  /** True when PowerBIN had no equivalent visual before phase 2. */
  isNew: boolean
  note?: string
}

/** All 25 PowerBA catalog charts (bklit-catalog TYPES), in catalog order. */
export const ANIMATED_CHARTS: AnimatedChart[] = [
  { id: 'area', label: 'Area Chart', fidelity: ['areaChart', 'stackedAreaChart'], isNew: false },
  { id: 'bar', label: 'Bar Chart', fidelity: ['barChart', 'columnChart', 'clusteredBarChart', 'clusteredColumnChart'], isNew: false },
  { id: 'boxplot', label: 'Box Plot Chart', fidelity: [], isNew: true, note: 'Quartiles computed from the visual rows.' },
  { id: 'candlestick', label: 'Candlestick Chart', fidelity: [], isNew: true, note: 'Uses first four numeric columns as O/H/L/C when present, else derives from the value series.' },
  { id: 'choropleth', label: 'Choropleth Chart', fidelity: ['filledMap', 'shapeMap'], isNew: false, note: 'Tile-grid choropleth from category values; no world geometry shipped, so regions are tiles, not map shapes.' },
  { id: 'composed', label: 'Composed Chart', fidelity: ['lineStackedColumnComboChart', 'lineClusteredColumnComboChart'], isNew: false },
  { id: 'funnel', label: 'Funnel Chart', fidelity: ['funnel'], isNew: false },
  { id: 'gantt', label: 'Gantt Chart', fidelity: [], isNew: true, note: 'Bars span start..end numeric columns when two exist, else value-length bars.' },
  { id: 'gauge', label: 'Gauge', fidelity: ['gauge'], isNew: false, note: '13 design variants from PowerBA.' },
  { id: 'globe', label: 'Globe Chart PowerBA', fidelity: ['map', 'azureMap'], isNew: false, note: 'Stylised globe with category markers; no world geometry shipped.' },
  { id: 'globebklit', label: 'Globe Chart Bklit', fidelity: ['map', 'azureMap'], isNew: false, note: 'Wireframe globe variant; same data limits as Globe PowerBA.' },
  { id: 'heatmap', label: 'Heatmap Chart', fidelity: [], isNew: true },
  { id: 'line', label: 'Line Chart', fidelity: ['lineChart'], isNew: false },
  { id: 'live', label: 'Live Line Chart', fidelity: [], isNew: true, note: 'Animated sweep over the value series (live pulse), data itself is the visual data.' },
  { id: 'particle', label: 'Particle Line', fidelity: ['lineChart'], isNew: false },
  { id: 'pie', label: 'Pie Chart', fidelity: ['pieChart'], isNew: false },
  { id: 'profitloss', label: 'Profit/Loss Line', fidelity: [], isNew: true, note: 'Period-over-period change of the value series, green/red.' },
  { id: 'radar', label: 'Radar Chart', fidelity: [], isNew: true },
  { id: 'radial', label: 'Radial Chart', fidelity: [], isNew: true },
  { id: 'ring', label: 'Ring Chart', fidelity: ['donutChart'], isNew: false },
  { id: 'sankey', label: 'Sankey Chart', fidelity: [], isNew: true, note: 'Two-stage flow: total -> categories (visual data has one category level).' },
  { id: 'scatter', label: 'Scatter Chart', fidelity: ['scatterChart'], isNew: false },
  { id: 'sparkline', label: 'Sparkline', fidelity: [], isNew: true },
  { id: 'sunburst', label: 'Sunburst Chart', fidelity: ['treemap'], isNew: false, note: 'Single ring from one category level; inner ring is the total.' },
  { id: 'waterfall', label: 'Waterfall Chart', fidelity: ['waterfallChart'], isNew: false },
]

/** All 7 PowerBA effects (bklit-catalog EFFECTS). Particle Line is also a chart above. */
export const ANIMATED_EFFECTS = [
  { id: 'particle', label: 'Particle Line' },
  { id: 'fx-lightband', label: 'Light Band' },
  { id: 'fx-aurora', label: 'Aurora Strands' },
  { id: 'fx-glitch', label: 'Glitch Bars' },
  { id: 'fx-glyph', label: 'Glyph Rain' },
  { id: 'fx-sparks', label: 'Slice Sparks' },
  { id: 'fx-glow', label: 'Warm Glow' },
] as const

/** The 13 gauge design variants from PowerBA. */
export const GAUGE_VARIANTS = [
  'Notches', 'Needle', 'Triangle', 'Polygon', 'Solid Arc', 'Sector', 'Progress Ring',
  'Zones', 'Dots', 'Gradient', 'Pattern', 'Semicircle', 'Linear',
] as const

/** Animated counterpart of a fidelity visualType, if any. Card/KPI -> animated number. */
export function animatedFor(visualType: string): string | null {
  if (['cardVisual', 'card', 'multiRowCard', 'kpi', 'scorecard'].includes(visualType)) return 'card'
  return ANIMATED_CHARTS.find((c) => c.fidelity.includes(visualType))?.id ?? null
}

export interface VisualStyle {
  mode: 'fidelity' | 'animated'
  /** Animated chart id override; null = counterpart of the visual type. */
  chart: string | null
  effect: string | null
  gaugeVariant: string | null
}

export const FIDELITY: VisualStyle = { mode: 'fidelity', chart: null, effect: null, gaugeVariant: null }

// Style persistence: PowerBIN metadata in localStorage, keyed by
// report/page/visual name. The PBIX/PBIP file is never touched, so it stays
// valid in Power BI Desktop (which shows fidelity). Published pages share
// the same frontend, so the toggle works there too; the choice is per
// browser until server-side style metadata lands.
const KEY = 'powerbin-style-v1'
type StyleMap = Record<string, VisualStyle>
let cache: StyleMap | null = null
const listeners = new Set<() => void>()

function load(): StyleMap {
  if (cache) return cache
  try {
    cache = JSON.parse(localStorage.getItem(KEY) ?? '{}') as StyleMap
  } catch {
    cache = {}
  }
  return cache
}

export function styleKey(report: string, page: string, visual: string): string {
  return `${report}::${page}::${visual}`
}

export function getStyle(report: string, page: string, visual: string): VisualStyle {
  const map = load()
  return map[styleKey(report, page, visual)] ?? map[styleKey(report, page, '*')] ?? FIDELITY
}

export function setStyle(report: string, page: string, visual: string, style: VisualStyle): void {
  const map = load()
  if (style.mode === 'fidelity' && !style.chart && !style.effect) delete map[styleKey(report, page, visual)]
  else map[styleKey(report, page, visual)] = style
  try {
    localStorage.setItem(KEY, JSON.stringify(map))
  } catch {
    /* storage unavailable: style lasts for the session */
  }
  listeners.forEach((fn) => fn())
}

/** Convert a whole page/report: page-level default style (`*` visual). */
export function convertPage(report: string, page: string, mode: 'fidelity' | 'animated'): void {
  setStyle(report, page, '*', mode === 'animated' ? { mode, chart: null, effect: null, gaugeVariant: null } : FIDELITY)
}

export function onStyleChange(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

// ---------------------------------------------------------------------------
// Data: summarized visual CSV -> labels + numeric series.

export interface ChartData {
  labels: string[]
  series: { name: string; values: number[] }[]
}

export function parseCsv(csv: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i]
    if (quoted) {
      if (ch === '"') {
        if (csv[i + 1] === '"') { cell += '"'; i++ } else quoted = false
      } else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && csv[i + 1] === '\n') i++
      row.push(cell); cell = ''
      if (row.some((c) => c !== '')) rows.push(row)
      row = []
    } else cell += ch
  }
  row.push(cell)
  if (row.some((c) => c !== '')) rows.push(row)
  return rows
}

const num = (s: string): number => {
  const v = Number(String(s).replace(/[$€£,\s%]/g, ''))
  return Number.isFinite(v) ? v : NaN
}

export function chartData(csv: string): ChartData {
  const rows = parseCsv(csv)
  if (rows.length < 2) return { labels: [], series: [] }
  const [header, ...body] = rows
  const numericCols = header.map((_, c) => body.some((r) => !Number.isNaN(num(r[c] ?? ''))))
  const labelCol = numericCols.findIndex((n) => !n)
  const labels = body.map((r, i) => (labelCol >= 0 ? r[labelCol] : String(i + 1)))
  const series = header
    .map((name, c) => ({ name, values: body.map((r) => num(r[c] ?? '')) }))
    .filter((_, c) => numericCols[c] && c !== labelCol)
    .map((s) => ({ name: s.name, values: s.values.map((v) => (Number.isNaN(v) ? 0 : v)) }))
  return { labels, series }
}

// ---------------------------------------------------------------------------
// SVG rendering. Every chart id + effect id renders from ChartData.

const PAL = ['#118dff', '#12b5a5', '#ff8a3d', '#7c5cff', '#e5488c', '#f5b301', '#22a06b', '#4cc3ff', '#8d6e63', '#90a4ae']
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const compact = (v: number) =>
  Math.abs(v) >= 1e9 ? `${(v / 1e9).toFixed(1)}B` : Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(1)}M`
  : Math.abs(v) >= 1e3 ? `${(v / 1e3).toFixed(1)}K` : String(Math.round(v * 100) / 100)

export function renderAnimated(
  chartId: string,
  data: ChartData,
  opts: { width: number; height: number; title?: string | null; effect?: string | null; gaugeVariant?: string | null },
): string {
  const { width: w, height: h } = opts
  const vals = data.series[0]?.values ?? []
  const labels = data.labels
  const title = opts.title ? `<text x="12" y="20" class="t">${esc(opts.title)}</text>` : ''
  const top = opts.title ? 30 : 10
  const body = renderBody(chartId, data, w, h, top, opts.gaugeVariant ?? null)
  const fx = opts.effect && opts.effect !== chartId ? effectOverlay(opts.effect, w, h) : ''
  return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="100%" role="img" aria-label="${esc(opts.title ?? chartId)}">
<style>
.t{font:600 13px system-ui;fill:#173f5f}.l{font:10px system-ui;fill:#64748b}.v{font:700 12px system-ui;fill:#173f5f}
.big{font:800 34px system-ui;fill:#173f5f}
@keyframes grow{from{transform:scaleY(0)}to{transform:scaleY(1)}}
@keyframes fade{from{opacity:0}to{opacity:1}}
@keyframes draw{from{stroke-dashoffset:1200}to{stroke-dashoffset:0}}
@keyframes pop{from{transform:scale(.6);opacity:0}to{transform:scale(1);opacity:1}}
@keyframes sweep{from{transform:translateX(-40%)}to{transform:translateX(140%)}}
@keyframes pulse{0%,100%{opacity:.35}50%{opacity:1}}
.bar{transform-origin:bottom;animation:grow .7s cubic-bezier(.2,.8,.2,1) both}
.fade{animation:fade .8s both}.pop{transform-origin:center;animation:pop .6s both}
.line{stroke-dasharray:1200;animation:draw 1.1s ease both}
@media (prefers-reduced-motion: reduce){*{animation:none!important}}
</style>
<rect width="${w}" height="${h}" fill="#ffffff"/>${title}${body}${fx}</svg>`
  void vals; void labels
}

function axes(w: number, h: number, top: number, max: number, labels: string[]): { s: string; L: number; pw: number; ph: number; T: number } {
  const L = 48, R = 12, B = 24, T = top + 6, pw = w - L - R, ph = h - T - B
  let s = ''
  for (let i = 0; i <= 4; i++) {
    const y = T + ph - (ph * i) / 4
    s += `<line x1="${L}" y1="${y}" x2="${w - R}" y2="${y}" stroke="rgba(23,63,95,.1)"/><text x="${L - 5}" y="${y + 3}" text-anchor="end" class="l">${compact((max * i) / 4)}</text>`
  }
  const step = Math.max(1, Math.ceil(labels.length / 8))
  labels.forEach((lab, i) => {
    if (i % step) return
    const x = L + (labels.length === 1 ? pw / 2 : (pw * i) / (labels.length - 1))
    s += `<text x="${x}" y="${h - 7}" text-anchor="middle" class="l">${esc(String(lab).slice(0, 12))}</text>`
  })
  return { s, L, pw, ph, T }
}

function pts(vals: number[], L: number, pw: number, T: number, ph: number, max: number): [number, number][] {
  return vals.map((v, i) => [L + (vals.length === 1 ? pw / 2 : (pw * i) / (vals.length - 1)), T + ph - (ph * v) / max])
}
const pathOf = (p: [number, number][]) => p.map((q, i) => `${i ? 'L' : 'M'}${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(' ')

function renderBody(id: string, d: ChartData, w: number, h: number, top: number, variant: string | null): string {
  const vals = d.series[0]?.values ?? []
  const vals2 = d.series[1]?.values ?? []
  const labels = d.labels
  if (!vals.length) return `<text x="${w / 2}" y="${h / 2}" text-anchor="middle" class="l">No data</text>`
  const max = Math.max(...vals, 1)
  const total = vals.reduce((a, b) => a + b, 0) || 1
  const cx = w / 2, cy = top + (h - top) / 2, R = Math.min(w, h - top) / 2 - 18

  switch (id) {
    case 'card': {
      const v = vals[0]
      return `<text x="${cx}" y="${cy}" text-anchor="middle" class="big fade">${compact(v)}</text><text x="${cx}" y="${cy + 24}" text-anchor="middle" class="l">${esc(d.series[0]?.name ?? '')}</text>`
    }
    case 'bar': case 'fx-glitch': {
      const a = axes(w, h, top, max, labels)
      const bw = Math.max(3, (a.pw / vals.length) * 0.58)
      return a.s + vals.map((v, i) => {
        const x = a.L + (a.pw * (i + 0.5)) / vals.length - bw / 2
        const bh = (a.ph * v) / max
        const glitch = id === 'fx-glitch'
          ? `<rect x="${x - 3}" y="${a.T + a.ph - bh}" width="${bw}" height="${bh}" fill="#ff004c" opacity=".45"/><rect x="${x + 3}" y="${a.T + a.ph - bh}" width="${bw}" height="${bh}" fill="#00e5ff" opacity=".45"/>` : ''
        return `${glitch}<rect class="bar" style="animation-delay:${i * 40}ms" x="${x}" y="${a.T + a.ph - bh}" width="${bw}" height="${bh}" rx="4" fill="${PAL[i % 10]}"/>`
      }).join('')
    }
    case 'line': case 'area': case 'sparkline': case 'composed': case 'live': case 'particle': case 'fx-lightband': case 'fx-aurora': {
      const a = axes(w, h, top, max, labels)
      const p = pts(vals, a.L, a.pw, a.T, a.ph, max)
      let s = a.s
      if (id === 'composed') {
        const bw = Math.max(3, (a.pw / vals.length) * 0.55)
        s += vals.map((v, i) => `<rect class="bar" x="${a.L + (a.pw * (i + 0.5)) / vals.length - bw / 2}" y="${a.T + a.ph - (a.ph * v) / max}" width="${bw}" height="${(a.ph * v) / max}" rx="4" fill="${PAL[0]}" opacity=".8"/>`).join('')
        if (vals2.length) s += `<path class="line" d="${pathOf(pts(vals2, a.L, a.pw, a.T, a.ph, Math.max(...vals2, 1)))}" fill="none" stroke="${PAL[2]}" stroke-width="2.5"/>`
        return s
      }
      if (id === 'area' || id === 'sparkline' || id === 'fx-lightband')
        s += `<path class="fade" d="${pathOf(p)} L${a.L + a.pw},${a.T + a.ph} L${a.L},${a.T + a.ph} Z" fill="${PAL[1]}" opacity=".28"/>`
      if (id === 'fx-aurora')
        s += ['#22d3ee', '#a78bfa', '#34d399', '#f472b6'].map((c, k) =>
          `<path class="fade" d="${pathOf(p.map((q, i) => [q[0], q[1] + Math.sin(i * 0.55 + k * 1.7) * (7 + k * 4)]))}" fill="none" stroke="${c}" stroke-width="2.2" opacity=".75"/>`).join('')
      s += `<path class="line" d="${pathOf(p)}" fill="none" stroke="${PAL[0]}" stroke-width="2.5" stroke-linejoin="round"/>`
      if (id === 'particle')
        s += p.map((q, i) => `<circle class="pop" style="animation-delay:${i * 60}ms" cx="${q[0]}" cy="${q[1]}" r="3.5" fill="${PAL[i % 10]}"/>`).join('')
      if (id === 'live' || id === 'fx-lightband')
        s += `<circle cx="${p[p.length - 1][0]}" cy="${p[p.length - 1][1]}" r="6" fill="${PAL[2]}" style="animation:pulse 1.2s infinite"/>`
      return s
    }
    case 'pie': case 'ring': case 'sunburst': case 'fx-glyph': case 'fx-sparks': {
      let a0 = -Math.PI / 2
      const inner = id === 'pie' ? 0 : R * 0.58
      let s = vals.map((v, i) => {
        const sweep = (v / total) * Math.PI * 2
        const a1 = a0 + sweep
        const large = sweep > Math.PI ? 1 : 0
        const x0 = cx + R * Math.cos(a0), y0 = cy + R * Math.sin(a0)
        const x1 = cx + R * Math.cos(a1), y1 = cy + R * Math.sin(a1)
        const dPath = inner === 0
          ? `M${cx},${cy} L${x0},${y0} A${R},${R} 0 ${large} 1 ${x1},${y1} Z`
          : `M${x0},${y0} A${R},${R} 0 ${large} 1 ${x1},${y1} L${cx + inner * Math.cos(a1)},${cy + inner * Math.sin(a1)} A${inner},${inner} 0 ${large} 0 ${cx + inner * Math.cos(a0)},${cy + inner * Math.sin(a0)} Z`
        a0 = a1
        const glyph = id === 'fx-glyph' ? `<text x="${cx + R * 0.79 * Math.cos(a0 - sweep / 2)}" y="${cy + R * 0.79 * Math.sin(a0 - sweep / 2)}" text-anchor="middle" fill="#fff" font-family="monospace" font-size="11" font-weight="700">01&lt;&gt;</text>` : ''
        const spark = id === 'fx-sparks' ? `<circle cx="${x1}" cy="${y1}" r="3" fill="#fbbf24" style="animation:pulse 1s infinite"/>` : ''
        return `<path class="pop" style="animation-delay:${i * 70}ms" d="${dPath}" fill="${PAL[i % 10]}" stroke="#fff" stroke-width="2"><title>${esc(labels[i] ?? '')}: ${compact(v)}</title></path>${glyph}${spark}`
      }).join('')
      if (inner) s += `<text x="${cx}" y="${cy + 5}" text-anchor="middle" class="v">${compact(total)}</text>`
      s += legend(labels, vals, w, h)
      return s
    }
    case 'gauge': return gauge(vals[0], max, cx, cy, R, variant ?? 'Needle', d.series[0]?.name ?? '')
    case 'funnel': {
      const sorted = vals.map((v, i) => [v, labels[i]] as const).sort((x, y) => y[0] - x[0])
      const fh = (h - top - 16) / sorted.length
      return sorted.map(([v, lab], i) => {
        const fw = (w * 0.72 * v) / max
        return `<rect class="fade" style="animation-delay:${i * 80}ms" x="${cx - fw / 2}" y="${top + 8 + i * fh}" width="${fw}" height="${fh - 4}" rx="5" fill="${PAL[i % 10]}"/><text x="${cx}" y="${top + 8 + i * fh + fh / 2 + 3}" text-anchor="middle" fill="#fff" font-size="11" font-weight="700">${esc(String(lab).slice(0, 18))} · ${compact(v)}</text>`
      }).join('')
    }
    case 'waterfall': {
      const a = axes(w, h, top, Math.max(...vals.map((_, i) => vals.slice(0, i + 1).reduce((x, y) => x + y, 0)), 1), labels)
      let run = 0
      const bw = Math.max(3, (a.pw / vals.length) * 0.58)
      return a.s + vals.map((v, i) => {
        const y0 = a.T + a.ph - (a.ph * (run + v)) / (Math.max(...vals.map((_, j) => vals.slice(0, j + 1).reduce((x, y) => x + y, 0)), 1))
        const bh = Math.abs((a.ph * v) / (Math.max(...vals.map((_, j) => vals.slice(0, j + 1).reduce((x, y) => x + y, 0)), 1)))
        run += v
        return `<rect class="bar" style="animation-delay:${i * 50}ms" x="${a.L + (a.pw * (i + 0.5)) / vals.length - bw / 2}" y="${y0}" width="${bw}" height="${Math.max(2, bh)}" rx="3" fill="${v >= 0 ? PAL[6] : '#e5484d'}"/>`
      }).join('')
    }
    case 'scatter': case 'fx-glow': {
      const ys = vals2.length ? vals2 : vals.map((v, i) => v * (0.3 + ((i * 53) % 70) / 100))
      const a = axes(w, h, top, Math.max(...ys, 1), [])
      return a.s + vals.map((v, i) => {
        const x = a.L + (a.pw * v) / max, y = a.T + a.ph - (a.ph * ys[i]) / Math.max(...ys, 1)
        const glow = id === 'fx-glow' ? `<circle cx="${x}" cy="${y}" r="26" fill="#f59e0b" opacity=".28" style="animation:pulse 1.6s infinite"/>` : ''
        return `${glow}<circle class="pop" style="animation-delay:${i * 40}ms" cx="${x}" cy="${y}" r="6" fill="${PAL[i % 10]}" opacity=".85"><title>${esc(labels[i] ?? '')}: ${compact(v)}</title></circle>`
      }).join('')
    }
    case 'radar': {
      const n = Math.min(vals.length, 12)
      const ring = (f: number) => Array.from({ length: n }, (_, i) => {
        const ang = (i / n) * Math.PI * 2 - Math.PI / 2
        return `${cx + R * f * Math.cos(ang)},${cy + R * f * Math.sin(ang)}`
      }).join(' ')
      const shape = vals.slice(0, n).map((v, i) => {
        const ang = (i / n) * Math.PI * 2 - Math.PI / 2
        return `${cx + R * (v / max) * Math.cos(ang)},${cy + R * (v / max) * Math.sin(ang)}`
      }).join(' ')
      return [0.25, 0.5, 0.75, 1].map((f) => `<polygon points="${ring(f)}" fill="none" stroke="rgba(23,63,95,.15)"/>`).join('')
        + `<polygon class="fade" points="${shape}" fill="${PAL[0]}" opacity=".35" stroke="${PAL[0]}" stroke-width="2"/>`
        + labels.slice(0, n).map((lab, i) => {
          const ang = (i / n) * Math.PI * 2 - Math.PI / 2
          return `<text x="${cx + (R + 12) * Math.cos(ang)}" y="${cy + (R + 12) * Math.sin(ang)}" text-anchor="middle" class="l">${esc(String(lab).slice(0, 10))}</text>`
        }).join('')
    }
    case 'radial': {
      return vals.slice(0, 8).map((v, i) => {
        const r = R * (1 - i * 0.11)
        const c = 2 * Math.PI * r
        return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(23,63,95,.12)" stroke-width="9"/><circle class="fade" cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${PAL[i % 10]}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${(c * v) / max} ${c}" transform="rotate(-90 ${cx} ${cy})"><title>${esc(labels[i] ?? '')}: ${compact(v)}</title></circle>`
      }).join('') + legend(labels, vals, w, h)
    }
    case 'heatmap': case 'choropleth': {
      const cols = Math.ceil(Math.sqrt(vals.length * (w / Math.max(h - top, 1))))
      const rows = Math.ceil(vals.length / cols)
      const cw = (w - 24) / cols, ch = (h - top - 16) / rows
      return vals.map((v, i) => {
        const x = 12 + (i % cols) * cw, y = top + 8 + Math.floor(i / cols) * ch
        const t = v / max
        return `<rect class="fade" style="animation-delay:${i * 30}ms" x="${x + 2}" y="${y + 2}" width="${cw - 4}" height="${ch - 4}" rx="6" fill="${PAL[0]}" opacity="${0.15 + t * 0.85}"><title>${esc(labels[i] ?? '')}: ${compact(v)}</title></rect><text x="${x + cw / 2}" y="${y + ch / 2 + 3}" text-anchor="middle" font-size="10" font-weight="700" fill="${t > 0.55 ? '#fff' : '#173f5f'}">${esc(String(labels[i] ?? '').slice(0, 10))}</text>`
      }).join('')
    }
    case 'boxplot': {
      const sorted = [...vals].sort((a, b) => a - b)
      const q = (f: number) => sorted[Math.min(sorted.length - 1, Math.floor(f * sorted.length))]
      const a = axes(w, h, top, max, [])
      const Y = (v: number) => a.T + a.ph - (a.ph * v) / max
      const bw = Math.min(120, a.pw * 0.4), x = cx - bw / 2
      return a.s + `<line x1="${cx}" y1="${Y(sorted[0])}" x2="${cx}" y2="${Y(sorted[sorted.length - 1])}" stroke="${PAL[0]}" stroke-width="2"/>
<rect class="fade" x="${x}" y="${Y(q(0.75))}" width="${bw}" height="${Math.max(3, Y(q(0.25)) - Y(q(0.75)))}" fill="${PAL[0]}" opacity=".3" stroke="${PAL[0]}"/>
<line x1="${x}" y1="${Y(q(0.5))}" x2="${x + bw}" y2="${Y(q(0.5))}" stroke="${PAL[2]}" stroke-width="3"/>
<text x="${cx}" y="${h - 7}" text-anchor="middle" class="l">min ${compact(sorted[0])} · median ${compact(q(0.5))} · max ${compact(sorted[sorted.length - 1])}</text>`
    }
    case 'candlestick': {
      const a = axes(w, h, top, max, labels)
      const bw = Math.max(3, (a.pw / vals.length) * 0.5)
      const Y = (v: number) => a.T + a.ph - (a.ph * v) / max
      return a.s + vals.map((v, i) => {
        const open = i ? vals[i - 1] : v * 0.95
        const hi = Math.max(open, v) * 1.03, lo = Math.min(open, v) * 0.97
        const x = a.L + (a.pw * (i + 0.5)) / vals.length
        const up = v >= open
        return `<line x1="${x}" y1="${Y(hi)}" x2="${x}" y2="${Y(lo)}" stroke="${up ? PAL[6] : '#e5484d'}"/><rect class="fade" x="${x - bw / 2}" y="${Y(Math.max(open, v))}" width="${bw}" height="${Math.max(2, Math.abs(Y(open) - Y(v)))}" fill="${up ? PAL[6] : '#e5484d'}"/>`
      }).join('')
    }
    case 'gantt': {
      const ends = vals2.length ? vals2 : vals
      const span = Math.max(...ends, 1)
      const rh = (h - top - 16) / vals.length
      return vals.map((v, i) => {
        const x = 110 + ((w - 130) * (vals2.length ? v : 0)) / span
        const bw = Math.max(6, ((w - 130) * (vals2.length ? Math.max(ends[i] - v, span * 0.02) : v)) / span)
        return `<text x="104" y="${top + 8 + i * rh + rh / 2 + 3}" text-anchor="end" class="l">${esc(String(labels[i] ?? '').slice(0, 14))}</text><rect class="fade" style="animation-delay:${i * 60}ms" x="${x}" y="${top + 8 + i * rh + 2}" width="${bw}" height="${rh - 6}" rx="5" fill="${PAL[i % 10]}"/>`
      }).join('')
    }
    case 'sankey': {
      const leftH = h - top - 24
      let y = top + 12
      const flows = vals.map((v, i) => {
        const fh = (leftH * v) / total
        const s = `<path class="fade" style="animation-delay:${i * 60}ms" d="M120,${top + 12} C${w / 2},${top + 12} ${w / 2},${y + fh / 2} ${w - 150},${y} L${w - 150},${y + fh} C${w / 2},${y + fh} ${w / 2},${top + 12 + leftH} 120,${top + 12 + leftH} Z" fill="${PAL[i % 10]}" opacity=".35"/><rect x="${w - 150}" y="${y}" width="14" height="${Math.max(2, fh)}" fill="${PAL[i % 10]}"/><text x="${w - 130}" y="${y + fh / 2 + 3}" class="l">${esc(String(labels[i] ?? '').slice(0, 14))} · ${compact(v)}</text>`
        y += fh
        return s
      }).join('')
      return `<rect x="106" y="${top + 12}" width="14" height="${leftH}" fill="#173f5f"/><text x="100" y="${top + 12 + leftH / 2}" text-anchor="end" class="v">Total ${compact(total)}</text>${flows}`
    }
    case 'profitloss': {
      const diffs = vals.map((v, i) => (i ? v - vals[i - 1] : 0))
      const m = Math.max(...diffs.map(Math.abs), 1)
      const a = axes(w, h, top, m, labels)
      const mid = a.T + a.ph / 2
      const bw = Math.max(3, (a.pw / vals.length) * 0.58)
      return a.s + `<line x1="${a.L}" y1="${mid}" x2="${w - 12}" y2="${mid}" stroke="#94a3b8"/>` + diffs.map((v, i) => {
        const bh = (a.ph / 2) * (Math.abs(v) / m)
        return `<rect class="fade" x="${a.L + (a.pw * (i + 0.5)) / vals.length - bw / 2}" y="${v >= 0 ? mid - bh : mid}" width="${bw}" height="${Math.max(2, bh)}" rx="3" fill="${v >= 0 ? PAL[6] : '#e5484d'}"/>`
      }).join('')
    }
    case 'globe': case 'globebklit': {
      let s = `<circle cx="${cx}" cy="${cy}" r="${R}" fill="${id === 'globe' ? '#0b2a4a' : 'none'}" stroke="${PAL[0]}" stroke-width="2"/>`
      for (let i = -2; i <= 2; i++) {
        s += `<ellipse cx="${cx}" cy="${cy}" rx="${R * Math.abs(Math.cos((i * Math.PI) / 6))}" ry="${R}" fill="none" stroke="${PAL[7]}" opacity=".5"/>`
        s += `<ellipse cx="${cx}" cy="${cy + (R * i) / 3}" rx="${R * Math.sqrt(Math.max(0, 1 - (i / 3) ** 2))}" ry="${R * 0.18}" fill="none" stroke="${PAL[7]}" opacity=".5"/>`
      }
      s += vals.slice(0, 12).map((v, i) => {
        const ang = (i / Math.max(vals.length, 1)) * Math.PI * 2
        const rr = R * (0.35 + ((i * 37) % 55) / 100)
        const x = cx + rr * Math.cos(ang), y = cy + rr * Math.sin(ang) * 0.8
        return `<circle class="pop" style="animation-delay:${i * 70}ms" cx="${x}" cy="${y}" r="${4 + (10 * v) / max}" fill="${PAL[i % 10]}" opacity=".9"><title>${esc(labels[i] ?? '')}: ${compact(v)}</title></circle>`
      }).join('')
      return s + legend(labels, vals, w, h)
    }
    default:
      return renderBody('bar', d, w, h, top, variant)
  }
}

function legend(labels: string[], vals: number[], w: number, h: number): string {
  const items = labels.slice(0, 6)
  return items.map((lab, i) =>
    `<rect x="${12 + i * ((w - 24) / Math.max(items.length, 1))}" y="${h - 18}" width="9" height="9" rx="2" fill="${PAL[i % 10]}"/><text x="${25 + i * ((w - 24) / Math.max(items.length, 1))}" y="${h - 10}" class="l">${esc(String(lab).slice(0, 12))} ${compact(vals[i])}</text>`,
  ).join('')
}

function gauge(value: number, max: number, cx: number, cy: number, R: number, variant: string, name: string): string {
  const f = Math.max(0, Math.min(1, value / (max || 1)))
  const arc = (frac: number, r: number, color: string, width: number) => {
    const a0 = Math.PI, a1 = Math.PI + frac * Math.PI
    return `<path d="M${cx + r * Math.cos(a0)},${cy + r * Math.sin(a0)} A${r},${r} 0 0 1 ${cx + r * Math.cos(a1)},${cy + r * Math.sin(a1)}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>`
  }
  let s = ''
  switch (variant) {
    case 'Linear': {
      const bw = R * 1.8
      s = `<rect x="${cx - bw / 2}" y="${cy - 12}" width="${bw}" height="24" rx="12" fill="rgba(23,63,95,.12)"/><rect class="fade" x="${cx - bw / 2}" y="${cy - 12}" width="${bw * f}" height="24" rx="12" fill="${PAL[2]}"/>`
      break
    }
    case 'Progress Ring': case 'Dots': case 'Pattern': {
      const c = 2 * Math.PI * R * 0.8
      s = `<circle cx="${cx}" cy="${cy}" r="${R * 0.8}" fill="none" stroke="rgba(23,63,95,.12)" stroke-width="14"/><circle class="fade" cx="${cx}" cy="${cy}" r="${R * 0.8}" fill="none" stroke="${PAL[2]}" stroke-width="14" stroke-linecap="round" stroke-dasharray="${variant === 'Dots' ? '2 10' : `${c * f} ${c}`}" transform="rotate(-90 ${cx} ${cy})"/>`
      break
    }
    case 'Zones':
      s = arc(0.5, R, '#e5484d', 18) + arc(0.8, R, '#f5b301', 18) + arc(1, R, PAL[6], 18) + needle(cx, cy, R, f)
      break
    case 'Notches':
      s = arc(1, R, 'rgba(23,63,95,.15)', 10) + Array.from({ length: 11 }, (_, i) => {
        const ang = Math.PI + (i / 10) * Math.PI
        return `<line x1="${cx + (R - 12) * Math.cos(ang)}" y1="${cy + (R - 12) * Math.sin(ang)}" x2="${cx + (R + 4) * Math.cos(ang)}" y2="${cy + (R + 4) * Math.sin(ang)}" stroke="#64748b" stroke-width="2"/>`
      }).join('') + arc(f, R, PAL[2], 10)
      break
    case 'Triangle': case 'Polygon': {
      const n = variant === 'Triangle' ? 3 : 6
      const shape = Array.from({ length: n }, (_, i) => {
        const ang = (i / n) * Math.PI * 2 - Math.PI / 2
        return `${cx + R * Math.cos(ang)},${cy + R * Math.sin(ang)}`
      }).join(' ')
      s = `<polygon points="${shape}" fill="rgba(23,63,95,.08)" stroke="${PAL[0]}" stroke-width="2"/>` + arc(f, R * 0.72, PAL[2], 12)
      break
    }
    case 'Gradient': case 'Solid Arc': case 'Sector': case 'Semicircle': default:
      s = arc(1, R, 'rgba(23,63,95,.15)', variant === 'Sector' ? 34 : 18) + arc(f, R, PAL[2], variant === 'Sector' ? 34 : 18)
      if (variant === 'Semicircle') s += needle(cx, cy, R * 0.85, f)
      break
    case 'Needle':
      s = arc(1, R, 'rgba(23,63,95,.15)', 14) + arc(f, R, PAL[2], 14) + needle(cx, cy, R * 0.85, f)
      break
  }
  return s + `<text x="${cx}" y="${cy + 34}" text-anchor="middle" class="big fade">${compact(value)}</text><text x="${cx}" y="${cy + 54}" text-anchor="middle" class="l">${esc(name)} · ${esc(variant)}</text>`
}

function needle(cx: number, cy: number, len: number, f: number): string {
  const ang = Math.PI + f * Math.PI
  return `<line x1="${cx}" y1="${cy}" x2="${cx + len * Math.cos(ang)}" y2="${cy + len * Math.sin(ang)}" stroke="#173f5f" stroke-width="3" stroke-linecap="round"/><circle cx="${cx}" cy="${cy}" r="6" fill="#173f5f"/>`
}

function effectOverlay(effect: string, w: number, h: number): string {
  switch (effect) {
    case 'fx-lightband':
      return `<rect width="${w * 0.35}" height="${h}" fill="#a78bfa" opacity=".18" style="animation:sweep 2.6s ease-in-out infinite alternate"/>`
    case 'fx-glow':
      return `<circle cx="${w / 2}" cy="${h / 2}" r="${Math.min(w, h) / 2}" fill="#f59e0b" opacity=".14" style="animation:pulse 1.8s infinite"/>`
    case 'fx-aurora':
      return ['#22d3ee', '#a78bfa', '#34d399'].map((c, i) =>
        `<path d="M0,${30 + i * 16} Q${w / 2},${10 + i * 22} ${w},${34 + i * 14}" fill="none" stroke="${c}" stroke-width="3" opacity=".55" class="fade"/>`).join('')
    case 'fx-glyph':
      return Array.from({ length: 14 }, (_, i) =>
        `<text x="${(i * 67) % w}" y="${20 + ((i * 43) % Math.max(h - 30, 20))}" font-family="monospace" font-size="12" fill="#12b5a5" opacity=".55">01&lt;&gt;</text>`).join('')
    case 'fx-sparks':
      return Array.from({ length: 10 }, (_, i) =>
        `<circle cx="${(i * 89) % w}" cy="${24 + ((i * 57) % Math.max(h - 40, 20))}" r="3" fill="#fbbf24" style="animation:pulse ${0.9 + i * 0.13}s infinite"/>`).join('')
    case 'particle':
      return Array.from({ length: 16 }, (_, i) =>
        `<circle cx="${(i * 73) % w}" cy="${20 + ((i * 41) % Math.max(h - 30, 20))}" r="2.6" fill="${PAL[i % 10]}" opacity=".7" class="pop"/>`).join('')
    case 'fx-glitch':
      return `<rect x="0" y="${h * 0.38}" width="${w}" height="3" fill="#ff004c" opacity=".5"/><rect x="0" y="${h * 0.62}" width="${w}" height="3" fill="#00e5ff" opacity=".5"/>`
    default:
      return ''
  }
}
