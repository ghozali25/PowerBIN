// Chart icons for the Animated picker: Lucide (ISC/MIT, lucide.dev) icon
// nodes rendered as inline SVG — icon-only grid like Power BI Visualizations,
// chart name in the tooltip.
import {
  Activity, AudioLines, CalendarDays, ChartArea, ChartBar, ChartCandlestick,
  ChartColumn, ChartGantt, ChartLine, ChartNetwork, ChartNoAxesCombined,
  ChartPie, ChartRadar, ChartScatter, CircleGauge, Donut, Flame, Funnel,
  GitFork, Globe, Grid3x3, Hash, LayoutDashboard, LayoutGrid, ListTree,
  Network, Rainbow, Rows3, Sigma, Sparkles, Table, TrendingUp, Type,
  Waves, Zap, type IconNode,
} from 'lucide'

const ICONS: Record<string, IconNode> = {
  area: ChartArea, bar: ChartColumn, boxplot: ChartBar, candlestick: ChartCandlestick,
  choropleth: Globe, composed: ChartNoAxesCombined, funnel: Funnel, gantt: ChartGantt,
  gauge: CircleGauge, globe: Globe, globebklit: Globe, heatmap: Grid3x3,
  line: ChartLine, live: Activity, particle: Sparkles, pie: ChartPie,
  profitloss: TrendingUp, radar: ChartRadar, radial: Donut, ring: Donut,
  sankey: GitFork, scatter: ChartScatter, sparkline: AudioLines, sunburst: Donut,
  waterfall: ChartColumn, chord: Network, treemap: LayoutGrid, bullet: ChartBar,
  calendar: CalendarDays, wordcloud: Type, network: ChartNetwork, parallel: Rows3,
  stream: Waves, activity: Activity, horizon: ChartArea, ridge: AudioLines,
  lollipop: ChartColumn, rose: Donut, linear: ChartBar, datepicker: CalendarDays,
  slicerpanel: LayoutDashboard, kpi: Sigma, pictogram: Hash, card: Sigma,
  multirow: Rows3, table: Table, matrix: Grid3x3, decomposition: ListTree,
  'fx-lightband': Zap, 'fx-aurora': Rainbow, 'fx-glitch': Zap, 'fx-glyph': Type,
  'fx-sparks': Sparkles, 'fx-glow': Flame,
}

/* The three geo charts get distinct icons (they all read as the
 * same Lucide globe before): PowerBA = orange pin on a globe,
 * Bklit = hatched globe with a dark marker, Choropleth = flat
 * coloured regions. */
const GEO_ICONS: Record<string, string> = {
  globe:
    '<circle cx="10" cy="13" r="8"/><path d="M2 13h16"/><path d="M10 5c2.4 2.2 3.6 5 3.6 8S12.4 18.8 10 21c-2.4-2.2-3.6-5-3.6-8S7.6 7.2 10 5Z"/>' +
    '<path d="M13.5 10.5 18 6" stroke="#f97316"/><circle cx="19" cy="5" r="2.4" fill="#f97316" stroke="#f97316"/>',
  globebklit:
    '<circle cx="12" cy="12" r="9"/><path d="M5.5 6.5 18.5 19.5M9 3.8l11.2 11.2M3.8 9l11.2 11.2" stroke-width="1.2"/>' +
    '<circle cx="15" cy="9" r="2.2" fill="currentColor"/>',
  choropleth:
    '<path d="M3 6l6-2 5 2 7-1v6l-6 2-4-2-8 2Z" fill="currentColor" fill-opacity=".25"/>' +
    '<path d="M3 13l8-2 4 2 6-2v7l-7 1-5-2-6 1Z"/><path d="M9 4v7M14 6v5"/>',
}

export function chartIconSvg(id: string, size = 20): string {
  if (GEO_ICONS[id]) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${GEO_ICONS[id]}</svg>`
  }
  const node = ICONS[id] ?? ChartColumn
  const inner = node
    .map(([tag, attrs]) => {
      const a = Object.entries(attrs)
        .map(([k, v]) => `${k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}="${v}"`)
        .join(' ')
      return `<${tag} ${a}/>`
    })
    .join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`
}
