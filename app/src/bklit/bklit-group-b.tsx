/* Group B design variants on the ORIGINAL bklit registry source
   (bklit-src/charts/, MIT, https://bklit.com). Each design string maps to
   real props of the upstream components; approximations are noted inline
   where upstream has no prop for the effect. */
import React, { useEffect, useId, useRef, useState } from "react";
import { PieChart } from "./bklit-src/charts/pie-chart";
import { PieSlice } from "./bklit-src/charts/pie-slice";
import { PieCenter } from "./bklit-src/charts/pie-center";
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
import { buildArcs } from "./bklit-src/charts/sunburst";
import { SankeyChart, SankeyLink, SankeyNode, SankeyTooltip } from "./bklit-src/charts/sankey";
import { Legend } from "./bklit-src/charts/legend/legend";
import { LegendItem } from "./bklit-src/charts/legend/legend-item";
import { LegendMarker } from "./bklit-src/charts/legend/legend-marker";
import { LegendLabel } from "./bklit-src/charts/legend/legend-label";
import { LegendValue } from "./bklit-src/charts/legend/legend-value";
import { LegendProgress } from "./bklit-src/charts/legend/legend-progress";
import { PatternPreset } from "./bklit-src/charts/pattern-preset";

export interface Data {
  months: [string, number, number][];
  cats: [string, number][];
  dests: [string, number][];
  destNames?: Record<string, string>;
  /** Real measure names behind the values (PowerBIN visual data). */
  series?: string[];
  formatValue?: (series: number, value: number) => string;
}

const PAL = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];
const HEX = ["#e76f51", "#2a9d8f", "#264653", "#e9c46a", "#f4a261"];
const col = (i: number) => PAL[i % PAL.length];
const compact = (v: number) =>
  Math.abs(v) >= 1e12 ? (v / 1e12).toFixed(2) + "T"
  : Math.abs(v) >= 1e9 ? (v / 1e9).toFixed(2) + "B"
  : Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(2) + "M"
  : Math.abs(v) >= 1e3 ? (v / 1e3).toFixed(1) + "K"
  : String(Math.round(v));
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
      {box[0] > 40 && box[1] > 40 ? children(box[0], box[1]) : null}
    </div>
  );
}

/* Square chart + optional side legend. The legend width is reserved BEFORE
   sizing the chart, so legend rows are never clipped by the chart. */
function SquareLegend({ legend, children }: {
  legend?: React.ReactNode;
  children: (size: number) => React.ReactNode;
}) {
  return (
    <Measure>
      {(w, h) => {
        const legendW = legend ? Math.min(220, Math.max(150, w * 0.44)) : 0;
        const size = Math.max(80, Math.min(w - legendW - (legend ? 10 : 0), h));
        return (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10, width: "100%", height: "100%" }}>
            <div style={{ width: size, height: size, flexShrink: 0 }}>{children(size)}</div>
            {legend ? <div style={{ width: legendW, flexShrink: 0, minWidth: 0, maxHeight: "100%", overflow: "hidden" }}>{legend}</div> : null}
          </div>
        );
      }}
    </Measure>
  );
}

function SideLegend({ items, progress, format }: {
  items: { label: string; value: number; maxValue: number; color: string }[];
  progress?: boolean;
  format?: (v: number) => string;
}) {
  return (
    <Legend items={items as any} className="!gap-0.5">
      <LegendItem className="!px-1.5 !py-0.5">
        {/* One compact line per row so the whole legend fits the card height. */}
        <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
          <LegendMarker className="h-2.5 w-2.5 shrink-0" />
          <LegendLabel className="min-w-0 flex-1 truncate text-xs font-medium" />
          <LegendValue className="shrink-0 text-[11px] tabular-nums" formatValue={format ?? compact} showPercentage />
        </div>
        {progress ? <LegendProgress height="h-0.5" /> : null}
      </LegendItem>
    </Legend>
  );
}

