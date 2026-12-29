/* Group A renderers: real Bklit UI charts (MIT, https://bklit.com, registry
   source in ./bklit-src/charts/) driven by the dashboard Data shape and a
   design-variant string from designs.html. Every chart fills its parent
   (width/height 100%); colours come from var(--chart-1..5). */
import React from "react";
import { compactValue } from "../lib/displayValue";
import { barEnd, barPath } from "../lib/barGeometry";
import { axisAssignment, barPlotMargins, clampLabelCentre, declutterLabels, textWidth, uniformLabelOrientation, usesSecondaryAxis, type LabelBox } from "../lib/chartLayout";
import { curveLinear, curveMonotoneX, curveNatural, curveStep } from "d3-shape";
import { AreaChart } from "./bklit-src/charts/area-chart";
import { Area } from "./bklit-src/charts/area";
import { BarChart } from "./bklit-src/charts/bar-chart";
import { Bar } from "./bklit-src/charts/bar";
import { BarLollipop } from "./bklit-src/charts/bar-lollipop";
import { BarXAxis } from "./bklit-src/charts/bar-x-axis";
import { BarYAxis } from "./bklit-src/charts/bar-y-axis";
import { LineChart, Line } from "./bklit-src/charts/line-chart";
import { ComposedChart } from "./bklit-src/charts/composed-chart";
import { SeriesBar } from "./bklit-src/charts/series-bar";
import { CandlestickChart } from "./bklit-src/charts/candlestick-chart";
import { Candlestick } from "./bklit-src/charts/candlestick";
import { ScatterChart, Scatter } from "./bklit-src/charts/scatter-chart";
import {
  ProfitLossLine,
  profitLossColor,
  resolveProfitLossTooltipLabel,
} from "./bklit-src/charts/profit-loss-line";
import { LiveLineChart } from "./bklit-src/charts/live-line-chart";
import { LiveLine } from "./bklit-src/charts/live-line";
import { LiveXAxis } from "./bklit-src/charts/live-x-axis";
import { LiveYAxis } from "./bklit-src/charts/live-y-axis";
import { ParticleLine } from "./bklit-src/charts/particle-line";
import {
  AreaSparkline,
  BarSparkline,
  LineSparkline,
} from "./bklit-src/charts/sparkline";
import { Grid } from "./bklit-src/charts/grid";
import { XAxis } from "./bklit-src/charts/x-axis";
import { YAxis } from "./bklit-src/charts/y-axis";
import { ChartTooltip, TooltipContent } from "./bklit-src/charts/tooltip";
import { PatternPreset } from "./bklit-src/charts/pattern-preset";
import { LinearGradient } from "./bklit-src/charts/gradients";
import { useChartStable, useSettledYScale } from "./bklit-src/charts/chart-context";
import { ChartLegendHoverProvider } from "./bklit-src/charts/chart-legend-hover";
import { ChartStatFlow } from "./bklit-src/charts/chart-stat-flow";

export interface Data {
  months: [string, number, number][]; // [label "YYYY-MM", revenue, invoice]
  cats: [string, number][];
  dests: [string, number][];
  destNames?: Record<string, string>;
  /** Real monthly category stacks for the Composed "Stacked" design. */
  combo?: { label: string; revenue: number; invoice: number; qty: number;
    cat4: number; cat7: number; cat8: number; other: number }[];
  /** Real measure names behind revenue/invoice (PowerBIN visual data);
   * absent in the PowerBA catalog, where the generic names are right. */
  series?: string[];
  /** Series are legend-field values: legend items cross-filter. */
  legendSeries?: boolean;
  /** Format a measure value with its model format string. */
  formatValue?: (series: number, value: number) => string;
  /** Tooltips-well fields: hover rows only, never drawn series.
   * Values aligned with `rows` (island order). */
  tooltipSeries?: { name: string; values: number[] }[];
  formatTooltipValue?: (series: number, value: number) => string;
  /** Real visual rows: every category, values aligned with `series`. */
  rows?: { label: string; values: number[] }[];
  /** True when rows/series are the visual's real data (editor/view):
   * draw every category and series, always show value labels. */
  realData?: true;
  /** Selected category indices: outline follows the datum shape
   * (bar rect / line point+segment / pie slice), never a box. */
  selectedIndices?: number[];
  __uid?: number;
}

/** Tooltip panel with the real category as title and real measure names
 * + formatted values as rows (the default panel titles line/area charts
 * with the synthetic spread date and labels rows revenue/invoice). */
const tipContent = (d: Data, keys: [string, number, string][]) =>
  ({ point }: { point: Record<string, unknown> }) => (
    <TooltipContent
      title={String(point.label ?? point.fullName ?? point.name ?? "")}
      rows={[
        ...keys
          .filter(([k]) => point[k] != null)
          .map(([k, si, color]) => ({
            color: typeof point.color === 'string' ? point.color : color,
            label: d.series?.[si] || ({value:'Revenue',revenue:'Revenue',invoice:'Invoice',qty:'QTY',cat4:'Category4',cat7:'Category7',cat8:'Category8',other:'Other'} as Record<string,string>)[k] || k,
            value: d.formatValue ? d.formatValue(si, Number(point[k])) : compact(Number(point[k])),
          })),
        // Tooltips-well rows (Margin): present only where the rows
        // carry tip_ values (real-data bar), never a drawn series.
        ...(d.tooltipSeries ?? [])
          .map((sr, j) => ({ sr, j }))
          .filter(({ j }) => point[`tip_${j}`] != null)
          .map(({ sr, j }) => ({
            color: "#8a94a6",
            label: sr.name,
            value: d.formatTooltipValue ? d.formatTooltipValue(j, Number(point[`tip_${j}`])) : compact(Number(point[`tip_${j}`])),
          })),
      ]}
    />
  );

const C = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
];
const FILL: React.CSSProperties = { height: "100%", width: "100%" };
/* BarChart/ScatterChart take no `style` prop (aspectRatio + className only),
   so fill the parent through a one-rule class. */
const FILL_CLS = "bklit-group-a-fill";
const fillStyleTag = (
  <style>{`.${FILL_CLS}{height:100%!important;width:100%!important}`}</style>
);
const MARGIN = { top: 16, right: 24, bottom: 28, left: 58 };
/* right y-axis labels live in the right margin: give them room */
const marginR = (rightAxis: boolean) => ({
  ...MARGIN,
  right: rightAxis ? 56 : 24,
});
const TICKS = { base: 4, sm: 6, md: 12 } as const;
const LAST_MONTHS = 18;

const compact = compactValue;

let uid = 0;
const nextId = (p: string) => `${p}-ga${++uid}`;

/** design string -> lowercase matcher, e.g. has("glow", "neon") */
const matcher = (design: string) => {
  const s = (design || "").toLowerCase();
  return (...words: string[]) => words.some((w) => s.includes(w));
};

const MONTH_NAMES = ["january","february","march","april","may","june","july","august","september","october","november","december"];
const parseMonth = (label: string, index = 0) => {
  const named = MONTH_NAMES.findIndex((n) => n.startsWith(label.trim().toLowerCase().slice(0, 3)) && label.trim().length >= 3);
  if (named >= 0) return new Date(2025, named, 1);
  const [y, m] = label.split("-").map(Number);
  if (y && m) return new Date(y, m - 1, 1);
  // Non-date categories: spread rows over consecutive months so bars
  // do not all stack on one x position.
  return new Date(2025, index, 1);
};

interface MonthRow {
  date: Date;
  label: string;
  revenue: number;
  invoice: number;
  pnl: number;
}
const monthRows = (d: Data): MonthRow[] =>
  d.realData && d.rows?.length
    ? d.rows.map((r, i, arr) => ({
        date: parseMonth(r.label, i),
        label: r.label,
        revenue: r.values[0] ?? 0,
        invoice: r.values[1] ?? 0,
        pnl: i === 0 ? 0 : (r.values[0] ?? 0) - (arr[i - 1].values[0] ?? 0),
      }))
    : (d.months || [])
    .map(([label, revenue, invoice], i, arr) => ({
      date: parseMonth(label, i),
      label,
      revenue,
      invoice,
      // month-over-month revenue change: crosses zero like a P/L series
      pnl: i === 0 ? 0 : revenue - arr[i - 1][1],
    }))
    .slice(-LAST_MONTHS);

/** Selection indices address the full category list; monthRows keeps the
 * last 18 in catalog mode, so shift them into row space. */
const selInRows = (d: Data, rowCount: number) => {
  const offset = d.realData ? 0 : Math.max(0, (d.months?.length ?? 0) - rowCount);
  return (d.selectedIndices ?? []).map((i) => i - offset).filter((i) => i >= 0 && i < rowCount);
};

/** "MMM YY" x labels, aligned with data rows for <XAxis labels> */
const fmtMonth = (date: Date) =>
  date.toLocaleDateString("en-US", { month: "short" }) +
  " " +
  String(date.getFullYear()).slice(-2);
/** Real category labels; only YYYY-MM labels are reformatted as MMM YY.
 * (Non-date categories used to all render as "Jan 25".) */
