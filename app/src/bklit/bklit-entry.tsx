/* PowerBA x Bklit UI (MIT, https://bklit.com) React islands.
   Bklit is a React + shadcn/ui registry, not a vanilla JS library, so the
   suitable charts (composed bar+line, donut, KPI sparkline) run as small
   React roots inside the static dashboard. Map, tables, editor visuals and
   the visual gallery stay on ECharts. Source: bklit-src/ (registry copy). */
import React from "react";
import { createRoot } from "react-dom/client";
import { ComposedChart } from "./bklit-src/charts/composed-chart";
import { SeriesBar } from "./bklit-src/charts/series-bar";
import { Line } from "./bklit-src/charts/line-chart";
import { Grid } from "./bklit-src/charts/grid";
import { XAxis } from "./bklit-src/charts/x-axis";
import { YAxis } from "./bklit-src/charts/y-axis";
import { ChartTooltip } from "./bklit-src/charts/tooltip";
import { PieChart } from "./bklit-src/charts/pie-chart";
import { PieSlice } from "./bklit-src/charts/pie-slice";
import { PieCenter } from "./bklit-src/charts/pie-center";
import { AreaSparkline } from "./bklit-src/charts/sparkline";
import { Area } from "./bklit-src/charts/area";
import { curveMonotoneX } from "d3-shape";
import { BarChart } from "./bklit-src/charts/bar-chart";
import { Bar } from "./bklit-src/charts/bar";
import { BarXAxis } from "./bklit-src/charts/bar-x-axis";
import { BarYAxis } from "./bklit-src/charts/bar-y-axis";
import { LineChart } from "./bklit-src/charts/line-chart";
import { AreaChart } from "./bklit-src/charts/area-chart";
import { Gauge } from "./bklit-src/charts/gauge";
import { FunnelChart } from "./bklit-src/charts/funnel-chart";
import { GROUP_A } from "./bklit-group-a";
import { GROUP_B } from "./bklit-group-b";
import { GROUP_C } from "./bklit-group-c";

const roots = new WeakMap<Element, ReturnType<typeof createRoot>>();
const sigs = new WeakMap<Element, string>();
function unchanged(el: Element, sig: string) {
  const full = replayKey + ':' + sig;
  if (sigs.get(el) === full) return true;
  sigs.set(el, full); return false;
}
let replayKey = 0;

function mount(el: Element, node: React.ReactNode) {
  let root = roots.get(el);
  if (!root) { root = createRoot(el); roots.set(el, root); }
  root.render(<React.StrictMode>{node}</React.StrictMode>);
}

const compact = (v: number) =>
  Math.abs(v) >= 1e12 ? (v / 1e12).toFixed(2) + "T"
  : Math.abs(v) >= 1e9 ? (v / 1e9).toFixed(2) + "B"
  : Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(2) + "M"
  : Math.abs(v) >= 1e3 ? Number((v / 1e3).toFixed(1)) + "K"
  : String(Math.round(v * 10) / 10);

export interface ComboRow { date: Date; totalPrice: number; invoice: number }
const yDomains = {
  price: ([, max]: [number, number]) => [0, max * 1.08] as [number, number],
  invoice: ([, max]: [number, number]) => [0, max * 1.35] as [number, number],
};

function renderCombo(el: Element, rows: ComboRow[]) {
  if (unchanged(el, JSON.stringify(rows))) return;
  mount(el, (
    <ComposedChart
      key={"combo-" + replayKey}
      data={rows as unknown as Record<string, unknown>[]}
      aspectRatio=""
      style={{ height: "100%", width: "100%" }}
      margin={{ top: 18, right: 52, bottom: 24, left: 52 }}
      maxBarSize={42}
      yDomains={yDomains}
      revealSignature={String(replayKey)}
    >
      <Grid horizontal />
      <SeriesBar dataKey="totalPrice" yAxisId="price" radius={5}
        fill="color-mix(in oklch, var(--chart-1) 72%, transparent)" stroke="var(--chart-1)" />
      <Line dataKey="invoice" yAxisId="invoice" curve={curveMonotoneX}
        stroke="var(--chart-3)" strokeWidth={2.5} />
      <YAxis yAxisId="price" formatValue={compact} />
      <YAxis yAxisId="invoice" orientation="right" formatValue={compact} />
      <XAxis numTicks={{ base: 4, sm: 6, md: 12 }} />
      <ChartTooltip />
    </ComposedChart>
  ));
}


