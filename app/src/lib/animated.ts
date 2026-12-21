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

/** Full PowerBA catalog: bklit TYPES (25) + visuals.html cards (42) union +
 * Power BI standard card/table/matrix/decomposition. 48 entries. */
export const ANIMATED_CHARTS: AnimatedChart[] = [
  { id: 'area', label: 'Area Chart', fidelity: ['areaChart', 'stackedAreaChart', 'hundredPercentStackedAreaChart'], isNew: false },
  { id: 'bar', label: 'Bar Chart', fidelity: ['barChart', 'columnChart', 'clusteredBarChart', 'clusteredColumnChart', 'stackedBarChart', 'stackedColumnChart', 'hundredPercentStackedBarChart', 'hundredPercentStackedColumnChart'], isNew: false },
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
  { id: 'sunburst', label: 'Sunburst Chart', fidelity: [], isNew: false, note: 'Single ring from one category level; inner ring is the total.' },
  { id: 'waterfall', label: 'Waterfall Chart', fidelity: ['waterfallChart'], isNew: false },
  // visuals.html cards not in bklit TYPES (ported from ali's PowerBA code)
  { id: 'chord', label: 'Chord', fidelity: [], isNew: true, note: 'Circular flow between categories (one category level: total hub).' },
  { id: 'treemap', label: 'Treemap', fidelity: ['treemap'], isNew: false },
  { id: 'bullet', label: 'Bullet', fidelity: [], isNew: true, note: 'Value vs target (second measure or max).' },
  { id: 'calendar', label: 'Calendar Heatmap', fidelity: [], isNew: true, note: 'Values laid out as calendar cells in order.' },
  { id: 'wordcloud', label: 'Word Cloud', fidelity: [], isNew: true },
  { id: 'network', label: 'Network Graph', fidelity: [], isNew: true },
  { id: 'parallel', label: 'Parallel Coordinates', fidelity: [], isNew: true, note: 'One axis per numeric column.' },
  { id: 'stream', label: 'Streamgraph', fidelity: ['ribbonChart'], isNew: false },
  { id: 'activity', label: 'Activity Gauge', fidelity: [], isNew: true, note: 'Concentric progress rings, designs Full/270°/Semi/Pattern fill.' },
  { id: 'horizon', label: 'Horizon Chart', fidelity: [], isNew: true },
  { id: 'ridge', label: 'Ridgeline Plot', fidelity: [], isNew: true },
  { id: 'lollipop', label: 'Lollipop Chart', fidelity: [], isNew: true },
  { id: 'rose', label: 'Rose Donut', fidelity: [], isNew: true },
  { id: 'linear', label: 'Linear Gauge', fidelity: [], isNew: true, note: 'Designs: Linear, Bar in Bar, Cylinder, Thermometer, vertical variants.' },
  { id: 'datepicker', label: 'Date Picker Slicer', fidelity: ['slicer'], isNew: false, note: 'Preset ranges + range bar from category labels; filtering itself stays with the fidelity slicer.' },
  { id: 'slicerpanel', label: 'Slicer Panel', fidelity: ['slicer', 'advancedSlicerVisual', 'listSlicer', 'textSlicer'], isNew: false, note: 'Multi-select panel rendering; selection/filtering stays with the fidelity slicer.' },
  { id: 'kpi', label: 'KPI Card', fidelity: ['kpi', 'scorecard'], isNew: false, note: 'Count-up value, delta vs previous, sparkline, target bar; 12 themes.' },
  { id: 'pictogram', label: 'Pictogram', fidelity: [], isNew: true },
  // Power BI standard visuals as selectable Animated choices
  { id: 'card', label: 'Card', fidelity: ['cardVisual', 'card'], isNew: false, note: 'Animated count-up number.' },
  { id: 'multirow', label: 'Multi-row Card', fidelity: ['multiRowCard'], isNew: false },
  { id: 'table', label: 'Table', fidelity: ['tableEx', 'narrativeVisual', 'qnaVisual', 'paginatedReportVisual', 'pythonVisual', 'scriptVisual', 'powerAppsVisual', 'powerAutomateVisual'], isNew: false },
  { id: 'matrix', label: 'Matrix', fidelity: ['pivotTable'], isNew: false, note: 'Heat-shaded matrix from summarized rows.' },
  { id: 'decomposition', label: 'Decomposition Tree', fidelity: ['decompositionTreeVisual', 'keyDriversVisual'], isNew: false, note: 'Total splitting into category branches (one level in summarized data).' },
]

