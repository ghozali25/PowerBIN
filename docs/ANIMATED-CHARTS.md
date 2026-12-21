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

## Full catalog (21 Dec 2026, ali: visuals.html + designs.html)

visuals.html shows 42 cards. 18 were missing from the first Animated
pass and are now in: Chord, Treemap, Bullet, Calendar Heatmap,
Word Cloud, Network Graph, Parallel Coordinates, Streamgraph,
Activity Gauge, Horizon Chart, Ridgeline Plot, Lollipop Chart,
Rose Donut, Linear Gauge, Date Picker Slicer, Slicer Panel,
KPI Card, Pictogram. Union with the 25 bklit TYPES = 43, plus
Power BI standard Card, Multi-row Card, Table, Matrix and
Decomposition Tree as selectable Animated visuals = **48 chart
entries**, 7 effects.

KPI Card / Card: count-up value, delta vs previous point,
sparkline, target progress bar; selectable in the pane, not only
a convert target. Date Picker / Slicer Panel render the panel;
actual filtering stays with the fidelity slicer (honest limit).
Chord/network/decomposition use the one category level in
summarized visual data (total hub / branches).

### Designs (designs.html + bklit DESIGNS)

Every chart has a Design picker in the Visualizations pane
(`ANIMATED_DESIGNS`): per-chart designs from bklit-catalog
(e.g. area Gradient/Solid/Step/Dots/Glow/Minimal, bar
Rounded/Sharp/Lollipop/Pattern/Horizontal/Glow, pie
Donut/Pie/Exploded/Pattern/Glow/Labels, gauge 13) plus the
designs.html selectors: KPI Card 12 themes (Light, Dark, Navy,
Mint, Sunset, Glass, IBCS, Minimal, Neon, Pastel, Forest, Mono),
Combo 5 (Bar + Line, Area + Line, Stacked Bar + Line, Dual Axis,
Powerviz), Date Picker 6 (Cream, Dark Yellow, White, Teal,
Pop-up, Preset Sidebar), Activity Gauge 4 (Full, 270°, Semi,
Pattern fill), Slicer Panel 4 (Light, Dark, Navy, Mint),
Linear Gauge 6 (Linear, Bar in Bar, Cylinder, Thermometer,
Linear Vertical, Bar in Bar Vertical). Colour themes (bklit
VARIANTS): Default, Ocean, Sunset, Forest, Neon, Pastel, Mono,
IBCS — Theme picker next to Design. Design/theme persist with
the visual style.

### Power BI standard visuals not animated

Key influencers, Q&A, Smart narrative, Paginated report,
Power Apps and Power Automate visuals need Microsoft AI/service
backends; they stay fidelity with honest explanations in the
ribbon audit, not silently dropped. Map/filled map/azure map
convert to Globe/Choropleth (no world geometry shipped).

## Chart-support matrix (verified 21 Dec 2026)

Automated matrix in `app/tests/animated.test.ts` ("matrix: …"): all 48
Animated charts + 7 effects × 13 data shapes (normal, single point,
negative, all-negative, zero, text-only, slicer text, numeric year
labels, card, gauge Y/Min/Max/Target, parenthesised negatives, blanks,
60 categories, tiny values) × 3 sizes (420×300, 160×100, 80×60), plus
every design × every theme on signed data, plus every fidelity
`visualType` in `FIDELITY_VISUAL_TYPES` mapped through `animatedFor`.
Pass bar: SVG renders with no "No data", no NaN/Infinity, no negative
geometry, and real labels/values present (slicer values, text-table
cells, year axis, gauge value, third measure in bar/line).

Fidelity side (`pbi-render`): every built-in visual type has a renderer.
`hundredPercentStackedAreaChart` renders as a 100% stacked area (percent
axis); `listSlicer`/`textSlicer` use the slicer renderer; types without a
dedicated renderer (decomposition tree, key influencers, scorecard, Q&A,
narrative, paginated report, R/Python, Power Apps/Automate, custom
visuals) render their summarized data as a table — placeholder only when
there is no table data, embedded content never executed. See
[VISUALS.md](VISUALS.md).

Honest limits that remain (not "unsupported"): globe/choropleth have no
world geometry (stylised/tile forms); sankey/sunburst/chord/network/
decomposition use the one category level in summarized data (hub-and-
spoke, no invented pair edges); candlestick derives O/H/L/C from the
value series when only one measure is bound; bklit React islands cover
24 of the 48 catalog ids and take at most two numeric series — the rest,
text-only data, and 3+ measures render in the SVG renderer so no data is
dropped; row-heavy charts cap visible rows to the card height and show
"+N more". In the editor, an Animated visual whose summarized data is
empty/failed leaves the fidelity visual visible instead of covering it
with a "No data" card; Dashboard shows the visual title card instead.