const fmtLabel = (label: string) =>
  /^\d{4}-\d{1,2}/.test(label) ? fmtMonth(parseMonth(label)) : shortCat(label);
const xLabels = (rows: MonthRow[]) => rows.map((r) => fmtLabel(r.label));
/** all-zero invoice = flat line + useless 0-100 right axis: hide both */
const hasInvoice = (rows: MonthRow[]) => rows.some((r) => r.invoice !== 0);

/** Full category name, never abbreviated or truncated: the axis
 * thins/rotates labels to fit instead. A blank category reads
 * "(Blank)" like Power BI, not an empty axis. */
const shortCat = (name: string) => name.trim() || "(Blank)";
/** top 6 by value, remainder summed into "Other" */
const top6Other = (source: [string, number][]): [string, number][] => {
  const sorted = [...source].sort((a, b) => b[1] - a[1]);
  if (sorted.length <= 7) return sorted;
  const rest = sorted.slice(6).reduce((sum, [, v]) => sum + v, 0);
  return [...sorted.slice(0, 6), ["Other", rest]];
};

/** Series colour beyond the 5 theme vars: same hue, darkened per cycle. */
export const seriesColor = (j: number) =>
  j < C.length ? C[j] : `color-mix(in oklch, ${C[j % C.length]} ${Math.max(45, 100 - 18 * Math.floor(j / C.length))}%, black)`;

interface BarRect { i: number; j: number; value: number; x: number; y: number; w: number; h: number }
/** Bar geometry replicated from bklit Bar (groupGap 4, stackGap as passed)
 * so value labels and the selection outline sit exactly on the bars.
 * Each series reads its own axis scale: a secondary-axis series laid
 * out on the primary scale put its labels on the baseline. */
function useBarRects(keys: string[], stackGap: number, axisIds?: readonly string[]) {
  const ctx = useChartStable();
  const primaryScale = useSettledYScale("left");
  const secondaryScale = useSettledYScale("right");
  const horizontal = ctx.orientation === "horizontal";
  const stacked = Boolean(ctx.stacked);
  const bandWidth = ctx.bandWidth ?? 0;
  const rects: BarRect[] = [];
  const frame = { rects, horizontal, stacked, bandWidth, innerWidth: ctx.innerWidth, innerHeight: ctx.innerHeight, margin: ctx.margin };
  if (!ctx.barScale || !ctx.barXAccessor || !bandWidth) return frame;
  const n = keys.length;
  const groupGap = n > 1 ? 4 : 0;
  const barW = stacked ? bandWidth : (bandWidth - groupGap * (n - 1)) / Math.max(n, 1);
  ctx.data.forEach((row, i) => {
    const bandPos = ctx.barScale!(ctx.barXAccessor!(row)) ?? 0;
    keys.forEach((key, j) => {
      const value = Number(row[key]);
      if (!Number.isFinite(value)) return;
      const scale = axisIds?.[j] === "right" ? secondaryScale : primaryScale;
      const zero = scale(0) ?? (horizontal ? 0 : ctx.innerHeight);
      const offset = stacked ? ctx.stackOffsets?.get(i)?.get(key) ?? 0 : 0;
      if (horizontal) {
        const start = scale(offset) ?? zero;
        const end = scale(offset + value) ?? zero;
        const w = Math.max(0, Math.abs(end - start) - (stacked ? stackGap : 0));
        rects.push({ i, j, value, x: Math.min(start, end), y: stacked ? bandPos : bandPos + j * (barW + groupGap), w, h: barW });
      } else {
        const top = scale(offset + value) ?? zero;
        const base = scale(offset) ?? zero;
        const h = Math.max(0, Math.abs(base - top) - (stacked ? stackGap : 0));
        rects.push({ i, j, value, x: stacked ? bandPos : bandPos + j * (barW + groupGap), y: Math.min(top, base), w: barW, h });
      }
    });
  });
  return frame;
}

interface BarLabelCandidate {
  key: string; text: string; fontSize: number; x: number; y: number;
  anchor: "start" | "middle" | "end"; rotate: number; inside: boolean;
  box: LabelBox; priority: number; index: number;
}

/** Always-on value labels (upstream Bar showValue hides labels that do not
 * fit inside the bar). Grouped: above the bar end, rotated when the slot is
 * narrower than the text. Stacked: centred in the segment. A label that
 * cannot fit its segment, would leave the card, or collides with a
 * larger bar's label is hidden instead of overlapping (tooltip still
 * carries the value). Halo keeps text readable over fills. */
export function BarValueLabels({ keys, format, stackGap = 0, axisIds }: {
  keys: string[]; format: (series: number, value: number) => string; stackGap?: number; axisIds?: readonly string[];
}) {
  const { rects, horizontal, stacked, innerWidth, innerHeight, margin } = useBarRects(keys, stackGap, axisIds);
  // One orientation for the whole chart: per-bar rotation alternated
  // horizontal/vertical labels across neighbouring bars.
  const labelOrientation = stacked || horizontal ? "horizontal" : uniformLabelOrientation(
    rects.filter((r) => r.value).map((r) => {
      const fs = Math.max(8, Math.min(11, r.w * 0.62 + 4));
      return textWidth(format(r.j, r.value), fs) <= r.w + 18;
    }));
  const candidates: BarLabelCandidate[] = [];
  for (const r of rects) {
    // Zero segments (sparse store x category rows) drew a "$0.00"
    // over every neighbour.
    if (!r.value) continue;
    const text = format(r.j, r.value);
    const fontSize = Math.max(8, Math.min(11, (horizontal ? r.h : r.w) * 0.62 + 4));
    const est = textWidth(text, fontSize);
    let x = 0, y = 0, anchor: BarLabelCandidate["anchor"] = "middle", rotate = 0, inside = stacked;
    let box: LabelBox | null = null;
    if (stacked && horizontal) {
      // Segment too narrow/short for its share label: hide it rather
      // than spill over the neighbouring segments (100% stacked).
      if (est > r.w - 6 || r.h < fontSize + 2) continue;
      x = r.x + r.w / 2; y = r.y + r.h / 2;
      box = { x: x - est / 2, y: y - fontSize / 2, width: est, height: fontSize };
    } else if (stacked) {
      x = r.x + r.w / 2; y = r.y + r.h / 2;
      if (est <= r.w - 6 && r.h >= fontSize + 4) {
        box = { x: x - est / 2, y: y - fontSize / 2, width: est, height: fontSize };
      } else if (est <= r.h - 6 && r.w >= fontSize + 4) {
        rotate = -90;
        box = { x: x - fontSize / 2, y: y - est / 2, width: fontSize, height: est };
      } else continue;
    } else if (horizontal) {
      y = r.y + r.h / 2;
      const endX = r.value >= 0 ? r.x + r.w : r.x;
      if (r.value >= 0) { x = endX + 5; anchor = "start"; }
      else { x = endX - 5; anchor = "end"; }
      // Past the card edge: tuck the label inside the bar end when it
      // fits there, otherwise clamp it back onto the card.
      if (anchor === "start" && x + est > innerWidth + margin.right - 4) {
        if (est <= r.w - 10) { x = endX - 5; anchor = "end"; inside = true; }
        else x = innerWidth + margin.right - 4 - est;
      }
      if (anchor === "end" && !inside && x - est < -margin.left + 4) {
        if (est <= r.w - 10) { x = endX + 5; anchor = "start"; inside = true; }
        else x = -margin.left + 4 + est;
      }
      box = { x: anchor === "start" ? x : x - est, y: y - fontSize / 2, width: est, height: fontSize };
    } else if (labelOrientation === "vertical") {
      // Rotated label rising from the bar end; when it would leave
      // the top of the card, run it down inside the bar instead.
      rotate = -90;
      x = clampLabelCentre(r.x + r.w / 2, fontSize, -margin.left + 2, innerWidth + margin.right - 2);
      if (r.value >= 0 && r.y - 5 - est >= -margin.top + 4) {
        anchor = "start"; y = r.y - 5;
        box = { x: x - fontSize / 2, y: y - est, width: fontSize, height: est };
      } else if (r.value >= 0 && est <= r.h - 10) {
        anchor = "end"; y = r.y + 5; inside = true;
        box = { x: x - fontSize / 2, y, width: fontSize, height: est };
      } else if (r.value < 0 && r.y + r.h + 5 + est <= innerHeight + margin.bottom - 4) {
        anchor = "end"; y = r.y + r.h + 5;
        box = { x: x - fontSize / 2, y, width: fontSize, height: est };
      } else continue;
    } else {
      x = clampLabelCentre(r.x + r.w / 2, est, -margin.left + 2, innerWidth + margin.right - 2);
      y = r.value >= 0 ? r.y - 5 : r.y + r.h + 12;
      if (r.value >= 0 && y - fontSize / 2 < -margin.top + 4) {
        if (r.h < fontSize + 10) continue;
        y = r.y + fontSize / 2 + 3; inside = true;
      }
      box = { x: x - est / 2, y: y - fontSize / 2, width: est, height: fontSize };
    }
    if (!box) continue;
    candidates.push({
      key: `${r.i}-${r.j}`, text, fontSize, x, y, anchor, rotate, inside, box,
      priority: r.w * r.h, index: r.i,
    });
  }
  // Largest bars keep their labels; colliding smaller ones hide.
  const order = [...candidates].sort((a, b) => b.priority - a.priority);
  const keep = declutterLabels(order.map((c) => c.box));
  const kept = new Set(order.filter((_, i) => keep[i]).map((c) => c.key));
  return (
    <g pointerEvents="none" aria-hidden="true">
      <style>{`@keyframes bklit-val-in{from{opacity:0}to{opacity:1}}`}</style>
      {candidates.filter((c) => kept.has(c.key)).map((c) => (
        <text key={c.key} x={c.x} y={c.y} textAnchor={c.anchor} dominantBaseline="middle"
          transform={c.rotate ? `rotate(${c.rotate} ${c.x} ${c.y})` : undefined}
          style={{
            font: `600 ${c.fontSize}px system-ui`, paintOrder: "stroke",
            stroke: c.inside ? "rgba(0,0,0,.28)" : "var(--background,#fff)", strokeWidth: 3, strokeLinejoin: "round",
            fill: c.inside ? "#fff" : "var(--chart-label,#52616d)",
            animation: `bklit-val-in .45s ease ${Math.min(c.index, 24) * 35}ms both`,
          }}>
          {c.text}
        </text>
      ))}
    </g>
  );
}
(BarValueLabels as any).__chartNonSeries = true;
(BarValueLabels as any).__isPostOverlay = true;