export interface DesignComboRow { date: Date; revenue: number; invoice: number; qty: number;
  cat4: number; cat7: number; cat8: number; other: number }
export type DesignComboVariant = "Bar + Line" | "Area + Line" | "Stacked Bar + Line" | "Dual Axis" | "Powerviz";

/* Combo design variants, bklit entrance + morph between variants (stable key),
   Powerviz-style gradient glow line and rounded bars. Original composition. */
function renderDesignCombo(el: Element, variant: DesignComboVariant, rows: DesignComboRow[]) {
  if (unchanged(el, variant + ':' + JSON.stringify(rows))) return;
  const bar = (key: string, axis: string, color: string, radius = 5) => (
    <SeriesBar key={key} dataKey={key} yAxisId={axis} radius={radius}
      fill={`color-mix(in oklch, ${color} 72%, transparent)`} stroke={color} />
  );
  const line = (key: string, axis: string, color: string, glow = false) => (
    <Line key={key} dataKey={key} yAxisId={axis} curve={curveMonotoneX}
      stroke={color} strokeWidth={2.5} glow={glow}
      {...(glow ? { strokeGradient: [color, "var(--chart-4)"] } : {})} />
  );
  let children: React.ReactNode;
  let stacked = false;
  if (variant === "Area + Line") {
    children = (<>
      <Area dataKey="revenue" yAxisId="left" fill="var(--chart-1)" stroke="var(--chart-1)"
        fillOpacity={0.38} curve={curveMonotoneX} showMarkers />
      {line("qty", "right", "var(--chart-3)")}
    </>);
  } else if (variant === "Stacked Bar + Line") {
    stacked = true;
    children = (<>
      {bar("cat4", "left", "var(--chart-1)", 4)}
      {bar("cat7", "left", "var(--chart-2)", 4)}
      {bar("cat8", "left", "var(--chart-4)", 4)}
      {bar("other", "left", "var(--chart-5)", 4)}
      {line("invoice", "right", "var(--chart-3)")}
    </>);
  } else if (variant === "Dual Axis") {
    children = (<>
      {bar("qty", "left", "var(--chart-2)")}
      {line("revenue", "right", "var(--chart-3)")}
    </>);
  } else if (variant === "Powerviz") {
    children = (<>
      {bar("revenue", "left", "var(--chart-1)", 10)}
      {line("invoice", "right", "var(--chart-3)", true)}
    </>);
  } else {
    children = (<>
      {bar("revenue", "left", "var(--chart-1)")}
      {line("invoice", "right", "var(--chart-3)")}
    </>);
  }
  mount(el, (
    <ComposedChart
      key={"design-combo-" + replayKey}
      data={rows as unknown as Record<string, unknown>[]}
      aspectRatio=""
      style={{ height: "100%", width: "100%" }}
      margin={{ top: 18, right: 56, bottom: 24, left: 56 }}
      maxBarSize={42}
      stacked={stacked}
      stackGap={stacked ? 2 : 0}
      yDomains={{
        left: ([, max]: [number, number]) => [0, max * 1.08] as [number, number],
        right: ([, max]: [number, number]) => [0, max * 1.35] as [number, number],
      }}
      revealSignature={String(replayKey)}
    >
      <Grid horizontal />
      {children}
      <YAxis yAxisId="left" formatValue={compact} />
      <YAxis yAxisId="right" orientation="right" formatValue={compact} />
      <XAxis numTicks={{ base: 4, sm: 6, md: 12 }} />
      <ChartTooltip />
    </ComposedChart>
  ));
}

