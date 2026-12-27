"use client";

import NumberFlow from "@number-flow/react";
import { type ReactNode, useEffect, useMemo, useState, useSyncExternalStore } from "react";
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
  suffix?: string
): string {
  // Compact centres use the shared Power BI display unit (K/M/bn/T,
  // one decimal), never Intl compact ("2.5B", bare "1M") beside an
  // axis/legend reading "2.5bn" / "1.0M" for the same value.
  if (formatOptions.notation === "compact") {
    const d = compactStatDisplay(value);
    const formatted = new Intl.NumberFormat("en-US", {
      minimumFractionDigits: d.decimals,
      maximumFractionDigits: d.decimals,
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
}: ChartStatFlowProps) {
  const numberFlowReady = useNumberFlowElementReady();
  /* Counter counts up from 0 on entry/replay (donut, ring, radial,
     sunburst and gauge centres, counting headers), then NumberFlow
     counts between values on hover/filter. Starting at the final
     value made every centre appear static on load. */
  const [countedValue, setCountedValue] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => setCountedValue(value));
    return () => cancelAnimationFrame(id);
  }, [value]);
  const staticValue = useMemo(
    () => formatStatValue(countedValue, formatOptions, prefix, suffix),
    [countedValue, formatOptions, prefix, suffix]
  );
  // NumberFlow cannot render "bn": animate the scaled value with the
  // unit as suffix, derived from the final value so the unit stays
  // put while counting (0.0bn -> 2.5bn, never 999.9M -> 1.0bn flip).
  const compactDisplay =
    formatOptions.notation === "compact" ? compactStatDisplay(value) : null;
  const flowValue = compactDisplay
    ? countedValue / (value !== 0 ? value / compactDisplay.value : 1)
    : countedValue;
  const flowFormat: ChartStatFlowFormat = compactDisplay
    ? {
        notation: "standard",
        minimumFractionDigits: compactDisplay.decimals,
        maximumFractionDigits: compactDisplay.decimals,
      }
    : formatOptions;
  const flowSuffix = compactDisplay
    ? `${compactDisplay.suffix}${suffix ?? ""}`
    : suffix;

  return (
    <>
      {icon ? (
        <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-muted/50">
          {icon}
        </div>
      ) : null}
      <span className={cn("text-foreground tabular-nums", valueClassName)}>
        {numberFlowReady ? (
          <NumberFlow
            format={flowFormat}
            isolate
            prefix={prefix}
            suffix={flowSuffix}
            value={flowValue}
            willChange
          />
        ) : (
          staticValue
        )}
      </span>
      <span className={cn("mt-0.5 text-chart-label", labelClassName)}>
        {label}
      </span>
    </>
  );
}

ChartStatFlow.displayName = "ChartStatFlow";