/** Selection outline that follows each selected bar's own rect (grouped:
 * every series bar of the category; stacked: every segment), lifted with a
 * drop shadow instead of a bounding box around the group. */
export function BarSelection({ keys, selected, stackGap = 0, axisIds }: {
  keys: string[]; selected: number[]; stackGap?: number; axisIds?: readonly string[];
}) {
  const { rects, horizontal, stacked } = useBarRects(keys, stackGap, axisIds);
  const sel = new Set(selected);
  return (
    <g pointerEvents="none" aria-hidden="true">
      {rects.filter((r) => sel.has(r.i)).map((r) => {
        // Outline follows the bar's own shape: rounded value end,
        // square baseline / stack joint — never a pill around it.
        const outer = !stacked || !rects.some((o) => o.i === r.i && o.j > r.j && Math.sign(o.value) === Math.sign(r.value) && o.value !== 0);
        return (
          <path key={`${r.i}-${r.j}`}
            d={barPath(r.x - 1.5, r.y - 1.5, Math.max(0, r.w + 3), Math.max(0, r.h + 3), 5.5, barEnd(r.value, horizontal, outer), horizontal)}
            fill="none" stroke="var(--foreground,#09090b)" strokeWidth={2}
            style={{ filter: "drop-shadow(0 3px 4px rgba(0,0,0,.35))" }} />
        );
      })}
    </g>
  );
}
(BarSelection as any).__chartNonSeries = true;
(BarSelection as any).__isPostOverlay = true;

/** Selected point + the series segment through it (neighbour to neighbour),
 * for line/area. Area also fills the slice under that segment, so the
 * highlight follows the datum shape instead of a vertical box. */
function SeriesSelection({ dataKey, color, selected, area }: {
  dataKey: string; color: string; selected: number[]; area?: boolean;
}) {
  const ctx = useChartStable();
  const yScale = useSettledYScale();
  const pts = ctx.data.map((row, i) => {
    const v = Number(row[dataKey]);
    return Number.isFinite(v) ? { i, x: ctx.xScale(ctx.xAccessor(row)), y: yScale(v) } : null;
  });
  const base = yScale(Math.max(0, yScale.domain()[0]));
  return (
    <g pointerEvents="none" aria-hidden="true">
      {selected.map((idx) => {
        const p = pts[idx];
        if (!p) return null;
        const seg = [pts[idx - 1], p, pts[idx + 1]].filter(Boolean) as { x: number; y: number }[];
        const line = seg.map((s) => `${s.x},${s.y}`).join(" ");
        return (
          <g key={idx} style={{ filter: `drop-shadow(0 0 5px ${color})` }}>
            {area && seg.length > 1 ? (
              <polygon points={`${seg[0].x},${base} ${line} ${seg[seg.length - 1].x},${base}`}
                fill={color} fillOpacity={0.35} stroke="none" />
            ) : null}
            {seg.length > 1 ? (
              <polyline points={line} fill="none" stroke={color} strokeWidth={5}
                strokeLinecap="round" strokeLinejoin="round" />
            ) : null}
            <circle cx={p.x} cy={p.y} r={6.5} fill="var(--background,#fff)" stroke={color} strokeWidth={3} />
            <circle cx={p.x} cy={p.y} r={2.2} fill={color} stroke="none" />
          </g>
        );
      })}
    </g>
  );
}
(SeriesSelection as any).__chartNonSeries = true;
(SeriesSelection as any).__isPostOverlay = true;

const empty = (
  <div
    style={{
      ...FILL,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      color: "var(--chart-label, var(--muted-foreground))",
      fontSize: 12,
    }}
  >
    No data
  </div>
);

/* ------------------------------------------------------------------ area */
function renderArea(d: Data, design: string): React.ReactNode {
  const rows = monthRows(d);
  if (!rows.length) return empty;
  const has = matcher(design);
  const minimal = has("minimal", "clean");
  const curve = has("step")
    ? curveStep
    : has("smooth", "natural")
      ? curveNatural
      : has("linear", "sharp")
        ? curveLinear
        : curveMonotoneX;
  const solid = has("solid", "flat");
  const invoice = hasInvoice(rows);
  return (
    <AreaChart
      data={rows as any}
      aspectRatio=""
      style={FILL}
      margin={marginR(invoice && !minimal)}
    >
      {!minimal && <Grid horizontal />}
      <Area
        dataKey="revenue"
        fill={C[0]}
        stroke={C[0]}
        curve={curve}
        fillOpacity={minimal ? 0.12 : solid ? 0.85 : has("glow", "neon") ? 0.55 : 0.42}
        gradientToOpacity={solid ? 0.85 : 0}
        strokeWidth={has("glow", "neon") ? 3.5 : minimal ? 1.5 : 2.5}
        showMarkers={has("dots", "marker", "point")}
        markers={{ radius: 4, strokeWidth: 2, ringGap: 2 } as any}
        {...(has("dashed", "dash")
          ? { dashFromIndex: 0, dashArray: "7 5" }
          : {})}
      />
      {invoice && (
        <Area
          dataKey="invoice"
          yAxisId="right"
          fill={C[2]}
          stroke={C[2]}
          curve={curve}
          fillOpacity={solid ? 0.5 : 0.25}
          gradientToOpacity={solid ? 0.5 : 0}
          strokeWidth={2}
          showMarkers={has("dots", "marker", "point")}
        />
      )}
      {!minimal && <YAxis yAxisId="left" formatValue={compact} />}
      {!minimal && invoice && (
        <YAxis yAxisId="right" orientation="right" formatValue={compact} />
      )}
      <XAxis numTicks={TICKS as any} labels={xLabels(rows)} />
      {d.selectedIndices?.length ? <SeriesSelection dataKey="revenue" color={C[0]} selected={selInRows(d, rows.length)} area /> : null}
      <ChartTooltip content={tipContent(d, invoice ? [["revenue", 0, C[0]], ["invoice", 1, C[2]]] : [["revenue", 0, C[0]]])} />
    </AreaChart>
  );
}

/* ------------------------------------------------------------------- bar */
/* Real-data bar: every category x every series. Grouped by default,
 * stacked when the design says so; value labels always on; series legend
 * hover dims the other series (bklit legend-hover), category hover dims
 * the other categories (bklit bar hover). */
