/* PowerBA x Bklit UI (MIT, https://bklit.com) — group C renderers.
   Real bklit registry components from ./bklit-src/charts (not canvas clones):
   box plot + waterfall (BarChart layers), heatmap (contribution calendar),
   gantt, choropleth and globe (GeoJSON from assets/world.geo.json).
   Each renderer fills its parent; labels stay inside via chart margins. */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { compactValue } from "../lib/displayValue";
import { countryName, detectGeo, facingEntries, geoCoverage, geoFallbackRows, geocodePlace, globeChromeLayout, globeFit, globeFlatInsets, normalizePlace, parsePlaceLabel, quantileBuckets, resolveCountry, sphericalCentre, type GlobeChromeLayout, type PlaceCandidate, type QuantileBucket } from "../lib/geo";
import { clearVisualProblems, reportVisualProblems, visualFallbackProblems, type VisualFallback } from "../lib/problems";
import { BarChart } from "./bklit-src/charts/bar-chart";
import { Bar } from "./bklit-src/charts/bar";
import { BarTick, BarWhisker } from "./bklit-src/charts/bar-whisker";
import { BarXAxis } from "./bklit-src/charts/bar-x-axis";
import { BarYAxis } from "./bklit-src/charts/bar-y-axis";
import { boxPlotData } from "./bklit-src/charts/box-plot";
import { waterfallData } from "./bklit-src/charts/waterfall";
import { Grid } from "./bklit-src/charts/grid";
import { YAxis } from "./bklit-src/charts/y-axis";
import { ChartTooltip } from "./bklit-src/charts/tooltip";
import { PatternPreset } from "./bklit-src/charts/pattern-preset";
import {
  HeatmapCells,
  HeatmapChart,
  HeatmapInteractionBoundary,
  HeatmapInteractionProvider,
  HeatmapLegend,
  HeatmapTooltip,
  HeatmapXAxis,
  HeatmapYAxis,
  buildHeatmapRowOpacity,
} from "./bklit-src/charts/heatmap";
import {
  GanttAxis,
  GanttBars,
  GanttChart,
  GanttDeadline,
  GanttDependencies,
  GanttGrid,
  GanttLabel,
  GanttLabelDescription,
  GanttLabels,
  GanttToday,
  GanttTooltip,
} from "./bklit-src/charts/gantt";
import {
  ChoroplethBackground,
  ChoroplethChart,
  ChoroplethFeatureComponent,
  ChoroplethGraticule,
  ChoroplethLabels,
  ChoroplethMarker,
  ChoroplethTooltip,
} from "./bklit-src/charts/choropleth";
import {
  GlobeChart,
  GlobeFeature,
  GlobeGraticule,
  GlobeLabels,
  GlobeMarker,
  GlobeSphere,
  GlobeTooltip,
  GlobeViewToggle,
  GlobeZoomControls,
} from "./bklit-src/charts/globe";
import {
  useGlobeInteraction,
  useGlobeStable,
} from "./bklit-src/charts/globe/globe-context";
import { useChoroplethInteraction } from "./bklit-src/charts/choropleth/choropleth-context";
import { ChartStatFlow } from "./bklit-src/charts/chart-stat-flow";
import { TooltipContent } from "./bklit-src/charts/tooltip";
import {
  useChartHoverSelector,
  useChartStable,
  useSettledYScale,
} from "./bklit-src/charts/chart-context";

export interface Data {
  months: [string, number, number][]; // [YYYY-MM, revenue, invoice]
  cats: [string, number][];
  dests: [string, number][]; // ISO3 code (UAE -> ARE), revenue
  destNames?: Record<string, string>;
  /** Real measure names behind the values (PowerBIN visual data). */
  series?: string[];
  /** Series are legend-field values: legend items cross-filter. */
  legendSeries?: boolean;
  /** Format a measure value with its model format string. */
  formatValue?: (series: number, value: number) => string;
  /** Real visual rows: every category, values aligned with `series`. */
  rows?: { label: string; values: number[]; sourceIndex?: number }[];
  /** Grand total per series from the engine (same filter context,
   * grouping dropped); null/absent = fall back to the row sum. */
  totals?: (number | null)[];
  /** True when rows/series are the visual's real data (editor/view):
   * draw every category and series, never demo/truncate/fabricate. */
  realData?: true;
  /** Selected category indices: outline follows the datum shape
   * (cell / bar / segment / country), never a bounding box. */
  selectedIndices?: number[];
  __uid?: number;
}

/* Theme palette (Ocean etc.) arrives as --chart-1..5 on the host;
   the old hardcoded default palette ignored the chosen theme. */
const PAL = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)", "var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];
const INK = "var(--chart-foreground)";
/* Land with no data: slate, not near-white — #e4e4e7 on the pale
   ocean read as a blank white globe. #cbd5e1 still washed out at
   default visual size under the hatch; one step darker. */
const NO_DATA = "#b6c2d2";

const compact = compactValue;
const signed = (v: number) => (v > 0 ? "+" : v < 0 ? "-" : "") + compact(Math.abs(v));
const mix = (color: string, pct: number) =>
  `color-mix(in oklch, ${color} ${pct}%, transparent)`;
const shortCat = (name: string) => name.replace(/^Category\s*/i, "Cat ");

const fillBox: React.CSSProperties = {
  position: "relative", width: "100%", height: "100%", minHeight: 0, overflow: "hidden",
};
const centerNote: React.CSSProperties = {
  ...fillBox, display: "flex", alignItems: "center", justifyContent: "center",
  fontSize: 12, color: "var(--chart-label)",
};
const Empty = () => <div style={centerNote}>No data</div>;

/** Measure the card so fixed-geometry charts (mercator scale, square
    heatmap cells, gantt rows) can be sized to fill it exactly. */
function useBox<T extends HTMLElement>() {
  const [box, setBox] = useState<[number, number]>([0, 0]);
  const roRef = useRef<ResizeObserver | null>(null);
  // Callback ref: geo renderers first return a loading note with no
  // measured div, so a mount-only effect saw ref=null and never
  // observed (box stayed 0x0, small-card layout never engaged).
  const ref = React.useCallback((el: T | null) => {
    roRef.current?.disconnect();
    roRef.current = null;
    if (!el) return;
    const apply = () => setBox((prev) =>
      prev[0] === el.clientWidth && prev[1] === el.clientHeight
        ? prev : [el.clientWidth, el.clientHeight]);
    const ro = new ResizeObserver(apply);
    roRef.current = ro;
    ro.observe(el);
    apply();
  }, []);
  return { ref, w: box[0], h: box[1] };
}

/* ------------------------------------------------------- real-data shared
   Editor/view payload: rows = every category, values aligned with series.
   Real paths below draw all of it; the catalog demo paths stay untouched. */
const isReal = (d: Data) => Boolean(d.realData && d.rows?.length);
const seriesCount = (d: Data) =>
  Math.max(1, d.series?.length ?? 0, ...(d.rows ?? []).map((r) => r.values.length));
const seriesName = (d: Data, j: number) => d.series?.[j] || `Series ${j + 1}`;
/** Header total for series `j`: the engine grand total when present
 * (distinct count / average measures do not total by summing grouped
 * rows — the map read 826 beside a KPI card's true 640), else the
 * grouped-row sum (catalog/demo payloads carry no totals). */
const grandTotal = (d: Data, j = 0) => {
  const t = d.totals?.[j];
  return t !== null && t !== undefined && Number.isFinite(t)
    ? t
    : (d.rows ?? []).reduce((s, r) => s + (r.values[j] ?? 0), 0);
};
/** Exact model format for tooltips; short form (currency prefix + compact)
 * for axis / in-chart labels so they always fit. */
const fmtFull = (d: Data, j: number, v: number) =>
  d.formatValue ? d.formatValue(j, v) : compact(v);
const fmtShort = (d: Data, j: number, v: number) => {
  const full = fmtFull(d, j, v);
  if (full.length <= 9) return full;
  const prefix = full.match(/^[^\d\-.,\s]+/)?.[0] ?? "";
  return prefix + compact(v);
};
const fmtSigned = (d: Data, j: number, v: number) =>
  (v > 0 ? "+" : "") + fmtShort(d, j, v);
/** Currency prefix for the counting header (NumberFlow counts the number;
 * the exact format string still shows in tooltip + labels). */
const countPrefix = (d: Data, j: number) => {
  if (!d.formatValue) return undefined;
  const m = d.formatValue(j, 1234.5).match(/^[^\d\-.,\s]+/);
  return m ? m[0] : undefined;
};
const trunc = (s: string, n: number) => (s.length > n ? s.slice(0, Math.max(1, n - 1)) + "…" : s);
/** Header label chars that fit beside the compact value. */
const headerLabelMax = (width: number) =>
  width > 0 ? Math.max(8, Math.min(64, Math.floor((width - 72) / 5.8))) : 64;
/** Choropleth marker label for the card width: the declutter
 * drops a label wider than the tile, so on tiny cards the name
 * ellipsises (and the value suffix goes first) instead of the
 * largest country losing its label entirely. */
const mapEntryLabel = (name: string, valueText: string, width: number) => {
  if (!(width > 0) || width >= 300) return valueText ? `${name} · ${valueText}` : name;
  const maxChars = Math.max(6, Math.floor((width - 24) / 6.2));
  if (width < 200) return trunc(name, maxChars);
  const full = valueText ? `${name} · ${valueText}` : name;
  return full.length <= maxChars ? full : trunc(name, maxChars);
};
const selSet = (d: Data) => new Set(d.selectedIndices ?? []);

/** Counting header: NumberFlow counts the total at rest and counts to the
 * hovered / selected datum (same centre behaviour as pie/ring/sparkline). */
function CountHeader({ d, j = 0, value, label, compact, labelMax = 64 }: {
  d: Data; j?: number; value: number; label: string; compact?: boolean;
  /** Compact row shares its line with the value: map callers cap
   * the label to the card width so it ellipsises instead of
   * clipping both sides under justify-center + overflow hidden. */
  labelMax?: number;
}) {
  return (
    <div style={{
      flex: "none", height: compact ? 22 : 38, display: "flex",
      flexDirection: compact ? "row" : "column", gap: compact ? 6 : 0,
      alignItems: compact ? "baseline" : "center", justifyContent: "center", lineHeight: 1.15,
      overflow: "hidden", padding: "0 8px",
    }}>
      <ChartStatFlow
        value={Number.isFinite(value) ? value : 0}
        label={trunc(label, labelMax)}
        prefix={countPrefix(d, j)}
        formatOptions={{ notation: "compact", maximumFractionDigits: 1 } as any}
        valueClassName={compact ? "text-base font-bold leading-none" : "text-xl font-bold"}
        labelClassName={compact ? "text-[10px] leading-none" : "text-[11px]"}
      />
    </div>
  );
}

/** Floating tooltip for the custom-SVG real paths (heatmap / gantt). */
function FloatTip({ x, y, w, title, rows }: {
  x: number; y: number; w: number; title: string;
  rows: { color: string; label: string; value: string }[];
}) {
  const estW = Math.min(280, Math.max(0, w - 8));
  const flipX = x + 14 + estW > w - 4;
  const left = Math.max(4, Math.min(flipX ? x - 14 - estW : x + 14, w - estW - 4));
  return (
    <div style={{
      position: "absolute", left: 0, top: 0, zIndex: 8, pointerEvents: "none",
      transform: `translate(${left}px,${y + 14}px)`,
      background: "var(--chart-tooltip-background,#111827)",
      color: "var(--chart-tooltip-foreground,#f9fafb)",
      borderRadius: 10, padding: "8px 10px", fontSize: 11, lineHeight: 1.45,
      boxShadow: "0 8px 24px rgba(0,0,0,.28)", maxWidth: "min(280px, calc(100vw - 16px))", overflowWrap: "anywhere",
    }}>
      <div style={{ fontWeight: 700, marginBottom: 2 }}>{title}</div>
      {rows.map((r, i) => (
        <div key={i} style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere" }}>
          <i style={{ width: 8, height: 8, borderRadius: 2, background: r.color, flex: "none" }} />
          <span style={{ opacity: 0.75 }}>{r.label}</span>
          <b style={{ marginLeft: "auto", paddingLeft: 12 }}>{r.value}</b>
        </div>
      ))}
    </div>
  );
}

/** Reports the BarChart hovered band index up for the counting header. */
function HoverReporter({ onHover }: { onHover: (i: number | null) => void }) {
  const idx = useChartHoverSelector((s: any) => s.hoveredBarIndex ?? s.tooltipData?.index ?? null);
  useEffect(() => { onHover(idx); }, [idx, onHover]);
  return null;
}
(HoverReporter as any).__chartNonSeries = true;
(HoverReporter as any).__isPostOverlay = true;

interface RangeRect { i: number; x: number; y: number; w: number; h: number; cx: number; cy: number; end: number; base: number }
/** Range-bar geometry (baseKey -> dataKey) replicated from bklit Bar so
 * labels / connectors / selection sit exactly on the drawn bars. */
function useRangeRects(baseKey: string, dataKey: string): RangeRect[] {
  const ctx = useChartStable();
  const scale = useSettledYScale();
  if (!ctx.barScale || !ctx.barXAccessor || !ctx.bandWidth) return [];
  const horizontal = ctx.orientation === "horizontal";
  return ctx.data.map((row, i) => {
    const bandPos = ctx.barScale!(ctx.barXAccessor!(row)) ?? 0;
    const base = Number(row[baseKey]);
    const end = Number(row[dataKey]);
    const a = scale(base) ?? 0;
    const b = scale(end) ?? 0;
    return horizontal
      ? { i, x: Math.min(a, b), y: bandPos, w: Math.abs(b - a), h: ctx.bandWidth!, cx: (a + b) / 2, cy: bandPos + ctx.bandWidth! / 2, end, base }
      : { i, x: bandPos, y: Math.min(a, b), w: ctx.bandWidth!, h: Math.abs(b - a), cx: bandPos + ctx.bandWidth! / 2, cy: (a + b) / 2, end, base };
  });
}

/** Selection outline on the datum's own range-bar rect (box / waterfall). */
function RangeSelection({ baseKey, dataKey, selected }: {
  baseKey: string; dataKey: string; selected: number[];
}) {
  const rects = useRangeRects(baseKey, dataKey);
  const sel = new Set(selected);
  return (
    <g pointerEvents="none" aria-hidden="true">
      {rects.filter((r) => sel.has(r.i)).map((r) => (
        <rect key={r.i} x={r.x - 1.5} y={r.y - 1.5}
          width={Math.max(2, r.w + 3)} height={Math.max(2, r.h + 3)}
          rx={Math.min(8, Math.min(r.w, r.h) / 2 + 1.5)}
          fill="none" stroke="var(--foreground,#09090b)" strokeWidth={2}
          style={{ filter: "drop-shadow(0 3px 4px rgba(0,0,0,.35))" }} />
      ))}
    </g>
  );
}
(RangeSelection as any).__chartNonSeries = true;
(RangeSelection as any).__isPostOverlay = true;

/** Always-on value label at each range bar's end (above / below by sign). */
function RangeLabels({ baseKey, dataKey, text }: {
  baseKey: string; dataKey: string; text: (i: number) => string;
}) {
  const ctx = useChartStable();
  const rects = useRangeRects(baseKey, dataKey);
  const horizontal = ctx.orientation === "horizontal";
  return (
    <g pointerEvents="none" aria-hidden="true">
      <style>{`@keyframes bklit-c-val-in{from{opacity:0}to{opacity:1}}`}</style>
      {rects.map((r) => {
        const label = text(r.i);
        if (!label) return null;
        const fontSize = Math.max(8, Math.min(11, (horizontal ? r.h : r.w) * 0.5 + 4));
        const est = label.length * fontSize * 0.58;
        let x = r.cx, y = r.y - 5, anchor: "start" | "middle" | "end" = "middle", rotate = 0;
        if (horizontal) {
          y = r.cy;
          if (r.end >= r.base) { x = r.x + r.w + 5; anchor = "start"; }
          else { x = r.x - 5; anchor = "end"; }
        } else if (est > r.w + 22) {
          rotate = -90;
          anchor = r.end >= r.base ? "start" : "end";
          y = r.end >= r.base ? r.y - 5 : r.y + r.h + 5;
        } else if (r.end < r.base) {
          y = r.y + r.h + 12;
        }
        return (
          <text key={r.i} x={x} y={y} textAnchor={anchor} dominantBaseline="middle"
            transform={rotate ? `rotate(${rotate} ${x} ${y})` : undefined}
            style={{
              font: `600 ${fontSize}px system-ui`, paintOrder: "stroke",
              stroke: "var(--background,#fff)", strokeWidth: 3, strokeLinejoin: "round",
              fill: "var(--chart-label,#52616d)",
              animation: `bklit-c-val-in .45s ease ${Math.min(r.i, 24) * 35}ms both`,
            }}>
            {label}
          </text>
        );
      })}
    </g>
  );
}
(RangeLabels as any).__chartNonSeries = true;
(RangeLabels as any).__isPostOverlay = true;

