/* PowerBA x Bklit UI (MIT, https://bklit.com) — group C renderers.
   Real bklit registry components from ./bklit-src/charts (not canvas clones):
   box plot + waterfall (BarChart layers), heatmap (contribution calendar),
   gantt, choropleth and globe (GeoJSON from assets/world.geo.json).
   Each renderer fills its parent; labels stay inside via chart margins. */
import React, { useEffect, useMemo, useRef, useState } from "react";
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
  ChoroplethMarker,
  ChoroplethTooltip,
} from "./bklit-src/charts/choropleth";
import {
  GlobeChart,
  GlobeFeature,
  GlobeGraticule,
  GlobeMarker,
  GlobeSphere,
  GlobeTooltip,
  GlobeViewToggle,
  GlobeZoomControls,
} from "./bklit-src/charts/globe";

export interface Data {
  months: [string, number, number][]; // [YYYY-MM, revenue, invoice]
  cats: [string, number][];
  dests: [string, number][]; // ISO3 code (UAE -> ARE), revenue
  destNames?: Record<string, string>;
}

/* Theme palette (Ocean etc.) arrives as --chart-1..5 on the host;
   the old hardcoded default palette ignored the chosen theme. */
const PAL = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)", "var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];
const INK = "var(--chart-foreground)";
const NO_DATA = "var(--chart-grid)";

