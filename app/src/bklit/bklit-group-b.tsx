/* Group B design variants on the ORIGINAL bklit registry source
   (bklit-src/charts/, MIT, https://bklit.com). Each design string maps to
   real props of the upstream components; approximations are noted inline
   where upstream has no prop for the effect. */
import React, { useEffect, useId, useRef, useState } from "react";
import { compactValue } from "../lib/displayValue";
import { bottomLegendCols, bottomLegendLayout, legendRowLayout, squareLegendLayout } from "../lib/chartLayout";
import { PieChart } from "./bklit-src/charts/pie-chart";
import { PieSlice } from "./bklit-src/charts/pie-slice";
import { RingChart } from "./bklit-src/charts/ring-chart";
import { Ring } from "./bklit-src/charts/ring";
import { RingCenter } from "./bklit-src/charts/ring-center";
import { RadialChart } from "./bklit-src/charts/radial-chart";
import { RadialAxis } from "./bklit-src/charts/radial-axis";
import { RadialBar } from "./bklit-src/charts/radial-bar";
import { RadialDotBar } from "./bklit-src/charts/radial-dot-bar";
import { RadialLine } from "./bklit-src/charts/radial-line";
import { RadialCenter } from "./bklit-src/charts/radial-center";
import { RadialLegend } from "./bklit-src/charts/radial-legend";
import { RadarChart } from "./bklit-src/charts/radar-chart";
import { RadarGrid } from "./bklit-src/charts/radar-grid";
import { RadarAxis } from "./bklit-src/charts/radar-axis";
import { RadarLabels } from "./bklit-src/charts/radar-labels";
import { RadarArea } from "./bklit-src/charts/radar-area";
import { FunnelChart } from "./bklit-src/charts/funnel-chart";
import { Gauge } from "./bklit-src/charts/gauge";
import { SunburstChart } from "./bklit-src/charts/sunburst-chart";
import { SunburstSegment } from "./bklit-src/charts/sunburst-segment";
import { SunburstCenter } from "./bklit-src/charts/sunburst-center";
import { SunburstLabels } from "./bklit-src/charts/sunburst-labels";
import { arcPath as sunArcPath, buildArcs, transitionGeometry } from "./bklit-src/charts/sunburst";
import { useSunburstHover, useSunburstStable } from "./bklit-src/charts/sunburst-context";
import { SankeyChart, SankeyLink, SankeyNode, SankeyTooltip } from "./bklit-src/charts/sankey";
import { useSankeyLayout } from "./bklit-src/charts/sankey/sankey-context";
import { ChartStatFlow } from "./bklit-src/charts/chart-stat-flow";
import { Legend } from "./bklit-src/charts/legend/legend";
import { LegendItem } from "./bklit-src/charts/legend/legend-item";
import { LegendMarker } from "./bklit-src/charts/legend/legend-marker";
import { LegendLabel } from "./bklit-src/charts/legend/legend-label";
import { LegendValue } from "./bklit-src/charts/legend/legend-value";
import { LegendProgress } from "./bklit-src/charts/legend/legend-progress";
import { PatternPreset } from "./bklit-src/charts/pattern-preset";
import { usePieHover, usePieStable } from "./bklit-src/charts/pie-context";
import { arcPath } from "./bklit-src/charts/arc-path";

export interface Data {
  months: [string, number, number][];
  cats: [string, number][];
  dests: [string, number][];
  destNames?: Record<string, string>;
  /** Real measure names behind the values (PowerBIN visual data). */
  series?: string[];
  /** Series are legend-field values: legend items cross-filter. */
  legendSeries?: boolean;
  formatValue?: (series: number, value: number) => string;
  /** Real visual rows: every category, values aligned with `series`. */
  rows?: { label: string; values: number[]; sourceIndex?: number }[];
  /** Grand total per series from the engine (grouping dropped);
   * null/absent = grouped-row sum. */
  totals?: (number | null)[];
  /** Ratio/average/distinct measure: slices must not sum into a centre total. */
  nonAdditive?: boolean;
  /** Ratio/average measure: no share-of-total in the legend. */
  shareOmitted?: boolean;
  /** True when rows/series are the visual's real data (editor/view). */
  realData?: true;
  /** Selected category indices: outline follows the datum shape. */
  selectedIndices?: number[];
  __uid?: number;
}

const PAL = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];
const HEX = ["#e76f51", "#2a9d8f", "#264653", "#e9c46a", "#f4a261"];
const col = (i: number) => PAL[i % PAL.length];
/** Beyond the 5 theme vars: same hue, darkened per cycle. */
const colCycle = (i: number) =>
  i < PAL.length ? PAL[i] : `color-mix(in oklch, ${PAL[i % PAL.length]} ${Math.max(45, 100 - 18 * Math.floor(i / PAL.length))}%, black)`;
const compact = compactValue;
const trunc = (s: string, n = 16) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const sorted = (rows: [string, number][]) => [...rows].filter((r) => r[1] > 0).sort((a, b) => b[1] - a[1]);
/** Top n rows, remainder folded into "Other" so shares still sum to the total. */
function topN(rows: [string, number][], n: number): [string, number][] {
  const s = sorted(rows);
  if (s.length <= n) return s;
  const rest = s.slice(n).reduce((a, r) => a + r[1], 0);
  return [...s.slice(0, n), ["Other", rest]];
}
const destLabel = (d: Data, code: string) => d.destNames?.[code] ?? code;

/* Month keys arrive as e.g. "2023-01" / "2023-01-01" / "Jan 2023": render
   "Jan" or "Jan 23", never a truncated year. */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function monthLabel(s: string, withYear = false): string {
  const iso = s.match(/(\d{4})[-/](\d{1,2})/);
  const named = s.match(/([A-Za-z]{3,})\.?\s*(\d{4})?/);
  let mon: string | undefined, year: string | undefined;
  if (iso) { mon = MONTHS[Number(iso[2]) - 1]; year = iso[1]; }
  else if (named) {
    mon = MONTHS.find((m) => named[1].toLowerCase().startsWith(m.toLowerCase()));
    year = named[2];
  }
  if (!mon) return trunc(s, 7);
  return withYear && year ? `${mon} ${year.slice(2)}` : mon;
}
/** Sum the month series into at most `n` consecutive buckets (radar axes). */
function bucketMonths(months: Data["months"], n: number): Data["months"] {
  if (months.length <= n) return months;
  const per = Math.ceil(months.length / n);
  const out: Data["months"] = [];
  for (let i = 0; i < months.length; i += per) {
    const chunk = months.slice(i, i + per);
    out.push([chunk[0][0], chunk.reduce((a, m) => a + m[1], 0), chunk.reduce((a, m) => a + m[2], 0)]);
  }
  return out;
}

/* Measure the parent so square charts get an exact pixel `size`
   (innerRadius / strokeWidth / margins then scale with the card). */
function Measure({ children }: { children: (w: number, h: number) => React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<[number, number]>([0, 0]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox([el.clientWidth, el.clientHeight]));
    ro.observe(el);
    setBox([el.clientWidth, el.clientHeight]);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} style={{ width: "100%", height: "100%", minWidth: 0, minHeight: 0, overflow: "hidden" }}>
      {box[0] > 24 && box[1] > 24 ? children(box[0], box[1]) : null}
    </div>
  );
}

/* Square chart + legend. Wide card: legend at the side, its width reserved
 * BEFORE sizing the chart so rows are never clipped. Narrow card
 * (measured width < 480): legend moves below the chart and wraps, the
 * chart shrinks to the remaining height. */