/** Design variants per chart — PowerBA bklit-catalog DESIGNS + designs.html selectors. */
export const ANIMATED_DESIGNS: Record<string, string[]> = {
  area: ['Gradient', 'Solid', 'Step', 'Dots', 'Glow', 'Minimal'],
  bar: ['Rounded', 'Sharp', 'Lollipop', 'Pattern', 'Horizontal', 'Glow'],
  line: ['Smooth', 'Step', 'Dots', 'Dashed', 'Glow', 'Minimal'],
  composed: ['Bar + Line', 'Area + Line', 'Stacked Bar + Line', 'Dual Axis', 'Powerviz'],
  sparkline: ['Area', 'Line', 'Bars', 'Dots', 'Glow'],
  gauge: ['Notches', 'Needle', 'Triangle', 'Polygon', 'Solid Arc', 'Sector', 'Progress Ring', 'Zones', 'Dots', 'Gradient', 'Pattern', 'Semicircle', 'Linear'],
  pie: ['Donut', 'Pie', 'Exploded', 'Pattern', 'Glow', 'Labels'],
  ring: ['Round', 'Square', 'Thin', 'Thick', 'Glow'],
  radial: ['Bars', 'Dots', 'Lines', 'Glow'],
  radar: ['Filled', 'Outline', 'Dots', 'Glow'],
  funnel: ['Rounded', 'Sharp', 'Trapezoid', 'Outline'],
  waterfall: ['Rounded', 'Sharp', 'Outline', 'Glow'],
  boxplot: ['Filled', 'Outline', 'Dots', 'Horizontal'],
  candlestick: ['Solid', 'Hollow', 'Glow', 'Minimal'],
  scatter: ['Bubble', 'Dots', 'Ring', 'Glow'],
  heatmap: ['Rounded', 'Sharp', 'Dots', 'Mono'],
  gantt: ['Rounded', 'Sharp', 'Progress', 'Milestone'],
  sankey: ['Curved', 'Straight', 'Glow', 'Mono'],
  sunburst: ['Two Ring', 'One Ring', 'Exploded', 'Glow'],
  choropleth: ['Blue', 'Teal', 'Mono', 'Hatch'],
  globe: ['PowerBA', 'Mono', 'Glow'],
  globebklit: ['Bklit', 'Mono', 'Glow'],
  live: ['Area', 'Line', 'Glow'],
  particle: ['Particles', 'Trail', 'Glow'],
  profitloss: ['Line', 'Bars', 'Glow'],
  kpi: ['Light', 'Dark', 'Navy', 'Mint', 'Sunset', 'Glass', 'IBCS', 'Minimal', 'Neon', 'Pastel', 'Forest', 'Mono'],
  card: ['Light', 'Dark', 'Navy', 'Mint', 'Sunset', 'Glass', 'IBCS', 'Minimal', 'Neon', 'Pastel', 'Forest', 'Mono'],
  datepicker: ['Cream', 'Dark Yellow', 'White', 'Teal', 'Pop-up', 'Preset Sidebar'],
  activity: ['Full', '270°', 'Semi', 'Pattern fill'],
  slicerpanel: ['Light', 'Dark', 'Navy', 'Mint'],
  linear: ['Linear', 'Bar in Bar', 'Cylinder', 'Thermometer', 'Linear Vertical', 'Bar in Bar Vertical'],
}
export const designsFor = (id: string): string[] => ANIMATED_DESIGNS[id] ?? ['Default', 'Glow', 'Mono']