/** Dashed connectors joining consecutive waterfall bars at the running total. */
function WaterfallConnectors() {
  const ctx = useChartStable();
  const scale = useSettledYScale();
  const rects = useRangeRects("waterfallStart", "waterfallEnd");
  if (ctx.orientation === "horizontal") return null;
  return (
    <g pointerEvents="none" aria-hidden="true">
      {rects.slice(1).map((r, k) => {
        const prev = rects[k];
        const y = scale(r.base) ?? 0;
        return (
          <line key={r.i} x1={prev.x + prev.w} y1={y} x2={r.x} y2={y}
            stroke="var(--chart-label,#94a3b8)" strokeWidth={1} strokeDasharray="3 3" opacity={0.7} />
        );
      })}
    </g>
  );
}
(WaterfallConnectors as any).__chartNonSeries = true;
(WaterfallConnectors as any).__isPostOverlay = true;

/* ------------------------------------------------------------------ boxplot
   One box per top category. No cat x month samples exist in Data, so each
   box is a deterministic sample spread around the category total (same
   fractions as the old canvas catalog); boxPlotData computes the quartiles,
   whiskers and outliers for real. */
/** Real box plot: the distribution of each series across every category
 * (one box per series, all series when >1). Quartiles are type-7 via
 * boxPlotData; whiskers Tukey 1.5 IQR, outliers real sample points.
 * Selected categories are samples: ringed points on their series box. */