type LegendLayout = "side" | "bottom" | "bottom1" | "compact" | "dense" | "micro";
function SquareLegend({ legend, legendCount, legendLabels, onMouseLeave, children }: {
  legend?: React.ReactNode | ((layout: LegendLayout) => React.ReactNode);
  legendCount?: number;
  /** Category names: long ones take a one-column bottom legend and a
   * wider side column instead of truncating beside value + share. */
  legendLabels?: string[];
  /** Leaving chart + legend as one unit clears the shared hover. */
  onMouseLeave?: () => void;
  children: (size: number) => React.ReactNode;
}) {
  return (
    <Measure>
      {(w, h) => {
        /* Viewer-width cards (<380) take the bottom legend too: the
           side column reserved 172px, collapsed the donut to ~60px
           on a 240px card and truncated every legend label to
           "Categ…" beside its value + share on a 338px card. The
           two-column bottom rows keep label + value + share whole. */
        if (legend && w < 380) {
          /* Bottom legend grid (SideLegend): two columns, or one when
             category names are long ("Bever… / Snack…" beside value
             + share on the viewer card). bottomLegendLayout is the
             same geometry hoverIndexAt hit-tests against. */
          const cols = legendLabels ? bottomLegendCols(legendLabels) : 2;
          const { size, legendHeight: legendH } = bottomLegendLayout(w, h, legendCount ?? 6, cols);
          return (
            <div onMouseLeave={onMouseLeave} style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 6, width: "100%", height: "100%" }}>
              <div style={{ width: size, height: size, flexShrink: 0 }}>{children(size)}</div>
              <div style={{ width: "100%", maxHeight: legendH, overflowY: "auto", flexShrink: 0 }}>
                {typeof legend === "function" ? legend(cols === 1 ? "bottom1" : "bottom") : legend}
              </div>
            </div>
          );
        }
        /* The legend takes the width the height-bound square does not
         * use (squareLegendLayout): a fixed narrow column squeezed
         * compact labels against their value/share on wide cards. */
        /* Many categories: reserve a wider legend column so compact rows
         * keep the category name whole beside value + share instead of
         * truncating it to two letters; the square shrinks, the centre
         * hole floor keeps the total readable. */
        const longest = Math.max(0, ...(legendLabels ?? []).map((l) => l.length));
        const reserve = Math.min(260, Math.max((legendCount ?? 0) >= 6 ? 172 : 136, longest * 6.2 + 128));
        const { size, legendWidth: legendW } = squareLegendLayout(w, h, Boolean(legend), reserve);
        return (
          <div onMouseLeave={onMouseLeave} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, width: "100%", height: "100%" }}>
            <div style={{ width: size, height: size, flexShrink: 0 }}>{children(size)}</div>
            {legend ? (
              <div style={{ width: legendW, flexShrink: 0, minWidth: 0, maxHeight: "100%", overflowY: "auto", scrollbarGutter: "stable" }}>
                {/* Row density from real row heights (legendRowLayout):
                    two-line ~38px, compact ~22px, dense ~16px, so the
                    last row is never half-cut under the card edge and
                    the scrollbar never overlays the value/share. */}
                {typeof legend === "function"
                  ? legend(legendRowLayout(legendCount ?? 0, h))
                  : legend}
              </div>
            ) : null}
          </div>
        );
      }}
    </Measure>
  );
}

function SideLegend({ items, progress, hoveredIndex, onHoverChange, format, layout = "side" }: {
  items: { label: string; value: number; maxValue: number; color: string; sourceIndex?: number }[];
  progress?: boolean;
  hoveredIndex?: number | null;
  onHoverChange?: (index: number | null) => void;
  format?: (value: number) => string;
  layout?: LegendLayout;
}) {
  const bottom = layout === "bottom" || layout === "bottom1";
  const micro = layout === "micro";
  /* Bottom band with many entries densifies like the side column,
     or its two-column rows overflow the reserved band. */
  const dense = layout === "dense" || (bottom && items.length > 6);
  const compactRow = bottom || layout === "compact" || dense || micro;
  return (
    <Legend items={items as any} hoveredIndex={hoveredIndex} onHoverChange={onHoverChange}
      className={layout === "bottom1" ? "!grid !grid-cols-1 !gap-y-0" : bottom ? "!grid !grid-cols-2 gap-x-2 !gap-y-0" : micro ? "!gap-0" : "!gap-0.5"}>
      <LegendItem className={`${micro || dense ? "!px-1 !py-0" : "!px-1.5 !py-0.5"}${bottom ? " min-w-0" : ""}`}>
        {/* One compact line per row: marker + label + value + share. */}
        {compactRow ? (
          <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
            <LegendMarker className={micro ? "h-2 w-2 shrink-0" : "h-2.5 w-2.5 shrink-0"} />
            <LegendLabel className={micro ? "min-w-0 flex-1 truncate text-[10px] font-medium leading-3" : dense ? "min-w-0 flex-1 truncate text-[11px] font-medium leading-4" : "min-w-0 flex-1 truncate text-xs font-medium"} />
            <LegendValue className={micro ? "shrink-0 text-[9px] tabular-nums leading-3" : dense ? "shrink-0 text-[10px] tabular-nums leading-4" : "shrink-0 text-[11px] tabular-nums"} formatValue={format ?? compact} showPercentage
              formatPercentage={(pct: number) => pct !== 0 && Math.abs(pct) < 0.05 ? `${pct < 0 ? "-" : ""}<0.1%` : `${pct.toFixed(1)}%`} />
          </div>
        ) : (
          /* Side legend is narrow by design: label on its own line,
             value + share below it, nothing truncates. */
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
              <LegendMarker className="h-2.5 w-2.5 shrink-0" />
              <LegendLabel className="min-w-0 flex-1 truncate text-xs font-medium" />
            </div>
            <div style={{ paddingLeft: 16 }}>
              <LegendValue className="shrink-0 text-[11px] tabular-nums" formatValue={format ?? compact} showPercentage
                formatPercentage={(pct: number) => pct !== 0 && Math.abs(pct) < 0.05 ? `${pct < 0 ? "-" : ""}<0.1%` : `${pct.toFixed(1)}%`} />
            </div>
          </div>
        )}
        {progress && !bottom ? <LegendProgress height="h-0.5" /> : null}
      </LegendItem>
    </Legend>
  );
}

/* ------------------------------------------------------------------ Pie */
/** Selected slices pop + outline following the slice arc itself (scaled
 * about the centre so the copy covers the original), never a box. The
 * hovered slice already pops via upstream translate+glow, so its overlay
 * hides while hovered and returns on leave. */
function PieSelection({ selected }: { selected: number[] }) {
  const { arcs, innerRadius, outerRadius, cornerRadius, padAngle, getColor, getFill } = usePieStable();
  const { hoveredIndex } = usePieHover();
  /* Rendered as a PieChart child: already inside the centre-translated <g>. */
  return (
    <g aria-hidden="true" pointerEvents="none">
        {selected.map((idx) => {
          const arc = arcs[idx];
          if (!arc || hoveredIndex === idx) return null;
          const d = arcPath(innerRadius, outerRadius, arc.startAngle, arc.endAngle, cornerRadius, padAngle);
          if (!d) return null;
          const mid = (arc.startAngle + arc.endAngle) / 2;
          const pop = 7;
          return (
            <path key={idx} d={d}
              transform={`translate(${Math.sin(mid) * pop} ${-Math.cos(mid) * pop}) scale(1.015)`}
              fill={getFill(idx)} stroke="var(--foreground,#09090b)" strokeWidth={2}
              style={{ filter: `drop-shadow(0 0 6px ${getColor(idx)})` }} />
          );
        })}
    </g>
  );
}