/** Colour themes — PowerBA bklit-catalog VARIANTS. */
export const ANIMATED_THEMES: Record<string, { pal: string[]; bg: string }> = {
  Default: { pal: ['#118dff', '#12b5a5', '#ff8a3d', '#7c5cff', '#e5488c', '#f5b301', '#22a06b', '#4cc3ff', '#8d6e63', '#90a4ae'], bg: '#ffffff' },
  Ocean: { pal: ['#0369a1', '#0284c7', '#38bdf8', '#2dd4bf', '#0d9488', '#155e75', '#67e8f9', '#2563eb', '#0891b2', '#7dd3fc'], bg: '#f0f9ff' },
  Sunset: { pal: ['#f97316', '#ef4444', '#f59e0b', '#ec4899', '#8b5cf6', '#facc15', '#fb7185', '#ea580c', '#a855f7', '#fda4af'], bg: '#fff7ed' },
  Forest: { pal: ['#166534', '#16a34a', '#65a30d', '#0d9488', '#a3e635', '#15803d', '#84cc16', '#134e4a', '#4ade80', '#365314'], bg: '#f0fdf4' },
  Neon: { pal: ['#22d3ee', '#a3e635', '#f0abfc', '#facc15', '#fb7185', '#34d399', '#818cf8', '#f472b6', '#38bdf8', '#e879f9'], bg: '#09090b' },
  Pastel: { pal: ['#93c5fd', '#6ee7b7', '#fcd34d', '#c4b5fd', '#f9a8d4', '#fca5a5', '#a5b4fc', '#5eead4', '#fde68a', '#d8b4fe'], bg: '#fdf4ff' },
  Mono: { pal: ['#18181b', '#3f3f46', '#52525b', '#71717a', '#a1a1aa', '#27272a', '#404040', '#737373', '#d4d4d8', '#171717'], bg: '#fafafa' },
  IBCS: { pal: ['#404040', '#808080', '#b0b0b0', '#d0d0d0', '#e5484d', '#16a34a', '#606060', '#989898', '#c8c8c8', '#282828'], bg: '#ffffff' },
}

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
export function animatedFor(visualType: string): string {
  if (visualType === 'slicer' || visualType === 'advancedSlicerVisual') return 'slicerpanel'
  const hit = ANIMATED_CHARTS.find((c) => c.fidelity.includes(visualType))?.id
  if (hit) return hit
  // Total mapping (ali: "di semua chart"): no visual ever falls back to a
  // label in DashboardView. Unknown/custom types render from their data.
  const t = visualType.toLowerCase()
  if (t.includes('slicer')) return 'slicerpanel'
  if (t.includes('map') || t.includes('geo')) return 'globe'
  if (t.includes('card') || t.includes('kpi') || t.includes('score')) return 'kpi'
  if (t.includes('table') || t.includes('matrix') || t.includes('pivot')) return 'table'
  if (t.includes('pie') || t.includes('donut') || t.includes('ring')) return 'ring'
  if (t.includes('line') || t.includes('area')) return 'area'
  if (t.includes('gauge')) return 'gauge'
  if (t.includes('text') || t.includes('shape') || t.includes('image') || t.includes('button') || t.includes('group')) return 'card'
  return 'bar'
}

/** Every fidelity visualType PowerBIN knows, for registry coverage tests. */
export const FIDELITY_VISUAL_TYPES = [
  'areaChart','stackedAreaChart','hundredPercentStackedAreaChart','barChart','columnChart',
  'clusteredBarChart','clusteredColumnChart','stackedBarChart','stackedColumnChart',
  'hundredPercentStackedBarChart','hundredPercentStackedColumnChart','lineChart',
  'lineStackedColumnComboChart','lineClusteredColumnComboChart','ribbonChart','waterfallChart',
  'funnel','scatterChart','pieChart','donutChart','treemap','map','filledMap','shapeMap','azureMap',
  'gauge','kpi','scorecard','cardVisual','card','multiRowCard','tableEx','pivotTable',
  'decompositionTreeVisual','keyDriversVisual','slicer','advancedSlicerVisual','listSlicer','textSlicer',
  'narrativeVisual','qnaVisual','paginatedReportVisual','pythonVisual','scriptVisual',
  'textbox','shape','basicShape','image','actionButton','group',
] as const

export interface VisualStyle {
  mode: 'fidelity' | 'animated'
  /** Animated chart id override; null = counterpart of the visual type. */
  chart: string | null
  effect: string | null
  gaugeVariant: string | null
  /** Design variant (designs.html / bklit DESIGNS) for the chosen chart. */
  design?: string | null
  /** Colour theme (bklit VARIANTS). */
  theme?: string | null
}

export const FIDELITY: VisualStyle = { mode: 'fidelity', chart: null, effect: null, gaugeVariant: null, design: null, theme: null }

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

