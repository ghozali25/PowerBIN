/* Group A renderers: real Bklit UI charts (MIT, https://bklit.com, registry
   source in ./bklit-src/charts/) driven by the dashboard Data shape and a
   design-variant string from designs.html. Every chart fills its parent
   (width/height 100%); colours come from var(--chart-1..5). */
import React from "react";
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
  /** Format a measure value with its model format string. */
  formatValue?: (series: number, value: number) => string;
  __uid?: number;
}

/** Tooltip panel with the real category as title and real measure names
 * + formatted values as rows (the default panel titles line/area charts
 * with the synthetic spread date and labels rows revenue/invoice). */
const tipContent = (d: Data, keys: [string, number, string][]) =>
  ({ point }: { point: Record<string, unknown> }) => (
    <TooltipContent
      title={String(point.label ?? point.fullName ?? point.name ?? "")}
      rows={keys
        .filter(([k]) => point[k] != null)
        .map(([k, si, color]) => ({
          color: typeof point.color === 'string' ? point.color : color,
          label: d.series?.[si] || ({value:'Revenue',revenue:'Revenue',invoice:'Invoice',qty:'QTY',cat4:'Category4',cat7:'Category7',cat8:'Category8',other:'Other'} as Record<string,string>)[k] || k,
          value: d.formatValue ? d.formatValue(si, Number(point[k])) : compact(Number(point[k])),
        }))}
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

const compact = (v: number) =>
  Math.abs(v) >= 1e12
    ? (v / 1e12).toFixed(2) + "T"
    : Math.abs(v) >= 1e9
      ? (v / 1e9).toFixed(2) + "B"
      : Math.abs(v) >= 1e6
        ? (v / 1e6).toFixed(2) + "M"
        : Math.abs(v) >= 1e3
          ? (v / 1e3).toFixed(1).replace(/\.0$/, "") + "k"
          : String(Math.round(v));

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
  (d.months || [])
    .map(([label, revenue, invoice], i, arr) => ({
      date: parseMonth(label, i),
      label,
      revenue,
      invoice,
      // month-over-month revenue change: crosses zero like a P/L series
      pnl: i === 0 ? 0 : revenue - arr[i - 1][1],
    }))
    .slice(-LAST_MONTHS);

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

/** "Category10" -> "Cat 10"; other long names truncated */
const shortCat = (name: string) => {
  const short = name.replace(/^category\s*/i, "Cat ");
  return short.length > 8 ? short.slice(0, 7) + "\u2026" : short;
};
/** top 6 by value, remainder summed into "Other" */
const top6Other = (source: [string, number][]): [string, number][] => {
  const sorted = [...source].sort((a, b) => b[1] - a[1]);
  if (sorted.length <= 7) return sorted;
  const rest = sorted.slice(6).reduce((sum, [, v]) => sum + v, 0);
  return [...sorted.slice(0, 6), ["Other", rest]];
};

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
      <ChartTooltip content={tipContent(d, invoice ? [["revenue", 0, C[0]], ["invoice", 1, C[2]]] : [["revenue", 0, C[0]]])} />
    </AreaChart>
  );
}

/* ------------------------------------------------------------------- bar */
function renderBar(d: Data, design: string): React.ReactNode {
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
    // horizontal destination names stay full (BarYAxis truncates visually);
    // vertical category labels must be short or they run offside
    name: horizontal ? name : shortCat(name) + '\u200b'.repeat(i),
    fullName: name,
    label: name,
    value,
    color: name === "Other" ? C[4] : C[i % C.length],
  }));
  if (!rows.length) return empty;

  const patternId = `bar-pattern-${d.__uid ?? nextId("x")}`;
  const gradientId = `bar-gradient-${d.__uid ?? nextId("x")}`;
  const pattern = has("pattern", "stripe", "hatch", "dots");
  const glow = has("glow", "neon", "gradient");
  const lineCap = has("sharp", "square", "flat") ? "butt" : "round";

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
            ? { top: 12, right: 32, bottom: 28, left: 96 }
            : { top: 16, right: 28, bottom: 32, left: 58 }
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
            valueLabelFormatter={compact}
          />
        )}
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
          right: ([, max]: [number, number]) =>
            [0, max * 1.35] as [number, number],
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
          radius={has("sharp", "square", "flat") ? 0 : has("rounded") ? 10 : 5}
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
function renderScatter(d: Data, design: string): React.ReactNode {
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
}: {
  rows: { v: number }[];
  design: string;
}) {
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
  const h = Math.max(24, Math.floor(height) || 32);
  const common = {
    data: rows,
    dataKey: "v",
    height: h,
    color: C[0],
    padding: 12,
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
  return (
    <div ref={ref} style={{ ...FILL, position: "relative", ["--popover" as any]: "var(--chart-tooltip-background,#111827)", ["--popover-foreground" as any]: "var(--chart-tooltip-foreground,#f9fafb)" }}>
      {height > 0 ? node : null}
    </div>
  );
}

function renderSparkline(d: Data, design: string): React.ReactNode {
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