/* ------------------------------------------------------------------ Pie */
function Pie({ d, design }: { d: Data; design: string }) {
  const rows = topN(d.cats, 6);
  const total = rows.reduce((a, r) => a + r[1], 0) || 1;
  const data = rows.map(([label, value], i) => ({
    label, value, color: label === "Other" ? "#94a3b8" : col(i),
  }));
  const patterns = ["diagonal-up", "grid-dotted", "horizontal", "diagonal-down", "vertical", "grid"];
  const legend = design === "Labels" ? (
    <SideLegend items={data.map((x) => ({ ...x, maxValue: total }))} format={(v) => d.formatValue ? d.formatValue(0, v) : compact(v)} />
  ) : undefined;
  return (
    <SquareLegend legend={legend}>
      {(size) => (
        <div style={design === "Glow" ? { filter: "drop-shadow(0 0 14px color-mix(in oklch, var(--chart-1) 55%, transparent))" } : undefined}>
          <PieChart
            data={data as any}
            size={size}
            innerRadius={design === "Pie" ? 0 : size * 0.3}
            /* Exploded: upstream has no static explode offset; a wide padAngle
               + corner radius separates every slice, hover translate pops it. */
            padAngle={design === "Exploded" ? 0.045 : 0.012}
            cornerRadius={design === "Exploded" ? 6 : 4}
            hoverOffset={design === "Exploded" ? 16 : 10}
          >
            {design === "Pattern"
              ? data.map((x, i) => (
                  <PatternPreset key={x.label} id={`gb-pie-${i}`} preset={patterns[i % patterns.length] as any} color={x.color} tileBackground={`color-mix(in oklch, ${x.color} 28%, transparent)`} />
                ))
              : null}
            {data.map((x, i) => (
              <PieSlice
                key={x.label}
                index={i}
                showGlow={design === "Glow"}
                hoverEffect="translate"
                {...(design === "Pattern" ? { fill: `url(#gb-pie-${i})` } : {})}
              />
            ))}
            {design !== "Pie" ? (
              <PieCenter defaultLabel={d.series?.[0] || "Revenue"} prefix="" formatOptions={{ notation: "compact", maximumFractionDigits: 1 } as any} />
            ) : null}
          </PieChart>
        </div>
      )}
    </SquareLegend>
  );
}

/* ----------------------------------------------------------------- Ring */
function RingView({ d, design }: { d: Data; design: string }) {
  const rows = topN(d.cats, 4);
  const max = Math.max(...rows.map((r) => r[1]), 1);
  const data = rows.map(([label, value], i) => ({
    label: label.replace(/^category\s*/i,"Cat "), value, maxValue: max, color: label === "Other" ? "#94a3b8" : col(i),
  }));
  const wanted = design === "Thin" ? 6 : design === "Thick" ? 22 : 14;
  return (
    <SquareLegend legend={<SideLegend progress items={data} format={(v) => d.formatValue ? d.formatValue(0, v) : compact(v)} />}>
      {(size) => {
        /* Rings grow outward from baseInnerRadius: solve it so the outermost
           ring lands inside the square (padding 8) at any stroke width. */
        const outer = size / 2 - 10;
        const gap = design === "Thick" ? 4 : 5;
        const hole = Math.max(34, size * 0.2);
        const stroke = Math.max(5, Math.min(wanted, (outer - hole) / data.length - gap));
        const baseInner = Math.max(hole, outer - data.length * (stroke + gap) + gap);
        return (
          <div style={design === "Glow" ? { filter: "drop-shadow(0 0 12px color-mix(in oklch, var(--chart-2) 50%, transparent))" } : undefined}>
            <RingChart data={data as any} size={size} strokeWidth={stroke} ringGap={gap} baseInnerRadius={baseInner} padding={10}>
              {data.map((x, i) => (
                <Ring
                  key={x.label}
                  index={i}
                  lineCap={design === "Square" ? "butt" : "round"}
                  showGlow={design === "Glow"}
                />
              ))}
              {/* RingCenter takes formatOptions (NumberFlow), not formatValue:
                  compact notation renders 1.56T instead of the full integer. */}
              <RingCenter defaultLabel="Revenue" formatOptions={{ notation: "compact", maximumFractionDigits: 2 } as any} />
            </RingChart>
          </div>
        );
      }}
    </SquareLegend>
  );
}