export interface DonutSlice { label: string; value: number; color: string }
function renderDonut(el: Element, data: DonutSlice[]) {
  if (unchanged(el, JSON.stringify(data) + ':' + el.clientWidth + 'x' + el.clientHeight)) return;
  const total = data.reduce((a, d) => a + d.value, 0) || 1;
  const size = Math.max(180, Math.min(el.clientWidth || 320, (el.clientHeight || 320) - 96));
  mount(el, (
    <div key={"donut-" + replayKey} style={{ display: "flex", flexDirection: "column", alignItems: "center", height: "100%" }}>
      <PieChart data={data} size={size} innerRadius={size * 0.31} padAngle={0.012} cornerRadius={5}>
        {data.map((d, i) => (
          <PieSlice key={d.label} index={i} color={d.color} showGlow />
        ))}
        <PieCenter defaultLabel="QTY" />
      </PieChart>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "3px 10px", justifyContent: "center", fontSize: 10.5, lineHeight: 1.35, color: "var(--chart-label)", paddingTop: 2 }}>
        {data.map((d) => (
          <span key={d.label} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span style={{ width: 9, height: 9, borderRadius: "50%", background: d.color, display: "inline-block" }} />
            {d.label} {(d.value / total * 100).toFixed(1)}%
          </span>
        ))}
      </div>
    </div>
  ));
}

function renderSpark(el: Element, values: number[], color: string) {
  if (unchanged(el, color + ':' + values.join(','))) return;
  mount(el, (
    <AreaSparkline
      key={"spark-" + replayKey + color}
      data={values.map((v) => ({ v }))}
      dataKey="v"
      height={28}
      fill="gradient"
      fillOpacity={0.32}
      endDot
      color={color}
      interactive={false}
    />
  ));
}