function BarReal({ d, design }: { d: Data; design: string }) {
  const [legendHover, setLegendHover] = React.useState<number | null>(null);
  // Measured card height: the plot margins compress at fit-to-page
  // height instead of the fixed label band eating the whole card.
  const hostRef = React.useRef<HTMLDivElement>(null);
  const [hostH, setHostH] = React.useState(0);
  React.useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setHostH(el.clientHeight));
    ro.observe(el);
    setHostH(el.clientHeight);
    return () => ro.disconnect();
  }, []);
  const has = matcher(design);
  const horizontal = has("horizontal");
  const percent = has("100%");
  const stacked = has("stack") || percent;
  const rowsIn = d.rows ?? [];
  const seriesCount = Math.max(1, d.series?.length ?? 0, ...rowsIn.map((r) => r.values.length));
  const keys = Array.from({ length: seriesCount }, (_, j) => `s${j}`);
  const names = keys.map((_, j) => d.series?.[j] || `Series ${j + 1}`);
  const rows = rowsIn.map((r, i) => {
    const row: Record<string, unknown> = {
      // zero-width suffix keeps duplicate category labels distinct bands
      name: shortCat(r.label) + "\u200b".repeat(i),
      fullName: shortCat(r.label), label: shortCat(r.label),
      color: seriesColor(i),
    };
    // 100% stacked identity: segments are shares of the category
    // total (positive and negative stacks separately, like Power BI),
    // while the tooltip still carries the real value.
    const posTotal = r.values.reduce((sum, v) => sum + Math.max(0, v || 0), 0);
    const negTotal = r.values.reduce((sum, v) => sum + Math.min(0, v || 0), 0);
    (d.tooltipSeries ?? []).forEach((sr, j) => { row[`tip_${j}`] = sr.values[i] ?? 0; });
    keys.forEach((k, j) => {
      const raw = r.values[j] ?? 0;
      row[`raw_${k}`] = raw;
      row[k] = percent ? (raw > 0 && posTotal ? (raw / posTotal) * 100 : raw < 0 && negTotal ? (raw / Math.abs(negTotal)) * 100 : 0) : raw;
    });
    return row;
  });
  if (!rows.length) return empty;
  const fmt = (j: number, v: number) => {
    if (percent) return `${Math.round(v * 10) / 10}%`;
    const full = d.formatValue ? d.formatValue(j, v) : compact(v);
    if (full.length <= 9) return full;
    const prefix = full.startsWith("$") ? "$" : "";
    return prefix + compact(v);
  };
  const stackGap = stacked ? 2 : 0;
  // Grouped measures on wildly different scales (order count beside
  // revenue) get a secondary axis; stacked/percent segments share a
  // total and always stay on one axis.
  const assignment = stacked ? keys.map(() => 0)
    : axisAssignment(keys.map((_, j) => rowsIn.map((r) => r.values[j] ?? 0)));
  const axisIds = assignment.map((axis) => (axis === 1 ? "right" : "left"));
  const secondary = usesSecondaryAxis(assignment);
  const longestLabel = Math.max(...rowsIn.map((r) => shortCat(r.label).length), 4);
  // Label width from the drawn values: percent shares, not the raw
  // measure (a raw 480000 read as "480000%" and ate the plot width).
  const longestValue = Math.max(...rows.flatMap((row) => keys.map((k, j) => fmt(j, Number(row[k]) || 0).length)), 4);
  // Rotated category labels drop ~length*sin(32deg) below the plot:
  // reserve that band instead of clipping them at the card edge —
  // compressed by the measured height (barPlotMargins), so a
  // fit-to-page card keeps a real plot instead of a strip.
  const legendH = seriesCount > 1 ? 24 : 0;
  const plotMargins = barPlotMargins(Math.max(0, hostH - legendH), longestLabel);
  const patternId = `bar-pattern-${d.__uid ?? 0}`;
  const pattern = has("pattern", "stripe", "hatch", "dots") && seriesCount === 1;
  const glow = has("glow", "neon", "gradient");
  // Design identity: Rounded rounds the value end more, Sharp is
  // square, the default column is a column (small top radius).
  const lineCap = has("sharp", "square", "flat") ? 0 : has("rounded") ? 8 : 4;
  return (
    <div ref={hostRef} style={{ ...FILL, display: "flex", flexDirection: "column", position: "relative", ["--popover" as any]: "var(--chart-tooltip-background,#111827)", ["--popover-foreground" as any]: "var(--chart-tooltip-foreground,#f9fafb)" }}>
      {fillStyleTag}
      {seriesCount > 1 ? (
        <div style={{ flex: "none", display: "flex", flexWrap: "wrap", gap: "2px 14px", justifyContent: "center", padding: "2px 8px 4px", maxHeight: 46, overflowY: "auto", fontSize: 11, color: "var(--chart-label,#52616d)" }}>
          {names.map((name, j) => (
            <span key={name + j}
              {...(d.legendSeries ? { "data-legend-series": j, "data-legend-label": name, title: `Filter by ${name}` } : {})}
              onMouseEnter={() => setLegendHover(j)} onMouseLeave={() => setLegendHover(null)}
              style={{ display: "inline-flex", alignItems: "center", gap: 5, cursor: d.legendSeries ? "pointer" : "default", opacity: legendHover === null || legendHover === j ? 1 : 0.4, fontWeight: legendHover === j ? 700 : 400, transition: "opacity .15s" }}>
              <span style={{ width: 10, height: 10, borderRadius: 3, background: seriesColor(j), display: "inline-block", flexShrink: 0 }} />
              {name}{secondary && assignment[j] === 1 ? (horizontal ? " (top axis)" : " (right axis)") : ""}
            </span>
          ))}
        </div>
      ) : null}
      <div style={{ flex: 1, minHeight: 0, ...(glow ? { filter: "drop-shadow(0 0 10px color-mix(in oklch, var(--chart-1) 45%, transparent))" } : {}) }}>
        <ChartLegendHoverProvider hoveredIndex={legendHover} onHoverChange={setLegendHover}>
          <BarChart
            data={rows as any}
            xDataKey="name"
            aspectRatio=""
            className={FILL_CLS}
            orientation={horizontal ? "horizontal" : "vertical"}
            stacked={stacked}
            stackGap={stackGap}
            barGap={rows.length > 24 ? 0.12 : 0.2}
            margin={horizontal
              ? { top: secondary ? 34 : 10, right: Math.min(120, Math.max(52, longestValue * 6.4 + 14)), bottom: 28, left: Math.min(200, Math.max(64, longestLabel * 6.2 + 12)) }
              : { top: plotMargins.top, right: secondary ? 56 : 20, bottom: plotMargins.bottom, left: secondary ? 58 : 20 }}
          >
            {pattern && <PatternPreset id={patternId} preset="diagonal-up" color={C[3]} opacity={0.85} />}
            <Grid horizontal={!horizontal} vertical={horizontal} fadeHorizontal={!horizontal} fadeVertical={horizontal} />
            {keys.map((k, j) => (
              <Bar key={k} dataKey={k} yAxisId={axisIds[j]}
                colorKey={seriesCount === 1 && !pattern ? "color" : undefined}
                fill={seriesColor(j)} stroke={seriesColor(j)}
                lineCap={lineCap as any} stackGap={stackGap}
                {...(pattern ? { pattern: `url(#${patternId})` } : {})} />
            ))}
            {horizontal ? (
              <>
                <BarYAxis maxLabels={rows.length} />
                <BarXAxis formatValue={percent ? (v: number) => `${Math.round(v)}%` : (v: number) => fmt(assignment.indexOf(0), v)} />
                {secondary ? <BarXAxis yAxisId="right" position="top" formatValue={(v: number) => fmt(assignment.indexOf(1), v)} /> : null}
              </>
            ) : (
              <>
                {secondary ? <YAxis yAxisId="left" formatValue={(v: number) => fmt(assignment.indexOf(0), v)} /> : null}
                {secondary ? <YAxis yAxisId="right" orientation="right" formatValue={(v: number) => fmt(assignment.indexOf(1), v)} /> : null}
                <BarXAxis maxLabels={rows.length <= 16 ? rows.length : 16} />
              </>
            )}
            <BarValueLabels keys={keys} format={fmt} stackGap={stackGap} axisIds={axisIds} />
            {d.selectedIndices?.length ? <BarSelection keys={keys} selected={d.selectedIndices} stackGap={stackGap} axisIds={axisIds} /> : null}
            <ChartTooltip content={percent
              ? ({ point }: { point: Record<string, unknown> }) => (
                  <TooltipContent
                    title={String(point.label ?? point.fullName ?? point.name ?? "")}
                    rows={[
                      ...keys.map((k, j) => [k, j] as const).filter(([k]) => point[k] != null).map(([k, j]) => ({
                        color: seriesColor(j),
                        label: names[j],
                        value: `${d.formatValue ? d.formatValue(j, Number(point[`raw_${k}`] ?? 0)) : compact(Number(point[`raw_${k}`] ?? 0))} · ${Math.round(Number(point[k]) * 10) / 10}%`,
                      })),
                      ...(d.tooltipSeries ?? []).map((sr, j) => ({ sr, j }))
                        .filter(({ j }) => point[`tip_${j}`] != null)
                        .map(({ sr, j }) => ({
                          color: "#8a94a6", label: sr.name,
                          value: d.formatTooltipValue ? d.formatTooltipValue(j, Number(point[`tip_${j}`])) : compact(Number(point[`tip_${j}`])),
                        })),
                    ]}
                  />
                )
              : tipContent(d, keys.map((k, j) => [k, j, seriesColor(j)] as [string, number, string]))} />
          </BarChart>
        </ChartLegendHoverProvider>
      </div>
    </div>
  );
}
function renderBar(d: Data, design: string): React.ReactNode {
  if (d.realData && d.rows?.length) return <BarReal d={d} design={design} />;
  const has = matcher(design);
  const horizontal = has("horizontal");
  // horizontal reads best with destination names; vertical with categories
  const source: [string, number][] = horizontal
    ? (d.dests?.length ? d.dests : d.cats || []).map(([k, v]) => [
        d.destNames?.[k] || k,
        v,
      ])
    : d.cats?.length
      ? d.cats
      : (d.months || [])
          .slice(-LAST_MONTHS)
          .map(
            ([label, revenue]) =>
              [fmtLabel(label), revenue] as [string, number],
          );
  const rows = top6Other(source).map(([name, value], i) => ({
    // Full category names: BarXAxis rotates labels that outgrow their band.
    name: name + '\u200b'.repeat(i),
    fullName: name,
    label: name,
    value,
    color: name === "Other" ? C[4] : C[i % C.length],
  }));
  if (!rows.length) return empty;
  // Selection indices address the source categories; catalog rows are
  // top-6 sorted, so remap by label before outlining.
  const selRows = (d.selectedIndices ?? [])
    .map((idx) => rows.findIndex((r) => r.fullName === source[idx]?.[0]))
    .filter((i) => i >= 0);

  const patternId = `bar-pattern-${d.__uid ?? nextId("x")}`;
  const gradientId = `bar-gradient-${d.__uid ?? nextId("x")}`;
  const pattern = has("pattern", "stripe", "hatch", "dots");
  const glow = has("glow", "neon", "gradient");
  const lineCap = has("sharp", "square", "flat") ? 0 : has("rounded") ? 8 : 4;

  return (
    <div style={{ ...FILL, position: "relative", ["--popover" as any]: "var(--chart-tooltip-background,#111827)", ["--popover-foreground" as any]: "var(--chart-tooltip-foreground,#f9fafb)" }}>
      {fillStyleTag}
      <BarChart
        data={rows as any}
        xDataKey="name"
        aspectRatio=""
        className={FILL_CLS}
        orientation={horizontal ? "horizontal" : "vertical"}
        margin={
          horizontal
            ? { top: 12, right: 32, bottom: 28, left: Math.min(170, Math.max(96, Math.max(...rows.map((r) => r.fullName.length), 4) * 6.2 + 12)) }
            : { top: 16, right: 28, bottom: Math.round(Math.min(140, Math.max(58, 20 + Math.max(...rows.map((r) => r.fullName.length), 4) * 6.4 * 0.53))), left: 58 }
        }
      >
        {pattern && (
          <PatternPreset
            id={patternId}
            preset="diagonal-up"
            color={C[3]}
            opacity={0.85}
          />
        )}
        {glow && (
          <LinearGradient
            id={gradientId}
            from={C[3]}
            to={C[0]}
            fromOpacity={0.95}
            toOpacity={0.75}
          />
        )}
        <Grid
          horizontal={!horizontal}
          vertical={horizontal}
          fadeHorizontal={!horizontal}
          fadeVertical={horizontal}
        />
        {has("lollipop") ? (
          <BarLollipop
            dataKey="value"
            colorKey="color"
            fill={C[0]}
            stroke={C[0]}
            radius={7}
            stemStroke={C[0]}
            stemDasharray={has("dashed", "dash") ? "4,4" : ""}
          />
        ) : (
          <Bar
            dataKey="value"
            colorKey={glow || pattern ? undefined : "color"}
            fill={glow ? `url(#${gradientId})` : C[0]}
            stroke={C[0]}
            lineCap={lineCap as any}
            {...(pattern ? { pattern: `url(#${patternId})` } : {})}
            {...(glow
              ? { insideStrokeWidth: 1.5, insideStroke: C[0] }
              : {})}
            showValue={has("label", "value")}
            valueLabelFormatter={(v: number) => (d.formatValue ? d.formatValue(0, v) : compact(v))}
          />
        )}
        {selRows.length ? <BarSelection keys={["value"]} selected={selRows} /> : null}
        {horizontal ? (
          <>
            <BarYAxis maxLabels={20} />
            <BarXAxis formatValue={compact} />
          </>
        ) : (
          <BarXAxis maxLabels={7} />
        )}
        <ChartTooltip content={tipContent(d, [["value", 0, C[0]]])} />
      </BarChart>
    </div>
  );
}