const compact = (v: number) =>
  Math.abs(v) >= 1e12 ? (v / 1e12).toFixed(2) + "T"
  : Math.abs(v) >= 1e9 ? (v / 1e9).toFixed(1) + "B"
  : Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(1) + "M"
  : Math.abs(v) >= 1e3 ? (v / 1e3).toFixed(1) + "K"
  : String(Math.round(v));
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
  const ref = useRef<T>(null);
  const [box, setBox] = useState<[number, number]>([0, 0]);
  useEffect(() => {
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
  return { ref, w: box[0], h: box[1] };
}

/* ------------------------------------------------------------------ boxplot
   One box per top category. No cat x month samples exist in Data, so each
   box is a deterministic sample spread around the category total (same
   fractions as the old canvas catalog); boxPlotData computes the quartiles,
   whiskers and outliers for real. */
function renderBoxplot(d: Data, design: string) {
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
function renderWaterfall(d: Data, design: string) {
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

const RAMPS: Record<string, string[]> = {
  blue: ["#93c5fd", "#60a5fa", "#3b82f6", "#1d4ed8", "#172554"],
  teal: ["#5eead4", "#2dd4bf", "#14b8a6", "#0f766e", "#042f2e"],
  mono: ["#a1a1aa", "#71717a", "#52525b", "#3f3f46", "#09090b"],
  glow: ["#7dd3fc", "#38bdf8", "#0ea5e9", "#2563eb", "#7c3aed"],
};

function destValues(d: Data) {
  const vals: Record<string, number> = {};
  for (const [code, value] of d.dests || []) {
    const key = code === "UAE" ? "ARE" : code;
    vals[key] = (vals[key] || 0) + value;
  }
  return vals;
}

/** 5 quantile buckets over destination values (bklit analytics scale). */
function quantileScale(vals: Record<string, number>, ramp: string[]) {
  const sorted = Object.values(vals).sort((a, b) => a - b);
  const q = (p: number) =>
    sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] : 0;
  const thresholds = [q(0.2), q(0.4), q(0.6), q(0.8)];
  const bucketOf = (v: number) => {
    let i = 0;
    while (i < 4 && v > thresholds[i]) i++;
    return i;
  };
  return { thresholds, colorOf: (v: number) => ramp[bucketOf(v)] };
}

function featureCode(f: any): string {
  return String(f?.properties?.name || "");
}
function featureName(d: Data, f: any): string {
  const code = featureCode(f);
  return d.destNames?.[code]
    || (code === "ARE" ? d.destNames?.UAE : undefined)
    || f?.properties?.label
    || code;
}

/** Centroid of the largest outer ring (same approximation as the old catalog). */
function centroidOf(f: any): [number, number] | null {
  const geom = f?.geometry;
  if (!geom) return null;
  const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.coordinates || [];
  let best: any[] | null = null;
  for (const poly of polys) {
    if (poly?.[0] && (!best || poly[0].length > best.length)) best = poly[0];
  }
  if (!best?.length) return null;
  let lon = 0, lat = 0;
  for (const c of best) { lon += c[0]; lat += c[1]; }
  return [lon / best.length, lat / best.length];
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

function QuantileLegend({ ramp, thresholds, hatch, inline }: {
  ramp: string[]; thresholds: number[]; hatch?: boolean; inline?: boolean;
}) {
  return (
    <div style={inline ? {
      flex: "none", display: "flex", flexWrap: "wrap", gap: "2px 10px",
      alignItems: "center", padding: "4px 8px 2px",
      fontSize: 10, fontWeight: 600, color: "var(--chart-label)",
    } : {
      position: "absolute", left: 10, bottom: 8, zIndex: 6, pointerEvents: "none",
      display: "flex", flexDirection: "column", gap: 2, maxWidth: "46%",
      fontSize: 10, fontWeight: 600, color: "var(--chart-label)",
      background: "color-mix(in oklch, var(--background) 82%, transparent)",
      borderRadius: 8, padding: "6px 8px",
    }}>
      {ramp.map((color, i) => {
        const lo = i ? thresholds[i - 1] : 0;
        const hi = i < 4 ? thresholds[i] : null;
        const text = i === 0 && hi !== null ? `≤ ${compact(hi)}`
          : hi !== null ? `${compact(lo)} – ${compact(hi)}`
          : `${compact(lo)}+`;
        return (
          <span key={color} style={{ display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" }}>
            <i style={{ width: 12, height: 9, borderRadius: 2, background: color, display: "inline-block", flex: "none" }} />
            {text}
          </span>
        );
      })}
      <span style={{ display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" }}>
        <i style={{
          width: 12, height: 9, borderRadius: 2, display: "inline-block", flex: "none",
          background: hatch
            ? "repeating-linear-gradient(45deg, var(--muted-foreground) 0 1px, transparent 1px 4px)"
            : "color-mix(in oklch, var(--chart-label) 30%, var(--background))",
        }} />
        No data
      </span>
    </div>
  );
}

/* --------------------------------------------------------------- choropleth */
function ChoroplethView({ d, design }: { d: Data; design: string }) {
  const { geo, error } = useWorld();
  const { ref, w, h } = useBox<HTMLDivElement>();
  const vals = useMemo(() => destValues(d), [d]);
  const ramp = design === "Teal" ? RAMPS.teal : design === "Mono" ? RAMPS.mono : RAMPS.blue;
  const hatch = design === "Hatch";
  const { thresholds, colorOf } = useMemo(() => quantileScale(vals, ramp), [vals, ramp]);
  const markers = useMemo(
    () => (geo ? topMarkers(geo, d, vals, 3) : []), [geo, d, vals]);
  if (error) return <div style={centerNote}>Map data failed to load ({error})</div>;
  if (!geo) return <div style={centerNote}>Loading map…</div>;
  // Upstream scale derives from width only and translate adds +50px, which
  // parks a small map at the bottom of a tall card. Size the mercator to
  // cover the card instead: scale to the larger of full-width (2π rad)
  // and the 72N..38S land span (2.54 rad), centred on the destinations.
  const width = w || 430;
  const mapH = Math.max(90, (h || 250) - 30); // legend strip below
  const scale = Math.max(width / (2 * Math.PI), mapH / 2.54) * 1.02;
  let lon = 15;
  if (markers.length) {
    let sw = 0, sl = 0;
    for (const m of markers) { sl += m.coordinates[0] * m.value; sw += m.value; }
    lon = Math.max(-35, Math.min(115, sl / (sw || 1)));
  }
  return (
    <div ref={ref} style={{ ...fillBox, display: "flex", flexDirection: "column" }}>
      <div style={{ flex: 1, minHeight: 0, position: "relative" }}>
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
      >
        {hatch && <ChoroplethBackground pattern="diagonal-up" opacity={0.35} />}
        <ChoroplethGraticule step={[20, 20]} />
        <ChoroplethFeatureComponent
          stroke="var(--background)"
          strokeWidth={0.6}
          fadedOpacity={0.85}
          getFeatureColor={(f: any) => {
            const v = vals[featureCode(f)];
            return v === undefined
              ? "color-mix(in oklch, var(--chart-label) 30%, var(--background))"
              : colorOf(v);
          }}
          patterns={hatch
            ? <PatternPreset id="choropleth-nodata" preset="diagonal-up" color="var(--muted-foreground)" tileBackground={NO_DATA} opacity={0.55} />
            : undefined}
          getFeaturePattern={hatch
            ? (f: any) => (vals[featureCode(f)] === undefined ? "choropleth-nodata" : null)
            : undefined}
        />
        {markers.map((m, i) => (
          <ChoroplethMarker
            key={m.code}
            coordinates={m.coordinates}
            label={m.label}
            shape={i === 0 ? "pin" : "circle"}
            size={i === 0 ? 11 : 7}
            color={INK}
            stroke="var(--background)"
            pulse={i === 0 ? "always" : "hover"}
          />
        ))}
        <ChoroplethTooltip
          valueLabel="Revenue"
          formatValue={compact}
          getFeatureName={(f: any) => featureName(d, f)}
          getFeatureValue={(f: any) => vals[featureCode(f)]}
        />
      </ChoroplethChart>
      </div>
      <QuantileLegend ramp={ramp} thresholds={thresholds} hatch={hatch} inline />
    </div>
  );
}

/* -------------------------------------------------------------------- globe
   Bklit globe: Globe/Map switch (GlobeViewToggle), quantile buckets, hatch
   on no-data countries, markers on top destinations, click-to-fly. */
function GlobeView({ d, design }: { d: Data; design: string }) {
  const { geo, error } = useWorld();
  const vals = useMemo(() => destValues(d), [d]);
  const ramp = design === "Mono" ? RAMPS.mono : design === "Glow" ? RAMPS.glow : RAMPS.blue;
  const glow = design === "Glow";
  const { thresholds, colorOf } = useMemo(() => quantileScale(vals, ramp), [vals, ramp]);
  const markers = useMemo(
    () => (geo ? topMarkers(geo, d, vals, 5) : []), [geo, vals]);
  const rotate = useMemo<[number, number]>(() => {
    if (!markers.length) return [-18, -24];
    let lon = 0, lat = 0, w = 0;
    for (const m of markers) {
      lon += m.coordinates[0] * m.value;
      lat += m.coordinates[1] * m.value;
      w += m.value;
    }
    return [-(lon / (w || 1)), -Math.max(-35, Math.min(35, lat / (w || 1)))];
  }, [markers]);
  if (error) return <div style={centerNote}>Map data failed to load ({error})</div>;
  if (!geo) return <div style={centerNote}>Loading map…</div>;
  return (
    <div style={{ ...fillBox, ...(glow ? { filter: "drop-shadow(0 0 10px rgba(56,189,248,0.35))" } : {}) }}>
      <GlobeChart
        data={geo}
        aspectRatio=""
        className="h-full"
        defaultView="globe"
        flatProjection="naturalEarth"
        morph="unroll"
        rotate={rotate}
        autoRotate={glow ? 4 : 3}
        globeSize={0.92}
        clickToZoom
        zoomEnabled
        focusMaxZoom={6}
        ariaLabel="Destination revenue globe"
      >
        <GlobeSphere
          fill={glow ? "color-mix(in oklch, #0ea5e9 16%, transparent)" : "var(--muted, var(--chart-grid))"}
          fillOpacity={0.55}
          stroke={glow ? "#38bdf8" : undefined}
          strokeWidth={1}
        />
        <GlobeGraticule step={[20, 20]} />
        <GlobeFeature
          stroke="var(--background)"
          strokeWidth={0.5}
          fadedOpacity={0.45}
          getFeatureColor={(f: any) => {
            const v = vals[featureCode(f)];
            return v === undefined ? NO_DATA : colorOf(v);
          }}
          getFeaturePattern={(f: any) => vals[featureCode(f)] === undefined}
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
            size={i === 0 ? 9 : 7}
            color={glow ? "#38bdf8" : INK}
            pulse={i === 0 ? "always" : "hover"}
          />
        ))}
        <GlobeTooltip
          valueLabel="Revenue"
          markerValueLabel="Revenue"
          formatValue={compact}
          getFeatureName={(f: any) => featureName(d, f)}
          getFeatureValue={(f: any) => vals[featureCode(f)]}
        />
        <GlobeViewToggle position="top-left" />
        <GlobeZoomControls position="bottom-right" />
      </GlobeChart>
      <QuantileLegend ramp={ramp} thresholds={thresholds} hatch />
    </div>
  );
}

export const GROUP_C: Record<string, (d: Data, design: string) => React.ReactNode> = {
  boxplot: renderBoxplot,
  waterfall: renderWaterfall,
  heatmap: (d, design) => <HeatmapView d={d} design={design} />,
  gantt: (d, design) => <GanttView d={d} design={design} />,
  choropleth: (d, design) => <ChoroplethView d={d} design={design} />,
  globebklit: (d, design) => <GlobeView d={d} design={design} />,
};