const CATALOG: Record<string, (d: never, design: string) => React.ReactNode> = {
  ...GROUP_A, ...GROUP_B, ...GROUP_C,
} as never;
const uids = new WeakMap<Element, number>();
let uidSeq = 0;
export interface CatalogOpts {
  title?: string | null;
  theme?: string | null;
  palette?: string[];
  background?: string;
}
function renderCatalog(el: Element, type: string, data: unknown, design: string, replayToken = replayKey, opts: CatalogOpts = {}) {
  const fn = CATALOG[type];
  if (!fn) return false;
  // Theme palette as CSS vars on the host (Ocean etc.): group charts
  // read var(--chart-1..5); without this the island kept the default
  // palette while the SVG charts around it changed theme.
  const host = el as HTMLElement;
  (opts.palette ?? []).slice(0, 5).forEach((c, i) => host.style.setProperty('--chart-' + (i + 1), c));
  if (opts.background) host.style.background = opts.background;
  // Skip identical re-renders (resize debounce, generation bump with the
  // same CSV): a fresh root.render churns pattern ids and hover state.
  // Title/theme/palette are part of the signature: a theme-only change
  // (Ocean) or a new title must re-render, not hit the unchanged guard.
  const sig = replayToken + '|' + type + '|' + design + '|' + el.clientWidth + 'x' + el.clientHeight + '|' +
    (opts.title ?? '') + '|' + (opts.theme ?? '') + '|' + (opts.palette ?? []).join(',') + '|' +
    JSON.stringify(data, (k, v) => (k === 'formatValue' ? undefined : v));
  if (unchanged(el, sig)) return true;
  if (!uids.has(el)) uids.set(el, ++uidSeq);
  const d = { ...(data as Record<string, unknown>), __uid: uids.get(el) };
  const dark = opts.background === '#09090b';
  mount(el, <div key={type + design + replayToken} style={{ height: "100%", width: "100%", display: "flex", flexDirection: "column", background: opts.background ?? "transparent" }}>
    {opts.title ? (
      <div style={{ flex: "none", padding: "6px 12px 0", font: "600 13px system-ui", color: dark ? "#e4e4e7" : "#173f5f", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={opts.title}>
        {opts.title}
      </div>
    ) : null}
    <div style={{ flex: 1, minHeight: 0 }}>{fn(d as never, design)}</div>
  </div>);
  return true;
}

/** Unmount the island root and forget its signature, so the next chart
 * (SVG Gauge/KPI/Table, or back to Fidelity) never inherits a live
 * React tree painting over it. AnimatedVisual always called this; it
 * simply did not exist, so hiding was the only teardown. */
function unmount(el: Element) {
  const root = roots.get(el);
  if (root) {
    root.unmount();
    roots.delete(el);
  }
  sigs.delete(el);
  uids.delete(el);
}

/* Autoconvert: any uploaded .pbix visual renders as a PowerBA/bklit chart.
   Input is the viewer data shape {labels, series:[{name,data}]} or gauge
   {value,label,percent}. Returns false for types bklit has no chart for
   (maps keep the PowerBA-styled choropleth in the viewer). */
export interface VisualData {
  type: string;
  labels?: string[];
  series?: { name: string; data: (number | null)[] }[];
  value?: number; label?: string; percent?: boolean; displayValue?: number;
  min?: number; max?: number; suffix?: string;
}
const VPAL = ["#118dff", "#12b5a5", "#ff8a3d", "#7c5cff", "#e5488c", "#f5b301", "#22a06b", "#4cc3ff"];
const axisFmt = (v: number) => (v === 0 ? "" : compact(v));
const vshort = (s: string, n = 14) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
function topOther(labels: string[], vals: number[], n = 7) {
  const pairs = labels.map((l, i) => [l, vals[i] || 0] as [string, number])
    .filter((p) => p[1] > 0).sort((a, b) => b[1] - a[1]);
  if (pairs.length <= n) return pairs;
  const rest = pairs.slice(n).reduce((a, p) => a + p[1], 0);
  return [...pairs.slice(0, n), ["Other", rest] as [string, number]];
}
function renderVisual(el: Element, d: VisualData): boolean {
  const type = String(d.type || "");
  const labels = (d.labels || []).map(String);
  const series = (d.series || []).filter((s) => s.data.some((v) => v != null));
  if (/gauge/i.test(type) && typeof d.value === "number") {
    /* Arc fill is a fraction of min..max (5.7 of 10), centre text is the
       raw value with its scale (5.7/10), percent gauges show 30.7%. */
    const pct = d.percent && Math.abs(d.value) <= 1 ? d.value * 100
      : d.max != null && d.max > (d.min || 0) ? ((d.value - (d.min || 0)) / (d.max - (d.min || 0))) * 100
      : d.value;
    const w = Math.max(140, Math.min(el.clientWidth || 260, (el.clientHeight || 200) * 1.15));
    mount(el, (
      <div key={"vg" + replayKey} style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%" }}>
        <Gauge {...({
          value: Math.min(100, Math.max(0, pct)), centerValue: d.displayValue != null ? d.displayValue : pct,
          suffix: d.suffix != null ? d.suffix : d.displayValue != null ? "" : d.percent ? "%" : "",
          /* Long labels duplicate the visual title and collide with the
             centre value in small gauges; only short labels go inside. */
          defaultLabel: (d.label || "").length <= 12 ? d.label : "",
          formatOptions: { maximumFractionDigits: 1 }, totalNotches: 48,
          spacing: 25, notchCornerRadius: 2, inactiveFillOpacity: 0.35, minWidth: 0,
        } as any)} width={w} height={(w * 16) / 21} />
      </div>
    ));
    return true;
  }
  if (!labels.length || !series.length) return false;
  const rows = labels.map((name, i) => {
    const r: Record<string, unknown> = {
      name: vshort(name, Math.max(4, Math.min(16, Math.floor(((el.clientWidth || 600) / Math.max(labels.length, 1)) / 6.5)))),
      fullName: name, date: new Date(2024, i, 1),
    };
    series.forEach((s, j) => { r["s" + j] = s.data[i] ?? 0; });
    return r;
  });
  const legend = series.length > 1 ? (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "2px 10px", fontSize: 10.5, color: "var(--chart-label,#64748b)", padding: "0 4px" }}>
      {series.map((s, j) => (
        <span key={s.name} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
          <span style={{ width: 9, height: 9, borderRadius: "50%", background: VPAL[j % VPAL.length], display: "inline-block" }} />
          {vshort(s.name, 28)}
        </span>
      ))}
    </div>
  ) : null;
  const wrap = (node: React.ReactNode) => (
    <div key={"vv" + type + replayKey} style={{ height: "100%", width: "100%", display: "flex", flexDirection: "column" }}>
      {legend}<div style={{ flex: 1, minHeight: 0 }}>{node}</div>
    </div>
  );
  const fillCls = "bklit-visual-fill";
  const fillTag = <style>{`.${fillCls}{height:100%!important;width:100%!important}`}</style>;

  if (/treemap|sunburst/i.test(type)) return false; // viewer renders a real treemap
  if (/donut|pie/i.test(type)) {
    const pairs = topOther(labels, series[0].data.map((v) => v || 0));
    const total = pairs.reduce((a, p) => a + p[1], 0) || 1;
    const data = pairs.map(([label, value], i) => ({ label, value, color: VPAL[i % VPAL.length] }));
    const perRow = Math.max(2, Math.floor((el.clientWidth || 300) / 140));
    const legendH = Math.ceil(data.length / perRow) * 16 + 10;
    const size = Math.max(120, Math.min(el.clientWidth || 300, (el.clientHeight || 260) - legendH));
    mount(el, wrap(
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", height: "100%" }}>
        <PieChart data={data} size={size} innerRadius={/pie/i.test(type) && !/donut/i.test(type) ? 0 : size * 0.31}
          padAngle={0.012} cornerRadius={5}>
          {data.map((x, i) => <PieSlice key={x.label} index={i} color={x.color} showGlow />)}
          {/pie/i.test(type) && !/donut/i.test(type) ? null :
            <PieCenter defaultLabel={vshort(series[0].name, 18)} />}
        </PieChart>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "2px 10px", justifyContent: "center", fontSize: 10.5, color: "var(--chart-label,#64748b)" }}>
          {data.map((x) => (
            <span key={x.label} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <span style={{ width: 9, height: 9, borderRadius: "50%", background: x.color, display: "inline-block" }} />
              {vshort(x.label, 18)} {(x.value / total * 100).toFixed(1)}%
            </span>
          ))}
        </div>
      </div>
    ));
    return true;
  }
  if (/funnel/i.test(type)) {
    const pairs = topOther(labels, series[0].data.map((v) => v || 0), 5);
    const data = pairs.map(([label, value], i) => ({ label: vshort(label, 14), value, color: VPAL[i % VPAL.length] }));
    mount(el, wrap(
      <FunnelChart data={data as any} orientation="vertical" edges="curved" layers={1} gap={6}
        showPercentage showValues={false} showLabels formatValue={axisFmt}
        labelLayout="grouped" labelOrientation="horizontal" labelAlign="center"
        style={{ height: "100%", aspectRatio: "auto" } as any} />
    ));
    return true;
  }
  if (/combo/i.test(type) && series.length > 1) {
    mount(el, wrap(
      <ComposedChart data={rows} aspectRatio="" style={{ height: "100%", width: "100%" }}
        margin={{ top: 14, right: 48, bottom: 24, left: 64 }} maxBarSize={36}
        yDomains={{
          price: ([, max]: [number, number]) => [0, max * 1.08] as [number, number],
          invoice: ([, max]: [number, number]) => [0, max * 1.35] as [number, number],
        }}>
        <Grid horizontal />
        {series.slice(0, -1).map((s, j) => (
          <SeriesBar key={s.name} dataKey={"s" + j} yAxisId="price" radius={5}
            fill={`color-mix(in oklch, ${VPAL[j % VPAL.length]} 72%, transparent)`} stroke={VPAL[j % VPAL.length]} />
        ))}
        <Line dataKey={"s" + (series.length - 1)} yAxisId="invoice" curve={curveMonotoneX}
          stroke={VPAL[(series.length - 1) % VPAL.length]} strokeWidth={2.5} glow />
        <YAxis yAxisId="price" formatValue={axisFmt} />
        <YAxis yAxisId="invoice" orientation="right" formatValue={axisFmt} />
        <XAxis numTicks={{ base: 4, sm: 6, md: 12 }} labels={labels.map((l) => vshort(l, 10))} />
        <ChartTooltip />
      </ComposedChart>
    ));
    return true;
  }
  if (/line|area|scatter|ribbon/i.test(type)) {
    const Chart = /area/i.test(type) ? AreaChart : LineChart;
    mount(el, wrap(
      <Chart data={rows as any} aspectRatio="" style={{ height: "100%", width: "100%" }}
        margin={{ top: 14, right: 20, bottom: 24, left: 64 }}>
        <Grid horizontal />
        {series.map((s, j) => /area/i.test(type) ? (
          <Area key={s.name} dataKey={"s" + j} fill={VPAL[j % VPAL.length]} stroke={VPAL[j % VPAL.length]}
            curve={curveMonotoneX} fillOpacity={0.38} gradientToOpacity={0} strokeWidth={2.5} showMarkers />
        ) : (
          <Line key={s.name} dataKey={"s" + j} stroke={VPAL[j % VPAL.length]}
            curve={curveMonotoneX} strokeWidth={2.5} glow={j === 0} showMarkers />
        ))}
        <YAxis formatValue={axisFmt} />
        <XAxis numTicks={{ base: 4, sm: 6, md: 12 }} labels={labels.map((l) => vshort(l, 10))} />
        <ChartTooltip />
      </Chart>
    ));
    return true;
  }
  if (/bar|column|waterfall|histogram/i.test(type)) {
    const horizontal = /bar/i.test(type) && !/column/i.test(type);
    const barRows = series.length === 1
      ? rows.map((r, i) => ({ ...r, color: VPAL[i % VPAL.length] }))
      : rows;
    mount(el, wrap(<>{fillTag}
      <BarChart data={barRows as any} xDataKey="name" aspectRatio="" className={fillCls}
        orientation={horizontal ? "horizontal" : "vertical"}
        margin={horizontal ? { top: 8, right: 28, bottom: 24, left: 92 } : { top: 12, right: 16, bottom: 28, left: 48 }}>
        <Grid horizontal={!horizontal} vertical={horizontal} fadeHorizontal={!horizontal} fadeVertical={horizontal} />
        {series.map((s, j) => (
          <Bar key={s.name} dataKey={"s" + j}
            {...(series.length === 1 ? { colorKey: "color" } : {})}
            fill={VPAL[j % VPAL.length]} stroke={VPAL[j % VPAL.length]} lineCap="round" />
        ))}
        {horizontal ? <><BarYAxis maxLabels={20} /><BarXAxis formatValue={axisFmt} /></>
          : <BarXAxis maxLabels={8} />}
        <ChartTooltip />
      </BarChart></>
    ));
    return true;
  }
  return false;
}

(window as unknown as { PowerBABklit: unknown }).PowerBABklit = {
  renderCombo, renderDesignCombo, renderDonut, renderSpark, renderCatalog, renderVisual, unmount,
  catalogTypes: Object.keys(CATALOG),
  replay() { replayKey++; },
  get replayKey() { return replayKey; },
};