function BoxplotReal({ d, design }: { d: Data; design: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const onHover = React.useCallback((i: number | null) => setHover(i), []);
  const rowsIn = d.rows ?? [];
  const nSeries = seriesCount(d);
  const horizontal = design === "Horizontal";
  const outline = design === "Outline";
  const dots = design === "Dots";
  const boxes = Array.from({ length: nSeries }, (_, j) => {
    const values = rowsIn.map((r) => r.values[j] ?? 0).filter(Number.isFinite);
    return {
      name: trunc(seriesName(d, j), 18) + "\u200b".repeat(j),
      fullName: seriesName(d, j),
      j, values,
      trueMin: values.length ? Math.min(...values) : 0,
      trueMax: values.length ? Math.max(...values) : 0,
      color: PAL[j % PAL.length],
      fillSoft: mix(PAL[j % PAL.length], 14),
    };
  });
  const data = boxPlotData(boxes) as any[];
  const sel = [...selSet(d)].filter((i) => i >= 0 && i < rowsIn.length);
  const active = hover !== null && data[hover] ? hover : null;
  const headValue = active !== null ? data[active].boxMedian
    : sel.length ? (rowsIn[sel[0]].values[0] ?? 0)
    : (data[0]?.boxMedian ?? 0);
  const headLabel = active !== null ? `${seriesName(d, active)} median`
    : sel.length ? rowsIn[sel[0]].label
    : `${seriesName(d, 0)} median`;
  const longest = Math.max(...boxes.map((b) => b.fullName.length), 4);
  return (
    <div style={{ ...fillBox, display: "flex", flexDirection: "column" }}>
      <CountHeader d={d} j={active ?? 0} value={headValue} label={headLabel} />
      <div style={{ flex: 1, minHeight: 0, position: "relative" }}>
        <BarChart
          data={data}
          aspectRatio=""
          className="h-full"
          orientation={horizontal ? "horizontal" : "vertical"}
          margin={horizontal
            ? { top: 12, right: 64, bottom: 32, left: Math.min(150, Math.max(64, longest * 6.2 + 12)) }
            : { top: 26, right: 14, bottom: 34, left: 56 }}
          xDataKey="name"
          barGap={nSeries > 8 ? 0.14 : 0.32}
        >
          {dots && <PatternPreset id={`boxplot-dots-${d.__uid ?? 0}`} preset="dots-sparse" color="rgba(255,255,255,0.55)" />}
          <Grid horizontal={!horizontal} vertical={horizontal} />
          <BarWhisker
            highKey="boxMax" lowKey="boxMin" outliersKey="boxOutliers"
            colorKey="color" strokeWidth={1.6}
            strokeDasharray={dots ? "3 3" : undefined}
            capWidth={0.55}
            outlierRadius={dots ? 4.5 : 3}
            outlierFill={dots ? "currentColor" : undefined}
          />
          <Bar
            baseKey="boxQ1" dataKey="boxQ3"
            colorKey={outline ? "fillSoft" : "color"}
            pattern={dots ? `url(#boxplot-dots-${d.__uid ?? 0})` : undefined}
            insideStrokeWidth={outline ? 2.5 : 0}
            insideStroke={outline ? INK : undefined}
            lineCap={4}
          />
          <BarTick
            valueKey="boxMedian" width={1}
            stroke={outline ? INK : "var(--background)"} strokeWidth={2.5}
          />
          {horizontal ? (
            <>
              <BarYAxis maxLabels={nSeries} />
              <BarXAxis numTicks={5} formatValue={(v: number) => fmtShort(d, 0, v)} />
            </>
          ) : (
            <>
              <YAxis formatValue={(v: number) => fmtShort(d, 0, v)} numTicks={5} />
              <BarXAxis maxLabels={Math.min(nSeries, 16)} />
            </>
          )}
          <RangeLabels baseKey="boxQ1" dataKey="boxQ3"
            text={(i) => fmtShort(d, i, data[i]?.boxMedian ?? 0)} />
          {sel.length ? (
            <BoxSamplePoints d={d} selected={sel} />
          ) : null}
          <HoverReporter onHover={onHover} />
          <ChartTooltip
            showDatePill={false}
            content={({ point }: any) => (
              <TooltipContent
                title={String(point.fullName ?? point.name ?? "")}
                rows={[
                  ["Maximum", point.trueMax], ["Q3", point.boxQ3],
                  ["Median", point.boxMedian], ["Mean", point.boxMean],
                  ["Q1", point.boxQ1], ["Minimum", point.trueMin],
                ].map(([label, v]: any) => ({
                  color: String(point.color), label,
                  value: fmtFull(d, Number(point.j ?? 0), Number(v)),
                })).concat([{
                  color: String(point.color), label: "Count",
                  value: String(point.boxCount ?? 0),
                }])}
              />
            )}
          />
        </BarChart>
      </div>
    </div>
  );
}

/** Selected categories ringed at their sample value on each series box. */
function BoxSamplePoints({ d, selected }: { d: Data; selected: number[] }) {
  const ctx = useChartStable();
  const scale = useSettledYScale();
  if (!ctx.barScale || !ctx.barXAccessor || !ctx.bandWidth) return null;
  const horizontal = ctx.orientation === "horizontal";
  const rowsIn = d.rows ?? [];
  return (
    <g pointerEvents="none" aria-hidden="true">
      {ctx.data.flatMap((row: any, j: number) => {
        const bandPos = ctx.barScale!(ctx.barXAccessor!(row)) ?? 0;
        const centre = bandPos + ctx.bandWidth! / 2;
        return selected.map((i) => {
          const v = rowsIn[i]?.values[j] ?? 0;
          const pos = scale(v) ?? 0;
          const cx = horizontal ? pos : centre;
          const cy = horizontal ? centre : pos;
          return (
            <g key={`${j}-${i}`} style={{ filter: "drop-shadow(0 3px 4px rgba(0,0,0,.35))" }}>
              <circle cx={cx} cy={cy} r={7} fill="var(--background,#fff)"
                stroke="var(--foreground,#09090b)" strokeWidth={2} />
              <circle cx={cx} cy={cy} r={2.6} fill={String(row.color)} stroke="none" />
            </g>
          );
        });
      })}
    </g>
  );
}
(BoxSamplePoints as any).__chartNonSeries = true;
(BoxSamplePoints as any).__isPostOverlay = true;

function renderBoxplot(d: Data, design: string) {
  if (isReal(d)) return <BoxplotReal d={d} design={design} />;
  const cats = [...(d.cats || [])].sort((a, b) => b[1] - a[1]).slice(0, 6);
  if (!cats.length) return <Empty />;
  const horizontal = design === "Horizontal";
  const outline = design === "Outline";
  const dots = design === "Dots";
  const rows = cats.map(([name, total], i) => {
    const jitter = ((i * 37) % 20) / 100; // 0..0.19, stable per row
    const frac = [0.28, 0.38, 0.45, 0.52, 0.58, 0.64, 0.68, 0.74, 0.8, 0.85, 0.92, 1.0, 1.05 + jitter];
    const values = frac.map((f) => total * f);
    if (dots) values.push(total * (1.45 + jitter)); // real outlier dot
    return {
      name: shortCat(name),
      values,
      color: PAL[i % PAL.length],
      fillSoft: mix(PAL[i % PAL.length], 14),
    };
  });
  const data = boxPlotData(rows) as any[];
  const summary = [["Max", "boxMax"], ["Q3", "boxQ3"], ["Median", "boxMedian"], ["Q1", "boxQ1"], ["Min", "boxMin"]] as const;
  return (
    <div style={fillBox}>
      <BarChart
        data={data}
        aspectRatio=""
        className="h-full"
        orientation={horizontal ? "horizontal" : "vertical"}
        margin={horizontal
          ? { top: 12, right: 20, bottom: 32, left: 64 }
          : { top: 14, right: 14, bottom: 34, left: 52 }}
        xDataKey="name"
        barGap={0.32}
      >
        {dots && <PatternPreset id="boxplot-dots" preset="dots-sparse" color="rgba(255,255,255,0.55)" />}
        <Grid horizontal={!horizontal} vertical={horizontal} />
        <BarWhisker
          highKey="boxMax" lowKey="boxMin" outliersKey="boxOutliers"
          colorKey="color" strokeWidth={1.6}
          strokeDasharray={dots ? "3 3" : undefined}
          capWidth={0.55}
          outlierRadius={dots ? 4.5 : 3}
          outlierFill={dots ? "currentColor" : undefined}
        />
        <Bar
          baseKey="boxQ1" dataKey="boxQ3"
          colorKey={outline ? "fillSoft" : "color"}
          pattern={dots ? "url(#boxplot-dots)" : undefined}
          insideStrokeWidth={outline ? 2.5 : 0}
          insideStroke={outline ? INK : undefined}
          lineCap={4}
        />
        <BarTick
          valueKey="boxMedian" width={1}
          stroke={outline ? INK : "var(--background)"} strokeWidth={2.5}
        />
        {horizontal ? (
          <>
            <BarYAxis showAllLabels />
            <BarXAxis numTicks={5} formatValue={compact} />
          </>
        ) : (
          <>
            <YAxis formatValue={compact} numTicks={5} />
            <BarXAxis showAllLabels />
          </>
        )}
        <ChartTooltip
          showDatePill={false}
          dotColor={(p: any) => String(p.color)}
          rows={(p: any) => summary.map(([label, key]) => ({
            color: String(p.color), label, value: compact(Number(p[key])),
          }))}
        />
      </BarChart>
    </div>
  );
}

/* ---------------------------------------------------------------- waterfall
   Last 8 months: opening total, month-over-month changes, closing total.
   waterfallData computes start/end/kind/color; Bar range bars float. */
/** Real waterfall: every category is a delta bar floating from the running
 * total; a saved "Total" category is the closing total bar (never also a
 * delta), otherwise the total is the sum of deltas. Extra series ride in
 * the tooltip. Selection outlines the category's own bar. */
function WaterfallReal({ d, design }: { d: Data; design: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const onHover = React.useCallback((i: number | null) => setHover(i), []);
  const rowsIn = d.rows ?? [];
  const outline = design === "Outline";
  const glow = design === "Glow";
  const colors = outline
    ? { increase: mix("#22a06b", 26), decrease: mix("#e5484d", 26), total: mix("#118dff", 26) }
    : { increase: "#22a06b", decrease: "#e5484d", total: "#118dff" };
  const totalAt = rowsIn.findIndex((r) => /^total$/i.test(r.label.trim()));
  const deltaIdx = rowsIn.map((_, i) => i).filter((i) => i !== totalAt);
  const finalTotal = totalAt >= 0
    ? (rowsIn[totalAt].values[0] ?? 0)
    : deltaIdx.reduce((s, i) => s + (rowsIn[i].values[0] ?? 0), 0);
  const input: any[] = deltaIdx.map((i) => ({
    label: trunc(rowsIn[i].label, 14) + "\u200b".repeat(i),
    full: rowsIn[i].label, src: i,
    change: rowsIn[i].values[0] ?? 0, value: rowsIn[i].values[0] ?? 0,
  }));
  input.push({
    label: "Total", full: totalAt >= 0 ? rowsIn[totalAt].label : "Total",
    src: totalAt, change: 0, total: true,
    ...(totalAt >= 0 ? { value: finalTotal } : {}),
  });
  const data = waterfallData(input, { colors }) as any[];
  // Floor near-zero deltas to a visible sliver; tooltip keeps the real value.
  const peak = Math.max(...data.map((r) => Math.abs(r.waterfallEnd)), 1);
  const minSpan = peak * 0.015;
  for (const r of data) {
    if (r.waterfallKind === "total") continue;
    const span = r.waterfallEnd - r.waterfallStart;
    if (Math.abs(span) < minSpan) {
      const mid = (r.waterfallStart + r.waterfallEnd) / 2;
      const dir = span < 0 ? -1 : 1;
      r.waterfallStart = mid - (dir * minSpan) / 2;
      r.waterfallEnd = mid + (dir * minSpan) / 2;
    }
  }
  const selBars = [...selSet(d)]
    .map((i) => data.findIndex((r) => r.src === i))
    .filter((i) => i >= 0);
  const active = hover !== null && data[hover] ? hover : null;
  const headValue = active !== null
    ? (data[active].waterfallKind === "total" ? data[active].waterfallEnd : data[active].change)
    : finalTotal;
  const headLabel = active !== null
    ? (data[active].waterfallKind === "total" ? String(data[active].full) : `${data[active].full} change`)
    : (totalAt >= 0 ? rowsIn[totalAt].label : "Total");
  const nSeries = seriesCount(d);
  return (
    <div style={{ ...fillBox, display: "flex", flexDirection: "column" }}>
      <CountHeader d={d} value={headValue} label={headLabel} />
      <div style={{
        flex: 1, minHeight: 0, position: "relative",
        ...(glow ? { filter: "drop-shadow(0 0 7px rgba(17,141,255,0.45))" } : {}),
      }}>
        <BarChart
          data={data}
          aspectRatio=""
          className="h-full"
          margin={{ top: 26, right: 14, bottom: 36, left: 56 }}
          xDataKey="label"
          barGap={data.length > 24 ? 0.12 : 0.18}
        >
          <Grid horizontal />
          <Bar
            baseKey="waterfallStart" dataKey="waterfallEnd" colorKey="waterfallColor"
            lineCap={design === "Sharp" ? 0 : 4}
            insideStrokeWidth={outline ? 2.5 : 1.5}
            insideStroke={outline ? INK : undefined}
          />
          <YAxis formatValue={(v: number) => fmtShort(d, 0, v)} numTicks={5} />
          <BarXAxis maxLabels={Math.min(data.length, 18)} />
          <WaterfallConnectors />
          <RangeLabels baseKey="waterfallStart" dataKey="waterfallEnd"
            text={(i) => data[i].waterfallKind === "total"
              ? fmtShort(d, 0, data[i].waterfallEnd)
              : fmtSigned(d, 0, data[i].change)} />
          {selBars.length ? (
            <RangeSelection baseKey="waterfallStart" dataKey="waterfallEnd" selected={selBars} />
          ) : null}
          <HoverReporter onHover={onHover} />
          <ChartTooltip
            showDatePill={false}
            content={({ point }: any) => {
              const src = Number(point.src);
              const extra = src >= 0
                ? Array.from({ length: nSeries - 1 }, (_, k) => ({
                    color: PAL[(k + 1) % PAL.length],
                    label: seriesName(d, k + 1),
                    value: fmtFull(d, k + 1, rowsIn[src]?.values[k + 1] ?? 0),
                  }))
                : [];
              return (
                <TooltipContent
                  title={String(point.full)}
                  rows={(point.waterfallKind === "total"
                    ? [{
                        color: String(point.waterfallColor),
                        label: seriesName(d, 0),
                        value: fmtFull(d, 0, Number(point.waterfallEnd)),
                      }]
                    : [
                        {
                          color: String(point.waterfallColor),
                          label: `${seriesName(d, 0)} change`,
                          value: (Number(point.change) > 0 ? "+" : "") + fmtFull(d, 0, Number(point.change)),
                        },
                        {
                          color: String(point.waterfallColor),
                          label: "Running total",
                          value: fmtFull(d, 0, Number(point.waterfallEnd)),
                        },
                      ]).concat(extra)}
                />
              );
            }}
          />
        </BarChart>
      </div>
    </div>
  );
}

function renderWaterfall(d: Data, design: string) {
  if (isReal(d)) return <WaterfallReal d={d} design={design} />;
  const ms = (d.months || []).slice(-8);
  if (ms.length < 2) return <Empty />;
  const outline = design === "Outline";
  const glow = design === "Glow";
  const colors = outline
    ? { increase: mix("#22a06b", 26), decrease: mix("#e5484d", 26), total: mix("#118dff", 26) }
    : { increase: "#22a06b", decrease: "#e5484d", total: "#118dff" };
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const rows: any[] = ms.map(([label, revenue], i) => {
    const month = MONTHS[Number(label.slice(5, 7)) - 1] || label.slice(5, 7);
    return i === 0
      ? { label: month, full: label, change: revenue, value: revenue, total: true }
      : { label: month, full: label, change: revenue - ms[i - 1][1], value: revenue - ms[i - 1][1] };
  });
  rows.push({ label: "\u03a3", full: "Total", change: 0, total: true });
  const data = waterfallData(rows, { colors }) as any[];
  // Floor near-zero month changes to a visible sliver (range bars ignore
  // Bar's minBarHeight); the tooltip still reports the real change.
  const peak = Math.max(...data.map((r) => Math.abs(r.waterfallEnd)), 1);
  const minSpan = peak * 0.015;
  for (const r of data) {
    if (r.waterfallKind === "total") continue;
    const span = r.waterfallEnd - r.waterfallStart;
    if (Math.abs(span) < minSpan) {
      const mid = (r.waterfallStart + r.waterfallEnd) / 2;
      const dir = span < 0 ? -1 : 1;
      r.waterfallStart = mid - (dir * minSpan) / 2;
      r.waterfallEnd = mid + (dir * minSpan) / 2;
    }
  }
  return (
    <div style={{ ...fillBox, ...(glow ? { filter: "drop-shadow(0 0 7px rgba(17,141,255,0.45))" } : {}) }}>
      <BarChart
        data={data}
        aspectRatio=""
        className="h-full"
        margin={{ top: 16, right: 10, bottom: 34, left: 48 }}
        xDataKey="label"
        barGap={0.18}
      >
        <Grid horizontal />
        <Bar
          baseKey="waterfallStart" dataKey="waterfallEnd" colorKey="waterfallColor"
          lineCap={design === "Sharp" ? 0 : 4}
          insideStrokeWidth={outline ? 2.5 : 1.5}
          insideStroke={outline ? INK : undefined}
        />
        <YAxis formatValue={compact} numTicks={5} />
        <BarXAxis showAllLabels />
        <ChartTooltip
          showDatePill={false}
          dotColor={(p: any) => String(p.waterfallColor)}
          rows={(p: any) => {
            const color = String(p.waterfallColor);
            const end = Number(p.waterfallEnd);
            return p.waterfallKind === "total"
              ? [
                  { color, label: String(p.full), value: compact(end) },
                ]
              : [
                  { color, label: String(p.full), value: signed(Number(p.change)) },
                  { color, label: "Running total", value: compact(end) },
                ];
          }}
        />
      </BarChart>
    </div>
  );
}

/* ------------------------------------------------------------------ heatmap
   Bklit heatmap is a contribution calendar: spread the last 12 months of
   revenue over days (weekday weight + deterministic jitter), then bucket
   each day into level 1-4 by quantile. Cells are square, so a full year
   (53 week columns) is only a thin strip in a card: show the most recent
   weeks that fill the card at a readable cell size instead. */
/** Real heatmap: label x series matrix, every cell drawn (one series =
 * labelled tile grid, same as the SVG renderer). Signed colour scale:
 * positive ramp on the palette, negative red; Mono = grey ramp. Hover
 * dims the other cells; selection outlines the row's cells. */
function HeatmapReal({ d, design }: { d: Data; design: string }) {
  const { ref, w, h } = useBox<HTMLDivElement>();
  const [hover, setHover] = useState<{ i: number; j: number; x: number; y: number } | null>(null);
  const rowsIn = d.rows ?? [];
  const nSeries = seriesCount(d);
  const mono = design === "Mono";
  const dots = design === "Dots";
  const radius = design === "Sharp" ? 0 : 4;
  const width = w || 430;
  const height = Math.max(60, (h || 250) - 38); // counting header
  const total = grandTotal(d);
  const sel = selSet(d);
  const headValue = hover ? (rowsIn[hover.i]?.values[hover.j] ?? 0)
    : sel.size ? (rowsIn[[...sel][0]]?.values[0] ?? 0) : total;
  const headLabel = hover
    ? `${rowsIn[hover.i]?.label} · ${seriesName(d, hover.j)}`
    : sel.size ? rowsIn[[...sel][0]]?.label ?? seriesName(d, 0)
    : seriesName(d, 0);
  const allVals = rowsIn.flatMap((r) => r.values.slice(0, nSeries));
  const vmax = Math.max(...allVals.map(Math.abs), 1e-9);
  const cellFill = (v: number) => {
    const t = Math.abs(v) / vmax;
    if (mono) return `color-mix(in oklch, #18181b ${Math.round(8 + t * 92)}%, var(--background,#fff))`;
    return v < 0
      ? `color-mix(in oklch, #e5484d ${Math.round(12 + t * 88)}%, transparent)`
      : `color-mix(in oklch, var(--chart-1) ${Math.round(12 + t * 88)}%, transparent)`;
  };
  const inkFor = (v: number) => (Math.abs(v) / vmax > 0.55 ? "#fff" : "var(--chart-foreground,#173f5f)");

  // Geometry: matrix when >1 series, tile grid for a single series.
  const tile = nSeries === 1;
  const cols = tile
    ? Math.max(1, Math.ceil(Math.sqrt(rowsIn.length * (width / Math.max(height, 1)))))
    : nSeries;
  const gridRows = tile ? Math.ceil(rowsIn.length / cols) : rowsIn.length;
  const labelW = tile ? 0 : Math.min(150, Math.max(52, width * 0.26));
  const headH = tile ? 0 : 20;
  const footH = 16;
  const cw = Math.max(4, (width - labelW - 10) / cols);
  const ch = Math.max(4, (height - headH - footH - 4) / Math.max(gridRows, 1));
  const cellAt = (i: number, j: number) => tile
    ? { x: 5 + (i % cols) * cw, y: 2 + Math.floor(i / cols) * ch }
    : { x: labelW + 5 + j * cw, y: headH + 2 + i * ch };
  const showValue = cw > 36 && ch > 15;
  const showTileLabel = tile && cw > 34 && ch > 26;

  return (
    <div ref={ref} style={{ ...fillBox, display: "flex", flexDirection: "column" }}>
      <style>{`@keyframes bklit-c-cell-in{from{opacity:0}to{opacity:1}}`}</style>
      <CountHeader d={d} j={hover?.j ?? 0} value={headValue} label={headLabel} />
      <div style={{ flex: 1, minHeight: 0, position: "relative" }}
        onPointerLeave={() => setHover(null)}>
        <svg width="100%" height="100%" viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none" style={{ display: "block" }}>
          {!tile && Array.from({ length: nSeries }, (_, j) => (
            <text key={j} x={labelW + 5 + j * cw + cw / 2} y={headH - 6}
              textAnchor="middle" fontSize={10} fontWeight={600}
              fill="var(--chart-label,#52616d)">

              {trunc(seriesName(d, j), Math.max(3, Math.floor(cw / 6)))}
            </text>
          ))}
          {!tile && rowsIn.map((r, i) => ch >= 9 ? (
            <text key={i} x={labelW - 2} y={headH + 2 + i * ch + ch / 2}
              textAnchor="end" dominantBaseline="middle" fontSize={10}
              fill="var(--chart-label,#52616d)">

              {trunc(r.label, Math.max(4, Math.floor(labelW / 6)))}
            </text>
          ) : null)}
          {rowsIn.flatMap((r, i) =>
            Array.from({ length: nSeries }, (_, j) => {
              const v = r.values[j] ?? 0;
              const { x, y } = cellAt(i, j);
              const isHover = hover?.i === i && hover?.j === j;
              const dim = hover !== null && !isHover;
              const selected = sel.has(i);
              const shape = dots ? (
                <circle cx={x + cw / 2} cy={y + ch / 2}
                  r={Math.max(2, Math.min(cw, ch) / 2 - 2)} fill={cellFill(v)} />
              ) : (
                <rect x={x + 1.5} y={y + 1.5} width={Math.max(1, cw - 3)}
                  height={Math.max(1, ch - 3)} rx={radius} fill={cellFill(v)} />
              );
              return (
                <g key={`${i}-${j}`}
                  opacity={dim ? 0.25 : 1}
                  style={{
                    transition: "opacity .15s",
                    animation: `bklit-c-cell-in .4s ease ${Math.min(j * 40 + i * 12, 700)}ms both`,
                    cursor: "pointer",
                  }}
                  onPointerEnter={(e) => {
                    const rect = (e.currentTarget.ownerSVGElement?.parentElement as HTMLElement)
                      ?.getBoundingClientRect();
                    setHover({
                      i, j,
                      x: rect ? e.clientX - rect.left : x,
                      y: rect ? e.clientY - rect.top : y,
                    });
                  }}
                  onPointerMove={(e) => {
                    const rect = (e.currentTarget.ownerSVGElement?.parentElement as HTMLElement)
                      ?.getBoundingClientRect();
                    if (rect) setHover({ i, j, x: e.clientX - rect.left, y: e.clientY - rect.top });
                  }}>

                  {shape}
                  {(selected || isHover) && (dots ? (
                    <circle cx={x + cw / 2} cy={y + ch / 2}
                      r={Math.max(3, Math.min(cw, ch) / 2 - 0.5)} fill="none"
                      stroke="var(--foreground,#09090b)" strokeWidth={2}
                      style={{ filter: "drop-shadow(0 3px 4px rgba(0,0,0,.35))" }} />
                  ) : (
                    <rect x={x + 0.5} y={y + 0.5} width={Math.max(1, cw - 1)}
                      height={Math.max(1, ch - 1)} rx={radius + 1} fill="none"
                      stroke="var(--foreground,#09090b)" strokeWidth={2}
                      style={{ filter: "drop-shadow(0 3px 4px rgba(0,0,0,.35))" }} />
                  ))}
                  {showTileLabel && (
                    <text x={x + cw / 2} y={y + ch / 2 - 7} textAnchor="middle"
                      fontSize={9} fontWeight={700} fill={inkFor(v)} pointerEvents="none">
                      {trunc(r.label, Math.max(3, Math.floor((cw - 6) / 5.4)))}
                    </text>
                  )}
                  {showValue && (
                    <text x={x + cw / 2}
                      y={y + ch / 2 + (showTileLabel ? 8 : 0)}
                      textAnchor="middle" dominantBaseline="middle"
                      fontSize={9} fontWeight={700} fill={inkFor(v)} pointerEvents="none">
                      {trunc(fmtShort(d, j, v), Math.max(3, Math.floor((cw - 6) / 5.4)))}
                    </text>
                  )}
                </g>
              );
            }))}
          <text x={5} y={height - 4} fontSize={10} fill="var(--chart-label,#52616d)">
            {trunc(`${seriesName(d, 0)}: ${fmtShort(d, 0, Math.min(...allVals, 0))} – ${fmtShort(d, 0, Math.max(...allVals, 0))}`,
              Math.max(8, Math.floor(width / 6)))}
          </text>
        </svg>
        {hover && rowsIn[hover.i] && (
          <FloatTip x={hover.x} y={hover.y} w={width}
            title={rowsIn[hover.i].label}
            rows={Array.from({ length: nSeries }, (_, j) => ({
              color: PAL[j % PAL.length],
              label: seriesName(d, j),
              value: fmtFull(d, j, rowsIn[hover.i].values[j] ?? 0),
            }))} />
        )}
      </div>
    </div>
  );
}

function HeatmapView({ d, design }: { d: Data; design: string }) {
  const { ref, w, h } = useBox<HTMLDivElement>();
  const ms = (d.months || []).slice(-12);
  const model = useMemo(() => {
    const daily = new Map<string, number>();
    const days: { date: Date; value: number }[] = [];
    const MONTHS = ["january","february","march","april","may","june","july","august","september","october","november","december"];
    ms.forEach(([label, revenue], i) => {
      // Labels arrive as "2023-01" or as month names ("January", the FMCG
      // combo) or plain categories: map names to their month, anything
      // else to consecutive months, never drop the row as "No data".
      let [y, m] = label.split("-").map(Number);
      if (!y || !m) {
        const named = MONTHS.findIndex((n) => n.startsWith(label.trim().toLowerCase().slice(0, 3)) && label.trim().length >= 3);
        y = 2025 + Math.floor(i / 12);
        m = named >= 0 ? named + 1 : (i % 12) + 1;
      }
      const dim = new Date(y, m, 0).getDate();
      for (let day = 1; day <= dim; day++) {
        const date = new Date(y, m - 1, day);
        const dow = date.getDay();
        const weight = dow === 0 ? 0.4 : dow === 6 ? 0.55 : 1.15;
        const jitter = 0.55 + 0.9 * Math.abs(Math.sin(date.getTime() / 86400000 * 12.9898) % 1);
        const value = (revenue / dim) * weight * jitter;
        days.push({ date, value });
        daily.set(date.toDateString(), value);
      }
    });
    if (!days.length) return null;
    // Sunday-first week columns (bin = getDay()); weekStartDay=1 rotates rows.
    const first = new Date(days[0].date);
    first.setDate(first.getDate() - first.getDay());
    const byKey = new Map(days.map((x) => [x.date.toDateString(), x.value]));
    const columns: any[] = [];
    for (let week = new Date(first); ; week.setDate(week.getDate() + 7)) {
      const bins: any[] = [];
      let any = false;
      for (let dow = 0; dow < 7; dow++) {
        const date = new Date(week.getFullYear(), week.getMonth(), week.getDate() + dow);
        const value = byKey.get(date.toDateString());
        if (value !== undefined) any = true;
        bins.push({ bin: dow, count: 0, date, value });
      }
      if (!any && week > days[days.length - 1].date) break;
      columns.push({ bin: columns.length, bins });
      if (week > days[days.length - 1].date) break;
    }
    return { daily, columns };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d]);

  if (!model) return <Empty />;
  const width = w || 430;
  const chartH = Math.max(56, (h || 250) - 24); // legend strip below
  const cellByH = Math.min(34, Math.max(6, (chartH - 24) / 7));
  const weeks = Math.max(13, Math.min(model.columns.length,
    Math.round((width - 52) / cellByH)));
  const shown = model.columns.slice(-weeks);
  // Quantiles over the shown window so levels keep their contrast.
  const values = shown.flatMap((c) => c.bins.map((b: any) => b.value))
    .filter((v: any) => v > 0).sort((a: number, b: number) => a - b);
  const q = (p: number) => values[Math.min(values.length - 1, Math.floor(p * values.length))] || 0;
  const thresholds = [q(0.25), q(0.5), q(0.75)];
  const columns = shown.map((c, i) => ({
    bin: i,
    bins: c.bins.map((b: any) => ({
      bin: b.bin, date: b.date,
      count: b.value === undefined || b.value <= 0
        ? 0 : 1 + thresholds.filter((t) => b.value > t).length,
    })),
  }));
  const cell = Math.min((width - 52) / weeks, (chartH - 24) / 7);
  const marginTop = Math.max(16, Math.round((chartH - 7 * cell) / 2) + 8);

  const mono = design === "Mono";
  const levelColors = mono
    ? [NO_DATA, "#d4d4d8", "#a1a1aa", "#52525b", "#18181b"]
    : [NO_DATA, "#bfdbfe", "#60a5fa", "#2563eb", "#1e40af"];
  const levelStyles = levelColors.map((color) => ({ color, fillMode: "solid" })) as any;
  const radius = design === "Sharp" ? 0 : design === "Dots" ? 999 : 3;
  const weekendFade = buildHeatmapRowOpacity([5, 6], 0.45);
  return (
    <div ref={ref} style={fillBox}>
      <HeatmapInteractionProvider>
        {/* Boundary must be the flex column: without it the flex:1 chart
            wrapper collapses and the grid shrinks to a glyph. */}
        <HeatmapInteractionBoundary className="flex flex-col">
          <div style={{ flex: 1, minHeight: 0, position: "relative" }}>
            <HeatmapChart
              data={columns}
              layout="fill"
              className="h-full"
              margin={{ top: marginTop, right: 8, bottom: 2, left: 42 }}
              gap={design === "Dots" ? 3 : 2}
              levelStyles={levelStyles}
              weekStartDay={1}
            >
              <HeatmapCells cornerRadius={radius} rowOpacity={weekendFade} />
              <HeatmapXAxis />
              <HeatmapYAxis tickFilter="odd" labelFormat="full" rowOpacity={weekendFade} />
              <HeatmapTooltip
                formatLabel={(_count: number, date: Date) => {
                  const v = model.daily.get(date.toDateString());
                  return v === undefined ? "No data" : `${compact(v)} revenue`;
                }}
              />
            </HeatmapChart>
          </div>
          <div style={{ flex: "none", padding: "2px 8px 4px" }}>
            <HeatmapLegend
              levelStyles={levelStyles}
              cornerRadius={design === "Dots" ? 6 : radius}
              align="end"
            />
          </div>
        </HeatmapInteractionBoundary>
      </HeatmapInteractionProvider>
    </div>
  );
}

/* -------------------------------------------------------------------- gantt
   One task per top category on a synthetic schedule anchored at the first
   data month: duration follows revenue share, starts stagger. The bklit
   viewport is today..today+28d (month scale); defaultRevealed widens it to
   the previous month, so `today` = anchor + 1 month shows ~8 weeks. */
/** Real gantt: one segment per category from series 1 (start) to series 2
 * (end) on their real domain; a single series draws value-length bars from
 * zero. Dates arriving as epoch/Excel numbers get date ticks. Progress
 * design fills from a real third series when present (never invented);
 * Milestone marks each segment end + the latest end as deadline. */
function GanttReal({ d, design }: { d: Data; design: string }) {
  const { ref, w, h } = useBox<HTMLDivElement>();
  const [hover, setHover] = useState<{ i: number; x: number; y: number } | null>(null);
  const rowsIn = d.rows ?? [];
  const nSeries = seriesCount(d);
  const hasEnd = nSeries > 1;
  const width = w || 430;
  const height = Math.max(60, (h || 250) - 38);
  const starts = rowsIn.map((r) => r.values[0] ?? 0);
  const ends = rowsIn.map((r) => (hasEnd ? r.values[1] ?? 0 : r.values[0] ?? 0));
  const dlo = hasEnd ? Math.min(...starts, ...ends) : Math.min(0, ...starts);
  const dhi = hasEnd ? Math.max(...starts, ...ends) : Math.max(0, ...starts);
  const span = dhi - dlo || 1;
  const dateKind = hasEnd && dlo > 1e11 ? "ms" : hasEnd && dlo > 1e9 ? "s"
    : hasEnd && dlo >= 20000 && dhi <= 80000 ? "excel" : null;
  const fmtTick = (v: number) => {
    if (dateKind) {
      const ms = dateKind === "ms" ? v : dateKind === "s" ? v * 1000
        : (v - 25569) * 86400000;
      return new Date(ms).toLocaleDateString("en-GB",
        { day: "numeric", month: "short", year: "2-digit" });
    }
    return fmtShort(d, 0, v);
  };
  const labelW = Math.min(150, Math.max(56, width * 0.26));
  const axisH = 18;
  const plotW = Math.max(20, width - labelW - 64);
  const X = (v: number) => labelW + (plotW * (v - dlo)) / span;
  const rh = Math.max(3, (height - axisH - 4) / Math.max(rowsIn.length, 1));
  const barH = Math.max(2, Math.min(26, rh - Math.min(6, rh * 0.35)));
  const sel = selSet(d);
  const total = starts.reduce((s, v) => s + v, 0);
  const headValue = hover ? (hasEnd ? ends[hover.i] : starts[hover.i])
    : sel.size ? starts[[...sel][0]] ?? 0 : total;
  const headLabel = hover ? rowsIn[hover.i]?.label ?? ""
    : sel.size ? rowsIn[[...sel][0]]?.label ?? seriesName(d, 0)
    : seriesName(d, 0);
  const progressOf = (i: number) => {
    if (nSeries < 3) return null;
    const raw = rowsIn[i].values[2] ?? 0;
    const p = raw > 1 && raw <= 100 ? raw / 100 : raw;
    return Math.max(0, Math.min(1, p));
  };
  const sharp = design === "Sharp";
  const deadline = Math.max(...ends);
  return (
    <div ref={ref} style={{ ...fillBox, display: "flex", flexDirection: "column" }}>
      <style>{`@keyframes bklit-c-seg-in{from{opacity:0}to{opacity:1}}`}</style>
      <CountHeader d={d} value={headValue} label={headLabel} />
      <div style={{ flex: 1, minHeight: 0, position: "relative" }}
        onPointerLeave={() => setHover(null)}>
        <svg width="100%" height="100%" viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none" style={{ display: "block" }}>
          {Array.from({ length: 5 }, (_, k) => {
            const v = dlo + (span * k) / 4;
            return (
              <g key={k}>
                <line x1={X(v)} y1={2} x2={X(v)} y2={height - axisH}
                  stroke="var(--chart-grid,#e5e7eb)" strokeWidth={1} />
                <text x={X(v)} y={height - 4} textAnchor="middle" fontSize={10}
                  fill="var(--chart-label,#52616d)">{fmtTick(v)}</text>
              </g>
            );
          })}
          {design === "Milestone" && hasEnd && (
            <g>
              <line x1={X(deadline)} y1={2} x2={X(deadline)} y2={height - axisH}
                stroke="#e5484d" strokeWidth={1.5} strokeDasharray="4 3" />
              <text x={Math.min(X(deadline) + 4, width - 52)} y={12} fontSize={10}
                fontWeight={700} fill="#e5484d">Deadline</text>
            </g>
          )}
          {rowsIn.map((r, i) => {
            const from = hasEnd ? Math.min(starts[i], ends[i]) : Math.min(0, starts[i]);
            const to = hasEnd ? Math.max(starts[i], ends[i]) : Math.max(0, starts[i]);
            const x = X(from);
            const bw = Math.max(3, X(to) - x);
            const y = 2 + i * rh + (rh - barH) / 2;
            const color = PAL[i % PAL.length];
            const dim = hover !== null && hover.i !== i;
            const selected = sel.has(i);
            const prog = design === "Progress" ? progressOf(i) : null;
            const endText = hasEnd
              ? (dateKind ? fmtTick(ends[i]) : fmtShort(d, 1, ends[i]))
              : fmtShort(d, 0, starts[i]);
            return (
              <g key={i} opacity={dim ? 0.25 : 1}
                style={{
                  transition: "opacity .15s", cursor: "pointer",
                  animation: `bklit-c-seg-in .4s ease ${Math.min(i * 45, 700)}ms both`,
                }}
                onPointerEnter={(e) => {
                  const rect = (e.currentTarget.ownerSVGElement?.parentElement as HTMLElement)
                    ?.getBoundingClientRect();
                  setHover({ i, x: rect ? e.clientX - rect.left : x, y: rect ? e.clientY - rect.top : y });
                }}
                onPointerMove={(e) => {
                  const rect = (e.currentTarget.ownerSVGElement?.parentElement as HTMLElement)
                    ?.getBoundingClientRect();
                  if (rect) setHover({ i, x: e.clientX - rect.left, y: e.clientY - rect.top });
                }}>

                {rh >= 9 && (
                  <text x={labelW - 6} y={y + barH / 2} textAnchor="end"
                    dominantBaseline="middle" fontSize={10}
                    fill="var(--chart-label,#52616d)">
                    {trunc(r.label, Math.max(4, Math.floor(labelW / 6)))}
                  </text>
                )}
                {!sharp && (
                  <rect x={labelW} y={y} width={plotW} height={barH}
                    rx={Math.min(6, barH / 2)} fill="var(--chart-grid,#e5e7eb)" opacity={0.45} />
                )}
                <rect x={x} y={y} width={bw} height={barH}
                  rx={sharp ? 0 : Math.min(6, barH / 2)}
                  fill={sharp ? mix(color, 30) : color}
                  stroke={sharp ? color : "none"} strokeWidth={sharp ? 1.5 : 0}
                  opacity={prog !== null ? 0.35 : 1} />
                {prog !== null && (
                  <rect x={x} y={y} width={Math.max(2, bw * prog)} height={barH}
                    rx={Math.min(6, barH / 2)} fill={color} />
                )}
                {design === "Milestone" && (
                  <rect x={x + bw - barH * 0.36} y={y + barH * 0.14}
                    width={barH * 0.72} height={barH * 0.72}
                    transform={`rotate(45 ${x + bw} ${y + barH / 2})`}
                    fill="var(--background,#fff)" stroke={color} strokeWidth={2} />
                )}
                {(selected || hover?.i === i) && (
                  <rect x={x - 1.5} y={y - 1.5} width={bw + 3} height={barH + 3}
                    rx={sharp ? 1 : Math.min(8, barH / 2 + 1.5)} fill="none"
                    stroke="var(--foreground,#09090b)" strokeWidth={2}
                    style={{ filter: "drop-shadow(0 3px 4px rgba(0,0,0,.35))" }} />
                )}
                {rh >= 11 && x + bw + 5 + endText.length * 5.6 < width && (
                  <text x={x + bw + 5} y={y + barH / 2} dominantBaseline="middle"
                    fontSize={10} fontWeight={600} fill="var(--chart-label,#52616d)"
                    pointerEvents="none">
                    {prog !== null ? `${Math.round(prog * 100)}%` : endText}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        {hover && rowsIn[hover.i] && (
          <FloatTip x={hover.x} y={hover.y} w={width}
            title={rowsIn[hover.i].label}
            rows={Array.from({ length: nSeries }, (_, j) => ({
              color: PAL[j % PAL.length],
              label: seriesName(d, j),
              value: dateKind && j < 2
                ? fmtTick(rowsIn[hover.i].values[j] ?? 0)
                : fmtFull(d, j, rowsIn[hover.i].values[j] ?? 0),
            })).concat(hasEnd ? [{
              color: "var(--chart-label,#94a3b8)",
              label: "Duration",
              value: dateKind
                ? `${Math.round(Math.abs(ends[hover.i] - starts[hover.i]) /
                    (dateKind === "ms" ? 86400000 : dateKind === "s" ? 86400 : 1))} d`
                : fmtShort(d, 0, Math.abs(ends[hover.i] - starts[hover.i])),
            }] : [])} />
        )}
      </div>
    </div>
  );
}

function GanttView({ d, design }: { d: Data; design: string }) {
  const { ref, w, h: height } = useBox<HTMLDivElement>();

  const cats = [...(d.cats || [])].sort((a, b) => b[1] - a[1]).slice(0, 7);
  const model = useMemo(() => {
    const total = cats.reduce((s, c) => s + c[1], 0) || 1;
    const firstLabel = (d.months || [])[0]?.[0];
    const [fy, fm] = firstLabel ? firstLabel.split("-").map(Number) : [2026, 1];
    const anchor = new Date(fy || 2026, (fm || 1) - 1, 1);
    const addDays = (base: Date, n: number) =>
      new Date(base.getFullYear(), base.getMonth(), base.getDate() + n);
    const config: Record<string, any> = {};
    const rows = cats.map(([name, value], i) => {
      const share = value / total;
      const startOff = Math.round(i * 3.2);
      const dur = Math.max(9, Math.round(10 + 32 * Math.sqrt(share)));
      const start = addDays(anchor, startOff);
      const end = addDays(start, dur);
      const kind = `cat${i}`;
      config[kind] = design === "Sharp"
        ? { label: shortCat(name), color: mix(PAL[i % PAL.length], 30), stroke: PAL[i % PAL.length] }
        : { label: shortCat(name), color: PAL[i % PAL.length] };
      return {
        id: kind,
        name: shortCat(name),
        value,
        share,
        segments: [{
          kind, start, end,
          ...(design === "Progress" || design === "Milestone"
            ? { progress: Math.min(0.95, 0.35 + share) }
            : {}),
        }],
        ...(i > 0 && (design === "Progress" || design === "Milestone")
          ? { dependencies: [`cat${i - 1}`] }
          : {}),
      };
    });
    const today = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 1);
    const deadline = addDays(anchor, 42);
    return { rows, config, today, deadline, addDays };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, design]);

  if (!cats.length) return <Empty />;
  const n = model.rows.length;
  // Header 64 + footer 40 are fixed upstream; rows must fit the rest
  // exactly (a 26px floor overflowed the body and cut the last row).
  const rowHeight = Math.max(18, Math.min(90, ((height || 250) - 106) / n));
  const barHeight = Math.max(10, Math.min(26, rowHeight * 0.46));
  return (
    <div ref={ref} style={fillBox}>
      <GanttChart
        data={model.rows as any}
        config={model.config}
        today={model.today}
        defaultScale="month"
        defaultRevealed
        rowHeight={rowHeight}
        barHeight={barHeight}
        bodyHeight={rowHeight * n}
        style={{ height: "100%" }}
      >
        <GanttLabels title="Category" width={!w || w < 520 ? 82 : 118}>
          {(row: any) => (
            <>
              <GanttLabel>{row.name}</GanttLabel>
              {rowHeight >= 34 && (
                <GanttLabelDescription>{compact(row.datum.value)}</GanttLabelDescription>
              )}
            </>
          )}
        </GanttLabels>
        <GanttToday />
        <GanttAxis position="top" />
        <GanttGrid horizontal />
        {(design === "Progress" || design === "Milestone") && (
          <GanttDependencies strokeDasharray="4 3" corner="round" />
        )}
        {design === "Milestone" && (
          <GanttDeadline date={model.deadline} label="Deadline" />
        )}
        <GanttBars
          radius={design === "Sharp" ? 0 : 6}
          track={design !== "Sharp"}
          startLabel={false}
          endLabel={(row: any) => compact(row.datum.value)}
          showProgress={design === "Progress" || design === "Milestone"}
          progressRemainingOpacity={0.3}
          segmentLabel={design === "Progress"
            ? (_seg: any, row: any) => `${Math.round(Math.min(0.95, 0.35 + row.datum.share) * 100)}%`
            : undefined}
          notches={design === "Milestone"
            ? (row: any) => {
                const seg = row.segments?.[0];
                if (!seg) return [];
                const span = (new Date(seg.end).getTime() - new Date(seg.start).getTime()) / 86400000;
                return [0.25, 0.5, 0.75].map((f) =>
                  model.addDays(new Date(seg.start), Math.round(span * f)));
              }
            : undefined}
        />
        <GanttAxis position="bottom" />
        <GanttTooltip />
      </GanttChart>
    </div>
  );
}

/* ------------------------------------------------------------- geo (shared)
   Choropleth + globe take a GeoJSON FeatureCollection. The repo ships
   assets/world.geo.json (properties.name = ISO3, properties.label = name);
   fetch it relative to the page once and share the promise. */
let worldPromise: Promise<any> | null = null;
function loadWorld(): Promise<any> {
  if (!worldPromise) {
    worldPromise = fetch("/assets/world.geo.json")
      .then((r) => {
        if (!r.ok) throw new Error(`world.geo.json ${r.status}`);
        return r.json();
      })
      .catch((err) => { worldPromise = null; throw err; });
  }
  return worldPromise;
}

function useWorld() {
  const [state, setState] = useState<{ geo?: any; error?: string }>({});
  useEffect(() => {
    let live = true;
    loadWorld()
      .then((geo) => live && setState({ geo }))
      .catch((err) => live && setState({ error: String(err?.message || err) }));
    return () => { live = false; };
  }, []);
  return state;
}

/* Offline place geocoding (Natural Earth populated places, same
   places.tsv pbi-render bundles): city labels like Boise/Seattle are
   not countries, so country matching alone left the Store map globe
   with no land and no markers. Columns: name, ascii, admin, country,
   ISO2, lon*100, lat*100; rows ordered by prominence, first hit wins. */
type Place = PlaceCandidate;
let placesPromise: Promise<Map<string, Place[]>> | null = null;
function loadPlaces(): Promise<Map<string, Place[]>> {
  if (!placesPromise) {
    placesPromise = fetch("/assets/places.tsv")
      .then((r) => {
        if (!r.ok) throw new Error(`places.tsv ${r.status}`);
        return r.text();
      })
      .then((text) => {
        const map = new Map<string, Place[]>();
        for (const line of text.split("\n")) {
          const c = line.split("\t");
          if (c.length < 7) continue;
          const coordinates: [number, number] = [Number(c[5]) / 100, Number(c[6]) / 100];
          if (!validCoordinates(coordinates)) continue;
          const place: Place = { name: c[0], admin: c[2], country: c[3], iso2: c[4], coordinates };
          for (const key of [c[0], c[1]]) {
            const k = normalizePlace(key);
            if (!k) continue;
            const list = map.get(k) ?? [];
            if (!list.includes(place)) list.push(place);
            map.set(k, list);
          }
        }
        return map;
      })
      .catch((err) => { placesPromise = null; throw err; });
  }
  return placesPromise;
}
function usePlaces(enabled: boolean) {
  const [places, setPlaces] = useState<Map<string, Place[]> | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    // A failed places fetch must not blank the globe: land + country
    // colours still render, city rows list as not-on-map.
    loadPlaces().then((m) => live && setPlaces(m)).catch(() => live && setPlaces(new Map()));
    return () => { live = false; };
  }, [enabled]);
  return places;
}

const RAMPS: Record<string, string[]> = {
  blue: ["#93c5fd", "#60a5fa", "#3b82f6", "#1d4ed8", "#172554"],
  teal: ["#5eead4", "#2dd4bf", "#14b8a6", "#0f766e", "#042f2e"],
  mono: ["#a1a1aa", "#71717a", "#52525b", "#3f3f46", "#09090b"],
  glow: ["#7dd3fc", "#38bdf8", "#0ea5e9", "#2563eb", "#7c3aed"],
};
/* Choropleth land: no-data countries are the majority of the map, so
 * they recede (pale neutral, faint hatch) and the data ramp starts
 * saturated — the globe's slate NO_DATA + pale first bucket made the
 * few data countries read as no-data and the rest as the data. */
const CHORO_NO_DATA = "#e3e8ef";
const CHORO_RAMPS: Record<string, string[]> = {
  blue: ["#6aa6f8", "#3b82f6", "#2563eb", "#1e40af", "#172554"],
  teal: ["#2dd4bf", "#14b8a6", "#0f766e", "#115e59", "#042f2e"],
  mono: ["#71717a", "#52525b", "#3f3f46", "#27272a", "#09090b"],
};

function destValues(d: Data) {
  const vals: Record<string, number> = {};
  for (const [code, value] of d.dests || []) {
    const key = code === "UAE" ? "ARE" : code;
    vals[key] = (vals[key] || 0) + value;
  }
  return vals;
}

/** Quantile buckets over destination values (bklit analytics
 * scale), degenerate-proof via geo.ts: duplicate thresholds
 * collapse and a single distinct value is one dark bucket, not
 * five identical legend rows in the lightest colour. */
function quantileScale(vals: Record<string, number>, ramp: string[]) {
  return quantileBuckets(Object.values(vals), ramp);
}

function featureCode(f: any): string {
  return String(f?.properties?.name || "");
}
function featureName(d: Data, f: any): string {
  const code = featureCode(f);
  // Plain name from the shared country table first: destNames /
  // geojson labels carry abbreviations ("Marshall Is.", "S.
  // Sudan") that must never print as a marker/panel label.
  const raw = countryName(code)
    || d.destNames?.[code]
    || (code === "ARE" ? d.destNames?.UAE : undefined)
    || f?.properties?.label
    || code;
  // Plain name only, never "OMN · Oman" if a source supplies a prefix.
  return String(raw).replace(/^[A-Z]{2,3}\s*[·|-]\s*/, "");
}

export function validCoordinates(c: [number, number]): boolean {
  return Number.isFinite(c[0]) && Number.isFinite(c[1])
    && c[0] >= -180 && c[0] <= 180 && c[1] >= -90 && c[1] <= 90;
}

/** Centroid of the largest outer ring, antimeridian-aware. */
function centroidOf(f: any): [number, number] | null {
  const geom = f?.geometry;
  if (!geom) return null;
  const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.coordinates || [];
  let best: any[] | null = null;
  for (const poly of polys) {
    if (poly?.[0] && (!best || poly[0].length > best.length)) best = poly[0];
  }
  if (!best?.length) return null;
  const ref = Number(best[0][0]);
  let lon = 0, lat = 0, n = 0;
  for (const c of best) {
    let x = Number(c[0]);
    const y = Number(c[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y) || y < -90 || y > 90) continue;
    while (x - ref > 180) x -= 360;
    while (x - ref < -180) x += 360;
    lon += x; lat += y; n++;
  }
  if (!n) return null;
  let meanLon = lon / n;
  while (meanLon > 180) meanLon -= 360;
  while (meanLon < -180) meanLon += 360;
  const out: [number, number] = [meanLon, lat / n];
  return validCoordinates(out) ? out : null;
}

function topMarkers(geo: any, d: Data, vals: Record<string, number>, limit: number) {
  const byCode = new Map<string, any>(
    (geo?.features || []).map((f: any) => [featureCode(f), f]));
  return Object.entries(vals)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .flatMap(([code, value]) => {
      const f = byCode.get(code);
      const coordinates = f ? centroidOf(f) : null;
      return coordinates ? [{ code, value, coordinates, label: featureName(d, f) }] : [];
    });
}

function QuantileLegend({ buckets, hatch, inline, format = compact, noData = NO_DATA, maxWidth }: {
  buckets: QuantileBucket[]; hatch?: boolean; inline?: boolean;
  format?: (v: number) => string;
  /** No-data swatch colour, matching the land it stands for. */
  noData?: string;
  /** Overlay width cap from the globe chrome layout: the legend
   * shares the bottom edge with the facing panel, so a plain
   * 100%-20px cap ran it underneath the panel. */
  maxWidth?: number;
}) {
  return (
    <div style={inline ? {
      flex: "none", display: "flex", flexWrap: "wrap", gap: "2px 7px",
      alignItems: "center", padding: "5px 10px 6px", boxSizing: "border-box",
      maxWidth: "100%", minWidth: 0, overflowWrap: "anywhere",
      fontSize: 9.5, fontWeight: 600, color: "var(--chart-label)",
    } : {
      position: "absolute", left: 10, bottom: 8, zIndex: 6, pointerEvents: "none",
      // Row-wrap, not a 6-row column: in a dashboard-height card the
      // column legend covered the sphere's lower-left quadrant.
      // Inside the card edge even when a bucket label is wide:
      // the 52% cap plus nowrap spans clipped at the card edge.
      display: "flex", flexWrap: "wrap", gap: "2px 7px", boxSizing: "border-box",
      maxWidth: maxWidth ? `${maxWidth}px` : "min(280px, calc(100% - 202px))",
      minWidth: 0, overflowWrap: "anywhere",
      fontSize: 9.5, fontWeight: 600, color: "var(--chart-label)",
      background: "color-mix(in oklch, var(--background) 82%, transparent)",
      borderRadius: 8, padding: "6px 8px",
    }}>
      {buckets.map(({ color, lo, hi }) => {
        const text = lo !== null && lo === hi ? format(lo)
          : lo === null && hi !== null ? `≤ ${format(hi)}`
          : hi !== null && lo !== null ? `${format(lo)} – ${format(hi)}`
          : lo !== null ? `${format(lo)}+` : "";
        return (
          <span key={color + text} style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere" }}>
            <i style={{ width: 12, height: 9, borderRadius: 2, display: "inline-block", flex: "none",
              background: hatch
                ? `repeating-linear-gradient(45deg, rgba(23,63,95,.6) 0 1.5px, transparent 1.5px 5px), ${color}`
                : color }} />
            {text}
          </span>
        );
      })}
      <span style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, maxWidth: "100%", overflowWrap: "anywhere" }}>
        <i style={{
          width: 12, height: 9, borderRadius: 2, display: "inline-block", flex: "none",
          background: `repeating-linear-gradient(45deg, #8fa1b5 0 1px, ${noData} 1px 4px)`,
        }} />
        No data
      </span>
    </div>
  );
}

/* ------------------------------------------------------------ geo real
   Category labels are country names or ISO codes (dests = rows in the
   editor payload). Match every label to a world feature by code, feature
   label, or common alias; aggregate duplicates per country. Labels with
   no country are never dropped silently: they list under the map and
   still count in the header total. */
interface CountryAgg {
  code: string; name: string; values: number[]; labels: string[]; indices: number[];
}
function matchCountries(geo: any, d: Data) {
  const features: any[] = geo?.features || [];
  const byCode = new Map<string, any>();
  for (const f of features) byCode.set(featureCode(f).toUpperCase(), f);
  const nSeries = seriesCount(d);
  const agg = new Map<string, CountryAgg>();
  const unmatched: { label: string; value: number; values: number[]; index: number; sourceIndex: number }[] = [];
  (d.rows ?? []).forEach((r, i) => {
    // The one shared matcher (geo.ts): name, ISO2 or ISO3, so the
    // island agrees with the SVG gate and the other geo charts.
    // This matcher used to know ISO3 + feature label only, so an
    // ISO2 field (IQ, AZ) fell back to a code list here while the
    // SVG fallback drew tiles for the same data.
    const hit = resolveCountry(r.label);
    const f = hit ? byCode.get(hit.code) : undefined;
    if (!hit || !f) {
      unmatched.push({ label: r.label, value: r.values[0] ?? 0, values: r.values, index: i, sourceIndex: r.sourceIndex ?? i });
      return;
    }
    const code = hit.code;
    const cur: CountryAgg = agg.get(code) ?? {
      code, name: hit.name,
      values: Array(nSeries).fill(0), labels: [], indices: [],
    };
    for (let j = 0; j < nSeries; j++) cur.values[j] += r.values[j] ?? 0;
    cur.labels.push(r.label);
    cur.indices.push(i);
    agg.set(code, cur);
  });
  return { agg, unmatched, byCode };
}
/** City rows geocoded offline, shared by choropleth and globe:
 * duplicates aggregate per place, count keeps the source-row total
 * for detectGeo. Null places = still loading (verdict pending). */
function geocodeUnmatched(
  matched: ReturnType<typeof matchCountries>,
  places: Map<string, Place[]> | null,
) {
  if (!places) return [];
  const context = [...matched.agg.values()].map((a) => a.name);
  const byPlace = new Map<string, any>();
  for (const u of matched.unmatched) {
    const candidates = places.get(parsePlaceLabel(u.label).city) ?? [];
    const place = geocodePlace(u.label, candidates, context);
    if (!place) continue;
    const key = `${place.name}|${place.admin}|${place.country}`;
    const cur = byPlace.get(key);
    if (cur) { cur.value += u.value; cur.count += 1; cur.values = cur.values.map((v: number, j: number) => v + (u.values[j] ?? 0)); cur.indices.push(u.index); }
    else byPlace.set(key, { ...u, place, count: 1, indices: [u.index] });
  }
  return [...byPlace.values()];
}

/** Map skeleton while geometry / place detection is pending: the
 * first render must never flash the fallback list or country-code
 * tiles for data that is about to draw as a map. */
function MapSkeleton() {
  return (
    <div data-geo-loading="1" role="status" aria-busy="true" style={{
      ...fillBox, display: "flex", flexDirection: "column", gap: 10,
      alignItems: "center", justifyContent: "center", padding: 16, boxSizing: "border-box",
    }}>
      <div aria-hidden="true" style={{
        width: "min(72%, 340px)", aspectRatio: "2 / 1", borderRadius: "50%",
        background: "color-mix(in oklch, var(--chart-label,#94a3b8) 18%, transparent)",
      }} />
      <div style={{ fontSize: 12, color: "var(--chart-label)" }}>Loading map…</div>
    </div>
  );
}

const geoTipContent = (d: Data, agg: Map<string, CountryAgg>) =>
  ({ feature }: any) => {
    const a = agg.get(featureCode(feature));
    const name = a?.name || featureName(d, feature);
    if (!a) {
      return <TooltipContent title={name}
        rows={[{ color: "var(--chart-label,#94a3b8)", label: seriesName(d, 0), value: "No data" }]} />;
    }
    return (
      <TooltipContent title={name}
        rows={a.values.map((v, j) => ({
          color: PAL[j % PAL.length], label: seriesName(d, j), value: fmtFull(d, j, v),
        })).concat(a.labels.length > 1 ? [{
          color: "var(--chart-label,#94a3b8)", label: "Categories",
          value: a.labels.join(", "),
        }] : [])} />
    );
  };
function UnmatchedNote({ d, unmatched }: {
  d: Data; unmatched: { label: string; value: number }[];
}) {
  if (!unmatched.length) return null;
  const text = unmatched.map((u) => `${u.label} ${fmtShort(d, 0, u.value)}`).join(" · ");
  return (
    <div title={`Not on map: ${text}`} style={{
      flex: "none", padding: "2px 8px", fontSize: 10, fontWeight: 600,
      color: "var(--chart-label)", lineHeight: 1.35, overflowWrap: "anywhere",
    }}>
      Not on map: {text}
    </div>
  );
}
/** Honest list for non-geographic globe/choropleth categories:
 * ranked bars filling the tile (never an empty map/sphere), share +
 * value per row, selected row highlighted, click cross-filters the
 * real category via data-legend-index. */
function NonGeoList({ d, note, design }: { d: Data; note: string; design?: string }) {
  const hatch = design === "Hatch";
  const total = grandTotal(d);
  const rows = geoFallbackRows((d.rows ?? []).map((r, i) => ({
    label: r.label, value: r.values[0] ?? 0, sourceIndex: i,
  })), total);
  const sel = selSet(d);
  return (
    <div data-geo-fallback="list" data-hatch={hatch ? "1" : undefined} style={{ ...fillBox, display: "flex", flexDirection: "column", padding: "10px 12px", boxSizing: "border-box" }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
        <span title={seriesName(d, 0)} style={{ flex: 1, minWidth: 0, fontWeight: 700, fontSize: 12, color: "var(--foreground,#173f5f)", overflowWrap: "anywhere", lineHeight: 1.25 }}>{seriesName(d, 0)}</span>
        <b style={{ flex: "none", whiteSpace: "nowrap", fontSize: 12, color: "var(--foreground,#173f5f)" }}>{fmtShort(d, 0, total)}</b>
      </div>
      <div style={{ fontSize: 11, color: "var(--chart-label)", margin: "2px 0 8px", lineHeight: 1.35, overflowWrap: "anywhere" }}>{note}</div>
      <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", gap: 4, overflowY: "auto" }}>
        {rows.map((r, i) => {
          const src = d.rows?.[r.sourceIndex]?.sourceIndex ?? r.sourceIndex;
          const selected = sel.has(r.sourceIndex);
          const dimmed = sel.size > 0 && !selected;
          return (
            <div key={r.label + r.sourceIndex}
              data-legend-index={src} data-legend-label={r.label}
              data-selected={selected ? "1" : undefined}
              title={`Filter by ${r.label}`}
              style={{
                position: "relative", flex: "1 0 auto", minHeight: 22,
                display: "flex", alignItems: "center", gap: 8, padding: "0 8px",
                borderRadius: 6, cursor: "pointer", overflow: "hidden",
                color: "var(--foreground,#173f5f)", opacity: dimmed ? 0.45 : 1,
                outline: selected ? "2px solid var(--foreground,#173f5f)" : "none",
                outlineOffset: -2,
              }}>
              <span aria-hidden="true" data-hatch={hatch ? "1" : undefined} style={{
                position: "absolute", inset: 0, width: `${Math.max(2, r.bar * 100)}%`,
                // Hatch design must show on the list too: it was
                // dropped entirely when categories were non-geo.
                background: hatch
                  ? `repeating-linear-gradient(45deg, ${PAL[i % PAL.length]} 0 2px, transparent 2px 7px)`
                  : PAL[i % PAL.length],
                opacity: hatch ? 0.65 : 0.28, borderRadius: 6,
              }} />
              <span style={{ position: "relative", flex: 1, minWidth: 0, fontSize: 11.5, fontWeight: 600, lineHeight: 1.25, overflowWrap: "anywhere", padding: "3px 0" }}>{r.label}</span>
              <b style={{ position: "relative", fontSize: 11.5, whiteSpace: "nowrap" }}>
                {fmtShort(d, 0, r.value)} · {(r.share * 100).toFixed(1)}%
              </b>
            </div>
          );
        })}
      </div>
    </div>
  );
}
/** Hovered country -> counting header (choropleth). */
function ChoroplethHoverReporter({ geo, onHover }: {
  geo: any; onHover: (code: string | null) => void;
}) {
  const { hoveredFeatureIndex } = useChoroplethInteraction();
  const code = hoveredFeatureIndex !== null && hoveredFeatureIndex !== undefined
    ? featureCode(geo.features[hoveredFeatureIndex]) : null;
  useEffect(() => { onHover(code); }, [code, onHover]);
  return null;
}
/** Hovered country -> counting header (globe). */
function GlobeHoverReporter({ geo, onHover }: {
  geo: any; onHover: (code: string | null) => void;
}) {
  const { hoveredFeatureIndex } = useGlobeInteraction();
  const code = hoveredFeatureIndex !== null && hoveredFeatureIndex !== undefined
    ? featureCode(geo.features[hoveredFeatureIndex]) : null;
  useEffect(() => { onHover(code); }, [code, onHover]);
  return null;
}

interface FacingEntry {
  key: string; label: string; coordinates: [number, number]; value: number;
}
/** Facing-viewer panel, PowerBA contract: always open, at most
 * four rows, the destination closest to the view centre first
 * and highlighted, and passive (no chip, close button, scroll
 * or fly-to rows; pointer events pass through). Flat view lists
 * the four largest by value. Updates are throttled and only
 * re-render when the facing set changes, so the auto-spin does
 * not churn React every frame. */
function GlobeFacingPanel({ entries, format, compact, layout: layoutProp }: {
  entries: FacingEntry[]; format: (v: number) => string; compact?: boolean;
  /** Chrome layout from the parent's measured box, so the sphere
   * fit reserves exactly the zone this panel occupies. */
  layout?: GlobeChromeLayout;
}) {
  const { registerDrawer, width, height } = useGlobeStable();
  const [panel, setPanel] = useState<{ title: string; rows: FacingEntry[] } | null>(null);
  const contentWidth = panel
    ? Math.max(...panel.rows.map((r) => (r.label.length + format(r.value).length) * 6.4 + 44), 148)
    : undefined;
  const layout = layoutProp
    ?? globeChromeLayout(width, height, { contentWidth, rowCount: panel?.rows.length });
  const small = compact || height < 150 || (width > 0 && width < 420);
  entries = entries.filter((e) => validCoordinates(e.coordinates));
  const last = useRef({ key: "", at: 0 });
  useEffect(() => registerDrawer(({ centre, clipAngle }) => {
    const now = performance.now();
    if (now - last.current.at < 160) return;
    last.current.at = now;
    const title = "Facing viewer";
    const rows = facingEntries(entries, centre, clipAngle);
    const key = `${title}|${rows.map((r) => r.key).join(",")}`;
    if (key === last.current.key) return;
    last.current.key = key;
    setPanel(rows.length ? { title, rows } : null);
  }), [registerDrawer, entries]);
  if (!panel) return null;
  return (
    <div aria-live="polite" style={{
      position: "absolute", right: 8, bottom: 8, zIndex: 6,
      width: 172, maxWidth: "56%",
      maxHeight: layout.panelMaxHeight, overflow: "hidden",
      boxSizing: "border-box", pointerEvents: "none",
      background: "rgba(255,255,255,.94)",
      border: "1px solid #d7e1ea", borderRadius: 10,
      padding: "7px 8px", boxShadow: "0 8px 22px rgba(16,24,40,.16)",
      fontSize: small ? 10 : 11, color: "var(--foreground, #173f5f)",
    }}>
      <div style={{
        fontWeight: 700, fontSize: 10,
        // Tiny panel (56% of a ~120px card): the title wrapped to
        // two lines and pushed rows out of the capped height.
        letterSpacing: layout.panelWidth < 90 ? 0 : ".04em",
        whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
        textTransform: "uppercase", color: "#64748b", marginBottom: 4,
      }}>Facing viewer</div>
      {panel.rows.map((r, i) => (
        <div key={r.key} title={r.label} style={{
          display: "flex", alignItems: "baseline", gap: 6,
          padding: "3px 5px", border: 0, borderRadius: 6,
          background: i === 0 ? "rgba(17,141,255,.12)" : "transparent",
          opacity: i === 0 ? 1 : 0.85,
          fontWeight: i === 0 ? 700 : 600, fontSize: 11, color: "#173f5f", lineHeight: 1.35,
        }}>
          <span style={{
            whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
            lineHeight: 1.25, minWidth: 0, flex: 1,
          }}>{r.label} :</span>
          <span title={format(r.value)} style={{
            marginLeft: "auto", fontWeight: 700, flex: "none",
            // A long formatted value clipped past the panel edge
            // on tiny cards instead of ellipsising inside it.
            maxWidth: "58%", whiteSpace: "nowrap",
            overflow: "hidden", textOverflow: "ellipsis",
          }}>{format(r.value)}</span>
        </div>
      ))}
    </div>
  );
}

/** Report this island's fallback state to Problems (real visuals
 * only — catalog demos must not pollute the panel). The island alone
 * knows geocoded places and the world country count, so non-geo and
 * hatch-majority diagnostics originate here; AnimatedVisual reports
 * the SVG/empty/truncated states it owns. */
function useFallbackReport(d: Data, chart: string, fallbacks: VisualFallback[], pending = false) {
  const key = `island:${chart}:${d.__uid ?? 0}`;
  const report = d.realData ? visualFallbackProblems(fallbacks) : [];
  const signature = report.map((p) => `${p.rule}|${p.message}`).join("\n");
  // Report only settled states: while the world/places data is still
  // loading (`pending`), keep the last report instead of clearing it
  // and re-adding it when the data lands — Problems entries appeared
  // and disappeared on every load with no document change. Clearing
  // is unmount/key-change only, not every signature change (the old
  // cleanup cleared then re-reported on each update).
  useEffect(() => {
    if (!d.realData || pending) return;
    reportVisualProblems(key, report);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, signature, d.realData, pending]);
  useEffect(() => () => clearVisualProblems(key), [key]);
}

/* --------------------------------------------------------------- choropleth */
/** Real choropleth: every matched country coloured by its real value,
 * selected countries hatched in ink over their own shape + pinned,
 * hover dims the rest, counting header follows hover/selection. */
function ChoroplethReal({ d, design }: { d: Data; design: string }) {
  const { geo, error } = useWorld();
  const { ref, w, h } = useBox<HTMLDivElement>();
  // Measured map area: the estimated height (header + 30px
  // legend + 30px unmatched) was wrong whenever the legend or
  // unmatched note wrapped on a narrow card, so the mercator
  // centre/scale clipped the map at the bottom of its box.
  const mapBox = useBox<HTMLDivElement>();
  const [hoverCode, setHoverCode] = useState<string | null>(null);
  const onHover = React.useCallback((c: string | null) => setHoverCode(c), []);
  const ramp = design === "Teal" ? CHORO_RAMPS.teal : design === "Mono" ? CHORO_RAMPS.mono : CHORO_RAMPS.blue;
  const hatch = design === "Hatch";
  const matched = useMemo(() => (geo ? matchCountries(geo, d) : null), [geo, d]);
  // Cities count on the choropleth too (parent country coloured),
  // exactly as on the globes: a City field used to draw a globe
  // and fall back to the list here for the same data.
  const places = usePlaces(!!matched?.unmatched.length);
  const placeRows = useMemo(
    () => (matched ? geocodeUnmatched(matched, places) : []), [matched, places]);
  const agg = useMemo(() => {
    const out = new Map<string, CountryAgg>();
    matched?.agg.forEach((a, code) => out.set(code, {
      ...a, values: [...a.values], labels: [...a.labels], indices: [...a.indices],
    }));
    for (const r of placeRows) {
      const hit = resolveCountry(r.place.country);
      if (!hit || !matched?.byCode.has(hit.code)) continue;
      const cur: CountryAgg = out.get(hit.code) ?? {
        code: hit.code, name: hit.name,
        values: Array(seriesCount(d)).fill(0), labels: [], indices: [],
      };
      r.values.forEach((v: number, j: number) => { cur.values[j] = (cur.values[j] ?? 0) + v; });
      cur.labels.push(r.label);
      cur.indices.push(...r.indices);
      out.set(hit.code, cur);
    }
    return out;
  }, [matched, placeRows, d]);
  const placedIndices = useMemo(
    () => new Set(placeRows.flatMap((r: any) => r.indices as number[])), [placeRows]);
  const unmatched = (matched?.unmatched ?? []).filter((u) => !placedIndices.has(u.index));
  const vals = useMemo(() => {
    const out: Record<string, number> = {};
    agg.forEach((a, code) => { out[code] = a.values[0] ?? 0; });
    return out;
  }, [agg]);
  const { buckets, colorOf, bucketOf } = useMemo(() => quantileScale(vals, ramp), [vals, ramp]);
  const markers = useMemo(
    () => (geo ? topMarkers(geo, d, vals, 3) : []), [geo, d, vals]);
  const reportRows = d.rows?.length ?? 0;
  const reportMatched = matched
    ? [...matched.agg.values()].reduce((n, a) => n + a.indices.length, 0)
      + placeRows.reduce((n, r) => n + (r.count ?? 1), 0) : 0;
  const reportPending = !geo || !matched || (matched.unmatched.length > 0 && places === null);
  useFallbackReport(d, "choropleth", reportPending ? [] : !geoCoverage(reportRows, reportMatched)
    ? [{ kind: "non-geo", visual: "Choropleth Chart", chart: "choropleth", total: reportRows, matched: reportMatched }]
    : [{ kind: "no-data-majority", visual: "Choropleth Chart", chart: "choropleth",
        matched: agg.size, worldTotal: geo?.features?.length ?? 0,
        noData: (geo?.features?.length ?? 0) - agg.size }], reportPending);
  if (error) return <NonGeoList d={d} design={design} note={`Map data failed to load (${error}).`} />;
  if (!geo || !matched) return <MapSkeleton />;
  const verdict = detectGeo(
    (d.rows ?? []).map((r) => r.label),
    matched.unmatched.length && places === null
      ? null
      : placeRows.reduce((n: number, r: any) => n + (r.count ?? 1), 0));
  if (verdict.pending) return <MapSkeleton />;
  if (!verdict.geographic)
    return <NonGeoList d={d} design={design} note="Categories are not geographic, so no map is drawn." />;
  const sel = selSet(d);
  const selCodes = new Set<string>();
  agg.forEach((a, code) => {
    if (a.indices.some((i) => sel.has(i))) selCodes.add(code);
  });
  const selMarkers = [...selCodes].flatMap((code) => {
    const f = matched.byCode.get(code);
    const coordinates = f ? centroidOf(f) : null;
    return coordinates
      ? [{ code, coordinates, label: agg.get(code)?.name ?? code }]
      : [];
  });
  const total = grandTotal(d);
  const hoverAgg = hoverCode ? agg.get(hoverCode) : undefined;
  const selAgg = selCodes.size ? agg.get([...selCodes][0]) : undefined;
  const headValue = hoverAgg ? hoverAgg.values[0] : selAgg ? selAgg.values[0] : total;
  const headLabel = hoverAgg ? hoverAgg.name : selAgg ? selAgg.name : seriesName(d, 0);
  const width = mapBox.w || w || 430;
  const mapH = mapBox.h
    || Math.max(40, (h || 250) - (((h || 999) < 340 || (w || 999) < 450) ? 29 : 38) - 30 - (unmatched.length ? 30 : 0));
  const scale = Math.max(width / (2 * Math.PI), mapH / 2.54) * 1.02;
  let lon = 15;
  if (markers.length) {
    let sw = 0, sl = 0;
    for (const m of markers) { sl += m.coordinates[0] * Math.abs(m.value); sw += Math.abs(m.value); }
    lon = Math.max(-35, Math.min(115, sl / (sw || 1)));
  }
  const selPatternId = `choropleth-selected-${d.__uid ?? 0}`;
  const nodataPatternId = `choropleth-nodata-${d.__uid ?? 0}`;
  const hatchPatternId = `choropleth-hatch-${d.__uid ?? 0}`;
  return (
    <div ref={ref} style={{ ...fillBox, display: "flex", flexDirection: "column" }}>
      <CountHeader d={d} value={headValue} label={headLabel} compact={(h || 999) < 340 || (w || 999) < 450} labelMax={headerLabelMax(w)} />
      <div ref={mapBox.ref} style={{ flex: 1, minHeight: 0, position: "relative" }}>
        <ChoroplethChart
          data={geo}
          aspectRatio=""
          className="h-full"
          center={[lon, 30]}
          scale={scale}
          translate={[width / 2, mapH / 2]}
          zoomEnabled
          clickToZoom
          focusMaxZoom={6}
          ariaLabel={`${seriesName(d, 0)} by country`}
        >
          {hatch && <ChoroplethBackground pattern="diagonal-up" opacity={0.35} />}
          <ChoroplethGraticule step={[20, 20]} />
          <ChoroplethFeatureComponent
            stroke="var(--background)"
            strokeWidth={0.6}
            fadedOpacity={0.35}
            getFeatureColor={(f: any) => {
              const v = vals[featureCode(f)];
              return v === undefined ? CHORO_NO_DATA : colorOf(v);
            }}
            patterns={<>
              <PatternPreset id={selPatternId} preset="diagonal-up"
                color="var(--foreground,#09090b)" tileBackground="transparent" opacity={0.9} />
              <PatternPreset id={nodataPatternId} preset="diagonal-up"
                color="#b6c2d2" tileBackground={CHORO_NO_DATA} opacity={0.4} />
              {/* Pattern fill replaces the country fill, so each
                  bucket hatches over its own ramp colour. */}
              {buckets.map(({ color: c }, i) => (
                <PatternPreset key={c} id={`${hatchPatternId}-${i}`} preset="diagonal-up"
                  color="#173f5f" tileBackground={c} opacity={0.55} />
              ))}
            </>}
            getFeaturePattern={(f: any) => {
              const code = featureCode(f);
              if (selCodes.has(code)) return selPatternId;
              if (vals[code] === undefined) return nodataPatternId;
              // Hatch design: pattern over the data fill itself.
              // The background pattern alone hid behind the opaque
              // country fills, so Hatch read as plain Blue.
              if (hatch) return `${hatchPatternId}-${bucketOf(vals[code])}`;
              return null;
            }}
          />
          {markers.map((m, i) => (
            <ChoroplethMarker
              key={m.code}
              coordinates={m.coordinates}
              label={`${agg.get(m.code)?.name ?? m.label} · ${fmtShort(d, 0, m.value)}`}
              shape={i === 0 ? "pin" : "circle"}
              size={i === 0 ? 11 : 7}
              color="#f97316"
              stroke="var(--background)"
              pulse="hover"
            />
          ))}
          {selMarkers.filter((m) => !markers.some((t) => t.code === m.code)).map((m) => (
            <ChoroplethMarker
              key={`sel-${m.code}`}
              coordinates={m.coordinates}
              label={m.label}
              shape="pin"
              size={11}
              color="#f97316"
              stroke="var(--background)"
              pulse="always"
            />
          ))}
          {/* Decluttered labels (box collision, value priority):
              rank-only offsets stacked clustered countries and the
              selected label over the top-3. */}
          <ChoroplethLabels entries={[
            ...markers.map((m) => ({
              key: m.code,
              label: mapEntryLabel(agg.get(m.code)?.name ?? m.label, fmtShort(d, 0, m.value), width),
              value: m.value,
              coordinates: m.coordinates as [number, number],
            })),
            ...selMarkers
              .filter((m) => !markers.some((t) => t.code === m.code))
              .map((m) => ({
                key: `sel-${m.code}`,
                label: mapEntryLabel(m.label, "", width),
                value: agg.get(m.code)?.values[0] ?? 0,
                coordinates: m.coordinates as [number, number],
              })),
          ]} />
          <ChoroplethHoverReporter geo={geo} onHover={onHover} />
          <ChoroplethTooltip content={geoTipContent(d, agg)} />
        </ChoroplethChart>
      </div>
      <QuantileLegend buckets={buckets} hatch={hatch} inline noData={CHORO_NO_DATA} format={(v: number) => fmtShort(d, 0, v)} />
      <UnmatchedNote d={d} unmatched={unmatched} />
    </div>
  );
}

function ChoroplethView({ d, design }: { d: Data; design: string }) {
  const { geo, error } = useWorld();
  const { ref, w, h } = useBox<HTMLDivElement>();
  const mapBox = useBox<HTMLDivElement>();
  const vals = useMemo(() => destValues(d), [d]);
  const ramp = design === "Teal" ? CHORO_RAMPS.teal : design === "Mono" ? CHORO_RAMPS.mono : CHORO_RAMPS.blue;
  const hatch = design === "Hatch";
  const { buckets, colorOf, bucketOf } = useMemo(() => quantileScale(vals, ramp), [vals, ramp]);
  const markers = useMemo(
    () => (geo ? topMarkers(geo, d, vals, 3) : []), [geo, d, vals]);
  if (error) return <div style={centerNote}>Map data failed to load ({error})</div>;
  if (!geo) return <MapSkeleton />;
  // Upstream scale derives from width only and translate adds +50px, which
  // parks a small map at the bottom of a tall card. Size the mercator to
  // cover the card instead: scale to the larger of full-width (2π rad)
  // and the 72N..38S land span (2.54 rad), centred on the destinations.
  const width = mapBox.w || w || 430;
  // Measured map box (legend wraps on narrow cards); the old
  // 90px floor centred the map below its box on short cards.
  const mapH = mapBox.h || Math.max(40, (h || 250) - 30);
  const scale = Math.max(width / (2 * Math.PI), mapH / 2.54) * 1.02;
  let lon = 15;
  if (markers.length) {
    let sw = 0, sl = 0;
    for (const m of markers) { sl += m.coordinates[0] * m.value; sw += m.value; }
    lon = Math.max(-35, Math.min(115, sl / (sw || 1)));
  }
  return (
    <div ref={ref} style={{ ...fillBox, display: "flex", flexDirection: "column" }}>
      <div ref={mapBox.ref} style={{ flex: 1, minHeight: 0, position: "relative" }}>
      <ChoroplethChart
        data={geo}
        aspectRatio=""
        className="h-full"
        center={[lon, 30]}
        scale={scale}
        translate={[width / 2, mapH / 2]}
        zoomEnabled
        clickToZoom
        focusMaxZoom={6}
        ariaLabel="Revenue by country"
      >
        {hatch && <ChoroplethBackground pattern="diagonal-up" opacity={0.35} />}
        <ChoroplethGraticule step={[20, 20]} />
        <ChoroplethFeatureComponent
          stroke="var(--background)"
          strokeWidth={0.6}
          fadedOpacity={0.85}
          getFeatureColor={(f: any) => {
            const v = vals[featureCode(f)];
            return v === undefined ? CHORO_NO_DATA : colorOf(v);
          }}
          patterns={<>
            <PatternPreset id="choropleth-nodata" preset="diagonal-up" color="#b6c2d2" tileBackground={CHORO_NO_DATA} opacity={0.4} />
            {buckets.map(({ color: c }, i) => (
              <PatternPreset key={c} id={`choropleth-hatch-${i}`} preset="diagonal-up" color="#173f5f" tileBackground={c} opacity={0.55} />
            ))}
          </>}
          getFeaturePattern={(f: any) => (vals[featureCode(f)] === undefined ? "choropleth-nodata" : hatch ? `choropleth-hatch-${bucketOf(vals[featureCode(f)])}` : null)}
        />
        {markers.map((m, i) => (
          <ChoroplethMarker
            key={m.code}
            coordinates={m.coordinates}
            label={m.label}
            shape={i === 0 ? "pin" : "circle"}
            size={i === 0 ? 11 : 7}
            color="#f97316"
            stroke="var(--background)"
            pulse="hover"
          />
        ))}
        <ChoroplethLabels entries={markers.map((m) => ({
          key: m.code, label: mapEntryLabel(m.label, "", width), value: m.value,
          coordinates: m.coordinates as [number, number],
        }))} />
        <ChoroplethTooltip
          valueLabel="Revenue"
          formatValue={compact}
          getFeatureName={(f: any) => featureName(d, f)}
          getFeatureValue={(f: any) => vals[featureCode(f)]}
        />
      </ChoroplethChart>
      </div>
      <QuantileLegend buckets={buckets} hatch={hatch} inline noData={CHORO_NO_DATA} />
    </div>
  );
}

/* -------------------------------------------------------------------- globe
   Bklit globe: Globe/Map switch (GlobeViewToggle), quantile buckets, hatch
   on no-data countries, markers on top destinations, click-to-fly. */
/** Real globe: every matched country coloured by its real value,
 * selected countries patterned over their own shape + pinned, hover
 * dims the rest, counting header follows hover/selection. */
function GlobeReal({ d, design, variant = "bklit" }: {
  d: Data; design: string; variant?: "powerba" | "bklit";
}) {
  // The two globes are different charts, not one render with two
  // names: PowerBA = grey land on blue ocean, data countries in
  // compressed blue, orange pins with stems; Bklit = quantile
  // buckets, hatch on no-data, dark markers. Mono/Glow keep their
  // ramps on either.
  const powerba = variant === "powerba" && design !== "Mono" && design !== "Glow";
  const { geo, error } = useWorld();
  const { ref, w, h } = useBox<HTMLDivElement>();
  // Measured globe area (card minus header/legend/unmatched
  // strips): fitting the sphere to an estimated height made
  // the disc small and off-centre whenever the strips were
  // taller than the estimate (two-line unmatched note).
  const globeBox = useBox<HTMLDivElement>();
  // Small viewer/editor cards (Store map ~305x255): overlay chrome
  // (toggle, zoom, legend, facing chip) covered the sphere. Compact
  // mode shrinks the header/controls and moves the legend into a
  // scroll strip under the globe; catalog cards keep full chrome.
  const small = h > 0 && (h < 560 || w < 760);
  const [hoverCode, setHoverCode] = useState<string | null>(null);
  const onHover = React.useCallback((c: string | null) => setHoverCode(c), []);
  const ramp = design === "Mono" ? RAMPS.mono : design === "Glow" ? RAMPS.glow : RAMPS.blue;
  const glow = design === "Glow";
  const matched = useMemo(() => (geo ? matchCountries(geo, d) : null), [geo, d]);
  const places = usePlaces(!!matched?.unmatched.length);
  // City rows geocoded to markers; their parent country joins the
  // coloured aggregate so the land under the markers is not hatch.
  const placeRows = useMemo(
    () => (matched ? geocodeUnmatched(matched, places) : []), [matched, places]);
  const vals = useMemo(() => {
    const out: Record<string, number> = {};
    matched?.agg.forEach((a, code) => { out[code] = a.values[0] ?? 0; });
    for (const r of placeRows) {
      const hit = resolveCountry(r.place.country);
      if (hit) out[hit.code] = (out[hit.code] ?? 0) + r.value;
    }
    return out;
  }, [matched, placeRows, geo]);
  const { buckets, colorOf } = useMemo(() => quantileScale(vals, ramp), [vals, ramp]);
  // Place pins are ink (legend dots match): the lightest quantile
  // bucket (#93c5fd) vanished on the pale land.
  const countryMarkers = useMemo(
    () => (geo ? topMarkers(geo, d, vals, Number.MAX_SAFE_INTEGER) : []),
    [geo, d, vals]);
  const markers = placeRows.length
    ? countryMarkers.filter((m) => !placeRows.some((r) => normalizePlace(r.place.country) === normalizePlace(matched?.agg.get(m.code)?.name ?? m.label)))
    : countryMarkers;
  const rotate = useMemo<[number, number]>(() => {
    const pts = [...placeRows.map((r) => ({ coordinates: r.place.coordinates, value: r.value })), ...markers];
    const centre = sphericalCentre(pts);
    return centre ? [-centre[0], -centre[1]] : [-18, -24];
  }, [markers, placeRows]);
  const reportTotal = d.rows?.length ?? 0;
  const reportCountry = matched
    ? [...matched.agg.values()].reduce((n, a) => n + a.indices.length, 0) : 0;
  const reportPlaces = placeRows.reduce((n, r) => n + (r.count ?? 1), 0);
  const reportReady = !!geo && !!matched && (places !== null || !matched.unmatched.length);
  const globeName = variant === "powerba" ? "Globe Chart PowerBA" : "Globe Chart Bklit";
  useFallbackReport(d, variant === "powerba" ? "globe" : "globebklit",
    !reportReady ? [] : !geoCoverage(reportTotal, reportCountry + reportPlaces)
      ? [{ kind: "non-geo", visual: globeName, chart: variant === "powerba" ? "globe" : "globebklit",
          total: reportTotal, matched: reportCountry + reportPlaces }]
      : powerba ? [] : [{ kind: "no-data-majority", visual: globeName, chart: "globebklit",
          matched: Object.keys(vals).length, worldTotal: geo.features?.length ?? 0,
          noData: (geo.features?.length ?? 0) - Object.keys(vals).length }], !reportReady);
  if (error) return <NonGeoList d={d} design={design} note={`Map data failed to load (${error}).`} />;
  if (!geo || !matched) return <MapSkeleton />;
  // Non-geo guard: pins, the facing panel and the quantile legend
  // only exist for geographic categories. A product/channel field
  // (or one coincidental place-name match) gets an honest list —
  // still cross-filterable per row — never invented pins.
  const verdict = detectGeo(
    (d.rows ?? []).map((r) => r.label),
    matched.unmatched.length && places === null
      ? null
      : placeRows.reduce((n: number, r: any) => n + (r.count ?? 1), 0));
  if (verdict.pending) return <MapSkeleton />;
  if (!verdict.geographic)
    return <NonGeoList d={d} design={design} note="Categories are not geographic, so no pins are drawn." />;
  const sel = selSet(d);
  const selCodes = new Set<string>();
  matched.agg.forEach((a, code) => {
    if (a.indices.some((i) => sel.has(i))) selCodes.add(code);
  });
  const selMarkers = [...selCodes].flatMap((code) => {
    const f = matched.byCode.get(code);
    const coordinates = f ? centroidOf(f) : null;
    const a = matched.agg.get(code);
    return coordinates && a
      ? [{ code, coordinates, label: a.name, value: a.values[0] ?? 0 }]
      : [];
  });
  const total = grandTotal(d);
  const hoverAgg = hoverCode ? matched.agg.get(hoverCode) : undefined;
  const selAgg = selCodes.size ? matched.agg.get([...selCodes][0]) : undefined;
  const headValue = hoverAgg ? hoverAgg.values[0] : selAgg ? selAgg.values[0] : total;
  const headLabel = hoverAgg ? hoverAgg.name : selAgg ? selAgg.name : seriesName(d, 0);
  // Country tooltip must agree with the coloured land: place rows
  // aggregate into their parent country (cities listed as categories).
  const tipAgg = new Map(matched.agg);
  if (geo && placeRows.length) {
    for (const r of placeRows) {
      const code = resolveCountry(r.place.country)?.code;
      if (!code) continue;
      const cur: CountryAgg = tipAgg.get(code) ?? {
        code, name: r.place.country,
        values: Array(seriesCount(d)).fill(0), labels: [], indices: [],
      };
      r.values.forEach((v, j) => { cur.values[j] = (cur.values[j] ?? 0) + v; });
      cur.labels.push(r.label);
      cur.indices.push(r.index);
      tipAgg.set(code, cur);
    }
  }
  const placeLegend = [...placeRows]
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value) || a.index - b.index);
  // Marker labels: per-frame screen-space declutter in GlobeLabels
  // (rotation-aware). Country markers are labelled too — plain
  // country names, not the source codes (IRQ) — the old static
  // top-5 place-only selection left FMCG countries unlabelled and
  // stacked labels as the globe auto-rotated.
  const markerStem = (v: number, max: number) =>
    powerba ? 10 + 20 * Math.pow(Math.abs(v) / Math.max(max, 1), 0.4) : 0;
  const labelEntries = [
    ...placeRows.map((r) => ({
      key: `place-${r.index}`, label: r.label, value: r.value,
      coordinates: r.place.coordinates as [number, number],
      stem: markerStem(r.value,
        Math.max(...placeRows.map((x) => Math.abs(x.value)), 1)),
    })),
    ...markers.map((m) => ({
      key: m.code, label: matched.agg.get(m.code)?.name ?? m.label,
      value: m.value, coordinates: m.coordinates as [number, number],
      stem: markerStem(m.value,
        Math.max(...markers.map((x) => Math.abs(x.value)), 1)),
    })),
  ];
  const facingPanelEntries: FacingEntry[] = placeRows.length
    ? placeRows.map((r) => ({
        key: `place-${r.index}`, label: r.label,
        coordinates: r.place.coordinates, value: r.value,
      }))
    : markers.map((m) => ({
        key: m.code,
        label: matched.agg.get(m.code)?.name ?? m.label,
        coordinates: m.coordinates, value: m.value,
      }));
  // Chrome layout + sphere fit from the measured card (geo.ts):
  // panel collapses to its chip at default visual size, sizes to
  // content on roomy cards, and the disc is placed in the box
  // left of the panel zone so it never overflows the card or
  // runs under the panel/legend. Globe area = card minus the
  // counting header and, on small cards, the legend strip below.
  const globeW = globeBox.w || w || 430;
  const globeH = globeBox.h
    || Math.max(80, (h || 320) - (small ? 22 : 38) - (small ? 42 : 0));
  const chrome = globeChromeLayout(globeW, globeH, {
    contentWidth: Math.max(...facingPanelEntries.map(
      (e) => (e.label.length + fmtShort(d, 0, e.value).length) * 6.4 + 44), 148),
    rowCount: facingPanelEntries.length,
  });
  const fit = globeFit(globeW, globeH, {
    reserveRight: chrome.reserveRight,
    reserveBottom: small ? 0 : 48,
  });
  return (
    <div ref={ref} style={{ ...fillBox, display: "flex", flexDirection: "column" }}>
      <CountHeader d={d} value={headValue} label={headLabel} compact={small} labelMax={headerLabelMax(w)} />
      <div ref={globeBox.ref} style={{
        flex: 1, minHeight: 0, position: "relative",
        ...(glow ? { filter: "drop-shadow(0 0 10px rgba(56,189,248,0.35))" } : {}),
      }}>
        <GlobeChart
          data={geo}
          aspectRatio=""
          className="h-full"
          defaultView="globe"
          flatProjection="naturalEarth"
          morph="unroll"
          rotate={rotate}
          autoRotate={glow ? 4 : 3}
          globeSize={fit.size}
          globeOffset={fit.offset}
          flatInsets={globeFlatInsets(globeW, globeH, chrome, small)}
          clickToZoom
          zoomEnabled
          focusMaxZoom={6}
          ariaLabel={`${seriesName(d, 0)} by ${placeRows.length ? "place" : "country"}`}
        >
          <GlobeSphere
            fill={glow ? "color-mix(in oklch, #0ea5e9 16%, transparent)"
              : powerba ? "#93c5fd" : "var(--muted, var(--chart-grid))"}
            // Bklit ocean at 0.55 over white washed the whole
            // sphere out at default visual size (land, hatch and
            // the lightest bucket all read as blank).
            fillOpacity={powerba ? 0.75 : 0.95}
            stroke={glow ? "#38bdf8" : undefined}
            strokeWidth={1}
          />
          <GlobeGraticule step={[20, 20]} />
          <GlobeFeature
            stroke="rgba(100,116,139,.5)"
            strokeWidth={0.5}
            fadedOpacity={0.3}
            getFeatureColor={(f: any) => {
              const v = vals[featureCode(f)];
              if (powerba) {
                if (v === undefined) return "#e2e8f0";
                const max = Math.max(...Object.values(vals).map(Math.abs), 1);
                return `rgba(17,141,255,${0.25 + 0.75 * Math.pow(Math.abs(v) / max, 0.35)})`;
              }
              return v === undefined ? NO_DATA : colorOf(v);
            }}
            getFeaturePattern={(f: any) => selCodes.size
              ? selCodes.has(featureCode(f))
              : !powerba && vals[featureCode(f)] === undefined}
            pattern="diagonal"
            patternSpacing={selCodes.size ? 1.1 : 1.6}
            patternColor={selCodes.size ? "var(--foreground,#09090b)" : "var(--muted-foreground)"}
            patternOpacity={selCodes.size ? 0.85 : 0.45}
          />
          {markers.map((m, i) => (
            <GlobeMarker
              key={m.code}
              id={m.code}
              coordinates={m.coordinates}
              label={matched.agg.get(m.code)?.name ?? m.label}
              value={m.value}
              formatValue={(v: number) => fmtShort(d, 0, v)}
              size={powerba ? 4 + 2.5 * Math.sqrt(Math.abs(m.value) / Math.max(...markers.map((x) => Math.abs(x.value)), 1)) : i === 0 ? 7.5 : 6}
              color={glow ? "#38bdf8" : powerba ? "#f97316" : INK}
              stem={powerba ? 10 + 20 * Math.pow(Math.abs(m.value) / Math.max(...markers.map((x) => Math.abs(x.value)), 1), 0.4) : 0}
              pulse="hover"
            />
          ))}
          {[...placeRows].sort((a, b) => Math.abs(a.value) - Math.abs(b.value)).map((r) => {
            const max = Math.max(...placeRows.map((x) => Math.abs(x.value)), 1);
            return (
              <GlobeMarker
                key={`place-${r.index}`}
                id={`place-${r.index}`}
                coordinates={r.place.coordinates}
                label={r.label}
                value={r.value}
                formatValue={(v: number) => fmtShort(d, 0, v)}
                size={powerba ? 4 + 2.5 * Math.sqrt(Math.abs(r.value) / max) : 6 + 3 * Math.sqrt(Math.abs(r.value) / max)}
                color={powerba ? "#f97316" : INK}
                stem={powerba ? 10 + 20 * Math.pow(Math.abs(r.value) / max, 0.4) : 0}
                pulse="hover"
              />
            );
          })}
          {selMarkers.filter((m) => !markers.some((t) => t.code === m.code)).map((m) => (
            <GlobeMarker
              key={`sel-${m.code}`}
              id={`sel-${m.code}`}
              coordinates={m.coordinates}
              label={m.label}
              value={m.value}
              formatValue={(v: number) => fmtShort(d, 0, v)}
              size={7}
              color="var(--foreground,#09090b)"
              pulse="always"
            />
          ))}
          <GlobeLabels entries={labelEntries} />
          <GlobeHoverReporter geo={geo} onHover={onHover} />
          <GlobeTooltip
            content={geoTipContent(d, tipAgg)}
            markerValueLabel={seriesName(d, 0)}
            formatValue={(v: number) => fmtFull(d, 0, v)}
          />
          {/* Control scale tiers mirror globeControlScale in
              geo.ts; reset hides under 170px so toggle + zoom
              never overlap (zoom covered the Map button). */}
          <GlobeViewToggle position="top-left"
            className={globeW < 95 ? "top-1 left-1 origin-top-left scale-[.40]" : globeW < 115 ? "top-1 left-1 origin-top-left scale-[.48]" : globeW < 135 ? "top-1 left-1 origin-top-left scale-[.56]" : globeW < 190 ? "top-1 left-1 origin-top-left scale-[.62]" : small ? "top-1 left-1 origin-top-left scale-[.78]" : undefined} />
          <GlobeZoomControls position="top-right" showReset={globeW >= 170}
            className={globeW < 95 ? "top-1 right-1 origin-top-right scale-[.40]" : globeW < 115 ? "top-1 right-1 origin-top-right scale-[.48]" : globeW < 135 ? "top-1 right-1 origin-top-right scale-[.56]" : globeW < 190 ? "top-1 right-1 origin-top-right scale-[.62]" : small ? "top-1 right-1 origin-top-right scale-[.78]" : undefined} />
          <GlobeFacingPanel
            compact={small}
            layout={chrome}
            entries={facingPanelEntries}
            format={(v: number) => fmtShort(d, 0, v)}
          />
        </GlobeChart>
        {placeRows.length && !powerba && !small ? (
          // Every place, ranked by value: the old alphabetical
          // slice(0, 8) hid the largest stores behind no note at
          // all. The list scrolls inside its band instead, and it
          // takes pointer events so hovering the legend cannot
          // trigger a marker tooltip underneath it.
          <div style={{
            position: "absolute", left: 10, bottom: 8, zIndex: 6,
            maxWidth: chrome.legendMaxWidth, maxHeight: "44%", overflowY: "auto", overflowX: "hidden", boxSizing: "border-box",
            overscrollBehavior: "contain",
            fontSize: 10, fontWeight: 600, color: "var(--chart-label)",
            background: "color-mix(in oklch, var(--background) 82%, transparent)",
            borderRadius: 8, padding: "6px 8px",
          }}>
            <div style={{ fontWeight: 700, marginBottom: 2 }}>{seriesName(d, 0)}</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "2px 12px" }}>
              {[...placeRows]
                .sort((a, b) => Math.abs(b.value) - Math.abs(a.value) || a.index - b.index)
                .map((r) => (
                  <span key={r.index} data-legend-index={r.sourceIndex ?? r.index} data-legend-label={r.label} title={`Filter by ${r.label}`} style={{ display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap", cursor: "pointer", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis" }}>
                    <i style={{ width: 10, height: 10, borderRadius: "50%", background: powerba ? "#f97316" : INK, display: "inline-block", flex: "none" }} />
                    <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{r.label}</span>
                    <span style={{ flex: "none" }}>{fmtShort(d, 0, r.value)}</span>
                  </span>
                ))}
            </div>
          </div>
        ) : powerba && small ? null : powerba ? (
          <div style={{
            position: "absolute", left: 10, bottom: 8, zIndex: 6, pointerEvents: "none",
            display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, maxWidth: chrome.legendMaxWidth, minWidth: 0, overflowWrap: "anywhere", boxSizing: "border-box",
            fontSize: 10, fontWeight: 600, color: "var(--chart-label)",
            background: "color-mix(in oklch, var(--background) 82%, transparent)",
            borderRadius: 8, padding: "6px 8px", lineHeight: 1.35,
          }}>
            <span>0</span>
            <span style={{
              width: 56, height: 8, borderRadius: 2, flex: "none",
              background: "linear-gradient(90deg,rgba(17,141,255,.25),rgba(17,141,255,1))",
            }} />
            <span>{fmtShort(d, 0, placeRows.length ? Math.max(...placeRows.map((r) => Math.abs(r.value)), 0) : Math.max(...Object.values(vals).map(Math.abs), 0))} {seriesName(d, 0)} · darker = more</span>
          </div>
        ) : small ? null : (
          <QuantileLegend buckets={buckets} maxWidth={chrome.legendMaxWidth} format={(v: number) => fmtShort(d, 0, v)} />
        )}
      </div>
      {small && placeRows.length && !powerba ? (
        // Compact legend strip: every place ranked, whole values,
        // scrolls in its own band under the globe instead of
        // covering the sphere and the facing chip.
        <div style={{
          flex: "none", maxHeight: placeRows.length > 6 ? 50 : 38,
          overflowY: "auto", overflowX: "hidden", overscrollBehavior: "contain",
          padding: "4px 10px 6px", fontSize: 9.5, fontWeight: 600,
          color: "var(--chart-label)", lineHeight: 1.5,
        }}>
          <span style={{ fontWeight: 700, marginRight: 8 }}>{seriesName(d, 0)}</span>
          {placeLegend.map((r) => (
            <span key={r.index} data-legend-index={r.sourceIndex ?? r.index} data-legend-label={r.label} title={`Filter by ${r.label}`} style={{
              display: "inline-flex", alignItems: "center", gap: 4,
              whiteSpace: "nowrap", marginRight: 10, cursor: "pointer",
              maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis",
            }}>
              <i style={{ width: 8, height: 8, borderRadius: "50%", background: powerba ? "#f97316" : INK, display: "inline-block", flex: "none" }} />
              <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{r.label}</span>
              <span style={{ flex: "none" }}>{fmtShort(d, 0, r.value)}</span>
            </span>
          ))}
        </div>
      ) : small && powerba ? (
        <div style={{
          flex: "none", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "2px 6px",
          padding: "4px 10px 6px", fontSize: 9.5, fontWeight: 600,
          color: "var(--chart-label)", lineHeight: 1.35,
        }}>
          <span>0</span>
          <span style={{
            width: 44, minWidth: 24, height: 7, borderRadius: 2, flex: "0 1 44px",
            background: "linear-gradient(90deg,rgba(17,141,255,.25),rgba(17,141,255,1))",
          }} />
          <span>{fmtShort(d, 0, placeRows.length ? Math.max(...placeRows.map((r) => Math.abs(r.value)), 0) : Math.max(...Object.values(vals).map(Math.abs), 0))} {seriesName(d, 0)} · darker = more</span>
        </div>
      ) : small && !placeRows.length ? (
        <QuantileLegend buckets={buckets} inline
          format={(v: number) => fmtShort(d, 0, v)} />
      ) : null}
      <UnmatchedNote d={d} unmatched={matched.unmatched.filter(
        (u) => !placeRows.some((r) => r.index === u.index))} />
    </div>
  );
}

