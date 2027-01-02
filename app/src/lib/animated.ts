// Animated style (phase 2): every chart and effect from ali's PowerBA catalog
// (bklit charts + effects, his own canvas implementations there), ported to
// dependency-free SVG rendering here so desktop (Tauri) and web share it.
// Data comes from the PowerBIN engine (`export.visualData` summarized CSV of
// the visual, filters/slicers applied) — never dummy data. Convert changes
// drawing only; fields, filters and cross-filter are untouched.
import { axisCompactFormatter, compactValue } from './displayValue.ts'
import { gaugeReading } from './gauge.ts'

export { gaugeReading } from './gauge.ts'
import { countryName, detectGeo, geoFallbackRows, globeScreenLabels, isCountryLabel, quantileBuckets, wrapGeoNote } from './geo.ts'
import { barEnd, barPath } from './barGeometry.ts'
import { axisAssignment, axisBandHeight, axisLabelIndices, bottomLegendCols, bottomLegendLayout, clampLabelCentre, columnWidths, declutterLabels, diagonalHeaderLayout, donutGeometry, horizontalBarRows, squareLegendLayout, tableGeometry, tableRows, tableTextBaseline, tableTotalGeometry, textWidth, treemapTiles, uniformLabelOrientation, usesSecondaryAxis, type DiagonalHeader } from './chartLayout.ts'

export { isCountryLabel }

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
  { id: 'choropleth', label: 'Choropleth Chart', fidelity: ['filledMap', 'shapeMap'], isNew: false, note: 'Flat world map: countries coloured by value, quantile legend, zoom.' },
  { id: 'composed', label: 'Composed Chart', fidelity: ['lineStackedColumnComboChart', 'lineClusteredColumnComboChart'], isNew: false },
  { id: 'funnel', label: 'Funnel Chart', fidelity: ['funnel'], isNew: false },
  { id: 'gantt', label: 'Gantt Chart', fidelity: [], isNew: true, note: 'Bars span start..end numeric columns when two exist, else value-length bars.' },
  { id: 'gauge', label: 'Gauge', fidelity: ['gauge'], isNew: false, note: '13 design variants from PowerBA.' },
  { id: 'globe', label: 'Globe Chart PowerBA', fidelity: ['map', 'azureMap'], isNew: false, note: 'PowerBA globe: grey land on blue ocean, orange pins, facing-viewer panel, Globe/Map morph.' },
  { id: 'globebklit', label: 'Globe Chart Bklit', fidelity: [], isNew: false, note: 'Bklit globe: quantile buckets, hatch on no-data countries, dark markers, Globe/Map morph.' },
  { id: 'heatmap', label: 'Heatmap Chart', fidelity: [], isNew: true },
  { id: 'line', label: 'Line Chart', fidelity: ['lineChart'], isNew: false },
  { id: 'live', label: 'Live Line Chart', fidelity: [], isNew: true, note: 'Animated sweep over the value series (live pulse), data itself is the visual data.' },
  { id: 'particle', label: 'Particle Line', fidelity: ['lineChart'], isNew: false },
  { id: 'pie', label: 'Pie Chart', fidelity: ['pieChart', 'donutChart'], isNew: false },
  { id: 'profitloss', label: 'Profit/Loss Line', fidelity: [], isNew: true, note: 'Period-over-period change of the value series, green/red.' },
  { id: 'radar', label: 'Radar Chart', fidelity: [], isNew: true },
  { id: 'radial', label: 'Radial Chart', fidelity: [], isNew: true },
  { id: 'ring', label: 'Ring Chart', fidelity: [], isNew: false },
  { id: 'sankey', label: 'Sankey Chart', fidelity: [], isNew: true, note: 'Cross-tab flow first dimension -> second dimension; one dimension: Total -> categories.' },
  { id: 'scatter', label: 'Scatter Chart', fidelity: ['scatterChart'], isNew: false },
  { id: 'sparkline', label: 'Sparkline', fidelity: [], isNew: true },
  { id: 'sunburst', label: 'Sunburst Chart', fidelity: [], isNew: false, note: 'Cross-tab two rings (dimension, sub-dimension); one dimension: total centre + category ring.' },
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
  { id: 'table', label: 'Table', fidelity: ['tableEx', 'table', 'narrativeVisual', 'aiNarratives', 'qnaVisual', 'paginatedReportVisual', 'pythonVisual', 'scriptVisual', 'powerAppsVisual', 'powerAutomateVisual', 'powerApps', 'powerAutomate'], isNew: false },
  { id: 'matrix', label: 'Matrix', fidelity: ['pivotTable', 'matrix'], isNew: false, note: 'Heat-shaded matrix from summarized rows.' },
  { id: 'decomposition', label: 'Decomposition Tree', fidelity: ['decompositionTreeVisual', 'keyDriversVisual'], isNew: false, note: 'Total splitting into category branches (one level in summarized data).' },
]

/** Design variants per chart — PowerBA bklit-catalog DESIGNS + designs.html selectors. */
export const ANIMATED_DESIGNS: Record<string, string[]> = {
  area: ['Gradient', 'Solid', 'Step', 'Dots', 'Glow', 'Minimal', 'Stacked', '100% Stacked'],
  bar: ['Rounded', 'Sharp', 'Lollipop', 'Pattern', 'Horizontal', 'Stacked', 'Horizontal Stacked', '100% Stacked', '100% Horizontal Stacked', 'Glow'],
  line: ['Smooth', 'Step', 'Dots', 'Dashed', 'Glow', 'Minimal'],
  composed: ['Bar + Line', 'Area + Line', 'Stacked Bar + Line', 'Dual Axis', 'Powerviz'],
  sparkline: ['Area', 'Line', 'Bars', 'Dots', 'Glow'],
  gauge: ['Notches', 'Needle', 'Triangle', 'Polygon', 'Solid Arc', 'Sector', 'Progress Ring', 'Zones', 'Dots', 'Gradient', 'Pattern', 'Semicircle', 'Linear'],
  pie: ['Pie', 'Donut', 'Exploded', 'Pattern', 'Glow', 'Labels'],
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
  rose: ['Rose', 'Glow', 'Mono'],
}
export const designsFor = (id: string): string[] => ANIMATED_DESIGNS[id] ?? ['Default', 'Glow', 'Mono']


/** KPI Card designs — exact PowerBA designs.html kpiThemes/kpiClass/kpiLayer + CSS. */
export const KPI_THEMES: Record<string, { bg: string; ink: string; layer: string; radius: number; border?: string; accent: string; font?: string }> = {
  Light:   { bg: '#ffffff', ink: '#173f5f', layer: 'spark',    radius: 16, border: '#dbe4ec', accent: '#14b8a6' },
  Dark:    { bg: '#151a22', ink: '#f2f6fa', layer: 'spark',    radius: 16, accent: '#14b8a6' },
  Navy:    { bg: 'linear-gradient(135deg,#0b2a4a,#0f5f8a)', ink: '#ffffff', layer: 'bar', radius: 16, accent: '#ffffff' },
  Mint:    { bg: 'linear-gradient(135deg,#d9f7ec,#eefcf6)', ink: '#065f46', layer: 'progress', radius: 16, accent: '#14b8a6' },
  Sunset:  { bg: 'linear-gradient(135deg,#ff8a5c,#e5484d)', ink: '#ffffff', layer: 'spark', radius: 16, accent: '#14b8a6' },
  Glass:   { bg: 'rgba(255,255,255,.65)', ink: '#173f5f', layer: 'spark', radius: 16, border: '#ffffff', accent: '#14b8a6' },
  IBCS:    { bg: '#ffffff', ink: '#111111', layer: 'bullet',   radius: 2, border: '#333333', accent: '#0f7ea8', font: 'Arial' },
  Minimal: { bg: 'transparent', ink: '#173f5f', layer: 'none', radius: 16, accent: '#14b8a6' },
  Neon:    { bg: '#0a0f1e', ink: '#7df9ff', layer: 'spark',    radius: 16, border: '#164e63', accent: '#22d3ee' },
  Pastel:  { bg: 'linear-gradient(135deg,#fde68a,#fbcfe8,#bfdbfe)', ink: '#4a2c6d', layer: 'donut', radius: 16, accent: '#14b8a6' },
  Forest:  { bg: 'linear-gradient(135deg,#14532d,#166534)', ink: '#ecfdf5', layer: 'progress', radius: 16, accent: '#14b8a6' },
  Mono:    { bg: '#f8fafc', ink: '#173f5f', layer: 'bar',      radius: 6, accent: '#0f7ea8' },
}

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
  { id: 'particle', label: 'Particle Line', fig: 'Fig. 01', note: 'Drag across the line to scatter a segment into particles' },
  { id: 'fx-lightband', label: 'Light Band', fig: 'Fig. 02', note: 'A band of light follows the curve and spills into the fill · Siri palette' },
  { id: 'fx-aurora', label: 'Aurora Strands', fig: 'Fig. 03', note: 'Strands of light wave around each line · Aurora palette' },
  { id: 'fx-glitch', label: 'Glitch Bars', fig: 'Fig. 04', note: 'Rows tear and colour channels split as bars rise · Siri palette' },
  { id: 'fx-glyph', label: 'Glyph Rain', fig: 'Fig. 05', note: 'Glyph rain falls through each slice · Aurora palette' },
  { id: 'fx-sparks', label: 'Slice Sparks', fig: 'Fig. 06', note: 'Sparks trace the edge of each slice · Ember palette' },
  { id: 'fx-glow', label: 'Warm Glow', fig: 'Fig. 07', note: 'A warm glow pulses behind the chart · Ember palette' },
] as const

/** Bklit Utility set (bklit.com Utility menu): composable chart layers the
 * editor toggles per visual (Format visual, paintbrush tab). Every entry
 * draws from the visual's real data — trend/projection are least-squares
 * on the first series, weekends/deadline read the date labels, callout
 * marks the maximum datum, brush selects a real datum range. */
export const ANIMATED_UTILITIES = [
  { id: 'legend', label: 'Legend', note: 'Series/category legend with values' },
  { id: 'grid', label: 'Grid', note: 'Horizontal and vertical grid lines' },
  { id: 'background', label: 'Background', note: 'Gradient wash and dot field behind the plot' },
  { id: 'patterns', label: 'Patterns', note: 'Diagonal hatch pattern over the plot' },
  { id: 'dither', label: 'Dither', note: 'Pixel dither fading across the plot' },
  { id: 'shader-reveal', label: 'Shader Reveal', note: 'Animated shader sweep reveal', isNew: true },
  { id: 'reference-area', label: 'Reference Area', note: 'Shaded middle range of the categories' },
  { id: 'projection-line', label: 'Projection Line', note: 'Dashed forecast past the last point' },
  { id: 'band', label: 'Band', note: 'Mean ± one standard deviation band' },
  { id: 'weekends', label: 'Weekends', note: 'Saturday/Sunday columns shaded' },
  { id: 'deadline', label: 'Deadline', note: 'Deadline marker at the last period' },
  { id: 'trend-line', label: 'Trend Line', note: 'Least-squares trend across the series' },
  { id: 'markers', label: 'Markers', note: 'A marker on every data point' },
  { id: 'callout', label: 'Callout', note: 'Annotation on the maximum point', isNew: true },
  { id: 'tooltip', label: 'Tooltip', note: 'Pinned summary panel (hover tooltip stays on)' },
  { id: 'brush', label: 'Brush', note: 'Drag to select a datum range and its total' },
  { id: 'x-axis', label: 'X Axis', note: 'Category axis line, ticks and labels' },
  { id: 'y-axis', label: 'Y Axis', note: 'Value axis line, ticks and labels' },
] as const
export type AnimatedUtilityId = (typeof ANIMATED_UTILITIES)[number]['id']
export const UTILITY_IDS = ANIMATED_UTILITIES.map((u) => u.id) as string[]
/** Utility layers that annotate a globe/choropleth without drawing
 * a cartesian plot over the map (see utilityOverlayGroup). */
export const GEO_UTILITY_IDS = ['legend', 'tooltip', 'callout', 'x-axis', 'y-axis', 'brush']
/** Keep only known utility ids, in registry order, de-duplicated. */
export function cleanUtilities(list: readonly string[] | null | undefined): string[] {
  const want = new Set(list ?? [])
  return UTILITY_IDS.filter((id) => want.has(id))
}

/** Least-squares line over the series index, plus the next-step forecast. */
export function linearTrend(values: number[]): { slope: number; intercept: number; at: (i: number) => number } {
  const n = values.length
  if (!n) return { slope: 0, intercept: 0, at: () => 0 }
  const mx = (n - 1) / 2
  const my = values.reduce((a, v) => a + v, 0) / n
  let num = 0, den = 0
  values.forEach((v, i) => { num += (i - mx) * (v - my); den += (i - mx) ** 2 })
  const slope = den ? num / den : 0
  const intercept = my - slope * mx
  return { slope, intercept, at: (i) => intercept + slope * i }
}

/** A percent-shaped series (YoY %, margin, rate, a % format string):
 * its grouped values are ratios, so summing them — donut centre,
 * brush total, share denominator — invents a total that is not the
 * measure's total (YoY slices +10/+20/-5 read a +25% centre). */
export function isPercentSeries(name: string | undefined, fmt?: string | null): boolean {
  return !!fmt?.includes('%')
    || /%|yoy|growth|margin|\brate\b|\bratio\b|\bpercent(?:age)?\b|\bpct\b|\bproportion\b/i.test(name ?? '')
}

/** A series whose grouped values must not be summed into a total:
 * percents, averages, medians and distinct counts total only by
 * re-evaluating the measure with grouping dropped (the engine grand
 * total). Without that total the honest reading is none, not a sum.
 * Name-only detection is the fallback for a bare CSV: a distinct
 * count exports as `Count of Invoice`, indistinguishable from a
 * plain count by name, so annotateSeries also reads the bound
 * field's aggregation (the authoritative signal). */
export function isNonAdditiveSeries(name: string | undefined, fmt?: string | null): boolean {
  return isPercentSeries(name, fmt)
    || /^\s*(average|avg|mean|median|unique)\b/i.test(name ?? '')
    || /\bdistinct\b|\bper\b|\bshare\b/i.test(name ?? '')
}

/** A share-of-total is meaningless for a ratio/average series (an
 * average margin of +20% beside a +15% total read a 133% share).
 * Distinct counts keep their share of the engine total. */
export function isShareOmittedSeries(name: string | undefined, fmt?: string | null): boolean {
  return isPercentSeries(name, fmt)
    || /^\s*(average|avg|mean|median)\b/i.test(name ?? '')
    || /\bper\b|\bshare\b/i.test(name ?? '')
}

/** Implicit aggregations whose grouped values do not sum to the
 * grand total. `min`/`max`/`first`/`last` total by re-evaluating,
 * never by adding the per-category extremes. */
const NON_ADDITIVE_AGGREGATIONS = new Set([
  'average', 'avg', 'median', 'distinctCount', 'min', 'max',
  'stdDev', 'variance', 'var', 'first', 'last',
])
/** Of those, the ones with no share-of-total either (a distinct
 * count keeps its share of the engine total). */
const SHARE_OMITTED_AGGREGATIONS = new Set([
  'average', 'avg', 'median', 'min', 'max',
  'stdDev', 'variance', 'var', 'first', 'last',
])

/** Brush selection over datum indices: labels spanned and series totals.
 * A non-additive series has no brush total (null, read as —): summing
 * YoY % over the brushed months is not the brushed period's YoY. */
export function brushSummary(
  data: ChartData, start: number, end: number,
): { start: number; end: number; label: string; totals: { name: string; value: number | null }[] } {
  const n = data.labels.length
  const a = Math.max(0, Math.min(n - 1, Math.min(start, end)))
  const b = Math.max(0, Math.min(n - 1, Math.max(start, end)))
  return {
    start: a, end: b,
    label: a === b ? String(data.labels[a] ?? '') : `${data.labels[a]} – ${data.labels[b]}`,
    totals: data.series.map((sr, si) => ({
      name: sr.name,
      value: data.seriesNonAdditive?.[si] || isNonAdditiveSeries(sr.name)
        ? null
        : sr.values.slice(a, b + 1).reduce((s, v) => s + (Number.isFinite(v) ? v : 0), 0),
    })),
  }
}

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
  if (t.includes('navigator') || t.includes('button')) return 'slicerpanel'
  if (t.includes('narrative') || t.includes('qna') || t.includes('paginated') || t.includes('python') || t.includes('script') || t.includes('powerapps') || t.includes('powerautomate')) return 'table'
  if (t.includes('decomposition') || t.includes('keydriver')) return 'decomposition'
  // Custom visuals: a Sankey/choropleth type auto-converts to its own
  // chart, never the bar fallback / globe.
  if (t.includes('sankey')) return 'sankey'
  if (t.includes('choropleth')) return 'choropleth'
  if (t.includes('map') || t.includes('geo')) return 'globe'
  if (t.includes('card') || t.includes('kpi') || t.includes('score')) return 'kpi'
  if (t.includes('matrix') || t.includes('pivot')) return 'matrix'
  if (t.includes('table')) return 'table'
  if (t.includes('pie') || t.includes('donut')) return 'pie'
  if (t.includes('ring')) return 'ring'
  if (t.includes('line') || t.includes('area')) return 'area'
  if (t.includes('gauge')) return 'gauge'
  if (t.includes('text') || t.includes('shape') || t.includes('image') || t.includes('button') || t.includes('group')) return 'card'
  return 'bar'
}

/**
 * The design that keeps a fidelity visual's identity in Animated style
 * when the user picked none. Power BI's barChart/columnChart ARE the
 * stacked charts (the gallery names them so) — mapping them to grouped
 * bars, and 100% stacked to plain stacked, changed what the visual
 * means, not just how it looks. Clustered stays grouped, donut stays
 * donut, stacked/100% area keep their bands.
 */
export function defaultDesignFor(chartId: string, visualType: string): string | null {
  if (chartId === 'bar') {
    const horizontal = ['barChart', 'clusteredBarChart', 'stackedBarChart', 'hundredPercentStackedBarChart'].includes(visualType)
    if (visualType.startsWith('hundredPercentStacked'))
      return horizontal ? '100% Horizontal Stacked' : '100% Stacked'
    if (['barChart', 'columnChart', 'stackedBarChart', 'stackedColumnChart'].includes(visualType))
      return horizontal ? 'Horizontal Stacked' : 'Stacked'
    return horizontal ? 'Horizontal' : null
  }
  if (chartId === 'pie' && visualType.toLowerCase().includes('donut')) return 'Donut'
  if (chartId === 'area') {
    if (visualType === 'hundredPercentStackedAreaChart') return '100% Stacked'
    if (visualType === 'stackedAreaChart') return 'Stacked'
  }
  if (chartId === 'composed' && visualType === 'lineStackedColumnComboChart')
    return 'Stacked Bar + Line'
  return null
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
  'narrativeVisual','aiNarratives','qnaVisual','paginatedReportVisual','pythonVisual','scriptVisual',
  'powerApps','powerAutomate','powerAppsVisual','powerAutomateVisual','table','matrix',
  'textbox','shape','basicShape','image','actionButton','pageNavigator','bookmarkNavigator','group',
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
  /** Bklit Utility layers enabled for this visual (Format visual tab). */
  utilities?: string[]
}

export const FIDELITY: VisualStyle = { mode: 'fidelity', chart: null, effect: null, gaugeVariant: null, design: null, theme: null, utilities: [] }
/** Every chart is a bklit Animated chart by default: opening a report,
 * scrolling a chart into view, filtering, or toggling Utility/Effect
 * plays its entrance without a manual Convert Style step. Fidelity is
 * the explicit opt-out (Back to Fidelity / Convert Style -> Fidelity),
 * stored per visual/page so it survives reloads. Slicers and decorative
 * visuals still keep their fidelity rendering (AnimatedVisual), so
 * filtering never breaks. */
export const AUTO_ANIMATED: VisualStyle = { mode: 'animated', chart: null, effect: null, gaugeVariant: null, design: null, theme: null, utilities: [] }

// Style persistence: PowerBIN metadata in localStorage, keyed by
// document scope + report/page/visual name. The scope (published slug
// or file path, set by the app when a document is shown) is part of
// the key: report/page/visual names repeat across files, and without
// it a design picked in one document painted every same-named visual
// of the next document opened, including after a reload. The
// PBIX/PBIP file is never touched, so it stays valid in Power BI
// Desktop (which shows fidelity). Published pages share the same
// frontend, so the toggle works there too; the choice is per browser
// until server-side style metadata lands.
const KEY = 'powerbin-style-v1'
type StyleMap = Record<string, VisualStyle>
let cache: StyleMap | null = null
const listeners = new Set<(key: string) => void>()
let styleScope = ''
const SCOPE_CHANGED = '\0style-scope'

/** The document whose styles get/setStyle address (slug or path).
 * Report/page/visual names alone are not an identity: two files
 * sharing a report name reused each other's styles. */
export function setStyleScope(scope: string | null): void {
  const next = scope ?? ''
  if (next === styleScope) return
  styleScope = next
  // Every mounted visual re-reads its style under the new document.
  listeners.forEach((fn) => fn(SCOPE_CHANGED))
}

export function getStyleScope(): string {
  return styleScope
}

/**
 * Copies every style entry of scope `from` to scope `to`: a document
 * that materialises as a draft project (or gets published) keeps the
 * designs picked while it lived at its old path/slug. The source
 * entries stay, so reopening it there still shows them.
 */
export function migrateStyleScope(from: string, to: string): void {
  if (!from || !to || from === to) return
  const map = load()
  let copied = false
  for (const key of Object.keys(map)) {
    let parts: unknown = null
    try { parts = JSON.parse(key) } catch { /* legacy key */ }
    if (!Array.isArray(parts) || parts[0] !== from) continue
    const dest = JSON.stringify([to, parts[1], parts[2], parts[3]])
    // A pick already made under the destination scope is newer than
    // the source copy: overwriting it reverted the design (globe
    // back to fidelity) on the next materialisation/reload.
    if (map[dest]) continue
    map[dest] = { ...map[key] }
    copied = true
  }
  if (copied) persistStyles(map)
}

/**
 * The same document moved (draft materialisation, Save as): its
 * styles follow it to the new scope, then the scope switches.
 * Order matters — switching first made the caller's
 * `scope !== getStyleScope()` migration check dead code, so every
 * pick stayed under the old path and a reload at the draft path
 * reverted the canvas to fidelity/default globe. Returns the
 * previous scope (for sibling migrations, e.g. Power Query steps),
 * or `null` when the scope did not change.
 */
export function adoptStyleScope(next: string | null): string | null {
  const scope = next ?? ''
  if (scope === styleScope) return null
  const previous = styleScope
  if (previous && scope) migrateStyleScope(previous, scope)
  setStyleScope(scope)
  return previous
}

function persistStyles(map: StyleMap): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(map))
  } catch {
    /* storage unavailable: style lasts for the session */
  }
}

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
  // JSON tuple, never a joined string: a name containing the separator
  // must not collide with another report/page/visual split.
  return JSON.stringify([styleScope, report, page, visual])
}

/** Pre-scope key format, read only while no document scope is known. */
function legacyStyleKey(report: string, page: string, visual: string): string {
  return `${report}::${page}::${visual}`
}

function storedStyle(map: StyleMap, report: string, page: string, visual: string): VisualStyle | undefined {
  // With a scope, a legacy entry is ambiguous (which document wrote it?)
  // and must not paint this document; without one it is the only record.
  return map[styleKey(report, page, visual)] ?? (styleScope ? undefined : map[legacyStyleKey(report, page, visual)])
}

/**
 * Resolve one visual's style from its own entry and the page default.
 * Design/effect/chart are per-visual picks: a page default (`*`, from
 * Convert Page or a legacy entry) must never paint its Glow/Rose onto
 * every visual that has no entry of its own — only mode/theme/
 * utilities inherit from the page.
 */
export function resolveStyle(
  own: VisualStyle | undefined,
  pageDefault: VisualStyle | undefined,
  defaultFidelity = false,
): VisualStyle {
  // Fidelity carries no animated picks: a stored fidelity entry
  // that retained utilities/theme/chart (legacy entries, undo
  // restores) painted the old Background utility / theme background
  // and left its chip pressed over the fidelity visual. Back to
  // Fidelity stores FIDELITY (all picks cleared); resolving any
  // fidelity entry to that same shape keeps every surface honest.
  if (own) return own.mode === 'fidelity' ? { ...FIDELITY, utilities: [] } : { ...own }
  if (pageDefault)
    return pageDefault.mode === 'fidelity'
      ? { ...FIDELITY, utilities: [] }
      : { ...pageDefault, chart: null, design: null, effect: null, gaugeVariant: null }
  return { ...(defaultFidelity ? FIDELITY : AUTO_ANIMATED) }
}

export function getStyle(report: string, page: string, visual: string, defaultFidelity = false): VisualStyle {
  const map = load()
  // A copy, never the cached object (or the shared FIDELITY constant):
  // a caller mutating the result must not mutate every other visual.
  // PBIX/PBIT open as Power BI shows them (Fidelity); an explicit
  // stored style still wins. New/PBIP documents keep Animated.
  return resolveStyle(
    storedStyle(map, report, page, visual),
    storedStyle(map, report, page, '*'),
    defaultFidelity,
  )
}

/**
 * Switching the animated chart type keeps the picks that still mean
 * the same thing on the new chart and resets the rest: a design the
 * new chart also offers (Glow/Mono/Dots…) and the overlay-only Warm
 * Glow effect survive the switch — resetting Glow on every chart
 * change made the user re-pick it per chart (round-nine audit).
 * A design the new chart does not offer (Rose on a bar, KPI Dark on
 * a pie) and geometry-redrawing effects (glyph rain, glitch bars)
 * reset to the new type's default, so they never paint the old
 * chart's look onto the new one. Theme and utility layers are the
 * user's page-level look and stay.
 */
export function styleForChartChange(current: VisualStyle, chart: string): VisualStyle {
  if (current.chart === chart && current.mode === 'animated') return { ...current }
  return {
    ...current,
    mode: 'animated',
    chart,
    design: current.design && designsFor(chart).includes(current.design) ? current.design : null,
    effect: current.effect === 'fx-glow' ? current.effect : null,
    gaugeVariant: chart === 'gauge' ? current.gaugeVariant : null,
  }
}

/** Fidelity type changed: drop the pinned animated chart so the new
 * type inherits its own counterpart (Map -> Globe, bar -> Bar),
 * never the previous visual's chart. Glow design/effect are the
 * user's look and survive (AnimatedVisual drops a design the new
 * counterpart does not offer); other designs/effects reset.
 * Mode/theme stay. */
export function resetStyleChart(
  report: string,
  page: string,
  visual: string,
  defaultFidelity = false,
  opts: { notify?: boolean } = {},
): void {
  const cur = getStyle(report, page, visual, defaultFidelity)
  // Part of the fidelity type-change edit that follows it, not a step
  // of its own: one Ctrl+Z undoes that edit, not this reset alone.
  // Silent during the conversion: notifying here redrew (and
  // refetched) the OLD visual type with its auto chart, then the
  // edit landed and the new type drew again — two entrances and a
  // queued data fetch ahead of the conversion itself. The caller
  // notifies once the edit settles (notifyStyleChange), or restores
  // the previous style with a notify when the edit fails.
  applyStyle(report, page, visual, {
    ...cur,
    chart: null,
    design: cur.design === 'Glow' ? cur.design : null,
    effect: cur.effect === 'fx-glow' ? cur.effect : null,
    gaugeVariant: null,
  }, { record: false, notify: opts.notify })
}

/** Fires the style-change listeners for one visual without changing
 * its style (the settle step of a silent resetStyleChart). */
export function notifyStyleChange(report: string, page: string, visual: string): void {
  const key = styleKey(report, page, visual)
  listeners.forEach((fn) => fn(key))
}

/** Geo island failure text (world geometry fetch failed / still
 * loading): the island then shows a ranked bar list or a loading
 * note instead of the map, forever. AnimatedVisual watches for
 * this and swaps to the SVG globe/choropleth, which needs no
 * fetched geometry. The honest non-geo list ("Categories are not
 * geographic…") is not a failure and must not trigger the swap. */
export function geoIslandFailed(hostText: string): boolean {
  return /Map data failed to load/.test(hostText)
}

/** One undoable style change: the entries it replaced, both ways. */
interface StyleHistoryEntry {
  label: string
  before: Array<[string, VisualStyle | undefined]>
  after: Array<[string, VisualStyle | undefined]>
}

const styleUndoStack: StyleHistoryEntry[] = []
const styleHistoryListeners = new Set<(label: string) => void>()

/** A new undoable style step was recorded (not undo/redo/reset). */
export function onStyleHistoryChange(fn: (label: string) => void): () => void {
  styleHistoryListeners.add(fn)
  return () => styleHistoryListeners.delete(fn)
}
const styleRedoStack: StyleHistoryEntry[] = []
let applyingStyleHistory = false

const sameStyle = (a: VisualStyle | undefined, b: VisualStyle | undefined): boolean =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

function recordStyleChange(
  label: string,
  before: Array<[string, VisualStyle | undefined]>,
  after: Array<[string, VisualStyle | undefined]>,
): void {
  if (applyingStyleHistory) return
  const changed = after.some(([key, style]) => !sameStyle(before.find(([k]) => k === key)?.[1], style))
  if (!changed) return
  styleUndoStack.push({ label, before, after })
  styleRedoStack.length = 0
  styleHistoryListeners.forEach((fn) => fn(label))
}

/** Undo/redo availability of style changes, for the toolbar titles. */
export function styleHistoryState(): {
  canUndo: boolean
  canRedo: boolean
  undoLabel: string | null
  redoLabel: string | null
} {
  return {
    canUndo: styleUndoStack.length > 0,
    canRedo: styleRedoStack.length > 0,
    undoLabel: styleUndoStack.at(-1)?.label ?? null,
    redoLabel: styleRedoStack.at(-1)?.label ?? null,
  }
}

/** A different document starts with no style steps of the previous one. */
export function clearStyleHistory(): void {
  styleUndoStack.length = 0
  styleRedoStack.length = 0
}

function applyStyleEntries(entries: Array<[string, VisualStyle | undefined]>): void {
  const map = load()
  for (const [key, style] of entries) {
    if (style) map[key] = { ...style }
    else delete map[key]
  }
  persistStyles(map)
  for (const [key] of entries) listeners.forEach((fn) => fn(key))
}

/** Undoes the newest style change; resolves its label, or `null`. */
export function undoStyleChange(): string | null {
  const entry = styleUndoStack.pop()
  if (!entry) return null
  applyingStyleHistory = true
  try {
    applyStyleEntries(entry.before)
  } finally {
    applyingStyleHistory = false
  }
  styleRedoStack.push(entry)
  return entry.label
}

/** Redoes the newest undone style change; resolves its label, or `null`. */
export function redoStyleChange(): string | null {
  const entry = styleRedoStack.pop()
  if (!entry) return null
  applyingStyleHistory = true
  try {
    applyStyleEntries(entry.after)
  } finally {
    applyingStyleHistory = false
  }
  styleUndoStack.push(entry)
  return entry.label
}

/** The undo label of a style pick, from what actually changed. */
export function styleChangeLabel(before: VisualStyle, after: VisualStyle): string {
  if (after.mode === 'fidelity' && before.mode !== 'fidelity') return 'Restore fidelity style'
  if (after.design && after.design !== before.design) return `Change design to ${after.design}`
  if (after.chart && after.chart !== before.chart) return 'Change chart style'
  if (after.effect !== before.effect) return 'Change visual effect'
  if ((after.theme ?? null) !== (before.theme ?? null)) return 'Change visual theme'
  return 'Change visual style'
}

function applyStyle(
  report: string,
  page: string,
  visual: string,
  style: VisualStyle,
  opts: { label?: string; record?: boolean; notify?: boolean } = {},
): void {
  const map = load()
  const key = styleKey(report, page, visual)
  const before: Array<[string, VisualStyle | undefined]> = [[key, map[key] ? { ...map[key] } : undefined]]
  const effectiveBefore = getStyle(report, page, visual)
  // Fidelity is always stored explicitly: the no-style default is
  // AUTO_ANIMATED, so deleting the key (the old behaviour) would flip
  // Back to Fidelity / Convert Style -> Fidelity straight back to
  // Animated on the next read.
  map[key] = { ...style }
  persistStyles(map)
  if (opts.record !== false)
    recordStyleChange(opts.label ?? styleChangeLabel(effectiveBefore, style), before, [[key, { ...style }]])
  // Listeners fire even when the new style equals the old one:
  // re-picking the same Animated chart replays its entrance.
  // Only the target visual (or its page default) re-renders: a style
  // change on one chart must not replay every KPI count-up.
  if (opts.notify !== false) listeners.forEach((fn) => fn(key))
}

export function setStyle(report: string, page: string, visual: string, style: VisualStyle, label?: string): void {
  applyStyle(report, page, visual, style, { label })
}

/** Convert a whole page/report: page-level default style (`*` visual).
 * Per-visual overrides on the page are cleared first, so converting the
 * page back to Fidelity really reverts every visual (a visual converted
 * on its own used to stay animated). One undo step for the whole page. */
export function convertPage(report: string, page: string, mode: 'fidelity' | 'animated'): void {
  const map = load()
  // Delete exactly this page's entries (tuple match): a prefix delete
  // also cleared a sibling page whose name extended this one.
  const star = styleKey(report, page, '*')
  const legacyPrefix = `${report}::${page}::`
  const pageKeys = Object.keys(map).filter((key) => {
    let parts: unknown = null
    try { parts = JSON.parse(key) } catch { /* legacy key */ }
    if (Array.isArray(parts)) return parts[0] === styleScope && parts[1] === report && parts[2] === page
    return !styleScope && key.startsWith(legacyPrefix)
  })
  const before: Array<[string, VisualStyle | undefined]> = pageKeys.map((key) => [key, { ...map[key] }])
  if (!before.some(([key]) => key === star)) before.push([star, undefined])
  for (const key of pageKeys) delete map[key]
  const next: VisualStyle =
    mode === 'animated' ? { mode, chart: null, effect: null, gaugeVariant: null } : { ...FIDELITY }
  map[star] = { ...next }
  persistStyles(map)
  const after: Array<[string, VisualStyle | undefined]> = before.map(([key]) => [
    key,
    key === star ? { ...next } : undefined,
  ])
  recordStyleChange(
    mode === 'fidelity' ? 'Restore fidelity style for the page' : 'Apply animated style to the page',
    before,
    after,
  )
  listeners.forEach((fn) => fn(star))
}

/** Whether a style-change key targets this visual (itself or page `*`). */
export function styleChangeAffects(key: string, report: string, page: string, visual: string): boolean {
  return key === SCOPE_CHANGED || key === styleKey(report, page, visual) || key === styleKey(report, page, '*')
}

export function onStyleChange(fn: (key: string) => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** Identity of one Animated render. Style version and filter generation
 * are part of it: re-picking the same Animated chart, or a filter that
 * returns identical CSV, must still rerender and replay the entrance.
 * Width/height are deliberately absent, so a pure resize keeps the same
 * key and does not replay. */
export function animatedRenderKey(parts: {
  generation: number
  styleVersion: number
  retrySeq?: number
  viewportSeq?: number
  chart: string
  effect: string | null
  gaugeVariant: string | null
  design: string | null
  theme: string | null
  utilities?: string[]
  visualName: string
  /** Report/page identity: the same visual name on another page is a
   * different visual — its refetch is not a resize, and the previous
   * page's values must not sit unbadged while it lands. */
  identity?: string
  /** Bound fields identity: a bind/unbind repaints at once, never as a resize. */
  fieldsKey?: string
  /** A user sort override is active: backend row order is the drawn order. */
  preserveOrder?: boolean
}): string {
  return [parts.generation, parts.styleVersion, parts.retrySeq ?? 0, parts.viewportSeq ?? 0, parts.chart,
    parts.effect, parts.gaugeVariant, parts.design, parts.theme, cleanUtilities(parts.utilities).join(','),
    parts.identity ?? '', parts.visualName, parts.fieldsKey ?? '', parts.preserveOrder ? 'sorted' : ''].join('|')
}

/** Tooltip panel placement inside a box (the card, or the viewport for
 * the portalled panel): flip left of the cursor when the measured panel
 * would cross the right edge, flip above it near the bottom edge, then
 * clamp both axes inside the box so a wide panel (Margin % rows) is
 * never clipped on PC or mobile. */
export function tooltipPlacement(
  x: number, y: number, cardW: number, cardH: number, tipW: number, tipH: number,
): { left: number; top: number; flipped: boolean; flippedY: boolean } {
  const gap = 14
  const w = Math.min(tipW, Math.max(0, cardW - 8))
  const h = Math.min(tipH, Math.max(0, cardH - 8))
  const flipped = x + gap + w > cardW - 4
  const flippedY = y + gap + h > cardH - 4
  const left = Math.max(4, Math.min(flipped ? x - gap - w : x + gap, cardW - w - 4))
  const top = Math.max(4, Math.min(flippedY ? y - gap - h : y + gap, cardH - h - 4))
  return { left, top, flipped, flippedY }
}

/**
 * Identity of the data a set of hover/a11y points describes.
 * AnimatedVisual publishes points under this key and derives
 * `pointsStale` synchronously from the current props: a page
 * switch, filter generation, field rebind or chart change makes
 * the old points stale in the same render that shows the new
 * page/filter, before any effect flips a loading flag — the old
 * values sat one frame (or, on a same-name visual, a whole fetch)
 * labelled and clickable as current. A pure resize or design
 * restyle keeps the key: those points still describe the data.
 */
export function dataPointsKey(parts: {
  identity: string
  visualName: string
  generation: number
  fieldsKey: string
  chart: string
  preserveOrder?: boolean
}): string {
  return [parts.identity, parts.visualName, parts.generation,
    parts.fieldsKey, parts.chart, parts.preserveOrder ? 'sorted' : ''].join('|')
}

/** Published points are stale when they describe other data than
 * the visual now shows. No points is never stale (skeleton). */
export function pointsAreStale(
  publishedKey: string, currentKey: string, hasPoints: boolean,
): boolean {
  return hasPoints && publishedKey !== currentKey
}

/** A visual-data fetch someone cancelled on purpose (filter
 * mutation clearing the serial queue, a newer fetch taking the
 * lane) — not a data failure. The backend already retries a
 * lane-loser that is still latest; a cancellation that reaches
 * the visual is deliberate. */
export function isVisualFetchCancelled(error: string): boolean {
  return /cancel/i.test(error)
}

/**
 * What a failed visual-data fetch does next:
 * - `settle-cancelled`: cancelled with a chart already drawn.
 *   Keep that chart and its points (stale-keyed if the context
 *   moved) and clear every busy flag. Retrying re-queued the
 *   pre-mutation query ahead of the mutation that cancelled it,
 *   and treating it as a failure swapped a true chart for a
 *   "Cancelled" card; the generation bump that follows a
 *   mutation refetches anyway.
 * - `retry`: transient failure over a drawn chart, or
 *   cancelled before anything drew (initial-load lane race),
 *   with retry budget left: hold the current surface. A plain
 *   first-load failure stays terminal at once, as before.
 * - `terminal`: budget spent: swap to fidelity / failure card.
 * Every non-retry outcome must settle loading/updating/
 * island-pending — a terminal path that left one set sat on
 * the skeleton / Updating badge / aria-busy forever, because
 * no later effect run was guaranteed to clear it.
 */
export function visualFetchFailureAction(parts: {
  error: string
  hasChart: boolean
  retryDelay: number | null
}): 'settle-cancelled' | 'retry' | 'terminal' {
  if (parts.hasChart && isVisualFetchCancelled(parts.error)) return 'settle-cancelled'
  const retryable = parts.hasChart || isVisualFetchCancelled(parts.error)
  return retryable && parts.retryDelay !== null ? 'retry' : 'terminal'
}

/**
 * The keyboard/a11y point layer exists only over a drawn chart
 * surface. Published points outlive the surface in several
 * windows (identity/chart switch before effects clear them,
 * terminal failure, skeleton): rendering the buttons then
 * announced the previous visual's values over a skeleton or
 * error card, before the new data had settled — and a KPI
 * point could be tabbed to while no card was on screen at all.
 * Stale points over a drawn chart stay (labelled previous,
 * unclickable); points with no chart under them do not.
 */
export function pointsLayerVisible(parts: {
  hasPoints: boolean
  hasSurface: boolean
  loadError: string | null
}): boolean {
  return parts.hasPoints && parts.hasSurface && !parts.loadError
}

// ---------------------------------------------------------------------------
// Data: summarized visual CSV -> labels + numeric series.

export interface ChartData {
  labels: string[]
  series: { name: string; values: number[] }[]
  /** Fields bound to the visual's Tooltips well: shown in the hover
   * tooltip rows, never drawn as a series (Power BI parity — the
   * fidelity renderer already excludes the Tooltips role, the
   * animated CSV path drew Margin as a second bar series). */
  tooltipSeries?: { name: string; values: number[] }[]
  /** Original CSV row index per drawn position, set by renderAnimated
   * after its time/share reorder. Datum `data-index`/`data-pos` are the
   * drawn position (highlight/counting contract); `data-src-index` is
   * this original row for cross-filter. Without the split, clicking
   * the largest slice (drawn first) cross-filtered row 0. */
  srcIndex?: number[]
  /** Raw summarized rows (headers + cells) so text-only visuals (slicer,
   * table, narrative) render their real values, not "No data". */
  headers?: string[]
  rows?: string[][]
  /** Engine grand total per drawn series (grouping dropped), aligned
   * with `series`; null/absent = grouped-row sum. Distinct-count and
   * average measures do not total by summing grouped rows, so the
   * donut centre and map header count this, not the slice sum. */
  totals?: (number | null)[]
  /** Bound field role per drawn series, aligned with `series`
   * (annotateSeries / orderValueSeries). The gauge wells and the
   * KPI goal read this, never the series order or the measure
   * name — a Value measure called "Target Sales" is not a target. */
  seriesRoles?: (string | null)[]
  /** Per-series: grouped values must not sum into a total
   * (average / ratio / distinct count by aggregation or name). */
  seriesNonAdditive?: boolean[]
  /** Per-series: no share-of-total for this measure. */
  seriesShareOmitted?: boolean[]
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
  let t = String(s).trim()
  if (!t || t === '(Blank)' || t === 'BLANK') return NaN
  let sign = 1
  if (/^\(.*\)$/.test(t)) { sign = -1; t = t.slice(1, -1) }
  if (t.endsWith('-')) { sign = -1; t = t.slice(0, -1) }
  const v = Number(t.replace(/[$€£,\s%]/g, ''))
  return Number.isFinite(v) ? sign * v : NaN
}

export function chartData(csv: string): ChartData {
  const rows = parseCsv(csv)
  if (rows.length < 2) return { labels: [], series: [], headers: rows[0] ?? [], rows: [] }
  const [header, ...body] = rows
  // A one-column export with several rows is a value list (a Year slicer:
  // 2024, 2025), not a measure series labelled 1, 2, … — the Animated
  // slicer panel showed those row numbers instead of the years. A single
  // row stays a card value (one measure, one number).
  if (header.length === 1 && body.length > 1)
    return { labels: body.map((r) => (r[0] ?? '').trim() || '(Blank)'), series: [], headers: header, rows: body }
  const numericCols = header.map((_, c) => body.some((r) => !Number.isNaN(num(r[c] ?? ''))))
  // Legend-dimension pivot: (Period, Business Area, Actual) rows are a
  // stacked area whose series are the Business Areas over sorted
  // Periods. Without the pivot the chart labelled rows by Business
  // Area and drew Period itself as a flat series (Corporate Spend
  // "Stacked actual spend"). Strict shape only: 3 columns, numeric
  // time-like first column repeating, text legend column, numeric value.
  if (header.length === 3 && numericCols[0] && !numericCols[1] && numericCols[2]
    && /period|month|year|date|day|week|quarter/i.test(header[0])
    && body.every((r) => !Number.isNaN(num(r[0] ?? '')) && !Number.isNaN(num(r[2] ?? '')))) {
    const cats = [...new Set(body.map((r) => num(r[0])))].sort((a, b) => a - b)
    const legend = [...new Set(body.map((r) => r[1] ?? ''))]
    if (cats.length > 1 && cats.length < body.length && legend.length > 1 && legend.length <= 12) {
      const cell = new Map(body.map((r) => [`${num(r[0])}\0${r[1] ?? ''}`, num(r[2])]))
      return {
        labels: cats.map(String),
        series: legend.map((name) => ({
          name,
          values: cats.map((c) => cell.get(`${c}\0${name}`) ?? 0),
        })),
        headers: header,
        rows: body,
      }
    }
  }
  // First column is the category in summarized export order. A numeric
  // first column is still the label when it looks like a year/date/id
  // (or when every other column is text); otherwise the first text
  // column labels the rows and numeric columns are the series.
  const firstNumericLabel =
    numericCols[0] &&
    header.length > 1 &&
    (/year|date|month|day|week|quarter|\bid\b|code|rank/i.test(header[0]) ||
      // Several rows of 4-digit values are a year axis; one row is a
      // card of measures whose first value happens to be 1000-9999 —
      // eating it as a year label dropped the first KPI measure.
      (body.length > 1 && body.every((r) => /^\d{4}$/.test((r[0] ?? '').trim()))) ||
      !numericCols.slice(1).some(Boolean))
  const labelCol = firstNumericLabel ? 0 : numericCols.findIndex((n) => !n)
  const labels = body.map((r, i) => (labelCol >= 0 ? (r[labelCol] ?? '').trim() || '(Blank)' : String(i + 1)))
  const series = header
    .map((name, c) => ({ name, values: body.map((r) => num(r[c] ?? '')) }))
    .filter((_, c) => numericCols[c] && c !== labelCol)
    .map((s) => ({ name: s.name, values: s.values.map((v) => (Number.isNaN(v) ? 0 : v)) }))
  return { labels, series, headers: header, rows: body }
}

export interface VisualFieldLike {
  role?: string; kind?: string; aggregation?: string | null
  displayName?: string; field?: string | null
  formatString?: string | null
}

/** Series/field name with the implicit-aggregation prefix removed:
 * the CSV header reads `Average of Margin`, the field DTO `Margin`. */
const normSeriesName = (s: string | null | undefined): string =>
  (s ?? '').trim().toLowerCase()
    .replace(/^(?:sum|average|avg|count|distinct count|min|minimum|max|maximum|first|last|median|standard deviation|variance) of /, '')

/**
 * Annotate each drawn series with its bound field's role and
 * additivity. Matching consumes fields by occurrence: the same
 * measure bound to Value and TargetValue arrives as two series
 * with one name, and a name-only find handed both the first
 * field's role — the target well vanished and its value was read
 * as the gauge minimum. Exact display/field names match first,
 * then aggregation-stripped names; a Tooltips-well field never
 * claims a drawn series ahead of a value-role field of the same
 * name. Aggregation decides additivity (`Count of Invoice` is a
 * distinct count only the field knows), name/format are the
 * fallback for measures.
 */
export function annotateSeries(data: ChartData, fields: VisualFieldLike[]): ChartData {
  if (!data.series.length || !fields.length) return data
  const exact = (s: string | null | undefined) => (s ?? '').trim().toLowerCase()
  const assigned: (VisualFieldLike | null)[] = data.series.map(() => null)
  const used = new Set<number>()
  const passes: Array<(srName: string, f: VisualFieldLike) => boolean> = [
    (n, f) => [exact(f.displayName), exact(f.field)].includes(exact(n)),
    (n, f) => [normSeriesName(f.displayName), normSeriesName(f.field)].includes(normSeriesName(n)),
  ]
  // A value-well field claims its series ahead of a same-named
  // category/no-role field, and a Tooltips field last of all.
  const rank = (f: VisualFieldLike): number =>
    /^tooltips?$/i.test(f.role ?? '') ? 3
      : !f.role ? 2
        : ['Y', 'Y2', 'Values', 'Value', 'Indicator', 'Goal', 'TargetValue',
          'MinValue', 'MaxValue', 'TrendLine', 'Size', 'X'].includes(f.role) ? 0
          : 1
  for (const match of passes) {
    data.series.forEach((sr, si) => {
      if (assigned[si]) return
      let best = -1
      fields.forEach((f, k) => {
        if (used.has(k) || !match(sr.name, f)) return
        if (best < 0 || rank(f) < rank(fields[best])) best = k
      })
      if (best >= 0) { used.add(best); assigned[si] = fields[best] }
    })
  }
  return {
    ...data,
    seriesRoles: assigned.map((f) => f?.role ?? null),
    seriesNonAdditive: data.series.map((sr, si) => {
      const f = assigned[si]
      return NON_ADDITIVE_AGGREGATIONS.has(f?.aggregation ?? '')
        || isNonAdditiveSeries(sr.name, f?.formatString)
        || isNonAdditiveSeries(f?.displayName, f?.formatString)
    }),
    seriesShareOmitted: data.series.map((sr, si) => {
      const f = assigned[si]
      return SHARE_OMITTED_AGGREGATIONS.has(f?.aggregation ?? '')
        || isShareOmittedSeries(sr.name, f?.formatString)
        || isShareOmittedSeries(f?.displayName, f?.formatString)
    }),
  }
}

/** Subset/reorder the drawn series, carrying every per-series
 * parallel array (totals, roles, additivity) with its series.
 * An object slot inserts a derived default series (gauge bound
 * defaults) with a null total and its named role. */
function pickSeries(
  data: ChartData,
  slots: Array<number | { name: string; values: number[]; role?: string }>,
): ChartData {
  const at = <T,>(arr: readonly T[] | undefined, slot: (typeof slots)[number], fallback: T): T =>
    typeof slot === 'number' ? arr?.[slot] ?? fallback : fallback
  return {
    ...data,
    series: slots.map((slot) => typeof slot === 'number'
      ? data.series[slot]
      : { name: slot.name, values: slot.values }),
    totals: data.totals ? slots.map((slot) => at(data.totals, slot, null)) : data.totals,
    seriesRoles: slots.map((slot) => typeof slot === 'number'
      ? data.seriesRoles?.[slot] ?? null
      : slot.role ?? null),
    seriesNonAdditive: slots.map((slot) => at(data.seriesNonAdditive, slot, false)),
    seriesShareOmitted: slots.map((slot) => at(data.seriesShareOmitted, slot, false)),
  }
}

/**
 * KPI/card value + goal series indices. The Goal/TargetValue role
 * decides; a bare conversion falls back to a series actually named
 * Target/Goal (…Target), never "Target Sales" (a value measure)
 * and never the TrendLine series — a KPI with Indicator + Trend
 * and no goal read its trend as a target with a "% of target".
 * Name fallback is KPI-only: a card strip measure called Goal is
 * its own card, not another card's target.
 */
export function kpiValueGoal(chart: string, data: ChartData): { value: number; goal: number } {
  const roles = data.seriesRoles ?? []
  let goal = data.series.findIndex((_, i) => ['Goal', 'TargetValue'].includes(roles[i] ?? ''))
  if (goal < 0 && (chart === 'kpi' || data.labels.length > 2))
    goal = data.series.findIndex((sr) => /\b(?:target|goal)$/i.test(sr.name.trim()))
  let value = data.series.findIndex((_, i) =>
    ['Indicator', 'Y', 'Values', 'Value'].includes(roles[i] ?? ''))
  if (value < 0 || value === goal)
    value = data.series.findIndex((_, i) => i !== goal)
  return { value: value >= 0 ? value : 0, goal }
}

/**
 * Move Tooltips-well fields out of the drawn series. The summarized
 * CSV carries every bound field as a column and chartData turns
 * every numeric column into a series, so a Margin bound only to
 * Tooltips drew as bars beside Revenue (and squeezed every slot
 * until the value labels rotated). Matching is by exact display /
 * field name, like the format-string map; a field also bound to a
 * value role (Y/Y2/Values/…) stays drawn.
 */
export function splitTooltipSeries(data: ChartData, fields: VisualFieldLike[], chart?: string, explicitPick = false): ChartData {
  // The summarized CSV header is the projection label: an implicit
  // aggregation reads `Average of Margin` / `Sum of Amount` there,
  // while the field DTO names it `Margin` / `Amount`. Exact matching
  // missed those, so the tooltip field drew as a bar series and
  // squeezed the value axis. Canonicalise the aggregation prefix
  // away on both sides; a field also bound to a value role still
  // wins and stays drawn.
  const norm = (s: string | null | undefined) =>
    (s ?? '').trim().toLowerCase()
      .replace(/^(?:sum|average|avg|count|distinct count|min|minimum|max|maximum|first|last|median|standard deviation|variance) of /, '')
  const tooltipNames = new Map<string, string>()
  const valueNames = new Set<string>()
  for (const f of fields) {
    const names = [norm(f.displayName), norm(f.field)].filter(Boolean)
    if (/^tooltips?$/i.test(f.role ?? ''))
      names.forEach((n) => tooltipNames.set(n, f.displayName ?? f.field ?? n))
    else if (f.role) names.forEach((n) => valueNames.add(n))
  }
  if (!tooltipNames.size) return data
  const drawnIdx: number[] = []
  const tooltip: NonNullable<ChartData['tooltipSeries']> = [...(data.tooltipSeries ?? [])]
  data.series.forEach((sr, si) => {
    const key = norm(sr.name)
    if (tooltipNames.has(key) && !valueNames.has(key))
      // Hover row under the field's own name, so its format string
      // (keyed by display name) applies: Margin reads +12.3%.
      tooltip.push({ name: tooltipNames.get(key)!, values: sr.values })
    else drawnIdx.push(si)
  })
  if (drawnIdx.length === data.series.length) return data
  // A visual whose only measures sit in the Tooltips well (FMCG's
  // filled map: Category + Series text, Invoice/Customer counts in
  // Tooltips) has no other magnitude to draw: stripping every series
  // left the auto-converted choropleth with labels only, so it
  // retried and settled on a "No data" card in view mode while the
  // editor fidelity map showed the countries. Promote the first
  // tooltip measure to the drawn series — it is the visual's real
  // magnitude, not an invented count — and keep the rest as hover
  // rows. With a real value series bound, nothing changes above.
  // Geo/sankey auto-convert and any explicit chart pick: an
  // auto-converted tooltip-only bar stays labels-only (round 15a —
  // Margin is a hover row, not bars), but a map without a magnitude
  // has nothing to shade, a sankey flow has no width, and a chart
  // the user explicitly picked from the catalog (Sankey on the
  // filled map) must convert instead of blanking back to fidelity.
  if (!drawnIdx.length && tooltip.length
    && (explicitPick || chart === 'choropleth' || chart === 'globe' || chart === 'globebklit' || chart === 'sankey')) {
    const first = data.series.findIndex((sr) => tooltipNames.has(norm(sr.name)) && !valueNames.has(norm(sr.name)))
    if (first >= 0) {
      drawnIdx.push(first)
      tooltip.splice(0, 1)
    }
  }
  // Totals/roles/additivity subset with their series: leaving them
  // in export order handed the first drawn series the tooltip
  // measure's grand total.
  return { ...pickSeries(data, drawnIdx), tooltipSeries: tooltip }
}

/**
 * Put gauge/KPI value wells in the order the renderer reads them.
 * The summarized CSV follows projection order, so a gauge bound
 * Value + Target only arrived as [value, target] and the target was
 * drawn (and read aloud) as the gauge minimum, with an invented
 * maximum; a KPI with Trend + Goal read the trend as its target.
 * Roles name the wells: gauge [Y, MinValue, MaxValue, TargetValue],
 * KPI/card [Indicator, Goal, …rest]. Missing gauge bounds get the
 * fidelity defaults (min 0 / 2·value, max 2·value / 0) as unnamed
 * series, so hover names them Minimum/Maximum, never a measure name.
 */
export function orderValueSeries(data: ChartData, fields: VisualFieldLike[], chart: string): ChartData {
  // Annotation runs for every chart: donut/brush/geo read the same
  // role + additivity facts, and the ordering below reads roles
  // from it (occurrence-matched, so a measure bound twice keeps
  // both wells).
  const annotated = annotateSeries(data, fields)
  if (!['gauge', 'kpi', 'card'].includes(chart) || annotated.series.length < 2) return annotated
  const roles = annotated.seriesRoles ?? []
  const byRole = (...want: string[]) =>
    annotated.series.findIndex((_, i) => want.includes(roles[i] ?? ''))
  if (chart === 'gauge') {
    const value = byRole('Y', 'Values', 'Value', 'Indicator')
    const valueIdx = value >= 0 ? value : 0
    const min = byRole('MinValue')
    const max = byRole('MaxValue')
    const target = byRole('TargetValue', 'Goal')
    if (min < 0 && max < 0 && target < 0) return annotated
    const v = annotated.series[valueIdx]?.values[0] ?? 0
    const rest = annotated.series.map((_, i) => i)
      .filter((i) => ![valueIdx, min, max, target].includes(i))
    return pickSeries(annotated, [
      valueIdx,
      min >= 0 ? min : { name: '', values: [v < 0 ? 2 * v : 0], role: 'MinValue' },
      max >= 0 ? max : { name: '', values: [v > 0 ? 2 * v : 0], role: 'MaxValue' },
      ...(target >= 0 ? [target] : []),
      ...rest,
    ])
  }
  const value = byRole('Indicator', 'Y', 'Values', 'Value')
  const valueIdx = value >= 0 ? value : 0
  const goal = byRole('Goal', 'TargetValue')
  if (goal < 0 || goal === valueIdx) return annotated
  const rest = annotated.series.map((_, i) => i).filter((i) => i !== valueIdx && i !== goal)
  return pickSeries(annotated, [valueIdx, goal, ...rest])
}

/**
 * Engine grand totals aligned with the drawn series names. The CSV
 * header carries the aggregation label (`Count of Invoice Number`)
 * while a totals entry may name the field itself (`Invoice Number`)
 * — exact matching missed, the geo header fell back to summing the
 * grouped rows, and the viewer map read a different Nov invoice
 * total than the editor KPI. Canonicalise the aggregation prefix
 * away on both sides, like splitTooltipSeries.
 */
export function alignTotals(
  seriesNames: readonly string[],
  totals: readonly { name: string; value: number | null }[],
): (number | null)[] {
  const norm = (s: string) =>
    s.trim().toLowerCase()
      .replace(/^(?:sum|average|avg|count|distinct count|min|minimum|max|maximum|first|last|median|standard deviation|variance) of /, '')
  // Each totals entry is one value field: consume it once, exact
  // names first, then aggregation-stripped names in engine order.
  // Count + Distinct count of the same field both strip to the field
  // name, and the old find() handed both series the first total —
  // the map/donut counted the distinct total for the plain count.
  const used = new Set<number>()
  const out: (number | null)[] = seriesNames.map(() => null)
  // Matched is tracked apart from the value: an exact total that is
  // blank (a YoY total with no prior period) is still that series'
  // total — the old null check then consumed the next same-named
  // entry and handed this series another field's total.
  const matched = seriesNames.map(() => false)
  const take = (i: number, match: (t: { name: string }) => boolean) => {
    const j = totals.findIndex((t, k) => !used.has(k) && match(t))
    if (j >= 0) { used.add(j); matched[i] = true; out[i] = totals[j].value }
  }
  seriesNames.forEach((name, i) => take(i, (t) => t.name === name))
  seriesNames.forEach((name, i) => {
    if (!matched[i]) take(i, (t) => norm(t.name) === norm(name))
  })
  return out
}

/** True when the payload can be drawn without inventing values: a
 * magnitude chart must carry a real series. Labels-only is only
 * ready for text/table/card/slicer visuals. */
export function visualDataReady(chart: string, fields: VisualFieldLike[], data: ChartData): boolean {
  if (data.series.length && data.series[0].values.length) return true
  if (['card', 'kpi', 'table', 'matrix', 'multirow', 'slicerpanel', 'datepicker', 'textbox', 'wordcloud', 'pictogram'].includes(chart)) return true
  // A magnitude chart without a drawn series has nothing true to
  // draw: the summarized rows are distinct categories, so the old
  // implicit Count=1 per label fabricated both the axis (0..1) and
  // the tooltip value, category-only visuals included. The caller
  // holds the skeleton / fidelity visual instead. (`fields` stays
  // in the signature: callers pass the binding, and a future real
  // count series would arrive as data, not invention.)
  void fields
  return false
}

/**
 * Delay before retry `attempt` (0-based) of a not-ready / failed /
 * empty visual-data fetch, or `null` to stop. The old schedule
 * (400 + 300·attempt, 8 attempts) held the previous chart on
 * screen — stale values presented as current — for up to ~12s
 * while each retry also queued on the serial ops queue. Early
 * retries are sooner (the usual cause is a mutation/refresh
 * landing a beat later) and the total stale hold is capped near
 * 2s, after which the caller swaps to the fidelity visual /
 * failure card instead of showing values known to be old.
 */
export function visualDataRetryDelay(attempt: number): number | null {
  const delays = [150, 300, 600, 1000]
  return attempt >= 0 && attempt < delays.length ? delays[attempt] : null
}

/** Retry delay bounded by elapsed time: each retry also queues on
 * the serial ops queue, so four retries of a slow fetch held the
 * skeleton (or the stale chart) past 10s. Past the budget the caller
 * swaps to fidelity / the failure card instead of queueing again. */
export function visualDataRetryDelayAt(attempt: number, elapsedMs: number): number | null {
  if (elapsedMs > 6000) return null
  return visualDataRetryDelay(attempt)
}

// ---------------------------------------------------------------------------
// SVG rendering. Every chart id + effect id renders from ChartData.

let PAL = ANIMATED_THEMES.Default.pal
/** Card background of the render in progress (heat-cell contrast). */
let BG = '#ffffff'
/** Gradient id prefix of the render in progress: unique per SVG, so two
 * visuals on one page never share (and steal) each other's gradients. */
let GRAD = 'pba-g'
let gradSeq = 0
let DESIGN: string | null = null
/** Format strings by series name for the render in progress (View/Edit parity). */
let FORMATS: Record<string, string | null> = {}
/** Visual title for the render in progress; KPI/card use it as their label
 * (e.g. "Total Sales - YoY %" instead of the measure name "Total Sales"). */
let TITLE: string | null = null
/** Series are legend-field values (role Series bound): legend items
 * cross-filter that value. Measure series have no such identity. */
let LEGEND_SERIES = false
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const rgbOf = (hex: string): [number, number, number] => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim())
  return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) as [number, number, number] : [255, 255, 255]
}
const luminance = ([r, g, b]: [number, number, number]) =>
  [r, g, b].reduce((sum, c, i) => {
    const v = c / 255
    return sum + [0.2126, 0.7152, 0.0722][i] * (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  }, 0)
/** Ink for a matrix heat cell: PAL[0] at `opacity` composited over the card
 * background, navy or white, whichever contrasts more. (White on the
 * default blue tops out at ~2.8:1; the `.l` class fill also overrides a
 * plain `fill` attribute, so callers must apply this via inline style.) */
const heatInk = (opacity: number): string => {
  const heat = rgbOf(PAL[0] ?? '#118dff')
  const base = rgbOf(BG)
  const cell = heat.map((c, i) => opacity * c + (1 - opacity) * base[i]) as [number, number, number]
  const contrast = (ink: string) => {
    const [hi, lo] = [luminance(rgbOf(ink)), luminance(cell)].sort((x, y) => y - x)
    return (hi + 0.05) / (lo + 0.05)
  }
  return contrast('#0b2a4a') >= contrast('#ffffff') ? '#0b2a4a' : '#ffffff'
}
/** Truncate with an ellipsis so text fits `maxWidth` px at `fontSize`
 * (approx. 0.58em average glyph width for system-ui). Full text belongs
 * in a <title> next to the truncated label. */
const fitText = (s: string, maxWidth: number, fontSize = 10, tracking = 0): string => {
  // Epsilon: a font size derived from the column width lands
  // exactly on the character boundary, and float error floored it
  // one character short ("1.0M" -> "1.…").
  const maxChars = Math.max(2, Math.floor(maxWidth / (fontSize * 0.58 + tracking) + 1e-6))
  return s.length > maxChars ? `${s.slice(0, Math.max(1, maxChars - 1))}…` : s
}
/** KPI/card label: shrink the font (11 → 8px) before truncating, so a
 * title like "SALES (DYNAMIC FORMAT)" reads whole in a narrow card
 * instead of "SALES (DYNAMIC FORMA…". Returns [fontSize, text]. */
const fitLabel = (s: string, maxWidth: number, base = 11, trackingEm = 0.12): [number, string] => {
  const need = (fs: number) => s.length * fs * (0.72 + trackingEm)
  if (need(base) <= maxWidth) return [base, s]
  const fs = Math.max(Math.min(8, base), Math.min(base, maxWidth / Math.max(s.length * (0.72 + trackingEm), 1)))
  return [Math.round(fs * 10) / 10, need(fs) <= maxWidth ? s : fitText(s, maxWidth, fs, fs * trackingEm)]
}
/** KPI/card label that must stay readable whole: shrink the font and
 * tracking first, then wrap on word boundaries (up to 3 lines) instead
 * of ellipsising — "ORDERS WITH UNKNOWN PRODUC…" hid the measure name.
 * Returns the font size and the lines to draw. */
const wrapLabel = (s: string, maxWidth: number, base = 11, trackingEm = 0.12): [number, string[]] => {
  for (const tr of [trackingEm, 0.06, 0.02]) {
    const fs = Math.min(base, maxWidth / Math.max(s.length * (0.7 + tr), 1))
    if (fs >= 8.5) return [Math.round(fs * 10) / 10, [s]]
  }
  const words = s.split(/\s+/).filter(Boolean)
  for (const lines of [2, 3]) {
    if (words.length < lines) break
    // Balanced split: every line near the same character count.
    const per = Math.ceil(s.length / lines)
    const wrapped: string[] = []
    let cur = ''
    for (const word of words) {
      if (cur && (cur.length + 1 + word.length > per + 4) && wrapped.length < lines - 1) {
        wrapped.push(cur); cur = word
      } else cur = cur ? `${cur} ${word}` : word
    }
    if (cur) wrapped.push(cur)
    const longest = Math.max(...wrapped.map((l) => l.length), 1)
    const fs = Math.min(base, maxWidth / (longest * 0.72))
    if (fs >= 8.5 || lines === 3)
      return [Math.round(Math.max(8, fs) * 10) / 10, wrapped]
  }
  const [fs, text] = fitLabel(s, maxWidth, base, 0.02)
  return [fs, [text]]
}
/** Ink (navy or white) that contrasts with a saturated tile colour:
 * white on the yellow treemap tile and navy on the blue one both read
 * poorly, so pick per tile by luminance contrast. */
const tileInk = (color: string): string => {
  let rgb: [number, number, number]
  const hsl = /^hsl\((\d+) (\d+)% (\d+)%\)$/.exec(color.trim())
  if (hsl) {
    const [hue, sat, lig] = [Number(hsl[1]) / 360, Number(hsl[2]) / 100, Number(hsl[3]) / 100]
    const c = (1 - Math.abs(2 * lig - 1)) * sat
    const x = c * (1 - Math.abs(((hue * 6) % 2) - 1))
    const m = lig - c / 2
    const seg = Math.floor(hue * 6) % 6
    rgb = ([[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][seg] as number[])
      .map((v) => Math.round((v + m) * 255)) as [number, number, number]
  } else rgb = rgbOf(color)
  const lum = luminance(rgb)
  const contrast = (ink: string) => {
    const [hi, lo] = [luminance(rgbOf(ink)), lum].sort((a, b) => b - a)
    return (hi + 0.05) / (lo + 0.05)
  }
  return contrast('#0b2a4a') >= contrast('#ffffff') ? '#0b2a4a' : '#ffffff'
}
const MONTHS: string[][] = [
  ['jan', 'january'], ['feb', 'february'], ['mar', 'march'], ['apr', 'april'],
  ['may'], ['jun', 'june'], ['jul', 'july'], ['aug', 'august'],
  ['sep', 'sept', 'september'], ['oct', 'october'], ['nov', 'november'], ['dec', 'december'],
]
/** Chronological month index for "Apr", "April", "2024-04", "Apr 2024"; -1 if none.
 * Whole-token match only: a prefix match read the product "Juniper …" as
 * June, so the Top-10 table sorted Alder (no month) before Juniper instead
 * of by sales descending. */
const monthIndex = (s: string): number => {
  const t = String(s).trim().toLowerCase()
  const tokens = t.split(/[^a-z]+/).filter(Boolean)
  const named = MONTHS.findIndex((names) => tokens.some((tok) => names.includes(tok)))
  if (named >= 0) return named
  const iso = /^\d{4}[-/](\d{1,2})/.exec(t) ?? /^(\d{1,2})[-/]\d{4}$/.exec(t)
  if (iso) { const n = Number(iso[1]); if (n >= 1 && n <= 12) return n - 1 }
  return -1
}
const MONTH_NAME = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'
const monthOfName = (name: string): number =>
  MONTHS.findIndex((names) => names.includes(name.toLowerCase().replace(/\.$/, '')))
/** Strict calendar date of a label, or null. Only whole-label date shapes
 * count: a loose month-token match read "May Special", "Juneau" (via a
 * prefix in other renderers) and "Jan2024" as months, stacking distinct
 * categories on one month. "Jan2024"/"Jan2025" keep their years. */
export function parseDateLabel(s: string): { y: number; m: number; d: number } | null {
  const t = String(s).trim()
  const ok = (y: number, m: number, d: number) =>
    m >= 1 && m <= 12 && d >= 1 && d <= 31 ? { y, m, d } : null
  let g = /^(\d{4})[-/](\d{1,2})(?:[-/](\d{1,2}))?$/.exec(t)
  if (g) return ok(Number(g[1]), Number(g[2]), Number(g[3] ?? 1))
  g = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(t)
  if (g) return ok(Number(g[3]), Number(g[2]), Number(g[1]))
  g = new RegExp(`^(${MONTH_NAME})\\.?[\\s-]+(\\d{4})$`, 'i').exec(t)
    ?? new RegExp(`^(\\d{4})[\\s-]+(${MONTH_NAME})\\.?$`, 'i').exec(t)
  if (g) {
    const named = /^\d/.test(g[1]) ? g[2] : g[1]
    const year = /^\d/.test(g[1]) ? g[1] : g[2]
    return ok(Number(year), monthOfName(named) + 1, 1)
  }
  g = new RegExp(`^(${MONTH_NAME})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})$`, 'i').exec(t)
  if (g) return ok(Number(g[3]), monthOfName(g[1]) + 1, Number(g[2]))
  g = new RegExp(`^(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_NAME})\\.?\\s+(\\d{4})$`, 'i').exec(t)
  if (g) return ok(Number(g[3]), monthOfName(g[2]) + 1, Number(g[1]))
  g = new RegExp(`^(${MONTH_NAME})\\.?(\\d{4})$`, 'i').exec(t)
  if (g) return ok(Number(g[2]), monthOfName(g[1]) + 1, 1)
  g = new RegExp(`^(${MONTH_NAME})\\.?$`, 'i').exec(t)
  if (g) return ok(0, monthOfName(g[1]) + 1, 1)
  if (/^\d{4}$/.test(t)) return ok(Number(t), 1, 1)
  return null
}
/** Chronological sort key of a strict time label; null when not a time. */
const timeKey = (s: string): number | null => {
  const p = parseDateLabel(s)
  return p ? p.y * 372 + p.m * 31 + p.d : null
}
const compact = compactValue
/** Category colour past the 10-colour palette: golden-angle hues, so
 * category 11+ never repeats category 1's colour in the same chart. */
const colorFor = (i: number): string =>
  i < PAL.length ? PAL[i] : `hsl(${Math.round((i * 137.508) % 360)} 65% 48%)`
const MONO_SHADES = ['#18181b', '#3f3f46', '#52525b', '#71717a', '#a1a1aa', '#27272a']
const monoFor = (i: number): string => MONO_SHADES[i % MONO_SHADES.length]
/** Design colour: Mono collapses to one grey ramp, else palette/hues. */
const designColor = (i: number): string => (DESIGN === 'Mono' ? monoFor(i) : colorFor(i))
/** Rose petals stay saturated and contrasting on every theme: the
 * Pastel palette (and the pale yellow/grey tail of Default) washed
 * the rose out to near-white. Mono design keeps its grey ramp. */
const ROSE_PAL = ['#118dff', '#0ea47a', '#f97316', '#7c3aed', '#e11d78', '#d97706', '#16a34a', '#0284c7', '#9333ea', '#dc2626']
const roseColor = (i: number): string =>
  DESIGN === 'Mono' ? monoFor(i)
    : i < ROSE_PAL.length ? ROSE_PAL[i]
    : `hsl(${Math.round((i * 137.508) % 360)} 72% 42%)`

/**
 * Formats `v` with a Power BI format string's common shapes (`0.0%`,
 * `#,0`, `$#,0.00`, `$#,0.0,\K` scaling) so the viewer matches Edit.
 * Unknown/dynamic patterns fall back to compact. Large magnitudes keep
 * the compact display unit the fidelity cards use (457.4K), except
 * percent and explicit scaling formats, which are exact.
 */
export function formatWithString(vIn: number, fmt: string | null | undefined, exact = false): string {
  let v = vIn === 0 ? 0 : vIn
  if (!Number.isFinite(v)) return '—'
  if (!fmt)
    return exact
      ? v.toLocaleString('en-US', { maximumFractionDigits: 2 })
      : compact(v)
  // Dynamic format string (formatStringDefinition DAX, e.g. Sales (Scaled):
  // IF(ABS(SELECTEDMEASURE()) >= 1000000, "\$#,0.00,,\M",
  //    IF(ABS(SELECTEDMEASURE()) >= 1000, "\$#,0.0,\K", "\$#,0.00"))).
  // Resolve the branch for this value; without this the KPI lost its $
  // and read a bare 457.4K. Other DAX shapes fall back to the first
  // format literal's currency/suffix, never to a bare number when the
  // definition names a currency.
  if (/SELECTEDMEASURE|SELECTEDVALUE|\bIF\s*\(/i.test(fmt)) {
    const literals = [...fmt.matchAll(/"((?:[^"]|"")*)"/g)].map((m) => m[1].replace(/""/g, '"'))
    const thresholds = [...fmt.matchAll(/>=\s*([\d_]+(?:\.\d+)?)/g)].map((m) => Number(m[1].replace(/_/g, '')))
    if (literals.length && thresholds.length >= literals.length - 1) {
      const branch = thresholds.findIndex((t) => Math.abs(v) >= t)
      const chosen = branch >= 0 ? literals[branch] : literals[literals.length - 1]
      if (chosen) return formatWithString(v, chosen)
    }
    const currency = /\\?([$€£¥])/.exec(fmt)?.[1] ?? ''
    return `${currency}${compact(v)}`
  }
  const section = fmt.split(';')[0].replace(/\\(.)/g, '$1')
  const decimals = (() => {
    const m = /\.([0#]+)/.exec(section)
    return m ? m[1].length : 0
  })()
  // A tiny negative that rounds to zero reads "0", never "-0" / "$-0".
  if (Math.abs(section.includes('%') ? v * 100 : v) < 0.5 * 10 ** -decimals) v = 0
  if (section.includes('%')) return `${section.trimStart().startsWith('+') && v > 0 ? '+' : ''}${(v * 100).toFixed(decimals)}%`
  const scale = (section.match(/,(?=[^0-9]*$|[^0-9]*[A-Za-z"'])/g) ?? []).length
  const suffix = /([A-Za-z]+)["']?$/.exec(section.replace(/["']/g, ''))?.[1] ?? ''
  const currency = /[$€£¥]/.exec(section)?.[0] ?? ''
  if (scale > 0) {
    const scaled = v / 1000 ** scale
    // A scaled display-unit format ($#,0,,"M") must read in the same
    // unit as the axis/donut centre: 2.5bn, never 2,500M beside a
    // 2.5bn axis or 5,483K beside a 5.5M legend. Exact (table) cells
    // keep the author's scaled spelling.
    if (!exact && /^(K|M|bn|B|T)$/i.test(suffix)) return `${currency}${compact(v)}`
    if (!exact && Math.abs(scaled) >= 10000) return `${currency}${compact(v)}`
    return `${currency}${scaled.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}${suffix}`
  }
  // One display unit on every surface (card, axis, label, tooltip,
  // legend, centre): a plain #,0 measure of 5,483 reads 5.5K exactly
  // like the axis tick, 5,483,383 reads 5.5M, while 374 stays 374.
  // `exact` (table cells) keeps the full separated value instead.
  if (!exact && Math.abs(v) >= 1000) return `${currency}${compact(v)}`
  return `${currency}${v.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`
}

/**
 * One frame of a KPI count-up toward `target`: the display unit follows
 * the target, so a $25.0K card never flashes $1,479.59 on the way, and
 * the value is clamped between 0 and the target (a frame timestamp
 * before the start must not show a negative number).
 */
export function countUpText(
  v: number, target: number, fmt: string | null | undefined, from = 0,
): string {
  // Clamp between the start and the target, not between 0 and the
  // target: the donut centre counts DOWN from the total to a hovered
  // slice, and the 0-clamp pinned every frame at the slice value.
  const lo = Math.min(from, target), hi = Math.max(from, target)
  let clamped = Math.min(Math.max(v, lo), hi)
  // An integer target with no decimal format counts in whole units:
  // a Count of Invoice centre flashed 0.4 / 12.34 on the way up.
  if (Number.isInteger(target) && !fmt?.includes('%')
    && !/\.[0#]/.test(fmt?.split(';')[0] ?? ''))
    clamped = Math.round(clamped)
  if (fmt && !fmt.includes('%') && Math.abs(target) >= 1000 && !/,(?=[^0-9]*$|[^0-9]*[A-Za-z"'])/.test(fmt.split(';')[0])) {
    const currency = /[$€£¥]/.exec(fmt)?.[0] ?? ''
    return `${currency}${compact(clamped)}`
  }
  return formatWithString(clamped, fmt)
}

/**
 * A series value formatted with its model format string (or compact),
 * shared by the SVG renderer, the bklit island (labels + tooltip
 * rows) and hover. A percent-shaped measure (Margin, YoY, rate…)
 * whose format string is missing or non-percent must not leak the
 * raw decimal: the island tooltip row read "Margin 0.12" while the
 * SVG label read "+12.3%". Calc-group YoY % cards carry the
 * measure's currency format but a percent value (0.15), so the
 * name/title hint wins over a non-% format; the magnitude guard
 * keeps a real currency Margin of 12,000 untouched.
 */
export function formatSeriesValue(
  name: string | undefined,
  v: number,
  fmt: string | null | undefined,
  title?: string | null,
  exact = false,
): string {
  const hint = `${name ?? ''} ${title ?? ''}`
  if (/%|yoy|growth|margin|\brate\b|\bratio\b/i.test(hint) && Math.abs(v) <= 5 && !fmt?.includes('%'))
    return formatWithString(v, '+0.0%;-0.0%')
  return formatWithString(v, fmt, exact)
}

/**
 * Format strings by every name a summarized CSV header can carry for
 * a bound field: display name, field name, and the aggregation label
 * (`Sum of Amount`, `Count of Order ID`, `Average of Margin`). The
 * alias table missed `countNonNull`, so a Count-of table measure
 * lost its format and read raw; median/stdDev/var headers likewise.
 */
export function fieldFormats(
  fields: Array<{
    displayName: string
    field: string | null
    formatString: string | null
    formatStringDefinition?: string | null
    aggregation?: string | null
  }>,
): Record<string, string | null> {
  const aggPrefix: Record<string, string[]> = {
    sum: ['Sum of'],
    average: ['Average of'], avg: ['Average of'],
    count: ['Count of'], countNonNull: ['Count of'],
    distinctCount: ['Count of', 'Distinct count of'],
    min: ['Min of', 'Minimum of'], max: ['Max of', 'Maximum of'],
    median: ['Median of'],
    stdDev: ['Standard deviation of'], variance: ['Variance of'], var: ['Variance of'],
    first: ['First of'], last: ['Last of'],
  }
  const map: Record<string, string | null> = {}
  for (const f of fields) {
    // Dynamic format string (Sales (Scaled): $457.4K) wins over the
    // absent static one; formatWithString resolves its IF branches.
    const fmt = f.formatStringDefinition ?? f.formatString
    map[f.displayName] = fmt
    if (f.field) map[f.field] = fmt
    for (const prefix of aggPrefix[f.aggregation ?? ''] ?? [])
      for (const base of [f.field, f.displayName])
        if (base) map[`${prefix} ${base}`] = fmt
  }
  return map
}

/** A series value formatted with its model format string (or compact). */
const fmtSeries = (name: string | undefined, v: number): string =>
  formatSeriesValue(name, v, name ? FORMATS[name] : null, TITLE)
/** Axis tick formatter: one display unit for the whole axis (the
 * fidelity axis picks Auto from the domain max), currency kept,
 * percent formats untouched. Ticks never read 625.0M beside 1.3bn. */
const fmtAxisSeries = (name: string | undefined, domainMaxAbs: number) => {
  const fmt = name ? FORMATS[name] : null
  if (fmt?.includes('%')) return (v: number) => fmtSeries(name, v)
  const currency = fmt ? (/[$€£¥]/.exec(fmt)?.[0] ?? '') : ''
  const axisFmt = axisCompactFormatter(domainMaxAbs)
  return (v: number) => `${currency}${axisFmt(v)}`
}
/** KPI value format string for count-up (percent cards animate as %).
 * The % hint must not leak across a multi-measure card: its auto title
 * ("Total Sales and … and Margin % and …") made every measure animate
 * as a percent — Total Sales read 45,733,333%. Same magnitude guard as
 * fmtSeries: a percent value is small (YoY +122.9% is 1.229). */
const fmtStringFor = (name: string | undefined, v: number): string => {
  const hint = `${name ?? ''} ${TITLE ?? ''}`
  if (/%|yoy|growth|margin/i.test(hint) && Math.abs(v) <= 5 && !FORMATS[name ?? '']?.includes('%')) return '+0.0%;-0.0%'
  return FORMATS[name ?? ''] ?? ''
}


/** Bklit Utility overlay: every enabled layer as one SVG group over the
 * chart body, computed from the visual's real labels/series. Shared by
 * the SVG renderer (embedded) and the bklit island host (full overlay
 * document), so editor, viewer and catalog draw the same utilities. */
export function utilityOverlayGroup(
  chartId: string,
  data: ChartData,
  opts: {
    width: number; height: number; title?: string | null
    utilities?: string[] | null; palette?: string[]; ink?: string; dark?: boolean
    brushRange?: { start: number; end: number } | null; uid?: string
    /** Height of the geo chart's own bottom chrome (quantile legend /
     * facing panel / zoom) the utility layers must stay clear of. */
    geoChromeBottom?: number
    /** Series are legend-field values: utility legend chips cross-filter. */
    legendSeries?: boolean
  },
): string {
  const geoChart = chartId === 'globe' || chartId === 'globebklit' || chartId === 'choropleth'
  // Cartesian utility layers have no meaning on a map: background /
  // patterns / dither / shader washes stacked over the globe until
  // the land disappeared, and trend/projection/deadline/markers/
  // band/reference/weekends/grid drew a cartesian plot (axes, a
  // red trend line, a brush strip) across the sphere — the overlay
  // read as a stuck bar chart over a failed map (round-nine audit,
  // Utility All on Globe/Choropleth). Geo charts keep only the
  // layers that annotate without a plot: legend, tooltip summary,
  // callout, axes and brush, placed clear of the geo chrome below.
  const utils = cleanUtilities(opts.utilities)
    .filter((id) => !geoChart || GEO_UTILITY_IDS.includes(id))
  if (!utils.length || !data.labels.length || !data.series.length) return ''
  const on = (id: string) => utils.includes(id)
  const w = opts.width, h = opts.height
  const pal = opts.palette ?? PAL
  const ink = opts.ink ?? '#173f5f'
  const mut = opts.dark ? '#a1a1aa' : '#64748b'
  const uid = (opts.uid ?? GRAD).replace(/[^a-zA-Z0-9-]/g, '')
  const titleBand = opts.title && chartId !== 'kpi' && chartId !== 'card' ? 30 : 10
  const L = 52, R = 16
  /* Geo charts carry their own chrome: Globe/Map toggle + reset at
     the top, quantile legend (+ facing panel in the catalog, zoom in
     the island) at the bottom. Cartesian utility placement drew the
     utility legend over the toggle and the brush strip over the
     quantile legend/facing rows. Reserve those bands: utility legend
     sits right of the toggle, plot/axes end above the bottom chrome,
     brush strip + label sit in the gap above it. */
  const geo = geoChart
  const chromeB = geo ? (opts.geoChromeBottom ?? (chartId === 'choropleth' ? 44 : 72)) : 0
  const chromeTopY = h - chromeB
  const brushSy = geo ? chromeTopY - 36 : h - 40
  const brushLabelY = brushSy - 5
  const xAxisY = geo ? (on('brush') ? brushLabelY - 24 : chromeTopY - 24) : 0
  const T = geo ? Math.max(titleBand + (on('legend') ? 30 : 10), titleBand + 42)
    : titleBand + (on('legend') ? 30 : 10)
  const B = geo ? h - xAxisY : on('brush') ? 52 : 32
  const pw = Math.max(10, w - L - R), ph = Math.max(10, h - T - B)
  const vals = data.series[0].values
  const n = data.labels.length
  let lo = Math.min(0, ...vals), hi = Math.max(0, ...vals)
  if (hi === lo) hi = lo + 1
  const pad = (hi - lo) * 0.08
  lo -= pad; hi += pad
  const y = (v: number) => T + ph - (ph * (v - lo)) / (hi - lo)
  const endpoint = ['line', 'area', 'composed', 'live', 'particle', 'profitloss', 'sparkline', 'stream', 'candlestick'].includes(chartId)
  const x = (i: number) => endpoint
    ? L + (n === 1 ? pw / 2 : (pw * i) / (n - 1))
    : L + (pw * (i + 0.5)) / n
  const slot = pw / n
  const mean = vals.reduce((a, v) => a + v, 0) / n
  const sd = Math.sqrt(vals.reduce((a, v) => a + (v - mean) ** 2, 0) / n)
  const trend = linearTrend(vals)
  const maxI = vals.indexOf(Math.max(...vals))
  const txt = (tx: number, ty: number, s: string, anchor = 'start', fill = mut, weight = 400, size = 10) =>
    `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="${anchor}" font-family="system-ui" font-size="${size}" font-weight="${weight}" fill="${fill}">${esc(s)}</text>`
  const parts: string[] = []
  let tipRect: { x: number; y: number; w: number; h: number } | null = null

  if (on('background')) {
    let dots = ''
    for (let gx = L + 6; gx < L + pw; gx += 18)
      for (let gy = T + 6; gy < T + ph; gy += 18)
        dots += `<circle cx="${gx}" cy="${gy}" r="1" fill="${pal[0]}" opacity=".18"/>`
    parts.push(`<g data-utility="background"><defs><linearGradient id="${uid}ubg" x1="0" y1="0" x2="1" y2="1">` +
      `<stop offset="0" stop-color="${pal[0]}" stop-opacity=".14"/><stop offset="1" stop-color="${pal[3] ?? pal[1]}" stop-opacity=".05"/></linearGradient></defs>` +
      `<rect x="${L}" y="${T}" width="${pw}" height="${ph}" rx="8" fill="url(#${uid}ubg)"/>${dots}</g>`)
  }
  if (on('patterns')) {
    parts.push(`<g data-utility="patterns"><defs><pattern id="${uid}upat" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">` +
      `<rect width="9" height="9" fill="transparent"/><line x1="0" y1="0" x2="0" y2="9" stroke="${pal[1]}" stroke-width="2" opacity=".35"/></pattern></defs>` +
      `<rect x="${L}" y="${T}" width="${pw}" height="${ph}" fill="url(#${uid}upat)"/></g>`)
  }
  if (on('dither')) {
    let dots = ''
    const cols = Math.max(8, Math.floor(pw / 9)), rows = Math.max(6, Math.floor(ph / 9))
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
      const density = (c / cols) * 0.75 + (1 - r / rows) * 0.25
      if (((c * 31 + r * 17) % 10) / 10 < density)
        dots += `<circle cx="${(L + (c + 0.5) * pw / cols).toFixed(1)}" cy="${(T + (r + 0.5) * ph / rows).toFixed(1)}" r="1.3" fill="${pal[2] ?? pal[0]}" opacity=".4"/>`
    }
    parts.push(`<g data-utility="dither">${dots}</g>`)
  }
  if (on('weekends')) {
    let bands = ''
    data.labels.forEach((lab, i) => {
      const p = parseDateLabel(String(lab))
      if (!p || !p.y) return
      const day = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()
      if (day === 0 || day === 6)
        bands += `<rect x="${(L + slot * i).toFixed(1)}" y="${T}" width="${slot.toFixed(1)}" height="${ph}" fill="${pal[4] ?? pal[0]}" opacity=".13"/>`
    })
    parts.push(`<g data-utility="weekends">${bands}${txt(L + 4, T + 12, 'Weekends')}</g>`)
  }
  if (on('reference-area')) {
    const a = Math.floor(n * 0.25), b = Math.max(a, Math.ceil(n * 0.75) - 1)
    parts.push(`<g data-utility="reference-area"><rect x="${(L + slot * a).toFixed(1)}" y="${T}" width="${(slot * (b - a + 1)).toFixed(1)}" height="${ph}" fill="${pal[1]}" opacity=".12"/>` +
      `<line x1="${(L + slot * a).toFixed(1)}" y1="${T}" x2="${(L + slot * a).toFixed(1)}" y2="${T + ph}" stroke="${pal[1]}" stroke-dasharray="4 3"/>` +
      `<line x1="${(L + slot * (b + 1)).toFixed(1)}" y1="${T}" x2="${(L + slot * (b + 1)).toFixed(1)}" y2="${T + ph}" stroke="${pal[1]}" stroke-dasharray="4 3"/>` +
      txt(L + slot * a + 4, T + ph - 6, `Reference ${data.labels[a]} – ${data.labels[b]}`) + `</g>`)
  }
  if (on('band')) {
    const yTop = Math.max(T, y(mean + sd)), yBot = Math.min(T + ph, y(mean - sd))
    parts.push(`<g data-utility="band"><rect x="${L}" y="${yTop.toFixed(1)}" width="${pw}" height="${Math.max(0, yBot - yTop).toFixed(1)}" fill="${pal[3] ?? pal[0]}" opacity=".13"/>` +
      `<line x1="${L}" y1="${y(mean).toFixed(1)}" x2="${L + pw}" y2="${y(mean).toFixed(1)}" stroke="${pal[3] ?? pal[0]}" stroke-dasharray="5 4"/>` +
      txt(L + pw - 4, yTop + 12, `Band ±σ ${compact(sd)}`, 'end') + `</g>`)
  }
  if (on('grid')) {
    let lines = ''
    for (let i = 0; i <= 4; i++) {
      const gy = T + (ph * i) / 4
      lines += `<line x1="${L}" y1="${gy}" x2="${L + pw}" y2="${gy}" stroke="${mut}" opacity=".28"/>`
    }
    const step = Math.max(1, Math.ceil(n / 8))
    for (let i = 0; i < n; i += step)
      lines += `<line x1="${x(i).toFixed(1)}" y1="${T}" x2="${x(i).toFixed(1)}" y2="${T + ph}" stroke="${mut}" opacity=".16"/>`
    parts.push(`<g data-utility="grid">${lines}</g>`)
  }
  if (on('trend-line')) {
    parts.push(`<g data-utility="trend-line"><line x1="${x(0).toFixed(1)}" y1="${y(trend.at(0)).toFixed(1)}" x2="${x(n - 1).toFixed(1)}" y2="${y(trend.at(n - 1)).toFixed(1)}" stroke="#e5484d" stroke-width="2"/>` +
      txt(x(n - 1) - 4, Math.max(T + 11, y(trend.at(n - 1)) - 6), `Trend ${trend.slope >= 0 ? '+' : ''}${compact(trend.slope)}/period`, 'end', '#e5484d', 700) + `</g>`)
  }
  if (on('projection-line')) {
    const fx = L + pw, fy = Math.max(T + 4, Math.min(T + ph - 4, y(trend.at(n + 2))))
    parts.push(`<g data-utility="projection-line"><line x1="${x(n - 1).toFixed(1)}" y1="${y(vals[n - 1]).toFixed(1)}" x2="${fx}" y2="${fy.toFixed(1)}" stroke="${pal[3] ?? pal[0]}" stroke-width="2" stroke-dasharray="6 4"/>` +
      `<circle cx="${fx}" cy="${fy.toFixed(1)}" r="4" fill="${pal[3] ?? pal[0]}"/>` +
      txt(fx - 4, Math.max(T + 11, fy - 8), `Projection ${compact(trend.at(n + 2))}`, 'end', pal[3] ?? pal[0], 700) + `</g>`)
  }
  if (on('deadline')) {
    const dx = x(n - 1)
    const dy = geo && on('tooltip') ? T + 68 : T + 4
    parts.push(`<g data-utility="deadline"><line x1="${dx.toFixed(1)}" y1="${T}" x2="${dx.toFixed(1)}" y2="${T + ph}" stroke="#e5484d" stroke-width="2"/>` +
      `<rect x="${Math.min(dx + 4, w - 118).toFixed(1)}" y="${dy}" width="104" height="18" rx="4" fill="#e5484d"/>` +
      txt(Math.min(dx + 10, w - 112), dy + 13, `Deadline ${data.labels[n - 1]}`, 'start', '#ffffff', 700) + `</g>`)
  }
  if (on('markers')) {
    const step = Math.max(1, Math.ceil(n / 48))
    let dots = ''
    vals.forEach((v, i) => {
      if (i % step && i !== n - 1) return
      dots += `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="4" fill="#ffffff" stroke="${pal[0]}" stroke-width="2.5"><title>${esc(String(data.labels[i]))}: ${esc(compact(v))}</title></circle>`
    })
    parts.push(`<g data-utility="markers">${dots}</g>`)
  }
  if (on('shader-reveal')) {
    parts.push(`<g data-utility="shader-reveal"><defs><linearGradient id="${uid}ushader" x1="0" y1="0" x2="1" y2="0">` +
      `<stop offset="0" stop-color="${pal[0]}" stop-opacity="0"/><stop offset=".5" stop-color="${pal[4] ?? pal[1]}" stop-opacity=".45"/>` +
      `<stop offset="1" stop-color="${pal[2] ?? pal[0]}" stop-opacity="0"/></linearGradient></defs>` +
      `<style>@keyframes util-shader{from{transform:translateX(${-pw}px)}to{transform:translateX(${pw}px)}}` +
      `.util-shader-band{animation:util-shader 2.6s ease-in-out infinite alternate}` +
      `@media (prefers-reduced-motion: reduce){.util-shader-band{animation:none}}</style>` +
      `<clipPath id="${uid}uclip"><rect x="${L}" y="${T}" width="${pw}" height="${ph}"/></clipPath>` +
      `<g clip-path="url(#${uid}uclip)"><rect class="util-shader-band" x="${L}" y="${T}" width="${Math.max(60, pw * 0.45)}" height="${ph}" fill="url(#${uid}ushader)"/></g>` +
      txt(L + 4, T + ph - 6, 'Shader Reveal') + `</g>`)
  }
  if (on('legend')) {
    const share = ['pie', 'ring', 'funnel', 'treemap', 'sunburst', 'rose', 'pictogram'].includes(chartId)
    const items = share
      ? data.labels.slice(0, 6).map((lab, i) => ({ name: String(lab), value: vals[i] ?? 0, color: pal[i % pal.length], index: data.srcIndex?.[i] ?? i, series: -1 }))
      : data.series.map((sr, i) => ({ name: sr.name, value: sr.values.reduce((a, v) => a + v, 0), color: pal[i % pal.length], index: -1, series: i }))
    const startX = geo ? 148 : L
    const maxX = geo ? w - 48 : w - 8
    let lx = startX, ly = geo ? titleBand + 8 : titleBand + 6, chips = '', rows = 1, rowW = 0
    let hiddenChips = 0
    for (const it of items) {
      const label = `${it.name} ${compact(it.value)}`
      const cw = Math.min(190, 22 + label.length * 6)
      // Geo pill stays one row under the title: wrapping grew it
      // down over the Globe/Map toggle + zoom controls.
      if (geo && lx + cw > maxX && lx > startX) { hiddenChips++; continue }
      if (lx + cw > maxX && lx > startX) { lx = startX; ly += 18; rows++ }
      const chip = `<circle cx="${lx + 5}" cy="${ly + 5}" r="5" fill="${it.color}"/>` + txt(lx + 14, ly + 9, fitText(label, cw - 16, 10), 'start', ink, 600)
      // Legend chips cross-filter their category (share) or legend
      // value (series); the overlay group is pointer-events none, so
      // the chip re-enables events for itself only.
      chips += it.index >= 0
        ? `<g data-legend-index="${it.index}" data-legend-label="${esc(it.name)}" style="cursor:pointer;pointer-events:auto"><rect x="${lx - 2}" y="${ly - 2}" width="${cw}" height="16" fill="transparent"/>${chip}</g>`
        : opts.legendSeries
          ? `<g data-legend-series="${it.series}" data-legend-label="${esc(it.name)}" style="cursor:pointer;pointer-events:auto"><rect x="${lx - 2}" y="${ly - 2}" width="${cw}" height="16" fill="transparent"/>${chip}</g>`
          : chip
      lx += cw + 8; rowW = Math.max(rowW, lx - startX - 8)
    }
    if (hiddenChips) {
      chips += txt(lx, ly + 9, `+${hiddenChips} more`, 'start', ink, 600)
      rowW = Math.max(rowW, lx - startX + 44)
    }
    const pill = geo
      ? `<rect x="${startX - 8}" y="${titleBand + 2}" width="${Math.min(rowW + 16, w - startX - 40)}" height="${rows * 18 + 6}" rx="9" fill="${opts.dark ? '#18181b' : '#ffffff'}" opacity=".92" stroke="${mut}" stroke-opacity=".35"/>`
      : ''
    parts.push(`<g data-utility="legend">${pill}${chips}</g>`)
  }
  if (on('tooltip')) {
    const rows = data.series.slice(0, 4).map((sr, i) => ({
      name: sr.name, color: pal[i % pal.length],
      total: sr.values.reduce((a, v) => a + v, 0),
      avg: sr.values.reduce((a, v) => a + v, 0) / Math.max(1, sr.values.length),
    }))
    const bw = 176, bh = 24 + rows.length * 17
    const bx = Math.max(L, w - R - bw), by = geo ? T + 4 : T + 6
    tipRect = { x: bx, y: by, w: bw, h: bh }
    let inner = txt(bx + 10, by + 16, 'Tooltip summary', 'start', '#ffffff', 700, 11)
    rows.forEach((r, i) => {
      inner += `<circle cx="${bx + 14}" cy="${by + 30 + i * 17}" r="4" fill="${r.color}"/>` +
        txt(bx + 24, by + 34 + i * 17, fitText(`${r.name} ${compact(r.total)} · avg ${compact(r.avg)}`, bw - 34, 10), 'start', '#e4e4e7')
    })
    parts.push(`<g data-utility="tooltip"><rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="8" fill="#101828" opacity=".92"/>${inner}</g>`)
  }
  if (on('callout')) {
    const cx = x(maxI), cy = y(vals[maxI])
    const label = `${data.labels[maxI]} · ${compact(vals[maxI])}`
    const bw = Math.min(210, 24 + label.length * 6.2), bh = 26
    let bx = Math.max(6, Math.min(cx - bw / 2, w - bw - 6))
    let by = cy > T + bh + 22 ? cy - bh - 18 : cy + 18
    if (geo) {
      const ceil = (on('brush') ? brushLabelY : chromeTopY) - bh - 8
      by = Math.max(T + 4, Math.min(by, ceil))
      if (tipRect && bx < tipRect.x + tipRect.w && bx + bw > tipRect.x &&
          by < tipRect.y + tipRect.h && by + bh > tipRect.y) {
        bx = Math.max(6, tipRect.x - bw - 8)
        if (bx + bw > tipRect.x) by = Math.max(T + 4, Math.min(tipRect.y + tipRect.h + 8, ceil))
      }
    }
    parts.push(`<g data-utility="callout"><line x1="${cx.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${(bx + bw / 2).toFixed(1)}" y2="${(by + (cy > by ? bh : 0)).toFixed(1)}" stroke="${ink}" stroke-width="1.5"/>` +
      `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="5" fill="${pal[2] ?? pal[0]}" stroke="#ffffff" stroke-width="2"/>` +
      `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh}" rx="7" fill="${ink}"/>` +
      txt(bx + bw / 2, by + 17, fitText(label, bw - 14, 11), 'middle', '#ffffff', 700, 11) + `</g>`)
  }
  if (on('y-axis')) {
    let ticks = ''
    for (let i = 0; i <= 4; i++) {
      const v = lo + ((hi - lo) * i) / 4, ty = y(v)
      ticks += `<line x1="${L - 5}" y1="${ty.toFixed(1)}" x2="${L}" y2="${ty.toFixed(1)}" stroke="${mut}"/>` +
        txt(L - 8, ty + 3, compact(v), 'end')
    }
    parts.push(`<g data-utility="y-axis"><line x1="${L}" y1="${T}" x2="${L}" y2="${T + ph}" stroke="${mut}" stroke-width="1.5"/>${ticks}` +
      `<text x="14" y="${(T + ph / 2).toFixed(1)}" text-anchor="middle" transform="rotate(-90 14 ${(T + ph / 2).toFixed(1)})" font-family="system-ui" font-size="10" font-weight="600" fill="${ink}">${esc(fitText(data.series[0].name, ph, 10))}</text></g>`)
  }
  if (on('x-axis')) {
    const ay = geo ? xAxisY : T + ph
    const longestLab = Math.max(...data.labels.map((lab) => String(lab).length), 1)
    const shownIdx = new Set(axisLabelIndices(n, pw, Math.min(longestLab * 5.8 + 8, 96)))
    const spacing = pw / Math.max(shownIdx.size, 1)
    let ticks = ''
    data.labels.forEach((lab, i) => {
      if (!shownIdx.has(i)) return
      ticks += `<line x1="${x(i).toFixed(1)}" y1="${ay}" x2="${x(i).toFixed(1)}" y2="${ay + 5}" stroke="${mut}"/>` +
        txt(Math.max(20, Math.min(w - 20, x(i))), ay + 17, fitText(String(lab), Math.max(34, spacing), 10), 'middle')
    })
    parts.push(`<g data-utility="x-axis"><line x1="${L}" y1="${ay}" x2="${L + pw}" y2="${ay}" stroke="${mut}" stroke-width="1.5"/>${ticks}</g>`)
  }
  if (on('brush')) {
    const range = opts.brushRange ?? { start: Math.floor(n * 0.25), end: Math.max(Math.floor(n * 0.25), Math.ceil(n * 0.75) - 1) }
    const sum = brushSummary(data, range.start, range.end)
    const sy = brushSy, sh = 24
    const vmax = Math.max(...vals.map(Math.abs), 1)
    let bars = ''
    vals.forEach((v, i) => {
      const bh = Math.max(2, (Math.abs(v) / vmax) * (sh - 6))
      const inside = i >= sum.start && i <= sum.end
      bars += `<rect x="${(L + slot * i + 1).toFixed(1)}" y="${(sy + sh - bh).toFixed(1)}" width="${Math.max(1, slot - 2).toFixed(1)}" height="${bh.toFixed(1)}" fill="${pal[0]}" opacity="${inside ? 0.95 : 0.25}"/>`
    })
    const wx = L + slot * sum.start, ww = slot * (sum.end - sum.start + 1)
    parts.push(`<g data-utility="brush"><rect x="${L}" y="${sy}" width="${pw}" height="${sh}" rx="5" fill="${opts.dark ? '#1c1c1f' : '#eef3f8'}"/>${bars}` +
      `<rect x="${wx.toFixed(1)}" y="${sy}" width="${ww.toFixed(1)}" height="${sh}" rx="5" fill="none" stroke="${pal[0]}" stroke-width="2"/>` +
      `<rect x="${(wx - 3).toFixed(1)}" y="${sy + 4}" width="6" height="${sh - 8}" rx="3" fill="${pal[0]}"/>` +
      `<rect x="${(wx + ww - 3).toFixed(1)}" y="${sy + 4}" width="6" height="${sh - 8}" rx="3" fill="${pal[0]}"/>` +
      (geo ? `<rect x="${L - 6}" y="${sy - 17}" width="${Math.min(pw + 12, 30 + (`Brush ${sum.label} · ${sum.totals.map((t) => `${t.name} ${t.value === null ? '—' : compact(t.value)}`).join(' · ')}`).length * 6.2)}" height="15" rx="4" fill="${opts.dark ? '#18181b' : '#ffffff'}" opacity=".92"/>` : '') +
      txt(L, sy - 5, `Brush ${sum.label} · ${sum.totals.map((t) => `${t.name} ${t.value === null ? '—' : compact(t.value)}`).join(' · ')}`, 'start', ink, 700) + `</g>`)
  }
  return `<g class="utility-overlay" pointer-events="none">${parts.join('')}</g>`
}

/** Standalone utility overlay document for the bklit island host. */
export function utilityOverlaySvg(
  chartId: string, data: ChartData,
  opts: Parameters<typeof utilityOverlayGroup>[2],
): string {
  const group = utilityOverlayGroup(chartId, data, opts)
  if (!group) return ''
  return `<svg viewBox="0 0 ${opts.width} ${opts.height}" width="100%" height="100%" aria-hidden="true">${group}</svg>`
}

export function renderAnimated(
  chartId: string,
  data: ChartData,
  opts: { width: number; height: number; title?: string | null; effect?: string | null; gaugeVariant?: string | null; design?: string | null; theme?: string | null; formats?: Record<string, string | null>; utilities?: string[] | null; brushRange?: { start: number; end: number } | null; expectSeries?: boolean; preserveOrder?: boolean; legendSeries?: boolean; totals?: Array<{ name: string; value: number | null }>; totalsVisibility?: TotalsVisibility | null },
): string {
  const { width: w, height: h } = opts
  const theme = ANIMATED_THEMES[opts.theme ?? 'Default'] ?? ANIMATED_THEMES.Default
  PAL = theme.pal
  // A design picked for another chart (KPI "Dark") must not leak into
  // this one (a dark Decomposition card): only this chart's designs count.
  DESIGN = opts.design && designsFor(chartId).includes(opts.design) ? opts.design : null
  FORMATS = opts.formats ?? {}
  TITLE = opts.title ?? null
  LEGEND_SERIES = opts.legendSeries ?? false
  const kpiTheme = (chartId === 'kpi' || chartId === 'card') ? KPI_THEMES[DESIGN ?? 'Light'] : undefined
  const dark = theme.bg === '#09090b' || ['Dark', 'Navy', 'Neon', 'Sunset', 'Forest'].includes(DESIGN ?? '')
  const ink = kpiTheme ? kpiTheme.ink : dark ? '#e4e4e7' : '#173f5f'
  const bg = kpiTheme && !kpiTheme.bg.startsWith('linear') && kpiTheme.bg !== 'transparent' ? kpiTheme.bg
    : ['Dark', 'Neon'].includes(DESIGN ?? '') ? '#09090b' : DESIGN === 'Navy' ? '#0f2040' : theme.bg
  BG = bg
  GRAD = `pba-g${++gradSeq}-`
  // Order: time labels always chronological (summarized export is
  // alphabetical: Apr, Aug, Dec…). Categorical charts keep the visual's
  // saved order (a Top-10 already arrives largest-first; re-sorting by
  // absolute value flipped ascending/negative saved sorts), except the
  // share charts (pie/ring/funnel) and node charts that read largest-first.
  const keys = data.labels.map((l) => timeKey(String(l)))
  // Cross-tab charts aggregate/sort in renderBody and hover indexes the
  // original rows: reordering here would break cell/flow indices.
  // A user sort override (Sort axis / sort by field) already ordered the
  // rows in the backend: chronological/share re-sorting here silently
  // undid it, so the sort looked broken in Animated style.
  const timeLike = !opts.preserveOrder && keys.length > 1 && keys.every((k) => k !== null) && !['heatmap', 'sankey', 'sunburst'].includes(chartId)
  const shareSort = !opts.preserveOrder && ['pie', 'ring', 'funnel', 'chord', 'network', 'decomposition', 'pictogram', 'fx-glyph', 'fx-sparks'].includes(chartId)
  if (data.series.length >= 1 && data.labels.length > 1 && (timeLike || shareSort)) {
    const order = data.labels.map((_, i) => i).sort((a, b) =>
      timeLike ? (keys[a]! - keys[b]!) || a - b
        : Math.abs(data.series[0].values[b] ?? 0) - Math.abs(data.series[0].values[a] ?? 0) || a - b)
    data = {
      ...data,
      srcIndex: order,
      labels: order.map((i) => data.labels[i]),
      series: data.series.map((sr) => ({ ...sr, values: order.map((i) => sr.values[i] ?? 0) })),
      // Tooltip-well values reorder with their category: leaving them
      // in export order put February's Margin on January's bar.
      tooltipSeries: data.tooltipSeries?.map((sr) => ({ ...sr, values: order.map((i) => sr.values[i] ?? 0) })),
      rows: data.rows?.length === data.labels.length ? order.map((i) => data.rows![i]) : data.rows,
    }
  }
  // Engine totals ride opts or data.totals depending on the caller;
  // align once here so the donut centre, legend share and hover
  // share all divide by the same grand total.
  if (!data.totals && opts.totals?.length)
    data = { ...data, totals: alignTotals(data.series.map((sr) => sr.name), opts.totals) }
  const vals = data.series[0]?.values ?? []
  const labels = data.labels
  // KPI/card show the title as their own label, not a separate heading.
  const titleAsLabel = chartId === 'kpi' || chartId === 'card' || chartId === 'multirow' || chartId === 'slicerpanel' || chartId === 'datepicker'
  const title = opts.title && !titleAsLabel ? `<text x="12" y="20" class="t">${esc(fitText(opts.title, w - 24, 13))}</text>` : ''
  const top = opts.title && !titleAsLabel ? 30 : 10
  const grads = PAL.slice(0, 10).map((c, i) => `<linearGradient id="${GRAD}${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}"/><stop offset="1" stop-color="${c}" stop-opacity=".55"/></linearGradient>`).join('')
  const body = renderBody(chartId, data, w, h, top, opts.gaugeVariant ?? null, opts.expectSeries ?? false, opts.preserveOrder ?? false, opts.totals, opts.totalsVisibility)
  const utility = utilityOverlayGroup(chartId, data, {
    width: w, height: h, title: opts.title, utilities: opts.utilities,
    palette: PAL, ink, dark, brushRange: opts.brushRange, uid: GRAD,
    geoChromeBottom: chartId === 'choropleth' ? 44 : 64, legendSeries: LEGEND_SERIES,
  })
  // Effects are live canvas loops (lib/fx.ts, ported from PowerBA), drawn
  // over this SVG by AnimatedVisual — no static SVG overlay dots.
  // The picked design is pane state, never printed on the visual:
  // a "Glow"/"Mono" caption in the corner read as chart data.
  const fx = ''
  return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="100%" role="img" aria-label="${esc(opts.title ?? chartId)}">
<style>
.t{font:600 13px system-ui;fill:${ink}}.l{font:10px system-ui;fill:${dark ? '#a1a1aa' : '#64748b'}}.v{font:700 12px system-ui;fill:${ink}}
.bar-label{font:600 10px system-ui;fill:${ink}}.pie-center{font:800 15px system-ui;fill:${ink}}.pie-center-label{font:10px system-ui;fill:${dark ? '#a1a1aa' : '#64748b'}}
.big{font:800 34px system-ui;fill:${ink}}
@keyframes grow{from{transform:scaleY(0)}to{transform:scaleY(1)}}
/* No "to" opacity: the missing keyframe is the element's own opacity,
   so a translucent table row bar (opacity .16) or matrix datum (0)
   fades to itself instead of ending full-width saturated at 1. */
@keyframes fade{from{opacity:0}}
@keyframes draw{from{stroke-dashoffset:1200}to{stroke-dashoffset:0}}
@keyframes pop{from{transform:scale(.6);opacity:0}to{transform:scale(1)}}
@keyframes sweep{from{transform:translateX(-40%)}to{transform:translateX(140%)}}
@keyframes pulse{0%,100%{opacity:.35}50%{opacity:1}}
.bar{transform-origin:bottom;animation:grow .7s cubic-bezier(.2,.8,.2,1) both}
.fade{animation:fade .8s both}.pop{transform-origin:center;animation:pop .6s both}
.line{stroke-dasharray:1200;animation:draw 1.1s ease both}
@media (prefers-reduced-motion: reduce){*{animation:none!important}}
</style><defs>${grads}</defs>
<rect width="${w}" height="${h}" fill="${bg}"/>${title}${body}${utility}${fx}</svg>`
  void vals; void labels
}

function axes(w: number, h: number, top: number, max: number, labels: string[], min = 0, centers = false, seriesName?: string, right?: { max: number; min: number; name?: string }): { s: string; L: number; pw: number; ph: number; T: number; y: (v: number) => number; yRight: (v: number) => number } {
  // Gutters sized to the tick labels themselves: a fixed 48px
  // truncated "$210.0K" to "$210…" on every wide card.
  const span0 = max - min || 1
  const tickFmt = fmtAxisSeries(seriesName, Math.max(Math.abs(min), Math.abs(max)))
  const tickW = Math.max(...[0, 1, 2, 3, 4].map((i) => tickFmt(min + (span0 * i) / 4).length), 1) * 5.8
  const L = Math.min(76, Math.max(30, tickW + 10))
  const rightTickW = right
    ? Math.max(...[0, 1, 2, 3, 4].map((i) =>
        fmtAxisSeries(right.name, Math.max(Math.abs(right.min), Math.abs(right.max)))(
          right.min + ((right.max - right.min || 1) * i) / 4).length), 1) * 5.8
    : 0
  const R = right ? Math.min(76, Math.max(48, rightTickW + 10)) : 12
  const T = top + 6, pw = Math.max(10, w - L - R)
  // Category labels: thin evenly until they fit whole, or rotate
  // when even a thinned slot is narrower than the longest name.
  // Rotated labels drop below their anchor by ~len*sin(28deg): the
  // bottom band is sized to that drop (a fixed 46px band clipped
  // every long name at the card edge).
  const longest = Math.max(...labels.map((lab) => String(lab).length), 1)
  // Bar categories keep their label (rotate instead of thinning a
  // bar's name away); line/area ticks thin until they fit whole.
  // No artificial label cap: 12 months on a wide card show all 12
  // (the old ceil(count/8) start step labelled only alternate
  // months however wide the card was).
  const needSlot = centers
    ? Math.max(18, Math.min(28, longest * 5.8 + 6))
    : Math.min(longest * 5.8 + 8, 96)
  const shownIdx = new Set(axisLabelIndices(labels.length, pw, needSlot))
  const slot = pw / Math.max(shownIdx.size, 1)
  const rotate = labels.length > 1 && longest * 5.8 > slot + 8
  // Rotated labels truncate only when the bottom band truly cannot
  // hold them: the band grows with the longest name (capped by card
  // height) instead of a fixed 20-char cut.
  const maxBand = Math.min(124, Math.max(46, h * 0.42))
  // Fit-to-page height: the 46px band floor left a plot strip, so
  // the band compresses with the card (axisBandHeight).
  const B = rotate
    ? Math.round(axisBandHeight(Math.min(maxBand, Math.max(46, 20 + longest * 5.8 * 0.47)), h, top))
    : 24
  const shownChars = Math.max(8, Math.floor((B - 14) / (5.8 * 0.47)))
  const ph = Math.max(6, h - T - B)
  const plotT = Math.min(T, Math.max(top, h - B - ph))
  const span = max - min || 1
  const y = (v: number) => plotT + ph - (ph * (v - min)) / span
  const rightSpan = right ? right.max - right.min || 1 : 1
  const yRight = (v: number) => right ? plotT + ph - (ph * (v - right.min)) / rightSpan : y(v)
  let s = ''
  for (let i = 0; i <= 4; i++) {
    const yy = plotT + ph - (ph * i) / 4
    const tick = fmtAxisSeries(seriesName, Math.max(Math.abs(min), Math.abs(max)))(min + (span * i) / 4)
    s += `<line x1="${L}" y1="${yy}" x2="${w - R}" y2="${yy}" stroke="rgba(23,63,95,.1)"/><text x="${L - 5}" y="${yy + 3}" text-anchor="end" class="l"><title>${esc(tick)}</title>${esc(fitText(tick, L - 8, 10))}</text>`
    if (right) {
      const rightTick = fmtAxisSeries(right.name, Math.max(Math.abs(right.min), Math.abs(right.max)))(right.min + (rightSpan * i) / 4)
      s += `<text x="${w - R + 5}" y="${yy + 3}" class="l"><title>${esc(rightTick)}</title>${esc(fitText(rightTick, R - 8, 10))}</text>`
    }
  }
  const maxChars = Math.max(3, Math.floor(slot / 6))
  labels.forEach((lab, i) => {
    if (!shownIdx.has(i)) return
    const x = L + (centers ? (pw * (i + 0.5)) / labels.length : labels.length === 1 ? pw / 2 : (pw * i) / (labels.length - 1))
    const text = String(lab).trim() || '(Blank)'
    const shown = rotate
      ? text.length > shownChars ? `${text.slice(0, shownChars - 1)}…` : text
      : text.length > maxChars ? `${text.slice(0, Math.max(2, maxChars - 1))}…` : text
    if (rotate) {
      // The label runs down-left from its anchor: shift the first
      // anchors right so the tail stays on the card.
      const extent = shown.length * 5.8 * 0.88
      const lx = Math.min(Math.max(x, extent + 4), w - 4)
      s += `<text x="${lx}" y="${h - B + 14}" text-anchor="end" transform="rotate(-28 ${lx} ${h - B + 14})" class="l"><title>${esc(text)}</title>${esc(shown)}</text>`
    } else {
      const anchor = x < 42 ? 'start' : x > w - 42 ? 'end' : 'middle'
      const lx = Math.min(Math.max(x, 4), w - 4)
      s += `<text x="${lx}" y="${h - 7}" text-anchor="${anchor}" class="l"><title>${esc(text)}</title>${esc(shown)}</text>`
    }
  })
  return { s, L, pw, ph, T: plotT, y, yRight }
}

function pts(vals: number[], L: number, pw: number, T: number, ph: number, max: number, min = 0): [number, number][] {
  const span = max - min || 1
  return vals.map((v, i) => [L + (vals.length === 1 ? pw / 2 : (pw * i) / (vals.length - 1)), T + ph - (ph * (v - min)) / span])
}
const pathOf = (p: [number, number][]) => p.map((q, i) => `${i ? 'L' : 'M'}${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(' ')

/** Legend row for multi-measure cartesian charts (e.g. Sales vs Target),
 * drawn in the band the caller reserved above the plot. */
function seriesLegend(names: string[], colors: string[], w: number, y: number): string {
  if (names.length < 2) return ''
  const cw = (w - 24) / names.length
  return names.map((name, i) => {
    const x = 12 + i * cw
    const inner = `<rect x="${x}" y="${y - 8}" width="10" height="10" rx="2" fill="${colors[i % colors.length]}"/><text x="${x + 14}" y="${y}" class="l"><title>${esc(name)}</title>${esc(fitText(name, cw - 20, 10))}</text>`
    // Legend-field series: the legend item IS a category value, so it
    // cross-filters like a datum click (AnimatedVisual routes it to
    // the backend legend hit), never a hover-only no-op.
    return LEGEND_SERIES
      ? `<g data-legend-series="${i}" data-legend-label="${esc(name)}" style="cursor:pointer"><rect x="${x - 2}" y="${y - 10}" width="${Math.max(10, cw - 4)}" height="15" fill="transparent"/>${inner}</g>`
      : inner
  }).join('')
}

/** Two-dimension cross-tab from the raw summarized rows (Dim1, Dim2,
 * Value): sankey flows Dim1 -> Dim2, sunburst rings Dim1/Dim2 and the
 * heatmap matrix Dim1 x Dim2. chartData keeps only Dim1 as labels and
 * drops Dim2 from the series, so these charts read the rows directly.
 * Null when the visual has a single dimension. */
export interface CrossTab {
  rowName: string
  colName: string
  valueName: string
  rows: string[]
  cols: string[]
  /** Aggregated value per "row\0col" (missing pair = no cell). */
  cells: Map<string, number>
  /** First source row index + row count per cell, for cross-filter. */
  cellRows: Map<string, { first: number; count: number }>
  rowTotals: Map<string, number>
  colTotals: Map<string, number>
  total: number
}
const cellKey = (r: string, c: string) => `${r}\0${c}`
export function crossTab(d: ChartData): CrossTab | null {
  const headers = d.headers ?? []
  const body = d.rows ?? []
  if (headers.length < 3 || !body.length) return null
  const numericCol = headers.map((_, c) =>
    body.some((r) => !Number.isNaN(num(r[c] ?? ''))) &&
    body.every((r) => (r[c] ?? '').trim() === '' || !Number.isNaN(num(r[c] ?? ''))))
  const textCols = headers.map((_, c) => c).filter((c) => !numericCol[c])
  const valueCol = headers.findIndex((_, c) => numericCol[c] && c > (textCols[1] ?? -1))
  if (textCols.length < 2 || valueCol < 0) return null
  const [rc, cc] = textCols
  const cells = new Map<string, number>()
  const cellRows = new Map<string, { first: number; count: number }>()
  const rowTotals = new Map<string, number>()
  const colTotals = new Map<string, number>()
  let total = 0
  body.forEach((r, i) => {
    const row = String(r[rc] ?? '').trim() || '(Blank)'
    const col = String(r[cc] ?? '').trim() || '(Blank)'
    const v = num(r[valueCol] ?? '')
    const value = Number.isNaN(v) ? 0 : v
    const k = cellKey(row, col)
    cells.set(k, (cells.get(k) ?? 0) + value)
    const seen = cellRows.get(k)
    if (seen) seen.count++
    else cellRows.set(k, { first: i, count: 1 })
    rowTotals.set(row, (rowTotals.get(row) ?? 0) + value)
    colTotals.set(col, (colTotals.get(col) ?? 0) + value)
    total += value
  })
  const byTotal = (totals: Map<string, number>) =>
    [...totals.keys()].sort((a, b) => Math.abs(totals.get(b) ?? 0) - Math.abs(totals.get(a) ?? 0) || a.localeCompare(b))
  return {
    rowName: headers[rc], colName: headers[cc], valueName: headers[valueCol],
    rows: byTotal(rowTotals), cols: byTotal(colTotals),
    cells, cellRows, rowTotals, colTotals, total,
  }
}

/** Axis order of a matrix: chronological when every label is
 * time-like (Year, Nov, 2025-11), else the engine's own row order
 * (first appearance in the summarized rows). Sorting both axes by
 * total descending — crossTab's sankey/sunburst order — reordered
 * the viewer matrix against the editor fidelity matrix and stacked
 * the darkest heat cells along the diagonal. */
function matrixAxisOrder(labels: string[], sequences: string[][] = []): string[] {
  // Strict whole-label time shapes only (parseDateLabel), plus
  // quarters and Mon-YY: the loose month-token match read category
  // rows like "May Special" / "January Sale" as months and sorted
  // the row axis by them, and it dropped the day of a date column
  // (2025-11-15 before 2025-11-02) and the year of Nov-25 vs
  // Jan-26 — each scramble restacked dark cells on the diagonal.
  const timeKeyOf = (s: string): number | null => {
    const t = s.trim()
    const q = /^(?:(\d{4})[\s-]?)?Q([1-4])(?:[\s-](\d{4}))?$/i.exec(t)
      ?? /^quarter\s+([1-4])(?:[\s,]+(\d{4}))?$/i.exec(t)
    if (q) {
      const year = Number(q[1]?.length === 4 ? q[1] : q[2]?.length === 4 ? q[2] : q[3] ?? 0)
      const quarter = Number(q[1]?.length === 1 ? q[1] : q[2])
      return year * 372 + quarter * 93
    }
    const monYy = new RegExp(`^(${MONTH_NAME})\\.?[-\\s](\\d{2})$`, 'i').exec(t)
    if (monYy) return (2000 + Number(monYy[2])) * 372 + (monthOfName(monYy[1]) + 1) * 31
    return timeKey(t)
  }
  if (labels.length > 1 && labels.every((l) => timeKeyOf(l) !== null))
    return [...labels].sort((a, b) => (timeKeyOf(a) ?? 0) - (timeKeyOf(b) ?? 0))
  // A numeric axis (Month 1..12, Year, code) sorts numerically: the
  // engine's text order ran 1, 10, 11, 12, 2… down the matrix.
  if (labels.length > 1 && labels.every((l) => /^-?\d+(\.\d+)?$/.test(l.trim())))
    return [...labels].sort((a, b) => Number(a) - Number(b))
  // Sparse pivot: first appearance is NOT the engine axis order.
  // Summarized rows run row-major, so a column missing from the
  // first row group (Iraq/Saudi Arabia/Oman in Destenation x
  // Country) was appended after every column that group had,
  // scrambling the axis and restacking heat on the diagonal.
  // When every group lists its members alphabetically, the member
  // order is alphabetical; a measure-sorted axis (sequences not
  // alphabetical) keeps first-appearance order.
  const alpha = (a: string, b: string) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
  if (labels.length > 1 && sequences.some((seq) => seq.length > 1)
    && sequences.every((seq) => seq.every((l, i) => i === 0 || alpha(seq[i - 1], l) < 0)))
    return [...labels].sort(alpha)
  return labels
}

/** Member sequences per opposite-axis group, in summarized row
 * order — the evidence matrixAxisOrder reads for sparse pivots. */
function axisSequences(body: string[][], groupCol: number, memberCol: number): string[][] {
  const groups = new Map<string, string[]>()
  for (const r of body) {
    const g = String(r[groupCol] ?? '').trim() || '(Blank)'
    const m = String(r[memberCol] ?? '').trim() || '(Blank)'
    const seq = groups.get(g) ?? []
    if (!seq.includes(m)) seq.push(m)
    groups.set(g, seq)
  }
  return [...groups.values()]
}

/** Matrix pivot (Rows x Columns x Value) from summarized long rows.
 * crossTab only sees two TEXT dimensions, so a Year column dimension
 * (numeric) fell through to the flat table: Category/Year/QTY rows
 * repeated down the card and the year cells truncated. A dimension
 * here is text, a year/month/quarter header, or all-4-digit values;
 * axes keep engine/chronological order (matrixAxisOrder). Null when
 * the shape is not a two-dimension pivot. */
export function matrixPivot(d: ChartData): CrossTab | null {
  const ct = crossTab(d)
  if (ct) {
    const headers = d.headers ?? []
    const body = d.rows ?? []
    const rc = headers.indexOf(ct.rowName)
    const cc = headers.indexOf(ct.colName)
    return {
      ...ct,
      rows: matrixAxisOrder([...ct.rowTotals.keys()],
        rc >= 0 && cc >= 0 ? axisSequences(body, cc, rc) : []),
      cols: matrixAxisOrder([...ct.colTotals.keys()],
        rc >= 0 && cc >= 0 ? axisSequences(body, rc, cc) : []),
    }
  }
  const headers = d.headers ?? []
  const body = d.rows ?? []
  if (headers.length !== 3 || body.length < 2) return null
  const isDim = (c: number) => {
    const hd = headers[c].trim()
    if (/^(year|month|quarter|date|day|week)$/i.test(hd)) return true
    const vals = body.map((r) => String(r[c] ?? '').trim()).filter(Boolean)
    if (!vals.length) return false
    if (vals.every((v) => /^\d{4}$/.test(v))) return true
    return vals.some((v) => Number.isNaN(num(v)))
  }
  if (!isDim(0) || !isDim(1)) return null
  if (body.some((r) => String(r[2] ?? '').trim() !== '' && Number.isNaN(num(r[2] ?? ''))))
    return null
  const cells = new Map<string, number>()
  const cellRows = new Map<string, { first: number; count: number }>()
  const rowTotals = new Map<string, number>()
  const colTotals = new Map<string, number>()
  let total = 0
  body.forEach((r, i) => {
    const row = String(r[0] ?? '').trim() || '(Blank)'
    const col = String(r[1] ?? '').trim() || '(Blank)'
    const v = num(r[2] ?? '')
    const value = Number.isNaN(v) ? 0 : v
    const k = cellKey(row, col)
    cells.set(k, (cells.get(k) ?? 0) + value)
    const seen = cellRows.get(k)
    if (seen) seen.count++
    else cellRows.set(k, { first: i, count: 1 })
    rowTotals.set(row, (rowTotals.get(row) ?? 0) + value)
    colTotals.set(col, (colTotals.get(col) ?? 0) + value)
    total += value
  })
  if (rowTotals.size < 1 || colTotals.size < 2 || colTotals.size > 16) return null
  if (rowTotals.size >= body.length && colTotals.size >= body.length) return null
  const cols = matrixAxisOrder([...colTotals.keys()], axisSequences(body, 0, 1))
  const rows = matrixAxisOrder([...rowTotals.keys()], axisSequences(body, 1, 0))
  return {
    rowName: headers[0], colName: headers[1], valueName: headers[2],
    rows, cols, cells, cellRows, rowTotals, colTotals, total,
  }
}

/** Pivot subtotals sum the cells: right for additive measures,
 * wrong for a percent/rate/average/distinct-count measure (the
 * fidelity matrix evaluates the measure in subtotal context; the
 * summarized rows here cannot). Those matrices draw no totals
 * rather than a fabricated sum. */
export function matrixPivotTotals(d: ChartData): boolean {
  const pivot = matrixPivot(d)
  return pivot !== null
    && !/%|percent|margin|rate|ratio|average|\bavg\b|median|distinct/i.test(pivot.valueName)
}

/** Format-pane totals switches of the source visual (absent = on,
 * the Power BI default): matrix Row/Column subtotals — each also
 * gates its grand-total row/column — and the table Totals row.
 * The summarized CSV carries no total row/column, so without these
 * the drawn matrix/table resurrects a Total switched off in the
 * report (mobile/viewer matrix kept its Total row with Row
 * subtotals off; the fidelity editor honoured the switch). */
export interface TotalsVisibility {
  rowSubtotals?: boolean
  columnSubtotals?: boolean
  tableTotals?: boolean
}

/** Drawn pivot Total row: additive measure and Row subtotals on. */
const pivotTotalRow = (d: ChartData, vis?: TotalsVisibility | null): boolean =>
  vis?.rowSubtotals !== false && matrixPivotTotals(d)
/** Drawn pivot Total column: additive measure and Column subtotals on. */
const pivotTotalCol = (d: ChartData, vis?: TotalsVisibility | null): boolean =>
  vis?.columnSubtotals !== false && matrixPivotTotals(d)
/** Flat table/matrix total row switch for this chart id. */
const flatTotalOn = (chart: string, vis?: TotalsVisibility | null): boolean =>
  chart === 'matrix' ? vis?.rowSubtotals !== false : vis?.tableTotals !== false

/** Table/matrix column layout shared by the drawn SVG, its hover
 * points and the crosshair slot: columns ask for the width their
 * header/cells need (capped, so one long header cannot starve short
 * ones) and share the card exactly; side padding scales with the
 * card so a fit-shrunken viewer matrix keeps the editor's effective
 * column widths. One definition — three copies drifted apart. */
export function tableColumnLayout(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
  numericCol: readonly boolean[],
  w: number,
): { padX: number; colW: number[]; colX: number[]; contentWidth: number } {
  const needs = headers.map((hd, c) => Math.max(
    Math.min(textWidth(hd, 12) + 18, numericCol[c] ? 92 : 180),
    ...rows.slice(0, 40).map((r) => Math.min(
      textWidth(String(r[c] ?? ''), 10) + 18, numericCol[c] ? 60 : 160)),
    numericCol[c] ? 44 : 88))
  const padX = Math.max(6, Math.min(14, w * 0.04))
  // Columns auto-size to content, never stretch to fill a wide card:
  // spare distribution turned a 2-column matrix on a 900px card into
  // 324px heat cells. Leftover width stays empty on the right, like
  // the fidelity grid; overflow still shrinks proportionally.
  const colW = columnWidths(needs, Math.max(40, w - 2 * padX))
    .map((cw, c) => Math.min(cw, numericCol[c] ? 132 : 220))
  const colX = colW.map((_, c) => padX + colW.slice(0, c).reduce((a, b) => a + b, 0))
  return { padX, colW, colX, contentWidth: colW.reduce((a, b) => a + b, 0) }
}

/** Numeric-column flags for a drawn table/matrix (shared render/hover). */
export function tableNumericCols(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
): boolean[] {
  return headers.map((_, c) => rows.length > 0
    && rows.every((r) => (r[c] ?? '') === '' || !Number.isNaN(num(r[c] ?? '')))
    && rows.some((r) => !Number.isNaN(num(r[c] ?? ''))))
}

/** The drawn matrix's headers/rows after pivot + duplicate-column
 * drop, for hover/crosshair geometry: they must decide diagonal
 * headers from the same columns the SVG drew. */
function matrixDrawnShape(d: ChartData, vis?: TotalsVisibility | null): { headers: string[]; rows: string[][] } | null {
  const pivot = matrixPivot(d)
  const totalCol = pivot !== null && pivotTotalCol(d, vis)
  const totalRow = pivot !== null && pivotTotalRow(d, vis)
  const rawHeaders = pivot
    ? [pivot.rowName, ...pivot.cols, ...(totalCol ? ['Total'] : [])]
    : d.headers?.length ? d.headers : null
  if (!rawHeaders) return null
  const rawRows = pivot
    ? [...pivot.rows.map((r) => [r, ...pivot.cols.map((c) => {
        const v = pivot.cells.get(cellKey(r, c))
        return v === undefined ? '' : String(v)
      }), ...(totalCol ? [String(pivot.rowTotals.get(r) ?? 0)] : [])]),
      ...(totalRow ? [['Total', ...pivot.cols.map((c) => String(pivot.colTotals.get(c) ?? 0)),
        ...(totalCol ? [String(pivot.total)] : [])]] : [])]
    : d.rows?.length ? d.rows : null
  if (!rawRows) return null
  const keep = rawHeaders.map((_, c) => pivot !== null || c === 0 || !rawHeaders.some((_, p) =>
    p < c
    && rawHeaders[p].trim().toLowerCase() === rawHeaders[c].trim().toLowerCase()
    && rawRows.length > 0
    && rawRows.every((r) => r[p] === r[c])))
  return {
    headers: rawHeaders.filter((_, c) => keep[c]),
    rows: rawRows.map((r) => r.filter((_, c) => keep[c])),
  }
}

/** Diagonal header decision for a matrix at this card size, or null
 * for the horizontal header. Shared by render, hover points and the
 * crosshair slot so all three agree on where the rows start. */
export function matrixDiagonalHeader(
  d: ChartData,
  w: number,
  h: number,
  top: number,
  vis?: TotalsVisibility | null,
): DiagonalHeader | null {
  const shape = matrixDrawnShape(d, vis)
  if (!shape) return null
  const numericCol = tableNumericCols(shape.headers, shape.rows)
  const { colW, colX } = tableColumnLayout(shape.headers, shape.rows, numericCol, w)
  return diagonalHeaderLayout(shape.headers, colW, colX, h, top, shape.rows.length)
}

/** Whether the drawn table/matrix reserves a grand-total row below
 * the body rows (pivot matrix always; flat table/matrix when backend
 * totals align). The crosshair slot geometry must count it or its
 * row height drifts from the drawn rows when they compress. */
export function tableHasTotalRow(
  chart: string,
  d: ChartData,
  totals?: Array<{ name: string; value: number | null }> | null,
  vis?: TotalsVisibility | null,
): boolean {
  if (chart === 'matrix' && matrixPivot(d)) return pivotTotalRow(d, vis)
  if ((chart !== 'table' && chart !== 'matrix') || !flatTotalOn(chart, vis) || !totals?.length
    || !d.headers?.length || !d.rows?.length || d.rows.length <= 1) return false
  const aligned = alignTotals(d.headers, totals)
  const numericCol = tableNumericCols(d.headers, d.rows)
  return d.headers.some((hd, c) => !numericCol[c] && aligned[c] === null
      && !/^(year|id|code|rank)$/i.test(hd.trim()))
    && aligned.some((v, c) => v !== null && numericCol[c]
      && !/^(year|id|code|rank)$/i.test(d.headers![c].trim()))
}

/** Drawn body-row count of a table/matrix (pivot rows, else flat
 * rows), for crosshair geometry: the pinned total band's position
 * depends on how many body rows compete for the card, which the
 * hover-point count alone cannot say. Null for other charts. */
export function tableBodyRowCount(chart: string, d: ChartData): number | null {
  if (chart === 'matrix') {
    const pivot = matrixPivot(d)
    if (pivot) return pivot.rows.length
  }
  if ((chart === 'table' || chart === 'matrix') && d.rows?.length) return d.rows.length
  return null
}

/** Scatter geometry shared by render + hover: pure x/y from the first two
 * measures (third measure = bubble size), domains from the data with
 * padding, never forced through zero and never a time/index axis when
 * both measures exist. */
function scatterLayout(d: ChartData, w: number, h: number, top: number) {
  const vals = d.series[0]?.values ?? []
  const vals2 = d.series[1]?.values ?? []
  const labelNums = d.labels.map((l) => num(String(l)))
  const xs = vals2.length ? vals : labelNums.every((v) => !Number.isNaN(v)) && labelNums.length ? labelNums : vals.map((_, i) => i + 1)
  const ys = vals2.length ? vals2 : vals
  const pad = (lo: number, hi: number) => {
    const span = hi - lo || Math.abs(hi) || 1
    // Non-negative data never gets a negative axis ("$-886" ticks from
    // padding below zero); the domain still starts near the data.
    const lo2 = lo >= 0 ? Math.max(0, lo - span * 0.06) : lo - span * 0.06
    const hi2 = hi <= 0 ? Math.min(0, hi + span * 0.06) : hi + span * 0.06
    return [lo2, hi2 === lo2 ? lo2 + 1 : hi2] as const
  }
  const [xlo, xhi] = pad(Math.min(...xs), Math.max(...xs))
  const [ylo, yhi] = pad(Math.min(...ys), Math.max(...ys))
  const a = axes(w, h, top + 14, yhi, [], ylo, false, vals2.length ? d.series[1]?.name : d.series[0]?.name)
  const sizes = d.series[2]?.values ?? []
  const sizeMax = Math.max(...sizes.map(Math.abs), 1e-9)
  const points = xs.map((v, i) => ({
    x: a.L + (a.pw * (v - xlo)) / (xhi - xlo || 1),
    y: a.y(ys[i] ?? 0),
    // Radius clamped to the card: a huge size measure must not draw
    // overlapping discs that swallow the plot on short cards.
    r: Math.min(sizes.length ? 3.5 + 8.5 * Math.sqrt(Math.abs(sizes[i] ?? 0) / sizeMax) : 6,
      Math.max(3, Math.min(12, Math.min(w, h - top) / 14))),
    xv: v, yv: ys[i] ?? 0,
  }))
  return { a, points, xlo, xhi, ylo, yhi, xs, ys }
}

/** Heatmap cells shared by render + hover: cross-tab matrix when two
 * dimensions exist, categories x measures when several measures exist,
 * else a one-series tile grid. Every cell carries its centre so hover
 * names the cell under the cursor, not a sqrt-grid guess. */
interface HeatCell { row: string; col: string; value: number; index: number | null; x: number; y: number; cw: number; ch: number }
function heatmapLayout(d: ChartData, w: number, h: number, top: number): { cells: HeatCell[]; rowLabels: string[]; colLabels: string[]; valueName: string; lx: number; ty: number } {
  // Axis order like the matrix (engine/chronological), not crossTab's
  // total-descending sankey order: month columns ran Dec..Jan and the
  // darkest cells stair-stepped along the diagonal.
  const ct = matrixPivot(d) ?? crossTab(d)
  const vals = d.series[0]?.values ?? []
  let rowLabels: string[], colLabels: string[], valueName: string
  let valueAt: (r: string, c: string) => { value: number; index: number | null } | null
  if (ct) {
    rowLabels = ct.rows; colLabels = ct.cols; valueName = ct.valueName
    valueAt = (r, c) => {
      const k = cellKey(r, c)
      if (!ct.cells.has(k)) return null
      const seen = ct.cellRows.get(k)
      return { value: ct.cells.get(k) ?? 0, index: seen && seen.count === 1 ? seen.first : null }
    }
  } else if (d.series.length > 1) {
    rowLabels = d.labels.map(String); colLabels = d.series.map((sr) => sr.name); valueName = d.series[0]?.name ?? 'Value'
    valueAt = (r, c) => {
      const ri = rowLabels.indexOf(r), ci = colLabels.indexOf(c)
      return { value: d.series[ci]?.values[ri] ?? 0, index: ri }
    }
  } else {
    const cols = Math.max(1, Math.ceil(Math.sqrt(vals.length * (w / Math.max(h - top, 1)))))
    rowLabels = Array.from({ length: Math.ceil(vals.length / cols) }, (_, i) => String(i + 1))
    colLabels = Array.from({ length: cols }, (_, i) => String(i + 1))
    valueName = d.series[0]?.name ?? 'Value'
    valueAt = (r, c) => {
      const i = (Number(r) - 1) * cols + (Number(c) - 1)
      return i < vals.length ? { value: vals[i], index: i } : null
    }
    // One-series tiles keep their category as the row label for hover.
    const lx = 12, ty = top + 8
    const cw = (w - 24) / colLabels.length, ch = Math.max(8, (h - top - 30) / rowLabels.length)
    const cells: HeatCell[] = []
    rowLabels.forEach((r, ri) => colLabels.forEach((c, ci) => {
      const got = valueAt(r, c)
      if (got) cells.push({ row: String(d.labels[got.index ?? 0] ?? ''), col: valueName, value: got.value, index: got.index, x: lx + ci * cw, y: ty + ri * ch, cw, ch })
    }))
    return { cells, rowLabels: [], colLabels: [], valueName, lx, ty }
  }
  const lx = Math.min(118, Math.max(52, w * 0.24))
  const ty = top + 22
  const cw = Math.max(8, (w - lx - 14) / Math.max(colLabels.length, 1))
  const ch = Math.max(8, (h - ty - 22) / Math.max(rowLabels.length, 1))
  const cells: HeatCell[] = []
  rowLabels.forEach((r, ri) => colLabels.forEach((c, ci) => {
    const got = valueAt(r, c)
    cells.push({
      row: r, col: c, value: got?.value ?? 0, index: got?.index ?? null,
      x: lx + ci * cw, y: ty + ri * ch, cw, ch,
    })
  }))
  return { cells, rowLabels, colLabels, valueName, lx, ty }
}

/** Box-plot quartiles, linear interpolation (type 7, Excel/NumPy
 * default): the median of an even count is the mean of the two middle
 * values. Indexing sorted[floor(f*n)] read the upper middle value. */
export function boxStats(values: number[]): { min: number; q1: number; median: number; q3: number; max: number } {
  const sorted = [...values].sort((a, b) => a - b)
  const q = (f: number) => {
    if (!sorted.length) return 0
    const pos = f * (sorted.length - 1)
    const lo = Math.floor(pos)
    const hi = Math.min(sorted.length - 1, lo + 1)
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo)
  }
  return { min: sorted[0] ?? 0, q1: q(0.25), median: q(0.5), q3: q(0.75), max: sorted[sorted.length - 1] ?? 0 }
}

/** Word-cloud flow layout shared by render + hover: largest first, rows
 * wrap; words that do not fit are reported as "+N more", never dropped
 * silently, and hover only names placed words. */
function wordcloudLayout(d: ChartData, w: number, h: number, top: number) {
  const vals = d.series[0]?.values ?? []
  const max = Math.max(...vals.map(Math.abs), 1e-9)
  const cap = Math.max(11, Math.min(41, (h - top - 16) / 2.2, Math.sqrt((w * Math.max(h - top, 40)) / Math.max(vals.length, 1)) / 3.2))
  const items = vals.map((v, i) => ({ v, i, fs: 11 + (cap - 11) * (Math.abs(v) / max), text: String(d.labels[i] ?? '').slice(0, 16) }))
    .sort((a, b) => b.fs - a.fs || a.i - b.i)
  const placed: { v: number; i: number; fs: number; text: string; x: number; y: number; ww: number }[] = []
  let x = 14, y = top + 8, rowH = 0
  for (const it of items) {
    const ww = Math.min(it.text.length * it.fs * 0.58 + 14, w - 22)
    if (x + ww > w - 8 && x > 14) { x = 14; y += rowH + 6; rowH = 0 }
    if (y + it.fs > h - 18) continue
    placed.push({ ...it, x, y, ww })
    x += ww; rowH = Math.max(rowH, it.fs)
  }
  return placed
}

/** Slicer pill layout shared by render + hover (short rectangles fit two
 * rows; values past the drawn pills are "+N more", never silent).
 * The layout scales with the rectangle: pill height, font, gap and
 * column count all grow with the card (focus mode / a large slicer used
 * to keep 32px pills with 11px text in the top-left corner, capped at
 * 3 columns and 12 values however big the visual was). */
export function slicerLayout(id: string, labels: string[], w: number, h: number, top: number, title: string | null) {
  const presets = id === 'datepicker' ? ['Last 12M', 'Last 6M', 'Last 3M', 'All'] : labels.map(String)
  const availH = Math.max(6, h - top - 6)
  const scale = Math.max(0.85, Math.min(2.25, Math.min(w / 400, Math.max(availH, 60) / 240)))
  const gap = Math.round(6 * scale * 10) / 10
  const pad = Math.min(Math.round(12 * Math.min(scale, 1.6) * 10) / 10, Math.max(4, w * 0.06))
  const showLabel = !!title && availH >= 58
  const labelH = showLabel ? Math.round(16 * scale) : 0
  const footerH = id === 'slicerpanel' && availH >= 120 ? Math.round(18 * scale) : 0
  let cols = id === 'datepicker' ? 4
    : availH < 58 ? Math.max(1, Math.min(presets.length, Math.max(Math.ceil(presets.length / 2), Math.floor((w - 16) / 72) || 1), Math.floor((w - 16) / 56) || 1))
    : Math.max(1, Math.min(presets.length, Math.floor((w - pad * 2 + gap) / (110 * scale + gap)) || 1))
  const pillCap = Math.round(32 * scale)
  const bodyH = Math.max(6, availH - labelH - footerH)
  const fillFor = (c: number) => {
    const r = Math.max(1, Math.ceil(presets.length / c))
    return (bodyH - (r - 1) * gap) / r
  }
  // Short card: two sliver rows (pill 7-9px, font overflowing the pill)
  // become one readable row when the width allows narrower pills;
  // otherwise extra values become "+N more" at a readable pill height.
  if (id !== 'datepicker' && fillFor(cols) < 14 && bodyH >= 14) {
    const rowsFit = Math.max(1, Math.floor((bodyH + gap) / (14 + gap)))
    const wider = Math.min(presets.length, Math.ceil(presets.length / rowsFit))
    const bwWider = (w - pad * 2 - (wider - 1) * gap) / wider
    if (wider > cols && bwWider >= 44) cols = wider
  }
  const fillH = fillFor(cols)
  // Pills keep a readable minimum in a tall card: extra values become
  // "+N more" instead of 30 slivers squeezed to fit. Never taller than
  // the body: the old 12px floor (and 9px font floor) pushed a short
  // card's pill row past its bottom edge, clipped.
  const pillH = Math.min(bodyH, Math.max(Math.min(14, bodyH), Math.min(pillCap, availH < 58 ? fillH : Math.max(fillH, 24 * scale))))
  const font = Math.max(7, Math.min(11 * scale, pillH * 0.46))
  const shownCount = Math.min(presets.length, cols * Math.max(1, Math.floor((availH - labelH - footerH + gap) / (pillH + gap))))
  const bw = (w - pad * 2 - (cols - 1) * gap) / cols
  return { presets, availH, scale, gap, pad, font, showLabel, labelH, footerH, cols, pillH, shown: presets.slice(0, shownCount), bw }
}

/** Calendar layout shared by render + hover. Day-dated labels get a real
 * calendar: Monday-first weekday columns, an offset for the first day,
 * and empty cells for missing dates (never compressed together).
 * Other labels keep the sequential tile grid. */
function calendarLayout(labels: string[], w: number, h: number, top: number) {
  const dayDate = (lab: string) => {
    const t = String(lab).trim()
    if (!(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.test(t) || /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.test(t)
      || new RegExp(`^${MONTH_NAME}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}$`, 'i').test(t)
      || new RegExp(`^\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH_NAME}\\.?\\s+\\d{4}$`, 'i').test(t))) return null
    const parsed = parseDateLabel(t)
    return parsed ? Date.UTC(parsed.y, parsed.m - 1, parsed.d) : null
  }
  const dates = labels.map(dayDate)
  const legendH = 30
  if (dates.length && dates.every((d) => d !== null) && new Set(dates).size === dates.length) {
    const min = Math.min(...dates as number[]), max = Math.max(...dates as number[])
    const span = Math.round((max - min) / 86400000)
    if (span <= 1096) {
      const offset = (new Date(min).getUTCDay() + 6) % 7 // Monday = 0
      const totalCells = offset + span + 1
      const rows = Math.ceil(totalCells / 7)
      const cw = (w - 24) / 7
      const ch = Math.max(2, Math.min(cw, (h - top - legendH - 26) / Math.max(rows, 1)))
      const cellAt = (slot: number) => ({
        x: 12 + (slot % 7) * cw, y: top + 24 + Math.floor(slot / 7) * ch, cw, ch,
      })
      const byDate = new Map((dates as number[]).map((d, i) => [d, i]))
      const cells: { i: number; x: number; y: number; cw: number; ch: number }[] = []
      const empties: { x: number; y: number; cw: number; ch: number }[] = []
      for (let slot = 0; slot < totalCells; slot++) {
        const date = min + (slot - offset) * 86400000
        const i = slot < offset ? undefined : byDate.get(date)
        if (i === undefined) empties.push(cellAt(slot))
        else cells.push({ i, ...cellAt(slot) })
      }
      return { cells, empties, headers: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], cols: 7, cw, ch, legendH }
    }
  }
  const cols = 14, rows = Math.ceil(labels.length / cols)
  const cw = (w - 24) / cols
  const ch = Math.max(2, Math.min(cw, (h - top - legendH - 12) / Math.max(rows, 1)))
  return {
    cells: labels.map((_, i) => ({ i, x: 12 + (i % cols) * cw, y: top + 8 + Math.floor(i / cols) * ch, cw, ch })),
    empties: [] as { x: number; y: number; cw: number; ch: number }[],
    headers: [] as string[], cols, cw, ch, legendH,
  }
}

/** Donut/pie share text. Slices draw by magnitude, so the share is the
 * signed value over the drawn magnitude total — a negative slice read
 * "+20.0%" and a signed/negative engine grand total divided shares to
 * 2000%. The grand total is the denominator only when it is positive
 * and no slice is negative (distinct-count: grouped slices sum past
 * it, each share of the total is still the true reading). A nonzero
 * share under 0.05% reads "<0.1%", never "0.0%". */
export function donutShareText(value: number, vals: readonly number[], grandTotal?: number | null): string {
  const magTotal = vals.reduce((a, v) => a + Math.abs(v), 0)
  if (magTotal <= 0) return ''
  const denom = grandTotal != null && grandTotal > 0 && !vals.some((v) => v < 0) ? grandTotal : magTotal
  const pct = (value / denom) * 100
  if (pct !== 0 && Math.abs(pct) < 0.05) return `${pct < 0 ? '-' : ''}<0.1%`
  return `${pct.toFixed(1)}%`
}

function renderBody(id: string, d: ChartData, w: number, h: number, top: number, variant: string | null, expectSeries = false, preserveOrder = false, totals?: Array<{ name: string; value: number | null }>, vis?: TotalsVisibility | null): string {
  const labels = d.labels
  // Text-only visuals (slicer values, narrative, text table): render the
  // real labels/rows; card/table show the text itself. A magnitude
  // chart with no series says so — never a fabricated Count=1 axis.
  // Only a truly empty visual says "No data".
  if (!d.series.length || !d.series[0].values.length) {
    if (!labels.length && !(d.rows?.length))
      return `<text x="${w / 2}" y="${h / 2}" text-anchor="middle" class="l">No data</text>`
    if (id === 'card' || id === 'kpi') {
      const cells = (d.rows ?? labels.map((l) => [l])).flat().filter(Boolean)
      const bigFs = Math.max(16, Math.min(30, h * 0.28))
      return `<text x="24" y="${top + 16}" class="l">${esc(fitText(d.headers?.[0] ?? 'Value', w - 48, 10))}</text><text x="24" y="${top + 52}" class="big" font-size="${bigFs}">${esc(fitText(String(cells[0] ?? ''), w - 48, bigFs))}</text>${cells.length > 1 ? `<text x="24" y="${top + 76}" class="l">${esc(cells.slice(1, 4).join(' · ').slice(0, 48))}</text>` : ''}`
    }
    if (!['table', 'matrix', 'multirow', 'slicerpanel', 'datepicker', 'wordcloud', 'pictogram'].includes(id)) {
      // Values have not landed (or none are bound): never invent
      // Count=1 per label (the transient wrong chart, axis 0..1 and
      // a Count tooltip). Skeleton upstream holds until real values
      // arrive; this is the last line of defence.
      return `<text x="${w / 2}" y="${h / 2}" text-anchor="middle" class="l">${expectSeries ? 'Loading…' : 'No values'}</text>`
    }
    if ((id === 'wordcloud' || id === 'pictogram') && !d.series.length) {
      // Words/cells lay out at equal weight from the labels alone;
      // the hover row names the label, never a fabricated Count.
      d = { ...d, series: [{ name: d.headers?.[0] ?? 'Category', values: labels.map(() => 1) }] }
    }
  }
  const vals = d.series[0]?.values ?? []
  const vals2 = d.series[1]?.values ?? []
  const max = Math.max(...vals.map(Math.abs), 1e-9)
  const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals)
  const mag = vals.map(Math.abs)
  const magTotal = mag.reduce((a, b) => a + b, 0)
  const total = vals.reduce((a, b) => a + b, 0)
  const cx = w / 2, cy = top + (h - top) / 2, R = Math.max(12, Math.min(w, h - top) / 2 - 18)
  const fitRows = (rowH: number) => Math.max(1, Math.floor((h - top - 18) / rowH))
  const src = (i: number) => d.srcIndex?.[i] ?? i
  const moreNote = (shown: number) =>
    vals.length > shown ? `<text x="${w - 12}" y="${h - 6}" text-anchor="end" class="l">+${vals.length - shown} more</text>` : ''

  switch (id) {
    case 'bar': case 'fx-glitch': {
      // Identity: Stacked / 100% Stacked accumulate segments (the SVG
      // fallback drew them grouped, so a stacked column changed meaning
      // whenever the island could not run); percent segments are shares
      // of the category total. A column rounds only its value end —
      // Rounded more, Sharp square, default small — never a pill.
      const percent = id === 'bar' && (DESIGN?.includes('100%') ?? false)
      const stacked = id === 'bar' && d.series.length > 1 && ((DESIGN?.includes('Stacked') ?? false) || percent)
      const radius = DESIGN === 'Sharp' ? 0 : DESIGN === 'Rounded' ? 8 : 4
      const share = (v: number, i: number) => {
        if (!percent) return v
        const pos = d.series.reduce((sum, sr) => sum + Math.max(0, sr.values[i] ?? 0), 0)
        const neg = d.series.reduce((sum, sr) => sum + Math.min(0, sr.values[i] ?? 0), 0)
        return v > 0 && pos ? (v / pos) * 100 : v < 0 && neg ? (v / Math.abs(neg)) * 100 : 0
      }
      const drawn = d.series.map((sr) => sr.values.map((v, i) => share(v, i)))
      const totals = labels.map((_, i) => ({
        pos: drawn.reduce((sum, sr) => sum + Math.max(0, sr[i] ?? 0), 0),
        neg: drawn.reduce((sum, sr) => sum + Math.min(0, sr[i] ?? 0), 0),
      }))
      // Grouped measures on wildly different scales (order count
      // beside revenue) split onto a secondary axis, exactly like
      // the island; stacked/percent segments share one total.
      const assignment = stacked ? d.series.map(() => 0) : axisAssignment(drawn)
      const secondary = usesSecondaryAxis(assignment)
      const extents = [0, 1].map((axis) => {
        const values = stacked && axis === 0
          ? [...totals.map((t) => t.pos), ...totals.map((t) => t.neg)]
          : drawn.filter((_, si) => assignment[si] === axis).flat()
        return {
          lo: Math.min(0, ...values),
          hi: Math.max(0, ...values) || 1,
          name: d.series[assignment.indexOf(axis)]?.name,
        }
      })
      const blo = extents[0].lo, bhi = extents[0].hi
      const outerOf = (si: number, i: number, v: number) =>
        !stacked || !d.series.some((sr, sj) => sj > si && Math.sign(sr.values[i] ?? 0) === Math.sign(v) && (sr.values[i] ?? 0) !== 0)
      const labelOf = (name: string, v: number, i: number) =>
        percent ? `${Math.round(share(v, i) * 10) / 10}%` : fmtSeries(name, v)
      const legendNames = d.series.map((sr, si) =>
        secondary && assignment[si] === 1
          ? `${sr.name} (${DESIGN?.includes('Horizontal') ? 'top' : 'right'} axis)`
          : sr.name)
      // Label candidates are collected first, then decluttered:
      // the largest bars keep their labels, colliding ones hide
      // instead of overlapping (tooltip still carries the value).
      type BarEntry = { path: string; label: string; box: { x: number; y: number; width: number; height: number } | null; priority: number }
      const decluttered = (entries: BarEntry[]): string => {
        const order = entries.map((entry, i) => ({ entry, i })).filter(({ entry }) => entry.box)
          .sort((a, b) => b.entry.priority - a.entry.priority)
        const keep = declutterLabels(order.map(({ entry }) => entry.box!))
        const kept = new Set(order.filter((_, i) => keep[i]).map(({ i }) => i))
        return entries.map((entry, i) => entry.path + (kept.has(i) ? entry.label : '')).join('')
      }
      if (DESIGN?.includes('Horizontal') && id === 'bar') {
        // Dimension on the y axis; grouped bars per measure, or one
        // stacked bar per category when the design says so.
        const multi = d.series.length > 1
        const startY = top + 8 + (multi ? 16 : 0) + (secondary ? 16 : 0)
        // Every category keeps its y-axis label: rows shrink toward
        // 11px before any category drops behind "+N more" (a fixed
        // 15px row capped a 300px card at 9 of 12 months).
        const fit = horizontalBarRows(vals.length, h - startY - 26)
        const shown = fit.shown
        const rh = fit.rowHeight
        // Gutter sized to the longest category name (font shrinks
        // before truncating), capped so the plot keeps half the card.
        const longestCat = Math.max(...labels.map((lab) => String(lab).length), 4)
        const lx = Math.min(Math.max(64, longestCat * 5.8 + 12), Math.max(64, w * 0.45))
        const tw = Math.max(20, w - lx - 62)
        const xOfAxis = (axis: number, v: number) =>
          lx + (tw * (v - extents[axis].lo)) / (extents[axis].hi - extents[axis].lo || 1)
        const xOf = (si: number, v: number) => xOfAxis(assignment[si], v)
        const bh = stacked ? Math.max(3, rh - 6) : Math.max(3, (rh - 6) / d.series.length)
        // Narrow card: 3 long tick labels ("$-614.6K $154.6K $923.8K")
        // overlapped; two end ticks stay readable. Secondary-axis
        // ticks run along the top so the two scales never mix.
        const tickN = tw < 220 ? 2 : tw < 340 ? 3 : 5
        const tickRow = (axis: number, y: number, grid: boolean) => Array.from({ length: tickN }, (_, i) => {
          const v = extents[axis].lo + ((extents[axis].hi - extents[axis].lo) * i) / (tickN - 1)
          const x = xOfAxis(axis, v)
          const anchor = i === 0 ? 'start' : i === tickN - 1 ? 'end' : 'middle'
          const tick = percent ? `${Math.round(v)}%` : fmtAxisSeries(extents[axis].name, Math.max(Math.abs(extents[axis].lo), Math.abs(extents[axis].hi)))(v)
          return `${grid ? `<line x1="${x}" y1="${startY}" x2="${x}" y2="${startY + shown * rh}" stroke="rgba(23,63,95,.1)"/>` : ''}<text x="${x}" y="${y}" text-anchor="${anchor}" class="l">${esc(tick)}</text>`
        }).join('')
        const ticks = tickRow(0, h - 7, true) + (secondary ? tickRow(1, startY - 6, false) : '')
        const entries: BarEntry[] = []
        const categoryLabels = labels.slice(0, shown).map((lab, i) => {
          const y = startY + i * rh
          let posAcc = 0, negAcc = 0
          d.series.forEach((sr, si) => {
            const v = sr.values[i] ?? 0
            const dv = drawn[si][i] ?? 0
            const from = stacked ? (dv >= 0 ? posAcc : negAcc) : 0
            if (stacked) { if (dv >= 0) posAcc += dv; else negAcc += dv }
            const xa = xOf(si, from), xb = xOf(si, from + dv)
            const x0 = xOf(si, 0)
            const by = stacked ? y + 3 : y + 3 + si * bh
            // A tiny non-zero bar gets a 3px minimum width, dashed so
            // the marker is visibly not to scale. Stacked segments
            // keep their true width: a minimum would break the total.
            const rawW = Math.abs(xb - xa)
            const minMark = !stacked && v !== 0 && rawW < 3
            const bw2 = stacked ? rawW : v === 0 ? Math.max(2, rawW) : Math.max(3, rawW)
            const bx = stacked ? Math.min(xa, xb) : v >= 0 ? x0 : x0 - bw2
            const labelText = labelOf(sr.name, v, i)
            const est = textWidth(labelText, 10)
            let label = '', box: BarEntry['box'] = null
            if (v !== 0 && stacked && bw2 >= est + 8 && bh >= 12) {
              label = `<text class="bar-label" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${percent ? share(v, i) : v}" data-format="${percent ? '0.0"%"' : esc(fmtStringFor(sr.name, v))}" x="${bx + bw2 / 2}" y="${by + bh / 2 + 3}" text-anchor="middle">${esc(labelText)}</text>`
              box = { x: bx + bw2 / 2 - est / 2, y: by + bh / 2 - 5, width: est, height: 10 }
            } else if (v !== 0 && !stacked) {
              // Past the card edge the label tucks inside the bar end
              // (white ink) instead of clipping at the card border.
              const outsideX = v >= 0 ? bx + bw2 + (minMark ? 8 : 5) : bx - (minMark ? 8 : 5)
              const inside = v >= 0 ? outsideX + est > w - 4 && est <= bw2 - 10
                : outsideX - est < lx - 4 && est <= bw2 - 10
              const labelX = inside ? (v >= 0 ? bx + bw2 - 5 : bx + 5)
                : v >= 0 ? Math.min(outsideX, w - 4 - est) : Math.max(outsideX, 4 + est)
              const anchor = inside ? (v >= 0 ? 'end' : 'start') : v >= 0 ? 'start' : 'end'
              label = `<text class="bar-label" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${percent ? share(v, i) : v}" data-format="${percent ? '0.0"%"' : esc(fmtStringFor(sr.name, v))}" x="${labelX}" y="${by + bh / 2 + 3}" text-anchor="${anchor}"${inside ? ' style="fill:#fff"' : ''}>${esc(labelText)}</text>`
              box = { x: anchor === 'start' ? labelX : labelX - est, y: by + bh / 2 - 5, width: est, height: 10 }
            }
            entries.push({
              path: `<path class="fade datum" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${v}"${minMark ? ' data-min="1"' : ''} d="${barPath(bx, by, bw2, Math.max(2, bh - 2), radius, barEnd(v, true, outerOf(si, i, v)), true)}" fill="url(#${GRAD}${(multi ? si : i) % 10})"${minMark ? ' stroke="#0b2a4a" stroke-width="1" stroke-dasharray="2 1.5"' : ''}><title>${esc(String(lab))} · ${esc(sr.name)}: ${labelText}${percent ? ` (${fmtSeries(sr.name, v)})` : ''}${minMark ? ' (minimum visible width, not to scale)' : ''}</title></path>`,
              label, box, priority: bw2 * bh,
            })
          })
          const catFs = Math.max(8, Math.min(10, rh - 2, (lx - 12) / Math.max(1, String(lab).length * 0.58)))
          return `<text x="${lx - 6}" y="${y + rh / 2 + 3}" text-anchor="end" class="l" style="font-size:${catFs.toFixed(1)}px"><title>${esc(String(lab))}</title>${esc(fitText(String(lab), lx - 12, catFs))}</text>`
        }).join('')
        return seriesLegend(legendNames, PAL, w, top + 10) + ticks + categoryLabels + decluttered(entries) + moreNote(shown)
      }
      const a = axes(w, h, d.series.length > 1 ? top + 16 : top, bhi, labels, blo, true,
        percent ? '%' : extents[0].name,
        secondary ? { max: extents[1].hi, min: extents[1].lo, name: extents[1].name } : undefined)
      const groupW = a.pw / vals.length
      const bw = stacked ? Math.max(2, groupW * 0.62) : Math.max(2, (groupW * 0.62) / d.series.length)
      // One label orientation for the whole chart: per-bar rotation
      // alternated horizontal/vertical labels across neighbouring
      // bars. Majority fit decides; declutter hides collisions.
      const labelOrientation = stacked ? 'horizontal' : uniformLabelOrientation(
        d.series.flatMap((sr) => sr.values.map((v, i) => v === 0 || textWidth(labelOf(sr.name, v, i), 10) <= bw + 8)))
      const posAcc = labels.map(() => 0), negAcc = labels.map(() => 0)
      const entries: BarEntry[] = []
      d.series.forEach((sr, si) => sr.values.forEach((v, i) => {
        const dv = drawn[si][i] ?? 0
        const from = stacked ? (dv >= 0 ? posAcc[i] : negAcc[i]) : 0
        if (stacked) { if (dv >= 0) posAcc[i] += dv; else negAcc[i] += dv }
        const x = stacked ? a.L + groupW * i + groupW * 0.19 : a.L + groupW * i + groupW * 0.19 + si * bw
        const yOf = assignment[si] === 1 ? a.yRight : a.y
        const y0 = yOf(from), y1 = yOf(from + dv)
        const glitch = id === 'fx-glitch'
          ? `<rect x="${x - 3}" y="${Math.min(y0, y1)}" width="${bw}" height="${Math.max(1, Math.abs(y1 - y0))}" fill="#ff004c" opacity=".45"/><rect x="${x + 3}" y="${Math.min(y0, y1)}" width="${bw}" height="${Math.max(1, Math.abs(y1 - y0))}" fill="#00e5ff" opacity=".45"/>` : ''
        const labelText = labelOf(sr.name, v, i)
        const est = textWidth(labelText, 10)
        // Tiny non-zero bar: 3px minimum height on the baseline, dashed
        // outline marking it as not to scale, label always shown.
        const rawH = Math.abs(y1 - y0)
        const minMark = !stacked && v !== 0 && rawH < 3
        const barH = stacked ? rawH : v === 0 ? Math.max(1, rawH) : Math.max(3, rawH)
        const barY = v >= 0 ? y0 - barH : y0
        let label = '', box: BarEntry['box'] = null
        const labelAttrs = `class="bar-label fade" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${percent ? share(v, i) : v}" data-format="${percent ? '0.0"%"' : esc(fmtStringFor(sr.name, v))}" style="animation-delay:${i * 40 + 250}ms"`
        if (v !== 0 && stacked && est <= bw - 8 && barH >= 14) {
          label = `<text ${labelAttrs} x="${x + bw / 2}" y="${barY + barH / 2 + 3}" text-anchor="middle">${esc(labelText)}</text>`
          box = { x: x + bw / 2 - est / 2, y: barY + barH / 2 - 5, width: est, height: 10 }
        } else if (v !== 0 && stacked && est <= barH - 8 && bw >= 14) {
          // Narrow segment: the share runs up the segment instead of
          // spilling over its neighbours (100% stacked).
          label = `<text ${labelAttrs} x="${x + bw / 2}" y="${barY + barH / 2}" text-anchor="middle" transform="rotate(-90 ${x + bw / 2} ${barY + barH / 2})">${esc(labelText)}</text>`
          box = { x: x + bw / 2 - 5, y: barY + barH / 2 - est / 2, width: 10, height: est }
        } else if (v !== 0 && !stacked && labelOrientation === 'vertical'
          && (v >= 0 ? barY - 4 - est >= top + 8 || est <= barH - 10 : barY + barH + 4 + est <= h - 24 || est <= barH - 10)) {
          // Narrow slot: the label rises rotated from the bar end
          // (or runs down inside it) instead of colliding with the
          // neighbouring series label. Negative bars mirror below.
          const labelX = clampLabelCentre(x + bw / 2, 10, 2, w - 2)
          const inside = v >= 0 ? barY - 4 - est < top + 8 : barY + barH + 4 + est > h - 24
          const labelY = v >= 0 ? (inside ? barY + 5 : barY - 4) : (inside ? barY + barH - 5 : barY + barH + 4)
          const anchor = v >= 0 ? (inside ? 'end' : 'start') : (inside ? 'start' : 'end')
          label = `<text ${inside ? labelAttrs.replace('style="', 'style="fill:#fff;') : labelAttrs} x="${labelX}" y="${labelY}" text-anchor="${anchor}" transform="rotate(-90 ${labelX} ${labelY})">${esc(labelText)}</text>`
          box = { x: labelX - 5, y: anchor === 'start' ? labelY - est : labelY, width: 10, height: est }
        } else if (v !== 0 && !stacked && (bw >= 14 || minMark)) {
          const labelX = clampLabelCentre(x + bw / 2, est, 2, w - 2)
          let labelY = v >= 0 ? barY - 4 : barY + barH + 12
          let inside = false
          if (v >= 0 && labelY < top + (d.series.length > 1 ? 24 : 8) && barH >= 16) {
            labelY = barY + 13; inside = true
          }
          if (v < 0 && labelY > h - 28 && barH >= 16) { labelY = barY + barH - 4; inside = true }
          label = `<text ${inside ? labelAttrs.replace('style="', 'style="fill:#fff;') : labelAttrs} x="${labelX}" y="${labelY}" text-anchor="middle">${esc(labelText)}</text>`
          box = { x: labelX - est / 2, y: labelY - 10, width: est, height: 10 }
        }
        entries.push({
          path: `${glitch}<path class="bar datum" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${v}"${minMark ? ' data-min="1"' : ''} style="animation-delay:${i * 40}ms" d="${barPath(x, barY, bw, barH, radius, barEnd(v, false, outerOf(si, i, v)))}" fill="${d.series.length > 1 ? PAL[si % 10] : PAL[i % 10]}"${minMark ? ' stroke="#0b2a4a" stroke-width="1" stroke-dasharray="2 1.5"' : ''}><title>${esc(labels[i] ?? '')} · ${esc(sr.name)}: ${labelText}${percent ? ` (${fmtSeries(sr.name, v)})` : ''}${minMark ? ' (minimum visible height, not to scale)' : ''}</title></path>`,
          label, box, priority: bw * barH,
        })
      }))
      return seriesLegend(legendNames, PAL, w, top + 10) + a.s + decluttered(entries)
    }
    case 'line': case 'area': case 'sparkline': case 'composed': case 'live': case 'particle': case 'fx-lightband': case 'fx-aurora': {
      const allL = d.series.flatMap((sr) => sr.values)
      // Stacked area: bands accumulate, so the axis tops at the largest
      // per-category total (100 for the percent variant), not the
      // largest single series.
      const stackedArea = id === 'area' && (DESIGN === 'Stacked' || DESIGN === '100% Stacked') && d.series.length > 1
      const cumTotals = labels.map((_, i) => d.series.reduce((sum, sr) => sum + Math.max(0, sr.values[i] ?? 0), 0))
      const llo = stackedArea ? 0 : Math.min(0, ...allL)
      const lhi = stackedArea
        ? (DESIGN === '100% Stacked' ? 100 : Math.max(...cumTotals, 1))
        : Math.max(0, ...allL) || 1
      const multi = (id === 'line' || id === 'area' || id === 'composed') && d.series.length > 1
      const a = axes(w, h, multi ? top + 16 : top, lhi, labels, llo, false, d.series[0]?.name)
      const p = pts(vals, a.L, a.pw, a.T, a.ph, lhi, llo)
      let s = (multi ? seriesLegend(d.series.map((sr) => sr.name), id === 'composed' ? [PAL[0], PAL[2]] : PAL, w, top + 10) : '') + a.s
      if (id === 'composed') {
        const bw = Math.max(3, (a.pw / vals.length) * 0.55)
        s += vals.map((v, i) => {
          const rawH = Math.abs(a.y(v) - a.y(0))
          const minMark = v !== 0 && rawH < 3
          const barH = v === 0 ? Math.max(1, rawH) : Math.max(3, rawH)
          return `<path class="bar datum" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${v}"${minMark ? ' data-min="1"' : ''} d="${barPath(a.L + (a.pw * (i + 0.5)) / vals.length - bw / 2, v >= 0 ? a.y(0) - barH : a.y(0), bw, barH, DESIGN === 'Sharp' ? 0 : 4, barEnd(v, false))}" fill="${PAL[0]}" opacity=".8"${minMark ? ' stroke="#0b2a4a" stroke-width="1" stroke-dasharray="2 1.5"' : ''}/>`
        }).join('')
        if (vals2.length) {
          // Dual axis when magnitudes differ by >20x: Revenue bars at
          // 353M flattened the Opportunity Count line (~40) onto the
          // axis (Revenue Opportunities combo). The line then scales
          // to its own range with right-hand tick labels.
          const mag1 = Math.max(...vals.map(Math.abs), 0)
          const mag2 = Math.max(...vals2.map(Math.abs), 0)
          const dual = mag1 > 0 && mag2 > 0 && (mag1 / mag2 > 20 || mag2 / mag1 > 20)
          // Zoom the secondary axis to its range (zero baseline
          // flattened the invoice line); ticks label the real range.
          const rawLo2 = Math.min(...vals2)
          const rawHi2 = Math.max(...vals2)
          const range2 = Math.max(rawHi2 - rawLo2, Math.abs(rawHi2) * 0.05, 1)
          const lo2 = dual ? Math.max(0, rawLo2 - range2 * 0.35) : llo
          const hi2 = dual ? rawHi2 + range2 * 0.35 : lhi
          const lp = pts(vals2, a.L, a.pw, a.T, a.ph, hi2, lo2)
          s += `<path class="line" d="${pathOf(lp)}" fill="none" stroke="${PAL[2]}" stroke-width="2.5"><title>${esc(d.series[1]?.name ?? '')}</title></path>`
            + lp.map((q, i) => `<circle class="pop datum" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${vals2[i] ?? 0}" cx="${q[0]}" cy="${q[1]}" r="3" fill="${PAL[2]}" stroke="#fff" stroke-width="1.5"><title>${esc(labels[i] ?? '')} · ${esc(d.series[1]?.name ?? '')}: ${fmtSeries(d.series[1]?.name, vals2[i] ?? 0)}</title></circle>`).join('')
          if (dual) {
            for (let i = 0; i <= 4; i++) {
              const yy = a.T + a.ph - (a.ph * i) / 4
              const tick = fmtAxisSeries(d.series[1]?.name, Math.max(Math.abs(lo2), Math.abs(hi2)))(lo2 + ((hi2 - lo2) * i) / 4)
              s += `<text x="${w - 2}" y="${yy + 3}" text-anchor="end" class="l" fill="${PAL[2]}" style="paint-order:stroke;stroke:#fff;stroke-width:3px"><title>${esc(d.series[1]?.name ?? '')}: ${esc(tick)}</title>${esc(fitText(tick, 44, 10))}</text>`
            }
          }
        }
        return s
      }
      if (stackedArea) {
        // Cumulative bands, top series first so lower bands paint over.
        const pct = DESIGN === '100% Stacked'
        const rawCum: number[][] = []
        d.series.forEach((sr, si) => {
          rawCum.push(labels.map((_, i) => (rawCum[si - 1]?.[i] ?? 0) + Math.max(0, sr.values[i] ?? 0)))
        })
        const cum = rawCum.map((row) => row.map((raw, i) => (pct ? (cumTotals[i] > 0 ? (raw / cumTotals[i]) * 100 : 0) : raw)))
        for (let si = d.series.length - 1; si >= 0; si--) {
          const topPts = pts(cum[si], a.L, a.pw, a.T, a.ph, lhi, llo)
          const botPts = si === 0
            ? labels.map((_, i) => [topPts[i][0], a.y(0)] as [number, number])
            : pts(cum[si - 1], a.L, a.pw, a.T, a.ph, lhi, llo).slice().reverse()
          s += `<path class="fade datum" data-index="${si}" d="${pathOf(topPts)} ${botPts.map((q) => `L${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(' ')} Z" fill="${PAL[si % 10]}" opacity=".75"><title>${esc(d.series[si].name)}</title></path>`
            + `<path class="line" d="${pathOf(topPts)}" fill="none" stroke="${PAL[si % 10]}" stroke-width="2" stroke-linejoin="round"><title>${esc(d.series[si].name)}</title></path>`
        }
        return s
      }
      if (id === 'area' || id === 'sparkline' || id === 'fx-lightband')
        s += `<path class="fade" d="${pathOf(p)} L${a.L + a.pw},${a.y(0)} L${a.L},${a.y(0)} Z" fill="${PAL[1]}" opacity="${DESIGN === 'Solid' ? 0.55 : 0.28}"/>`
      if (id === 'fx-aurora')
        s += ['#22d3ee', '#a78bfa', '#34d399', '#f472b6'].map((c, k) =>
          `<path class="fade" d="${pathOf(p.map((q, i) => [q[0], q[1] + Math.sin(i * 0.55 + k * 1.7) * (7 + k * 4)]))}" fill="none" stroke="${c}" stroke-width="2.2" opacity=".75"/>`).join('')
      const stepPath = (q: [number, number][]) => q.map((pt, i) => i === 0 ? `M${pt[0]},${pt[1]}` : `H${pt[0]} V${pt[1]}`).join(' ')
      const lineD = (q: [number, number][]) => (DESIGN === 'Step' ? stepPath(q) : pathOf(q))
      s += `<path class="line" d="${lineD(p)}" fill="none" stroke="${PAL[0]}" stroke-width="2.5" stroke-linejoin="round" ${DESIGN === 'Dashed' ? 'stroke-dasharray="7 5"' : ''}/>`
      // Extra measures are extra lines, never dropped.
      if (id === 'line' || id === 'area')
        s += d.series.slice(1).map((sr, si) => `<path class="line" d="${lineD(pts(sr.values, a.L, a.pw, a.T, a.ph, lhi, llo))}" fill="none" stroke="${PAL[(si + 1) % 10]}" stroke-width="2.5" stroke-linejoin="round"><title>${esc(sr.name)}</title></path>`).join('')
      // Datum points on every series: hover/selection highlight is the
      // point itself (ring + pop), never a generic box over the plot.
      {
        const pr = vals.length > 40 ? 2 : DESIGN === 'Dots' ? 3.5 : 3
        const seriesPts = (id === 'line' || id === 'area') ? d.series : d.series.slice(0, 1)
        s += seriesPts.map((sr, si) =>
          pts(sr.values, a.L, a.pw, a.T, a.ph, lhi, llo).map((q, i) =>
            `<circle class="pop datum" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${sr.values[i] ?? 0}" style="animation-delay:${i * 30}ms" cx="${q[0]}" cy="${q[1]}" r="${pr}" fill="${id === 'particle' ? PAL[i % 10] : PAL[si % 10]}" stroke="#fff" stroke-width="1.5"><title>${esc(labels[i] ?? '')} · ${esc(sr.name)}: ${fmtSeries(sr.name, sr.values[i] ?? 0)}</title></circle>`).join('')).join('')
      }
      if (id === 'live' || id === 'fx-lightband')
        s += `<circle cx="${p[p.length - 1][0]}" cy="${p[p.length - 1][1]}" r="6" fill="${PAL[2]}" style="animation:pulse 1.2s infinite"/>`
      return s
    }
    case 'pie': case 'ring': case 'fx-glyph': case 'fx-sparks': {
      let a0 = -Math.PI / 2
      // Short visual (editor 60% zoom): circle left, legend column
      // right. A legend band below clipped its second row.
      // Side legend whenever the card is short and wide enough for a
      // legend column: the bottom band capped at 6 entries hid the
      // rest behind "+N more" and shrank the donut to reserve it.
      const legendRows = legendLayout(labels, w, h, labels.length).rows
      // Shared with hoverIndexAt: legend band clears the donut (the
      // old reserve let the opaque legend rect crop its bottom tip)
      // and the radius leaves room for the hover pop.
      const { sideLegend, R, cx, cy } = donutGeometry(w, h, top, legendRows)
      const inner = DESIGN === 'Pie' ? 0 : DESIGN === 'Donut' ? R * 0.64
        : id === 'pie' ? 0 : R * (DESIGN === 'Thin' ? 0.8 : DESIGN === 'Thick' ? 0.44 : 0.64)
      // All zero/blank: equal coloured slices fabricated shares that
      // do not exist. One grey ring/pie, centre 0, legend values only.
      const weights = mag
      const wTotal = weights.reduce((x, y) => x + y, 0)
      const patternDefs = DESIGN === 'Pattern'
        ? `<defs>${vals.map((_, i) => `<pattern id="${GRAD}pie-pat-${i}" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(${i * 30})"><rect width="7" height="7" fill="${colorFor(i)}" opacity=".28"/><rect width="3.5" height="7" fill="${colorFor(i)}"/></pattern>`).join('')}</defs>`
        : ''
      let s = patternDefs + (wTotal <= 0
        ? `<path class="fade" d="${inner === 0
            ? `M${cx - R},${cy} A${R},${R} 0 1 1 ${cx + R},${cy} A${R},${R} 0 1 1 ${cx - R},${cy} Z`
            : `M${cx - R},${cy} A${R},${R} 0 1 1 ${cx + R},${cy} A${R},${R} 0 1 1 ${cx - R},${cy} Z M${cx - inner},${cy} A${inner},${inner} 0 1 0 ${cx + inner},${cy} A${inner},${inner} 0 1 0 ${cx - inner},${cy} Z`}" fill="#d4d4d8" fill-rule="evenodd"><title>${esc(d.series[0]?.name ?? 'Total')}: ${fmtSeries(d.series[0]?.name, 0)}</title></path>`
        : '') + vals.map((v, i) => {
        const sweep = wTotal > 0 ? (weights[i] / wTotal) * Math.PI * 2 : 0
        const a1 = a0 + sweep
        const large = sweep > Math.PI ? 1 : 0
        const x0 = cx + R * Math.cos(a0), y0 = cy + R * Math.sin(a0)
        const x1 = cx + R * Math.cos(a1), y1 = cy + R * Math.sin(a1)
        const full = sweep >= Math.PI * 2 - 1e-9
        const dPath = full
          ? inner === 0
            ? `M${cx - R},${cy} A${R},${R} 0 1 1 ${cx + R},${cy} A${R},${R} 0 1 1 ${cx - R},${cy} Z`
            : `M${cx - R},${cy} A${R},${R} 0 1 1 ${cx + R},${cy} A${R},${R} 0 1 1 ${cx - R},${cy} Z M${cx - inner},${cy} A${inner},${inner} 0 1 0 ${cx + inner},${cy} A${inner},${inner} 0 1 0 ${cx - inner},${cy} Z`
          : inner === 0
            ? `M${cx},${cy} L${x0},${y0} A${R},${R} 0 ${large} 1 ${x1},${y1} Z`
            : `M${x0},${y0} A${R},${R} 0 ${large} 1 ${x1},${y1} L${cx + inner * Math.cos(a1)},${cy + inner * Math.sin(a1)} A${inner},${inner} 0 ${large} 0 ${cx + inner * Math.cos(a0)},${cy + inner * Math.sin(a0)} Z`
        a0 = a1
        const glyph = id === 'fx-glyph' ? `<text x="${cx + R * 0.79 * Math.cos(a0 - sweep / 2)}" y="${cy + R * 0.79 * Math.sin(a0 - sweep / 2)}" text-anchor="middle" fill="#fff" font-family="monospace" font-size="11" font-weight="700">01&lt;&gt;</text>` : ''
        const spark = id === 'fx-sparks' ? `<circle cx="${x1}" cy="${y1}" r="3" fill="#fbbf24" style="animation:pulse 1s infinite"/>` : ''
        if (DESIGN === 'Square' && id === 'ring') {
          // Square ring: dash segments along a rounded-square perimeter
          // (pathLength=100, so dash = share), not a circle in disguise.
          const cum = weights.slice(0, i).reduce((acc, x) => acc + x, 0) / wTotal * 100
          const sharePct = (weights[i] / wTotal) * 100
          const half = Math.max(8, R - (R - inner) / 2)
          const sq = `M${cx},${cy - half} H${cx + half} V${cy + half} H${cx - half} V${cy - half} Z`
          return `<path class="pop datum" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${v}" style="animation-delay:${Math.min(i * 70, 560)}ms" d="${sq}" pathLength="100" fill="none" stroke="${colorFor(i)}" stroke-width="${Math.max(4, R - inner)}" stroke-dasharray="${sharePct} ${100 - sharePct}" stroke-dashoffset="${-cum}"><title>${esc(labels[i] ?? '')}: ${fmtSeries(d.series[0]?.name, v)}</title></path>`
        }
        if (sweep <= 0) return ''
        const mid = a0 - sweep / 2
        // Exploded/Pattern/Labels were plain solid pie in the SVG
        // fallback (only the bklit island separated/hatched slices):
        // offset along the slice mid-angle, hatch fill, and a slice
        // label on slices wide enough to carry one.
        const explode = DESIGN === 'Exploded' ? ` transform="translate(${(Math.cos(mid) * 7).toFixed(1)} ${(Math.sin(mid) * 7).toFixed(1)})"` : ''
        const fill = DESIGN === 'Pattern' ? `url(#${GRAD}pie-pat-${i})` : colorFor(i)
        const shareTxt = (d.seriesShareOmitted?.[0] || isShareOmittedSeries(d.series[0]?.name, FORMATS[d.series[0]?.name ?? '']))
          ? '' : donutShareText(v, vals, d.totals?.[0])
        const sliceLabel = DESIGN === 'Labels' && sweep > 0.35
          ? `<text x="${(cx + (inner ? (R + inner) / 2 : R * 0.62) * Math.cos(mid)).toFixed(1)}" y="${(cy + (inner ? (R + inner) / 2 : R * 0.62) * Math.sin(mid) + 3.5).toFixed(1)}" text-anchor="middle" fill="#fff" font-size="10" font-weight="700" style="paint-order:stroke;stroke:rgba(0,0,0,.35);stroke-width:2.5px"><title>${esc(labels[i] ?? '')}: ${fmtSeries(d.series[0]?.name, v)}${shareTxt ? ` · ${shareTxt}` : ''}</title>${esc(shareTxt)}</text>`
          : ''
        return `<path class="pop datum" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${v}" data-mid="${mid.toFixed(4)}"${explode} style="animation-delay:${Math.min(i * 70, 560)}ms${DESIGN === 'Glow' ? ';filter:drop-shadow(0 0 6px rgba(17,141,255,.65))' : ''}" d="${dPath}" fill="${fill}" fill-rule="evenodd" stroke="#fff" stroke-width="2"><title>${esc(labels[i] ?? '')}: ${fmtSeries(d.series[0]?.name, v)}${shareTxt ? ` · ${shareTxt}` : ''}</title></path>${glyph}${spark}${sliceLabel}`
      }).join('')
      // Counting centre (catalog behaviour): total at rest, hovered slice
      // value + category while hovering — AnimatedVisual animates the
      // number between the two (data-value = total). A solid pie has no
      // hole, so its centre shows only on hover (opacity via effect).
      {
        // Centre counts the engine grand total when known: grouped
        // distinct counts sum past it (826 slices, 640 invoices) and
        // the centre disagreed with the KPI/map header beside it.
        // A non-additive measure with no engine total has no centre
        // total to count: summing YoY % slices read +25% for a
        // +12.5% measure. The centre reads — until a total lands.
        const centreTotal = d.totals?.[0]
          ?? ((d.seriesNonAdditive?.[0] || isNonAdditiveSeries(d.series[0]?.name, FORMATS[d.series[0]?.name ?? ''])) ? null : total)
        const centerText = centreTotal === null ? '—' : fmtSeries(d.series[0]?.name, centreTotal)
        const hole = inner || R * 0.62
        // Font sized for the widest centre reading (total, any slice,
        // and the 999.9K frame before 1.0M), not just the total:
        // hover/intermediate text overflowed the hole at total size.
        const widest = Math.max(centerText.length,
          ...vals.map((v) => fmtSeries(d.series[0]?.name, v).length), 6)
        const centerFs = Math.max(7, Math.min(17, (hole * 2 - 8) / Math.max(1, widest * 0.62)))
        const label = d.series[0]?.name ?? 'Total'
        s += `<text class="pie-center" data-value="${centreTotal ?? ''}" data-format="${esc(fmtStringFor(d.series[0]?.name, centreTotal ?? 0))}" data-label="${esc(label)}" x="${cx}" y="${cy + centerFs * 0.36 - 6}" text-anchor="middle" font-size="${centerFs.toFixed(1)}" ${inner ? '' : 'opacity="0" style="paint-order:stroke;stroke:#fff;stroke-width:4px"'}>${inner ? `<title>${esc(centerText)}</title>${esc(centerText)}` : ''}</text>`
          + `<text class="pie-center-label" data-hole="${hole.toFixed(1)}" x="${cx}" y="${cy + centerFs * 0.36 + 9}" text-anchor="middle" font-size="${Math.max(7, Math.min(10, (hole * 1.8) / Math.max(1, label.length * 0.58))).toFixed(1)}" ${inner ? '' : 'opacity="0" style="paint-order:stroke;stroke:#fff;stroke-width:3px"'}>${inner ? esc(fitText(label, hole * 1.85, Math.max(7, Math.min(10, (hole * 1.8) / Math.max(1, label.length * 0.58))))) : ''}</text>`
      }
      if (sideLegend) {
        const lx = cx + R + 14
        // Legend rows compress toward 12px before dropping entries;
        // the fixed 16px row also put the "+N more" line itself past
        // the card bottom on short cards.
        const legendAvail = h - top - 8
        const legendFit = tableRows(labels.length, legendAvail, 14,
          labels.length * 11 <= legendAvail ? 11 : labels.length * 8.5 <= legendAvail ? 8.5 : labels.length * 7 <= legendAvail ? 7 : 6)
        const shown = legendFit.shown
        const legendRh = Math.min(16, legendFit.rowHeight)
        const sideTexts = labels.slice(0, shown).map((lab, i) => {
          const share = (d.seriesShareOmitted?.[0] || isShareOmittedSeries(d.series[0]?.name, FORMATS[d.series[0]?.name ?? '']))
            ? '' : donutShareText(vals[i], vals, d.totals?.[0])
          const pct = share ? ` · ${share}` : ''
          return `${String(lab)} ${fmtSeries(d.series[0]?.name, vals[i])}${pct}`
        })
        const sideAvail = Math.max(10, w - lx - 20)
        const sideFs = Math.max(legendRh >= 11 ? 8 : 5.5, Math.min(10, legendRh - 1.5, sideAvail / Math.max(1, Math.max(...sideTexts.map((t) => t.length), 1) * 0.58)))
        s += labels.slice(0, shown).map((lab, i) => {
          const y = top + 12 + i * legendRh
          const text = sideTexts[i]
          // Category whole beats value/share: when even 8px cannot fit
          // the full entry, drop the suffix (still in the <title>)
          // instead of ellipsising the category name itself.
          const shownText = text.length * sideFs * 0.58 <= sideAvail ? text
            : String(lab).length * sideFs * 0.58 <= sideAvail ? String(lab) : text
          const marker = Math.min(9, Math.max(4, legendRh - 1.5))
          return `<g data-legend-index="${src(i)}" data-legend-label="${esc(String(lab))}" style="cursor:pointer"><rect x="${lx - 2}" y="${y - legendRh + 2}" width="${Math.max(10, w - lx - 8)}" height="${legendRh}" fill="transparent"/><rect x="${lx}" y="${y - marker + 1}" width="${marker}" height="${marker}" rx="2" fill="${colorFor(i)}"/><text x="${lx + 13}" y="${y}" class="l" style="font-size:${sideFs.toFixed(1)}px"><title>${esc(text)}</title>${esc(fitText(shownText, sideAvail, sideFs))}</text></g>`
        }).join('') + (labels.length > shown ? `<text x="${lx}" y="${Math.min(h - 4, top + 12 + shown * legendRh)}" class="l">+${labels.length - shown} more</text>` : '')
      } else {
        s += legend(labels, vals, w, h, d.series[0]?.name, true, undefined, { shownCount: labels.length, indices: labels.map((_, i) => src(i)), shareTotal: d.totals?.[0] ?? undefined })
      }
      return s
    }
    case 'sunburst': {
      // Cross-tab: inner ring = first dimension, outer ring = second
      // dimension within it. One dimension: total centre + category ring.
      const ct = crossTab(d)
      const legendRows = legendLayout(ct ? ct.rows : labels, w, h).rows
      const legendH = legendRows * 15 + 10
      const R = Math.max(12, Math.min(w, h - top - legendH) / 2 - 10)
      const cy = top + (h - top - legendH) / 2
      const arc = (r0: number, r1: number, a0: number, a1: number) => {
        const large = a1 - a0 > Math.PI ? 1 : 0
        return `M${cx + r1 * Math.cos(a0)},${cy + r1 * Math.sin(a0)} A${r1},${r1} 0 ${large} 1 ${cx + r1 * Math.cos(a1)},${cy + r1 * Math.sin(a1)} L${cx + r0 * Math.cos(a1)},${cy + r0 * Math.sin(a1)} A${r0},${r0} 0 ${large} 0 ${cx + r0 * Math.cos(a0)},${cy + r0 * Math.sin(a0)} Z`
      }
      if (!ct) {
        const weights = magTotal > 0 ? mag : vals.map(() => 1)
        const wTotal = weights.reduce((x, y) => x + y, 0) || 1
        const order = vals.map((_, i) => i).sort((a, b) => weights[b] - weights[a] || a - b)
        let a0 = -Math.PI / 2
        const s = order.map((i, pos) => {
          const sweep = (weights[i] / wTotal) * Math.PI * 2
          const path = arc(R * 0.42, R, a0, a0 + sweep)
          a0 += sweep
          const share = (d.seriesShareOmitted?.[0] || isShareOmittedSeries(d.series[0]?.name, FORMATS[d.series[0]?.name ?? '']))
            ? '' : ` · ${((weights[i] / wTotal) * 100).toFixed(1)}%`
          return `<path class="pop datum" data-index="${pos}" data-pos="${pos}" data-src-index="${src(i)}" data-value="${vals[i]}" style="animation-delay:${pos * 60}ms" d="${path}" fill="url(#${GRAD}${pos % 10})" stroke="#fff" stroke-width="2"><title>${esc(String(labels[i] ?? ''))}: ${fmtSeries(d.series[0]?.name, vals[i])}${share}</title></path>`
        }).join('')
        const centreTotal = d.totals?.[0]
          ?? ((d.seriesNonAdditive?.[0] || isNonAdditiveSeries(d.series[0]?.name, FORMATS[d.series[0]?.name ?? ''])) ? null : total)
        return s
          + `<text x="${cx}" y="${cy - 2}" text-anchor="middle" class="pie-center" data-value="${centreTotal ?? ''}" data-format="${esc(fmtStringFor(d.series[0]?.name, centreTotal ?? 0))}" data-label="${esc(d.series[0]?.name ?? 'Total')}" font-size="15">${centreTotal === null ? '—' : fmtSeries(d.series[0]?.name, centreTotal)}</text><text x="${cx}" y="${cy + 14}" text-anchor="middle" class="pie-center-label">${esc(fitText(d.series[0]?.name ?? 'Total', R * 0.72, 10))}</text>`
          + legend(order.map((i) => labels[i]), order.map((i) => vals[i]), w, h, d.series[0]?.name, true, undefined, { indices: order.map((i) => src(i)) })
      }
      const weights = new Map([...ct.cells].map(([k, v]) => [k, Math.abs(v)]))
      const wTotal = [...weights.values()].reduce((x, y) => x + y, 0) || 1
      const rowWeight = (r: string) => ct.cols.reduce((acc, c) => acc + (weights.get(cellKey(r, c)) ?? 0), 0)
      const oneRing = DESIGN === 'One Ring'
      let a0 = -Math.PI / 2
      let pos = 0
      const s = ct.rows.map((r, ri) => {
        const rSweep = (rowWeight(r) / wTotal) * Math.PI * 2
        const inner = oneRing ? '' :
          `<path class="pop datum" data-index="-1" data-pos="${pos++}" data-value="${ct.rowTotals.get(r) ?? 0}" d="${arc(R * 0.3, R * 0.58, a0, a0 + rSweep)}" fill="${PAL[ri % 10]}" stroke="#fff" stroke-width="2"><title>${esc(ct.rowName)}: ${esc(r)} · ${esc(ct.valueName)}: ${fmtSeries(ct.valueName, ct.rowTotals.get(r) ?? 0)} · ${((rowWeight(r) / wTotal) * 100).toFixed(1)}%</title></path>`
        let la = a0
        const leaves = ct.cols
          .filter((c) => ct.cells.has(cellKey(r, c)))
          .sort((x, y) => (weights.get(cellKey(r, y)) ?? 0) - (weights.get(cellKey(r, x)) ?? 0))
          .map((c) => {
            const v = ct.cells.get(cellKey(r, c)) ?? 0
            const sweep = ((weights.get(cellKey(r, c)) ?? 0) / wTotal) * Math.PI * 2
            const path = arc(oneRing ? R * 0.42 : R * 0.6, R, la, la + sweep)
            la += sweep
            const seen = ct.cellRows.get(cellKey(r, c))
            return `<path class="pop datum" data-index="${pos}" data-pos="${pos}" data-src-index="${seen && seen.count === 1 ? seen.first : -1}" data-value="${v}" style="animation-delay:${pos++ * 40}ms" d="${path}" fill="url(#${GRAD}${ri % 10})" opacity="${0.55 + 0.45 * Math.min(1, Math.abs(v) / Math.max(...ct.cells.values(), 1e-9))}" stroke="#fff" stroke-width="1.5"><title>${esc(r)} · ${esc(c)}: ${fmtSeries(ct.valueName, v)} · ${(((weights.get(cellKey(r, c)) ?? 0) / wTotal) * 100).toFixed(1)}%</title></path>`
          }).join('')
        a0 += rSweep
        return inner + leaves
      }).join('')
      return s
        + `<text x="${cx}" y="${cy - 2}" text-anchor="middle" class="pie-center" data-value="${ct.total}" data-format="${esc(fmtStringFor(ct.valueName, ct.total))}" data-label="${esc(ct.rowName)} · ${esc(ct.colName)}" font-size="14">${fmtSeries(ct.valueName, ct.total)}</text><text x="${cx}" y="${cy + 13}" text-anchor="middle" class="pie-center-label">${esc(fitText(`${ct.rowName} · ${ct.colName}`, R * 0.56, 9))}</text>`
        + legend(ct.rows, ct.rows.map((r) => ct.rowTotals.get(r) ?? 0), w, h, ct.valueName, true, undefined, { indices: ct.rows.map((r) => ct.cols.map((c) => ct.cellRows.get(cellKey(r, c))?.first).find((f) => f !== undefined) ?? -1) })
    }
    case 'gauge': {
      // One reading for island, SVG and a11y (lib/gauge): wells shape
      // reads Value/Min/Max/Target by name, category shape reads the
      // total. The SVG used to draw the first category row while the
      // island centre showed the total.
      const g = gaugeReading(d.series, labels.length, d.totals, {
        roles: d.seriesRoles,
        nonAdditive: d.seriesNonAdditive
          ?? isNonAdditiveSeries(d.series[0]?.name, FORMATS[d.series[0]?.name ?? '']),
      })
      if (!g) return ''
      return gauge(g.value, g.max, cx, cy, R, variant ?? DESIGN ?? 'Needle', g.label, g.min, top, h)
    }
    case 'funnel': {
      // Date stages keep chronological order (renderAnimated already
      // sorted them); categorical stages read largest-first. Hover uses
      // the same order — it used to hover time order over value order.
      const timeStages = labels.length > 1 && labels.every((l) => timeKey(String(l)) !== null)
      const stages = vals.map((v, i) => ({ v, lab: labels[i], i }))
      if (!timeStages && !preserveOrder) stages.sort((a, b) => Math.abs(b.v) - Math.abs(a.v) || a.i - b.i)
      const shownStages = stages.slice(0, fitRows(18))
      const fh = (h - top - 30) / Math.max(shownStages.length, 1)
      const first = Math.abs(shownStages[0]?.v ?? 0) || 1
      const widthOf = (v: number) => Math.max(4, (w * 0.72 * Math.abs(v)) / max)
      const body = shownStages.map(({ v, lab, i }, pos) => {
        const fw = widthOf(v)
        const y = top + 8 + pos * fh
        const fill = colorFor(pos)
        const ofFirst = `${((Math.abs(v) / first) * 100).toFixed(0)}% of first`
        const ofTotal = magTotal > 0 ? `${((Math.abs(v) / magTotal) * 100).toFixed(1)}% of total` : ''
        const title = `<title>${esc(String(lab))}: ${fmtSeries(d.series[0]?.name, v)} · ${ofFirst}${ofTotal ? ` · ${ofTotal}` : ''}</title>`
        const shape = DESIGN === 'Trapezoid'
          ? `<polygon class="fade datum" data-index="${pos}" data-pos="${pos}" data-src-index="${src(i)}" data-value="${v}" style="animation-delay:${pos * 80}ms" points="${cx - fw / 2},${y} ${cx + fw / 2},${y} ${cx + widthOf(shownStages[pos + 1]?.v ?? v * 0.7) / 2},${y + Math.max(3, fh - 4)} ${cx - widthOf(shownStages[pos + 1]?.v ?? v * 0.7) / 2},${y + Math.max(3, fh - 4)}" fill="${fill}">${title}</polygon>`
          : `<rect class="fade datum" data-index="${pos}" data-pos="${pos}" data-src-index="${src(i)}" data-value="${v}" style="animation-delay:${pos * 80}ms" x="${cx - fw / 2}" y="${y}" width="${fw}" height="${Math.max(3, fh - 4)}" rx="${DESIGN === 'Sharp' ? 0 : 8}" fill="${DESIGN === 'Outline' ? 'none' : fill}" ${DESIGN === 'Outline' ? `stroke="${fill}" stroke-width="2"` : ''}>${title}</rect>`
        const text = `${String(lab)} · ${compact(v)} · ${ofFirst}`
        const textW = text.length * 6.4
        // Narrow stage: label moves outside the bar instead of vanishing
        // or overflowing it; duplicate labels stay distinct via data-pos.
        const label = fw >= textW + 10
          ? `<text x="${cx}" y="${y + fh / 2 + 3}" text-anchor="middle" fill="${DESIGN === 'Outline' ? fill : '#fff'}" font-size="11" font-weight="700"><title>${esc(text)}</title>${esc(fitText(text, fw - 8, 11))}</text>`
          : cx + fw / 2 + 8 + Math.min(textW, w * 0.4) <= w - 6
            ? `<text x="${cx + fw / 2 + 8}" y="${y + fh / 2 + 3}" font-size="11" font-weight="700" class="l"><title>${esc(text)}</title>${esc(fitText(text, w - cx - fw / 2 - 14, 11))}</text>`
            : `<text x="${cx - fw / 2 - 8}" y="${y + fh / 2 + 3}" text-anchor="end" font-size="11" font-weight="700" class="l"><title>${esc(text)}</title>${esc(fitText(text, cx - fw / 2 - 14, 11))}</text>`
        return shape + label
      }).join('')
      return body
        + `<text x="12" y="${h - 6}" class="l">${esc(fitText('Segment % = of first stage · share % = of total', w - 110, 10))}</text>`
        + (vals.length > shownStages.length ? `<text x="${w - 12}" y="${h - 6}" text-anchor="end" class="l">+${vals.length - shownStages.length} more</text>` : '')
    }
    case 'waterfall': {
      // Delta bars float from the running total, connectors join them,
      // and a final Total bar closes the walk (a saved "Total" category
      // is that bar, never double-counted as another delta).
      const totalAt = labels.findIndex((l) => /^total$/i.test(String(l).trim()))
      const deltaIdx = vals.map((_, i) => i).filter((i) => i !== totalAt)
      const deltas = deltaIdx.map((i) => vals[i])
      const deltaLabels = deltaIdx.map((i) => labels[i])
      const finalTotal = totalAt >= 0 ? vals[totalAt] : deltas.reduce((x, y) => x + y, 0)
      const cum = deltas.map((_, i) => deltas.slice(0, i + 1).reduce((x, y) => x + y, 0))
      const wlo = Math.min(0, ...cum, finalTotal), whi = Math.max(0, ...cum, finalTotal) || 1
      const slots = deltas.length + 1
      const a = axes(w, h, top, whi, [...deltaLabels, 'Total'], wlo, true, d.series[0]?.name)
      const bw = Math.max(2, (a.pw / slots) * 0.58)
      const slotX = (i: number) => a.L + (a.pw * (i + 0.5)) / slots - bw / 2
      let run = 0
      const bars = deltas.map((v, i) => {
        const y1 = a.y(run + v), y0 = a.y(run)
        const connector = i > 0
          ? `<line x1="${slotX(i - 1) + bw}" y1="${a.y(run)}" x2="${slotX(i)}" y2="${a.y(run)}" stroke="#94a3b8" stroke-dasharray="3 3"/>` : ''
        run += v
        return `${connector}<rect class="bar datum" data-index="${i}" data-pos="${i}" data-src-index="${src(deltaIdx[i])}" data-value="${v}" style="animation-delay:${i * 50}ms" x="${slotX(i)}" y="${Math.min(y0, y1)}" width="${bw}" height="${Math.max(2, Math.abs(y1 - y0))}" rx="3" fill="${v >= 0 ? PAL[6] : '#e5484d'}"><title>${esc(String(deltaLabels[i] ?? ''))}: ${v > 0 ? '+' : ''}${fmtSeries(d.series[0]?.name, v)} · running ${fmtSeries(d.series[0]?.name, run)}</title></rect><text class="bar-label" data-index="${i}" data-pos="${i}" data-src-index="${src(deltaIdx[i])}" data-value="${v}" data-format="${esc(fmtStringFor(d.series[0]?.name, v))}" x="${slotX(i) + bw / 2}" y="${Math.min(y0, y1) - 4}" text-anchor="middle">${esc(fmtSeries(d.series[0]?.name, v))}</text>`
      }).join('')
      const ty0 = a.y(0), ty1 = a.y(finalTotal)
      const totalBar = `<line x1="${slotX(deltas.length - 1) + bw}" y1="${a.y(run)}" x2="${slotX(deltas.length)}" y2="${a.y(run)}" stroke="#94a3b8" stroke-dasharray="3 3"/><rect class="bar datum" data-index="${deltas.length}" data-pos="${deltas.length}" data-src-index="${totalAt >= 0 ? src(totalAt) : -1}" data-value="${finalTotal}" style="animation-delay:${deltas.length * 50}ms" x="${slotX(deltas.length)}" y="${Math.min(ty0, ty1)}" width="${bw}" height="${Math.max(2, Math.abs(ty1 - ty0))}" rx="3" fill="#173f5f"><title>Total: ${fmtSeries(d.series[0]?.name, finalTotal)}</title></rect><text class="bar-label" data-index="${deltas.length}" data-pos="${deltas.length}" data-src-index="${totalAt >= 0 ? src(totalAt) : -1}" data-value="${finalTotal}" data-format="${esc(fmtStringFor(d.series[0]?.name, finalTotal))}" x="${slotX(deltas.length) + bw / 2}" y="${Math.min(ty0, ty1) - 4}" text-anchor="middle">${esc(fmtSeries(d.series[0]?.name, finalTotal))}</text>`
      return a.s + bars + (deltas.length ? totalBar : '')
    }
    case 'scatter': case 'fx-glow': {
      // Pure x/y: first measure on x, second on y, third as bubble size.
      const { a, points, xlo, xhi } = scatterLayout(d, w, h, top)
      const xName = vals2.length ? d.series[0]?.name : (d.headers?.[0] ?? 'Index')
      const yName = vals2.length ? d.series[1]?.name : d.series[0]?.name
      const placed: { x: number; y: number; w: number }[] = []
      const pointLabels = points.map((pt, i) => {
        if (!labels[i]) return ''
        const text = fitText(String(labels[i]), 92, 9)
        const tw = text.length * 5.2
        const lx = Math.min(Math.max(pt.x + pt.r + 3, a.L), w - 14 - tw), ly = Math.max(top + 22, pt.y - 8)
        if (placed.some((q) => Math.abs(q.y - ly) < 11 && lx < q.x + q.w + 4 && q.x < lx + tw + 4)) return ''
        placed.push({ x: lx, y: ly, w: tw })
        return `<text x="${lx}" y="${ly}" font-size="9" fill="#475569"><title>${esc(String(labels[i]))}</title>${esc(text)}</text>`
      }).join('')
      const xTicks = Array.from({ length: 5 }, (_, i) => {
        const v = xlo + ((xhi - xlo) * i) / 4
        const x = a.L + (a.pw * i) / 4
        const tick = fmtAxisSeries(xName, Math.max(Math.abs(xlo), Math.abs(xhi)))(v)
        return `<line x1="${x}" y1="${a.T}" x2="${x}" y2="${a.T + a.ph}" stroke="rgba(23,63,95,.07)"/><text x="${Math.min(Math.max(x, 4), w - 4)}" y="${h - 7}" text-anchor="${i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}" class="l"><title>${esc(tick)}</title>${esc(fitText(tick, a.pw / 4, 10))}</text>`
      }).join('')
      const axisNames = `<text x="${a.L}" y="${top + 8}" class="l">${esc(fitText(yName ?? '', w * 0.45, 10))}</text><text x="${w - 12}" y="${top + 8}" text-anchor="end" class="l">${esc(fitText(xName ?? '', w * 0.45, 10))}</text>`
      return axisNames + a.s + xTicks + points.map((pt, i) => {
        const glow = id === 'fx-glow' ? `<circle cx="${pt.x}" cy="${pt.y}" r="${Math.max(8, Math.min(26, Math.min(w, h) / 8))}" fill="#f59e0b" opacity=".28" style="animation:pulse 1.6s infinite"/>` : ''
        const size = d.series[2] ? ` · ${esc(d.series[2].name)}: ${fmtSeries(d.series[2].name, d.series[2].values[i] ?? 0)}` : ''
        return `${glow}<circle class="pop datum" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${pt.yv}" style="animation-delay:${i * 40}ms" cx="${pt.x}" cy="${pt.y}" r="${pt.r}" fill="${PAL[i % 10]}" opacity=".85"><title>${esc(String(labels[i] ?? ''))} · ${esc(xName ?? 'X')}: ${fmtSeries(xName, pt.xv)} · ${esc(yName ?? 'Y')}: ${fmtSeries(yName, pt.yv)}${size}</title></circle>`
      }).join('') + pointLabels
    }
    case 'radar': {
      const n = Math.min(vals.length, 12)
      // Leave room for axis labels inside the card on every side.
      const R = Math.max(12, Math.min(w / 2 - 38, (h - top) / 2 - 24))
      const ring = (f: number) => Array.from({ length: n }, (_, i) => {
        const ang = (i / n) * Math.PI * 2 - Math.PI / 2
        return `${cx + R * f * Math.cos(ang)},${cy + R * f * Math.sin(ang)}`
      }).join(' ')
      const shape = vals.slice(0, n).map((v, i) => {
        const ang = (i / n) * Math.PI * 2 - Math.PI / 2
        return `${cx + R * (Math.abs(v) / max) * Math.cos(ang)},${cy + R * (Math.abs(v) / max) * Math.sin(ang)}`
      }).join(' ')
      const filled = DESIGN !== 'Outline' && DESIGN !== 'Dots'
      return [0.25, 0.5, 0.75, 1].map((f) => `<polygon points="${ring(f)}" fill="none" stroke="rgba(23,63,95,.15)"/>`).join('')
        + `<polygon class="fade" points="${shape}" fill="${filled ? PAL[0] : 'none'}" opacity="${filled ? '.35' : '1'}" stroke="${PAL[0]}" stroke-width="2"${DESIGN === 'Glow' ? ' style="filter:drop-shadow(0 0 6px rgba(17,141,255,.65))"' : ''}/>`
        + vals.slice(0, n).map((v, i) => {
          const ang = (i / n) * Math.PI * 2 - Math.PI / 2
          return `<circle class="pop datum" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${v}" style="animation-delay:${i * 50}ms" cx="${cx + R * (Math.abs(v) / max) * Math.cos(ang)}" cy="${cy + R * (Math.abs(v) / max) * Math.sin(ang)}" r="${DESIGN === 'Dots' ? 6 : 4}" fill="${colorFor(i)}" stroke="#fff" stroke-width="1.5"><title>${esc(String(labels[i] ?? ''))}: ${fmtSeries(d.series[0]?.name, v)}</title></circle>`
        }).join('')
        + labels.slice(0, n).map((lab, i) => {
          const ang = (i / n) * Math.PI * 2 - Math.PI / 2
          const cos = Math.cos(ang)
          const anchor = cos > 0.3 ? 'start' : cos < -0.3 ? 'end' : 'middle'
          const lx = Math.min(Math.max(cx + (R + 10) * cos, 4), w - 4)
          const ly = Math.min(Math.max(cy + (R + 10) * Math.sin(ang) + 3, top + 8), h - 4)
          const room = anchor === 'start' ? w - lx - 4 : anchor === 'end' ? lx - 4 : 72
          return `<text x="${lx}" y="${ly}" text-anchor="${anchor}" class="l"><title>${esc(String(lab))}</title>${esc(fitText(String(lab), Math.max(18, room), 10))}</text>`
        }).join('') + (vals.length > n ? `<text x="${w - 12}" y="${h - 6}" text-anchor="end" class="l">+${vals.length - n} more</text>` : '')
    }
    case 'radial': {
      return vals.slice(0, 8).map((v, i) => {
        const r = R * (1 - i * 0.11)
        const c = 2 * Math.PI * r
        return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(23,63,95,.12)" stroke-width="9"/><circle class="fade datum" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${v}" cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${colorFor(i)}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${(c * Math.abs(v)) / max} ${c}" transform="rotate(-90 ${cx} ${cy})"><title>${esc(labels[i] ?? '')}: ${fmtSeries(d.series[0]?.name, v)} · ${((Math.abs(v) / max) * 100).toFixed(0)}% of max</title></circle>`
      }).join('')
        + `<circle cx="${cx}" cy="${cy}" r="${Math.max(24, R * 0.3)}" fill="#fff" stroke="rgba(23,63,95,.14)"/>`
        + `<text x="${cx}" y="${cy - 1}" text-anchor="middle" class="pie-center" data-value="${total}" data-format="${esc(fmtStringFor(d.series[0]?.name, total))}" data-label="${esc(d.series[0]?.name ?? 'Total')}" font-size="14">${esc(fmtSeries(d.series[0]?.name, total))}</text><text x="${cx}" y="${cy + 14}" text-anchor="middle" class="pie-center-label">${esc(fitText(d.series[0]?.name ?? 'Total', R * 0.55, 10))}</text>`
        + legend(labels, vals, w, h, d.series[0]?.name, 'max', undefined, { indices: labels.map((_, i) => src(i)) })
    }
    case 'heatmap': {
      // Full matrix: two dimensions (cross-tab) or categories x measures,
      // axis labels on both sides, value in every cell that fits, signed
      // colour scale with its range. One measure: labelled tile grid.
      const { cells, rowLabels, colLabels, valueName, lx, ty } = heatmapLayout(d, w, h, top)
      const vmax = Math.max(...cells.map((c) => Math.abs(c.value)), 1e-9)
      const vmin = Math.min(...cells.map((c) => c.value), 0)
      const cellSvg = cells.map((c, i) => {
        const t = Math.abs(c.value) / vmax
        const fill = c.value < 0 ? '#e5484d' : PAL[0]
        const showValue = c.cw > 34 && c.ch > 15
        const showLabel = !rowLabels.length && c.cw > 30 && c.ch > 24
        return `<rect class="fade datum" data-index="${i}" data-pos="${i}" data-src-index="${c.index ?? -1}" data-value="${c.value}" style="animation-delay:${i * 20}ms" x="${c.x + 1.5}" y="${c.y + 1.5}" width="${Math.max(1, c.cw - 3)}" height="${Math.max(1, c.ch - 3)}" rx="4" fill="${fill}" opacity="${0.12 + t * 0.88}"><title>${esc(c.row)} · ${esc(c.col)}: ${fmtSeries(rowLabels.length && d.series.length > 1 && !crossTab(d) ? c.col : valueName, c.value)}</title></rect>`
          + (showLabel ? `<text x="${c.x + c.cw / 2}" y="${c.y + c.ch / 2 - 2}" text-anchor="middle" font-size="9" font-weight="700" fill="${t > 0.55 ? '#fff' : '#173f5f'}"><title>${esc(c.row)}</title>${esc(fitText(c.row, c.cw - 6, 9))}</text>` : '')
          + (showValue ? `<text x="${c.x + c.cw / 2}" y="${c.y + c.ch / 2 + (showLabel ? 11 : 3)}" text-anchor="middle" font-size="9" font-weight="700" fill="${t > 0.55 ? '#fff' : '#173f5f'}">${esc(fitText(fmtSeries(valueName, c.value), c.cw - 6, 9))}</text>` : '')
      }).join('')
      const colHeads = colLabels.map((c, ci) => {
        const cell = cells[ci]
        return cell ? `<text x="${cell.x + cell.cw / 2}" y="${ty - 6}" text-anchor="middle" class="l"><title>${esc(c)}</title>${esc(fitText(c, cell.cw - 4, 10))}</text>` : ''
      }).join('')
      const rowHeads = rowLabels.map((r, ri) => {
        const cell = cells[ri * Math.max(colLabels.length, 1)]
        return cell ? `<text x="${lx - 6}" y="${cell.y + cell.ch / 2 + 3}" text-anchor="end" class="l"><title>${esc(r)}</title>${esc(fitText(r, lx - 12, 10))}</text>` : ''
      }).join('')
      const scale = `<text x="12" y="${h - 7}" class="l">${esc(fitText(valueName, w * 0.4, 10))}: ${esc(fmtSeries(valueName, vmin))} – ${esc(fmtSeries(valueName, vmax))}</text>`
      return colHeads + rowHeads + cellSvg + scale
    }
    case 'choropleth': {
      // Non-geographic categories get the same honest ranked list as
      // the globe, never a tile grid that reads as a treemap and
      // invents regions. Country labels keep the tile fallback
      // (the island draws the real map when geometry loads).
      if (!detectGeo(labels.map(String)).geographic)
        return geoListSvg(labels, vals, labels.map((_, i) => src(i)), d.series[0]?.name, w, h, top,
          GEO_NOTE_MAP, d.totals?.[0])
      const cols = Math.ceil(Math.sqrt(vals.length * (w / Math.max(h - top, 1))))
      const rows = Math.ceil(vals.length / cols)
      const cw = (w - 24) / cols, ch = (h - top - 16) / rows
      // The picked design must show in the tile fallback too: Hatch
      // (and Teal/Mono) rendered byte-identical to Blue, so the
      // design pick looked dead whenever the island was unavailable.
      const tileFill = DESIGN === 'Teal' ? '#0d9488' : DESIGN === 'Mono' ? '#3f3f46' : PAL[0]
      const hatchDefs = DESIGN === 'Hatch' ? geoHatchDefs() : ''
      return hatchDefs + vals.map((v, i) => {
        const x = 12 + (i % cols) * cw, y = top + 8 + Math.floor(i / cols) * ch
        const t = Math.abs(v) / max
        // Plain name, never the raw code: an IRQ/AZE tile read as a
        // broken first render before the map arrived.
        const lab = countryName(String(labels[i] ?? '')) ?? String(labels[i] ?? '')
        // Narrow tiles: one line, font shrunk below the usual 8px
        // floor and truncated to the tile — a fixed 8px floor let
        // "Indonesia" print across the neighbouring tiles, and two
        // lines in a short tile overlapped the row below.
        const maxLines = ch < 30 ? 1 : 2
        const lines = wrapGeoNote(lab, cw - 8, 10).slice(0, maxLines)
          .map((line) => fitText(line, Math.max(10, cw - 8),
            Math.max(5, Math.min(10, (cw - 8) / Math.max(line.length * 0.58, 1)))))
        const fs = Math.max(5, Math.min(10, ch * 0.42,
          ...lines.map((line) => (cw - 8) / Math.max(line.length * 0.58, 1))))
        const hatchRect = DESIGN === 'Hatch'
          ? `<rect data-hatch="1" x="${x + 2}" y="${y + 2}" width="${Math.max(1, cw - 4)}" height="${Math.max(1, ch - 4)}" rx="6" fill="url(#${GRAD}geo-hatch)" pointer-events="none"/>` : ''
        return `<rect class="fade datum" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${v}" style="animation-delay:${i * 30}ms" x="${x + 2}" y="${y + 2}" width="${Math.max(1, cw - 4)}" height="${Math.max(1, ch - 4)}" rx="6" fill="${tileFill}" opacity="${0.15 + t * 0.85}"><title>${esc(labels[i] ?? '')}: ${fmtSeries(d.series[0]?.name, v)}</title></rect>${hatchRect}<text x="${x + cw / 2}" y="${y + ch / 2 + 3 - (lines.length - 1) * fs * 0.6}" text-anchor="middle" font-size="${fs}" font-weight="700" fill="${t > 0.55 ? '#fff' : '#173f5f'}" style="paint-order:stroke;stroke:${t > 0.55 ? 'rgba(23,63,95,.45)' : '#fff'};stroke-width:2.5px"><title>${esc(lab)}</title>${lines.map((line, li) => `<tspan x="${x + cw / 2}" dy="${li ? fs * 1.2 : 0}">${esc(line)}</tspan>`).join('')}</text>`
      }).join('')
    }
    case 'boxplot': {
      const st = boxStats(vals)
      const a = axes(w, h, top, hi || 1, [], lo)
      const Y = a.y
      const bw = Math.min(120, a.pw * 0.4), x = cx - bw / 2
      return a.s + `<line x1="${cx}" y1="${Y(st.min)}" x2="${cx}" y2="${Y(st.max)}" stroke="${PAL[0]}" stroke-width="2"/>
<rect class="fade datum" data-index="0" data-value="${st.median}" x="${x}" y="${Y(st.q3)}" width="${bw}" height="${Math.max(3, Y(st.q1) - Y(st.q3))}" fill="${PAL[0]}" opacity=".3" stroke="${PAL[0]}"><title>Q1 ${compact(st.q1)} · median ${compact(st.median)} · Q3 ${compact(st.q3)}</title></rect>
<line x1="${x}" y1="${Y(st.median)}" x2="${x + bw}" y2="${Y(st.median)}" stroke="${PAL[2]}" stroke-width="3"/>
<text x="${cx}" y="${h - 7}" text-anchor="middle" class="l">min ${compact(st.min)} · Q1 ${compact(st.q1)} · median ${compact(st.median)} · Q3 ${compact(st.q3)} · max ${compact(st.max)}</text>`
    }
    case 'candlestick': {
      // Real OHLC when four measures exist (named Open/High/Low/Close in
      // any order, else first four columns O/H/L/C). One measure derives
      // open from the previous close — labelled as derived in the title.
      // Categories always sit at sequential positions: non-date labels
      // (Maritime, Mayonnaise, Juneau) never stack on a parsed month.
      const named = ['open', 'high', 'low', 'close'].map((k) =>
        d.series.find((sr) => new RegExp(`^${k}$`, 'i').test(sr.name.trim())))
      const ohlc = named.every(Boolean) ? named as typeof d.series
        : d.series.length >= 4 ? d.series.slice(0, 4) : null
      const closeVals = ohlc ? ohlc[3].values : vals
      const allOhlc = ohlc ? ohlc.flatMap((sr) => sr.values) : vals
      const clo = Math.min(...allOhlc), chi = Math.max(...allOhlc)
      const pad = (chi - clo || 1) * 0.04
      const a = axes(w, h, top, chi + pad, labels, clo - pad, true, ohlc?.[3].name ?? d.series[0]?.name)
      const bw = Math.max(2, (a.pw / Math.max(closeVals.length, 1)) * 0.5)
      const Y = a.y
      return a.s + closeVals.map((close, i) => {
        const open = ohlc ? ohlc[0].values[i] ?? close : i ? vals[i - 1] : close
        const high = ohlc ? Math.max(ohlc[1].values[i] ?? close, open, close) : Math.max(open, close) + pad
        const low = ohlc ? Math.min(ohlc[2].values[i] ?? close, open, close) : Math.min(open, close) - pad
        const x = a.L + (a.pw * (i + 0.5)) / Math.max(closeVals.length, 1)
        const up = close >= open
        const color = up ? PAL[6] : '#e5484d'
        const title = ohlc
          ? `${esc(String(labels[i] ?? ''))} · Open ${fmtSeries(ohlc[0].name, open)} · High ${fmtSeries(ohlc[1].name, high)} · Low ${fmtSeries(ohlc[2].name, low)} · Close ${fmtSeries(ohlc[3].name, close)}`
          : `${esc(String(labels[i] ?? ''))}: ${fmtSeries(d.series[0]?.name, close)} (open derived from previous close)`
        const wick = DESIGN === 'Minimal' ? '' : `<line x1="${x}" y1="${Y(high)}" x2="${x}" y2="${Y(low)}" stroke="${color}"/>`
        return `${wick}<rect class="fade datum" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${close}" style="animation-delay:${i * 40}ms${DESIGN === 'Glow' ? ';filter:drop-shadow(0 0 5px rgba(17,141,255,.65))' : ''}" x="${x - bw / 2}" y="${Y(Math.max(open, close))}" width="${bw}" height="${Math.max(2, Math.abs(Y(open) - Y(close)))}" fill="${DESIGN === 'Hollow' ? 'none' : color}" stroke="${color}"><title>${title}</title></rect>`
      }).join('')
    }
    case 'gantt': {
      // Start..end on a real domain (dates arrive as large numbers: the
      // domain is min..max of both columns, never 0..max). One measure:
      // value-length bars from zero.
      const shown = Math.min(vals.length, fitRows(16))
      const hasEnd = vals2.length > 0
      const starts = vals.slice(0, shown)
      const ends = hasEnd ? vals2.slice(0, shown) : vals.slice(0, shown)
      const dlo = hasEnd ? Math.min(...starts, ...ends) : Math.min(0, ...vals)
      const dhi = hasEnd ? Math.max(...starts, ...ends) : Math.max(0, ...vals)
      const span = dhi - dlo || 1
      const rh = (h - top - 16) / Math.max(shown, 1)
      const lx = Math.min(110, w * 0.3), tw = Math.max(20, w - lx - 20)
      const X = (v: number) => lx + (tw * (v - dlo)) / span
      const grid = Array.from({ length: 5 }, (_, i) => {
        const v = dlo + (span * i) / 4
        return `<line x1="${X(v)}" y1="${top + 8}" x2="${X(v)}" y2="${top + 8 + shown * rh}" stroke="rgba(23,63,95,.1)"/><text x="${X(v)}" y="${h - 4}" text-anchor="middle" class="l">${esc(compact(v))}</text>`
      }).join('')
      return grid + starts.map((v, i) => {
        const from = hasEnd ? Math.min(v, ends[i]) : Math.min(0, v)
        const to = hasEnd ? Math.max(v, ends[i]) : Math.max(0, v)
        const x = X(from)
        const bw = Math.max(4, X(to) - x)
        const title = hasEnd
          ? `${esc(String(labels[i] ?? ''))} · ${esc(d.series[0]?.name ?? 'Start')}: ${fmtSeries(d.series[0]?.name, v)} · ${esc(d.series[1]?.name ?? 'End')}: ${fmtSeries(d.series[1]?.name, ends[i])} · ${compact(Math.abs(ends[i] - v))}`
          : `${esc(String(labels[i] ?? ''))}: ${fmtSeries(d.series[0]?.name, v)}`
        return `<text x="${lx - 6}" y="${top + 8 + i * rh + rh / 2 + 3}" text-anchor="end" class="l"><title>${esc(String(labels[i] ?? ''))}</title>${esc(fitText(String(labels[i] ?? ''), lx - 12, 10))}</text><rect class="fade datum" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${v}" style="animation-delay:${i * 60}ms" x="${x}" y="${top + 8 + i * rh + 2}" width="${bw}" height="${Math.max(3, rh - 6)}" rx="5" fill="${PAL[i % 10]}"><title>${title}</title></rect>`
      }).join('') + moreNote(shown)
    }
    case 'sankey': {
      // Cross-tab: flows first dimension -> second dimension, node heights
      // are the dimension totals. One dimension: Total -> categories.
      const ct = crossTab(d)
      const flows: { from: string; to: string; value: number; weight: number; index: number | null }[] = ct
        ? ct.rows.flatMap((r) => ct.cols
            .filter((c) => ct.cells.has(cellKey(r, c)))
            .map((c) => ({ from: r, to: c, value: ct.cells.get(cellKey(r, c)) ?? 0, weight: Math.abs(ct.cells.get(cellKey(r, c)) ?? 0),
              index: ct.cellRows.get(cellKey(r, c))?.count === 1 ? ct.cellRows.get(cellKey(r, c))!.first : null })))
        : vals.map((v, i) => ({ from: 'Total', to: String(labels[i] ?? ''), value: v, weight: Math.abs(v), index: src(i) }))
      const valueName = ct?.valueName ?? d.series[0]?.name
      const wTotal = flows.reduce((acc, f) => acc + f.weight, 0) || 1
      const leftNodes = [...new Set(flows.map((f) => f.from))]
      const rightNodes = [...new Set(flows.map((f) => f.to))]
      const nodeWeight = (side: 'from' | 'to', name: string) =>
        flows.filter((f) => f[side] === name).reduce((acc, f) => acc + f.weight, 0)
      const gap = 6
      const availH = Math.max(20, h - top - 24)
      const nodeH = (side: 'from' | 'to', nodes: string[]) => {
        const inner = Math.max(10, availH - gap * Math.max(0, nodes.length - 1))
        const map = new Map<string, { y: number; height: number }>()
        let y = top + 12
        for (const name of nodes) {
          const height = Math.max(2, (inner * nodeWeight(side, name)) / wTotal)
          map.set(name, { y, height })
          y += height + gap
        }
        return map
      }
      const left = nodeH('from', leftNodes)
      const right = nodeH('to', rightNodes)
      const lx = Math.min(130, Math.max(84, w * 0.3)), rx = Math.max(lx + 50, w - Math.min(160, Math.max(96, w * 0.36)))
      const leftUsed = new Map<string, number>()
      const rightUsed = new Map<string, number>()
      const flowSvg = flows.map((f, i) => {
        const ln = left.get(f.from)!, rn = right.get(f.to)!
        const lh = (ln.height * f.weight) / Math.max(nodeWeight('from', f.from), 1e-9)
        const rhgt = (rn.height * f.weight) / Math.max(nodeWeight('to', f.to), 1e-9)
        const ly = ln.y + (leftUsed.get(f.from) ?? 0)
        const ry = rn.y + (rightUsed.get(f.to) ?? 0)
        leftUsed.set(f.from, (leftUsed.get(f.from) ?? 0) + lh)
        rightUsed.set(f.to, (rightUsed.get(f.to) ?? 0) + rhgt)
        const mid = (lx + rx) / 2
        return `<path class="fade datum" data-index="${i}" data-pos="${i}" data-src-index="${f.index ?? -1}" data-value="${f.value}" style="animation-delay:${i * 50}ms" d="M${lx},${ly} C${mid},${ly} ${mid},${ry} ${rx},${ry} L${rx},${ry + rhgt} C${mid},${ry + rhgt} ${mid},${ly + lh} ${lx},${ly + lh} Z" fill="${PAL[leftNodes.indexOf(f.from) % 10]}" opacity=".38"><title>${esc(f.from)} → ${esc(f.to)}: ${fmtSeries(valueName, f.value)} · ${((f.weight / wTotal) * 100).toFixed(1)}%</title></path>`
      }).join('')
      const nodeSvg = (nodes: string[], map: Map<string, { y: number; height: number }>, x: number, side: 'from' | 'to') =>
        nodes.map((name, i) => {
          const nd = map.get(name)!
          const totalValue = ct
            ? (side === 'from' ? ct.rowTotals.get(name) : ct.colTotals.get(name)) ?? 0
            : side === 'from' ? total : vals[labels.findIndex((l) => String(l) === name)] ?? 0
          // Shrink the font before ellipsising, and drop the value
          // suffix before truncating the name itself: the old fit
          // produced "United Arab Emi…" / "Destination0 · …" with
          // the value (or the name) cut to a lone ellipsis.
          const avail = side === 'from' ? lx - 26 : w - rx - 24
          const full = side === 'from' ? name : `${name} · ${fmtSeries(valueName, totalValue)}`
          const fs = Math.max(7, Math.min(10, avail / Math.max(1, full.length * 0.58)))
          const shown = full.length * fs * 0.58 <= avail ? full
            : name.length * fs * 0.58 <= avail ? name : fitText(name, avail, fs)
          const label = side === 'from'
            ? `<text x="${x - 20}" y="${nd.y + nd.height / 2 + 3}" text-anchor="end" class="l" style="font-size:${fs.toFixed(1)}px"><title>${esc(name)}: ${fmtSeries(valueName, totalValue)}</title>${esc(shown)}</text>`
            : `<text x="${x + 20}" y="${nd.y + nd.height / 2 + 3}" class="l" style="font-size:${fs.toFixed(1)}px"><title>${esc(name)}: ${fmtSeries(valueName, totalValue)}</title>${esc(shown)}</text>`
          return `<rect x="${x - 14}" y="${nd.y}" width="14" height="${nd.height}" fill="${side === 'from' ? PAL[i % 10] : '#173f5f'}"><title>${esc(name)}: ${fmtSeries(valueName, totalValue)}</title></rect>${label}`
        }).join('')
      const heads = ct
        ? `<text x="${lx - 14}" y="${top + 8}" class="l">${esc(fitText(ct.rowName, lx, 10))}</text><text x="${rx - 14}" y="${top + 8}" class="l">${esc(fitText(ct.colName, w - rx, 10))}</text>` : ''
      return heads + flowSvg + nodeSvg(leftNodes, left, lx, 'from') + nodeSvg(rightNodes, right, rx, 'to')
    }
    case 'profitloss': {
      const diffs = vals.map((v, i) => (i ? v - vals[i - 1] : 0))
      const m = Math.max(...diffs.map(Math.abs), 1)
      const a = axes(w, h, top, m, labels)
      const mid = a.T + a.ph / 2
      const bw = Math.max(3, (a.pw / vals.length) * 0.58)
      return a.s + `<line x1="${a.L}" y1="${mid}" x2="${w - 12}" y2="${mid}" stroke="#94a3b8"/>` + diffs.map((v, i) => {
        const bh = (a.ph / 2) * (Math.abs(v) / m)
        return `<rect class="bar datum" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${v}" style="animation-delay:${i * 40}ms" x="${a.L + (a.pw * (i + 0.5)) / vals.length - bw / 2}" y="${v >= 0 ? mid - bh : mid}" width="${bw}" height="${Math.max(2, bh)}" rx="3" fill="${v >= 0 ? PAL[6] : '#e5484d'}"><title>${esc(String(labels[i] ?? ''))}: ${v > 0 ? '+' : ''}${fmtSeries(d.series[0]?.name, v)}</title></rect>`
      }).join('')
    }
    case 'globe': case 'globebklit': {
      // Non-geographic categories (products, channels, months) get
      // the honest ranked list, never an empty sphere with invented
      // pin positions. City labels also list here: only the island
      // geocodes places, and a list beats fake coordinates.
      if (!detectGeo(labels.map(String)).geographic)
        return geoListSvg(labels, vals, labels.map((_, i) => src(i)), d.series[0]?.name, w, h, top,
          GEO_NOTE_PINS, d.totals?.[0])
      // Globe fallback (island unavailable). The two globes stay
      // distinct even here: PowerBA = blue ocean sphere + orange
      // pins with stems; Bklit = pale sphere + quantile bucket
      // bubbles + ink markers. Every category gets a mark: the old
      // 12-bubble cap dropped the 13th alphabetical city, which on
      // the unfiltered Store map was Seattle, the largest store.
      const powerba = id === 'globe' && DESIGN !== 'Mono' && DESIGN !== 'Glow'
      const lay = globeLegendLayout(labels, vals, w, h)
      // Panel column reserved right; sphere fits the rest so the
      // panel never covers the pins (same frame as island/catalog).
      const { pw: pw2, avail, gcx, R, cy } = globeSvgLayout(w, h, top)
      const shown = vals.length
      const ramp = DESIGN === 'Mono'
        ? ['#a1a1aa', '#71717a', '#52525b', '#3f3f46', '#09090b']
        : DESIGN === 'Glow'
          ? ['#7dd3fc', '#38bdf8', '#0ea5e9', '#2563eb', '#7c3aed']
          : ['#93c5fd', '#60a5fa', '#3b82f6', '#1d4ed8', '#172554']
      // Degenerate-proof buckets (geo.ts): one distinct value is
      // one dark bucket, not five identical legend slots.
      const qscale = quantileBuckets(vals, ramp)
      const bucket = (v: number) => qscale.colorOf(v)
      let s = `<defs><radialGradient id="${GRAD}globe-sphere" cx="35%" cy="35%" r="80%">` +
        (powerba
          ? `<stop offset="0%" stop-color="#dbeafe"/><stop offset="100%" stop-color="#93c5fd"/>`
          : `<stop offset="0%" stop-color="#eef4fb"/><stop offset="100%" stop-color="#d7e6f5"/>`) +
        `</radialGradient></defs>` +
        `<circle class="fade" cx="${gcx}" cy="${cy}" r="${R}" fill="url(#${GRAD}globe-sphere)" stroke="#c8d6e2"/>`
      for (let i = -2; i <= 2; i++) {
        s += `<ellipse cx="${gcx}" cy="${cy}" rx="${R * Math.abs(Math.cos((i * Math.PI) / 6))}" ry="${R}" fill="none" stroke="rgba(14,116,144,.16)"/>`
        s += `<ellipse cx="${gcx}" cy="${cy + (R * i) / 3}" rx="${R * Math.sqrt(Math.max(0, 1 - (i / 3) ** 2))}" ry="${R * 0.18}" fill="none" stroke="rgba(14,116,144,.16)"/>`
      }
      const labelPts: { key: string; text: string; value: number; x: number; y: number; visible: boolean }[] = []
      const bubbleBase = shown > 20 ? 4 : shown > 8 ? 5 : 7
      const bubbleSpan = shown > 8 ? 6 : 8
      s += vals.slice(0, shown).map((v, i) => {
        const ang = (i / Math.max(shown, 1)) * Math.PI * 2 - Math.PI / 2
        const rr = R * (0.35 + ((i * 37) % 55) / 100)
        const x = gcx + rr * Math.cos(ang), y = cy + rr * Math.sin(ang) * 0.8
        const title = `<title>${esc(countryName(String(labels[i] ?? '')) ?? String(labels[i] ?? ''))}: ${fmtSeries(d.series[0]?.name, v)}</title>`
        if (powerba) {
          // Orange pin (PowerBA reference): small anchor dot at the
          // place, stem outward from the sphere centre, bullet head
          // sized by value at the outer stem end.
          const dist = Math.hypot(x - gcx, y - cy) || 1
          const len = 6 + 22 * Math.pow(Math.abs(v) / max, 0.4)
          // Head stays clear of the facing panel (right) and the
          // legend line (bottom): clamping to avail / h-2 put the
          // bullet under the panel and on the legend text.
          const ex = Math.max(9, Math.min(w - pw2 - 17, x + ((x - gcx) / dist) * len))
          const ey = Math.max(top + 9, Math.min(h - 33, y + ((y - cy) / dist) * len))
          labelPts.push({ key: String(i), text: countryName(String(labels[i] ?? '')) ?? String(labels[i] ?? ''), value: v, x: ex, y: ey, visible: true })
          return `<line x1="${x}" y1="${y}" x2="${ex}" y2="${ey}" stroke="#f97316" stroke-width="2.4" stroke-linecap="round"/>` +
            `<circle class="pin-anchor" cx="${x}" cy="${y}" r="2" fill="#f97316" stroke="#fff" stroke-width="1"/>` +
            `<circle class="pop datum pin-head" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${v}" style="animation-delay:${i * 70}ms" cx="${ex}" cy="${ey}" r="${3 + 4 * Math.pow(Math.abs(v) / max, 0.5)}" fill="#f97316" stroke="#fff" stroke-width="1.6">${title}</circle>`
        }
        labelPts.push({ key: String(i), text: countryName(String(labels[i] ?? '')) ?? String(labels[i] ?? ''), value: v, x, y, visible: true })
        return `<circle class="fade" cx="${x}" cy="${y}" r="${bubbleBase + (bubbleSpan * Math.abs(v)) / max}" fill="${bucket(v)}" opacity=".85">${title}</circle>` +
          `<circle class="pop datum" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${v}" style="animation-delay:${i * 70}ms" cx="${x}" cy="${y}" r="3.6" fill="#173f5f" stroke="#fff" stroke-width="1.6">${title}</circle>`
      }).join('')
      // PowerBA facing contract, same as the island and catalog:
      // passive panel, at most four rows, top row highlighted.
      // This static fallback has no view centre, so rows are the
      // four largest by value. Panel box ends above the legend
      // line (h-24) and starts below the title band.
      const panelAvailH = Math.max(31, h - 24 - (top + 2))
      // Rows are 21px (rowH below) over a 30px header: dividing
      // by 13 fitted four rows into a short card and pushed the
      // panel top up over the title band.
      const fitRows = Math.max(1, Math.min(4, Math.floor((panelAvailH - 30) / 21)))
      const topRows = lay.order.slice(0, fitRows)
      const rowH = 21
      const panelH = 30 + topRows.length * rowH
      const px = Math.max(8, w - pw2 - 8), py = h - 24 - panelH
      const panel = `<g data-facing-panel="1" pointer-events="none"><rect x="${px}" y="${py}" width="${pw2}" height="${panelH}" rx="10" fill="${BG}" opacity=".94" stroke="#d7e1ea"/>`
        + `<text x="${px + 8}" y="${py + 13}" class="l" fill="#64748b" style="font-size:10px;font-weight:700;letter-spacing:.04em">FACING VIEWER</text>`
        + topRows.map((i, r) => {
          const valueText = fmtSeries(d.series[0]?.name, vals[i] ?? 0)
          // Label room is what the value actually leaves, font
          // shrunk before truncating: the fixed pw2-52 cut names
          // that fit and let wide values run over short ones.
          const labAvail = Math.max(24, pw2 - 24 - textW(valueText, 10))
          const plain = countryName(String(labels[i])) ?? String(labels[i])
          const labFs = 11
          return (r === 0
            ? `<rect x="${px + 4}" y="${py + 16}" width="${pw2 - 8}" height="${rowH}" rx="5" fill="rgba(17,141,255,.12)"/>` : '')
            + `<text x="${px + 8}" y="${py + 16 + r * rowH + rowH - 3}" class="l" fill="#173f5f" opacity="${r === 0 ? 1 : ".85"}" style="font-size:11px;font-weight:${r === 0 ? 700 : 600}"><title>${esc(plain)}</title>${esc(fitText(`${plain} :`, labAvail, labFs))}</text>`
            + `<text x="${px + pw2 - 8}" y="${py + 16 + r * rowH + rowH - 3}" text-anchor="end" class="l" fill="#173f5f" opacity="${r === 0 ? 1 : ".85"}" style="font-size:11px;font-weight:700">${esc(valueText)}</text>`
        }).join('') + `</g>`
      // Pin labels, decluttered like the island (geo.ts): the
      // fallback drew bare pins, so places read only in the panel.
      // Reserved: title band, facing panel, legend line.
      const placedLabels = globeScreenLabels(labelPts, w, h, {
        fontSize: 10,
        reserved: [
          { x: 0, y: 0, w, h: top },
          { x: px - 4, y: py - 4, w: pw2 + 12, h: panelH + 8 },
          { x: 0, y: h - 24, w, h: 24 },
        ],
      })
      const labelSvg = [...placedLabels.entries()].map(([key, at]) =>
        `<text data-globe-label="${esc(key)}" x="${at.x.toFixed(1)}" y="${at.y.toFixed(1)}" text-anchor="${at.anchor}" class="l" fill="#173f5f" style="font-size:10px;font-weight:600;paint-order:stroke;stroke:#fff;stroke-width:3px">${esc(labelPts[Number(key)]?.text ?? '')}</text>`).join('')
      const legendSvg = powerba
        ? `<defs><linearGradient id="${GRAD}globe-grad" x1="0" x2="1"><stop offset="0" stop-color="rgba(17,141,255,.25)"/><stop offset="1" stop-color="rgba(17,141,255,1)"/></linearGradient></defs>`
          + `<text x="10" y="${h - 10}" class="l" style="font-size:9.5px">0</text>`
          + `<rect x="24" y="${h - 17}" width="${Math.max(12, Math.min(44, w - 40))}" height="7" rx="2" fill="url(#${GRAD}globe-grad)"/>`
          + (avail >= 120 ? `<text x="${30 + Math.max(12, Math.min(44, w - 40))}" y="${h - 10}" class="l" style="font-size:9.5px">${esc(fitText(`${fmtSeries(d.series[0]?.name, max)} ${d.series[0]?.name ?? ''} · darker = more`, w - 42 - Math.max(12, Math.min(44, w - 40)), 9.5))}</text>` : '')
        : (() => {
          // Fixed 52px slots overlapped as soon as a threshold
          // formatted wide (currency): measure, then shrink.
          // Bucket ranges, not bare thresholds, and only buckets
          // that exist (single value = one slot).
          const fmt = (v: number) => fmtSeries(d.series[0]?.name, v)
          const texts = qscale.buckets.map(({ lo, hi }) =>
            lo !== null && lo === hi ? fmt(lo)
              : lo === null && hi !== null ? `≤ ${fmt(hi)}`
              : hi !== null && lo !== null ? `${fmt(lo)} – ${fmt(hi)}`
              : lo !== null ? `${fmt(lo)}+` : '')
          // One row when it fits whole; narrow cards wrap to two
          // rows inside the same 24px legend band instead of the
          // old 24px slot floor marching slots off the card edge.
          const overhead = 19
          const needAt = (fs: number) =>
            texts.reduce((sum, t) => sum + overhead + textW(t, fs), 0)
          const rows = needAt(6.5) <= w - 20 || texts.length < 2 ? 1 : 2
          const perRow = Math.ceil(texts.length / rows)
          const rowNeed = (fs: number) => Math.max(...Array.from(
            { length: rows }, (_, r) => texts.slice(r * perRow, (r + 1) * perRow)
              .reduce((sum, t) => sum + overhead + textW(t, fs), 0)), 1)
          const fs = Math.max(5, Math.min(8.5, 8.5 * (w - 20) / rowNeed(8.5)))
          let lx = 10
          return qscale.buckets.map(({ color: c }, i) => {
            const row = Math.floor(i / perRow)
            if (i % perRow === 0) lx = 10
            const inRow = Math.min(perRow, texts.length - row * perRow)
            const slotBudget = Math.max(8,
              (w - 10 - lx) / Math.max(inRow - (i % perRow), 1) - overhead)
            const shownText = fitText(texts[i], slotBudget, fs)
            const y = rows === 1 ? h - 18 : h - 23 + row * 11
            const slot = `<rect x="${lx.toFixed(1)}" y="${y}" width="10" height="10" rx="2" fill="${c}"/><text x="${(lx + 13).toFixed(1)}" y="${y + 9}" class="l" style="font-size:${fs.toFixed(1)}px">${esc(shownText)}</text>`
            lx += overhead + textW(shownText, fs)
            return slot
          }).join('')
        })()
      return s + panel + labelSvg + legendSvg
    }
    case 'kpi': case 'card': {
      // PowerBA KPI Card: 12 themes (designs.html kpiThemes), each with its
      // own background/ink and layer (spark/bar/progress/bullet/donut/none).
      const kt = KPI_THEMES[DESIGN ?? 'Light'] ?? KPI_THEMES.Light
      const gradId = `${GRAD}kpi-${(DESIGN ?? 'Light').replace(/\W/g, '')}`
      const stops = kt.bg.startsWith('linear')
        ? kt.bg.match(/#[0-9a-f]{6}/gi) ?? ['#fff', '#fff'] : null
      const defs = stops
        ? `<defs><linearGradient id="${gradId}" x1="0" y1="0" x2="1" y2="1">${stops.map((c, i) => `<stop offset="${stops.length === 1 ? 0 : i / (stops.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient></defs>`
        : ''
      const fill = stops ? `url(#${gradId})` : kt.bg
      const cardBg = (x: number, y: number, cw: number, ch: number, datumIndex = 0, datumValue = 0) =>
        `${defs}<rect class="fade datum" data-index="${datumIndex}" data-value="${datumValue}" x="${x}" y="${y}" width="${Math.max(10, cw)}" height="${Math.max(10, ch)}" rx="${kt.radius}" fill="${fill}" ${kt.border ? `stroke="${kt.border}"` : ''} ${DESIGN === 'Neon' ? 'style="filter:drop-shadow(0 0 14px rgba(34,211,238,.35))"' : ''}/>${DESIGN === 'Mono' ? `<rect x="${x}" y="${y}" width="8" height="${Math.max(10, ch)}" rx="3" fill="#0f7ea8"/>` : ''}`
      const layer = (x: number, y: number, cw: number, ch: number, seriesVals: number[], pct: number | null, target: number, minTop = 0) => {
        const ly = Math.max(y + ch - 46, minTop), lh = Math.max(10, y + ch - 12 - ly)
        if (kt.layer === 'none' || ch < 90) return ''
        if (kt.layer === 'bar') {
          const mx = Math.max(...seriesVals.map(Math.abs), 1e-9)
          const bw = (cw - 32) / Math.max(seriesVals.length, 1)
          return seriesVals.slice(-12).map((v, i) => `<rect class="bar" style="animation-delay:${i * 40}ms" x="${x + 16 + i * bw + 2}" y="${ly + lh - Math.max(4, (lh * Math.abs(v)) / mx)}" width="${Math.max(2, bw - 4)}" height="${Math.max(4, (lh * Math.abs(v)) / mx)}" rx="3" fill="${kt.ink}" opacity=".55"/>`).join('')
        }
        if (kt.layer === 'progress' && pct !== null)
          return `<rect x="${x + 16}" y="${ly + 6}" width="${cw - 32}" height="12" rx="6" fill="rgba(127,127,127,.25)"/><rect class="fade" x="${x + 16}" y="${ly + 6}" width="${(cw - 32) * Math.min(1, Math.max(0, pct / 100))}" height="12" rx="6" fill="${kt.accent}"/><text x="${x + 16}" y="${ly + 34}" font-size="11" fill="${kt.ink}" opacity=".8">${Math.round(pct)}% of target ${compact(target)}</text>`
        if (kt.layer === 'bullet' && pct !== null)
          return `<rect x="${x + 16}" y="${ly + 4}" width="${cw - 32}" height="22" fill="rgba(127,127,127,.2)"/><rect x="${x + 16}" y="${ly + 9}" width="${(cw - 32) * Math.min(1, Math.max(0, pct / 100))}" height="12" fill="${kt.accent}"/><rect x="${x + cw - 19}" y="${ly + 4}" width="3" height="22" fill="#e5484d"/><text x="${x + 16}" y="${ly + 40}" font-size="11" fill="${kt.ink}">Actual vs target (red tick)</text>`
        if (kt.layer === 'donut' && pct !== null) {
          const r = Math.min(26, ch / 5), cxd = x + 16 + r, cyd = ly + 16
          const circ = 2 * Math.PI * r
          return `<circle cx="${cxd}" cy="${cyd}" r="${r}" fill="none" stroke="rgba(127,127,127,.25)" stroke-width="12"/><circle class="fade" cx="${cxd}" cy="${cyd}" r="${r}" fill="none" stroke="${kt.accent}" stroke-width="12" stroke-dasharray="${circ * Math.min(1, Math.max(0, pct / 100))} ${circ}" transform="rotate(-90 ${cxd} ${cyd})"/><text x="${cxd}" y="${cyd + 4}" text-anchor="middle" font-size="12" font-weight="800" fill="${kt.ink}">${Math.round(pct)}%</text><text x="${cxd + r + 14}" y="${cyd - 2}" font-size="11" fill="${kt.ink}">Target</text><text x="${cxd + r + 14}" y="${cyd + 14}" font-size="12" font-weight="700" fill="${kt.ink}">${compact(target)}</text>`
        }
        if (seriesVals.length < 2 && pct === null) return ''
        const sMax = Math.max(...seriesVals, pct !== null ? target : 1, 1)
        const sMin = Math.min(0, ...seriesVals)
        const sp = pts(seriesVals.length > 1 ? seriesVals : [seriesVals[0] ?? 0, seriesVals[0] ?? 0], x + 16, Math.max(20, cw - 32), ly, lh, sMax, sMin)
        const targetLine = pct !== null
          ? `<line x1="${x + 16}" y1="${ly + lh - (lh * (target - sMin)) / ((sMax - sMin) || 1)}" x2="${x + cw - 16}" y2="${ly + lh - (lh * (target - sMin)) / ((sMax - sMin) || 1)}" stroke="#e5484d" stroke-width="2" stroke-dasharray="5 4"><title>Target ${compact(target)}</title></line>`
          : ''
        return `<path class="fade" d="${pathOf(sp)} L${x + cw - 16},${ly + lh} L${x + 16},${ly + lh} Z" fill="${kt.accent}" opacity=".2"/><path class="line" d="${pathOf(sp)}" fill="none" stroke="${kt.accent}" stroke-width="3" stroke-linejoin="round"/>${targetLine}`
      }
      const { value: valueIdx, goal: goalIdx } = kpiValueGoal(id, d)
      // New card visual with several measures (FMCG KPI strip): a row of
      // themed KPI cards, one per measure. A KPI with a Goal well is
      // one reading against its target, not a strip whose second
      // card is the goal itself.
      if (d.series.length > 1 && labels.length <= 2 && goalIdx < 0) {
        const cols = (w - 24) / d.series.length < 92 && d.series.length > 2 && w <= h * 2.2 ? 2 : d.series.length
        const rows = Math.ceil(d.series.length / cols)
        const cw = (w - 24) / cols
        return d.series.map((sr, i) => {
          const v = sr.values[sr.values.length - 1] ?? 0
          const x = 12 + (i % cols) * cw, y = top + 4 + Math.floor(i / cols) * ((h - top - 14) / rows), ch = Math.max(10, (h - top - 14) / rows - (rows > 1 ? 8 : 0))
          // Short strip (Regional Sales cardVisual, ch=20): label above
          // value cannot fit, the two baselines crossed. One line:
          // value first, label after it, both inside the pill.
          if (ch < 54) {
            const valueText = fmtSeries(sr.name, v)
            const valueFs = Math.max(11, Math.min(16, ch * 0.62, cw / 9))
            const baseY = y + ch / 2 + valueFs * 0.36
            const labelX = x + 16 + valueText.length * valueFs * 0.62 + 10
            return `${cardBg(x + 4, y, cw - 8, ch, i, v)}<text x="${x + 16}" y="${baseY}" class="countup" font-family="${kt.font ?? 'system-ui'}" font-weight="800" fill="${kt.ink}" style="font-size:${valueFs}px" data-value="${v}" data-format="${esc(fmtStringFor(sr.name, v))}"><title>${esc(valueText)}</title>${esc(fitText(valueText, cw - 32, valueFs))}</text><text x="${labelX}" y="${baseY}" font-size="9" letter-spacing=".05em" fill="${kt.ink}" opacity=".75"><title>${esc(sr.name)}</title>${esc(fitText(sr.name.toUpperCase(), x + cw - labelX - 12, 9))}</text>`
          }
          const [labelFs, labelLines] = wrapLabel(sr.name.toUpperCase(), cw - 32, 10, 0.08)
          const labelSvg = labelLines.map((line, li) =>
            `<text x="${x + 16}" y="${y + 19 + li * (labelFs + 3)}" font-size="${labelFs}" letter-spacing=".05em" fill="${kt.ink}" opacity=".75">${li === 0 ? `<title>${esc(sr.name)}</title>` : ''}${esc(line)}</text>`).join('')
          const labelBottom = y + 19 + (labelLines.length - 1) * (labelFs + 3)
          const valueFs = Math.max(12, Math.min(26, cw / 7, h * 0.34, Math.max(12, ch - 24)))
          // Value baseline clears the (possibly wrapped) label block.
          const valueY = Math.min(y + ch - 10, Math.max(labelBottom + valueFs * 0.95 + 5, y + Math.max(34, Math.min(62, ch - 10))))
          return `${cardBg(x + 4, y, cw - 8, ch, i, v)}${labelSvg}<text x="${x + 16}" y="${valueY}" class="countup" font-family="${kt.font ?? 'system-ui'}" font-weight="800" fill="${kt.ink}" style="font-size:${valueFs}px" data-value="${v}" data-format="${esc(fmtStringFor(sr.name, v))}"><title>${esc(fmtSeries(sr.name, v))}</title>${esc(fitText(fmtSeries(sr.name, v), cw - 32, valueFs))}</text>${layer(x + 4, y, cw - 8, ch, sr.values, null, v, valueY + 8)}`
        }).join('')
      }
      const valueVals = d.series[valueIdx]?.values ?? []
      const v = valueVals[valueVals.length - 1] ?? valueVals[0] ?? 0
      const prev = valueVals.length > 1 ? valueVals[valueVals.length - 2] : null
      // A percent measure moves in percentage points: YoY +20% vs
      // +10% previous is +10.0 pp, not a relative +100% delta.
      const pctSeries = isPercentSeries(d.series[valueIdx]?.name, FORMATS[d.series[valueIdx]?.name ?? ''])
      const delta = prev === null || prev === undefined ? null
        : pctSeries ? (v - prev) * 100
        : prev ? ((v - prev) / Math.abs(prev)) * 100 : null
      const goalVals = goalIdx >= 0 ? d.series[goalIdx]?.values ?? [] : []
      const target = goalVals.length ? goalVals[goalVals.length - 1] : Math.max(...valueVals.map(Math.abs), 1e-9)
      const pct = goalVals.length && target ? (v / target) * 100 : null
      const ch = Math.max(10, h - top - 12)
      const label = TITLE?.trim() || d.series[valueIdx]?.name || 'KPI'
      // Very short card (h=44 strip): label-over-value baselines ran
      // past the bottom edge and clipped. One line, value then label.
      if (h < 72) {
        const valueText = fmtSeries(d.series[valueIdx]?.name, v)
        const valueFs = Math.max(12, Math.min(20, h * 0.42))
        const baseY = top + (h - top) / 2 + valueFs * 0.36
        const labelX = 24 + valueText.length * valueFs * 0.62 + 12
        return `${cardBg(8, top + 4, w - 16, ch, 0, v)}<text x="24" y="${baseY}" class="countup" font-family="${kt.font ?? 'system-ui'}" font-weight="800" fill="${kt.ink}" font-size="${valueFs}" data-value="${v}" data-format="${esc(fmtStringFor(d.series[valueIdx]?.name, v))}"><title>${esc(valueText)}</title>${esc(fitText(valueText, w - 48, valueFs))}</text><text x="${labelX}" y="${baseY}" font-size="10" letter-spacing=".06em" fill="${kt.ink}" opacity=".75"><title>${esc(label)}</title>${esc(fitText(label.toUpperCase(), w - labelX - 16, 10))}</text>`
      }
      const [labelFs, labelLines] = wrapLabel(label.toUpperCase(), w - 40, 11, 0.12)
      const labelTop = top + (labelLines.length > 1 ? 18 : 20)
      const labelSvg = labelLines.map((line, li) =>
        `<text x="24" y="${labelTop + li * (labelFs + 2)}" font-size="${labelFs}" letter-spacing=".06em" fill="${kt.ink}" opacity=".75">${li === 0 ? `<title>${esc(label)}</title>` : ''}${esc(line)}</text>`).join('')
      const labelBottom = labelTop + (labelLines.length - 1) * (labelFs + 2)
      const valueFs = DESIGN === 'IBCS' ? 32
        : Math.max(15, Math.min(34, h * 0.26, labelLines.length > 1 && h < 100 ? 19 : 34,
          (w - 48) / Math.max(1, fmtSeries(d.series[valueIdx]?.name, v).length * 0.62)))
      // Short cards (h=80, Time Intelligence strip): the old clamp put
      // the value baseline 16px under the label with a 21px font, so
      // the glyphs sat on the label. The baseline now always clears
      // the label block; delta/target rows drop out when space is gone.
      const valueY = Math.min(Math.max(labelBottom + valueFs * 0.95 + 6, h - 12),
        Math.max(labelBottom + valueFs * 0.95 + 6, Math.min(top + Math.min(62, Math.max(52, h * 0.42)), h - 12)))
      const deltaY = valueY + 20
      const targetY = deltaY + (delta !== null ? 16 : 0)
      const targetName = (goalIdx >= 0 ? d.series[goalIdx]?.name : '') || 'Target'
      // Legend row sized from the actual texts (the fixed 20% column
      // ellipsised "Total Sales" to "Total S…"): shrink the font
      // before truncating either side.
      const actualName = d.series[valueIdx]?.name ?? 'Actual'
      const targetText = `${targetName} ${fmtSeries(targetName, target)} · ${pct !== null ? pct.toFixed(0) : 0}%`
      const legendFs = Math.max(9, Math.min(11, (w - 48 - 44) / Math.max(1, (actualName.length + targetText.length) * 0.58)))
      const actualW = actualName.length * legendFs * 0.58 + 6
      const targetX = 38 + actualW + 4
      const targetRow = pct !== null && targetY < h - 4
        ? `<rect x="24" y="${targetY - 8}" width="10" height="10" rx="2" fill="${kt.accent}"/><text x="38" y="${targetY}" font-size="${legendFs}" fill="${kt.ink}" opacity=".85"><title>${esc(actualName)}</title>${esc(fitText(actualName, actualW, legendFs))}</text><line x1="${targetX}" y1="${targetY - 3}" x2="${targetX + 14}" y2="${targetY - 3}" stroke="#e5484d" stroke-width="2" stroke-dasharray="4 3"/><text x="${targetX + 18}" y="${targetY}" font-size="${legendFs}" font-weight="700" fill="${kt.ink}"><title>${esc(targetName)}: ${fmtSeries(targetName, target)} (${pct.toFixed(1)}% of target)</title>${esc(fitText(targetText, w - targetX - 42, legendFs))}</text>`
        : ''
      return `${cardBg(8, top + 4, w - 16, ch, 0, v)}
${labelSvg}
<text x="24" y="${valueY}" class="countup" font-family="${kt.font ?? 'system-ui'}" font-weight="800" fill="${kt.ink}" font-size="${valueFs}" data-value="${v}" data-format="${esc(fmtStringFor(d.series[valueIdx]?.name, v))}"><title>${esc(fmtSeries(d.series[valueIdx]?.name, v))}</title>${esc(fitText(fmtSeries(d.series[valueIdx]?.name, v), w - 48, valueFs))}</text>
${delta !== null && deltaY < h - 6 ? `<text x="24" y="${deltaY}" font-size="13" font-weight="700" fill="${delta >= 0 ? '#16a34a' : '#e5484d'}">${delta >= 0 ? '▲' : '▼'} ${Math.abs(delta).toFixed(1)}${pctSeries ? ' pp' : '%'}</text>${w > 150 ? `<text x="92" y="${deltaY}" font-size="12" fill="${kt.ink}" opacity=".75">vs previous (${fmtSeries(d.series[valueIdx]?.name, prev ?? 0)})</text>` : ''}` : ''}
${targetRow}
${layer(8, top + 4, w - 16, ch, valueVals, pct, target, (pct !== null ? targetY : delta !== null ? deltaY : valueY) + 10)}`
    }
    case 'multirow': {
      // Several measures, one row (multi-row card of measures): one cell
      // per measure, not one row labelled "1".
      const cells: [string, string, number | null, string][] = d.series.length > 1 && labels.length <= 2
        ? d.series.map((sr) => { const v = sr.values[sr.values.length - 1] ?? 0; return [sr.name, fmtSeries(sr.name, v), v, sr.name] as [string, string, number | null, string] })
        : d.rows?.length && !d.series.length
          ? d.rows.map((r) => [r[0] ?? '', r.slice(1).join(' · '), null, ''] as [string, string, number | null, string])
          : vals.map((v, i) => [labels[i] ?? '', fmtSeries(d.series[0]?.name, v), v, d.series[0]?.name ?? ''] as [string, string, number | null, string])
      // Wide short strip (the sample's 5-measure card): one cell per
      // measure across, like the fidelity card. Stacking them as rows
      // in ~90px overlapped every label/value pair.
      if (cells.length > 1 && cells.length <= 6 && w > h * 2.2) {
        const cw = (w - 20) / cells.length
        const ch = Math.max(24, h - top - 14)
        return cells.map(([lab, val, raw, srName], i) => {
          const x = 10 + i * cw
          const valueFs = Math.max(11, Math.min(20, cw / 6.5, ch * 0.34))
          return `<rect class="fade datum" data-index="${i}" data-pos="${i}" data-src-index="${i}" data-value="${raw ?? 0}" style="animation-delay:${i * 40}ms" x="${x + 3}" y="${top + 4}" width="${Math.max(10, cw - 6)}" height="${ch}" rx="7" fill="${PAL[i % 10]}" opacity=".10"><title>${esc(String(lab))}: ${esc(String(val))}</title></rect><text x="${x + 12}" y="${top + 22}" class="l"><title>${esc(String(lab))}</title>${esc(fitText(String(lab).toUpperCase(), cw - 20, 10))}</text><text x="${x + 12}" y="${top + 22 + valueFs + 8}" class="${raw !== null ? 'bar-label' : 'v'}" font-size="${valueFs}" font-weight="800"${raw !== null ? ` data-index="${i}" data-value="${raw}" data-format="${esc(fmtStringFor(srName, raw))}"` : ''}>${esc(fitText(String(val), cw - 20, valueFs))}</text>`
        }).join('')
      }
      // Rows compress toward 12px before any measure drops behind
      // "+N more" (the 18px cap clipped the last KPI row of a card
      // whose rows fit whole at ~14px).
      const fit = tableRows(cells.length, h - top - 20, 16, 12, 32)
      const shown = fit.shown
      const rh = fit.rowHeight
      return cells.slice(0, shown).map(([lab, val, raw, srName], i) => `<rect class="fade datum" data-index="${i}" data-pos="${i}" data-src-index="${i}" data-value="${raw ?? 0}" style="animation-delay:${i * 40}ms" x="10" y="${top + 8 + i * rh}" width="${Math.max(10, w - 20)}" height="${Math.max(2, rh - 2)}" rx="5" fill="${PAL[i % 10]}" opacity=".08"><title>${esc(String(lab))}: ${esc(String(val))}</title></rect><text x="18" y="${top + 8 + i * rh + rh / 2}" class="l"><title>${esc(String(lab))}</title>${esc(fitText(String(lab), w * 0.58, 10))}</text><text x="${w - 18}" y="${top + 8 + i * rh + rh / 2}" text-anchor="end" class="${raw !== null ? 'bar-label' : 'v'}"${raw !== null ? ` data-index="${i}" data-value="${raw}" data-format="${esc(fmtStringFor(srName, raw))}"` : ''}>${esc(fitText(String(val), w * 0.34, 12))}</text><line x1="14" y1="${top + 8 + (i + 1) * rh}" x2="${w - 14}" y2="${top + 8 + (i + 1) * rh}" stroke="rgba(100,116,139,.2)"/>`).join('')
        + (cells.length > shown ? `<rect x="0" y="${h - 18}" width="${w}" height="18" fill="${BG}"/><text x="${w - 12}" y="${h - 6}" text-anchor="end" class="l">+${cells.length - shown} more</text>` : '')
    }
    case 'table': case 'matrix': {
      // Matrix = Rows x Columns pivot: summarized long rows
      // (Category, Year, QTY) become one row per category with a
      // column per year, like the fidelity pivotTable. The flat
      // long table repeated the category per year and truncated
      // the year/value cells.
      const pivot = id === 'matrix' ? matrixPivot(d) : null
      // Drop a numeric column identical to an earlier one (a sparkline
      // value exported as its scalar total duplicates the measure).
      // Pivot totals (Desktop parity): a Total column (row totals,
      // Column subtotals) and a Total row (column totals + grand
      // total, Row subtotals) — the pivot computed them but the
      // drawn matrix dropped both, so editor and view showed no
      // totals at all. Each honours its own Format switch: Row
      // subtotals off removes only the bottom row, Column
      // subtotals off only the right column.
      const pivotTotalColOn = pivot !== null && pivotTotalCol(d, vis)
      const pivotTotalRowOn = pivot !== null && pivotTotalRow(d, vis)
      const rawHeaders = pivot
        ? [pivot.rowName, ...pivot.cols, ...(pivotTotalColOn ? ['Total'] : [])]
        : d.headers?.length ? d.headers : ['Category', ...d.series.map((sr) => sr.name)]
      const rawRows = pivot
        ? pivot.rows.map((r) => [r, ...pivot.cols.map((c) => {
            const v = pivot.cells.get(cellKey(r, c))
            return v === undefined ? '' : String(v)
          }), ...(pivotTotalColOn ? [String(pivot.rowTotals.get(r) ?? 0)] : [])])
        : d.rows?.length ? d.rows : labels.map((l, i) => [l, ...d.series.map((sr) => formatWithString(sr.values[i] ?? 0, null, true))])
      // Pivot columns are axis members: two months with identical
      // values are still two months (deduping dropped Feb whole).
      // A flat table drops only a true duplicate export column —
      // same header AND same values (a sparkline scalar repeating
      // its measure). Two distinct measures that happen to agree
      // row for row (Sales vs Sales LY in a flat year) are both
      // bound fields and both stay.
      const keep = rawHeaders.map((_, c) => pivot !== null || c === 0 || !rawHeaders.some((_, p) =>
        p < c
        && rawHeaders[p].trim().toLowerCase() === rawHeaders[c].trim().toLowerCase()
        && rawRows.length > 0
        && rawRows.every((r) => r[p] === r[c])))
      const headers = rawHeaders.filter((_, c) => keep[c])
      let rows = rawRows.map((r) => r.filter((_, c) => keep[c]))
      let rowSrc = pivot
        ? pivot.rows.map((r) => pivot.cellRows.get(cellKey(r, pivot.cols[0]))?.first ?? -1)
        : rows.map((_, i) => src(i))
      // Pivot value columns are axis members (2024, Jan): the measure
      // behind them is pivot.valueName, so cells format as that
      // measure (+10.0% YoY), not by the year/month header — the
      // drawn matrix read raw 0.1 while its a11y label read +10.0%.
      const valueNameOf = (c: number) => (pivot && c > 0 ? pivot.valueName : headers[c])
      // Chronological months: summarized rows arrive alphabetically
      // (Apr, Aug, Dec, Feb…); sort by year then month when present.
      const monthCol = headers.findIndex((hd, c) => /month/i.test(hd) || (rows.length > 0 && rows.filter((r) => monthIndex(r[c] ?? '') >= 0).length * 2 >= rows.length))
      if (!preserveOrder && monthCol >= 0 && rows.some((r) => monthIndex(r[monthCol] ?? '') >= 0)) {
        const yearCol = headers.findIndex((hd) => /^year$/i.test(hd.trim()))
        const paired = rows.map((r, i) => [r, rowSrc[i]] as const).sort(([a], [b]) =>
          (yearCol >= 0 ? (num(a[yearCol]) || 0) - (num(b[yearCol]) || 0) : 0)
          || monthIndex(a[monthCol] ?? '') - monthIndex(b[monthCol] ?? '')
          || String(a[monthCol]).localeCompare(String(b[monthCol])))
        rows = paired.map(([r]) => r)
        rowSrc = paired.map(([, i]) => i)
      }
      const cols = Math.max(headers.length, 1)
      // Text columns (Category, Subcategory, Month…) are left-aligned and
      // wider; only numeric columns right-align into the heat cells.
      const numericCol = tableNumericCols(headers, rows)
      const { padX, colW, colX, contentWidth } = tableColumnLayout(headers, rows, numericCol, w)
      const totalCol = pivotTotalColOn ? headers.length - 1 : -1
      // Table grand-total row (Desktop parity): the backend totals
      // are the measure evaluated with grouping dropped, so an
      // average/distinct-count totals as the KPI reads, never as a
      // row sum invented here. A flat table needs a text column to
      // carry the label; when body rows overflow, the total pins
      // above the "+N more" footer instead of dropping with them.
      // A pivot never
      // falls through to the flat row: Row subtotals off (or a
      // non-additive measure) means no bottom row at all.
      const alignedTotals = pivot
        ? pivotTotalRowOn
          ? [null, ...pivot.cols.map((c) => pivot.colTotals.get(c) ?? 0),
            ...(pivotTotalColOn ? [pivot.total] : [])]
          : headers.map(() => null)
        : flatTotalOn(id, vis) && totals?.length && rows.length > 1
          ? alignTotals(headers, totals)
          : headers.map(() => null)
      const totalLabelCol = pivotTotalRowOn ? 0 : headers.findIndex((hd, c) =>
        !numericCol[c] && alignedTotals[c] === null && !/^(year|id|code|rank)$/i.test(hd.trim()))
      const hasTotalRow = pivotTotalRowOn || (!pivot && totalLabelCol >= 0
        && alignedTotals.some((v, c) => v !== null && numericCol[c]
          && !/^(year|id|code|rank)$/i.test(headers[c].trim())))
      // Shared with hoverPoints (tableGeometry): rows compress to
      // 10.5px and the header band compresses before any row drops
      // behind the footer — dropped rows are unreachable in an SVG.
      // A narrow matrix rotates its headers diagonal (small, whole)
      // in a taller band instead of truncating them at 3.2px.
      const diagonal = id === 'matrix'
        ? diagonalHeaderLayout(headers, colW, colX, h, top, rows.length + (hasTotalRow ? 1 : 0))
        : null
      // Pinned total band (tableTotalGeometry): a dense matrix used
      // to squeeze the Total row to the card's bottom edge or drop
      // it behind the footer — grand total clipped/gone on mobile
      // and desktop. Body rows compress/drop, the total stays.
      const geo = tableTotalGeometry(rows.length, hasTotalRow, h, top, diagonal?.bandHeight)
      const headerH = geo.headerHeight
      const rowStart = geo.rowStart
      const shown = geo.bodyShown
      const rh = geo.rowHeight
      const colMax = headers.map((_, c) => Math.max(...rows.map((r) => Math.abs(num(r[c] ?? '')) || 0), 1e-9))
      // One heat scale for the whole matrix (like the heatmap's
      // global vmax): per-column maxima made every month column
      // own a darkest cell, stair-stepping along the diagonal in
      // the viewer even with chronological axes.
      const heatMax = Math.max(...colMax.slice(1, totalCol >= 0 ? totalCol : undefined), 1e-9)
      // One display unit across the matrix: exact cells beside
      // compact ones (800,000 next to 560.0K) read as different
      // magnitudes. If any numeric cell cannot fit exact, every
      // numeric cell compacts; a wide matrix keeps exact values.
      const matrixCompact = id === 'matrix' && rows.some((row) => row.some((cell, c) =>
        numericCol[c] && !/^(year|id|code|rank)$/i.test(headers[c].trim())
        && !Number.isNaN(num(cell)) && String(cell).trim() !== ''
        && formatSeriesValue(valueNameOf(c), num(cell), FORMATS[valueNameOf(c)], null, true).length
          * Math.min(10, Math.max(5, rh - 1)) * 0.58 > colW[c] - 4))
      const cellX = (c: number) => (numericCol[c] ? colX[c] + colW[c] - 3 : colX[c] + 1)
      const anchor = (c: number) => (numericCol[c] ? ' text-anchor="end"' : '')
      let s = `<rect x="${padX - 4}" y="${top + 2}" width="${contentWidth + 8}" height="${headerH}" rx="5" fill="${PAL[0]}" opacity=".16"/>`
        + headers.map((hd, c) => {
          if (diagonal) {
            // Diagonal header: anchored at the column's right edge
            // just above the rows, rising to the left at the shared
            // angle/font. Length is capped by the band (top) and,
            // for the first column, by the card's left edge — the
            // full name stays in <title>.
            const ax = colX[c] + colW[c] - 3
            const ay = top + 2 + headerH - 3
            const rad = (diagonal.angle * Math.PI) / 180
            const maxLen = Math.min(
              (headerH - 6) / Math.sin(rad),
              c === 0 ? (ax - 2) / Math.cos(rad) : Infinity,
            )
            // Positive SVG rotation: the end-anchored label's start
            // (west of the anchor) rises north-west into the band.
            return `<text x="${ax.toFixed(1)}" y="${ay.toFixed(1)}" text-anchor="end" transform="rotate(${diagonal.angle.toFixed(1)} ${ax.toFixed(1)} ${ay.toFixed(1)})" class="v" data-diagonal-header="1" style="font-size:${diagonal.fontSize.toFixed(1)}px"><title>${esc(hd)}</title>${esc(fitText(hd, maxLen, diagonal.fontSize))}</text>`
          }
          // Shrink the header font before truncating the name; the
          // font never exceeds the (compressed) header band and the
          // baseline centres in it — the old floor + fixed baseline
          // pushed glyphs above the band into the title. The floor
          // is 3.2px, not 5: at fit-to-page the editor shows the
          // same header at ~4px effective, and a 5px floor ellipsised
          // every short viewer header ("Egypt" -> "E..").
          const fs = Math.max(3.2, Math.min(12, headerH - 2, (colW[c] - 4) / Math.max(1, hd.length * 0.62)))
          return `<text x="${cellX(c)}" y="${tableTextBaseline(top + 2, headerH, fs).toFixed(1)}"${anchor(c)} class="v" style="font-size:${fs.toFixed(1)}px"><title>${esc(hd)}</title>${esc(fitText(hd, colW[c] - 4, fs))}</text>`
        }).join('')
      s += rows.slice(0, Math.min(shown, rows.length)).map((row, i) => {
        const rowTop = rowStart + i * rh
        const y = rowTop + rh - 4
        // First measure column (never a Year/Id dimension): its value
        // drives the row data-bar and the hover count-up. Counting a
        // year up rewrote the cell as "20242024".
        const firstNum = row.findIndex((cell, c) =>
          c !== totalCol && numericCol[c] && !/^(year|id|code|rank)$/i.test(headers[c].trim()) && !Number.isNaN(num(cell)))
        // Proportional, translucent data-bar behind the row — not a
        // full-width saturated band under dark text.
        const barFrac = firstNum >= 0 ? Math.min(1, Math.abs(num(row[firstNum])) / colMax[firstNum]) : 0
        const rowDatum = `<rect class="fade datum" data-index="${i}" data-pos="${i}" data-src-index="${rowSrc[i] ?? i}" data-value="${firstNum >= 0 ? num(row[firstNum]) : 0}" style="animation-delay:${Math.min(i * 30, 500)}ms" x="${padX - 4}" y="${y - rh + 5}" width="${id === 'matrix' ? Math.max(10, contentWidth + 8) : Math.max(3, (contentWidth + 8) * barFrac)}" height="${Math.max(2, rh - 3)}" rx="4" fill="${PAL[i % 10]}" opacity="${id === 'matrix' ? 0 : 0.16}"><title>${esc(String(row[0] ?? ''))}</title></rect>`
        return rowDatum + row.slice(0, cols).map((cell, c) => {
          const yearLike = /^(year|id|code|rank)$/i.test(headers[c].trim())
          const heatCell = id === 'matrix' && c !== totalCol && numericCol[c] && !yearLike && !Number.isNaN(num(cell))
          const heatOpacity = 0.1 + 0.45 * (Math.abs(num(cell)) / heatMax)
          // Diagonal cascade: heat cells fade in along (row+col),
          // capped so a 10x10 matrix finishes with the card instead
          // of trailing past a second; the cell text rides with it.
          const heat = heatCell
            ? `<rect class="fade" style="animation-delay:${Math.min((i + c) * 30, 500)}ms" x="${colX[c]}" y="${y - rh + 5}" width="${Math.max(1, colW[c] - 3)}" height="${Math.max(1, rh - 3)}" rx="3" fill="${num(cell) < 0 ? '#e5484d' : PAL[0]}" opacity="${heatOpacity}"/>`
            : c === totalCol
              ? `<rect x="${colX[c]}" y="${y - rh + 5}" width="${Math.max(1, colW[c] - 3)}" height="${Math.max(1, rh - 3)}" rx="3" fill="${PAL[0]}" opacity=".14"/>` : ''
          // Any numeric-looking cell is formatted (a mixed column used to
          // leak the raw CSV float, e.g. 25598.64999999999, verbatim).
          const shownCell = (c > 0 || numericCol[c]) && !yearLike && !Number.isNaN(num(cell)) && String(cell).trim() !== '' && d.rows?.length
            ? formatSeriesValue(valueNameOf(c), num(cell), FORMATS[valueNameOf(c)], null, !matrixCompact) : cell
          // Inline style, not a fill attribute: the .l class fill wins over
          // presentation attributes and left grey-blue text on blue cells.
          // Numeric cells get full ink; text cells a softer ink — both
          // contrast with the translucent bar/heat behind them.
          const cellStyle = heatCell
            ? ` style="fill:${heatInk(heatOpacity)};font-weight:700"`
            : numericCol[c]
              ? ` style="fill:${heatInk(0)};font-weight:600"`
              : ` style="fill:${heatInk(0)};opacity:.82"`
          const counts = c === firstNum
          // A numeric cell that would ellipsise reads compact
          // (1,754,423 -> 1.75M, full value in <title>), never
          // "1,754,4…"; year cells stay whole at the shrunk font.
          const provisionalFs = Math.max(5, Math.min(10, rh - 1, (colW[c] - 4) / Math.max(1, String(shownCell).length * 0.58)))
          const fitted = fitText(String(shownCell), colW[c] - 4, provisionalFs)
          let compactCell = (fitted.includes('…') || (provisionalFs < 8 && Math.abs(num(cell)) >= 1000))
            && numericCol[c] && !yearLike && !Number.isNaN(num(cell))
            ? `${String(shownCell).match(/^[^\d\-.,\s]+/)?.[0] ?? ''}${compact(num(cell))}`
            : fitted
          // Still too wide for the column at a readable size: drop
          // the compact decimal (866.7K -> 867K) before shrinking
          // under 4px or ellipsising the value away ("866.…").
          if (compactCell.length * 4.5 * 0.58 > colW[c] - 4) {
            compactCell = compactCell.replace(/(-?\d+)\.(\d)([KMB])$/,
              (_m, whole: string, frac: string, unit: string) =>
                `${Number(whole) + (Number(frac) >= 5 ? Math.sign(Number(whole) || 1) : 0)}${unit}`)
          }
          // Font fits the compressed row AND the displayed text:
          // the old 5px floor left a compact "866.7K" wider than a
          // fit-shrunken column, so neighbouring cells overlapped
          // into one unreadable cascade. Shrink to the column
          // (3.2px floor, like the header) before ellipsising.
          const cellFs = Math.max(2.8, Math.min(10, rh - 1, (colW[c] - 4) / Math.max(1, compactCell.length * 0.58)))
          const displayCell = fitText(compactCell, colW[c] - 4, cellFs)
          const titleCell = (c > 0 || numericCol[c]) && !yearLike && !Number.isNaN(num(cell)) && String(cell).trim() !== '' && d.rows?.length
            ? formatSeriesValue(valueNameOf(c), num(cell), FORMATS[valueNameOf(c)], null, true) : shownCell
          return `${heat}<text x="${cellX(c)}" y="${tableTextBaseline(rowTop, rh, cellFs).toFixed(1)}"${anchor(c)} class="${counts ? 'bar-label' : 'l'}"${counts ? ` data-index="${i}" data-pos="${i}" data-src-index="${rowSrc[i] ?? i}" data-value="${num(cell)}" data-format="${esc(fmtStringFor(valueNameOf(c), num(cell)))}"` : ''}${cellStyle.replace('style="', `style="font-size:${cellFs.toFixed(1)}px;`)}><title>${esc(String(titleCell))}</title>${esc(displayCell)}</text>`
        }).join('')
      }).join('')
      if (hasTotalRow && geo.totalTop !== null) {
        const rowTop = geo.totalTop
        const totalH = geo.totalHeight
        // Font from the reserved band, not the compressed body row:
        // at the old rh-1 the grand total read at ~5px on the card
        // edge. A readable size also forces the compact unit
        // (1.56T) instead of an exact string spilling its column.
        const baseFs = Math.max(6, Math.min(11, totalH - 4))
        s += (geo.pinned
          ? `<line x1="${padX - 4}" y1="${rowTop}" x2="${padX + contentWidth + 4}" y2="${rowTop}" stroke="${PAL[0]}" stroke-width="1.5" opacity=".55"/>`
          : '')
          + `<rect${geo.pinned ? ' data-pinned-total="1"' : ''} x="${padX - 4}" y="${rowTop + 1}" width="${contentWidth + 8}" height="${Math.max(2, totalH - 3)}" rx="4" fill="${PAL[0]}" opacity="${geo.pinned ? '.22' : '.14'}"/>`
          + headers.map((hd, c) => {
            const v = alignedTotals[c]
            const text = c === totalLabelCol
              ? 'Total'
              : v !== null && numericCol[c] && !/^(year|id|code|rank)$/i.test(hd.trim())
                ? formatSeriesValue(valueNameOf(c), v, FORMATS[valueNameOf(c)], null, true)
                : ''
            if (!text) return ''
            // One display unit with the body (matrixCompact): exact
            // totals beside compact cells read as another magnitude
            // and crowded their neighbours. The label shrinks to
            // its column instead of ellipsising ("Tot…").
            const fitted = fitText(text, colW[c] - 4, baseFs)
            const display = (matrixCompact || fitted.includes('…')) && v !== null && numericCol[c]
              ? `${text.match(/^[^\d\-.,\s]+/)?.[0] ?? ''}${compact(v)}`
              : text
            // Same column shrink as body cells: the fixed 5px floor
            // let a compact total spill over its neighbours.
            const cellFs = Math.max(2.8, Math.min(baseFs, (colW[c] - 4) / Math.max(1, display.length * 0.58)))
            return `<text x="${cellX(c)}" y="${tableTextBaseline(rowTop, totalH, cellFs).toFixed(1)}"${anchor(c)} class="v" style="font-size:${cellFs.toFixed(1)}px;font-weight:700;fill:${heatInk(0)}"><title>${esc(text)}</title>${esc(fitText(display, colW[c] - 4, cellFs))}</text>`
          }).join('')
      }
      // Footer below the pinned total band, counting hidden BODY
      // rows only — the total is drawn, never part of "+N more".
      // A visible track + thumb beside the body rows (ending above
      // the total band) says more rows exist; the footer names how
      // many. Footer height is the geometry's reserve, so neither
      // covers the total nor the last body row.
      const hiddenRows = geo.hiddenRows
      if (hiddenRows <= 0) return s
      const footFs = Math.max(7, geo.footerHeight - 6)
      const trackTop = rowStart
      const trackBottom = geo.pinned && geo.totalTop !== null
        ? geo.totalTop : h - geo.footerHeight
      const trackH = Math.max(10, trackBottom - trackTop)
      const thumbH = Math.max(10, trackH * shown / Math.max(1, rows.length))
      return s
        + `<rect x="0" y="${h - geo.footerHeight}" width="${w}" height="${geo.footerHeight}" fill="${BG}"/>`
        + `<rect data-scrollbar-track="1" x="${w - 5}" y="${trackTop}" width="4" height="${trackH.toFixed(1)}" rx="2" fill="${PAL[0]}" opacity=".14"/>`
        + `<rect data-scrollbar-thumb="1" x="${w - 5}" y="${trackTop}" width="4" height="${thumbH.toFixed(1)}" rx="2" fill="${PAL[0]}" opacity=".55"/>`
        + `<text x="${w - padX - 4}" y="${h - 4}" text-anchor="end" class="l" style="font-size:${footFs.toFixed(1)}px">+${hiddenRows} more rows</text>`
    }
    case 'treemap': {
      // Squarified tiles (largest first): the old two-row strips
      // turned small categories into unlabelled slivers. Labels
      // shrink/wrap to the tile and never leave it; a tile too small
      // for its name shows its value, and the full name stays in
      // <title>. Bottom margin keeps tiles inside the card.
      const y = top + 8
      const W = Math.max(20, w - 24), H = Math.max(20, h - top - 24)
      const sortedAll = vals.map((v, i) => [Math.abs(v), labels[i], v, src(i)] as const).sort((a, b) => b[0] - a[0] || a[3] - b[3])
      const sorted = sortedAll.length > 12
        ? [...sortedAll.slice(0, 11), [sortedAll.slice(11).reduce((a, b) => a + b[0], 0), 'Other', sortedAll.slice(11).reduce((a, b) => a + b[2], 0), -1] as const]
        : sortedAll
      const weights = magTotal > 0 ? sorted.map((t) => t[0]) : sorted.map(() => 1)
      const tiles = treemapTiles(weights, W, H)
      return sorted.map(([, lab, v, orig], i) => {
        const tile = tiles[i]
        const x = 12 + tile.x, ry = y + tile.y, bw = tile.width, rh = tile.height
        const ink = tileInk(colorFor(i))
        const valueText = fmtSeries(d.series[0]?.name, v)
        let label = ''
        if (bw > 34 && rh > 26) {
          const singleFs = Math.min(11, (bw - 14) / Math.max(1, String(lab).length * 0.58))
          const [fs, lines] = singleFs >= 8
            ? [Math.round(singleFs * 10) / 10, [String(lab)]] as [number, string[]]
            : wrapLabel(String(lab), bw - 14, 11, 0.02)
          const maxLines = Math.max(1, Math.floor((rh - 12) / (fs + 2)))
          const shownLines = lines.filter((line) => !line.includes('…')).slice(0, maxLines)
          const valueFs = Math.max(8.5, Math.min(10, (bw - 14) / Math.max(1, valueText.length * 0.58)))
          const labelH = shownLines.length * (fs + 2)
          const fitsValue = rh > 16 + labelH + 12 && valueText.length * valueFs * 0.58 <= bw - 10
          label = shownLines.map((line, li) =>
            `<text x="${x + 7}" y="${ry + 16 + li * (fs + 2)}" style="fill:${ink}" font-size="${fs}" font-weight="700">${li === 0 ? `<title>${esc(String(lab))}: ${fmtSeries(d.series[0]?.name, v)}</title>` : ''}${esc(line)}</text>`).join('')
            + (fitsValue
              ? `<text class="bar-label" data-index="${i}" data-pos="${i}" data-src-index="${orig}" data-value="${v}" data-format="${esc(fmtStringFor(d.series[0]?.name, v))}" x="${x + 7}" y="${ry + 16 + labelH + 4}" style="fill:${ink}" font-size="${valueFs}">${esc(valueText)}</text>`
              : '')
        }
        if (!label && bw >= 30 && rh >= 18) {
          // Small tile: value (or short name, e.g. a year) at 8.5px
          // instead of no label at all.
          const short = String(lab).length <= 6 ? String(lab) : valueText
          const fs = Math.min(8.5, (bw - 8) / Math.max(1, short.length * 0.58))
          if (fs >= 7) {
            label = `<text x="${x + bw / 2}" y="${ry + rh / 2 + 3}" text-anchor="middle" style="fill:${ink}" font-size="${fs.toFixed(1)}" font-weight="700"><title>${esc(String(lab))}: ${fmtSeries(d.series[0]?.name, v)}</title>${esc(short)}</text>`
          }
        }
        return `<rect class="fade datum" data-index="${i}" data-pos="${i}" data-src-index="${orig}" data-value="${v}" style="animation-delay:${i * 50}ms" x="${x}" y="${ry}" width="${Math.max(1, bw - 3)}" height="${Math.max(1, rh - 3)}" rx="6" fill="${colorFor(i)}"><title>${esc(String(lab))}: ${fmtSeries(d.series[0]?.name, v)}</title></rect>${label}`
      }).join('')
    }
    case 'chord': case 'network': case 'decomposition': {
      // Chord with a two-dimension cross-tab draws real arcs + ribbons
      // from the matrix (node arc = in+out total, ribbon = cell flow),
      // not a hub with spokes that ignores the second dimension.
      const chordCt = id === 'chord' ? crossTab(d) : null
      if (chordCt) {
        const allNodes = [...new Set([...chordCt.rows, ...chordCt.cols])]
        const nodes = allNodes.slice(0, 12)
        const flowOf = (a: string, b: string) => Math.abs(chordCt.cells.get(cellKey(a, b)) ?? 0)
        const nodeTotal = nodes.map((n) => nodes.reduce((acc, m) => acc + flowOf(n, m) + flowOf(m, n), 0))
        const grand = nodeTotal.reduce((a, b) => a + b, 0) || 1
        const gap = 0.03
        const arcs: { a0: number; a1: number }[] = []
        let ang = -Math.PI / 2
        nodes.forEach((_, i) => {
          const sweep = Math.max(0.02, (nodeTotal[i] / grand) * Math.PI * 2 - gap)
          arcs.push({ a0: ang, a1: ang + sweep })
          ang += sweep + gap
        })
        const pt = (a: number, r: number) => `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`
        const used = nodes.map(() => 0)
        let flowPos = 0
        const ribbons = nodes.flatMap((a, ai) => nodes.map((b, bi) => {
          const v = chordCt.cells.get(cellKey(a, b))
          if (v === undefined || v === 0) return ''
          const wgt = Math.abs(v)
          const aSweep = (arcs[ai].a1 - arcs[ai].a0) * (nodeTotal[ai] ? wgt / nodeTotal[ai] : 0)
          const bSweep = (arcs[bi].a1 - arcs[bi].a0) * (nodeTotal[bi] ? wgt / nodeTotal[bi] : 0)
          const a0 = arcs[ai].a0 + used[ai]; used[ai] += aSweep
          const b0 = arcs[bi].a0 + used[bi]; used[bi] += bSweep
          const seen = chordCt.cellRows.get(cellKey(a, b))
          const color = DESIGN === 'Mono' ? monoFor(ai) : colorFor(ai)
          return `<path class="fade datum" data-index="${flowPos++}" data-pos="${flowPos++}" data-src-index="${seen && seen.count === 1 ? seen.first : -1}" data-value="${v}" style="animation-delay:${flowPos * 40}ms${DESIGN === 'Glow' ? ';filter:drop-shadow(0 0 5px rgba(17,141,255,.65))' : ''}" d="M${pt(a0, R)} A${R},${R} 0 0 1 ${pt(a0 + aSweep, R)} Q${cx},${cy} ${pt(b0 + bSweep, R)} A${R},${R} 0 0 1 ${pt(b0, R)} Q${cx},${cy} ${pt(a0, R)} Z" fill="${color}" opacity=".42"><title>${esc(a)} → ${esc(b)}: ${fmtSeries(chordCt.valueName, v)}</title></path>`
        })).join('')
        const arcSvg = nodes.map((n, i) => {
          const mid = (arcs[i].a0 + arcs[i].a1) / 2
          const cos = Math.cos(mid)
          const lx = Math.min(Math.max(cx + (R + 8) * cos, 4), w - 4)
          const ly = Math.min(Math.max(cy + (R + 8) * Math.sin(mid) + 3, top + 8), h - 4)
          const anchor = cos > 0.3 ? 'start' : cos < -0.3 ? 'end' : 'middle'
          const room = anchor === 'start' ? w - lx - 4 : anchor === 'end' ? lx - 4 : 80
          const color = DESIGN === 'Mono' ? monoFor(i) : colorFor(i)
          return `<path class="fade" d="M${pt(arcs[i].a0, R)} A${R},${R} 0 ${arcs[i].a1 - arcs[i].a0 > Math.PI ? 1 : 0} 1 ${pt(arcs[i].a1, R)}" fill="none" stroke="${color}" stroke-width="9"><title>${esc(n)}: ${fmtSeries(chordCt.valueName, (chordCt.rowTotals.get(n) ?? 0) + (chordCt.colTotals.get(n) ?? 0))}</title></path><text x="${lx}" y="${ly}" text-anchor="${anchor}" class="l"><title>${esc(n)}</title>${esc(fitText(n, Math.max(18, room), 10))}</text>`
        }).join('')
        const centreText = fmtSeries(chordCt.valueName, chordCt.total)
        const centreFs = Math.max(8, Math.min(15, (R * 0.9) / Math.max(1, centreText.length * 0.62)))
        return ribbons + arcSvg
          + `<text x="${cx}" y="${cy + centreFs * 0.36}" text-anchor="middle" class="pie-center" data-value="${chordCt.total}" data-format="${esc(fmtStringFor(chordCt.valueName, chordCt.total))}" data-label="${esc(chordCt.valueName)}" font-size="${centreFs.toFixed(1)}"><title>${esc(centreText)}</title>${esc(fitText(centreText, R * 0.95, centreFs))}</text>`
          + (allNodes.length > nodes.length ? `<text x="${w - 12}" y="${h - 6}" text-anchor="end" class="l">+${allNodes.length - nodes.length} more</text>` : '')
      }
      const nodes = labels.slice(0, 10)
      const pos = nodes.map((_, i) => {
        const ang = (i / Math.max(nodes.length, 1)) * Math.PI * 2 - Math.PI / 2
        return [cx + R * 0.82 * Math.cos(ang), cy + R * 0.82 * Math.sin(ang)] as const
      })
      let s = ''
      if (id === 'decomposition') {
        // Branch by the last text dimension, aggregated: Corporate
        // Spend exports (Var Plan, Sales Region, Period, IT Sub Area,
        // IT Area) and chartData labels by Sales Region, so every
        // branch read "Europe". IT Area is the decomposition level.
        const branchCol = (() => {
          const headers = d.headers ?? []
          const rows = d.rows ?? []
          if (headers.length < 3 || rows.length < 4) return -1
          for (let c = headers.length - 1; c >= 0; c--) {
            const uniq = new Set(rows.map((r) => r[c] ?? ''))
            const texty = rows.every((r) => (r[c] ?? '').trim() === '' || Number.isNaN(num(r[c] ?? '')))
            if (texty && uniq.size > 1 && uniq.size <= 12 && rows.length > uniq.size * 2) return c
          }
          return -1
        })()
        const valueCol = Math.max(0, (d.headers ?? []).indexOf(d.series[0]?.name ?? ''))
        const branches: [string, number][] = branchCol >= 0
          ? [...(d.rows ?? []).reduce((acc, r) => {
              const k = r[branchCol] ?? ''
              acc.set(k, (acc.get(k) ?? 0) + (Number.isNaN(num(r[valueCol] ?? '')) ? 0 : num(r[valueCol] ?? '')))
              return acc
            }, new Map<string, number>())].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 10)
          : nodes.map((lab, i) => [String(lab), vals[i] ?? 0] as [string, number])
        const branchTotal = branches.reduce((sum, [, v]) => sum + Math.abs(v), 0)
        // Geometry follows the card (fixed top+96 boxes overflowed short
        // visuals) and node ink follows each palette colour (white text
        // on Neon/Pastel fills was unreadable, the "dark" decomposition).
        const inkFor = (hex: string) => luminance(rgbOf(hex)) > 0.22 ? '#0b2a4a' : '#ffffff'
        const nodeW = Math.max(24, Math.min(96, (w - 24) / Math.max(branches.length, 1) - 8))
        const nodeH = Math.max(18, Math.min(48, (h - top) * 0.3))
        const nodeY = Math.max(top + 6, Math.min(Math.max(top + 44, top + (h - top) * 0.52), h - nodeH - 14))
        const boxW = Math.min(150, Math.max(64, w - 16))
        s += `<rect class="fade" x="${cx - boxW / 2}" y="${top + 6}" width="${boxW}" height="32" rx="8" fill="${PAL[0]}"/><text x="${cx - boxW / 2 + 10}" y="${top + 26}" class="pie-center-label" data-label="Total" fill="${inkFor(PAL[0])}" font-size="11" font-weight="700" style="fill:${inkFor(PAL[0])}">Total</text><text x="${cx + boxW / 2 - 10}" y="${top + 26}" text-anchor="end" class="pie-center" data-value="${total}" data-format="${esc(fmtStringFor(d.series[0]?.name, total))}" data-label="Total" fill="${inkFor(PAL[0])}" font-size="13" style="fill:${inkFor(PAL[0])}">${esc(fmtSeries(d.series[0]?.name, total))}</text>`
        s += branches.map(([lab, branchVal], i) => {
          const x = 12 + ((w - 24) * (i + 0.5)) / Math.max(branches.length, 1)
          const midY = (top + 38 + nodeY) / 2
          return `<path class="fade" d="M${cx},${top + 38} C${cx},${midY} ${x},${midY} ${x},${nodeY}" fill="none" stroke="${PAL[i % 10]}" stroke-width="${2 + 8 * (magTotal ? Math.abs(branchVal) / branchTotal : 0)}" opacity=".7"/><rect class="fade datum" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${branchVal}" style="animation-delay:${i * 50}ms" x="${Math.max(2, x - nodeW / 2)}" y="${nodeY}" width="${nodeW}" height="${nodeH}" rx="8" fill="${PAL[i % 10]}"><title>${esc(String(lab))}: ${fmtSeries(d.series[0]?.name, branchVal)}</title></rect><text x="${x}" y="${nodeY + nodeH / 2 - 2}" text-anchor="middle" fill="${inkFor(PAL[i % 10])}" font-size="10" font-weight="700"><title>${esc(String(lab))}</title>${esc(fitText(String(lab), nodeW - 8, 10))}</text><text class="bar-label" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${branchVal}" data-format="${esc(fmtStringFor(d.series[0]?.name, branchVal))}" x="${x}" y="${nodeY + nodeH / 2 + 13}" text-anchor="middle" fill="${inkFor(PAL[i % 10])}" font-size="10" style="fill:${inkFor(PAL[i % 10])}">${esc(fmtSeries(d.series[0]?.name, branchVal))}</text>`
        }).join('')
        return s + (branchCol < 0 && labels.length > branches.length ? `<text x="${w - 12}" y="${h - 6}" text-anchor="end" class="l">+${labels.length - branches.length} more</text>` : '')
      }
      s += pos.map((p, i) => `<path class="fade" d="M${cx},${cy} Q${(cx + p[0]) / 2},${(cy + p[1]) / 2} ${p[0]},${p[1]}" fill="none" stroke="${designColor(i)}" stroke-width="${1 + 5 * (Math.abs(vals[i]) / max)}" opacity=".45"/>`).join('')
      {
        const centreText = fmtSeries(d.series[0]?.name, total)
        const centreR = Math.max(17, Math.min(30, R * 0.24))
        const centreFs = Math.max(7, Math.min(11, (centreR * 1.8) / Math.max(1, centreText.length * 0.62)))
        s += `<circle class="fade" cx="${cx}" cy="${cy}" r="${centreR}" fill="#173f5f"/><text x="${cx}" y="${cy + centreFs * 0.36}" text-anchor="middle" class="pie-center" data-value="${total}" data-format="${esc(fmtStringFor(d.series[0]?.name, total))}" data-label="${esc(d.series[0]?.name ?? 'Total')}" font-size="${centreFs.toFixed(1)}" style="fill:#fff"><title>${esc(centreText)}</title>${esc(fitText(centreText, centreR * 1.85, centreFs))}</text>`
      }
      s += pos.map((p, i) => {
        const r = 9 + 15 * (Math.abs(vals[i]) / max)
        return `<circle class="pop datum" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${vals[i]}" style="animation-delay:${i * 60}ms${DESIGN === 'Glow' ? ';filter:drop-shadow(0 0 6px rgba(17,141,255,.65))' : ''}" cx="${p[0]}" cy="${p[1]}" r="${r}" fill="${designColor(i)}"><title>${esc(String(nodes[i]))}: ${fmtSeries(d.series[0]?.name, vals[i])}</title></circle><text x="${p[0]}" y="${p[1] + 3}" text-anchor="middle" fill="#fff" font-size="9" font-weight="700"><title>${esc(String(nodes[i]))}</title>${esc(fitText(String(nodes[i]), r * 1.7, 9))}</text>`
      }).join('')
      return s + (labels.length > nodes.length ? `<text x="${w - 12}" y="${h - 6}" text-anchor="end" class="l">+${labels.length - nodes.length} more</text>` : '')
    }
    case 'bullet': case 'lollipop': {
      const shown = Math.min(vals.length, fitRows(16))
      const rh = (h - top - 14) / Math.max(shown, 1)
      const lx = Math.min(118, w * 0.32), tw = Math.max(20, w - lx - 52)
      return vals.slice(0, shown).map((v, i) => {
        const y = top + 8 + i * rh + rh / 2
        const x2 = lx + (tw * Math.abs(v)) / max
        const target = vals2[i] !== undefined ? Math.abs(vals2[i]) : max * 0.8
        const tx = lx + (tw * Math.min(target, max)) / max
        const title = `${esc(String(labels[i] ?? ''))}: ${fmtSeries(d.series[0]?.name, v)}${id === 'bullet' ? ` · target ${fmtSeries(d.series[1]?.name ?? d.series[0]?.name, target)}` : ''}`
        const bar = id === 'bullet'
          ? `<rect x="${lx}" y="${y - rh * 0.32}" width="${tw}" height="${Math.max(2, rh * 0.64)}" rx="4" fill="rgba(100,116,139,.18)"/><rect class="fade datum" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${v}" style="animation-delay:${i * 40}ms" x="${lx}" y="${y - rh * 0.2}" width="${Math.max(1, x2 - lx)}" height="${Math.max(2, rh * 0.4)}" rx="3" fill="${PAL[i % 10]}"><title>${title}</title></rect><line x1="${tx}" y1="${y - rh * 0.42}" x2="${tx}" y2="${y + rh * 0.42}" stroke="#173f5f" stroke-width="3"/>`
          : `<line class="fade" x1="${lx}" y1="${y}" x2="${x2}" y2="${y}" stroke="${PAL[i % 10]}" stroke-width="3"/><circle class="pop datum" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${v}" style="animation-delay:${i * 40}ms" cx="${x2}" cy="${y}" r="7" fill="${PAL[i % 10]}"><title>${title}</title></circle>`
        return `<text x="${lx - 8}" y="${y + 3}" text-anchor="end" class="l"><title>${esc(String(labels[i] ?? ''))}</title>${esc(fitText(String(labels[i] ?? ''), lx - 14, 10))}</text>${bar}<text class="bar-label" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${v}" data-format="${esc(fmtStringFor(d.series[0]?.name, v))}" x="${w - 12}" y="${y + 3}" text-anchor="end">${esc(fmtSeries(d.series[0]?.name, v))}</text>`
      }).join('') + moreNote(shown)
    }
    case 'calendar': {
      const lay = calendarLayout(labels.map(String), w, h, top)
      const fill = DESIGN === 'Mono' ? '#52525b' : PAL[6]
      const heads = lay.headers.map((hd, i) =>
        `<text x="${12 + i * lay.cw + lay.cw / 2}" y="${top + 16}" text-anchor="middle" class="l">${hd}</text>`).join('')
      const empties = lay.empties.map((c) =>
        `<rect class="calendar-empty" x="${c.x + 1.5}" y="${c.y + 1.5}" width="${Math.max(1, c.cw - 3)}" height="${Math.max(1, c.ch - 3)}" rx="3" fill="rgba(100,116,139,.12)"/>`).join('')
      const cells = lay.cells.map((c) => {
        const v = vals[c.i]
        return `<rect class="fade datum" data-index="${c.i}" data-pos="${c.i}" data-src-index="${src(c.i)}" data-value="${v}" style="animation-delay:${c.i * 25}ms${DESIGN === 'Glow' ? ';filter:drop-shadow(0 0 5px rgba(34,160,107,.7))' : ''}" x="${c.x + 1.5}" y="${c.y + 1.5}" width="${Math.max(1, c.cw - 3)}" height="${Math.max(1, c.ch - 3)}" rx="3" fill="${fill}" opacity="${0.12 + 0.88 * (Math.abs(v) / max)}"><title>${esc(String(labels[c.i] ?? ''))}: ${fmtSeries(d.series[0]?.name, v)}</title></rect>`
      }).join('')
      // Scale legend in the cell colour/opacity ramp (the category legend
      // used palette colours the cells never had).
      const steps = [0.12, 0.34, 0.56, 0.78, 1]
      const nameW = Math.min(w * 0.3, 90)
      const stepsX = 18 + nameW
      const stepW = Math.max(7, Math.min(16, (w - stepsX - 64) / steps.length))
      const scale = `<text x="12" y="${h - 8}" class="l">${esc(fitText(`${d.series[0]?.name ?? 'Value'} low`, nameW, 10))}</text>`
        + steps.map((o, i) => `<rect x="${stepsX + i * stepW}" y="${h - 17}" width="${Math.max(4, stepW - 3)}" height="9" rx="2" fill="${fill}" opacity="${o}"/>`).join('')
        + `<text x="${w - 8}" y="${h - 8}" text-anchor="end" class="l">${esc(fitText(`high ${fmtSeries(d.series[0]?.name, max)}`, 62, 10))}</text>`
      return heads + empties + cells + scale
    }
    case 'wordcloud': {
      // Flow layout (largest first): pseudo-random placement overlapped
      // badly in short-wide visuals. Estimate word widths, wrap rows.
      const placed = wordcloudLayout(d, w, h, top)
      const out = placed.map((it, pos) =>
        `<text class="pop datum" data-index="${pos}" data-pos="${pos}" data-src-index="${src(it.i)}" data-value="${it.v}" style="animation-delay:${it.i * 70}ms" x="${it.x}" y="${it.y + it.fs}" font-size="${it.fs}" font-weight="800" fill="${colorFor(it.i)}" opacity=".9"><title>${esc(String(labels[it.i] ?? ''))}: ${fmtSeries(d.series[0]?.name, it.v)}</title>${esc(it.text)}</text>`).join('')
      return out + (placed.length < vals.length ? `<text x="${w - 12}" y="${h - 6}" text-anchor="end" class="l">+${vals.length - placed.length} more</text>` : '')
    }
    case 'parallel': {
      const axesN = Math.max(d.series.length, 2)
      const ax = (c: number) => 50 + ((w - 100) * c) / (axesN - 1)
      const axisSlot = axesN > 1 ? (w - 100) / (axesN - 1) : w - 100
      let s = d.series.map((sr, c) => `<line x1="${ax(c)}" y1="${top + 18}" x2="${ax(c)}" y2="${h - 34}" stroke="rgba(100,116,139,.4)"/><text x="${ax(c)}" y="${h - 16}" text-anchor="middle" class="l"><title>${esc(sr.name)}</title>${esc(fitText(sr.name, Math.max(24, axisSlot - 6), 10))}</text>`).join('')
      s += labels.map((lab, i) => {
        const p = d.series.map((sr, c) => {
          const smin = Math.min(...sr.values), smax = Math.max(...sr.values)
          return [ax(c), top + 18 + Math.max(10, h - top - 52) * (1 - ((sr.values[i] ?? 0) - smin) / ((smax - smin) || 1))] as const
        })
        return `<path class="line datum" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${d.series[0]?.values[i] ?? 0}" style="animation-delay:${i * 50}ms" d="${pathOf(p as [number, number][])}" fill="none" stroke="${PAL[i % 10]}" stroke-width="2" opacity=".75"><title>${esc(String(lab))}: ${d.series.map((sr) => `${esc(sr.name)} ${fmtSeries(sr.name, sr.values[i] ?? 0)}`).join(' · ')}</title></path>`
      }).join('')
      return s
    }
    case 'stream': case 'horizon': case 'ridge': {
      if (id === 'stream') {
        const multi = d.series.length > 1
        const layers = d.series.map((sr) => ({ name: sr.name, values: sr.values.map(Math.abs) }))
        const stacked = vals.map((_, i) => layers.reduce((acc, x) => acc + (x.values[i] ?? 0), 0))
        // Axis and geometry share the stacked-total domain: the axis used
        // the first series' max while layers were drawn to 1.9x it, so
        // three series of 100 clipped above the plot (y < 0).
        const domain = Math.max(...stacked, 1e-9)
        const a = axes(w, h, multi ? top + 16 : top, domain, labels, 0, false, d.series[0]?.name)
        const topEdge = pts(stacked, a.L, a.pw, a.T, a.ph, domain)
        return (multi ? seriesLegend(d.series.map((sr) => sr.name), PAL, w, top + 10) : '') + a.s + layers.map((sr, li) => {
          const topP = pts(sr.values.map((v, i) => v + layers.slice(0, li).reduce((acc, x) => acc + (x.values[i] ?? 0), 0)), a.L, a.pw, a.T, a.ph, domain)
          const botP = pts(layers.slice(0, li).reduce((acc, x) => acc.map((v, i) => v + (x.values[i] ?? 0)), vals.map(() => 0)), a.L, a.pw, a.T, a.ph, domain).reverse()
          const fill = DESIGN === 'Mono' ? monoFor(li) : PAL[li % 10]
          return `<path class="fade" style="animation-delay:${li * 90}ms${DESIGN === 'Glow' ? ';filter:drop-shadow(0 0 6px rgba(17,141,255,.65))' : ''}" d="${pathOf(topP)} ${botP.map((q) => `L${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(' ')} Z" fill="${fill}" opacity="${DESIGN === 'Mono' ? 0.45 + li * 0.18 : 0.75}"><title>${esc(sr.name)}</title></path>`
        }).join('')
          + topEdge.map((q, i) => `<circle class="pop datum" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${vals[i]}" style="animation-delay:${i * 40}ms" cx="${q[0]}" cy="${q[1]}" r="3" fill="${PAL[0]}" stroke="#fff" stroke-width="1.5"><title>${esc(String(labels[i] ?? ''))}: ${d.series.map((sr) => `${esc(sr.name)} ${fmtSeries(sr.name, sr.values[i] ?? 0)}`).join(' · ')}</title></circle>`).join('')
      }
      const bands = id === 'horizon' ? 3 : Math.min(d.series.length, 6)
      const bh = Math.max(8, (h - top - 30) / bands)
      const bandSvg = Array.from({ length: bands }, (_, b) => {
        const slice = id === 'ridge' ? (d.series[b]?.values ?? vals).map(Math.abs) : mag.map((v) => Math.min(max / bands, Math.max(0, v - (max * b) / bands)))
        const p = pts(slice, 52, Math.max(20, w - 70), top + 8 + b * bh, Math.max(4, bh - 6), max / (id === 'horizon' ? bands : 1))
        const datumPts = (id === 'ridge' || b === 0)
          ? p.map((q, i) => `<circle class="pop datum" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${id === 'ridge' ? (d.series[b]?.values[i] ?? 0) : vals[i]}" style="animation-delay:${i * 40}ms" cx="${q[0]}" cy="${q[1]}" r="2.5" fill="${PAL[b % 10]}" stroke="#fff"><title>${esc(String(labels[i] ?? ''))}: ${fmtSeries(id === 'ridge' ? d.series[b]?.name : d.series[0]?.name, id === 'ridge' ? (d.series[b]?.values[i] ?? 0) : vals[i])}</title></circle>`).join('')
          : ''
        return `<path class="fade" style="animation-delay:${b * 80}ms" d="${pathOf(p)} L${w - 18},${top + 8 + (b + 1) * bh} L52,${top + 8 + (b + 1) * bh} Z" fill="${PAL[b % 10]}" opacity="${0.35 + b * 0.18}"/><text x="46" y="${top + 8 + b * bh + bh / 2}" text-anchor="end" class="l">${id === 'ridge' ? esc(fitText(String(d.series[b]?.name ?? ''), 40, 10)) : `band ${b + 1}`}</text>${datumPts}`
      }).join('')
      return bandSvg + (id === 'ridge' && d.series.length > bands
        ? `<text x="${w - 12}" y="${h - 6}" text-anchor="end" class="l">+${d.series.length - bands} more series</text>` : '')
    }
    case 'rose': {
      // Rose Donut: equal sectors, petal length proportional to the
      // value (radius linear, not sqrt), annular sectors around a
      // real donut hole that carries the counting centre.
      const n = vals.length
      const legendRows = legendLayout(labels, w, h).rows
      const legendH = legendRows * 15 + 10
      const R = Math.max(12, Math.min(w, h - top - legendH) / 2 - (DESIGN === 'Glow' ? 18 : 10))
      // Hole wide enough for the counting centre (value + label)
      // without spilling over the petals in a short editor visual.
      const hole = Math.max(16, R * 0.42)
      const cy = top + (h - top - legendH) / 2
      const pt = (r: number, a: number) => `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`
      return vals.map((v, i) => {
        const gap = Math.min(0.035, Math.PI / Math.max(n, 1) * 0.18)
        const a0 = (i / n) * Math.PI * 2 - Math.PI / 2 + gap, a1 = ((i + 1) / n) * Math.PI * 2 - Math.PI / 2 - gap
        const r = hole + (R - hole) * (Math.abs(v) / max)
        const share = magTotal > 0 ? ((Math.abs(v) / magTotal) * 100).toFixed(1) : '0.0'
        const fill = roseColor(i)
        const glow = DESIGN === 'Glow' ? `;filter:drop-shadow(0 0 7px ${fill})` : ''
        return `<path class="pop datum" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${v}" data-radius="${r.toFixed(1)}" data-hole="${hole.toFixed(1)}" style="animation-delay:${i * 60}ms${glow}" d="M${pt(hole, a0)} L${pt(r, a0)} A${r.toFixed(1)},${r.toFixed(1)} 0 0 1 ${pt(r, a1)} L${pt(hole, a1)} A${hole.toFixed(1)},${hole.toFixed(1)} 0 0 0 ${pt(hole, a0)} Z" fill="${fill}" opacity="1" stroke="${BG}" stroke-width="2"><title>${esc(String(labels[i] ?? ''))}: ${fmtSeries(d.series[0]?.name, v)} · ${share}%</title></path>`
      }).join('')
        + (() => {
          const centreText = fmtSeries(d.series[0]?.name, total)
          const centreFs = Math.max(8, Math.min(15, (hole * 1.8) / Math.max(1, centreText.length * 0.62)))
          const labelText = d.series[0]?.name ?? 'Total'
          const labelFs = Math.max(7, Math.min(10, (hole * 1.8) / Math.max(1, labelText.length * 0.58)))
          const label = hole >= 20 ? `<text class="pie-center-label" x="${cx}" y="${cy + Math.max(11, centreFs)}" text-anchor="middle" font-size="${labelFs.toFixed(1)}">${esc(fitText(labelText, hole * 1.85, labelFs))}</text>` : ''
          return `<text class="pie-center" data-value="${total}" data-format="${esc(fmtStringFor(d.series[0]?.name, total))}" data-label="${esc(labelText)}" x="${cx}" y="${cy}" text-anchor="middle" font-size="${centreFs.toFixed(1)}"><title>${esc(centreText)}</title>${esc(fitText(centreText, hole * 1.85, centreFs))}</text>${label}`
        })()
        + legend(labels, vals, w, h, d.series[0]?.name, true, labels.map((_, i) => roseColor(i)), { indices: labels.map((_, i) => src(i)) })
    }
    case 'activity': {
      const semi = DESIGN === 'Semi', sweep = DESIGN === '270°' ? 0.75 : semi ? 0.5 : 1
      const legendRows = legendLayout(labels, w, h).rows
      const legendH = legendRows * 15 + 10
      const plotH = Math.max(20, h - top - legendH)
      // Semi is a half-disc: centre it in the plot area instead of
      // centring the full circle and leaving the bottom half empty.
      const R = semi
        ? Math.max(12, Math.min(w / 2 - 10, plotH - 8))
        : Math.max(12, Math.min(w, plotH) / 2 - 10)
      const cy = semi ? top + plotH / 2 + R / 2 : top + plotH / 2
      const shown = vals.slice(0, 6)
      const stroke = Math.max(3, Math.min(11, R * 0.13, shown.length > 1 ? (R * 0.75) / shown.length : 11))
      const rings = shown.map((v, i) => {
        const r = Math.max(stroke, R * (1 - i * 0.15) - stroke / 2), c = 2 * Math.PI * r
        const frac = Math.abs(v) / max
        const arcLen = c * sweep * frac
        // Pattern fill: dashes only along the value arc, then one big
        // gap — the pattern used to run the full sweep at any value.
        let dash = `${arcLen} ${c}`
        if (DESIGN === 'Pattern fill') {
          const parts: number[] = []
          let left = arcLen
          while (left > 0) { parts.push(Math.min(3, left)); left -= 3; if (left > 0) { parts.push(Math.min(7, left)); left -= 7 } }
          if (parts.length % 2) parts.push(0)
          dash = [...parts, c].join(' ')
        }
        return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(100,116,139,.18)" stroke-width="${stroke}" stroke-dasharray="${c * sweep} ${c}" transform="rotate(${semi ? 180 : -90} ${cx} ${cy})"/><circle class="fade datum" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${v}" style="animation-delay:${i * 70}ms" cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${colorFor(i)}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${dash}" transform="rotate(${semi ? 180 : -90} ${cx} ${cy})"><title>${esc(String(labels[i] ?? ''))}: ${fmtSeries(d.series[0]?.name, v)} · ${((frac) * 100).toFixed(0)}% of max</title></circle>`
      }).join('')
      const centreText = fmtSeries(d.series[0]?.name, total)
      const innerR = Math.max(10, R * (1 - Math.max(0, shown.length - 1) * 0.15) - stroke)
      const centreFs = Math.max(8, Math.min(15, (innerR * 1.8) / Math.max(1, centreText.length * 0.62)))
      const centreY = semi ? cy - Math.max(10, R * 0.22) : cy
      const centre =
        `<text class="pie-center" data-value="${total}" data-format="${esc(fmtStringFor(d.series[0]?.name, total))}" data-label="${esc(d.series[0]?.name ?? 'Total')}" x="${cx}" y="${centreY}" text-anchor="middle" font-size="${centreFs.toFixed(1)}"><title>${esc(centreText)}</title>${esc(fitText(centreText, innerR * 1.85, centreFs))}</text><text class="pie-center-label" x="${cx}" y="${centreY + 15}" text-anchor="middle">${esc(fitText(d.series[0]?.name ?? 'Total', innerR * 1.7, 10))}</text>`
      // Ring fraction is value/max; the legend says so ("% of max")
      // instead of implying a share of the total.
      return rings + centre + legend(labels, vals, w, h, d.series[0]?.name, 'max', undefined, { indices: labels.map((_, i) => src(i)) })
    }
    case 'linear': {
      const vertical = (DESIGN ?? '').includes('Vertical')
      const shown = vertical ? Math.min(vals.length, Math.max(1, Math.floor((w - 40) / 26))) : Math.min(vals.length, fitRows(18))
      const rh = (h - top - 14) / Math.max(shown, 1)
      const lx = Math.min(118, w * 0.32), tw = Math.max(20, w - lx - 52)
      return vals.slice(0, shown).map((v, i) => {
        const f = Math.abs(v) / max
        if (vertical) {
          const bw = Math.max(14, (w - 40) / Math.max(shown, 1)), x = 20 + i * bw, bh = Math.max(20, h - top - 44)
          return `<rect x="${x + 4}" y="${top + 8}" width="${Math.max(4, bw - 10)}" height="${bh}" rx="8" fill="rgba(100,116,139,.18)"/><rect class="fade datum" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${v}" style="animation-delay:${i * 40}ms" x="${x + 4}" y="${top + 8 + bh * (1 - f)}" width="${Math.max(4, bw - 10)}" height="${Math.max(1, bh * f)}" rx="8" fill="${PAL[i % 10]}"><title>${esc(String(labels[i] ?? ''))}: ${fmtSeries(d.series[0]?.name, v)}</title></rect><text x="${x + bw / 2}" y="${h - 12}" text-anchor="middle" class="l"><title>${esc(String(labels[i] ?? ''))}</title>${esc(fitText(String(labels[i] ?? ''), bw - 2, 10))}</text>`
        }
        const y = top + 8 + i * rh
        const inner = DESIGN === 'Bar in Bar'
          ? `<rect x="${lx}" y="${y + rh * 0.18}" width="${tw}" height="${Math.max(2, rh * 0.64)}" rx="6" fill="rgba(100,116,139,.2)"/><rect class="fade datum" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${v}" style="animation-delay:${i * 40}ms" x="${lx}" y="${y + rh * 0.3}" width="${Math.max(1, tw * f)}" height="${Math.max(2, rh * 0.4)}" rx="4" fill="${PAL[i % 10]}"/>`
          : DESIGN === 'Thermometer'
            ? `<circle cx="${lx + 14}" cy="${y + rh / 2}" r="${Math.max(3, rh * 0.34)}" fill="${PAL[i % 10]}"/><rect x="${lx + 14}" y="${y + rh * 0.34}" width="${Math.max(10, tw - 14)}" height="${Math.max(2, rh * 0.32)}" rx="${rh * 0.16}" fill="rgba(100,116,139,.2)"/><rect class="fade datum" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${v}" style="animation-delay:${i * 40}ms" x="${lx + 14}" y="${y + rh * 0.34}" width="${Math.max(1, (tw - 14) * f)}" height="${Math.max(2, rh * 0.32)}" rx="${rh * 0.16}" fill="${PAL[i % 10]}"/>`
            : DESIGN === 'Cylinder'
              ? `<rect x="${lx}" y="${y + rh * 0.16}" width="${tw}" height="${Math.max(2, rh * 0.68)}" rx="${rh * 0.34}" fill="rgba(100,116,139,.2)"/><rect class="fade datum" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${v}" style="animation-delay:${i * 40}ms" x="${lx}" y="${y + rh * 0.16}" width="${Math.max(1, tw * f)}" height="${Math.max(2, rh * 0.68)}" rx="${rh * 0.34}" fill="${PAL[i % 10]}" opacity=".85"/><ellipse cx="${lx + tw * f}" cy="${y + rh / 2}" rx="6" ry="${Math.max(2, rh * 0.34)}" fill="${PAL[i % 10]}"/>`
              : `<rect x="${lx}" y="${y + rh * 0.24}" width="${tw}" height="${Math.max(2, rh * 0.52)}" rx="7" fill="rgba(100,116,139,.18)"/><rect class="fade datum" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${v}" style="animation-delay:${i * 40}ms" x="${lx}" y="${y + rh * 0.24}" width="${Math.max(1, tw * f)}" height="${Math.max(2, rh * 0.52)}" rx="7" fill="${PAL[i % 10]}"/>`
        return `<text x="${lx - 8}" y="${y + rh / 2 + 3}" text-anchor="end" class="l"><title>${esc(String(labels[i] ?? ''))}</title>${esc(fitText(String(labels[i] ?? ''), lx - 14, 10))}</text>${inner}<text class="bar-label" data-index="${i}" data-pos="${i}" data-src-index="${src(i)}" data-value="${v}" data-format="${esc(fmtStringFor(d.series[0]?.name, v))}" x="${w - 12}" y="${y + rh / 2 + 3}" text-anchor="end">${esc(fmtSeries(d.series[0]?.name, v))}</text>`
      }).join('') + moreNote(shown)
    }
    case 'datepicker': case 'slicerpanel': {
      // Slicer rectangles are short (a Year slicer is ~39px tall in Edit):
      // pills must fit the rectangle, not a fixed 32px row + footer that
      // spilled over the visuals below. Title is the panel's own label.
      // No fake selection: the panel does not know the slicer's current
      // value, so no pill is highlighted (2024 looked selected while the
      // page was filtered to 2025). Filtering stays with the fidelity slicer.
      const { availH, showLabel, labelH, footerH, cols, pillH, shown, bw, gap, pad, font } = slicerLayout(id, labels.map(String), w, h, top, TITLE)
      const [titleFs, titleText] = showLabel ? fitLabel((TITLE ?? '').toUpperCase(), w - pad * 2, font * 0.92, 0.06) : [font, '']
      let s = showLabel ? `<text x="${pad}" y="${top + labelH - 5}" font-size="${titleFs}" font-weight="700" letter-spacing=".06em" fill="#64748b"><title>${esc(TITLE ?? '')}</title>${esc(titleText)}</text>` : ''
      s += shown.map((p, i) => {
        const x = pad + (i % cols) * (bw + gap), y = top + labelH + Math.floor(i / cols) * (pillH + gap)
        const [pillFs, pillText] = fitLabel(p, bw - 10, font, 0)
        return `<rect class="fade datum" data-index="${i}" data-pos="${i}" data-src-index="${id === 'datepicker' ? i : src(i)}" data-value="${id === 'datepicker' ? 0 : (vals[i] ?? 1)}" style="animation-delay:${i * 40}ms" x="${x}" y="${y}" width="${Math.max(10, bw)}" height="${pillH}" rx="${Math.min(24, pillH / 2)}" fill="${id === 'datepicker' && i === 0 ? PAL[0] : 'rgba(100,116,139,.14)'}"><title>${esc(p)}${id === 'slicerpanel' && d.series.length ? `: ${fmtSeries(d.series[0]?.name, vals[i] ?? 0)}` : ''}</title></rect><text x="${x + bw / 2}" y="${y + pillH / 2 + pillFs * 0.36}" text-anchor="middle" font-size="${pillFs}" font-weight="700" fill="${id === 'datepicker' && i === 0 ? '#fff' : '#64748b'}">${esc(pillText)}</text>`
      }).join('')
      if (id === 'datepicker' && availH >= 120) {
        const a = axes(w, h, top + labelH + pillH + 26, hi || 1, labels, lo)
        s += a.s + `<path class="line" d="${pathOf(pts(vals, a.L, a.pw, a.T, a.ph, hi || 1, lo))}" fill="none" stroke="${PAL[0]}" stroke-width="2.5"/>`
        s += `<text x="12" y="${top + labelH + pillH + 20}" class="l">${esc(String(labels[0] ?? ''))} – ${esc(String(labels[labels.length - 1] ?? ''))}</text>`
      } else if (footerH) {
        s += `<text x="12" y="${h - 8}" class="l">Multi-select panel — filtering stays with the fidelity slicer</text>`
      }
      if (id === 'slicerpanel' && labels.length > shown.length)
        s += `<text x="${w - 12}" y="${h - 6}" text-anchor="end" class="l">+${labels.length - shown.length} more</text>`
      return s
    }
    case 'pictogram': {
      // Waffle: 100 cells apportioned across EVERY category (largest
      // remainder), in drawn order (share, or chronological for dates —
      // renderAnimated already ordered the data; hover mirrors it).
      const exact = vals.map((v) => (magTotal > 0 ? (Math.abs(v) / magTotal) * 100 : 100 / Math.max(vals.length, 1)))
      const cells = exact.map(Math.floor)
      let rest = 100 - cells.reduce((a, b) => a + b, 0)
      const byRemainder = exact.map((v, i) => [v - cells[i], i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1])
      for (const [, i] of byRemainder) { if (rest <= 0) break; cells[i]++; rest-- }
      const owner: number[] = []
      cells.forEach((n, i) => { for (let k = 0; k < n; k++) owner.push(i) })
      const legendRows = legendLayout(labels, w, h).rows
      const gridH = Math.max(20, h - top - legendRows * 15 - 28)
      // Square waffle even on wide cards: one cell size both axes,
      // centred in the card.
      const side = Math.min(w - 48, gridH)
      const cell = side / 10
      const ox = (w - side) / 2, oy = top + 12 + (gridH - side) / 2
      const r = Math.max(2.5, Math.min(8, cell * 0.36))
      const dots = Array.from({ length: 100 }, (_, i) => {
        const x = ox + (i % 10) * cell + cell / 2, y = oy + Math.floor(i / 10) * cell + cell / 2
        const o = owner[i]
        return o === undefined
          ? `<circle class="pop" style="animation-delay:${i * 12}ms" cx="${x}" cy="${y}" r="${r}" fill="rgba(100,116,139,.22)"/>`
          : `<circle class="pop datum" data-index="${o}" data-pos="${o}" data-src-index="${src(o)}" data-value="${vals[o]}" style="animation-delay:${i * 12}ms${DESIGN === 'Glow' ? ';filter:drop-shadow(0 0 4px rgba(17,141,255,.65))' : ''}" cx="${x}" cy="${y}" r="${r}" fill="${designColor(o)}"><title>${esc(String(labels[o] ?? ''))}: ${fmtSeries(d.series[0]?.name, vals[o])} · ${exact[o].toFixed(1)}%</title></circle>`
      }).join('')
      return dots + legend(labels, vals, w, h, d.series[0]?.name, true, labels.map((_, i) => designColor(i)), { indices: labels.map((_, i) => src(i)) })
    }
    default:
      return renderBody('bar', d, w, h, top, variant)
  }
}

/** Globe legend layout, shared by the SVG globe and its hover centres
 * so the reserved band and the drawn band agree. Entries rank by
 * value (largest first): alphabetical order hid Seattle, the largest
 * store, behind "+7 more" on the unfiltered Store map. Two columns
 * under 480px so "Salt Lake City $26.5K" keeps its value. */
/** SVG globe geometry, shared by the render and its hover centres
 * (they disagreed: hover still used the old 52% panel column).
 * The legend drawn under the sphere is ONE line (gradient/bucket
 * strip at h-17), so reserve 24px for it — reserving the multi-row
 * legendH (up to 70px) shrank the disc to ~120px in the 360x240
 * default visual. Panel capped at 40% of the card. */
function globeSvgLayout(w: number, h: number, top: number) {
  // No 64px panel / 40px disc floors: on a 90px card they summed
  // past the card and the panel covered the disc's right half.
  const pw = Math.min(172, w * 0.56, Math.max(24, w - 16))
  // Disc fits left of the panel; pin heads are clamped clear of
  // the panel at draw time (below), so no stem reserve is needed
  // here — reserving it shrank the small-card disc to a marble.
  const avail = Math.max(16, w - pw - 16)
  const R = Math.max(6, Math.min(avail, h - top - 24) / 2 - 4)
  return { pw, avail, gcx: avail / 2 + 4, R, cy: top + (h - top - 24) / 2 }
}

function globeLegendLayout(labels: string[], vals: number[], w: number, h: number) {
  const order = labels.map((_, i) => i)
    .sort((a, b) => Math.abs(vals[b] ?? 0) - Math.abs(vals[a] ?? 0) || a - b)
  const perRow = w >= 480 ? 3 : w >= 220 ? 2 : 1
  const maxRows = Math.max(1, Math.floor((h - 70) / 15))
  const shownCount = Math.min(labels.length, 8, perRow * maxRows)
  const rows = Math.ceil(shownCount / perRow)
  return { order, perRow, shownCount, rows, legendH: rows * 15 + 10 }
}

/** Non-geographic globe fallback layout, shared by the SVG list and
 * hover centres so a click/hover lands on the row actually drawn. */
export function geoListLayout(count: number, w: number, h: number, top: number, note = GEO_NOTE_PINS) {
  const compact = h - top < 110
  // The note reads whole: shrink it to one line first (9.3px on a
  // 305px card), wrap on word boundaries below the 8.5px floor —
  // never "…so no map is dra…". Reserve one 13px band per line so
  // rows and hover centres start below the last line; wrapping
  // unconditionally ate two Store-map rows.
  const noteFs = Math.round(Math.max(8.5, Math.min(10,
    (w - 24) / Math.max(note.length * 0.58, 1))) * 10) / 10
  const noteLines = compact ? 0 : wrapGeoNote(note, w - 24, noteFs).length
  const y0 = top + (compact ? 18 : 27 + noteLines * 13)
  let avail = Math.max(13, h - y0 - 6)
  let shown = Math.max(1, Math.min(count, Math.floor(avail / 13) || 1))
  if (count > shown) {
    // The "+N more" footer needs its own band: rows filled to
    // h-6 and the footer baseline sat on the last row.
    avail = Math.max(13, avail - 14)
    shown = Math.max(1, Math.min(count, Math.floor(avail / 13) || 1))
  }
  const rowH = Math.min(36, avail / Math.max(shown, 1))
  return { shown, rowH, y0, compact, w, noteLines, noteFs }
}

/** Estimated text width (0.58em average glyph, as fitText). */
const textW = (s: string, fontSize: number): number => s.length * fontSize * 0.58
/** Shrink the font (floor 8px) before fitText truncates. */
const shrinkFs = (s: string, avail: number, base: number): number =>
  Math.round(Math.max(8, Math.min(base, avail / Math.max(s.length * 0.58, 1))) * 10) / 10
/** Diagonal hatch pattern def shared by the geo fallbacks. */
const geoHatchDefs = (): string =>
  `<defs><pattern id="${GRAD}geo-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">` +
  `<line x1="0" y1="0" x2="0" y2="7" stroke="#173f5f" stroke-width="1.8" opacity=".55"/></pattern></defs>`

/** Honest list for globe categories that are not places: ranked bars
 * filling the tile, every shown row cross-filters its category
 * (data-legend-index), no sphere, pins or facing panel invented. */
function geoListSvg(
  labels: string[], vals: number[], indices: number[],
  seriesName: string | undefined, w: number, h: number, top: number,
  note = GEO_NOTE_PINS, grandTotal?: number | null,
): string {
  // Header + shares count the engine grand total like the island
  // map: the SVG fallback summed grouped distinct counts instead.
  const rows = geoFallbackRows(labels.map((label, i) => ({
    label: String(label), value: vals[i] ?? 0, sourceIndex: indices[i] ?? i,
  })), grandTotal)
  const lay = geoListLayout(rows.length, w, h, top, note)
  const shown = rows.slice(0, lay.shown)
  const total = grandTotal ?? vals.reduce((a, v) => a + v, 0)
  const totalText = fmtSeries(seriesName, total)
  // Series name gets what the total actually leaves: the fixed
  // w-120 reserve let a wide formatted total run over the name
  // (and truncated short names beside a narrow total).
  const totalFs = shrinkFs(totalText, Math.max(48, w * 0.45), 12)
  const nameAvail = Math.max(32, w - 32 - textW(totalText, totalFs))
  const nameFs = shrinkFs(seriesName ?? 'Value', nameAvail, 12)
  const hatch = DESIGN === 'Hatch'
  const head = `<g data-geo-fallback="list">${hatch ? geoHatchDefs() : ''}`
    + `<text x="12" y="${top + 14}" class="v" style="font-size:${nameFs}px"><title>${esc(seriesName ?? 'Value')}</title>${esc(fitText(seriesName ?? 'Value', nameAvail, nameFs))}</text>`
    + `<text x="${w - 12}" y="${top + 14}" text-anchor="end" class="v" style="font-size:${totalFs}px">${esc(totalText)}</text>`
    + (lay.compact ? '' : wrapGeoNote(note, w - 24, lay.noteFs).map((line, li) =>
        `<text x="12" y="${top + 30 + li * 13}" class="l" style="font-size:${lay.noteFs}px">${esc(line)}</text>`).join(''))
  const body = shown.map((r, i) => {
    const y = lay.y0 + i * lay.rowH
    const bh = Math.max(10, lay.rowH - 6)
    const value = `${fmtSeries(seriesName, r.value)} · ${(r.share * 100).toFixed(1)}%`
    // Label room is measured against this row's value, font
    // shrunk before truncating: the fixed 52% of card width cut
    // "Beverages and Refreshments D…" beside a short value.
    const rowFs = Math.min(11, Math.max(8.5, lay.rowH - 3))
    const labAvail = Math.max(32, w - 44 - textW(value, rowFs))
    const labFs = shrinkFs(r.label, labAvail, rowFs)
    const barW = Math.max(3, (w - 20) * r.bar)
    return `<g data-legend-index="${r.sourceIndex}" data-legend-label="${esc(r.label)}" style="cursor:pointer">`
      + `<rect x="10" y="${y}" width="${w - 20}" height="${bh}" rx="5" fill="rgba(127,127,127,.14)"/>`
      + `<rect class="fade datum" data-index="${i}" data-pos="${i}" data-src-index="${r.sourceIndex}" data-value="${r.value}" x="10" y="${y}" width="${barW}" height="${bh}" rx="5" fill="${colorFor(i)}" opacity=".82"><title>${esc(r.label)}: ${esc(value)}</title></rect>`
      + (hatch ? `<rect data-hatch="1" x="10" y="${y}" width="${barW}" height="${bh}" rx="5" fill="url(#${GRAD}geo-hatch)" pointer-events="none"/>` : '')
      + `<text x="18" y="${y + bh / 2 + labFs * 0.35}" font-size="${labFs}" font-weight="600" fill="#173f5f" style="paint-order:stroke;stroke:#fff;stroke-width:3px"><title>${esc(r.label)}</title>${esc(fitText(r.label, labAvail, labFs))}</text>`
      + `<text x="${w - 18}" y="${y + bh / 2 + rowFs * 0.35}" text-anchor="end" font-size="${rowFs}" font-weight="700" fill="#173f5f" style="paint-order:stroke;stroke:#fff;stroke-width:3px">${esc(value)}</text></g>`
  }).join('')
  const more = rows.length > shown.length
    ? `<text x="${w - 12}" y="${h - 6}" text-anchor="end" class="l">+${rows.length - shown.length} more</text>` : ''
  return head + body + more + `</g>`
}

/** Bottom-legend columns/rows/font for `labels` at card width `w`.
 * Columns drop (3 -> 2 -> 1) until the longest entry — category plus
 * its value/share suffix — fits whole at 8px: a fixed 3 columns
 * truncated every long category ("Beverages and Snacks 1.…") even on
 * a 520px donut, and the w<340 two-column cliff truncated at 340px
 * what fit at 339px. Reserve sites and hover geometry read `rows`
 * from here so the drawn band and the hover centre never diverge. */
export function legendLayout(labels: readonly string[], w: number, h = Infinity, cap = 6): { perRow: number; rows: number; fontSize: number } {
  const shown = Math.min(labels.length, cap)
  // Suffix allowance for " 1.2K · 36.4%" / " 900 · 27.3% of max".
  const longest = Math.max(...labels.slice(0, shown).map((l) => String(l).length), 1) + 16
  let perRow = 1
  for (const cols of [3, 2, 1]) {
    perRow = cols
    if ((w - 24) / cols - 20 >= longest * 8 * 0.58) break
  }
  // All-categories legend (donut passes cap = category count): one
  // column capped the band at 4 rows and hid the rest behind
  // "+4 more" on a viewer card. Two columns fit every category;
  // legend() drops the value/share suffix before truncating a name.
  if (cap > 6 && shown > 4 && w >= 240) perRow = Math.max(perRow, 2)
  const cw = (w - 24) / perRow
  const fontSize = Math.max(8, Math.min(10, (cw - 20) / (longest * 0.58)))
  // Rows the band can actually show at this height (legend() caps the
  // shown entries the same way): reserving more pushed the centre of
  // a short card above its top edge.
  // All-categories (donut) band densifies to 11px rows past 4 rows
  // (legend() draws it that way); reserving only 4 rows let the
  // opaque band crop the donut bottom.
  const wantedRows = Math.ceil(shown / perRow)
  const maxRows = cap > 6 && wantedRows > 4 && Math.floor((h - 70) / 11) >= 5
    ? Math.floor((h - 70) / 11)
    : Math.max(1, Math.min(4, Math.floor((h - 70) / 15)))
  return { perRow, rows: Math.max(1, Math.min(wantedRows, maxRows)), fontSize }
}

function legend(labels: string[], vals: number[], w: number, h: number, seriesName?: string, share: boolean | 'max' = false, colors?: string[], opts?: { shownCount?: number; perRow?: number; indices?: number[]; shareTotal?: number }): string {
  const layout = legendLayout(labels, w, Infinity, opts?.shownCount ?? 6)
  const perRow = opts?.perRow ?? layout.perRow, cw = (w - 24) / perRow
  // Short cards: fewer legend rows (the rest is "+N more"), never a band
  // that starts above the plot or off the card.
  const maxRows = Math.max(1, Math.floor((h - 70) / 15))
  // All-categories legend (donut): the 4-row cap hid 18 of 30
  // categories behind "+18 more" on a tall card with room below the
  // donut. Rows compress to 11px and use the band the card affords;
  // other charts keep the 15px / 4-row band.
  const dense = (opts?.shownCount ?? 6) > 6 && labels.length > perRow * 4 && Math.floor((h - 70) / 11) >= 5
  const rowH = dense ? 11 : 15
  const shownCount = Math.min(labels.length, opts?.shownCount ?? 6,
    perRow * (dense ? Math.max(4, Math.floor((h - 70) / rowH)) : Math.min(maxRows, 4)))
  const items = labels.slice(0, shownCount)
  // Share denominator is the engine grand total when known (donut
  // distinct-count slices sum past it; legend shares summed past
  // 100% beside a centre counting the grand total).
  const magMax = Math.max(...vals.map(Math.abs), 1e-9)
  const rows = Math.ceil(items.length / perRow)
  const bandY = Math.max(24, h - 8 - rows * rowH)
  const hidden = labels.length - items.length
  const texts = items.map((lab, i) => {
    const shareTxt = share && share !== 'max' && !isShareOmittedSeries(seriesName, FORMATS[seriesName ?? ''])
      ? donutShareText(vals[i], vals, opts?.shareTotal) : ''
    const pct = share === 'max' ? ` · ${((Math.abs(vals[i]) / magMax) * 100).toFixed(0)}% of max`
      : shareTxt ? ` · ${shareTxt}` : ''
    return `${String(lab)} ${fmtSeries(seriesName, vals[i])}${pct}`
  })
  // Shrink the font before truncating: a cut value ("Burlington
  // $14.…", "Salt Lake City …") is worse than 8.5px text. The layout
  // font already accounts for the suffix; exact texts can only shrink
  // it further, never grow it past what the columns were chosen for.
  const longest = Math.max(...texts.map((t) => t.length), 1)
  const fs = Math.max(8, Math.min(layout.fontSize, (cw - 20) / (longest * 0.58)))
  // Opaque band so legend text never sits on top of the chart itself.
  return `<rect x="6" y="${bandY - 3}" width="${w - 12}" height="${rows * rowH + 8}" rx="6" fill="${BG}" opacity=".92"/>`
    + items.map((_lab, i) => {
      const x = 12 + (i % perRow) * cw, y = bandY + Math.floor(i / perRow) * rowH
      const text = texts[i]
      // Category whole beats value/share: drop the suffix (still in
      // <title>) before ellipsising the name itself.
      const shownText = text.length * fs * 0.58 <= cw - 20 ? text
        : String(_lab).length * fs * 0.58 <= cw - 20 ? String(_lab) : text
      return `<g data-legend-index="${opts?.indices?.[i] ?? i}" data-legend-label="${esc(String(_lab))}" style="cursor:pointer"><rect x="${x - 2}" y="${y - 2}" width="${cw - 2}" height="${rowH - 1}" fill="transparent"/><rect x="${x}" y="${y}" width="9" height="9" rx="2" fill="${colors?.[i] ?? colorFor(i)}"/><text x="${x + 13}" y="${y + (dense ? 7 : 8)}" class="l" style="font-size:${(dense ? Math.min(fs, 9) : fs).toFixed(1)}px"><title>${esc(text)}</title>${esc(fitText(shownText, cw - 20, fs))}</text></g>`
    }).join('')
    // "+N more" is its own untruncated note, not a suffix fitText eats.
    + (hidden > 0 ? `<rect x="${w - 62}" y="${bandY - 16}" width="56" height="13" rx="4" fill="${BG}" opacity=".92"/><text x="${w - 10}" y="${bandY - 6}" text-anchor="end" class="l">+${hidden} more</text>` : '')
}
function gauge(value: number, max: number, cx: number, cy0: number, R0: number, variant: string, name: string, min = 0, top = 10, cardH = 300): string {
  // No reading (non-additive measure, no engine total): empty arc
  // and a — centre, never NaN path coordinates.
  const f = Number.isFinite(value)
    ? Math.max(0, Math.min(1, (value - min) / ((max - min) || 1)))
    : 0
  // Short cards: shrink the arc and pull the value/label inside instead
  // of drawing them past the card bottom (cy + 58 clipped).
  const textBand = Math.min(64, Math.max(30, cardH - top - 40))
  const R = Math.max(10, Math.min(R0, cx - 16, cardH - top - textBand - 6))
  const cy = Math.min(cy0, cardH - textBand - 4)
  const arcRange = (f0: number, f1: number, r: number, color: string, width: number, dash = '') => {
    const a0 = Math.PI + f0 * Math.PI, a1 = Math.PI + f1 * Math.PI
    return `<path d="M${cx + r * Math.cos(a0)},${cy + r * Math.sin(a0)} A${r},${r} 0 0 1 ${cx + r * Math.cos(a1)},${cy + r * Math.sin(a1)}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" ${dash}/>`
  }
  const arc = (frac: number, r: number, color: string, width: number) => arcRange(0, frac, r, color, width)
  let s = ''
  switch (variant) {
    case 'Linear': {
      const bw = R * 1.8
      s = `<rect x="${cx - bw / 2}" y="${cy - 12}" width="${bw}" height="24" rx="12" fill="rgba(23,63,95,.12)"/><rect class="fade" x="${cx - bw / 2}" y="${cy - 12}" width="${bw * f}" height="24" rx="12" fill="${PAL[2]}"/>`
      break
    }
    case 'Progress Ring': {
      const c = 2 * Math.PI * R * 0.8
      s = `<circle cx="${cx}" cy="${cy}" r="${R * 0.8}" fill="none" stroke="rgba(23,63,95,.12)" stroke-width="14"/><circle class="fade" cx="${cx}" cy="${cy}" r="${R * 0.8}" fill="none" stroke="${PAL[2]}" stroke-width="14" stroke-linecap="round" stroke-dasharray="${c * f} ${c}" transform="rotate(-90 ${cx} ${cy})"/>`
      break
    }
    case 'Dots':
      // Dotted arc only up to the value (was a full dotted circle at
      // any value).
      s = arcRange(0, 1, R, 'rgba(23,63,95,.18)', 13, 'stroke-dasharray="0.1 9"')
        + (f > 0 ? arcRange(0, f, R, PAL[2], 13, 'stroke-dasharray="0.1 9"') : '')
      break
    case 'Pattern':
      // Striped arc only up to the value (was a plain progress ring).
      s = arc(1, R, 'rgba(23,63,95,.15)', 16)
        + (f > 0 ? arcRange(0, f, R, PAL[2], 16, 'stroke-dasharray="7 5"') : '')
      break
    case 'Zones':
      // Disjoint zone segments; overlapping arcs painted green over
      // everything, so the whole gauge read green.
      s = arcRange(0, 0.5, R, '#e5484d', 18) + arcRange(0.5, 0.8, R, '#f5b301', 18)
        + arcRange(0.8, 1, R, PAL[6], 18) + needle(cx, cy, R, f)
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
  const valueText = fmtSeries(name, value)
  const valueFs = Math.max(13, Math.min(34, textBand * 0.52, (cx * 1.8) / Math.max(1, valueText.length * 0.62)))
  const valueY = Math.min(cy + 40, cardH - 24)
  const labelY = Math.min(cy + 58, cardH - 6)
  const minText = fmtSeries(name, min), maxText = fmtSeries(name, max)
  return `<g class="fade datum" data-index="0" data-value="${value}"><title>${esc(name)}: ${valueText} · ${minText} – ${maxText}</title>${s}</g>`
    + `<text x="${Math.max(4, cx - R)}" y="${Math.min(cy + 18, cardH - 6)}" text-anchor="start" class="l"><title>${esc(minText)}</title>${esc(fitText(minText, R, 10))}</text>`
    + `<text x="${cx + R}" y="${Math.min(cy + 18, cardH - 6)}" text-anchor="end" class="l"><title>${esc(maxText)}</title>${esc(fitText(maxText, R, 10))}</text>`
    + `<text x="${cx}" y="${valueY}" text-anchor="middle" class="big fade countup" data-value="${value}" data-format="${esc(fmtStringFor(name, value))}" font-size="${valueFs.toFixed(1)}"><title>${esc(valueText)}</title>${esc(fitText(valueText, cx * 1.85, valueFs))}</text>`
    + (labelY - valueY >= 12 ? `<text x="${cx}" y="${labelY}" text-anchor="middle" class="l"><title>${esc(name)} · ${esc(variant)}</title>${esc(fitText(`${name} · ${variant}`, cx * 1.85, 10))}</text>` : '')
}

function needle(cx: number, cy: number, len: number, f: number): string {
  const ang = Math.PI + f * Math.PI
  return `<line x1="${cx}" y1="${cy}" x2="${cx + len * Math.cos(ang)}" y2="${cy + len * Math.sin(ang)}" stroke="#173f5f" stroke-width="3" stroke-linecap="round"/><circle cx="${cx}" cy="${cy}" r="6" fill="#173f5f"/>`
}


// ---------------------------------------------------------------------------
// Hover model (bklit parity): every chart type exposes the datum under the
// cursor as category + series rows with formatted values, so the editor,
// Animated style and Dashboard share one tooltip/crosshair/dim behaviour
// instead of native SVG <title> (slow, unstyled, absent on many marks).
// Order matches renderAnimated: time labels chronological, share charts
// largest-first. `index` is the cross-filter position the Dashboard has
// always used (rendered position for share charts, data position else);
// null marks aggregates ("Other") that must not cross-filter.

export interface HoverRow {
  name: string
  value: string
  color: string
}
export interface HoverPoint {
  label: string
  rows: HoverRow[]
  /** One-line "Series: value · …" for aria labels. */
  detail: string
  /** Original CSV row index for cross-filter (null = aggregate). */
  index: number | null
  /** Drawn position in the points array / chart (0 = first drawn).
   * Distinct from `index`: the largest slice is drawn first (pos 0)
   * but cross-filters its own original row. */
  pos: number
  /** Share of the absolute total for share charts, else null. */
  share: number | null
  /** Datum centre as visual fractions (scatter/heatmap/sankey), for
   * nearest-datum hover instead of slot guessing. */
  at?: { x: number; y: number; y0?: number; y1?: number }
  /** Sunburst ring: 0 = outer leaf, 1 = inner dimension segment. */
  level?: number
  /** Polyline vertices as fractions (parallel coordinates): hover picks
   * the nearest line at the cursor x, not a category slot. */
  line?: { x: number; y: number }[]
  /** Waffle cell indices owned by this category (pictogram): hover maps
   * the cursor cell to its owner exactly. */
  cells?: number[]
}
export type HoverLayout = 'x' | 'y' | 'angle' | 'ring' | 'grid' | 'none'

const SHARE_CHARTS = ['pie', 'ring', 'funnel', 'treemap', 'chord', 'network', 'decomposition', 'pictogram']
const ANGLE_CHARTS = ['pie', 'ring', 'sunburst', 'rose', 'radar', 'chord', 'network', 'globe', 'globebklit']
const Y_CHARTS = ['funnel', 'gantt', 'bullet', 'lollipop', 'multirow', 'table', 'matrix', 'sankey']

/** SVG datum hover highlight (AnimatedVisual): one brightness/saturate
 * lift, plus one soft shadow for a pie/donut slice — the bklit
 * translate-pop highlight, never a stack. The base filter is the one
 * renderAnimated baked into the datum's style (design 'Glow'); it must
 * be recovered by stripping the hover layers back off, NOT by reading
 * the live inline style as-is: the previous hover's filter lives in
 * that same style attribute, so composing on top of it appended a new
 * brightness + drop-shadow layer on every hover (shadow thickening
 * each pass, and surviving mouse-leave as the "base"). Stripping first
 * makes hover/leave idempotent however often they repeat. */
export const DATUM_HOVER_FILTER = 'brightness(1.13) saturate(1.18)'
export const PIE_HOVER_SHADOW = 'drop-shadow(0 0 7px rgba(23,63,95,.45))'

export function baseDatumFilter(styleAttr: string | null | undefined): string {
  const raw = styleAttr?.match(/filter:([^;]+)/)?.[1]?.trim() ?? ''
  // Strip by pattern, not exact string: the browser re-serializes the
  // inline filter it was given (`drop-shadow(0 0 7px rgba(23,63,95,.45))`
  // reads back as `drop-shadow(rgba(23, 63, 95, 0.45) 0px 0px 7px)`),
  // so an exact-string strip left the shadow behind to stack.
  const base = raw
    .replace(/brightness\(1\.13\)/g, ' ')
    .replace(/saturate\(1\.18\)/g, ' ')
    .replace(/drop-shadow\((?:0(?:px)? 0(?:px)? 7px rgba\(23,\s*63,\s*95,\s*0?\.45\)|rgba\(23,\s*63,\s*95,\s*0?\.45\) 0(?:px)? 0(?:px)? 7px)\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return base === 'none' ? '' : base
}

export function datumHoverFilter(base: string, active: boolean, pieSlice = false): string {
  if (!active) return base
  return [DATUM_HOVER_FILTER, pieSlice ? PIE_HOVER_SHADOW : '', base]
    .filter(Boolean)
    .join(' ')
}

export function hoverLayout(chart: string, design?: string | null): HoverLayout {
  if (ANGLE_CHARTS.includes(chart)) return 'angle'
  if (chart === 'radial' || chart === 'activity') return 'ring'
  if (chart === 'heatmap' || chart === 'choropleth' || chart === 'calendar') return 'grid'
  if (chart === 'bar' && (design ?? '').includes('Horizontal')) return 'y'
  if (chart === 'linear' && !(design ?? '').includes('Vertical')) return 'y'
  if (Y_CHARTS.includes(chart)) return 'y'
  if (chart === 'gauge' || chart === 'boxplot' || chart === 'pictogram' || chart === 'scatter' || chart === 'fx-glow') return 'none'
  return 'x'
}

/** Charts whose bklit island already draws its own spring tooltip +
 * crosshair + dots; the Svelte tooltip must not duplicate those. Pie,
 * ring, radial, radar, funnel and sparkline islands have hover motion
 * (slice pop, dim, crosshair) but no data panel, so they get ours. */
export function bklitHasTooltip(chart: string): boolean {
  // Cartesian/point islands (incl. the realData waterfall, boxplot,
  // heatmap, gantt and scatter) draw their own tooltip + crosshair.
  // Share/centre islands (pie, ring, radial, radar, funnel, sparkline,
  // gauge, sunburst) have hover motion only, so the Svelte tooltip
  // names the datum. Map islands draw their own country tooltip, and
  // the sankey island draws its own node/link tooltip (SankeyTooltip
  // in both realData and demo compositions) — leaving it out showed
  // the island panel and the Svelte point-tip together on hover.
  return ['area', 'bar', 'line', 'composed', 'candlestick', 'profitloss', 'live', 'particle',
    'waterfall', 'boxplot', 'heatmap', 'gantt', 'scatter', 'choropleth', 'globe', 'globebklit', 'sankey'].includes(chart)
}

/** Remove native SVG <title> tooltips from generated chart markup.
 * renderAnimated puts a <title> on every datum/label (the only
 * tooltip on surfaces with no hover model, e.g. /designs), but
 * AnimatedVisual already shows the spring point-tip (or the island
 * tooltip) on hover — the browser then added its own native tooltip
 * on top after its hover delay: two tooltips at once in view mode.
 * Strip them wherever the custom tooltip owns hover. */
export function stripNativeTooltips(svg: string): string {
  return svg.replace(/<title>[\s\S]*?<\/title>/g, '')
}

/** Visual types AnimatedVisual never covers (slicers, text, shapes…):
 * they keep fidelity rendering and the canvas tooltip. Exact types
 * only: a substring test for "shape" also matched shapeMap. */
export function keepsFidelityVisual(visualType: string): boolean {
  return ['slicer', 'advancedSlicerVisual', 'listSlicer', 'textSlicer', 'textbox', 'shape', 'basicShape', 'image', 'actionButton', 'pageNavigator', 'bookmarkNavigator', 'group'].includes(visualType) || /slicer$/i.test(visualType)
}

/** True when the animated layer draws this visual and owns its hover
 * tooltip, so the editor canvas must not add the backend data-point
 * tooltip on top (the editor half of the double-tooltip bug). */
export function animatedOwnsTooltip(visualType: string, fieldCount: number, mode: 'fidelity' | 'animated'): boolean {
  return mode === 'animated' && fieldCount > 0 && !keepsFidelityVisual(visualType)
}

/* Country detection lives in geo.ts (detectGeo / resolveCountry):
   one table + one threshold for filled map, choropleth and both
   globes. The local ~85-country list here disagreed with the
   island's 241-feature matcher, so AZE/Azerbaijan read geographic
   on the globe and "not geographic" on the choropleth. */
const GEO_NOTE_MAP = 'Categories are not geographic, so no map is drawn.'
const GEO_NOTE_PINS = 'Categories are not geographic, so no pins are drawn.'

/** The bklit catalog is a demo composition: several charts truncate to a
 * top-N, drop a second measure, or synthesise their geometry (gauge =
 * top-category share, boxplot/heatmap/gantt = invented samples, sankey/
 * sunburst = fabricated splits, waterfall = month-over-month). Real
 * visual data must never be dropped or invented, so those render in SVG
 * (same hover model) and only charts that draw every category and
 * measure run as bklit islands.
 *
 * Bar/pie/ring/funnel islands now take the full real data
 * (`rows: {label, values}[]` + `realData: true`, see catalogRows):
 * every category and, for bar, every series — no top-N, no dropped
 * measure, whatever the card size. Share charts stay single-series and
 * strictly positive: a negative/zero slice has no angle, so that data
 * keeps the SVG renderer (which draws magnitude + signed tooltip).
 *
 * The realData islands for gauge/sunburst/sankey/boxplot/waterfall/
 * heatmap/gantt/choropleth/globebklit/scatter fit only when the data
 * shape is exactly what the island draws, nothing dropped or invented:
 * gauge one reading (value[/min/max/target], series >= 1, at most the
 * four gauge fields), sunburst/sankey strictly positive shares (a
 * negative flow/slice has no width/angle), boxplot one distribution,
 * waterfall one delta series (signed is the point), heatmap the full
 * matrix (cross-tab or categories x measures, signed ok), gantt
 * start[/end] (a third measure would be dropped), choropleth/globe
 * every label a country with one measure, scatter x/y[/size]
 * (series >= 2; a fourth measure would be dropped). */
export function bklitFits(chart: string, data: ChartData): boolean {
  const n = data.labels.length
  const s = data.series.length
  if (!n || s < 1) return false
  const finite = data.series.every((sr) => sr.values.every((v) => Number.isFinite(v)))
  if (!finite) return false
  if (chart === 'bar') {
    // A non-zero bar under ~1% of the max draws under 2px in the island
    // (Apparel $106.20 beside $112.1K was invisible): the SVG renderer
    // gives it a marked minimum height and a clear label instead.
    const mx = Math.max(...data.series.flatMap((sr) => sr.values.map(Math.abs)), 0)
    if (mx > 0 && data.series.some((sr) => sr.values.some((v) => v !== 0 && Math.abs(v) < mx * 0.01)))
      return false
    return true
  }
  if (['pie', 'ring', 'funnel'].includes(chart))
    return s === 1 && data.series[0].values.every((v) => v > 0)
  if (chart === 'gauge') return s >= 1 && s <= 4
  if (chart === 'sunburst' || chart === 'sankey') {
    const ct = crossTab(data)
    if (ct) return s === 1 && [...ct.cells.values()].every((v) => v > 0)
    return s === 1 && data.series[0].values.every((v) => v > 0)
  }
  if (chart === 'boxplot' || chart === 'waterfall') return s === 1
  if (chart === 'heatmap') return crossTab(data) ? s === 1 : true
  if (chart === 'gantt') return s <= 2
  if (chart === 'choropleth' || chart === 'globe' || chart === 'globebklit') {
    // One gate for all three geo renders: the island decides with
    // detectGeo once world geometry + places land (countries by
    // name/ISO2/ISO3, cities geocoded to their parent country,
    // anything else an honest ranked list). Gating the choropleth
    // here on a country-only list sent city data and countries the
    // list missed (AZE) to the SVG list while the globe drew the
    // map for the same field. Tooltip lists every measure.
    return true
  }
  if (chart === 'scatter') return s >= 2 && s <= 3
  if (s > 2) return false
  const twoSeries = ['area', 'line', 'composed', 'radial', 'radar']
  if (s === 2 && !twoSeries.includes(chart)) return false
  const caps: Record<string, number> = {
    area: 18, line: 18, composed: 18, candlestick: 18,
    profitloss: 18, live: 18, particle: 18, sparkline: 18,
    radial: 12, radar: 8,
  }
  const cap = caps[chart]
  if (cap === undefined || n > cap) return false
  // Share islands filter non-positive slices out of the drawing.
  if (['radial', 'radar'].includes(chart) &&
    data.series[0].values.some((v) => !(v > 0))) return false
  return true
}

/** Island row positions of the selected source rows. Identity is
 * the source index, never the label: `labels.indexOf(label)` sent
 * a selection on the second "Jan" (or any duplicate/truncated
 * label on a small visual) to the first row, so the highlight sat
 * stale on the wrong datum while the cross-filter was right. */
export function islandSelectedPositions(
  sourceIndices: readonly (number | null | undefined)[],
  selected: ReadonlySet<number>,
): number[] {
  return sourceIndices
    .map((src, i) => (src != null && selected.has(src) ? i : -1))
    .filter((i) => i >= 0)
}

/** Full real data for a bklit catalog island: one row per category with
 * every series value, in drawn order. Sent as `rows` + `realData: true`
 * alongside the legacy months/cats shape the other catalog charts read,
 * so pie/bar islands never truncate to a top-N or drop a measure. */
export function catalogRows(
  labels: string[],
  series: { name: string; values: number[] }[],
  sourceIndices?: (number | null)[],
): { label: string; values: number[]; sourceIndex?: number }[] {
  return labels.map((label, i) => ({
    label: String(label),
    values: series.map((sr) => sr.values[i] ?? 0),
    ...(sourceIndices && sourceIndices[i] != null && sourceIndices[i]! >= 0
      ? { sourceIndex: sourceIndices[i]! } : {}),
  }))
}

export interface PlotSlot { left: number; top: number; width: number; height: number }

/** Datum slot inside the plot area — never the full card. Used for the
 * hover crosshair only: selection itself highlights the real datum
 * (slice/bar/point shape + dim siblings), never a generic box. The old
 * full-card slot split sat visibly right of the bar it marked (axis
 * margins ignored). Pie/ring/funnel return null (angle/row geometry).
 * Geometry mirrors the island
 * margins (group A: vertical bar 58/28, horizontal 96/32) and the SVG
 * renderer (axes() L/R, horizontal lx/tw) so both surfaces align. */
export function plotSlotGeometry(
  chart: string,
  pos: number,
  count: number,
  opts: {
    width: number; height: number; design?: string | null; title?: string | null
    island?: boolean; seriesCount?: number; labelLengths?: number[]
    /** Diagonal matrix header band (matrixDiagonalHeader), when drawn. */
    diagonalBand?: number
    /** Geometry rows below the body rows (a drawn grand-total row). */
    extraRows?: number
    /** Total drawn body rows of a table/matrix (tableBodyRowCount):
     * the pinned total band's slot depends on it. */
    bodyRows?: number
  },
): PlotSlot | null {
  const { width: w, height: h } = opts
  if (count < 1 || pos < 0 || pos >= count || w <= 0 || h <= 0) return null
  const layout = hoverLayout(chart, opts.design)
  const top = opts.title && chart !== 'kpi' && chart !== 'card' && chart !== 'multirow' ? 30 : 10
  const multi = (opts.seriesCount ?? 1) > 1
  if (layout === 'x') {
    if (!['bar', 'line', 'area', 'composed', 'waterfall', 'candlestick', 'profitloss', 'stream', 'sparkline', 'live', 'particle'].includes(chart))
      return null
    let left: number, right: number, plotTop: number, plotBottom: number
    if (opts.island) {
      left = chart === 'sparkline' ? 12 : 58
      right = chart === 'sparkline' ? 12 : chart === 'bar' ? 28 : chart === 'composed' ? 56 : 24
      plotTop = chart === 'bar' ? 16 : 14
      plotBottom = h - (chart === 'bar' ? 32 : 28)
    } else {
      left = Math.min(48, Math.max(30, w * 0.16))
      right = 12
      plotTop = top + (multi ? 16 : 0) + 6
      // axes() reserves a band sized to the rotated labels' drop.
      const pw0 = Math.max(10, w - left - right)
      const longest = Math.max(...(opts.labelLengths ?? [1]), 1)
      let step0 = Math.max(1, Math.ceil(count / 8))
      const slotFor = (st: number) => pw0 / Math.max(Math.ceil(count / st), 1)
      while (step0 < count && slotFor(step0) < 28) step0++
      const rotate = count > 1 && longest * 5.8 > slotFor(step0) + 8
      const band = rotate ? Math.round(Math.min(80, Math.max(46, 20 + Math.min(longest, 20) * 5.8 * 0.47))) : 24
      plotBottom = h - band
    }
    const slot = Math.max(1, w - left - right) / count
    return { left: left + slot * pos, top: plotTop, width: slot, height: Math.max(1, plotBottom - plotTop) }
  }
  if (layout === 'y') {
    if (chart === 'bar' && (opts.design ?? '').includes('Horizontal')) {
      if (opts.island) {
        const slot = Math.max(1, h - 12 - 28) / count
        return { left: 96, top: 12 + slot * pos, width: Math.max(1, w - 96 - 32), height: slot }
      }
      const startY = top + 8 + (multi ? 16 : 0)
      const rowH = Math.max(15, (opts.seriesCount ?? 1) * 10 + 4)
      const rh = Math.max(rowH, (h - startY - 26) / count)
      const lx = Math.min(118, Math.max(64, w * 0.3))
      return { left: lx, top: startY + rh * pos, width: Math.max(1, w - lx - 62), height: rh }
    }
    if (!['table', 'matrix', 'multirow', 'gantt', 'bullet', 'lollipop', 'linear'].includes(chart)) return null
    if (chart === 'table' || chart === 'matrix') {
      // Same geometry as the drawn rows (tableGeometry): splitting
      // the card evenly put the crosshair a header band above the
      // row it marked. A diagonal matrix header band shifts the
      // rows down by the same amount the SVG drew.
      if (opts.bodyRows !== undefined) {
        const geo = tableTotalGeometry(opts.bodyRows, (opts.extraRows ?? 0) > 0, h, top,
          chart === 'matrix' ? opts.diagonalBand : undefined)
        // The total point sits on its pinned band, not one body row
        // below the last drawn row (which overflowed the card).
        if ((opts.extraRows ?? 0) > 0 && pos >= geo.bodyShown && geo.totalTop !== null)
          return { left: 12, top: geo.totalTop, width: Math.max(1, w - 24), height: geo.totalHeight }
        return { left: 12, top: geo.rowStart + geo.rowHeight * pos, width: Math.max(1, w - 24), height: geo.rowHeight }
      }
      const geo = tableGeometry(count + (opts.extraRows ?? 0), h, top, chart === 'matrix' ? opts.diagonalBand : undefined)
      return { left: 12, top: geo.rowStart + geo.rowHeight * pos, width: Math.max(1, w - 24), height: geo.rowHeight }
    }
    const plotTop = opts.title ? 38 : 18
    const slot = Math.max(1, h - plotTop - 8) / count
    return { left: 12, top: plotTop + slot * pos, width: Math.max(1, w - 24), height: slot }
  }
  return null
}

const fmtHover = (name: string, v: number, formats: Record<string, string | null>, title?: string | null): string =>
  Number.isFinite(v) ? formatSeriesValue(name, v, formats[name], title) : '—'

export function hoverPoints(
  chart: string,
  data: ChartData,
  opts: { design?: string | null; height?: number; width?: number; title?: string | null; formats?: Record<string, string | null>; palette?: string[]; preserveOrder?: boolean; totals?: Array<{ name: string; value: number | null }>; totalsVisibility?: TotalsVisibility | null } = {},
): HoverPoint[] {
  const pal = opts.palette ?? ANIMATED_THEMES.Default.pal
  const formats = opts.formats ?? {}
  const height = opts.height ?? 300
  const width = opts.width ?? 420
  // Slicer panels print their title as the panel label (render top=10);
  // hover must use the same top or pill centres/count drift.
  const top = opts.title && !['kpi', 'card', 'multirow', 'slicerpanel', 'datepicker'].includes(chart) ? 30 : 10
  const fitRows = (rowH: number) => Math.max(1, Math.floor((height - top - 18) / rowH))
  const labelOf = (i: number) => String(data.labels[i] ?? '').trim() || '(Blank)'
  const make = (label: string, rows: HoverRow[], index: number | null, share: number | null = null, pos?: number): HoverPoint => {
    // A row naming the same measure as the point label drops its
    // prefix: the aria label already reads "Total Sales: …", and
    // the detail made it "Total Sales: Total Sales: $56.1K" on
    // every card/KPI point. Canonical comparison, so the
    // aggregation label (`Sum of Total Sales`) and a title that
    // leads with the measure (`Total Sales - YoY %`) dedupe too.
    const labelKey = normSeriesName(label)
    const segments = rows.map((r) => {
      const rowKey = normSeriesName(r.name)
      const named = rowKey && (rowKey === labelKey
        || labelKey.startsWith(`${rowKey} - `)
        || labelKey.startsWith(`${rowKey} · `)
        || labelKey.startsWith(`${rowKey}: `))
      return named ? r.value : `${r.name}: ${r.value}`
    })
    return {
      label, rows, index, share, pos: pos ?? index ?? 0,
      // Identical segments once: a value and target row of the
      // same measure at the same reading read "80 · Sales: 80".
      detail: [...new Set(segments)].join(' · '),
    }
  }

  // Gauge: one reading with its scale, not one point per category.
  // Same reading the island/SVG draw (lib/gauge): category data reads
  // the total, never the first row the button used to name.
  if (chart === 'gauge') {
    // Carried totals were aligned in export order before any
    // reorder, so a measure bound to Value and Target keeps each
    // well's total; re-aligning by name here swapped duplicates.
    const aligned = data.totals ?? (opts.totals?.length
      ? alignTotals(data.series.map((sr) => sr.name), opts.totals)
      : undefined)
    const g = gaugeReading(data.series, data.labels.length, aligned, {
      roles: data.seriesRoles,
      nonAdditive: data.seriesNonAdditive
        ?? isNonAdditiveSeries(data.series[0]?.name, formats[data.series[0]?.name ?? '']),
    })
    if (!g) return []
    const row = (si: number, name: string, v: number, ci: number): HoverRow => ({
      name, value: fmtHover(data.series[si]?.name ?? name, v, formats, opts.title), color: pal[ci % pal.length],
    })
    const rows = g.wells
      ? [
          row(g.valueSi, data.series[g.valueSi]?.name || 'Value', g.value, 0),
          row(g.minSi >= 0 ? g.minSi : g.valueSi, (g.minSi >= 0 && data.series[g.minSi]?.name) || 'Minimum', g.min, 1),
          row(g.maxSi >= 0 ? g.maxSi : g.valueSi, (g.maxSi >= 0 && data.series[g.maxSi]?.name) || 'Maximum', g.max, 2),
          ...(g.target !== null
            ? [row(g.targetSi, data.series[g.targetSi]?.name || 'Target', g.target, 3)]
            : []),
        ]
      : [
          row(g.valueSi, g.label, g.value, 0),
          ...(data.labels.length > 1
            ? [{
                name: `Largest (${String(data.labels[g.topIndex] ?? '').trim() || '(Blank)'})`,
                value: fmtHover(data.series[g.valueSi].name, g.topValue, formats, opts.title),
                color: pal[1 % pal.length],
              }]
            : []),
        ]
    return [make(opts.title?.trim() || g.label, rows, 0)]
  }
  // Box plot: the distribution of the value series.
  if (chart === 'boxplot' && data.series.length) {
    const st = boxStats(data.series[0].values)
    const rows = [['Maximum', st.max], ['Q3', st.q3], ['Median', st.median], ['Q1', st.q1], ['Minimum', st.min]]
      .map(([name, v], i) => ({ name: name as string, value: fmtHover(data.series[0].name, v as number, formats, opts.title), color: pal[i % pal.length] }))
    return [make(data.series[0].name, rows, 0)]
  }
  // KPI/card strip of measures: one point per measure. A KPI goal
  // is not a strip card (see renderBody): it falls through to the
  // single reading with its % of target.
  if ((chart === 'kpi' || chart === 'card' || chart === 'multirow') && data.series.length > 1 && data.labels.length <= 2
    && (chart === 'multirow' || kpiValueGoal(chart, data).goal < 0)) {
    if (chart === 'multirow') {
      const wide = data.series.length > 1 && data.series.length <= 6 && width > height * 2.2
      // Same row fit as the drawn multi-row card (tableRows).
      const fit = tableRows(data.series.length, height - top - 20, 16, 12, 32)
      const shown = wide ? data.series.length : fit.shown
      const rh = fit.rowHeight
      const cw = (width - 20) / Math.max(shown, 1)
      return data.series.slice(0, shown).map((sr, i) => ({
        ...make(sr.name, [{
          name: sr.name, value: fmtHover(sr.name, sr.values[sr.values.length - 1] ?? 0, formats, opts.title), color: pal[i % pal.length],
        }], i),
        at: wide
          ? { x: (10 + i * cw + cw / 2) / width, y: 0.5 }
          : { x: 0.5, y: (top + 8 + i * rh + rh / 2) / height },
      }))
    }
    const cols = (width - 24) / data.series.length < 92 && data.series.length > 2 && width <= height * 2.2 ? 2 : data.series.length
    const rowsN = Math.ceil(data.series.length / cols)
    const cw = (width - 24) / cols
    const ch = Math.max(10, (height - top - 14) / rowsN - (rowsN > 1 ? 8 : 0))
    return data.series.map((sr, i) => ({
      ...make(sr.name, [{
        name: sr.name, value: fmtHover(sr.name, sr.values[sr.values.length - 1] ?? 0, formats, opts.title), color: pal[i % pal.length],
      }], i),
      at: {
        x: (12 + (i % cols) * cw + cw / 2) / width,
        y: (top + 4 + Math.floor(i / cols) * ((height - top - 14) / rowsN) + ch / 2) / height,
      },
    }))
  }
  // KPI/card single reading: the drawn value is the LAST row, with its
  // delta vs previous and target — not the first category row.
  if ((chart === 'kpi' || chart === 'card') && data.series.length) {
    const { value: valueIdx, goal: goalIdx } = kpiValueGoal(chart, data)
    const sr = data.series[valueIdx]
    const v = sr.values[sr.values.length - 1] ?? 0
    const prev = sr.values.length > 1 ? sr.values[sr.values.length - 2] : null
    const rows: HoverRow[] = [{ name: sr.name, value: fmtHover(sr.name, v, formats, opts.title), color: pal[0] }]
    if (prev !== null && prev !== undefined) rows.push({
      name: 'Change',
      // Percent series: percentage points, and fmtHover already
      // signs a percent value (the old prefix read "++10.0%").
      value: isPercentSeries(sr.name, formats[sr.name])
        ? `${fmtHover(sr.name, v - prev, formats, opts.title).replace(/%$/, ' pp')}`
        : `${v - prev > 0 ? '+' : ''}${fmtHover(sr.name, v - prev, formats, opts.title)}${prev ? ` (${(((v - prev) / Math.abs(prev)) * 100).toFixed(1)}%)` : ''}`,
      color: v - prev >= 0 ? '#22a06b' : '#e5484d',
    })
    // Only the goal well is a target: a TrendLine series beside
    // the indicator is a trend reading, not a "% of target".
    data.series.forEach((other, oi) => {
      if (oi === valueIdx) return
      const ov = other.values[other.values.length - 1] ?? 0
      rows.push({
        name: other.name || (oi === goalIdx ? 'Target' : 'Value'),
        value: oi === goalIdx
          ? `${fmtHover(other.name, ov, formats, opts.title)}${ov ? ` · ${((v / ov) * 100).toFixed(1)}% of target` : ''}`
          : fmtHover(other.name, ov, formats, opts.title),
        color: pal[(oi + 1) % pal.length],
      })
    })
    return [{ ...make(opts.title?.trim() || sr.name, rows, data.labels.length - 1), at: { x: 0.5, y: 0.5 } }]
  }
  // Table/matrix: the drawn rows, in drawn order (Top-N / chronological
  // sort replicated from renderBody so the tooltip names the row under
  // the cursor, never its neighbour).
  if (chart === 'matrix' && data.rows?.length && data.headers?.length) {
    // Pivoted matrix: one hover point per drawn row, naming every
    // column (year) value of that row.
    const pivot = matrixPivot(data)
    if (pivot) {
      const totalRowOn = pivotTotalRow(data, opts.totalsVisibility)
      const totalColOn = pivotTotalCol(data, opts.totalsVisibility)
      const geo = tableTotalGeometry(pivot.rows.length, totalRowOn, height, top,
        matrixDiagonalHeader(data, width, height, top, opts.totalsVisibility)?.bandHeight)
      // The point index is the drawn row (the editor matrix's row
      // category), not the first summarized cell row: a Year x Month
      // matrix read row 2025 as index 2 (its Jan cell), so the a11y
      // button highlighted/cross-filtered a month cell while naming
      // the year. The detail names the row dimension and each column
      // dimension member, so Year rows and Month columns cannot swap.
      const points = pivot.rows.slice(0, geo.bodyShown).map((row, pos) => ({
        ...make(row, [...pivot.cols.map((c, ci) => ({
          name: `${pivot.colName} ${c}`,
          value: pivot.cells.has(cellKey(row, c))
            ? fmtHover(pivot.valueName, pivot.cells.get(cellKey(row, c)) ?? 0, formats, opts.title)
            : '—',
          color: pal[ci % pal.length],
        })), ...(totalColOn ? [{
          name: 'Total',
          value: fmtHover(pivot.valueName, pivot.rowTotals.get(row) ?? 0, formats, opts.title),
          color: pal[pivot.cols.length % pal.length],
        }] : [])], pos, null, pos),
        at: { x: 0.5, y: (geo.rowStart - 4 + pos * geo.rowHeight + (geo.rowHeight - 3) / 2 + 5) / height },
      }))
      // Grand total point: the engine total of the value measure
      // (grouping dropped), never the pivot cell sum — a YoY matrix
      // totalled by summing its percents read wrong beside the KPI.
      // Row subtotals off removes it with the drawn Total row.
      const grand = opts.totalsVisibility?.rowSubtotals !== false && opts.totals?.length
        ? alignTotals([pivot.valueName], opts.totals)[0] : null
      if (grand !== null && grand !== undefined)
        points.push({
          ...make('Total', [{
            name: pivot.valueName,
            value: fmtHover(pivot.valueName, grand, formats, opts.title),
            color: pal[0],
          }], null, null, points.length),
          at: {
            x: 0.5,
            y: geo.totalTop !== null
              ? (geo.totalTop + geo.totalHeight / 2) / height
              : Math.min(0.98, (geo.rowStart + geo.bodyShown * geo.rowHeight) / height),
          },
        })
      return points
    }
  }
  if ((chart === 'table' || chart === 'matrix') && data.rows?.length && data.headers?.length) {
    const headers = data.headers
    let order = data.rows.map((_, i) => i)
    if (!opts.preserveOrder && chart === 'table' && !/month|date|year/i.test(headers.join(' '))) {
      const meta = /^(rank|id|code|year|month|day|week|quarter|index|row|#)$|%|yoy|growth|margin|\brate\b|\bratio\b/i
      const salesCol = headers.findIndex((hd) => /sales|revenue|amount|value|total/i.test(hd) && !meta.test(hd.trim()))
      const numeric = headers.map((_, c) => data.rows!.some((r) => !Number.isNaN(num(r[c] ?? ''))))
      const sortCol = salesCol >= 0 ? salesCol : numeric.findIndex((nn, c) => c > 0 && nn && !meta.test(headers[c].trim()))
      if (sortCol > 0) order = order.slice().sort((a, b) => (num(data.rows![b][sortCol]) || 0) - (num(data.rows![a][sortCol]) || 0))
    }
    const monthCol = headers.findIndex((hd, c) => /month/i.test(hd) || data.rows!.filter((r) => monthIndex(r[c] ?? '') >= 0).length >= Math.min(3, data.rows!.length))
    if (!opts.preserveOrder && monthCol >= 0 && data.rows.some((r) => monthIndex(r[monthCol] ?? '') >= 0)) {
      const yearCol = headers.findIndex((hd) => /^year$/i.test(hd.trim()))
      order = order.slice().sort((a, b) =>
        (yearCol >= 0 ? (num(data.rows![a][yearCol]) || 0) - (num(data.rows![b][yearCol]) || 0) : 0) ||
        monthIndex(data.rows![a][monthCol] ?? '') - monthIndex(data.rows![b][monthCol] ?? ''))
    }
    // Same geometry as the drawn table/matrix (tableGeometry): hover
    // points exist for exactly the drawn rows, last row included.
    // A drawn grand-total row reserves one geometry row (renderBody).
    const aligned = flatTotalOn(chart, opts.totalsVisibility) && opts.totals?.length && order.length > 1
      ? alignTotals(headers, opts.totals)
      : headers.map(() => null)
    const numericCol = headers.map((_, c) => data.rows!.length > 0
      && data.rows!.every((r) => (r[c] ?? '') === '' || !Number.isNaN(num(r[c] ?? '')))
      && data.rows!.some((r) => !Number.isNaN(num(r[c] ?? ''))))
    const hasTotalRow = headers.some((hd, c) => !numericCol[c] && aligned[c] === null
        && !/^(year|id|code|rank)$/i.test(hd.trim()))
      && aligned.some((v, c) => v !== null && numericCol[c]
        && !/^(year|id|code|rank)$/i.test(headers[c].trim()))
    const geo = tableTotalGeometry(order.length, hasTotalRow, height, top,
      chart === 'matrix' ? matrixDiagonalHeader(data, width, height, top, opts.totalsVisibility)?.bandHeight : undefined)
    const rowStart = geo.rowStart
    const rh = geo.rowHeight
    const points = order.slice(0, geo.bodyShown).map((ri, pos) => {
      const row = data.rows![ri]
      const rows = headers.slice(1).map((hd, c) => {
        const cell = row[c + 1] ?? ''
        const v = num(cell)
        return {
          name: hd,
          value: Number.isNaN(v) ? cell : fmtHover(hd, v, formats, opts.title),
          color: pal[c % pal.length],
        }
      }).filter((r) => r.value !== '')
      return {
        ...make(String(row[0] ?? '').trim() || '(Blank)', rows, ri, null, pos),
        at: { x: 0.5, y: (rowStart - 4 + pos * rh + (rh - 3) / 2 + 5) / height },
      }
    })
    // The drawn grand-total row gets its own a11y point (engine
    // totals per measure): keyboard/screen-reader users could read
    // every row except the total the card prints last.
    if (hasTotalRow && geo.totalTop !== null)
      points.push({
        ...make('Total', headers.map((hd, c) => ({ hd, v: aligned[c] }))
          .filter(({ hd, v }) => v !== null && !/^(year|id|code|rank)$/i.test(hd.trim()))
          .map(({ hd, v }, ci) => ({
            name: hd,
            value: fmtHover(hd, v ?? 0, formats, opts.title),
            color: pal[ci % pal.length],
          })), null, null, points.length),
        at: { x: 0.5, y: (geo.totalTop + geo.totalHeight / 2) / height },
      })
    return points
  }

  if (!data.labels.length) return []

  // Scatter: nearest datum in x/y space, rows are the x/y(/size) measures.
  if ((chart === 'scatter' || chart === 'fx-glow') && data.series.length) {
    const { points } = scatterLayout(data, width, height, top)
    const keys0 = data.labels.map((l) => timeKey(String(l)))
    const drawn = !opts.preserveOrder && keys0.length > 1 && keys0.every((k) => k !== null)
      ? data.labels.map((_, i) => i).sort((a, b) => (keys0[a]! - keys0[b]!) || a - b)
      : data.labels.map((_, i) => i)
    return drawn.map((i, pos) => ({
      ...make(labelOf(i), data.series.map((sr, si) => ({
        name: sr.name, value: fmtHover(sr.name, sr.values[i] ?? 0, formats, opts.title), color: pal[(data.series.length > 1 ? si : pos) % pal.length],
      })), i),
      at: { x: points[i].x / width, y: points[i].y / height },
    }))
  }
  // Heatmap: one point per drawn cell, centre from the shared layout.
  if (chart === 'heatmap' && data.series.length) {
    const { cells, valueName } = heatmapLayout(data, width, height, top)
    const ct = crossTab(data)
    return cells.map((c, pos) => ({
      ...make(ct || data.series.length > 1 ? `${c.row} · ${c.col}` : c.row, [{
        name: ct ? valueName : c.col,
        value: fmtHover(ct ? valueName : c.col, c.value, formats, opts.title),
        color: c.value < 0 ? '#e5484d' : pal[0],
      }], c.index, null, pos),
      at: { x: (c.x + c.cw / 2) / width, y: (c.y + c.ch / 2) / height },
    }))
  }
  // Sankey: one point per flow, in drawn order; at.y is the flow band
  // centre at mid-chart so hover picks the flow under the cursor.
  if (chart === 'sankey' && data.series.length) {
    const ct = crossTab(data)
    const flows = ct
      ? ct.rows.flatMap((r) => ct.cols.filter((c) => ct.cells.has(cellKey(r, c)))
          .map((c) => ({ from: r, to: c, value: ct.cells.get(cellKey(r, c)) ?? 0, index: (ct.cellRows.get(cellKey(r, c))?.count === 1 ? ct.cellRows.get(cellKey(r, c))!.first : null) as number | null })))
      : data.labels.map((l, i) => ({ from: 'Total', to: String(l), value: data.series[0].values[i] ?? 0, index: i as number | null }))
    const wTotal = flows.reduce((acc, f) => acc + Math.abs(f.value), 0) || 1
    const valueName = ct?.valueName ?? data.series[0].name
    // Replay the render stacking to get each flow's mid band centre.
    const leftNodes = [...new Set(flows.map((f) => f.from))]
    const rightNodes = [...new Set(flows.map((f) => f.to))]
    const nodeWeight = (side: 'from' | 'to', name: string) =>
      flows.filter((f) => f[side] === name).reduce((acc, f) => acc + Math.abs(f.value), 0)
    const availH = Math.max(20, height - top - 24)
    const nodeMap = (side: 'from' | 'to', nodes: string[]) => {
      const inner = Math.max(10, availH - 6 * Math.max(0, nodes.length - 1))
      const map = new Map<string, { y: number; height: number }>()
      let y = top + 12
      for (const name of nodes) {
        const height2 = Math.max(2, (inner * nodeWeight(side, name)) / wTotal)
        map.set(name, { y, height: height2 })
        y += height2 + 6
      }
      return map
    }
    const left = nodeMap('from', leftNodes)
    const right = nodeMap('to', rightNodes)
    const leftUsed = new Map<string, number>()
    const rightUsed = new Map<string, number>()
    return flows.map((f, pos) => {
      const ln = left.get(f.from)!, rn = right.get(f.to)!
      const lh = (ln.height * Math.abs(f.value)) / Math.max(nodeWeight('from', f.from), 1e-9)
      const rh = (rn.height * Math.abs(f.value)) / Math.max(nodeWeight('to', f.to), 1e-9)
      const ly = ln.y + (leftUsed.get(f.from) ?? 0) + lh / 2
      const ry = rn.y + (rightUsed.get(f.to) ?? 0) + rh / 2
      leftUsed.set(f.from, (leftUsed.get(f.from) ?? 0) + lh)
      rightUsed.set(f.to, (rightUsed.get(f.to) ?? 0) + rh)
      const share = Math.abs(f.value) / wTotal
      return {
        ...make(`${f.from} → ${f.to}`, [
          { name: valueName, value: fmtHover(valueName, f.value, formats, opts.title), color: pal[leftNodes.indexOf(f.from) % pal.length] },
          ...(isShareOmittedSeries(valueName, formats[valueName]) ? [] : [{ name: 'Share', value: `${(share * 100).toFixed(1)}%`, color: pal[leftNodes.indexOf(f.from) % pal.length] }]),
        ], f.index, share, pos),
        at: { x: 0.5, y: ((ly + ry) / 2) / height, y0: ly / height, y1: ry / height },
      }
    })
  }
  // Sunburst: cross-tab points in datum order (inner segment, then its
  // leaves); one dimension = sorted category ring.
  if (chart === 'sunburst' && data.series.length) {
    const ct = crossTab(data)
    if (!ct) {
      const mag = data.series[0].values.map(Math.abs)
      const wTotal = mag.reduce((a, b) => a + b, 0) || 1
      const order0 = data.labels.map((_, i) => i).sort((a, b) => mag[b] - mag[a] || a - b)
      return order0.map((i, pos) => {
        const share = mag[i] / wTotal
        return {
          ...make(labelOf(i), [
            { name: data.series[0].name, value: fmtHover(data.series[0].name, data.series[0].values[i] ?? 0, formats, opts.title), color: pal[pos % pal.length] },
            ...((data.seriesShareOmitted?.[0] || isShareOmittedSeries(data.series[0].name, formats[data.series[0].name])) ? [] : [{ name: 'Share', value: `${(share * 100).toFixed(1)}%`, color: pal[pos % pal.length] }]),
          ], i, share, pos),
          level: 0,
        }
      })
    }
    const wTotal = [...ct.cells.values()].reduce((acc, v) => acc + Math.abs(v), 0) || 1
    const points: HoverPoint[] = []
    ct.rows.forEach((r, ri) => {
      const pushPoint = (pt: HoverPoint) => points.push({ ...pt, pos: points.length })
      const rowShare = ct.cols.reduce((acc, c) => acc + Math.abs(ct.cells.get(cellKey(r, c)) ?? 0), 0) / wTotal
      if (opts.design !== 'One Ring')
        pushPoint({
          ...make(r, [
            { name: ct.valueName, value: fmtHover(ct.valueName, ct.rowTotals.get(r) ?? 0, formats, opts.title), color: pal[ri % pal.length] },
            ...(isShareOmittedSeries(ct.valueName, formats[ct.valueName]) ? [] : [{ name: 'Share', value: `${(rowShare * 100).toFixed(1)}%`, color: pal[ri % pal.length] }]),
          ], null, rowShare),
          level: 1,
        })
      ct.cols
        .filter((c) => ct.cells.has(cellKey(r, c)))
        .sort((x, y) => Math.abs(ct.cells.get(cellKey(r, y)) ?? 0) - Math.abs(ct.cells.get(cellKey(r, x)) ?? 0))
        .forEach((c) => {
          const v = ct.cells.get(cellKey(r, c)) ?? 0
          const share = Math.abs(v) / wTotal
          const seen = ct.cellRows.get(cellKey(r, c))
          pushPoint({
            ...make(`${r} · ${c}`, [
              { name: ct.valueName, value: fmtHover(ct.valueName, v, formats, opts.title), color: pal[ri % pal.length] },
              ...(isShareOmittedSeries(ct.valueName, formats[ct.valueName]) ? [] : [{ name: 'Share', value: `${(share * 100).toFixed(1)}%`, color: pal[ri % pal.length] }]),
            ], seen && seen.count === 1 ? seen.first : null, share),
            level: 0,
          })
        })
    })
    return points
  }
  // Waterfall: delta points in drawn order plus the closing Total point.
  if (chart === 'waterfall' && data.series.length) {
    const vals = data.series[0].values
    const totalAt = data.labels.findIndex((l) => /^total$/i.test(String(l).trim()))
    const keys0 = data.labels.map((l) => timeKey(String(l)))
    const timeLike0 = keys0.length > 1 && keys0.every((k) => k !== null)
    const deltaIdx = data.labels.map((_, i) => i).filter((i) => i !== totalAt)
    if (timeLike0) deltaIdx.sort((a, b) => (keys0[a]! - keys0[b]!) || a - b)
    let run = 0
    const points = deltaIdx.map((i, pos) => {
      run += vals[i] ?? 0
      return make(labelOf(i), [
        { name: data.series[0].name, value: `${(vals[i] ?? 0) > 0 ? '+' : ''}${fmtHover(data.series[0].name, vals[i] ?? 0, formats, opts.title)}`, color: (vals[i] ?? 0) >= 0 ? '#22a06b' : '#e5484d' },
        { name: 'Running total', value: fmtHover(data.series[0].name, run, formats, opts.title), color: pal[0] },
      ], i, null, pos)
    })
    const finalTotal = totalAt >= 0 ? vals[totalAt] : run
    points.push(make('Total', [{
      name: data.series[0].name, value: fmtHover(data.series[0].name, finalTotal, formats, opts.title), color: '#173f5f',
    }], totalAt >= 0 ? totalAt : null, null, points.length))
    return points
  }

  // Date picker: the drawn marks are the preset pills, not categories;
  // presets are not data, so they never cross-filter (index null).
  if (chart === 'datepicker') {
    const lay = slicerLayout(chart, data.labels.map(String), width, height, top, opts.title ?? null)
    return lay.shown.map((preset, i) => ({
      ...make(preset, [
        { name: 'Range', value: `${labelOf(0)} – ${labelOf(data.labels.length - 1)}`, color: pal[i % pal.length] },
        { name: 'Categories', value: String(data.labels.length), color: pal[i % pal.length] },
      ], null, null, i),
      at: {
        x: (lay.pad + (i % lay.cols) * (lay.bw + lay.gap) + lay.bw / 2) / width,
        y: (top + lay.labelH + Math.floor(i / lay.cols) * (lay.pillH + lay.gap) + lay.pillH / 2) / height,
      },
    }))
  }
  // Slicer panel: only the drawn pills hover, at their pill centres.
  if (chart === 'slicerpanel') {
    const keys0 = data.labels.map((l) => timeKey(String(l)))
    const order0 = keys0.length > 1 && keys0.every((k) => k !== null)
      ? data.labels.map((_, i) => i).sort((a, b) => (keys0[a]! - keys0[b]!) || a - b)
      : data.labels.map((_, i) => i)
    const lay = slicerLayout(chart, order0.map((i) => String(data.labels[i])), width, height, top, opts.title ?? null)
    return lay.shown.map((_, pos) => {
      const i = order0[pos]
      const rows: HoverRow[] = data.series.length
        ? data.series.map((sr, si) => ({
            name: sr.name, value: fmtHover(sr.name, sr.values[i] ?? 0, formats, opts.title),
            color: data.series.length > 1 ? pal[si % pal.length] : pal[pos % pal.length],
          }))
        : [{ name: data.headers?.[0] ?? 'Value', value: labelOf(i), color: pal[pos % pal.length] }]
      return {
        ...make(labelOf(i), rows, i, null, pos),
        at: {
          x: (lay.pad + (pos % lay.cols) * (lay.bw + lay.gap) + lay.bw / 2) / width,
          y: (top + lay.labelH + Math.floor(pos / lay.cols) * (lay.pillH + lay.gap) + lay.pillH / 2) / height,
        },
      }
    })
  }
  // Word cloud: placed words only, centre of each word.
  if (chart === 'wordcloud' && data.labels.length) {
    const wd = data.series.length ? data : { ...data, series: [{ name: data.headers?.[0] ?? 'Category', values: data.labels.map(() => 1) }] }
    return wordcloudLayout(wd, width, height, top).map((it, pos) => ({
      ...make(labelOf(it.i), [{
        name: wd.series[0].name,
        value: data.series.length ? fmtHover(wd.series[0].name, it.v, formats, opts.title) : labelOf(it.i),
        color: pal[it.i % pal.length],
      }], it.i, null, pos),
      at: { x: (it.x + it.ww / 2) / width, y: (it.y + it.fs / 2) / height },
      detail: data.series.length ? `${wd.series[0].name}: ${fmtHover(wd.series[0].name, it.v, formats, opts.title)}` : labelOf(it.i),
      share: null,
    }))
  }
  // Parallel coordinates: nearest polyline at the cursor x.
  if (chart === 'parallel' && data.series.length) {
    const axesN = Math.max(data.series.length, 2)
    const ax = (c: number) => (50 + ((width - 100) * c) / (axesN - 1)) / width
    return data.labels.map((_, i) => ({
      ...make(labelOf(i), data.series.map((sr, si) => ({
        name: sr.name, value: fmtHover(sr.name, sr.values[i] ?? 0, formats, opts.title), color: pal[si % pal.length],
      })), i),
      line: data.series.map((sr, c) => {
        const smin = Math.min(...sr.values), smax = Math.max(...sr.values)
        return {
          x: ax(c),
          y: (top + 18 + Math.max(10, height - top - 52) * (1 - ((sr.values[i] ?? 0) - smin) / ((smax - smin) || 1))) / height,
        }
      }),
    }))
  }
  // Pictogram: exact waffle-cell ownership in drawn (share) order.
  if (chart === 'pictogram' && data.labels.length) {
    const pd = data.series.length ? data : { ...data, series: [{ name: data.headers?.[0] ?? 'Category', values: data.labels.map(() => 1) }] }
    const mag = pd.series[0].values.map(Math.abs)
    const magTotal = mag.reduce((a, b) => a + b, 0)
    const keys0 = data.labels.map((l) => timeKey(String(l)))
    const timeLike0 = keys0.length > 1 && keys0.every((k) => k !== null)
    const order0 = data.labels.map((_, i) => i).sort((a, b) =>
      timeLike0 ? (keys0[a]! - keys0[b]!) || a - b : mag[b] - mag[a] || a - b)
    const exact = order0.map((i) => (magTotal > 0 ? (mag[i] / magTotal) * 100 : 100 / Math.max(order0.length, 1)))
    const cellsN = exact.map(Math.floor)
    let rest = 100 - cellsN.reduce((a, b) => a + b, 0)
    const byRemainder = exact.map((v, i) => [v - cellsN[i], i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1])
    for (const [, i] of byRemainder) { if (rest <= 0) break; cellsN[i]++; rest-- }
    const owner: number[] = []
    cellsN.forEach((n, pos) => { for (let k = 0; k < n; k++) owner.push(pos) })
    return order0.map((i, pos) => {
      const share = magTotal > 0 ? mag[i] / magTotal : null
      const col = pos < pal.length ? pal[pos] : `hsl(${Math.round((pos * 137.508) % 360)} 65% 48%)`
      return {
        ...make(labelOf(i), [
          { name: pd.series[0].name, value: data.series.length ? fmtHover(pd.series[0].name, pd.series[0].values[i] ?? 0, formats, opts.title) : labelOf(i), color: col },
          ...(share !== null && !isShareOmittedSeries(pd.series[0].name, formats[pd.series[0].name]) ? [{ name: 'Share', value: `${(share * 100).toFixed(1)}%`, color: col }] : []),
        ], i, share, pos),
        cells: owner.map((o, cell) => (o === pos ? cell : -1)).filter((cell) => cell >= 0),
      }
    })
  }

  // Chord cross-tab: one point per ribbon flow, centre near the ribbon.
  if (chart === 'chord' && data.series.length) {
    const ct = crossTab(data)
    if (ct) {
      const nodes = [...new Set([...ct.rows, ...ct.cols])].slice(0, 12)
      const flowOf = (a: string, b: string) => Math.abs(ct.cells.get(cellKey(a, b)) ?? 0)
      const nodeTotal = nodes.map((n) => nodes.reduce((acc, m) => acc + flowOf(n, m) + flowOf(m, n), 0))
      const grand = nodeTotal.reduce((a, b) => a + b, 0) || 1
      const R = Math.max(12, Math.min(width, height - top) / 2 - 18)
      const cy = top + (height - top) / 2
      const arcs: { a0: number; a1: number }[] = []
      let ang = -Math.PI / 2
      nodes.forEach((_, i) => {
        const sweep = Math.max(0.02, (nodeTotal[i] / grand) * Math.PI * 2 - 0.03)
        arcs.push({ a0: ang, a1: ang + sweep })
        ang += sweep + 0.03
      })
      const used = nodes.map(() => 0)
      const points: HoverPoint[] = []
      nodes.forEach((a, ai) => nodes.forEach((b, bi) => {
        const v = ct.cells.get(cellKey(a, b))
        if (v === undefined || v === 0) return
        const wgt = Math.abs(v)
        const aSweep = (arcs[ai].a1 - arcs[ai].a0) * (nodeTotal[ai] ? wgt / nodeTotal[ai] : 0)
        const bSweep = (arcs[bi].a1 - arcs[bi].a0) * (nodeTotal[bi] ? wgt / nodeTotal[bi] : 0)
        const aMid = arcs[ai].a0 + used[ai] + aSweep / 2; used[ai] += aSweep
        const bMid = arcs[bi].a0 + used[bi] + bSweep / 2; used[bi] += bSweep
        const mx = width / 2 + (R * 0.55 * (Math.cos(aMid) + Math.cos(bMid))) / 2
        const my = cy + (R * 0.55 * (Math.sin(aMid) + Math.sin(bMid))) / 2
        const seen = ct.cellRows.get(cellKey(a, b))
        const share = wgt / (grand / 2 || 1)
        points.push({
          ...make(`${a} → ${b}`, [
            { name: ct.valueName, value: fmtHover(ct.valueName, v, formats, opts.title), color: pal[ai % pal.length] },
            ...(isShareOmittedSeries(ct.valueName, formats[ct.valueName]) ? [] : [{ name: 'Share', value: `${(share * 100).toFixed(1)}%`, color: pal[ai % pal.length] }]),
          ], seen && seen.count === 1 ? seen.first : null, share, points.length),
          at: { x: mx / width, y: my / height },
        })
      }))
      if (points.length) return points
    }
  }

  // Drawn order, mirroring renderAnimated.
  const keys = data.labels.map((l) => timeKey(String(l)))
  const timeLike = !opts.preserveOrder && keys.length > 1 && keys.every((k) => k !== null)
  const shareSort = !opts.preserveOrder && SHARE_CHARTS.includes(chart) && data.series.length >= 1
  let order = data.labels.map((_, i) => i)
  if (timeLike) order = order.slice().sort((a, b) => (keys[a]! - keys[b]!) || a - b)
  else if (shareSort) order = order.slice().sort((a, b) =>
    Math.abs(data.series[0].values[b] ?? 0) - Math.abs(data.series[0].values[a] ?? 0) || a - b)
  // Only the marks actually drawn get hover points.
  const caps: Record<string, number> = {
    funnel: fitRows(18), gantt: fitRows(16), bullet: fitRows(16), lollipop: fitRows(16),
    multirow: tableRows(data.labels.length, height - top - 20).shown, chord: 10, network: 10, decomposition: 10,
    // No globe cap: the island and the SVG fallback draw every
    // category, so every datum keeps its data-point button. The old
    // cap of 12 dropped Seattle (13th alphabetical, largest store)
    // from keyboard access and cross-filter on the Store map.
    radial: 8, activity: 6, radar: 12,
  }
  if (chart === 'bar' && (opts.design ?? '').includes('Horizontal'))
    caps.bar = horizontalBarRows(data.labels.length, height - top - 8 - (data.series.length > 1 ? 16 : 0) - 26).shown
  if (chart === 'linear') caps.linear = (opts.design ?? '').includes('Vertical')
    ? Math.max(1, Math.floor((width - 40) / 26)) : fitRows(18)
  const cap = caps[chart]
  const magTotal = data.series.length
    ? data.series[0].values.reduce((a, v) => a + Math.abs(v), 0) : 0
  // Share denominator matches the drawn legend: the engine grand
  // total when it is the share base (distinct count), never for a
  // ratio/average series whose share is omitted entirely. The a11y
  // label read 75% beside a legend reading 30% of the grand total.
  const shareOmitted = data.seriesShareOmitted?.[0] || isShareOmittedSeries(data.series[0]?.name, formats[data.series[0]?.name ?? ''])
  const grandTotal = data.totals?.[0] ?? (opts.totals?.length && data.series.length
    ? alignTotals([data.series[0].name], opts.totals)[0] : null)
  const shareDenom = grandTotal !== null && grandTotal !== undefined && grandTotal > 0
    && !data.series[0]?.values.some((v) => v < 0) ? grandTotal : magTotal
  const shareOf = (i: number) => (!shareOmitted && shareDenom > 0 && data.series.length
    ? (data.series[0].values[i] ?? 0) / shareDenom : null)

  const pointFor = (i: number, pos: number): HoverPoint => {
    const share = SHARE_CHARTS.includes(chart) || chart === 'rose' || chart === 'pictogram' ? shareOf(i) : null
    let rows: HoverRow[]
    if (!data.series.length) {
      // Tooltip-well fields are the only values here: format them
      // like drawn series (Margin +12.3%), never the raw CSV cell
      // (0.12) the old row dump showed, and never a Count=1 row.
      rows = (data.tooltipSeries ?? []).map((sr) => ({
        name: sr.name,
        value: fmtHover(sr.name, sr.values[i] ?? 0, formats, opts.title),
        color: '#8a94a6',
      }))
      if (!rows.length) {
        const headers = data.headers ?? []
        const row = data.rows?.[i] ?? [data.labels[i]]
        rows = row.slice(1).map((cell, c) => ({
          name: headers[c + 1] ?? `Field ${c + 2}`, value: String(cell), color: pal[c % pal.length],
        })).filter((r) => r.value !== '')
      }
      if (!rows.length) rows = [{ name: data.headers?.[0] ?? 'Value', value: labelOf(i), color: pal[pos % pal.length] }]
    } else {
      rows = data.series.map((sr, si) => ({
        name: sr.name,
        value: fmtHover(sr.name, sr.values[i] ?? 0, formats, opts.title),
        color: data.series.length > 1 ? pal[si % pal.length] : pal[pos % pal.length],
      }))
      // Tooltips-well fields: hover rows only, never a drawn series.
      for (const sr of data.tooltipSeries ?? [])
        rows.push({
          name: sr.name,
          value: fmtHover(sr.name, sr.values[i] ?? 0, formats, opts.title),
          color: '#8a94a6',
        })
      if (chart === 'gantt' && data.series.length > 1) {
        const dur = Math.abs((data.series[1].values[i] ?? 0) - (data.series[0].values[i] ?? 0))
        rows.push({ name: 'Duration', value: compact(dur), color: pal[pos % pal.length] })
      }
      if ((chart === 'profitloss' || chart === 'candlestick') && pos > 0) {
        const closeSr = chart === 'candlestick'
          ? data.series.find((sr) => /^close$/i.test(sr.name.trim())) ?? (data.series.length >= 4 ? data.series[3] : data.series[0])
          : data.series[0]
        const prev = closeSr.values[order[pos - 1]] ?? 0
        const change = (closeSr.values[i] ?? 0) - prev
        rows.push({
          name: 'Change',
          value: `${change > 0 && !isPercentSeries(closeSr.name, formats[closeSr.name]) ? '+' : ''}${fmtHover(closeSr.name, change, formats, opts.title)}`,
          color: change >= 0 ? '#22a06b' : '#e5484d',
        })
      }
    }
    if (share !== null) rows.push({ name: chart === 'funnel' ? 'Share of total' : 'Share', value: donutShareText(data.series[0]?.values[i] ?? 0, data.series[0]?.values ?? [], grandTotal), color: pal[pos % pal.length] })
    if (chart === 'funnel' && data.series.length) {
      const firstIdx = order[0]
      const firstVal = Math.abs(data.series[0].values[firstIdx] ?? 0) || 1
      rows.push({ name: 'Of first stage', value: `${((Math.abs(data.series[0].values[i] ?? 0) / firstVal) * 100).toFixed(0)}%`, color: pal[pos % pal.length] })
    }
    if ((chart === 'activity' || chart === 'radial') && data.series.length) {
      const mx = Math.max(...data.series[0].values.map(Math.abs), 1e-9)
      rows.push({ name: 'Of max', value: `${((Math.abs(data.series[0].values[i] ?? 0) / mx) * 100).toFixed(0)}%`, color: pal[pos % pal.length] })
    }
    // Pie/donut/funnel: the backend query sorts categories by value
    // descending, so the canvas hit index is the drawn position, not
    // the summarized-CSV row (clicking Retail selected Outlet).
    const hitIndex = shareSort && !timeLike && ['pie', 'ring', 'funnel'].includes(chart) ? pos : i
    return make(labelOf(i), rows, hitIndex, share, pos)
  }

  // Datum centres for the SVG-only charts: hover picks the mark under
  // the cursor (node/tile/row/cell), never a generic slot guess.
  const centreFor = (pos: number, count: number, srcIdx = pos): { x: number; y: number } | undefined => {
    const cx = width / 2
    if (chart === 'globe' || chart === 'globebklit') {
      // Non-geo list fallback: centre is the ranked row drawn for
      // this category, not an invented sphere position.
      if (!detectGeo(data.labels.map(String)).geographic) {
        const rows = geoFallbackRows(data.labels.map((label, i) => ({
          label: String(label), value: data.series[0]?.values[i] ?? 0, sourceIndex: i,
        })))
        const rank = rows.findIndex((r) => r.sourceIndex === srcIdx)
        const lay = geoListLayout(rows.length, width, height, top, GEO_NOTE_PINS)
        if (rank < 0 || rank >= lay.shown) return undefined
        return { x: 0.5, y: (lay.y0 + rank * lay.rowH + lay.rowH / 2) / height }
      }
      const { avail, R, cy } = globeSvgLayout(width, height, top)
      const ang = (pos / Math.max(count, 1)) * Math.PI * 2 - Math.PI / 2
      const rr = R * (0.35 + ((pos * 37) % 55) / 100)
      return { x: (avail / 2 + 4 + rr * Math.cos(ang)) / width, y: (cy + rr * Math.sin(ang) * 0.8) / height }
    }
    if (chart === 'chord' || chart === 'network') {
      const R = Math.max(12, Math.min(width, height - top) / 2 - 18)
      const cy = top + (height - top) / 2
      const ang = (pos / Math.max(count, 1)) * Math.PI * 2 - Math.PI / 2
      return { x: (cx + R * 0.82 * Math.cos(ang)) / width, y: (cy + R * 0.82 * Math.sin(ang)) / height }
    }
    if (chart === 'decomposition') {
      const nodeH = Math.max(18, Math.min(48, (height - top) * 0.3))
      const nodeY = Math.max(top + 6, Math.min(Math.max(top + 44, top + (height - top) * 0.52), height - nodeH - 14))
      return { x: (12 + ((width - 24) * (pos + 0.5)) / Math.max(count, 1)) / width, y: (nodeY + nodeH / 2) / height }
    }
    if (chart === 'bullet' || chart === 'lollipop') {
      const rh = (height - top - 14) / Math.max(count, 1)
      return { x: 0.5, y: (top + 8 + pos * rh + rh / 2) / height }
    }
    if (chart === 'linear') {
      if ((opts.design ?? '').includes('Vertical')) {
        const bw = Math.max(14, (width - 40) / Math.max(count, 1))
        return { x: (20 + pos * bw + bw / 2) / width, y: 0.5 }
      }
      const rh = (height - top - 14) / Math.max(count, 1)
      return { x: 0.5, y: (top + 8 + pos * rh + rh / 2) / height }
    }
    if (chart === 'calendar') {
      const lay = calendarLayout(order.map((i) => String(data.labels[i])), width, height, top)
      const cell = lay.cells.find((c) => c.i === pos)
      return cell ? { x: (cell.x + cell.cw / 2) / width, y: (cell.y + cell.ch / 2) / height } : undefined
    }
    if (chart === 'choropleth') {
      // Non-geo list fallback: centre is the ranked row drawn.
      if (!detectGeo(data.labels.map(String)).geographic) {
        const rows = geoFallbackRows(data.labels.map((label, i) => ({
          label: String(label), value: data.series[0]?.values[i] ?? 0, sourceIndex: i,
        })))
        const rank = rows.findIndex((r) => r.sourceIndex === srcIdx)
        const lay = geoListLayout(rows.length, width, height, top, GEO_NOTE_MAP)
        if (rank < 0 || rank >= lay.shown) return undefined
        return { x: 0.5, y: (lay.y0 + rank * lay.rowH + lay.rowH / 2) / height }
      }
      const cols = Math.ceil(Math.sqrt(count * (width / Math.max(height - top, 1))))
      const rows = Math.ceil(count / cols)
      const cw = (width - 24) / cols, ch = (height - top - 16) / rows
      return { x: (12 + (pos % cols) * cw + cw / 2) / width, y: (top + 8 + Math.floor(pos / cols) * ch + ch / 2) / height }
    }
    if (chart === 'funnel') {
      const fh = (height - top - 30) / Math.max(count, 1)
      return { x: 0.5, y: (top + 8 + pos * fh + fh / 2) / height }
    }
    if (chart === 'gantt') {
      const rh = (height - top - 16) / Math.max(count, 1)
      return { x: 0.5, y: (top + 8 + pos * rh + rh / 2) / height }
    }
    if (chart === 'multirow') {
      const footerH = order.length > count ? 16 : 0
      const rh = (height - top - 12 - footerH) / Math.max(count, 1)
      return { x: 0.5, y: (top + 8 + pos * rh + rh / 2) / height }
    }
    return undefined
  }
  const withCentre = (pt: HoverPoint, pos: number, count: number, srcIdx = pos): HoverPoint => {
    const at = centreFor(pos, count, srcIdx)
    return at ? { ...pt, at } : pt
  }

  if (chart === 'treemap') {
    // Tile centres from the same squarified layout the renderer draws.
    const weights = order.slice(0, 11).map((i) => Math.abs(data.series[0]?.values[i] ?? 1))
    if (order.length > 12) weights.push(order.slice(11).reduce((a, i) => a + Math.abs(data.series[0]?.values[i] ?? 0), 0))
    else if (order.length === 12) weights.push(Math.abs(data.series[0]?.values[order[11]] ?? 0))
    const W = Math.max(20, width - 24), H = Math.max(20, height - top - 24)
    const tiles = treemapTiles(weights, W, H)
    const centres = tiles.map((tile) => ({
      x: (12 + tile.x + tile.width / 2) / width,
      y: (top + 8 + tile.y + tile.height / 2) / height,
    }))
    if (order.length <= 12)
      return order.map((i, pos) => ({ ...pointFor(i, pos), at: centres[pos] }))
    const rest = order.slice(11)
    const restShare = magTotal > 0
      ? rest.reduce((a, i) => a + Math.abs(data.series[0]?.values[i] ?? 0), 0) / magTotal : null
    const restValue = rest.reduce((a, i) => a + (data.series[0]?.values[i] ?? 0), 0)
    return [
      ...order.slice(0, 11).map((i, pos) => ({ ...pointFor(i, pos), at: centres[pos] })),
      {
        ...make('Other', [
          { name: data.series[0]?.name ?? 'Value', value: fmtHover(data.series[0]?.name ?? '', restValue, formats, opts.title), color: pal[11 % pal.length] },
          ...(restShare !== null ? [{ name: 'Share', value: `${(restShare * 100).toFixed(1)}%`, color: pal[11 % pal.length] }] : []),
          { name: 'Categories', value: String(rest.length), color: pal[11 % pal.length] },
        ], null, restShare, 11),
        at: centres[11],
      },
    ]
  }
  const geoList = (chart === 'globe' || chart === 'globebklit' || chart === 'choropleth')
    && !detectGeo(data.labels.map(String)).geographic
  const drawn = geoList
    ? geoFallbackRows(data.labels.map((label, i) => ({
        label: String(label), value: data.series[0]?.values[i] ?? 0, sourceIndex: i,
      }))).slice(0, geoListLayout(data.labels.length, width, height, top, chart === 'choropleth' ? GEO_NOTE_MAP : GEO_NOTE_PINS).shown)
        .map((r) => r.sourceIndex)
    : cap !== undefined ? order.slice(0, cap) : order
  return drawn.map((i, pos) => withCentre(pointFor(i, pos), pos, drawn.length, i))
}

/** Which hover point sits under a cursor fraction of the visual box.
 * Cartesian charts snap to the nearest slot (bklit crosshair), share
 * charts follow the slice angle / tile share, row charts the row. */
export function hoverIndexAt(
  chart: string,
  points: HoverPoint[],
  xFrac: number,
  yFrac: number,
  opts: { design?: string | null; width?: number; height?: number; title?: string | null; island?: boolean } = {},
): number | null {
  const n = points.length
  if (!n) return null
  // Geo islands place markers by real coordinates (and rotate), so
  // the SVG fallback's invented datum centres must never pick the
  // cross-filter category: clicking Seattle's marker filtered
  // whichever city owned the nearest invented centre. The island
  // owns its tooltip; exact filtering stays on the data-point
  // buttons (keyboard) until marker clicks report their category.
  if (opts.island && (chart === 'globe' || chart === 'globebklit' || chart === 'choropleth'))
    return null
  const width = opts.width ?? 420
  const height = opts.height ?? 300
  const top = opts.title && chart !== 'kpi' && chart !== 'card' && chart !== 'multirow' ? 30 : 10
  const clampSlot = (f: number) => Math.min(n - 1, Math.max(0, Math.floor(f * n)))
  // Pictogram: cursor cell -> owning category, exact waffle geometry.
  if (chart === 'pictogram' && points.some((pt) => pt.cells)) {
    const legendRows = legendLayout(points.map((pt) => pt.label), width, height).rows
    const gridH = Math.max(20, height - top - legendRows * 15 - 28)
    const side = Math.min(width - 48, gridH)
    const ox = (width - side) / 2, oy = top + 12 + (gridH - side) / 2
    const col = Math.floor((xFrac * width - ox) / (side / 10))
    const row = Math.floor((yFrac * height - oy) / (side / 10))
    if (col < 0 || col > 9 || row < 0 || row > 9) return null
    const cell = row * 10 + col
    const hit = points.findIndex((pt) => pt.cells?.includes(cell))
    return hit >= 0 ? hit : null
  }
  // Parallel coordinates: nearest polyline at the cursor x.
  if (chart === 'parallel' && points.every((pt) => pt.line?.length)) {
    let best = 0, bestDist = Infinity
    points.forEach((pt, i) => {
      const line = pt.line!
      let yAt = line[line.length - 1].y
      if (xFrac <= line[0].x) yAt = line[0].y
      else for (let k = 1; k < line.length; k++) {
        if (xFrac <= line[k].x) {
          const t = (xFrac - line[k - 1].x) / Math.max(line[k].x - line[k - 1].x, 1e-9)
          yAt = line[k - 1].y + (line[k].y - line[k - 1].y) * t
          break
        }
      }
      const dist = Math.abs(yFrac - yAt) * height
      if (dist < bestDist) { bestDist = dist; best = i }
    })
    return best
  }
  // Nearest datum centre (scatter x/y, heatmap cells, sankey flow bands).
  if (points.every((pt) => pt.at)) {
    let best = 0, bestDist = Infinity
    points.forEach((pt, i) => {
      const dx = (xFrac - pt.at!.x) * width
      const dy = (yFrac - pt.at!.y) * height
      // Sankey bands cross at mid-chart: expected band centre follows
      // the cursor x from source segment (y0) to target segment (y1).
      const t = Math.min(1, Math.max(0, (xFrac - 0.22) / 0.56))
      const smooth = t * t * (3 - 2 * t)
      const expectedY = pt.at!.y0 !== undefined && pt.at!.y1 !== undefined
        ? pt.at!.y0 + (pt.at!.y1 - pt.at!.y0) * smooth : pt.at!.y
      const dist = chart === 'sankey' ? Math.abs(yFrac - expectedY) * height : dx * dx + dy * dy
      if (dist < bestDist) { bestDist = dist; best = i }
    })
    return best
  }
  // Gauge: only over the gauge itself, not the card corners.
  if (chart === 'gauge') {
    const cy = top + (height - top) / 2
    const R = Math.max(12, Math.min(width, height - top) / 2 - 18)
    return Math.hypot(xFrac * width - width / 2, yFrac * height - cy) <= R + 16 ? 0 : null
  }
  if (n === 1) return 0
  // KPI/card measure strip: grid of cards (2 columns when narrow).
  if (chart === 'kpi' || chart === 'card') {
    const cols = (width - 24) / n < 118 && n > 2 ? 2 : n
    const rows = Math.ceil(n / cols)
    const col = Math.min(cols - 1, Math.max(0, Math.floor(xFrac * cols)))
    const row = Math.min(rows - 1, Math.max(0, Math.floor(yFrac * rows)))
    return Math.min(n - 1, row * cols + col)
  }
  const layout = hoverLayout(chart, opts.design)
  if (layout === 'angle') {
    // Ring island is concentric value/max rings with a side legend, not
    // donut slices: radius picks the ring, angle must be on its arc.
    if (chart === 'ring' && opts.island) {
      // Mirror SquareLegend: bottom legend under 380px wide (viewer
      // cards), side legend at/above it.
      let size: number, cx: number, cy: number
      if (width < 380) {
        const bottom = bottomLegendLayout(width, height, n, bottomLegendCols(points.map((pt) => pt.label)))
        size = bottom.size
        cx = width / 2
        cy = (height - (size + 6 + bottom.legendHeight)) / 2 + size / 2
      } else {
        // Mirror SquareLegend/RingView exactly (reserve, hole, gap,
        // stroke): the old 124-156px legend + 34px hole floor put
        // the hover centre/rings off the drawn rings.
        const longest = Math.max(0, ...points.map((pt) => pt.label.length))
        const lay = squareLegendLayout(width, height, true,
          Math.min(260, Math.max(n >= 6 ? 172 : 136, longest * 6.2 + 128)))
        size = lay.size
        cx = Math.max(0, (width - (size + 6 + lay.legendWidth)) / 2) + size / 2
        cy = height / 2
      }
      const dx = xFrac * width - cx, dy = yFrac * height - cy
      const dist = Math.hypot(dx, dy)
      const outer = size / 2 - 10
      const gap = n > 8 ? 2 : opts.design === 'Thick' ? 4 : 5
      const wanted = opts.design === 'Thin' ? 6 : opts.design === 'Thick' ? 22 : 14
      const hole = Math.max(26, size * (n > 8 ? 0.15 : 0.2))
      const stroke = Math.max(2, Math.min(wanted, (outer - hole - (n - 1) * gap) / Math.max(n, 1)))
      const baseInner = Math.max(hole, outer - n * (stroke + gap) + gap)
      const band = Math.floor((dist - baseInner + gap / 2) / (stroke + gap))
      if (band < 0 || band >= n) return null
      const frac = (((Math.atan2(dy, dx) + Math.PI / 2) / (Math.PI * 2)) % 1 + 1) % 1
      const maxShare = Math.max(...points.map((pt) => pt.share ?? 0), 1e-9)
      if (frac > (points[band].share ?? 0) / maxShare + 0.02) return null
      return band
    }
    // Pixel geometry: fraction-space atan2 skews the angle on wide cards.
    // SVG share charts reserve a legend band below the circle; islands
    // centre the square (pie Labels / ring reserve a side legend).
    let cx = width / 2
    let cy = height / 2
    let R = Math.min(width, height) / 2
    let inner = 0
    if (opts.island) {
      // Mirror SquareLegend exactly: the island title row takes 24px,
      // side legend at >=380px wide, bottom legend below that (its
      // height counts every category, not a top-6 cap); PieChart
      // outer = size/2 - hover offset (9), hole only for Donut
      // (size * 0.30) — a solid pie has no hole to exclude.
      const titleH = opts.title ? 24 : 0
      const bodyH = Math.max(40, height - titleH)
      const sideLegend = chart === 'pie' && width >= 380
      if (chart === 'pie' && !sideLegend) {
        const bottom = bottomLegendLayout(width, bodyH, n, bottomLegendCols(points.map((pt) => pt.label)))
        const size = bottom.size
        cx = width / 2
        cy = titleH + (bodyH - (size + 6 + bottom.legendHeight)) / 2 + size / 2
        R = size / 2 - 9
        inner = opts.design === 'Donut' ? Math.max(size * 0.3, Math.min(38, size * 0.38)) : 0
      } else {
        const longest = Math.max(0, ...points.map((pt) => pt.label.length))
        const { size, legendWidth: legendW } = squareLegendLayout(width, bodyH, sideLegend,
          Math.min(260, Math.max(n >= 6 ? 172 : 136, longest * 6.2 + 128)))
        cx = sideLegend ? Math.max(0, (width - (size + 6 + legendW)) / 2) + size / 2 : width / 2
        cy = titleH + bodyH / 2
        R = size / 2 - 9
        inner = chart === 'pie' && opts.design === 'Donut'
          ? Math.max(size * 0.3, Math.min(38, size * 0.38)) : 0
      }
    } else if (['pie', 'ring'].includes(chart) && ((height < 170 && width >= 160) || (height < 210 && width >= 320))) {
      // Short visual (editor zoom): renderBody draws the circle left
      // with a side legend; hover must use that same centre/radius or
      // slice hover (pop + centre counter) lands on empty card.
      const top = opts.title ? 30 : 10
      ;({ R, cx, cy } = donutGeometry(width, height, top, 0))
      inner = chart === 'ring' ? R * (opts.design === 'Thin' ? 0.8 : opts.design === 'Thick' ? 0.44 : 0.64)
        : opts.design === 'Pie' ? 0 : R * 0.64
    } else if (['pie', 'ring', 'sunburst', 'rose'].includes(chart)) {
      // Sunburst legend lists the inner dimension, not the leaves.
      const legendLabels = chart === 'sunburst' && points.some((pt) => pt.level === 1)
        ? points.filter((pt) => pt.level === 1).map((pt) => pt.label)
        : points.map((pt) => pt.label)
      const legendRows = legendLayout(legendLabels, width, height, chart === 'pie' || chart === 'ring' ? legendLabels.length : 6).rows
      if (chart === 'pie' || chart === 'ring') {
        // Same geometry the drawn donut uses (donutGeometry).
        ;({ R, cx, cy } = donutGeometry(width, height, top, legendRows))
      } else {
        const legendH = legendRows * 15 + 10
        R = Math.max(12, Math.min(width, height - top - legendH) / 2 - 10)
        cy = top + (height - top - legendH) / 2
      }
      inner = chart === 'ring' ? R * (opts.design === 'Thin' ? 0.8 : opts.design === 'Thick' ? 0.44 : 0.64)
        : chart === 'pie' ? (opts.design === 'Pie' ? 0 : opts.design === 'Donut' ? R * 0.64 : 0)
        : chart === 'sunburst' ? R * 0.3 : chart === 'rose' ? Math.max(16, R * 0.42) : 0
    }
    const dx = xFrac * width - cx
    const dy = yFrac * height - cy
    const dist = Math.hypot(dx, dy)
    if (['pie', 'ring', 'sunburst', 'rose'].includes(chart)) {
      if (dist > R + 6 || dist < inner) return null
    } else if (dist < Math.min(width, height) * 0.07 && chart !== 'radar') return null
    let frac = (((Math.atan2(dy, dx) + Math.PI / 2) / (Math.PI * 2)) % 1 + 1) % 1
    // The bklit PieChart starts its first slice at 9 o'clock
    // (d3 startAngle -PI/2), the SVG pie at 12: island clicks
    // rotate a quarter turn or every slice is off by that much.
    if (opts.island && chart === 'pie') frac = (frac + 0.25) % 1
    if (chart === 'ring' && opts.design === 'Square' && !opts.island) {
      // Perimeter fraction of the square ring (starts top centre, clockwise).
      const half = Math.max(Math.abs(dx), Math.abs(dy), 1e-9)
      const px = dx / half, py = dy / half
      frac = py <= -0.999 ? (px + 1) / 8
        : px >= 0.999 ? 0.25 + (py + 1) / 8
        : py >= 0.999 ? 0.5 + (1 - px) / 8
        : 0.75 + (1 - py) / 8
    }
    // Equal-sector / equal-node charts: sector by angle, never by share.
    if (chart === 'rose') {
      const slot = clampSlot(frac)
      const maxShare = Math.max(...points.map((pt) => pt.share ?? 0), 1e-9)
      const petalR = inner + (R - inner) * ((points[slot]?.share ?? 0) / maxShare)
      return dist <= petalR + 4 ? slot : null
    }
    if (chart === 'radar' || chart === 'chord' || chart === 'network' || chart === 'globe' || chart === 'globebklit')
      return (Math.round(frac * n) % n) + 0
    if (chart === 'sunburst') {
      const level = !opts.island && opts.design !== 'One Ring' && dist < R * 0.59 && points.some((pt) => pt.level === 1) ? 1 : 0
      const ring = points.map((pt, i) => [pt, i] as const).filter(([pt]) => (pt.level ?? 0) === level)
      let acc = 0
      for (const [pt, i] of ring) {
        acc += pt.share ?? 0
        if (frac <= acc) return i
      }
      return ring.length ? ring[ring.length - 1][1] : null
    }
    if (points.every((pt) => pt.share !== null)) {
      let acc = 0
      for (let i = 0; i < n; i++) {
        acc += points[i].share ?? 0
        if (frac <= acc) return i
      }
      return n - 1
    }
    return clampSlot(frac)
  }
  if (layout === 'ring') {
    // Real ring geometry: radial rings step 0.11R from the outer edge,
    // activity rings 0.15R with the legend band reserved below.
    const legendRows = legendLayout(points.map((pt) => pt.label), width, height).rows
    const legendH = chart === 'activity' ? legendRows * 15 + 10 : 0
    const semi = chart === 'activity' && opts.design === 'Semi'
    const plotH = Math.max(20, height - top - legendH)
    const R = chart === 'activity'
      ? semi ? Math.max(12, Math.min(width / 2 - 10, plotH - 8))
        : Math.max(12, Math.min(width, plotH) / 2 - 10)
      : Math.max(12, Math.min(width, height - top) / 2 - 18)
    const cy = chart === 'activity'
      ? semi ? top + plotH / 2 + R / 2 : top + plotH / 2
      : top + (height - top) / 2
    const dx = xFrac * width - width / 2, dy = yFrac * height - cy
    const dist = Math.hypot(dx, dy)
    const stroke = chart === 'activity'
      ? Math.max(3, Math.min(11, R * 0.13, n > 1 ? (R * 0.75) / n : 11)) : 0
    const step = R * (chart === 'activity' ? 0.15 : 0.11)
    const band = Math.max(0, Math.round(((chart === 'activity' ? R - stroke / 2 : R) - dist) / step))
    if (band < 0 || band >= n || dist > R + 14) return null
    if (chart === 'activity') {
      // Sweep gap is no datum: Semi draws the top half, 270° leaves the
      // bottom-left quarter empty.
      const frac = (((Math.atan2(dy, dx) + Math.PI / 2) / (Math.PI * 2)) % 1 + 1) % 1
      if (opts.design === 'Semi' && frac > 0.25 && frac < 0.75) return null
      if (opts.design === '270°' && frac > 0.75) return null
    }
    return band + 0
  }
  if (layout === 'grid') {
    const cols = chart === 'calendar' ? 14
      : Math.max(1, Math.ceil(Math.sqrt(n * (width / Math.max(height - 40, 1)))))
    const rows = Math.ceil(n / cols)
    const col = Math.min(cols - 1, Math.max(0, Math.floor(xFrac * cols)))
    const row = Math.min(rows - 1, Math.max(0, Math.floor(yFrac * rows)))
    return Math.min(n - 1, row * cols + col)
  }
  if (layout === 'y') {
    // Row geometry per surface: island horizontal bars have fixed
    // margins; SVG horizontal bars reserve legend + value axis.
    let topPx = opts.title ? 38 : 18
    let bottomPx = 8
    if (chart === 'bar' && (opts.design ?? '').includes('Horizontal')) {
      if (opts.island) { topPx = 12; bottomPx = 28 }
      else {
        const multi = (points[0]?.rows.length ?? 1) > 1
        topPx = top + 8 + (multi ? 16 : 0)
        bottomPx = 26
      }
    }
    const f = (yFrac * height - topPx) / Math.max(10, height - topPx - bottomPx)
    if (f < -0.02 || f > 1.02) return null
    return clampSlot(f)
  }
  if (layout === 'x') {
    if (chart === 'treemap' && points.every((pt) => pt.share !== null)) {
      let acc = 0
      for (let i = 0; i < n; i++) {
        acc += points[i].share ?? 0
        if (xFrac <= acc) return i
      }
      return n - 1
    }
    const axisCharts = ['bar', 'line', 'area', 'composed', 'waterfall', 'candlestick', 'profitloss', 'stream', 'sparkline', 'live', 'particle']
    // Island margins are fixed CSS px; sparkline island pads 12px and
    // spans the full width (no axes). Horizon/ridge bands plot 52..w-18.
    const left = opts.island
      ? chart === 'sparkline' ? 12 : 58
      : chart === 'horizon' || chart === 'ridge' ? 52
      : axisCharts.includes(chart) ? Math.min(48, Math.max(30, width * 0.16)) : 12
    const right = opts.island
      ? chart === 'sparkline' ? 12 : chart === 'bar' ? 28 : chart === 'composed' ? 56 : 24
      : chart === 'horizon' || chart === 'ridge' ? 18 : 12
    const px = xFrac * width
    if (opts.island && (px < left || px > width - right)) return null
    const f = (px - left) / Math.max(10, width - left - right)
    // Point charts draw datums edge-to-edge: nearest point, not slot.
    const pointCharts = ['line', 'area', 'live', 'particle', 'fx-lightband', 'fx-aurora', 'stream', 'horizon', 'ridge']
    if (pointCharts.includes(chart) || (chart === 'sparkline' && opts.design !== 'Bars'))
      return Math.min(n - 1, Math.max(0, Math.round(f * (n - 1))))
    return clampSlot(f)
  }
  return 0
}
