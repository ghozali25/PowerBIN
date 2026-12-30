"use client";

import { type ReactNode, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";
import { compactStatDisplay } from "../../../lib/displayValue";

/** Subset of `Intl.NumberFormatOptions` supported by NumberFlow */
export interface ChartStatFlowFormat {
  notation?: "standard" | "compact";
  compactDisplay?: "short" | "long";
  minimumFractionDigits?: number;
  maximumFractionDigits?: number;
  minimumIntegerDigits?: number;
  minimumSignificantDigits?: number;
  maximumSignificantDigits?: number;
  style?: "decimal" | "percent" | "currency";
  currency?: string;
  currencyDisplay?: "symbol" | "narrowSymbol" | "code" | "name";
  unit?: string;
  unitDisplay?: "short" | "long" | "narrow";
}

export const defaultChartStatFlowFormat: ChartStatFlowFormat = {
  notation: "standard",
  maximumFractionDigits: 0,
};

function formatStatValue(
  value: number,
  formatOptions: ChartStatFlowFormat,
  prefix?: string,
  suffix?: string,
  target?: number
): string {
  // Compact centres use the shared Power BI display unit (K/M/bn/T,
  // one decimal), never Intl compact ("2.5B", bare "1M") beside an
  // axis/legend reading "2.5bn" / "1.0M" for the same value.
  if (formatOptions.notation === "compact") {
    const d = compactStatDisplay(value);
    // Counting toward an integer total/slice stays whole below 1K
    // (640, not 612.37) like the SVG centre count.
    const decimals = d.suffix === "" && Number.isInteger(target ?? value) ? 0 : d.decimals;
    const formatted = new Intl.NumberFormat("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(d.value);
    return `${prefix ?? ""}${formatted}${d.suffix}${suffix ?? ""}`;
  }
  const formatted = new Intl.NumberFormat(undefined, formatOptions).format(
    value
  );
  return `${prefix ?? ""}${formatted}${suffix ?? ""}`;
}

const NUMBER_FLOW_TAG = "number-flow-react";

function subscribeNumberFlowElement(onChange: () => void) {
  if (typeof customElements === "undefined") {
    return () => undefined;
  }
  let cancelled = false;
  customElements.whenDefined(NUMBER_FLOW_TAG).then(() => {
    if (!cancelled) {
      onChange();
    }
  });
  return () => {
    cancelled = true;
  };
}

const getNumberFlowElementReady = () =>
  typeof customElements !== "undefined" &&
  Boolean(customElements.get(NUMBER_FLOW_TAG));

/** The server never has the element, so hydration always starts from `false`. */
const getNumberFlowElementReadyOnServer = () => false;

/**
 * Whether `<number-flow-react>` is registered. Hydration-safe: the first
 * client render matches the server (plain text), then switches to NumberFlow.
 * Reading `customElements` in initial state made pages with several
 * server-rendered stat flows (pie / ring centres) fail to hydrate.
 */
export function useNumberFlowElementReady(): boolean {
  return useSyncExternalStore(
    subscribeNumberFlowElement,
    getNumberFlowElementReady,
    getNumberFlowElementReadyOnServer
  );
}

export interface ChartStatFlowProps {
  value: number;
  label: string;
  formatOptions?: ChartStatFlowFormat;
  prefix?: string;
  suffix?: string;
  valueClassName?: string;
  labelClassName?: string;
  icon?: ReactNode;
  /** Measure format (currency/percent/format string): applied to the
   * counted value per frame, so the centre reads like the legend
   * ("$2.8M", "+25.0%") instead of a bare compact number. */
  formatValue?: (value: number) => string;
}

/**
 * Shared value + label stack using NumberFlow (same layout as pie / ring centers).
 * Parent should provide flex alignment and sizing when needed.
 */
export function ChartStatFlow({
  value,
  label,
  formatOptions = defaultChartStatFlowFormat,
  prefix,
  suffix,
  valueClassName = "text-2xl font-bold",
  labelClassName = "text-xs",
  icon,
  formatValue,
}: ChartStatFlowProps) {
  /* Raw-value count, formatted per frame. NumberFlow digit-roll
     garbled the centre mid-transition (digits overlapping the hole)
     and, with the unit derived from the final value, the first hover
     frame rendered the raw grand total in plain units
     (2,842,573 -> 640) overflowing the hole. Counting the raw value
     keeps every frame in its own display unit: 2.8M -> 640. */
  const [countedValue, setCountedValue] = useState(0);
  const shownRef = useRef(0);
  useEffect(() => {
    const from = shownRef.current;
    if (from === value) return;
    if (typeof matchMedia !== "undefined"
      && matchMedia("(prefers-reduced-motion: reduce)").matches) {
      shownRef.current = value;
      setCountedValue(value);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 650);
      const eased = 1 - (1 - t) ** 3;
      const current = from + (value - from) * eased;
      shownRef.current = current;
      setCountedValue(current);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  const staticValue = useMemo(
    () => formatValue
      ? formatValue(countedValue)
      : formatStatValue(countedValue, formatOptions, prefix, suffix, value),
    [countedValue, formatOptions, prefix, suffix, value, formatValue]
  );

  return (
    <>
      {icon ? (
        <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-muted/50">
          {icon}
        </div>
      ) : null}
      <span className={cn("text-foreground tabular-nums", valueClassName)}>
        {staticValue}
      </span>
      <span className={cn("mt-0.5 text-chart-label", labelClassName)}>
        {label}
      </span>
    </>
  );
}

ChartStatFlow.displayName = "ChartStatFlow";