function GlobeView({ d, design, variant = "bklit" }: {
  d: Data; design: string; variant?: "powerba" | "bklit";
}) {
  const powerba = variant === "powerba" && design !== "Mono" && design !== "Glow";
  const { geo, error } = useWorld();
  const { ref, w, h } = useBox<HTMLDivElement>();
  const globeBox = useBox<HTMLDivElement>();
  const vals = useMemo(() => destValues(d), [d]);
  const ramp = design === "Mono" ? RAMPS.mono : design === "Glow" ? RAMPS.glow : RAMPS.blue;
  const glow = design === "Glow";
  const { buckets, colorOf } = useMemo(() => quantileScale(vals, ramp), [vals, ramp]);
  const markers = useMemo(
    () => (geo ? topMarkers(geo, d, vals, Number.MAX_SAFE_INTEGER) : []),
    [geo, vals]);
  const rotate = useMemo<[number, number]>(() => {
    const centre = sphericalCentre(markers);
    return centre ? [-centre[0], -centre[1]] : [-18, -24];
  }, [markers]);
  if (error) return <div style={centerNote}>Map data failed to load ({error})</div>;
  if (!geo) return <MapSkeleton />;
  // Same chrome layout + sphere fit as the real globe: catalog
  // cards had neither, so the fixed offset clipped the disc on
  // tall tiles and the 224px panel covered ~40% of the globe.
  const small = h > 0 && (h < 560 || w < 760);
  const globeW = globeBox.w || w || 430;
  const globeH = globeBox.h || Math.max(80, (h || 320) - (small ? 30 : 0));
  const chrome = globeChromeLayout(globeW, globeH, {
    contentWidth: Math.max(...markers.map(
      (m) => (m.label.length + compact(m.value).length) * 6.4 + 44), 148),
    rowCount: markers.length,
  });
  const fit = globeFit(globeW, globeH, {
    reserveRight: chrome.reserveRight,
    reserveBottom: small ? 0 : 48,
  });
  return (
    <div ref={ref} style={{ ...fillBox, display: "flex", flexDirection: "column", ...(glow ? { filter: "drop-shadow(0 0 10px rgba(56,189,248,0.35))" } : {}) }}>
      <div ref={globeBox.ref} style={{ flex: 1, minHeight: 0, position: "relative" }}>
      <GlobeChart
        data={geo}
        aspectRatio=""
        className="h-full"
        defaultView="globe"
        flatProjection="naturalEarth"
        morph="unroll"
        rotate={rotate}
        autoRotate={glow ? 4 : 3}
        globeSize={fit.size}
        globeOffset={fit.offset}
        flatInsets={globeFlatInsets(globeW, globeH, chrome, small)}
        clickToZoom
        zoomEnabled
        focusMaxZoom={6}
        ariaLabel="Destination revenue globe"
      >
        <GlobeSphere
          fill={glow ? "color-mix(in oklch, #0ea5e9 16%, transparent)"
            : powerba ? "#93c5fd" : "var(--muted, var(--chart-grid))"}
          fillOpacity={powerba ? 0.75 : 0.95}
          stroke={glow ? "#38bdf8" : undefined}
          strokeWidth={1}
        />
        <GlobeGraticule step={[20, 20]} />
        <GlobeFeature
          stroke="rgba(100,116,139,.5)"
          strokeWidth={0.5}
          fadedOpacity={0.45}
          getFeatureColor={(f: any) => {
            const v = vals[featureCode(f)];
            if (powerba) {
              if (v === undefined) return "#e2e8f0";
              const max = Math.max(...Object.values(vals).map(Math.abs), 1);
              return `rgba(17,141,255,${0.25 + 0.75 * Math.pow(Math.abs(v) / max, 0.35)})`;
            }
            return v === undefined ? NO_DATA : colorOf(v);
          }}
          getFeaturePattern={(f: any) => !powerba && vals[featureCode(f)] === undefined}
          pattern="diagonal"
          patternSpacing={1.6}
          patternColor="var(--muted-foreground)"
          patternOpacity={0.45}
        />
        {markers.map((m, i) => (
          <GlobeMarker
            key={m.code}
            id={m.code}
            coordinates={m.coordinates}
            label={m.label}
            value={m.value}
            formatValue={compact}
            size={powerba ? 4 + 2.5 * Math.sqrt(Math.abs(m.value) / Math.max(...markers.map((x) => Math.abs(x.value)), 1)) : i === 0 ? 7.5 : 6}
            color={glow ? "#38bdf8" : powerba ? "#f97316" : INK}
            stem={powerba ? 6 + 22 * Math.pow(Math.abs(m.value) / Math.max(...markers.map((x) => Math.abs(x.value)), 1), 0.4) : 0}
            pulse="hover"
          />
        ))}
        <GlobeLabels entries={markers.map((m) => ({
          key: m.code, label: m.label, value: m.value,
          coordinates: m.coordinates as [number, number],
          stem: powerba
            ? 6 + 22 * Math.pow(Math.abs(m.value) / Math.max(...markers.map((x) => Math.abs(x.value)), 1), 0.4)
            : 0,
        }))} />
        <GlobeTooltip
          valueLabel="Revenue"
          markerValueLabel="Revenue"
          formatValue={compact}
          getFeatureName={(f: any) => featureName(d, f)}
          getFeatureValue={(f: any) => vals[featureCode(f)]}
        />
        <GlobeViewToggle position="top-left"
          className={globeW < 95 ? "top-1 left-1 origin-top-left scale-[.40]" : globeW < 115 ? "top-1 left-1 origin-top-left scale-[.48]" : globeW < 135 ? "top-1 left-1 origin-top-left scale-[.56]" : globeW < 190 ? "top-1 left-1 origin-top-left scale-[.62]" : small ? "top-1 left-1 origin-top-left scale-[.78]" : undefined} />
        <GlobeZoomControls position="top-right" showReset={globeW >= 170}
          className={globeW < 95 ? "top-1 right-1 origin-top-right scale-[.40]" : globeW < 115 ? "top-1 right-1 origin-top-right scale-[.48]" : globeW < 135 ? "top-1 right-1 origin-top-right scale-[.56]" : globeW < 190 ? "top-1 right-1 origin-top-right scale-[.62]" : small ? "top-1 right-1 origin-top-right scale-[.78]" : undefined} />
        <GlobeFacingPanel
          compact={small}
          layout={chrome}
          entries={markers.map((m) => ({
            key: m.code, label: m.label,
            coordinates: m.coordinates, value: m.value,
          }))}
          format={compact}
        />
      </GlobeChart>
      {!small && (powerba ? (
        <div style={{
          position: "absolute", left: 10, bottom: 8, zIndex: 6, pointerEvents: "none",
          display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, maxWidth: chrome.legendMaxWidth, minWidth: 0, overflowWrap: "anywhere", boxSizing: "border-box",
          fontSize: 10, fontWeight: 600, color: "var(--chart-label)",
          background: "color-mix(in oklch, var(--background) 82%, transparent)",
          borderRadius: 8, padding: "6px 8px", lineHeight: 1.35,
        }}>
          <span>0</span>
          <span style={{
            width: 56, height: 8, borderRadius: 2, flex: "none",
            background: "linear-gradient(90deg,rgba(17,141,255,.25),rgba(17,141,255,1))",
          }} />
          <span>{compact(Math.max(...Object.values(vals).map(Math.abs), 0))} revenue · darker = more</span>
        </div>
      ) : (
        <QuantileLegend buckets={buckets} maxWidth={chrome.legendMaxWidth} />
      ))}
      </div>
      {small && (powerba ? (
        <div style={{
          flex: "none", display: "flex", flexWrap: "wrap", alignItems: "center", gap: "2px 6px",
          padding: "4px 10px 6px", fontSize: 9.5, fontWeight: 600, boxSizing: "border-box",
          color: "var(--chart-label)", lineHeight: 1.35, maxWidth: "100%",
        }}>
          <span>0</span>
          <span style={{
            width: 44, minWidth: 24, height: 7, borderRadius: 2, flex: "0 1 44px",
            background: "linear-gradient(90deg,rgba(17,141,255,.25),rgba(17,141,255,1))",
          }} />
          <span>{compact(Math.max(...Object.values(vals).map(Math.abs), 0))} revenue · darker = more</span>
        </div>
      ) : (
        <QuantileLegend buckets={buckets} inline />
      ))}
    </div>
  );
}

export const GROUP_C: Record<string, (d: Data, design: string) => React.ReactNode> = {
  boxplot: renderBoxplot,
  waterfall: renderWaterfall,
  heatmap: (d, design) => isReal(d)
    ? <HeatmapReal d={d} design={design} /> : <HeatmapView d={d} design={design} />,
  gantt: (d, design) => isReal(d)
    ? <GanttReal d={d} design={design} /> : <GanttView d={d} design={design} />,
  choropleth: (d, design) => isReal(d)
    ? <ChoroplethReal d={d} design={design} /> : <ChoroplethView d={d} design={design} />,
  globebklit: (d, design) => isReal(d)
    ? <GlobeReal d={d} design={design} variant="bklit" />
    : <GlobeView d={d} design={design} variant="bklit" />,
  // 'globe' is the PowerBA globe (orange pins, facing panel), not a
  // second copy of the Bklit globe: Designs showed two identical
  // tall cards while both ids rendered the same component.
  globe: (d, design) => isReal(d)
    ? <GlobeReal d={d} design={design} variant="powerba" />
    : <GlobeView d={d} design={design} variant="powerba" />,
};
