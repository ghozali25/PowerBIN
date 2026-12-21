# Animated charts — PowerBA catalog in PowerBIN

Phase 2 (ali, 21 Dec 2026): **every** chart and effect from PowerBA
(`ghozali25/PowerBA`, bklit catalog) is in PowerBIN's chart list. Nothing
was dropped. Rendering is dependency-free SVG in
`app/src/lib/animated.ts` (ported from PowerBA's own canvas catalog;
no React islands, no new dependencies — same code on desktop and web).
Data is always the engine's summarized visual data
(`export.visualData`, filters/slicers applied), never dummy data.

## How convert works

- **Home ribbon → Style → Animated / Fidelity**: converts the whole page.
- **Visualizations pane → Animated charts (PowerBA)**: pick any chart or
  effect for the selected visual; gauge design picker shows the 13
  variants. "Back to Fidelity" per visual.
- Convert changes drawing only — fields, filters, slicers, cross-filter
  unchanged. Table/matrix/slicer have no animated counterpart and stay
  fidelity; card/KPI become an animated number.
- Style persists as PowerBIN metadata in `localStorage`
  (`powerbin-style-v1`, keyed report/page/visual). The PBIX/PBIP file is
  never touched, so Power BI Desktop still opens it (fidelity there).
  Published `/d/<slug>` pages use the same frontend, so visitors can
  convert too; the choice is per browser until server-side style
  metadata lands. Changing style = converting again via the same menu.

## Charts (25, PowerBA catalog order)

| PowerBA chart | PowerBIN fidelity counterpart | Status | Notes |
| --- | --- | --- | --- |
| Area Chart | areaChart, stackedAreaChart | existed | |
| Bar Chart | bar/column/clustered | existed | |
| Box Plot Chart | — | **new** | Quartiles from visual rows |
| Candlestick Chart | — | **new** | O/H/L/C derived from value series when only one measure |
| Choropleth Chart | filledMap, shapeMap | existed | Tile-grid; no world geometry shipped, regions are tiles not map shapes |
| Composed Chart | line+column combos | existed | Bars + second series line |
| Funnel Chart | funnel | existed | |
| Gantt Chart | — | **new** | Start/end columns when two measures, else value-length bars |
| Gauge | gauge | existed | 13 variants: Notches, Needle, Triangle, Polygon, Solid Arc, Sector, Progress Ring, Zones, Dots, Gradient, Pattern, Semicircle, Linear |
| Globe Chart PowerBA | map, azureMap | existed | Stylised globe + category markers; no world geometry |
| Globe Chart Bklit | map, azureMap | existed | Wireframe variant, same data limits |
| Heatmap Chart | — | **new** | |
| Line Chart | lineChart | existed | |
| Live Line Chart | — | **new** | Live pulse over the visual series |
| Particle Line | lineChart | existed | Also an effect |
| Pie Chart | pieChart | existed | |
| Profit/Loss Line | — | **new** | Period-over-period change, green/red |
| Radar Chart | — | **new** | |
| Radial Chart | — | **new** | |
| Ring Chart | donutChart | existed | |
| Sankey Chart | — | **new** | Two-stage total → categories (one category level in visual data) |
| Scatter Chart | scatterChart | existed | Second measure as Y when present |
| Sparkline | — | **new** | |
| Sunburst Chart | treemap | existed | Single ring (one category level), total in centre |
| Waterfall Chart | waterfallChart | existed | |

10 of 25 are new to PowerBIN; 15 map to existing visual types.
Plus card/KPI → animated number (not a PowerBA catalog chart).

## Effects (7)

Particle Line, Light Band, Aurora Strands, Glitch Bars, Glyph Rain,
Slice Sparks, Warm Glow — selectable per visual in the pane, rendered
as animated overlays (or the chart itself for particle/glitch/glyph/
sparks/glow/light-band/aurora chart forms).

## Limits (honest)

- Globe/choropleth have no world geometry in the bundle; they render
  stylised/tile forms from category values.
- Sankey/sunburst use the one category level the summarized visual
  data provides.
- Style metadata is browser-local for now (see above).
- Visual result needs ali's eyes in the browser; automated checks
  cover registry completeness, CSV parsing and SVG generation for
  every chart/effect/gauge variant.