/* ------------------------------------------------------------------ line */
function lineProps(has: (...w: string[]) => boolean) {
  return {
    curve: has("step")
      ? curveStep
      : has("smooth", "natural")
        ? curveNatural
        : has("linear", "sharp")
          ? curveLinear
          : curveMonotoneX,
    strokeWidth: has("glow", "neon") ? 3 : has("minimal", "clean") ? 1.5 : 2.5,
    glow: has("glow", "neon"),
    showMarkers: has("dots", "marker", "point"),
    markers: { radius: 4, strokeWidth: 2, ringGap: 2 } as any,
    fadeEdges: !has("solid", "flat", "minimal", "clean"),
    ...(has("gradient", "glow", "neon")
      ? { strokeGradient: [C[0], C[3]] as any }
      : {}),
    ...(has("dashed", "dash") ? { strokeDasharray: "7 5" } : {}),
  };
}

function renderLine(d: Data, design: string): React.ReactNode {
  const rows = monthRows(d);
  if (!rows.length) return empty;
  const has = matcher(design);
  const minimal = has("minimal", "clean");
  const invoice = hasInvoice(rows);
  return (
    <LineChart
      data={rows as any}
      aspectRatio=""
      style={FILL}
      margin={marginR(invoice && !minimal)}
    >
      {!minimal && <Grid horizontal />}
      <Line dataKey="revenue" stroke={C[0]} {...lineProps(has)} />
      {invoice && (
        <Line
          dataKey="invoice"
          yAxisId="right"
          stroke={C[2]}
          curve={curveMonotoneX}
          strokeWidth={2}
          showMarkers={has("dots", "marker", "point")}
          {...(has("dashed", "dash") ? { strokeDasharray: "4 4" } : {})}
        />
      )}
      {!minimal && <YAxis yAxisId="left" formatValue={compact} />}
      {!minimal && invoice && (
        <YAxis yAxisId="right" orientation="right" formatValue={compact} />
      )}
      <XAxis numTicks={TICKS as any} labels={xLabels(rows)} />
      {d.selectedIndices?.length ? <SeriesSelection dataKey="revenue" color={C[0]} selected={selInRows(d, rows.length)} /> : null}
      <ChartTooltip content={tipContent(d, invoice ? [["revenue", 0, C[0]], ["invoice", 1, C[2]]] : [["revenue", 0, C[0]]])} />
    </LineChart>
  );
}

/* -------------------------------------------------------------- composed */
function renderComposed(d: Data, design: string): React.ReactNode {
  const rows = monthRows(d);
  if (!rows.length) return empty;
  const has = matcher(design);
  const minimal = has("minimal", "clean");
  const gradientId = nextId("composed-gradient");
  const glow = has("glow", "neon", "powerviz");
  const invoice = hasInvoice(rows);
  return (
    <ComposedChart
      data={rows as any}
      aspectRatio=""
      style={FILL}
      margin={{ top: 18, right: invoice && !minimal ? 58 : 24, bottom: 28, left: 58 }}
      maxBarSize={42}
      yDomains={
        {
          left: ([, max]: [number, number]) =>
            [0, max * 1.08] as [number, number],
          // Right axis zooms to the invoice range: a zero baseline
          // flattened its variation into a straight line (FMCG).
          right: () => {
            const vs = rows.map((r) => r.invoice).filter((v) => Number.isFinite(v));
            const lo = Math.min(...vs, 0);
            const hi = Math.max(...vs, 1);
            const range = Math.max(hi - lo, hi * 0.05, 1);
            return [Math.max(0, lo - range * 0.35), hi + range * 0.35] as [number, number];
          },
        } as any
      }
    >
      {(has("pattern", "gradient") || glow) && (
        <LinearGradient
          id={gradientId}
          from={C[3]}
          to={C[0]}
          fromOpacity={0.9}
          toOpacity={0.65}
        />
      )}
      {!minimal && <Grid horizontal />}
      {has("lollipop", "dots", "marker") ? (
        <Scatter
          dataKey="revenue"
          yAxisId="left"
          fill={C[0]}
          stroke={C[0]}
          radius={5}
          strokeWidth={2}
          ringGap={2}
        />
      ) : (
        <SeriesBar
          dataKey="revenue"
          yAxisId="left"
          radius={has("sharp", "square", "flat") ? 0 : has("rounded") ? 8 : 4}
          fill={
            has("pattern", "gradient") || glow
              ? `url(#${gradientId})`
              : `color-mix(in oklch, ${C[0]} 72%, transparent)`
          }
          stroke={C[0]}
        />
      )}
      {invoice && (
        <Line
          dataKey="invoice"
          yAxisId="right"
          stroke={C[2]}
          curve={has("step") ? curveStep : curveMonotoneX}
          strokeWidth={2.5}
          glow={glow}
          showMarkers={has("dots", "marker", "point")}
          {...(glow ? { strokeGradient: [C[2], C[3]] as any } : {})}
          {...(has("dashed", "dash") ? { strokeDasharray: "7 5" } : {})}
        />
      )}
      {!minimal && <YAxis yAxisId="left" formatValue={compact} />}
      {!minimal && invoice && (
        <YAxis yAxisId="right" orientation="right" formatValue={compact} />
      )}
      <XAxis numTicks={TICKS as any} labels={xLabels(rows as MonthRow[])} />
      <ChartTooltip content={tipContent(d, invoice ? [["revenue", 0, C[0]], ["invoice", 1, C[2]]] : [["revenue", 0, C[0]]])} />
    </ComposedChart>
  );
}

