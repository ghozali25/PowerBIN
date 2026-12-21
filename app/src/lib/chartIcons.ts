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

export function chartIconSvg(id: string, size = 20): string {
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