function Pie({ d, design }: { d: Data; design: string }) {
  const [hover, setHover] = useState<number | null>(null);
  /* Real data: every category (no top-6 / Other fold). Negative and
   * zero categories used to vanish from slice AND legend while the
   * SVG fallback drew them (by magnitude, signed legend) — editor
   * and viewer disagreed on the category list. Geometry uses the
   * magnitude like the fallback; legend/centre keep the signed raw
   * value, and a zero category keeps its legend row with no slice. */
  const realRows: [string, number, number?][] | null = d.realData && d.rows?.length
    ? d.rows.map((r) => [r.label, r.values[0] ?? 0, r.sourceIndex] as [string, number, number?])
    : null;
  // Largest magnitude first, exactly like hoverPoints/renderAnimated
  // share order: unsorted island slices made an angle click
  // cross-filter whichever category owned that angle in sorted order.
  const rows = realRows
    ? [...realRows].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    : topN(d.cats, 6);
  const magTotal = rows.reduce((a, r) => a + Math.abs(r[1]), 0);
  const signedTotal = rows.reduce((a, r) => a + r[1], 0);
  const data = rows.map(([label, value, sourceIndex], i) => ({
    label: label.trim() || "(Blank)",
    value: Math.abs(value),
    rawValue: value,
    sourceIndex,
    color: label === "Other" && !realRows ? "#94a3b8" : colCycle(i),
  }));
  /* Selection indices address the full category list; remap by
   * sourceIndex (duplicate labels selected the first namesake). */
  const selSlices = (d.selectedIndices ?? [])
    .map((idx) => {
      const bySource = data.findIndex((x) => x.sourceIndex === idx);
      if (bySource >= 0) return bySource;
      const label = d.realData && d.rows?.length ? d.rows[idx]?.label : d.cats[idx]?.[0];
      return data.findIndex((x) => x.label === (label?.trim() || "(Blank)"));
    })
    .filter((i) => i >= 0);
  const patterns = ["diagonal-up", "grid-dotted", "horizontal", "diagonal-down", "vertical", "grid"];
  const fmt = (v: number) => {
    const full = d.formatValue ? d.formatValue(0, v) : compact(v);
    return full.length > 9 ? (full.startsWith("$") ? "$" : "") + compact(v) : full;
  };
  const showLegend = Boolean(realRows) || design === "Labels";
  /* Legend share: signed value over the drawn magnitude total; the
   * engine grand total only when positive with no negative slice
   * (distinct-count). A negative/tiny grand total divided shares to
   * thousands of percent. */
  const grand = realRows ? d.totals?.[0] : null;
  const shareTotal = d.shareOmitted ? 0
    : grand != null && grand > 0 && !rows.some((r) => r[1] < 0)
      ? grand
      : magTotal;
  const legend = showLegend
    ? (layout: LegendLayout) => (
        <SideLegend layout={layout}
          items={data.map((x) => ({ ...x, value: x.rawValue, maxValue: shareTotal }))}
          hoveredIndex={hover} onHoverChange={setHover} format={fmt} />
      )
    : undefined;
  /* Pie stays pie, donut stays donut: real data used to open a hole
   * in every design, so a pieChart visual and a donutChart visual
   * rendered identically in editor and viewer. Only the Donut
   * design gets the centre hole + counting centre; the solid pie
   * reads its slices from the legend labels beside it. */
  const hole = design === "Donut" ? 0.30 : 0;
  /* Centre: signed total at rest (engine grand total when known),
   * signed slice on hover — geometry values are magnitudes, so the
   * raw value is mapped back here. */
  // Non-additive with no engine total: no centre total exists to
  // count (summing YoY slices read +25% for a +12.5% measure).
  const centreRest = realRows ? grand ?? (d.nonAdditive ? Number.NaN : signedTotal) : signedTotal;
  const centreValue = hover !== null && data[hover] ? data[hover].rawValue : centreRest;
  const centreLabel = hover !== null && data[hover] ? data[hover].label : d.series?.[0] || "Total";
  // A single slice / tiny slices: padAngle notched the full ring and
  // ate slices under ~0.2% whole.
  const drawn = data.filter((x) => x.value > 0).length;
  const minShare = magTotal > 0 ? Math.min(...data.filter((x) => x.value > 0).map((x) => x.value / magTotal), 1) : 1;
  const pad = drawn <= 1 ? 0 : design === "Exploded" ? 0.045 : Math.min(0.012, minShare * Math.PI);
  return (
    <SquareLegend legend={legend} legendCount={data.length} legendLabels={data.map((x) => x.label)} onMouseLeave={() => setHover(null)}>
      {(size) => (
        <div style={{ position: "relative", width: size, height: size, ...(design === "Glow" ? { filter: "drop-shadow(0 0 14px color-mix(in oklch, var(--chart-1) 55%, transparent))" } : {}) }}>
          {magTotal <= 0 ? (
            /* All zero/blank: equal coloured slices fabricated shares;
               one grey ring/pie with the centre total, like the SVG. */
            <svg width={size} height={size} role="img" aria-label={`${d.series?.[0] || "Total"}: ${fmt(0)}`}>
              <circle cx={size / 2} cy={size / 2} r={size / 2 - 10} fill={hole > 0 ? "none" : "#d4d4d8"}
                stroke="#d4d4d8" strokeWidth={hole > 0 ? Math.max(10, size * (0.5 - hole)) : 0} />
            </svg>
          ) : (
          <PieChart
            data={data as any}
            size={size}
            /* Centre hole floor: on a short card the legend shrinks the
               square and a proportional hole left no room for the
               centre total (it vanished). Keep >=38px radius when the
               square can spare it. */
            innerRadius={hole > 0 ? Math.max(size * hole, Math.min(38, size * 0.38)) : 0}
            /* Exploded: upstream has no static explode offset; a wide padAngle
               + corner radius separates every slice, hover translate pops it. */
            padAngle={pad}
            cornerRadius={drawn <= 1 ? 0 : design === "Exploded" ? 6 : 4}
            hoverOffset={design === "Exploded" ? 14 : 9}
            hoveredIndex={hover}
            onHoverChange={setHover}
          >
            {design === "Pattern"
              ? data.map((x, i) => (
                  <PatternPreset key={x.label + i} id={`gb-pie-${d.__uid ?? 0}-${i}`} preset={patterns[i % patterns.length] as any} color={x.color} tileBackground={`color-mix(in oklch, ${x.color} 28%, transparent)`} />
                ))
              : null}
            {data.map((x, i) => (
              <PieSlice
                key={x.label + i}
                index={i}
                showGlow={design === "Glow" || Boolean(realRows)}
                hoverEffect="translate"
                {...(design === "Pattern" ? { fill: `url(#gb-pie-${d.__uid ?? 0}-${i})` } : {})}
              />
            ))}
            {selSlices.length ? <PieSelection selected={selSlices} /> : null}
          </PieChart>
          )}
          {hole > 0 ? (
            <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
              {/* containerType: the centre cqw font sizes need a real
                  container, else cqw resolves against the viewport and
                  the total/label overlap the ring on a small card. */}
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", width: Math.max(40, size * hole * 2 - 12), containerType: "inline-size" }}>
                {Number.isFinite(centreValue) ? <ChartStatFlow value={centreValue} label={centreLabel}
                  formatValue={d.formatValue ? fmt : undefined}
                  formatOptions={{ notation: "compact", maximumFractionDigits: 1 } as any}
                  valueClassName="font-bold tabular-nums leading-none text-[clamp(0.7rem,20cqw,1.6rem)]"
                  labelClassName="max-w-full truncate leading-tight text-[clamp(0.55rem,8cqw,0.75rem)]" />
                : <><span className="font-bold tabular-nums leading-none text-[clamp(0.7rem,20cqw,1.6rem)]">—</span><span className="max-w-full truncate leading-tight text-[clamp(0.55rem,8cqw,0.75rem)]">{centreLabel}</span></>}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </SquareLegend>
  );
}

/* ----------------------------------------------------------------- Ring */
function RingView({ d, design }: { d: Data; design: string }) {
  const [hover, setHover] = useState<number | null>(null);
  /* Real data: a ring per category (stroke shrinks to fit, see below);
   * catalog keeps the top-4 composition. */
  // Negative/zero categories keep their ring + legend row (a YoY
  // ring dropped every declining category); geometry uses the
  // magnitude like the pie/SVG, legend and centre keep the sign.
  const realRows: [string, number, number?][] | null = d.realData && d.rows?.length
    ? d.rows.map((r) => [r.label, r.values[0] ?? 0, r.sourceIndex] as [string, number, number?])
    : null;
  const rows = realRows ? [...realRows].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])) : topN(d.cats, 4);
  const max = Math.max(...rows.map((r) => Math.abs(r[1])), 1);
  const magTotal = rows.reduce((a, r) => a + Math.abs(r[1]), 0);
  const grand = realRows ? d.totals?.[0] : null;
  const shareTotal = d.shareOmitted ? 0
    : grand != null && grand > 0 && !rows.some((r) => r[1] < 0) ? grand : magTotal;
  const data = rows.map(([label, value, sourceIndex], i) => ({
    label: label.trim() || "(Blank)", value: Math.abs(value), rawValue: value, maxValue: max, sourceIndex, color: label === "Other" && !realRows ? "#94a3b8" : colCycle(i),
  }));
  const wanted = design === "Thin" ? 6 : design === "Thick" ? 22 : 14;
  const fmt = (v: number) => {
    const full = d.formatValue ? d.formatValue(0, v) : compact(v);
    return full.length > 9 ? (full.startsWith("$") ? "$" : "") + compact(v) : full;
  };
  return (
    <SquareLegend legendCount={data.length} legendLabels={data.map((x) => x.label)} onMouseLeave={() => setHover(null)} legend={(layout) => (
      <SideLegend layout={layout} progress items={data.map((x) => ({ ...x, value: x.rawValue, maxValue: shareTotal }))}
        hoveredIndex={hover} onHoverChange={setHover} format={fmt} />
    )}>
      {(size) => {
        /* Rings grow outward from baseInnerRadius: solve it so the outermost
           ring lands inside the square (padding 10) at any stroke width and
           any ring count — many real categories get thin rings + a smaller
           centre hole instead of overflowing the card. */
        const outer = size / 2 - 10;
        const gap = data.length > 8 ? 2 : design === "Thick" ? 4 : 5;
        const hole = Math.max(26, size * (data.length > 8 ? 0.15 : 0.2));
        const stroke = Math.max(2, Math.min(wanted, (outer - hole - (data.length - 1) * gap) / Math.max(data.length, 1)));
        const baseInner = Math.max(hole, outer - data.length * (stroke + gap) + gap);
        return (
          <div style={design === "Glow" ? { filter: "drop-shadow(0 0 12px color-mix(in oklch, var(--chart-2) 50%, transparent))" } : undefined}>
            <RingChart data={data as any} size={size} strokeWidth={stroke} ringGap={gap} baseInnerRadius={baseInner} padding={10}
              hoveredIndex={hover} onHoverChange={setHover}>
              {data.map((x, i) => (
                <Ring
                  key={x.label + i}
                  index={i}
                  lineCap={design === "Square" ? "butt" : "round"}
                  showGlow={design === "Glow" || Boolean(realRows)}
                />
              ))}
              {/* RingCenter counts the total at rest and the hovered ring's
                  value + label on hover (NumberFlow). */}
              <RingCenter defaultLabel={d.series?.[0] || "Total"} totalValue={realRows ? grand ?? (d.nonAdditive ? Number.NaN : rows.reduce((a, r) => a + r[1], 0)) : undefined} formatValue={d.formatValue ? fmt : undefined} formatOptions={{ notation: "compact", maximumFractionDigits: 1 } as any} valueClassName="font-bold tabular-nums leading-none text-[clamp(0.7rem,20cqw,1.6rem)]" labelClassName="max-w-full truncate leading-tight text-[clamp(0.55rem,8cqw,0.75rem)]" />
            </RingChart>
          </div>
        );
      }}
    </SquareLegend>
  );
}

/* --------------------------------------------------------------- Radial */
function Radial({ d, design }: { d: Data; design: string }) {
  const real = d.realData && d.rows?.length ? d.rows : null;
  const seriesCount = real
    ? Math.max(1, d.series?.length ?? 0, ...real.map((r) => r.values.length))
    : 2;
  /* Real data: every category is a bin, every series stacks in it.
   * Catalog: last 12 months only, short "Jan" labels (42 bins around the
   * circle made the axis labels collide). */
  const data: Record<string, unknown>[] = real
    ? real.map((r) => {
        const row: Record<string, unknown> = { month: trunc(r.label, 10) };
        for (let j = 0; j < seriesCount; j++) row[`s${j}`] = r.values[j] ?? 0;
        return row;
      })
    : d.months.slice(-12).map(([m, rev, inv]) => ({ month: monthLabel(m), s0: rev, s1: inv }));
  const series = Array.from({ length: seriesCount }, (_, j) => ({
    dataKey: `s${j}`,
    label: d.series?.[j] || (j === 0 ? "Revenue" : j === 1 ? "Invoice" : `Series ${j + 1}`),
    color: real ? colCycle(j) : j === 1 ? "var(--chart-3)" : colCycle(j),
  }));
  const val = (row: Record<string, unknown>, j: number) => Number(row[`s${j}`]) || 0;
  const maxStack = Math.max(...data.map((x) => series.reduce((a, _, j) => a + val(x, j), 0)), 1);
  const maxSingle = Math.max(...data.flatMap((x) => series.map((_, j) => val(x, j))), 1);
  return (
    <Measure>
      {(w, h) => (
        <div style={{ display: "flex", justifyContent: "center", alignItems: "center", width: "100%", height: "100%" }}>
          <div style={{
            /* Reserve ~28px under the square for RadialLegend. */
            width: Math.min(w, h - 28), flexShrink: 0,
            ...(design === "Glow" ? { filter: "drop-shadow(0 0 12px color-mix(in oklch, var(--chart-1) 55%, transparent))" } : {}),
          }}>
            <RadialChart
              data={data as any}
              xDataKey="month"
              series={series as any}
              angleType="band"
              maxValue={design === "Lines" ? maxSingle : maxStack}
              maxWidth={Math.min(w, h - 28)}
              layout={{ bandOuter: 0.7, axisLabel: 0.84 } as any}
            >
              <RadialAxis labelOrientation="horizontal" />
              {design === "Dots" ? <RadialDotBar rows={12} /> : null}
              {design === "Bars" || design === "Glow" ? <RadialBar cornerRadius={3} stackGap={1} /> : null}
              {design === "Lines"
                ? series.map((s, j) => (
                    <RadialLine key={s.dataKey} dataKey={s.dataKey} stroke={s.color}
                      strokeWidth={j === 0 ? 2.5 : 2} maxValue={Math.max(...data.map((x) => val(x, j)), 1)} />
                  ))
                : !real && data.some((x) => val(x, 1)) ? (
                    /* Catalog composition: invoice line over the revenue bars.
                     * Real multi-series already stacks every series as bars. */
                    <RadialLine dataKey="s1" stroke="var(--chart-3)" strokeWidth={2}
                      maxValue={Math.max(...data.map((x) => val(x, 1)), 1)} />
                  ) : null}
              {/* Centre counts the grand total at rest, the hovered bin's
                  sum + label while scrubbing (NumberFlow). */}
              <RadialCenter defaultLabel={d.series?.[0] || "Total"} formatOptions={{ notation: "compact", maximumFractionDigits: 1 } as any} />
              <RadialLegend formatValue={(v: number) => d.formatValue ? d.formatValue(0, v) : compact(v)} />
            </RadialChart>
          </div>
        </div>
      )}
    </Measure>
  );
}

/* ---------------------------------------------------------------- Radar */
function Radar({ d, design }: { d: Data; design: string }) {
  /* 8 axes max: the full 42-month series is summed into 8 consecutive
     buckets labelled by their first month ("Jan 23"). */
  const buckets = bucketMonths(d.months, 8);
  const metrics = buckets.map(([m], i) => ({ key: `b${i}`, label: monthLabel(m, true) }));
  const maxRev = Math.max(...buckets.map((m) => m[1]), 1);
  const maxInv = Math.max(...buckets.map((m) => m[2]), 1);
  const data = [
    { label: d.series?.[0] || "Revenue", color: "var(--chart-1)", values: Object.fromEntries(buckets.map(([, r], i) => [`b${i}`, Math.sqrt(r / maxRev) * 96])) },
    { label: d.series?.[1] || "Invoice", color: "var(--chart-3)", values: Object.fromEntries(buckets.map(([, , v], i) => [`b${i}`, Math.sqrt(v / maxInv) * 96])) },
  ];
  /* RadarArea has no fillOpacity prop (fill is fixed at 0.15); Outline/Dots
     lower the polygon fill via a scoped style on the area paths only. */
  const cls = design === "Outline" ? "gb-radar-outline" : design === "Dots" ? "gb-radar-dots" : "";
  return (
    <SquareLegend>
      {(size) => (
        <div className={cls} style={design === "Glow" ? { filter: "drop-shadow(0 0 12px color-mix(in oklch, var(--chart-1) 55%, transparent))" } : undefined}>
          {cls ? (
            <style>{`.${cls} svg path{fill-opacity:${design === "Outline" ? 0 : 0.04} !important}`}</style>
          ) : null}
          <RadarChart data={data as any} metrics={metrics as any} size={size} levels={4} margin={38}>
            <RadarGrid showLabels={false} />
            <RadarAxis />
            <RadarLabels offset={7} fontSize={10} />
            {data.map((x, i) => (
              <RadarArea
                key={x.label}
                index={i}
                showPoints={design === "Dots" || design === "Glow"}
                showStroke
                showGlow={design === "Glow"}
              />
            ))}
          </RadarChart>
        </div>
      )}
    </SquareLegend>
  );
}

/* --------------------------------------------------------------- Funnel */
function Funnel({ d, design }: { d: Data; design: string }) {
  const [hover, setHover] = useState<number | null>(null);
  /* Real data: every category as a stage, descending (funnel semantics).
   * Catalog: max 5 stages so each segment is tall enough for its label.
   * No aggregated "Other" stage either way: its sum can exceed the first
   * stage and rendered as e.g. 485%. */
  const real = d.realData && d.rows?.length ? d.rows : null;
  const rows: [string, number, number?][] = real
    ? real.map((r) => [r.label, r.values[0] ?? 0, r.sourceIndex] as [string, number, number?]).filter((r) => r[1] > 0).sort((a, b) => b[1] - a[1])
    : sorted(d.cats).slice(0, 5);
  const total = rows.reduce((a, r) => a + r[1], 0) || 1;
  const fmt = (v: number) => {
    const full = d.formatValue ? d.formatValue(0, v) : compact(v);
    return full.length > 9 ? (full.startsWith("$") ? "$" : "") + compact(v) : full;
  };
  const data = rows.map(([label, value], i) => ({
    label: trunc(label.replace(/^category\s*/i, "Cat "), real ? 18 : 12),
    value,
    displayValue: fmt(value),
    color: label === "Other" && !real ? "#94a3b8" : colCycle(i),
    /* Outline: upstream has no stroke-only mode; a near-transparent gradient
       fill over the halo layers reads as an outlined segment. */
    ...(design === "Outline"
      ? { gradient: [
          { offset: "0%", color: `color-mix(in oklch, ${label === "Other" && !real ? "#94a3b8" : colCycle(i)} 16%, transparent)` },
          { offset: "100%", color: `color-mix(in oklch, ${label === "Other" && !real ? "#94a3b8" : colCycle(i)} 16%, transparent)` },
        ] }
      : {}),
  }));
  const chart = (
    <FunnelChart
      data={data as any}
      orientation="vertical"
      edges={design === "Rounded" ? "curved" : "straight"}
      layers={1}
      gap={design === "Trapezoid" ? 0 : 6}
      showPercentage
      /* Real data: value line always on (formatted). Catalog keeps
       * label + % only, which fits the narrow bottom segments. */
      showValues={Boolean(real)}
      showLabels
      formatValue={fmt}
      hoveredIndex={hover}
      onHoverChange={setHover}
      labelLayout="grouped"
      labelOrientation="horizontal"
      labelAlign="center"
      style={{ height: "100%", aspectRatio: "auto" } as any}
    />
  );
  if (!real) {
    return <div style={{ width: "100%", height: "100%", padding: "4px 10px", boxSizing: "border-box" }}>{chart}</div>;
  }
  /* Legend (label + value + %) synced both ways with segment hover:
   * side on wide cards, wrapped below on narrow ones. */
  const legendItems = data.map((x, i) => ({ label: rows[i][0], value: x.value, maxValue: total, color: x.color, sourceIndex: rows[i][2] }));
  return (
    <Measure>
      {(w, h) => w < 480 ? (
        <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", padding: "4px 10px", boxSizing: "border-box" }}>
          <div style={{ flex: 1, minHeight: 0 }}>{chart}</div>
          <div style={{ flexShrink: 0, maxHeight: Math.min(110, h * 0.36), overflowY: "auto" }}>
            <SideLegend layout="bottom" items={legendItems} hoveredIndex={hover} onHoverChange={setHover} format={fmt} />
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", width: "100%", height: "100%", padding: "4px 10px", boxSizing: "border-box", gap: 10 }}>
          <div style={{ flex: 1, minWidth: 0 }}>{chart}</div>
          <div style={{ width: Math.min(220, Math.max(150, w * 0.36)), flexShrink: 0, maxHeight: "100%", overflowY: "auto", alignSelf: "center" }}>
            <SideLegend items={legendItems} hoveredIndex={hover} onHoverChange={setHover} format={fmt} />
          </div>
        </div>
      )}
    </Measure>
  );
}

/* ------------------------------------------- Real data (editor / view) */
/* Payload contract (AnimatedVisual): rows = every category in drawn order,
 * values aligned with series, selectedIndices address rows. A two-dimension
 * cross-tab arrives as composite labels "Dim1 · Dim2" (chartData itself only
 * keeps Dim1; crossTab reads the raw CSV, which is not in the payload), so
 * sunburst/sankey split that label back into the two dimensions. Without a
 * composite label they render the honest one-dimension shape (category ring
 * / Total -> categories), mirroring the SVG renderer in animated.ts. */
const fmtReal = (d: Data, si: number, v: number) => (d.formatValue ? d.formatValue(si, v) : compact(v));
const fmtShort = (d: Data, si: number, v: number) => {
  const full = fmtReal(d, si, v);
  return full.length > 10 ? (full.startsWith("$") ? "$" : "") + compact(v) : full;
};

interface RealFlow {
  from: string;
  /** Second dimension value; null in the one-dimension shape. */
  to: string | null;
  /** Signed aggregated value (what tooltips / centres show). */
  value: number;
  /** Geometry weight: magnitude, so negative flows still draw. */
  weight: number;
  /** Source row indices folded into this flow (selection mapping). */
  rows: number[];
}

function realFlows(d: Data): { composite: boolean; flows: RealFlow[]; total: number; weightTotal: number } | null {
  if (!d.realData || !d.rows?.length) return null;
  const split = d.rows.map((r) => r.label.split(" · "));
  const composite = split.every((p) => p.length >= 2 && p[0].trim() !== "" && p.slice(1).join(" · ").trim() !== "");
  const byKey = new Map<string, RealFlow>();
  d.rows.forEach((r, i) => {
    const from = composite ? split[i][0].trim() : r.label;
    const to = composite ? split[i].slice(1).join(" · ").trim() : null;
    const key = `${from}\0${to ?? ""}`;
    const value = r.values[0] ?? 0;
    const seen = byKey.get(key);
    if (seen) { seen.value += value; seen.rows.push(i); }
    else byKey.set(key, { from, to, value, weight: 0, rows: [i] });
  });
  const flows = [...byKey.values()];
  let weightTotal = 0;
  for (const f of flows) { f.weight = Math.abs(f.value); weightTotal += f.weight; }
  if (weightTotal === 0) {
    /* All-zero data: equal weights so every category still draws. */
    for (const f of flows) f.weight = 1;
    weightTotal = flows.length;
  }
  return { composite, flows, total: flows.reduce((a, f) => a + f.value, 0), weightTotal };
}

/** NumberFlow centre display derived from the real formatter: currency
 * prefix / percent suffix carry over, and a percent format (0.42 -> "42%")
 * scales the counting value to match. */
function centreDisplay(d: Data, si: number, v: number) {
  const formatted = fmtReal(d, si, v);
  const m = formatted.match(/^([^0-9+\-]*)([+\-]?[\d.,]+)(.*)$/);
  let prefix = m ? m[1].trim() : "";
  let suffix = m ? m[3].trim() : "";
  const numText = m ? m[2] : "";
  const num = Number(numText.replace(/,/g, ""));
  const scale = suffix.includes("%") && v !== 0 && Number.isFinite(num) && Math.abs(num / v) > 50 ? 100 : 1;
  const value = v * scale;
  if (/^(K|M|bn|B|T)$/.test(suffix)) suffix = "";
  if (prefix.length > 3) prefix = "";
  const decimals = numText.includes(".") ? Math.min(2, numText.split(".")[1].length) : 0;
  const formatOptions = Math.abs(value) >= 1000
    ? { notation: "compact", maximumFractionDigits: 1 }
    : { maximumFractionDigits: decimals };
  return { value, prefix: prefix || undefined, suffix: suffix || undefined, formatOptions: formatOptions as any };
}

const selectedRowSet = (d: Data) => new Set(d.selectedIndices ?? []);

/* ---------------------------------------------------------- Gauge (real) */
interface GaugeReal {
  value: number; min: number; max: number; target: number | null;
  valueSi: number; targetSi: number; label: string; info: string;
}

/** Value / Minimum / Maximum / Target series (hoverPoints gauge order),
 * matched by series name first so a Value+Target export is not misread
 * positionally. One series: the total against the largest category. */
function gaugeReal(d: Data): GaugeReal | null {
  if (!d.realData || !d.rows?.length) return null;
  const series = d.series ?? [];
  if (series.length > 1 && d.rows.length <= 2) {
    const vals = d.rows[0].values;
    const find = (re: RegExp) => series.findIndex((s) => re.test(s));
    let targetSi = find(/target/i);
    let minSi = find(/\bmin|minimum/i);
    let maxSi = find(/\bmax|maximum/i);
    if (targetSi < 0 && minSi < 0 && maxSi < 0) {
      /* Generic names: positional Value, Minimum, Maximum, Target. */
      minSi = series.length > 1 ? 1 : -1;
      maxSi = series.length > 2 ? 2 : -1;
      targetSi = series.length > 3 ? 3 : -1;
    }
    const role = new Set([targetSi, minSi, maxSi].filter((i) => i >= 0));
    let valueSi = series.findIndex((_, i) => !role.has(i));
    if (valueSi < 0) valueSi = 0;
    const value = vals[valueSi] ?? 0;
    const min = minSi >= 0 ? (vals[minSi] ?? 0) : Math.min(0, value);
    let max = maxSi >= 0 ? (vals[maxSi] ?? 0) : Math.max(value * 2, 1);
    if (max <= min) max = min + (Math.abs(min) || 1);
    const target = targetSi >= 0 ? (vals[targetSi] ?? 0) : null;
    const parts: string[] = [];
    if (minSi >= 0) parts.push(`Min ${fmtReal(d, minSi, min)}`);
    if (maxSi >= 0) parts.push(`Max ${fmtReal(d, maxSi, max)}`);
    if (target !== null) parts.push(`Target ${fmtReal(d, targetSi, target)}`);
    return { value, min, max, target, valueSi, targetSi, label: series[valueSi] || "Value", info: parts.join(" · ") };
  }
  const values = d.rows.map((r) => r.values[0] ?? 0);
  const total = values.reduce((a, v) => a + v, 0);
  const topIdx = values.reduce((best, v, i) => (v > values[best] ? i : best), 0);
  const top = values[topIdx] ?? 0;
  const min = Math.min(0, total);
  const max = Math.max(total, top, min + 1);
  const share = total !== 0 ? ` (${((top / total) * 100).toFixed(1)}%)` : "";
  const info = d.rows.length > 1
    ? `Largest ${d.rows[topIdx].label} ${fmtReal(d, 0, top)}${share} · ${d.rows.length} categories`
    : "";
  return { value: total, min, max, target: null, valueSi: 0, targetSi: -1, label: series[0] || "Total", info };
}

function GaugeRealView({ d, design }: { d: Data; design: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [hover, setHover] = useState(false);
  const g = gaugeReal(d)!;
  const pct = Math.min(100, Math.max(0, ((g.value - g.min) / (g.max - g.min || 1)) * 100));
  const targetPct = g.target === null ? null
    : Math.min(100, Math.max(0, ((g.target - g.min) / (g.max - g.min || 1)) * 100));
  /* Hover counts the centre to the target, or to the scale percentage
   * when the visual has no target (and back on leave). */
  const showTarget = hover && g.target !== null;
  const showPct = hover && !showTarget;
  const centre = showPct
    ? { value: pct, prefix: undefined, suffix: "%", formatOptions: { maximumFractionDigits: 1 } as any }
    : centreDisplay(d, showTarget ? g.targetSi : g.valueSi, showTarget ? g.target! : g.value);
  const { props: designProps, children } = gaugeDesign(design, uid, targetPct);
  const props: any = {
    ...designProps,
    value: pct,
    centerValue: centre.value,
    prefix: centre.prefix,
    suffix: centre.suffix,
    defaultLabel: trunc(showTarget ? (d.series?.[g.targetSi] || "Target") : showPct ? `${g.label} · of max` : g.label, 24),
    formatOptions: centre.formatOptions,
    inactiveFillOpacity: 0.35,
    minWidth: 0,
  };
  const selected = (d.selectedIndices?.length ?? 0) > 0;
  const infoRow = g.info ? (
    <div style={{
      flex: "none", height: 20, display: "flex", alignItems: "center", justifyContent: "center",
      fontSize: 11.5, color: "var(--chart-label,#64748b)", whiteSpace: "nowrap", overflow: "hidden",
      textOverflow: "ellipsis", padding: "0 10px", fontWeight: hover || selected ? 600 : 400,
      transition: "font-weight .15s",
    }}>
      {g.info}
    </div>
  ) : null;
  return (
    <Measure>
      {(w, h) => {
        const availH = h - (g.info ? 20 : 0);
        return (
          <div
            onPointerEnter={() => setHover(true)}
            onPointerLeave={() => setHover(false)}
            style={{
              display: "flex", flexDirection: "column", width: "100%", height: "100%",
              ...(selected ? { filter: "drop-shadow(0 0 10px color-mix(in oklch, var(--chart-1) 65%, transparent))" } : {}),
            }}
          >
            {design === "Linear" ? (
              <div style={{ flex: 1, minHeight: 0, display: "flex", alignItems: "center", padding: "0 18px", boxSizing: "border-box" }}>
                <Gauge {...props} labelPlacement="bottom" labelAlign="center" />
              </div>
            ) : (
              <div style={{ flex: 1, minHeight: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
                {(() => {
                  const width = Math.min(w, availH * (21 / 16));
                  return <Gauge {...props} width={width} height={(width * 16) / 21}>{children}</Gauge>;
                })()}
              </div>
            )}
            {infoRow}
          </div>
        );
      }}
    </Measure>
  );
}

/* ------------------------------------------------------- Sunburst (real) */
/** Selected slice outline following the arc itself, never a box. The
 * hovered slice already grows upstream, so its outline hides on hover. */
function SunburstSelection({ selected }: { selected: number[] }) {
  const { arcs, focus, prevFocus, maxDepth, radius, zoomT } = useSunburstStable();
  const { hoveredArcIndex } = useSunburstHover();
  return (
    <g aria-hidden="true" pointerEvents="none">
      {selected.map((idx) => {
        const arc = arcs[idx];
        if (!arc || hoveredArcIndex === idx) return null;
        const geo = transitionGeometry(arc, prevFocus, focus, maxDepth, radius, zoomT);
        if (!geo || geo.a1 - geo.a0 < 1e-4) return null;
        const path = sunArcPath(geo, 1, 1);
        if (!path) return null;
        return (
          <path key={idx} d={path} fill="none" stroke="var(--foreground,#09090b)" strokeWidth={2.5}
            style={{ filter: "drop-shadow(0 0 4px rgba(0,0,0,0.35))" }} />
        );
      })}
    </g>
  );
}

interface SunMeta { full: string; value: number; weight: number; rows: number[]; group: number; depth: number }

function SunburstReal({ d, design }: { d: Data; design: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const real = realFlows(d)!;
  const oneRing = design === "One Ring";
  /* Groups (Dim1, or the categories themselves) sorted by magnitude;
   * leaves (Dim2 within Dim1) likewise — every category, no top-N. */
  interface Leaf { name: string; full: string; value: number; weight: number; rows: number[] }
  interface Group { name: string; value: number; weight: number; rows: number[]; leaves: Leaf[] }
  const groupMap = new Map<string, Group>();
  for (const f of real.flows) {
    let g = groupMap.get(f.from);
    if (!g) { g = { name: f.from, value: 0, weight: 0, rows: [], leaves: [] }; groupMap.set(f.from, g); }
    g.value += f.value; g.weight += f.weight; g.rows.push(...f.rows);
    g.leaves.push({ name: f.to ?? f.from, full: f.to ? `${f.from} · ${f.to}` : f.from, value: f.value, weight: f.weight, rows: f.rows });
  }
  const groups = [...groupMap.values()].sort((a, b) => b.weight - a.weight);
  for (const g of groups) g.leaves.sort((a, b) => b.weight - a.weight);
  const twoRing = real.composite && !oneRing;
  const maxLeafWeight = Math.max(...groups.flatMap((g) => g.leaves.map((l) => l.weight)), 1e-9);
  /* Tree + parallel metadata in buildArcs traversal order (parent, then
   * its leaves), so meta[i] describes arcs[i]. */
  const meta: SunMeta[] = [];
  const children = groups.map((g, gi) => {
    if (twoRing) {
      meta.push({ full: g.name, value: g.value, weight: g.weight, rows: g.rows, group: gi, depth: 1 });
      for (const l of g.leaves) meta.push({ full: l.full, value: l.value, weight: l.weight, rows: l.rows, group: gi, depth: 2 });
      return { name: g.name, color: colCycle(gi), children: g.leaves.map((l) => ({ name: l.name, value: l.weight })) };
    }
    return g.leaves.map((l) => {
      meta.push({ full: l.full, value: l.value, weight: l.weight, rows: l.rows, group: gi, depth: 1 });
      return { name: real.composite ? l.full : l.name, color: colCycle(gi), value: l.weight };
    });
  }).flat();
  const data: any = { name: d.series?.[0] || "Total", children };
  const { arcs } = buildArcs(data);
  const selRows = selectedRowSet(d);
  const selectedArcs = meta
    .map((m, i) => (m.depth === (twoRing ? 2 : 1) && m.rows.some((r) => selRows.has(r)) ? i : -1))
    .filter((i) => i >= 0);
  const hoverMeta = hover !== null ? meta[hover] : undefined;
  const centreValue = hoverMeta ? hoverMeta.value : real.total;
  const centre = centreDisplay(d, 0, centreValue);
  const share = hoverMeta ? (hoverMeta.weight / real.weightTotal) * 100 : null;
  const legendArcOfGroup = groups.map((_, gi) => meta.findIndex((m) => m.group === gi && m.depth === 1));
  const legend = (layout: LegendLayout) => (
    <SideLegend layout={layout}
      items={groups.map((g, gi) => ({ label: g.name, value: g.value, maxValue: real.weightTotal, color: colCycle(gi) }))}
      hoveredIndex={hoverMeta ? hoverMeta.group : null}
      onHoverChange={(i) => setHover(i === null ? null : legendArcOfGroup[i])}
      format={(v) => fmtShort(d, 0, v)} />
  );
  return (
    <SquareLegend legend={legend} legendCount={groups.length}>
      {(size) => {
        const disc = Math.round(size * (twoRing ? 0.36 : 0.44));
        return (
          <div
            onPointerLeave={() => setHover(null)}
            style={{
              position: "relative", width: size, height: size,
              ...(design === "Glow" ? { filter: "drop-shadow(0 0 14px color-mix(in oklch, var(--chart-1) 50%, transparent))" } : {}),
            }}
          >
            <SunburstChart
              data={data}
              size={size}
              hoveredIndex={hover}
              onHoverChange={setHover}
              hoverPop={design === "Exploded" ? 18 : 8}
              {...(design === "Exploded" ? { padding: 34 } : {})}
            >
              {arcs.map((arc: any, i: number) => (
                <SunburstSegment key={arc.id} index={arc.arcIndex}
                  fillOpacity={meta[i]?.depth === 2 ? 0.55 + 0.45 * (meta[i].weight / maxLeafWeight) : 1} />
              ))}
              <SunburstCenter />
              <SunburstLabels fontSize={9} />
              {selectedArcs.length ? <SunburstSelection selected={selectedArcs} /> : null}
            </SunburstChart>
            {/* Counting centre disc: upstream rings fill to the middle, so
                the disc opens the hole the SVG renderer has. Pointer events
                pass through to the segments underneath. */}
            <div style={{
              position: "absolute", left: "50%", top: "50%", transform: "translate(-50%,-50%)",
              width: disc, height: disc, borderRadius: "50%", pointerEvents: "none",
              background: "var(--background,#fff)", border: "1px solid var(--border,#e4e4e7)",
              display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
              textAlign: "center", padding: 6, boxSizing: "border-box", overflow: "hidden",
            }}>
              <div style={{ maxWidth: "94%", display: "flex", flexDirection: "column", alignItems: "center" }}>
                <ChartStatFlow
                  value={centre.value}
                  label={hoverMeta ? hoverMeta.full : (d.series?.[0] || "Total")}
                  formatOptions={centre.formatOptions}
                  prefix={centre.prefix}
                  suffix={centre.suffix}
                  valueClassName={disc > 150 ? "text-2xl font-bold" : disc > 105 ? "text-xl font-bold" : "text-base font-bold"}
                  labelClassName="text-[11px] max-w-full truncate"
                />
                {share !== null ? (
                  <span style={{ fontSize: 11, color: "var(--chart-label,#64748b)" }}>{share.toFixed(1)}%</span>
                ) : null}
              </div>
            </div>
          </div>
        );
      }}
    </SquareLegend>
  );
}

/* --------------------------------------------------------- Sankey (real) */
/** Compact sankey tooltip body: the upstream TooltipContent (text-sm,
 * 14px padding, 160px panel floor) covered most of a small editor
 * card. Same information at chart-label size. */
function SankeyTip({ title, rows }: { title: string; rows: { color: string; label: string; value: string }[] }) {
  return (
    <div style={{ padding: "7px 10px 8px", maxWidth: 220 }}>
      <div style={{ fontSize: 12, fontWeight: 600, lineHeight: 1.3, overflowWrap: "anywhere" }}>{title}</div>
      <div style={{ marginTop: 4, display: "grid", gap: 2 }}>
        {rows.map((r) => (
          <div key={r.label} style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 11, lineHeight: 1.35 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0 }}>
              <span style={{ width: 7, height: 7, borderRadius: 999, background: r.color, flexShrink: 0 }} />
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", opacity: 0.75 }}>{r.label}</span>
            </span>
            <span style={{ marginLeft: "auto", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{r.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
const sankeyPanelStyle = { minWidth: 0 } as const;
/** Selected flow outline: the two long edges of the flow band itself. */
function SankeySelection({ selected }: { selected: number[] }) {
  const { links } = useSankeyLayout();
  return (
    <g aria-hidden="true" pointerEvents="none">
      {selected.map((idx) => {
        const l: any = links[idx];
        /* d3-sankey links carry y0/y1/width only; x comes from the nodes. */
        const x0 = l?.source?.x1, x1 = l?.target?.x0;
        if (!l || x0 == null || x1 == null || l.y0 == null) return null;
        const half = Math.max(l.width ?? 0, 1) / 2;
        const mx = (x0 + x1) / 2;
        const edge = (s: number) =>
          `M${x0},${l.y0 + s * half} C${mx},${l.y0 + s * half} ${mx},${l.y1 + s * half} ${x1},${l.y1 + s * half}`;
        return (
          <path key={idx} d={`${edge(-1)} ${edge(1)}`} fill="none"
            stroke="var(--foreground,#09090b)" strokeWidth={2}
            style={{ filter: "drop-shadow(0 0 3px rgba(0,0,0,0.35))" }} />
        );
      })}
    </g>
  );
}

function SankeyReal({ d, design }: { d: Data; design: string }) {
  const real = realFlows(d)!;
  /* Cross-tab: Dim1 -> Dim2, both sides by magnitude. One dimension:
   * Total -> categories in row order. Every flow, no top-N. */
  const totalsOf = (pick: (f: RealFlow) => string) => {
    const map = new Map<string, { value: number; weight: number }>();
    for (const f of real.flows) {
      const k = pick(f);
      const seen = map.get(k) ?? { value: 0, weight: 0 };
      seen.value += f.value; seen.weight += f.weight;
      map.set(k, seen);
    }
    return map;
  };
  const leftTotals = real.composite ? totalsOf((f) => f.from) : new Map([["Total", { value: real.total, weight: real.weightTotal }]]);
  const rightTotals = totalsOf((f) => (real.composite ? f.to! : f.from));
  const leftNames = real.composite
    ? [...leftTotals.keys()].sort((a, b) => (leftTotals.get(b)!.weight - leftTotals.get(a)!.weight))
    : ["Total"];
  const rightNames = real.composite
    ? [...rightTotals.keys()].sort((a, b) => (rightTotals.get(b)!.weight - rightTotals.get(a)!.weight))
    : real.flows.map((f) => f.from);
  const leftIdx = new Map(leftNames.map((n, i) => [n, i]));
  const rightIdx = new Map(rightNames.map((n, i) => [n, leftNames.length + i]));
  const seriesName = d.series?.[0] || "Value";
  const links = real.flows.map((f) => ({
    source: real.composite ? leftIdx.get(f.from)! : 0,
    target: rightIdx.get(real.composite ? f.to! : f.from)!,
    value: f.weight,
    signedValue: f.value,
    share: f.weight / real.weightTotal,
    fromFull: real.composite ? f.from : "Total",
    toFull: real.composite ? f.to! : f.from,
    rows: f.rows,
  }));
  const selRows = selectedRowSet(d);
  const selectedLinks = links
    .map((l, i) => (l.rows.some((r) => selRows.has(r)) ? i : -1))
    .filter((i) => i >= 0);
  const nodeMeta = [
    ...leftNames.map((name, i) => ({
      full: name, category: "source" as const, color: colCycle(i),
      signedTotal: leftTotals.get(name)!.value, weight: leftTotals.get(name)!.weight,
    })),
    ...rightNames.map((name, i) => ({
      full: name, category: "outcome" as const,
      color: real.composite ? colCycle(i + 2) : colCycle(i),
      signedTotal: rightTotals.get(name)!.value, weight: rightTotals.get(name)!.weight,
    })),
  ];
  const nodeColor = (_node: any, i: number) => (design === "Mono" ? "var(--chart-1)" : nodeMeta[i]?.color ?? colCycle(i));
  const maxSide = Math.max(leftNames.length, rightNames.length, 1);
  return (
    <Measure>
      {(w, h) => {
        const side = Math.round(Math.max(48, Math.min(124, Math.max(64, w * 0.2), (w - 140) / 2)));
        const chars = Math.max(6, Math.floor((side - 16) / 5.9));
        /* Upstream keys nodes by name: zero-width suffixes keep truncated
         * duplicates distinct without changing the visible label. */
        const seenNames = new Map<string, number>();
        const nodes = nodeMeta.map((n) => {
          const base = trunc(n.full, chars);
          const seen = seenNames.get(base) ?? 0;
          seenNames.set(base, seen + 1);
          return { ...n, name: base + "\u200b".repeat(seen) };
        });
        const innerH = Math.max(20, h - 20);
        const nodePadding = Math.round(Math.min(18, Math.max(2, (innerH * 0.25) / Math.max(1, maxSide - 1))));
        /* Labels only when a node slot can hold an 11px line; denser
           data names itself in the hover tooltip instead of
           overlapping. 11px matches the other chart labels; the
           upstream 13px read oversized on editor cards. */
        const showLabels = innerH / maxSide >= 12;
        return (
          <div style={{
            width: "100%", height: "100%",
            ...(design === "Glow" ? { filter: "drop-shadow(0 0 10px color-mix(in oklch, var(--chart-1) 45%, transparent))" } : {}),
          }}>
            <SankeyChart
              data={{ nodes, links } as any}
              aspectRatio={`${Math.max(w, 1)} / ${Math.max(h, 1)}`}
              margin={{ top: 10, right: side, bottom: 10, left: side }}
              nodeWidth={14}
              nodePadding={nodePadding}
            >
              <SankeyLink
                useGradient={design === "Curved" || design === "Glow"}
                stroke={design === "Mono" || design === "Straight" ? "var(--chart-1)" : undefined}
                strokeOpacity={design === "Glow" ? 0.85 : design === "Mono" ? 0.4 : 0.6}
                fadedOpacity={0.08}
                getNodeColor={nodeColor}
              />
              <SankeyNode lineCap={design === "Straight" ? 0 : 4} getNodeColor={nodeColor}
                showLabels={showLabels} showValueLabels={false} fadedOpacity={0.35} labelFontSize={11} />
              {selectedLinks.length ? <SankeySelection selected={selectedLinks} /> : null}
              <SankeyTooltip
                panelStyle={sankeyPanelStyle}
                formatValue={(v: number) => fmtShort(d, 0, v)}
                nodeContent={({ node }: any) => (
                  <SankeyTip title={node.full ?? node.name} rows={[
                    { color: node.color ?? "var(--chart-1)", label: seriesName, value: fmtReal(d, 0, node.signedTotal ?? node.value ?? 0) },
                    { color: node.color ?? "var(--chart-1)", label: "Share", value: `${(((node.weight ?? 0) / real.weightTotal) * 100).toFixed(1)}%` },
                  ]} />
                )}
                linkContent={({ link }: any) => (
                  <SankeyTip title={`${link.fromFull} → ${link.toFull}`} rows={[
                    { color: "var(--chart-1)", label: seriesName, value: fmtReal(d, 0, link.signedValue ?? link.value) },
                    { color: "var(--chart-1)", label: "Share", value: `${((link.share ?? 0) * 100).toFixed(1)}%` },
                  ]} />
                )}
              />
            </SankeyChart>
          </div>
        );
      }}
    </Measure>
  );
}

/* ---------------------------------------------------------------- Gauge */
/** Design-variant props shared by the catalog demo and the real gauge.
 * targetPct (real data only) adds a thin target band to the Zones design. */
function gaugeDesign(design: string, uid: string, targetPct?: number | null): { props: any; children: React.ReactNode } {
  const props: any = {};
  let children: React.ReactNode = null;
  switch (design) {
    case "Needle":
      props.needle = { variant: "line", length: 0.34, pivot: false };
      props.ruler = { position: "outside", ticks: 20, majorEvery: 5, labels: "ends" };
      props.totalNotches = 48;
      break;
    case "Triangle":
      props.needle = { variant: "triangle", length: 0.36, width: 10, pivot: false };
      props.ruler = { position: "outside", ticks: 20, majorEvery: 5, labels: "ends" };
      props.totalNotches = 48;
      break;
    case "Solid Arc":
      props.arcStyle = "solid";
      props.arcThickness = 0.07;
      props.activeFill = "var(--chart-1)";
      break;
    case "Dots":
      props.arcStyle = "none";
      props.dots = { rings: 6, spacing: 0.032, radius: 2.2 };
      props.progressRing = { color: "var(--chart-1)", width: 0.02 };
      break;
    case "Gradient":
      props.useGradient = true;
      props.activeGradient = [HEX[1], HEX[3]];
      props.inactiveGradient = [HEX[1], HEX[3]];
      props.totalNotches = 56;
      props.spacing = 18;
      props.notchCornerRadius = 2;
      break;
    case "Pattern":
      props.arcStyle = "solid";
      props.arcThickness = 0.09;
      props.activeFill = `url(#gb-gauge-${uid})`;
      children = <PatternPreset id={`gb-gauge-${uid}`} preset="diagonal-up" color="var(--chart-1)" tileBackground="color-mix(in oklch, var(--chart-1) 30%, transparent)" />;
      break;
    case "Polygon":
      props.needle = { variant: "polygon", length: 0.34, pivot: false };
      props.ruler = { position: "outside", ticks: 20, majorEvery: 5, labels: "ends" };
      props.totalNotches = 48;
      break;
    case "Sector":
      props.arcStyle = "none"; props.centerDisc = true;
      props.sector = { gradient: "conic", color: "var(--chart-1)" };
      props.progressRing = { color: "var(--chart-1)", width: 0.02 };
      break;
    case "Progress Ring":
      props.arcStyle = "none"; props.progressRing = true;
      props.dots = { rings: 5, spacing: 0.032, radius: 2 };
      break;
    case "Zones":
      props.arcStyle = "solid"; props.arcThickness = 0.07;
      props.zones = [
        { from: 80, to: 100, color: "#ef4444" },
        ...(targetPct != null
          ? [{ from: Math.max(0, targetPct - 1), to: Math.min(100, targetPct + 1), color: "var(--chart-2)" }]
          : []),
      ];
      props.ruler = { position: "outside", ticks: 20, majorEvery: 5, labels: "ends" };
      break;
    case "Linear":
      props.orientation = "linear"; props.linearHeight = 28; props.totalNotches = 40;
      break;
    case "Semicircle":
      props.arcStyle = "solid";
      props.arcThickness = 0.08;
      props.startAngle = 180;
      props.endAngle = 360;
      props.ruler = { position: "outside", ticks: 20, majorEvery: 5, labels: "ends" };
      break;
    default: /* Notches */
      props.totalNotches = 48;
      props.spacing = 25;
      props.notchCornerRadius = 2;
  }
  return { props, children };
}

function GaugeView({ d, design }: { d: Data; design: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  if (d.realData && d.rows?.length) return <GaugeRealView d={d} design={design} />;
  const rows = sorted(d.cats);
  const total = rows.reduce((a, r) => a + r[1], 0) || 1;
  const [topLabel, topValue] = rows[0] ?? ["—", 0];
  const share = Math.min(100, (topValue / total) * 100);
  const { props: designProps, children } = gaugeDesign(design, uid);
  const props: any = {
    ...designProps,
    value: share,
    centerValue: share,
    suffix: "%",
    defaultLabel: trunc(topLabel, 24),
    formatOptions: { maximumFractionDigits: 1 },
    inactiveFillOpacity: 0.35,
    minWidth: 0,
  };
  return (
    <Measure>
      {(w, h) => {
        if (design === "Linear") {
          return (
            <div style={{ display: "flex", alignItems: "center", width: "100%", height: "100%", padding: "0 18px", boxSizing: "border-box" }}>
              <Gauge {...props} labelPlacement="bottom" labelAlign="center" />
            </div>
          );
        }
        const width = Math.min(w, h * (21 / 16));
        return (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "100%", height: "100%" }}>
            <Gauge {...props} width={width} height={(width * 16) / 21}>
              {children}
            </Gauge>
          </div>
        );
      }}
    </Measure>
  );
}

/* ------------------------------------------------------------- Sunburst */
function Sunburst({ d, design }: { d: Data; design: string }) {
  if (d.realData && d.rows?.length) return <SunburstReal d={d} design={design} />;
  const cats = topN(d.cats, 4);
  const dests = topN(d.dests, 4);
  const destTotal = dests.reduce((a, r) => a + r[1], 0) || 1;
  /* No cat×dest cross-tab in Data: each category ring is split across
     destinations by their overall share (same approximation as Sankey). */
  const data: any = {
    name: "Revenue",
    children: cats.map(([label, value], i) => ({
      name: trunc(label.replace(/^category\s*/i, "Cat "), 10),
      color: label === "Other" ? "#94a3b8" : col(i),
      ...(design === "One Ring"
        ? { value }
        : {
            children: dests.map(([code, dv]) => ({
              name: trunc(code, 10),
              value: (value * dv) / destTotal,
            })),
          }),
    })),
  };
  const { arcs } = buildArcs(data);
  return (
    <SquareLegend>
      {(size) => (
        <div style={design === "Glow" ? { filter: "drop-shadow(0 0 14px color-mix(in oklch, var(--chart-1) 50%, transparent))" } : undefined}>
          <SunburstChart
            data={data}
            size={size}
            /* Exploded: no static segment offset upstream; a larger hoverPop
               + reserved padding makes segments burst outward on hover. */
            hoverPop={design === "Exploded" ? 18 : 8}
            {...(design === "Exploded" ? { padding: 34 } : {})}
          >
            {arcs.map((arc: any) => (
              <SunburstSegment key={arc.id} index={arc.arcIndex} />
            ))}
            <SunburstCenter />
            <SunburstLabels fontSize={8.5} />
          </SunburstChart>
        </div>
      )}
    </SquareLegend>
  );
}

/* --------------------------------------------------------------- Sankey */
function Sankey({ d, design }: { d: Data; design: string }) {
  if (d.realData && d.rows?.length) return <SankeyReal d={d} design={design} />;
  const cats = topN(d.cats, 4);
  const dests = topN(d.dests, 4);
  const destTotal = dests.reduce((a, r) => a + r[1], 0) || 1;
  /* Category -> destination flows split by destination share (no cross-tab). */
  const links = cats.flatMap(([, cv], ci) =>
    dests.map(([, dv], di) => ({ source: ci, target: cats.length + di, value: (cv * dv) / destTotal })),
  );
  const nodeColor = (_node: any, i: number) =>
    design === "Mono" ? "var(--chart-1)" : i < cats.length ? col(i) : col(i - cats.length + 2);
  return (
    <Measure>
      {(w, h) => {
        /* Side margins sized to the card: fixed 150+150 squeezed the flow
           into a narrow strip in the middle. Labels (11px) are truncated
           to the margin they actually get, the rest is flow width. */
        const side = Math.round(Math.min(116, Math.max(76, w * 0.19)));
        const chars = Math.max(8, Math.floor((side - 16) / 5.9));
        const nodes = [
          ...cats.map(([label]) => ({ name: trunc(label, chars), category: "source" as const })),
          ...dests.map(([code]) => ({ name: trunc(destLabel(d, code), chars), category: "outcome" as const })),
        ];
        return (
        <div style={{
          width: "100%", height: "100%",
          ...(design === "Glow" ? { filter: "drop-shadow(0 0 10px color-mix(in oklch, var(--chart-1) 45%, transparent))" } : {}),
        }}>
          <SankeyChart
            data={{ nodes, links } as any}
            aspectRatio={`${Math.max(w, 1)} / ${Math.max(h, 1)}`}
            margin={{ top: 10, right: side, bottom: 10, left: side }}
            nodeWidth={14}
            nodePadding={Math.round(Math.min(20, Math.max(10, h / 16)))}
          >
            {/* Straight: upstream links are always cubic (sankeyLinkHorizontal,
                no curve prop); solid non-gradient strokes + tighter padding
                is the closest available reading. */}
            <SankeyLink
              useGradient={design === "Curved" || design === "Glow"}
              stroke={design === "Mono" || design === "Straight" ? "var(--chart-1)" : undefined}
              strokeOpacity={design === "Glow" ? 0.85 : design === "Mono" ? 0.4 : 0.6}
              getNodeColor={nodeColor}
            />
            <SankeyNode lineCap={design === "Straight" ? 0 : 4} getNodeColor={nodeColor} showValueLabels={false} labelFontSize={11} />
            <SankeyTooltip panelStyle={sankeyPanelStyle} formatValue={compact}
              nodeContent={({ node }: any) => (
                <SankeyTip title={node.name} rows={[{ color: "var(--chart-1)", label: "Value", value: compact(node.value ?? 0) }]} />
              )}
              linkContent={({ link }: any) => (
                <SankeyTip title={`${link.source?.name ?? ""} → ${link.target?.name ?? ""}`}
                  rows={[{ color: "var(--chart-1)", label: "Flow", value: compact(link.value ?? 0) }]} />
              )} />
          </SankeyChart>
        </div>
        );
      }}
    </Measure>
  );
}

export const GROUP_B: Record<string, (d: Data, design: string) => React.ReactNode> = {
  pie: (d, design) => <Pie d={d} design={design} />,
  ring: (d, design) => <RingView d={d} design={design} />,
  radial: (d, design) => <Radial d={d} design={design} />,
  radar: (d, design) => <Radar d={d} design={design} />,
  funnel: (d, design) => <Funnel d={d} design={design} />,
  gauge: (d, design) => <GaugeView d={d} design={design} />,
  sunburst: (d, design) => <Sunburst d={d} design={design} />,
  sankey: (d, design) => <Sankey d={d} design={design} />,
};