/* ----------------------------------------------------------- candlestick */
function renderCandlestick(d: Data, design: string): React.ReactNode {
  const months = d.months || [];
  if (!months.length) return empty;
  const has = matcher(design);
  const minimal = has("minimal", "clean");
  // OHLC synthesised from revenue: open = previous close, wicks ±4%
  const rows = months
    .map(([label, revenue], i) => {
      const open = i === 0 ? revenue * 0.97 : months[i - 1][1];
      const close = revenue;
      return {
        date: parseMonth(label),
        label,
        revenue,
        invoice: 0,
        pnl: 0,
        open,
        close,
        high: Math.max(open, close) * 1.04,
        low: Math.min(open, close) * 0.96,
      };
    })
    .slice(-LAST_MONTHS);
  const patternPos = nextId("candle-pattern-pos");
  const patternNeg = nextId("candle-pattern-neg");
  const gradPos = nextId("candle-grad-pos");
  const gradNeg = nextId("candle-grad-neg");
  const pattern = has("pattern", "stripe", "hatch");
  const glow = has("glow", "neon", "gradient");
  return (
    <CandlestickChart
      data={rows as any}
      aspectRatio=""
      style={FILL}
      margin={MARGIN}
      candleGap={0.35}
    >
      {pattern && (
        <>
          <PatternPreset id={patternPos} preset="diagonal-up" color={C[3]} />
          <PatternPreset id={patternNeg} preset="diagonal-down" color={C[0]} />
        </>
      )}
      {glow && (
        <>
          <LinearGradient id={gradPos} from={C[1]} to={C[0]} />
          <LinearGradient id={gradNeg} from={C[4]} to={C[3]} />
        </>
      )}
      {!minimal && (
        <Grid
          horizontal
          {...(has("dashed", "dash") ? { strokeDasharray: "4,4" } : {})}
        />
      )}
      <Candlestick
        positiveFill={glow ? `url(#${gradPos})` : C[1]}
        negativeFill={glow ? `url(#${gradNeg})` : C[4]}
        fadedOpacity={0.25}
        {...(pattern
          ? {
              bodyPatternPositive: `url(#${patternPos})`,
              bodyPatternNegative: `url(#${patternNeg})`,
            }
          : {})}
        {...(has("sharp", "outline")
          ? { insideStrokeWidth: 1.5 }
          : {})}
      />
      {!minimal && <YAxis formatValue={compact} />}
      <XAxis numTicks={TICKS as any} labels={xLabels(rows)} />
      <ChartTooltip showCrosshair={false} showDots={false} content={tipContent(d, [["revenue", 0, C[0]]])} />
    </CandlestickChart>
  );
}

/* --------------------------------------------------------------- scatter */
/** Real scatter: x = series 1, y = series 2, bubble size = series 3
 * (one series: numeric label or index on x). Every point drawn on real
 * linear domains — the bklit ScatterChart x scale is time-only, so the
 * real path is a measured SVG with the catalog designs (Bubble / Dots /
 * Ring / Glow), hover nearest-point dim + tooltip, selection ring on the
 * point shape, and a counting header. */