/* --------------------------------------------------------------- Radial */
function Radial({ d, design }: { d: Data; design: string }) {
  /* Last 12 months only, short "Jan" labels: 42 bins around the circle
     made the axis labels collide. */
  const data = d.months.slice(-12).map(([m, rev, inv]) => ({ month: monthLabel(m), revenue: rev, invoice: inv }));
  const series = [
    { dataKey: "revenue", label: d.series?.[0] || "Revenue", color: "var(--chart-1)" },
    { dataKey: "invoice", label: d.series?.[1] || "Invoice", color: "var(--chart-3)" },
  ];
  const maxSingle = Math.max(...data.map((x) => Math.max(x.revenue, x.invoice)), 1);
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
              maxValue={maxSingle}
              maxWidth={Math.min(w, h - 28)}
              layout={{ bandOuter: 0.7, axisLabel: 0.84 } as any}
            >
              <RadialAxis labelOrientation="horizontal" />
              {design === "Dots" ? <RadialDotBar rows={12} /> : null}
              {design === "Bars" || design === "Glow" ? <RadialBar cornerRadius={3} stackGap={1} /> : null}
              {design !== "Lines" && data.some((x) => x.invoice) ? (
                <RadialLine dataKey="invoice" stroke="var(--chart-3)" strokeWidth={2} maxValue={maxSingle} />
              ) : null}
              {design === "Lines" ? (
                <>
                  <RadialLine dataKey="invoice" stroke="var(--chart-3)" strokeWidth={2} maxValue={maxSingle} />
                  <RadialLine dataKey="revenue" stroke="var(--chart-1)" strokeWidth={2.5} maxValue={maxSingle} />
                </>
              ) : null}
              <RadialCenter defaultLabel={d.series?.[0] || "Revenue"} formatOptions={{ notation: "compact", maximumFractionDigits: 1 } as any} />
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
    { label: d.series?.[0] || "Revenue", color: "var(--chart-1)", values: Object.fromEntries(buckets.map(([, r], i) => [`b${i}`, Math.sqrt(r / maxRev) * 88])) },
    { label: d.series?.[1] || "Invoice", color: "var(--chart-3)", values: Object.fromEntries(buckets.map(([, , v], i) => [`b${i}`, Math.sqrt(v / maxInv) * 88])) },
  ];
  /* RadarArea has no fillOpacity prop (fill is fixed at 0.15); Outline/Dots
     lower the polygon fill via a scoped style on the area paths only. */
  const cls = design === "Outline" ? "gb-radar-outline" : design === "Dots" ? "gb-radar-dots" : "";
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column" }}>
      <div style={{ fontSize: 11.5, color: "var(--chart-label,#64748b)", padding: "0 4px 2px" }}>
        {`${d.series?.[0] || "Revenue"} vs ${d.series?.[1] || "Invoice"} by period · sqrt scale`}
      </div>
      <div style={{ flex: 1, minHeight: 0 }}>
    <SquareLegend>
      {(size) => (
        <div className={cls} style={design === "Glow" ? { filter: "drop-shadow(0 0 12px color-mix(in oklch, var(--chart-1) 55%, transparent))" } : undefined}>
          {cls ? (
            <style>{`.${cls} svg path{fill-opacity:${design === "Outline" ? 0 : 0.04} !important}`}</style>
          ) : null}
          <RadarChart data={data as any} metrics={metrics as any} size={size} levels={4} margin={62}>
            <RadarGrid showLabels={false} />
            <RadarAxis />
            <RadarLabels offset={10} fontSize={10} />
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
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- Funnel */
function Funnel({ d, design }: { d: Data; design: string }) {
  /* Max 5 stages so each segment is tall enough for its label. No
     aggregated "Other" stage: its sum can exceed the first stage and
     rendered as e.g. 485%. */
  const rows = sorted(d.cats).slice(0, 5);
  const data = rows.map(([label, value], i) => ({
    label: trunc(label.replace(/^category\s*/i, "Cat "), 12),
    value,
    color: label === "Other" ? "#94a3b8" : col(i),
    /* Outline: upstream has no stroke-only mode; a near-transparent gradient
       fill over the halo layers reads as an outlined segment. */
    ...(design === "Outline"
      ? { gradient: [
          { offset: "0%", color: `color-mix(in oklch, ${label === "Other" ? "#94a3b8" : col(i)} 16%, transparent)` },
          { offset: "100%", color: `color-mix(in oklch, ${label === "Other" ? "#94a3b8" : col(i)} 16%, transparent)` },
        ] }
      : {}),
  }));
  return (
    <div style={{ width: "100%", height: "100%", padding: "4px 10px", boxSizing: "border-box" }}>
      <FunnelChart
        data={data as any}
        orientation="vertical"
        edges={design === "Rounded" ? "curved" : "straight"}
        layers={1}
        gap={design === "Trapezoid" ? 0 : 6}
        showPercentage
        /* Value line dropped: label + % badge (2 lines) fits the narrow
           bottom segments; the value is in the legend/tooltip surfaces. */
        showValues={false}
        showLabels
        formatValue={(v: number) => d.formatValue ? d.formatValue(0, v) : compact(v)}
        labelLayout="grouped"
        labelOrientation="horizontal"
        labelAlign="center"
        style={{ height: "100%", aspectRatio: "auto" } as any}
      />
    </div>
  );
}

/* ---------------------------------------------------------------- Gauge */
function GaugeView({ d, design }: { d: Data; design: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const rows = sorted(d.cats);
  const total = rows.reduce((a, r) => a + r[1], 0) || 1;
  const [topLabel, topValue] = rows[0] ?? ["—", 0];
  const share = Math.min(100, (topValue / total) * 100);
  const base: any = {
    value: share,
    centerValue: share,
    suffix: "%",
    defaultLabel: trunc(topLabel, 24),
    formatOptions: { maximumFractionDigits: 1 },
    inactiveFillOpacity: 0.35,
    minWidth: 0,
  };
  const props: any = { ...base };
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
      props.zones = [{ from: 80, to: 100, color: "#ef4444" }];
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
              name: trunc(destLabel(d, code), 10),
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
            <SunburstLabels fontSize={9} />
          </SunburstChart>
        </div>
      )}
    </SquareLegend>
  );
}

/* --------------------------------------------------------------- Sankey */
function Sankey({ d, design }: { d: Data; design: string }) {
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
           into a narrow strip in the middle. Labels (13px) are truncated
           to the margin they actually get, the rest is flow width. */
        const side = Math.round(Math.min(132, Math.max(84, w * 0.2)));
        const chars = Math.max(8, Math.floor((side - 16) / 6.8));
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
            <SankeyNode lineCap={design === "Straight" ? 0 : 4} getNodeColor={nodeColor} showValueLabels={false} />
            <SankeyTooltip formatValue={compact} />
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