let PAL = ANIMATED_THEMES.Default.pal
let DESIGN: string | null = null
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const compact = (v: number) =>
  Math.abs(v) >= 1e9 ? `${(v / 1e9).toFixed(1)}B` : Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(1)}M`
  : Math.abs(v) >= 1e3 ? `${(v / 1e3).toFixed(1)}K` : String(Math.round(v * 100) / 100)

export function renderAnimated(
  chartId: string,
  data: ChartData,
  opts: { width: number; height: number; title?: string | null; effect?: string | null; gaugeVariant?: string | null; design?: string | null; theme?: string | null },
): string {
  const { width: w, height: h } = opts
  const theme = ANIMATED_THEMES[opts.theme ?? 'Default'] ?? ANIMATED_THEMES.Default
  PAL = theme.pal
  DESIGN = opts.design ?? null
  const dark = theme.bg === '#09090b' || ['Dark', 'Navy', 'Neon'].includes(opts.design ?? '')
  const ink = dark ? '#e4e4e7' : '#173f5f'
  const bg = ['Dark', 'Neon'].includes(opts.design ?? '') ? '#09090b' : opts.design === 'Navy' ? '#0f2040' : theme.bg
  const vals = data.series[0]?.values ?? []
  const labels = data.labels
  const title = opts.title ? `<text x="12" y="20" class="t">${esc(opts.title)}</text>` : ''
  const top = opts.title ? 30 : 10
  const body = renderBody(chartId, data, w, h, top, opts.gaugeVariant ?? null)
  // Effects are live canvas loops (lib/fx.ts, ported from PowerBA), drawn
  // over this SVG by AnimatedVisual — no static SVG overlay dots.
  const fx = (DESIGN ? `<text x="${w - 10}" y="${h - 8}" text-anchor="end" class="l">${esc(DESIGN)}</text>` : '')
  return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="100%" role="img" aria-label="${esc(opts.title ?? chartId)}">
<style>
.t{font:600 13px system-ui;fill:${ink}}.l{font:10px system-ui;fill:${dark ? '#a1a1aa' : '#64748b'}}.v{font:700 12px system-ui;fill:${ink}}
.big{font:800 34px system-ui;fill:${ink}}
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
<rect width="${w}" height="${h}" fill="${bg}"/>${title}${body}${fx}</svg>`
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
    case 'kpi': case 'card': {
      // New card visual with several measures (FMCG KPI strip): auto-convert
      // to a row of KPI cards, PowerBA style, one per measure.
      if (d.series.length > 1 && labels.length <= 2) {
        const cw = (w - 24) / d.series.length
        return d.series.map((sr, i) => {
          const v = sr.values[sr.values.length - 1] ?? 0
          const x = 12 + i * cw
          return `<rect x="${x + 4}" y="${top + 4}" width="${cw - 8}" height="${h - top - 14}" rx="12" fill="#fff" stroke="rgba(15,53,86,.12)"/><text x="${x + 16}" y="${top + 16}" class="l">${esc(sr.name.slice(0, 22))}</text><text x="${x + 16}" y="${top + Math.max(42, Math.min(56, h - top - 24))}" class="big countup" style="font-size:${Math.max(15, Math.min(26, cw / 7, h * 0.34))}px" data-value="${v}">${compact(v)}</text><path class="line" d="M${x + 16},${h - 22} q${cw / 4},-14 ${cw / 2},0 t${cw / 2 - 20},0" fill="none" stroke="${PAL[i % 10]}" stroke-width="2"/>`
        }).join('')
      }
      const v = vals[vals.length - 1] ?? vals[0]
      const prev = vals.length > 1 ? vals[vals.length - 2] : null
      const delta = prev ? ((v - prev) / Math.abs(prev)) * 100 : null
      const target = vals2.length ? vals2[vals2.length - 1] : max
      const spark = pts(vals, 30, w - 60, h - 64, 34, max)
      return `<text x="24" y="${top + 12}" class="l">${esc(d.series[0]?.name ?? 'KPI')}</text>
<text x="24" y="${top + Math.min(62, Math.max(44, h * 0.5))}" class="big countup" font-size="${Math.max(20, Math.min(34, h * 0.3))}" data-value="${v}">${compact(v)}</text>
${delta !== null ? `<text x="24" y="${top + 80}" font-size="13" font-weight="700" fill="${delta >= 0 ? '#16a34a' : '#e5484d'}">${delta >= 0 ? '▲' : '▼'} ${Math.abs(delta).toFixed(1)}% vs previous</text>` : ''}
<rect x="24" y="${h - 24}" width="${w - 48}" height="7" rx="3.5" fill="rgba(100,116,139,.25)"/><rect class="fade" x="24" y="${h - 24}" width="${(w - 48) * Math.min(1, v / (target || 1))}" height="7" rx="3.5" fill="${PAL[2]}"/>
<path class="line" d="${pathOf(spark)}" fill="none" stroke="${PAL[0]}" stroke-width="2"/>`
    }
    case 'multirow': {
      const rh = (h - top - 12) / Math.max(vals.length, 1)
      return vals.map((v, i) => `<text x="18" y="${top + 8 + i * rh + rh / 2}" class="l">${esc(String(labels[i] ?? '').slice(0, 22))}</text><text x="${w - 18}" y="${top + 8 + i * rh + rh / 2}" text-anchor="end" class="v countup" data-value="${v}">${compact(v)}</text><line x1="14" y1="${top + 8 + (i + 1) * rh}" x2="${w - 14}" y2="${top + 8 + (i + 1) * rh}" stroke="rgba(100,116,139,.2)"/>`).join('')
    }
    case 'table': case 'matrix': {
      const cols = d.series.length
      const labelW = Math.min(130, w * 0.3)
      const cw = (w - labelW - 14) / Math.max(cols, 1)
      const rh = Math.min(26, (h - top - 34) / Math.max(vals.length, 1))
      let s = `<text x="14" y="${top + 14}" class="v">${esc('Category')}</text>` + d.series.map((sr, c) => `<text x="${labelW + c * cw + cw - 8}" y="${top + 14}" text-anchor="end" class="v">${esc(sr.name.slice(0, Math.max(4, Math.floor(cw / 7))))}</text>`).join('')
      s += vals.map((_v, i) => {
        const y = top + 22 + i * rh
        const cells = d.series.map((sr, c) => {
          const cell = sr.values[i] ?? 0
          const heat = id === 'matrix' ? `<rect x="${labelW + c * cw}" y="${y - rh + 6}" width="${cw - 3}" height="${rh - 3}" rx="3" fill="${PAL[0]}" opacity="${0.08 + 0.75 * (cell / Math.max(...sr.values, 1))}"/>` : ''
          return `${heat}<text x="${labelW + c * cw + cw - 8}" y="${y}" text-anchor="end" class="l">${compact(cell)}</text>`
        }).join('')
        return `<text x="14" y="${y}" class="l">${esc(String(labels[i] ?? '').slice(0, 18))}</text>${cells}`
      }).join('')
      return s
    }
    case 'treemap': {
      // squarified-ish: rows split by share (PowerBA treemap port)
      let x = 12, y = top + 8
      const W = w - 24, H = h - top - 20
      const sorted = vals.map((v, i) => [v, labels[i]] as const).sort((a, b) => b[0] - a[0])
      let remaining = total, remW = W
      return sorted.map(([v, lab], i) => {
        const frac = v / remaining
        const bw = i === sorted.length - 1 ? remW : Math.max(28, remW * Math.min(0.72, frac * 1.35))
        const s = `<rect class="fade" style="animation-delay:${i * 50}ms" x="${x}" y="${y}" width="${bw - 3}" height="${H - 3}" rx="6" fill="${PAL[i % 10]}"><title>${esc(String(lab))}: ${compact(v)}</title></rect>${bw > 52 ? `<text x="${x + 8}" y="${y + 20}" fill="#fff" font-size="11" font-weight="700">${esc(String(lab).slice(0, 14))}</text><text x="${x + 8}" y="${y + 36}" fill="#fff" font-size="10">${compact(v)}</text>` : ''}`
        x += bw; remW -= bw; remaining -= v
        return s
      }).join('')
    }
    case 'chord': case 'network': case 'decomposition': {
      const nodes = labels.slice(0, 10)
      const pos = nodes.map((_, i) => {
        const ang = (i / Math.max(nodes.length, 1)) * Math.PI * 2 - Math.PI / 2
        return [cx + R * 0.82 * Math.cos(ang), cy + R * 0.82 * Math.sin(ang)] as const
      })
      let s = ''
      if (id === 'decomposition') {
        s += `<rect x="${cx - 52}" y="${top + 6}" width="104" height="30" rx="8" fill="#173f5f"/><text x="${cx}" y="${top + 25}" text-anchor="middle" fill="#fff" font-size="12" font-weight="700">Total ${compact(total)}</text>`
        s += nodes.map((lab, i) => {
          const x = 40 + ((w - 80) * (i + 0.5)) / nodes.length
          return `<path class="fade" d="M${cx},${top + 36} C${cx},${top + 70} ${x},${top + 70} ${x},${top + 96}" fill="none" stroke="${PAL[i % 10]}" stroke-width="${2 + 8 * (vals[i] / total)}" opacity=".7"/><rect x="${x - 34}" y="${top + 96}" width="68" height="42" rx="8" fill="${PAL[i % 10]}"/><text x="${x}" y="${top + 113}" text-anchor="middle" fill="#fff" font-size="10" font-weight="700">${esc(String(lab).slice(0, 10))}</text><text x="${x}" y="${top + 128}" text-anchor="middle" fill="#fff" font-size="10">${compact(vals[i])}</text>`
        }).join('')
        return s
      }
      s += pos.map((p, i) => pos.map((q, j) => (j > i && (i + j) % 2 === 0
        ? `<path class="fade" d="M${p[0]},${p[1]} Q${cx},${cy} ${q[0]},${q[1]}" fill="none" stroke="${PAL[i % 10]}" stroke-width="${1 + 5 * (Math.min(vals[i], vals[j]) / max)}" opacity=".4"/>` : '')).join('')).join('')
      s += pos.map((p, i) => `<circle class="pop" style="animation-delay:${i * 60}ms" cx="${p[0]}" cy="${p[1]}" r="${9 + 15 * (vals[i] / max)}" fill="${PAL[i % 10]}"><title>${esc(String(nodes[i]))}: ${compact(vals[i])}</title></circle><text x="${p[0]}" y="${p[1] + 3}" text-anchor="middle" fill="#fff" font-size="9" font-weight="700">${esc(String(nodes[i]).slice(0, 8))}</text>`).join('')
      return s
    }
    case 'bullet': case 'lollipop': {
      const rh = (h - top - 14) / Math.max(vals.length, 1)
      return vals.map((v, i) => {
        const y = top + 8 + i * rh + rh / 2
        const x2 = 118 + ((w - 160) * v) / max
        const target = vals2[i] ?? max * 0.8
        const tx = 118 + ((w - 160) * target) / max
        const bar = id === 'bullet'
          ? `<rect x="118" y="${y - rh * 0.32}" width="${w - 160}" height="${rh * 0.64}" rx="4" fill="rgba(100,116,139,.18)"/><rect class="fade" x="118" y="${y - rh * 0.2}" width="${x2 - 118}" height="${rh * 0.4}" rx="3" fill="${PAL[i % 10]}"/><line x1="${tx}" y1="${y - rh * 0.42}" x2="${tx}" y2="${y + rh * 0.42}" stroke="#173f5f" stroke-width="3"/>`
          : `<line x1="118" y1="${y}" x2="${x2}" y2="${y}" stroke="${PAL[i % 10]}" stroke-width="3"/><circle class="pop" cx="${x2}" cy="${y}" r="7" fill="${PAL[i % 10]}"/>`
        return `<text x="110" y="${y + 3}" text-anchor="end" class="l">${esc(String(labels[i] ?? '').slice(0, 15))}</text>${bar}<text x="${w - 12}" y="${y + 3}" text-anchor="end" class="l">${compact(v)}</text>`
      }).join('')
    }
    case 'calendar': {
      const cols = 14, rows = Math.ceil(vals.length / cols)
      const cw = (w - 24) / cols, ch = Math.min(cw, (h - top - 20) / Math.max(rows, 1))
      return vals.map((v, i) => `<rect class="fade" style="animation-delay:${i * 25}ms" x="${12 + (i % cols) * cw + 1.5}" y="${top + 10 + Math.floor(i / cols) * ch + 1.5}" width="${cw - 3}" height="${ch - 3}" rx="3" fill="${PAL[6]}" opacity="${0.12 + 0.88 * (v / max)}"><title>${esc(String(labels[i] ?? ''))}: ${compact(v)}</title></rect>`).join('')
        + legend(labels, vals, w, h)
    }
    case 'wordcloud': {
      return vals.map((v, i) => {
        const fs = 11 + 30 * (v / max)
        const x = 30 + ((i * 173) % Math.max(w - 140, 60))
        const y = top + 34 + ((i * 67) % Math.max(h - top - 50, 40))
        return `<text class="pop" style="animation-delay:${i * 70}ms" x="${x}" y="${y}" font-size="${fs}" font-weight="800" fill="${PAL[i % 10]}" opacity=".9">${esc(String(labels[i] ?? '').slice(0, 16))}</text>`
      }).join('')
    }
    case 'parallel': {
      const axesN = Math.max(d.series.length, 2)
      const ax = (c: number) => 50 + ((w - 100) * c) / (axesN - 1)
      let s = d.series.map((sr, c) => `<line x1="${ax(c)}" y1="${top + 18}" x2="${ax(c)}" y2="${h - 34}" stroke="rgba(100,116,139,.4)"/><text x="${ax(c)}" y="${h - 16}" text-anchor="middle" class="l">${esc(sr.name.slice(0, 12))}</text>`).join('')
      s += labels.map((lab, i) => {
        const p = d.series.map((sr, c) => [ax(c), top + 18 + (h - top - 52) * (1 - (sr.values[i] ?? 0) / Math.max(...sr.values, 1))] as const)
        return `<path class="fade" style="animation-delay:${i * 50}ms" d="${pathOf(p as [number, number][])}" fill="none" stroke="${PAL[i % 10]}" stroke-width="2" opacity=".75"><title>${esc(String(lab))}</title></path>`
      }).join('')
      return s
    }
    case 'stream': case 'horizon': case 'ridge': {
      const a = axes(w, h, top, max, labels)
      if (id === 'stream') {
        const layers = d.series.length > 1 ? d.series : [d.series[0], { name: 'b', values: vals.map((v) => v * 0.55) }, { name: 'c', values: vals.map((v) => v * 0.3) }]
        return a.s + layers.map((sr, li) => {
          const topP = pts(sr.values.map((v, i) => v + layers.slice(0, li).reduce((acc, x) => acc + (x.values[i] ?? 0), 0)), a.L, a.pw, a.T, a.ph, max * 1.9)
          const botP = pts(layers.slice(0, li).reduce((acc, x) => acc.map((v, i) => v + (x.values[i] ?? 0)), vals.map(() => 0)), a.L, a.pw, a.T, a.ph, max * 1.9).reverse()
          return `<path class="fade" style="animation-delay:${li * 90}ms" d="${pathOf(topP)} ${botP.map((q) => `L${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(' ')} Z" fill="${PAL[li % 10]}" opacity=".75"/>`
        }).join('')
      }
      const bands = id === 'horizon' ? 3 : Math.min(vals.length, 6)
      const bh = (h - top - 30) / bands
      return Array.from({ length: bands }, (_, b) => {
        const slice = id === 'ridge' ? vals.map((v, i) => v * (0.35 + ((i + b * 3) % 7) / 9)) : vals.map((v) => Math.max(0, v - (max * b) / bands))
        const p = pts(slice, 52, w - 70, top + 8 + b * bh, bh - 6, max / (id === 'horizon' ? bands : 1))
        return `<path class="fade" style="animation-delay:${b * 80}ms" d="${pathOf(p)} L${w - 18},${top + 8 + (b + 1) * bh} L52,${top + 8 + (b + 1) * bh} Z" fill="${PAL[b % 10]}" opacity="${0.35 + b * 0.18}"/><text x="46" y="${top + 8 + b * bh + bh / 2}" text-anchor="end" class="l">${id === 'ridge' ? esc(String(labels[b] ?? '').slice(0, 8)) : `band ${b + 1}`}</text>`
      }).join('')
    }
    case 'rose': {
      const n = vals.length
      return vals.map((v, i) => {
        const a0 = (i / n) * Math.PI * 2 - Math.PI / 2, a1 = ((i + 1) / n) * Math.PI * 2 - Math.PI / 2
        const r = R * (0.25 + 0.75 * (v / max))
        return `<path class="pop" style="animation-delay:${i * 60}ms" d="M${cx},${cy} L${cx + r * Math.cos(a0)},${cy + r * Math.sin(a0)} A${r},${r} 0 0 1 ${cx + r * Math.cos(a1)},${cy + r * Math.sin(a1)} Z" fill="${PAL[i % 10]}" opacity=".88" stroke="#fff" stroke-width="2"><title>${esc(String(labels[i] ?? ''))}: ${compact(v)}</title></path>`
      }).join('') + legend(labels, vals, w, h)
    }
    case 'activity': {
      const semi = DESIGN === 'Semi', sweep = DESIGN === '270°' ? 0.75 : semi ? 0.5 : 1
      return vals.slice(0, 6).map((v, i) => {
        const r = R * (1 - i * 0.15), c = 2 * Math.PI * r
        return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(100,116,139,.18)" stroke-width="11" stroke-dasharray="${c * sweep} ${c}" transform="rotate(${semi ? 180 : -90} ${cx} ${cy})"/><circle class="fade" cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${PAL[i % 10]}" stroke-width="11" stroke-linecap="round" stroke-dasharray="${DESIGN === 'Pattern fill' ? '3 7' : `${c * sweep * (v / max)} ${c}`}" transform="rotate(${semi ? 180 : -90} ${cx} ${cy})"><title>${esc(String(labels[i] ?? ''))}: ${compact(v)}</title></circle>`
      }).join('') + legend(labels, vals, w, h)
    }
    case 'linear': {
      const vertical = (DESIGN ?? '').includes('Vertical')
      const rh = (h - top - 14) / Math.max(vals.length, 1)
      return vals.map((v, i) => {
        const f = v / max
        if (vertical) {
          const bw = (w - 40) / vals.length, x = 20 + i * bw, bh = h - top - 44
          return `<rect x="${x + 6}" y="${top + 8}" width="${bw - 14}" height="${bh}" rx="8" fill="rgba(100,116,139,.18)"/><rect class="fade" x="${x + 6}" y="${top + 8 + bh * (1 - f)}" width="${bw - 14}" height="${bh * f}" rx="8" fill="${PAL[i % 10]}"/><text x="${x + bw / 2}" y="${h - 12}" text-anchor="middle" class="l">${esc(String(labels[i] ?? '').slice(0, 9))}</text>`
        }
        const y = top + 8 + i * rh
        const inner = DESIGN === 'Bar in Bar'
          ? `<rect x="118" y="${y + rh * 0.18}" width="${w - 170}" height="${rh * 0.64}" rx="6" fill="rgba(100,116,139,.2)"/><rect class="fade" x="118" y="${y + rh * 0.3}" width="${(w - 170) * f}" height="${rh * 0.4}" rx="4" fill="${PAL[i % 10]}"/>`
          : DESIGN === 'Thermometer'
            ? `<circle cx="132" cy="${y + rh / 2}" r="${rh * 0.34}" fill="${PAL[i % 10]}"/><rect x="132" y="${y + rh * 0.34}" width="${w - 190}" height="${rh * 0.32}" rx="${rh * 0.16}" fill="rgba(100,116,139,.2)"/><rect class="fade" x="132" y="${y + rh * 0.34}" width="${(w - 190) * f}" height="${rh * 0.32}" rx="${rh * 0.16}" fill="${PAL[i % 10]}"/>`
            : DESIGN === 'Cylinder'
              ? `<rect x="118" y="${y + rh * 0.16}" width="${w - 170}" height="${rh * 0.68}" rx="${rh * 0.34}" fill="rgba(100,116,139,.2)"/><rect class="fade" x="118" y="${y + rh * 0.16}" width="${(w - 170) * f}" height="${rh * 0.68}" rx="${rh * 0.34}" fill="${PAL[i % 10]}" opacity=".85"/><ellipse cx="${118 + (w - 170) * f}" cy="${y + rh / 2}" rx="6" ry="${rh * 0.34}" fill="${PAL[i % 10]}"/>`
              : `<rect x="118" y="${y + rh * 0.24}" width="${w - 170}" height="${rh * 0.52}" rx="7" fill="rgba(100,116,139,.18)"/><rect class="fade" x="118" y="${y + rh * 0.24}" width="${(w - 170) * f}" height="${rh * 0.52}" rx="7" fill="${PAL[i % 10]}"/>`
        return `<text x="110" y="${y + rh / 2 + 3}" text-anchor="end" class="l">${esc(String(labels[i] ?? '').slice(0, 15))}</text>${inner}<text x="${w - 12}" y="${y + rh / 2 + 3}" text-anchor="end" class="l">${compact(v)}</text>`
      }).join('')
    }
    case 'datepicker': case 'slicerpanel': {
      const presets = id === 'datepicker' ? ['Last 12M', 'Last 6M', 'Last 3M', 'All'] : labels.slice(0, 8).map(String)
      const cols = id === 'datepicker' ? 4 : 2
      const bw = (w - 40 - (cols - 1) * 8) / cols
      let s = presets.map((p, i) => {
        const x = 20 + (i % cols) * (bw + 8), y = top + 14 + Math.floor(i / cols) * 40
        return `<rect class="fade" x="${x}" y="${y}" width="${bw}" height="32" rx="16" fill="${i === 0 ? PAL[0] : 'rgba(100,116,139,.14)'}"/><text x="${x + bw / 2}" y="${y + 20}" text-anchor="middle" font-size="11" font-weight="700" fill="${i === 0 ? '#fff' : '#64748b'}">${esc(p.slice(0, 18))}</text>`
      }).join('')
      if (id === 'datepicker') {
        const a = axes(w, h, top + 66, max, labels)
        s += a.s + `<path class="line" d="${pathOf(pts(vals, a.L, a.pw, a.T, a.ph, max))}" fill="none" stroke="${PAL[0]}" stroke-width="2.5"/>`
        s += `<text x="20" y="${top + 62}" class="l">${esc(String(labels[0] ?? ''))} – ${esc(String(labels[labels.length - 1] ?? ''))}</text>`
      } else {
        s += `<text x="20" y="${h - 14}" class="l">Multi-select panel — filtering stays with the fidelity slicer</text>`
      }
      return s
    }
    case 'pictogram': {
      const share = vals[0] / total
      const filled = Math.round(share * 100)
      return Array.from({ length: 100 }, (_, i) => {
        const x = 24 + (i % 10) * ((w - 48) / 10), y = top + 16 + Math.floor(i / 10) * ((h - top - 60) / 10)
        return `<circle class="pop" style="animation-delay:${i * 12}ms" cx="${x + 12}" cy="${y + 8}" r="7" fill="${i < filled ? PAL[0] : 'rgba(100,116,139,.22)'}"/>`
      }).join('') + `<text x="${cx}" y="${h - 12}" text-anchor="middle" class="v">${esc(String(labels[0] ?? ''))}: ${(share * 100).toFixed(1)}% of total</text>`
    }
    default:
      return renderBody('bar', d, w, h, top, variant)
  }
}

function legend(labels: string[], vals: number[], w: number, h: number): string {
  const items = labels.slice(0, 6)
  const perRow = 3, cw = (w - 24) / perRow
  return items.map((lab, i) => {
    const x = 12 + (i % perRow) * cw, y = h - 30 + Math.floor(i / perRow) * 15
    return `<rect x="${x}" y="${y}" width="9" height="9" rx="2" fill="${PAL[i % 10]}"/><text x="${x + 13}" y="${y + 8}" class="l">${esc(String(lab).slice(0, 12))} ${compact(vals[i])}</text>`
  }).join('')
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