function ScatterReal({ d, design }: { d: Data; design: string }) {
  const [hover, setHover] = React.useState<{ i: number; x: number; y: number } | null>(null);
  const ref = React.useRef<HTMLDivElement>(null);
  const [box, setBox] = React.useState<[number, number]>([0, 0]);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const apply = () => setBox((prev) =>
      prev[0] === el.clientWidth && prev[1] === el.clientHeight
        ? prev : [el.clientWidth, el.clientHeight]);
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    apply();
    return () => ro.disconnect();
  }, []);
  const rowsIn = d.rows ?? [];
  const nSeries = Math.max(1, d.series?.length ?? 0,
    ...rowsIn.map((r) => r.values.length));
  const has = matcher(design);
  const ring = has("ring");
  const glow = has("glow", "neon", "gradient");
  const dots = has("dots", "minimal", "clean");
  const labelNums = rowsIn.map((r) => Number(String(r.label).replace(/,/g, "")));
  const xFromLabel = nSeries < 2 && labelNums.every((v) => Number.isFinite(v));
  const xs = rowsIn.map((r, i) =>
    nSeries > 1 ? r.values[0] ?? 0 : xFromLabel ? labelNums[i] : i + 1);
  const ys = rowsIn.map((r) => (nSeries > 1 ? r.values[1] ?? 0 : r.values[0] ?? 0));
  const sizes = nSeries > 2 ? rowsIn.map((r) => Math.abs(r.values[2] ?? 0)) : null;
  const sizeMax = sizes ? Math.max(...sizes, 1e-9) : 1;
  const xName = nSeries > 1 ? d.series?.[0] || "Series 1" : xFromLabel ? "Category" : "Index";
  const yName = nSeries > 1 ? d.series?.[1] || "Series 2" : d.series?.[0] || "Series 1";
  const fmt = (j: number, v: number) => (d.formatValue ? d.formatValue(j, v) : compact(v));
  const fmtShort = (j: number, v: number) => {
    const full = fmt(j, v);
    if (full.length <= 9) return full;
    const prefix = full.match(/^[^\d\-.,\s]+/)?.[0] ?? "";
    return prefix + compact(v);
  };
  const width = box[0] || 430;
  const height = Math.max(60, (box[1] || 250) - 38);
  const pad = (lo: number, hi: number) => {
    const span = hi - lo || Math.abs(hi) || 1;
    return [lo - span * 0.07, hi + span * 0.07] as const;
  };
  const [xlo, xhi] = pad(Math.min(...xs), Math.max(...xs));
  const [ylo, yhi] = pad(Math.min(...ys), Math.max(...ys));
  const L = 56, R = 16, T = 22, B = 30;
  const pw = Math.max(20, width - L - R);
  const ph = Math.max(20, height - T - B);
  const X = (v: number) => L + (pw * (v - xlo)) / (xhi - xlo || 1);
  const Y = (v: number) => T + ph - (ph * (v - ylo)) / (yhi - ylo || 1);
  const baseR = dots ? 3.5 : ring ? 6 : 5.5;
  const points = rowsIn.map((_r, i) => ({
    i, x: X(xs[i]), y: Y(ys[i]),
    r: sizes ? 3.5 + 9 * Math.sqrt(sizes[i] / sizeMax) : baseR,
    color: seriesColor(i),
  }));
  const sel = new Set(d.selectedIndices ?? []);
  const total = ys.reduce((s, v) => s + v, 0);
  const headIdx = hover?.i ?? (sel.size ? [...sel][0] : null);
  const headValue = headIdx !== null && rowsIn[headIdx] ? ys[headIdx] : total;
  const headLabel = headIdx !== null && rowsIn[headIdx] ? rowsIn[headIdx].label : yName;
  const prefix = d.formatValue
    ? d.formatValue(nSeries > 1 ? 1 : 0, 1234.5).match(/^[^\d\-.,\s]+/)?.[0]
    : undefined;
  const placed: { x: number; y: number; w: number }[] = [];
  const pointLabels = points.length <= 16 ? points.map((pt) => {
    const text = rowsIn[pt.i].label.length > 16
      ? rowsIn[pt.i].label.slice(0, 15) + "…" : rowsIn[pt.i].label;
    const tw = text.length * 5.2;
    const lx = Math.min(Math.max(pt.x + pt.r + 3, L), width - 8 - tw);
    const ly = Math.max(T + 6, pt.y - 8);
    if (placed.some((q) => Math.abs(q.y - ly) < 11 && lx < q.x + q.w + 4 && q.x < lx + tw + 4))
      return null;
    placed.push({ x: lx, y: ly, w: tw });
    return { pt, text, lx, ly };
  }).filter(Boolean) as { pt: typeof points[0]; text: string; lx: number; ly: number }[] : [];
  const nearest = (e: React.PointerEvent) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    let best = -1, bestDist = Infinity;
    for (const pt of points) {
      const dist = Math.hypot(pt.x - mx, pt.y - my);
      if (dist < bestDist) { bestDist = dist; best = pt.i; }
    }
    setHover(best >= 0 ? { i: best, x: mx, y: my } : null);
  };
  return (
    <div ref={ref} style={{ ...FILL, position: "relative", display: "flex", flexDirection: "column", ["--popover" as any]: "var(--chart-tooltip-background,#111827)", ["--popover-foreground" as any]: "var(--chart-tooltip-foreground,#f9fafb)" }}>
      <style>{`@keyframes bklit-scatter-in{from{opacity:0;transform:scale(.4)}to{opacity:1;transform:scale(1)}}`}</style>
      <div style={{ flex: "none", height: 38, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", lineHeight: 1.15, overflow: "hidden", padding: "0 8px" }}>
        <ChartStatFlow
          value={Number.isFinite(headValue) ? headValue : 0}
          label={headLabel.length > 64 ? headLabel.slice(0, 63) + "…" : headLabel}
          prefix={prefix}
          formatOptions={{ notation: "compact", maximumFractionDigits: 1 } as any}
          valueClassName="text-xl font-bold" labelClassName="text-[11px]" />
      </div>
      <div style={{ flex: 1, minHeight: 0, position: "relative" }}
        onPointerMove={nearest} onPointerLeave={() => setHover(null)}>
        <svg width="100%" height="100%" viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none" style={{ display: "block", ...(glow ? { filter: "drop-shadow(0 0 7px color-mix(in oklch, var(--chart-1) 50%, transparent))" } : {}) }}>
          <defs>
            <linearGradient id={`scatter-grad-${d.__uid ?? 0}`} x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stopColor={C[4]} />
              <stop offset="100%" stopColor={C[1]} />
            </linearGradient>
          </defs>
          <text x={L} y={12} fontSize={10} fontWeight={600} fill="var(--chart-label,#52616d)">
            {yName.length > 28 ? yName.slice(0, 27) + "…" : yName}
          </text>
          <text x={width - R} y={12} textAnchor="end" fontSize={10} fontWeight={600} fill="var(--chart-label,#52616d)">
            {xName.length > 28 ? xName.slice(0, 27) + "…" : xName}
          </text>
          {Array.from({ length: 5 }, (_, k) => {
            const xv = xlo + ((xhi - xlo) * k) / 4;
            const yv = ylo + ((yhi - ylo) * k) / 4;
            return (
              <g key={k}>
                <line x1={X(xv)} y1={T} x2={X(xv)} y2={T + ph} stroke="var(--chart-grid,#e5e7eb)" />
                <line x1={L} y1={Y(yv)} x2={L + pw} y2={Y(yv)} stroke="var(--chart-grid,#e5e7eb)" />
                <text x={X(xv)} y={height - 8} textAnchor="middle" fontSize={10} fill="var(--chart-label,#52616d)">
                  {fmtShort(0, xv)}
                </text>
                <text x={L - 6} y={Y(yv)} textAnchor="end" dominantBaseline="middle" fontSize={10} fill="var(--chart-label,#52616d)">
                  {fmtShort(nSeries > 1 ? 1 : 0, yv)}
                </text>
              </g>
            );
          })}
          {points.map((pt) => {
            const dim = hover !== null && hover.i !== pt.i;
            const selected = sel.has(pt.i);
            return (
              <g key={pt.i} opacity={dim ? 0.22 : 1}
                style={{
                  transition: "opacity .15s", transformBox: "fill-box", transformOrigin: "center",
                  animation: `bklit-scatter-in .45s ease ${Math.min(pt.i * 35, 700)}ms both`,
                }}>

                {ring ? (
                  <>
                    <circle cx={pt.x} cy={pt.y} r={pt.r + 2.5} fill="none"
                      stroke={glow ? `url(#scatter-grad-${d.__uid ?? 0})` : pt.color} strokeWidth={2} />
                    <circle cx={pt.x} cy={pt.y} r={Math.max(2, pt.r - 1.5)}
                      fill={glow ? `url(#scatter-grad-${d.__uid ?? 0})` : pt.color} opacity={0.9} />
                  </>
                ) : (
                  <circle cx={pt.x} cy={pt.y} r={pt.r}
                    fill={glow ? `url(#scatter-grad-${d.__uid ?? 0})` : pt.color}
                    opacity={0.88} stroke="var(--background,#fff)" strokeWidth={1} />
                )}
                {(selected || hover?.i === pt.i) && (
                  <circle cx={pt.x} cy={pt.y} r={pt.r + (ring ? 6.5 : 4)} fill="none"
                    stroke="var(--foreground,#09090b)" strokeWidth={2}
                    style={{ filter: "drop-shadow(0 3px 4px rgba(0,0,0,.35))" }} />
                )}
              </g>
            );
          })}
          {pointLabels.map(({ pt, text, lx, ly }) => (
            <text key={pt.i} x={lx} y={ly} fontSize={9} fill="var(--chart-label,#52616d)"
              opacity={hover !== null && hover.i !== pt.i ? 0.25 : 1} pointerEvents="none">
              {text}
            </text>
          ))}
        </svg>
        {hover && rowsIn[hover.i] && (
          <div style={{
            position: "absolute", left: 0, top: 0, zIndex: 8, pointerEvents: "none",
            transform: `translate(${hover.x}px,${hover.y}px) translate(${hover.x > width * 0.62 ? "calc(-100% - 14px)" : "14px"},14px)`,
            background: "var(--chart-tooltip-background,#111827)",
            color: "var(--chart-tooltip-foreground,#f9fafb)",
            borderRadius: 10, padding: "8px 10px", fontSize: 11, lineHeight: 1.45,
            boxShadow: "0 8px 24px rgba(0,0,0,.28)", maxWidth: 280,
          }}>
            <div style={{ fontWeight: 700, marginBottom: 2 }}>{rowsIn[hover.i].label}</div>
            {Array.from({ length: nSeries }, (_, j) => (
              <div key={j} style={{ display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" }}>
                <i style={{ width: 8, height: 8, borderRadius: 2, background: seriesColor(j), flex: "none" }} />
                <span style={{ opacity: 0.75 }}>{d.series?.[j] || `Series ${j + 1}`}</span>
                <b style={{ marginLeft: "auto", paddingLeft: 12 }}>{fmt(j, rowsIn[hover.i].values[j] ?? 0)}</b>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function renderScatter(d: Data, design: string): React.ReactNode {
  if (d.realData && d.rows?.length) return <ScatterReal d={d} design={design} />;
  const rows = monthRows(d);
  if (!rows.length) return empty;
  const has = matcher(design);
  const minimal = has("minimal", "clean");
  const ring = has("ring", "glow", "neon", "dots", "marker");
  const invoice = hasInvoice(rows);
  return (
    <div style={{ ...FILL, position: "relative", ["--popover" as any]: "var(--chart-tooltip-background,#111827)", ["--popover-foreground" as any]: "var(--chart-tooltip-foreground,#f9fafb)" }}>
      {fillStyleTag}
      <ScatterChart
        data={rows as any}
        aspectRatio=""
        className={FILL_CLS}
        margin={marginR(invoice && !minimal)}
        formatXLabel={fmtMonth}
      >
        {!minimal && <Grid horizontal />}
        <Scatter
          dataKey="revenue"
          fill={C[0]}
          stroke={C[0]}
          radius={minimal ? 3.5 : ring ? 6 : 5}
          strokeWidth={ring ? 2 : 0}
          ringGap={2}
          inactiveMode={has("blur") ? "blur" : "opacity"}
          {...(has("gradient", "glow", "neon")
            ? { yGradient: { from: C[4], to: C[1] } }
            : {})}
        />
        {invoice && (
          <Scatter
            dataKey="invoice"
            yAxisId="right"
            fill={C[2]}
            stroke={C[2]}
            radius={minimal ? 3 : 4.5}
            strokeWidth={ring ? 2 : 0}
            ringGap={2}
          />
        )}
        {!minimal && <YAxis yAxisId="left" formatValue={compact} />}
        {!minimal && invoice && (
          <YAxis yAxisId="right" orientation="right" formatValue={compact} />
        )}
        <XAxis numTicks={TICKS as any} labels={xLabels(rows)} />
        <ChartTooltip content={tipContent(d, invoice ? [["revenue", 0, C[0]], ["invoice", 1, C[2]]] : [["revenue", 0, C[0]]])} />
      </ScatterChart>
    </div>
  );
}

/* ------------------------------------------------------------ profitloss */
function renderProfitLoss(d: Data, design: string): React.ReactNode {
  const rows = monthRows(d);
  if (!rows.length) return empty;
  const has = matcher(design);
  const minimal = has("minimal", "clean");
  return (
    <LineChart data={rows as any} aspectRatio="" style={FILL} margin={MARGIN}>
      <Grid highlightRowValues={[0]} horizontal={!minimal} />
      {/* hidden Line registers the series for y-domain + tooltip (docs recipe) */}
      <Line
        dataKey="pnl"
        curve={curveLinear}
        fadeEdges={false}
        showHighlight={false}
        stroke="transparent"
        strokeWidth={0}
      />
      <ProfitLossLine
        dataKey="pnl"
        positiveColor={C[1]}
        negativeColor={C[4]}
        strokeWidth={has("glow", "neon") ? 3.5 : minimal ? 1.5 : 2.5}
        curve={
          has("step")
            ? curveStep
            : has("smooth", "gradient", "glow", "neon")
              ? curveMonotoneX
              : curveLinear
        }
      />
      {!minimal && <YAxis formatValue={compact} />}
      <XAxis numTicks={TICKS as any} labels={xLabels(rows)} />
      <ChartTooltip
        indicatorColor={(point: any) => profitLossColor(point.pnl ?? 0)}
        rows={(point: any) => [
          {
            color: profitLossColor(point.pnl ?? 0),
            label: resolveProfitLossTooltipLabel("MoM Revenue"),
            value: point.pnl ?? 0,
          },
        ]}
      />
    </LineChart>
  );
}

/* ------------------------------------------------------------------ live */
function renderLive(d: Data, design: string): React.ReactNode {
  const months = (d.months || []).slice(-LAST_MONTHS);
  if (!months.length) return empty;
  const has = matcher(design);
  const minimal = has("minimal", "clean");
  /* LiveLineChart's clock is Date.now() (paused only freezes it), so remap
     months onto a recent window ending now; the x-axis formats back to the
     original YYYY-MM labels. */
  const stepSec = 60;
  const nowSec = Date.now() / 1000;
  const points = months.map(([, revenue], i) => ({
    time: nowSec - (months.length - 1 - i) * stepSec,
    value: revenue,
  }));
  const labelAt = (tMs: number) => {
    const idx = Math.round(
      months.length - 1 - (nowSec - tMs / 1000) / stepSec,
    );
    const label =
      months[Math.min(months.length - 1, Math.max(0, idx))]?.[0] ?? "";
    return label ? fmtLabel(label) : "";
  };
  return (
    <div className="bklit-group-a-live" style={{ ...FILL, position: "relative", ["--popover" as any]: "var(--chart-tooltip-background,#111827)", ["--popover-foreground" as any]: "var(--chart-tooltip-foreground,#f9fafb)" }}>
      {/* Axis text follows the theme foreground, but the live badge sits on
          the dark tooltip pill in both themes: its monospace text must stay
          tooltip-foreground (white), never black-on-navy in light mode. */}
      <style>{`.bklit-group-a-live svg text{fill:var(--foreground,var(--chart-label,currentColor))}.bklit-group-a-live svg text[font-family*="Mono"]{fill:var(--chart-tooltip-foreground,#fff)}`}</style>
      <LiveLineChart
        data={points}
        value={points[points.length - 1].value}
        window={Math.max(stepSec, (months.length - 1) * stepSec)}
        paused
        style={FILL}
        /* badge sits right of the live dot: ~12 + text width, needs ~96 */
        margin={{ top: 16, right: 112, bottom: 32, left: 52 }}
        exaggerate={has("exaggerate", "tight")}
      >
      <LiveLine
        dataKey="value"
        stroke={C[0]}
        strokeWidth={has("glow", "neon", "solid", "flat") ? 3 : 2.5}
        curve={has("step") ? curveStep : curveMonotoneX}
        fill={!has("solid", "flat") && !minimal}
        pulse={!minimal}
        badge={!minimal}
        dotSize={has("dots", "marker", "point") ? 6 : 4}
        formatValue={compact}
        {...(has("momentum", "gradient", "glow", "neon")
          ? {
              momentumColors: { up: C[1], down: C[4], flat: C[2] } as any,
            }
          : {})}
      />
        <ChartTooltip
          showDatePill={false}
          rows={(point: any) => [
            {
              color: C[0],
              label: "Revenue",
              value: compact(Number(point.value ?? 0)),
            },
          ]}
        />
        <LiveXAxis numTicks={4} formatTime={labelAt} />
        {!minimal && <LiveYAxis position="left" formatValue={compact} />}
      </LiveLineChart>
    </div>
  );
}

/* -------------------------------------------------------------- particle */
const FALLBACK_HEX = ["#2563eb", "#14b8a6", "#f59e0b", "#8b5cf6", "#ef4444"];
/** ParticleLine paints on canvas, which cannot resolve var(--chart-*):
    read the computed token value, fall back to a hex palette. */
function resolvedChartColors(): string[] {
  try {
    const cs = getComputedStyle(document.documentElement);
    return C.map((_, i) => {
      const v = cs.getPropertyValue(`--chart-${i + 1}`).trim();
      return v || FALLBACK_HEX[i];
    });
  } catch {
    return FALLBACK_HEX;
  }
}

function renderParticle(d: Data, design: string): React.ReactNode {
  const rows = monthRows(d);
  if (!rows.length) return empty;
  const has = matcher(design);
  const minimal = has("minimal", "clean");
  const effect = has("comet")
    ? "comet"
    : has("stardust", "sparkle", "dots")
      ? "stardust"
      : "assemble";
  return (
    <LineChart data={rows as any} aspectRatio="" style={FILL} margin={MARGIN}>
      {!minimal && <Grid horizontal />}
      <ParticleLine
        dataKey="revenue"
        stroke={C[0]}
        colors={resolvedChartColors().slice(0, 4)}
        effect={effect as any}
        curve={has("step") ? curveStep : curveMonotoneX}
        strokeWidth={has("glow", "neon") ? 3 : 2.5}
        density={minimal ? 3 : has("glow", "neon", "dense") ? 10 : 7}
        spread={minimal ? 80 : 150}
      />
      {!minimal && <YAxis formatValue={compact} />}
      <XAxis numTicks={TICKS as any} labels={xLabels(rows)} />
      <ChartTooltip content={tipContent(d, [["revenue", 0, C[0]]])} />
    </LineChart>
  );
}

/* ------------------------------------------------------------- sparkline */
/* Sparkline height is a px number, so measure the parent to fill it. */
function SparkFill({
  rows,
  design,
  labels,
  seriesName,
  selected,
}: {
  rows: { v: number }[];
  design: string;
  /** Real-data mode: counting header (total, hover/selected point). */
  labels?: string[];
  seriesName?: string;
  selected?: number[];
}) {
  const [hoverIdx, setHoverIdx] = React.useState<number | null>(null);
  const ref = React.useRef<HTMLDivElement>(null);
  const [height, setHeight] = React.useState(0);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() =>
      setHeight(el.getBoundingClientRect().height),
    );
    ro.observe(el);
    setHeight(el.getBoundingClientRect().height);
    return () => ro.disconnect();
  }, []);
  const has = matcher(design);
  const headerH = labels ? 38 : 0;
  const h = Math.max(24, (Math.floor(height) || 32) - headerH);
  const activeIdx = hoverIdx ?? selected?.[0] ?? null;
  const common = {
    data: rows,
    dataKey: "v",
    height: h,
    color: C[0],
    padding: 12,
    ...(labels ? { hoverIndex: activeIdx } : {}),
  } as const;
  let node: React.ReactNode;
  if (has("bar", "column", "rounded", "sharp", "square")) {
    node = (
      <BarSparkline
        {...common}
        barRadius={has("sharp", "square") ? 0 : 3}
        barGap={3}
      />
    );
  } else if (has("line", "dots", "marker", "dashed", "dash", "minimal", "clean")) {
    node = (
      <LineSparkline
        {...common}
        curve={has("step") ? "step" : has("smooth") ? "natural" : "monotone"}
        strokeWidth={has("minimal", "clean") ? 1.5 : 2.5}
        endDot
        dot={has("dots", "marker", "point")}
        crosshair={has("minimal", "clean") ? false : "dashed"}
      />
    );
  } else {
    node = (
      <AreaSparkline
        {...common}
        curve={has("step") ? "step" : has("smooth") ? "natural" : "monotone"}
        fill={has("solid", "flat") ? "solid" : "gradient"}
        fillOpacity={has("glow", "neon") ? 0.5 : has("solid", "flat") ? 0.7 : 0.35}
        strokeWidth={has("glow", "neon") ? 3 : 2.5}
        endDot
      />
    );
  }
  const total = rows.reduce((a, r) => a + r.v, 0);
  return (
    <div ref={ref} style={{ ...FILL, position: "relative", display: "flex", flexDirection: "column", ["--popover" as any]: "var(--chart-tooltip-background,#111827)", ["--popover-foreground" as any]: "var(--chart-tooltip-foreground,#f9fafb)" }}>
      {labels ? (
        <div style={{ flex: "none", height: headerH, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", lineHeight: 1.15 }}>
          <ChartStatFlow
            value={activeIdx !== null && rows[activeIdx] ? rows[activeIdx].v : total}
            label={activeIdx !== null && labels[activeIdx] ? labels[activeIdx] : seriesName || "Total"}
            formatOptions={{ notation: "compact", maximumFractionDigits: 1 } as any}
            valueClassName="text-xl font-bold" labelClassName="text-[11px]" />
        </div>
      ) : null}
      <div
        style={{ flex: 1, minHeight: 0 }}
        onPointerMove={labels ? (e) => {
          const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
          const frac = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0;
          setHoverIdx(Math.max(0, Math.min(rows.length - 1, Math.round(frac * (rows.length - 1)))));
        } : undefined}
        onPointerLeave={labels ? () => setHoverIdx(null) : undefined}
      >
        {height > 0 ? node : null}
      </div>
    </div>
  );
}

function renderSparkline(d: Data, design: string): React.ReactNode {
  if (d.realData && d.rows?.length) {
    return (
      <SparkFill
        rows={d.rows.map((r) => ({ v: r.values[0] ?? 0 }))}
        design={design}
        labels={d.rows.map((r) => r.label)}
        seriesName={d.series?.[0]}
        selected={d.selectedIndices}
      />
    );
  }
  const rows = (d.months || [])
    .slice(-LAST_MONTHS)
    .map(([, revenue]) => ({ v: revenue }));
  if (!rows.length) return empty;
  return <SparkFill rows={rows} design={design} />;
}

/* ---------------------------------------------------------------- export */
export const GROUP_A: Record<
  string,
  (d: Data, design: string) => React.ReactNode
> = {
  area: renderArea,
  bar: renderBar,
  line: renderLine,
  composed: renderComposed,
  candlestick: renderCandlestick,
  scatter: renderScatter,
  profitloss: renderProfitLoss,
  live: renderLive,
  particle: renderParticle,
  sparkline: renderSparkline,
};
