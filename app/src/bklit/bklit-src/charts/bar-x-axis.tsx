"use client";

import { m } from "motion/react";
import { memo, useMemo } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { axisFormatterFor } from "../../../lib/displayValue";
import {
  useChart,
  useChartPortalContainer,
  useChartStable,
  useYScale,
} from "./chart-context";
import {
  type ChartLabelCount,
  resolveResponsiveChartLabelCount,
} from "./responsive-chart-label-count";

export interface BarXAxisProps {
  /** Width of the date ticker box for fade calculation. Default: 50 */
  tickerHalfWidth?: number;
  /** Whether to show all labels or skip some for dense data. Default: false */
  showAllLabels?: boolean;
  /** Maximum number of labels to show. Supports responsive breakpoints. */
  maxLabels?: ChartLabelCount;
  /**
   * Horizontal bars only (`orientation="horizontal"`), where this axis shows
   * values instead of categories: approximate tick count for `scale.ticks()`.
   * Default: 5
   */
  numTicks?: number;
  /** Horizontal bars only: format large numbers (1000 → "1k"). Default: true */
  formatLargeNumbers?: boolean;
  /** Horizontal bars only: custom tick formatter. Overrides `formatLargeNumbers`. */
  formatValue?: (value: number) => string;
  /** Horizontal bars only: which value axis to tick (secondary axis). */
  yAxisId?: string | number;
  /** Horizontal bars only: secondary-axis ticks sit above the plot. */
  position?: "bottom" | "top";
}

function formatValueLabel(
  value: number,
  formatLargeNumbers: boolean,
  formatValue?: (value: number) => string
): string {
  if (formatValue) {
    return formatValue(value);
  }
  if (formatLargeNumbers && value >= 1000) {
    return `${Number((value / 1000).toFixed(1))}k`;
  }
  return String(value);
}

interface BarXAxisLabelProps {
  label: string;
  x: number;
  crosshairX: number | null;
  isHovering: boolean;
  tickerHalfWidth: number;
  /** Full category label wider than its band: rotate instead of clipping. */
  rotate?: boolean;
  /** Plot bottom in container px: labels hang below it, inside the
   * bottom margin the caller reserved (a fixed offset clipped long
   * rotated labels at the card edge). */
  plotBottom?: number;
  /** Container width: edge labels clamp inside instead of centring
   * half off the card. */
  containerWidth?: number;
  /** Value ticks above the plot (horizontal secondary axis). */
  position?: "bottom" | "top";
  /** Plot top in container px, for top ticks. */
  plotTop?: number;
}

function BarXAxisLabel({
  label,
  x,
  crosshairX,
  isHovering,
  tickerHalfWidth,
  rotate = false,
  plotBottom,
  containerWidth,
  position = "bottom",
  plotTop = 0,
}: BarXAxisLabelProps) {
  const fadeBuffer = 20;
  const fadeRadius = tickerHalfWidth + fadeBuffer;

  let opacity = 1;
  if (isHovering && crosshairX !== null) {
    const distance = Math.abs(x - crosshairX);
    if (distance < tickerHalfWidth) {
      opacity = 0;
    } else if (distance < fadeRadius) {
      opacity = (distance - tickerHalfWidth) / fadeBuffer;
    }
  }

  const labelWidth = label.length * 6.4;
  if (rotate) {
    // Anchor the label's top-right end under its band centre and angle it
    // down-left: the full name stays readable, never truncated or clipped
    // by the neighbouring band. The first label shifts right so its
    // tail stays on the card.
    const extent = labelWidth * Math.cos((32 * Math.PI) / 180);
    const left = Math.max(x, extent + 2);
    return (
      <div
        className="absolute"
        style={{
          left,
          top: plotBottom != null ? plotBottom + 6 : undefined,
          bottom: plotBottom != null ? undefined : 40,
          width: 0,
        }}
      >
        <m.span
          animate={{ opacity }}
          className={cn("whitespace-nowrap text-chart-label text-[11px]")}
          initial={{ opacity: 1 }}
          style={{
            position: "absolute",
            right: -4,
            top: 0,
            transform: "rotate(-32deg)",
            transformOrigin: "top right",
          }}
          transition={{ duration: 0.4, ease: "easeInOut" }}
        >
          {label}
        </m.span>
      </div>
    );
  }
  // Zero-width container approach for perfect centering; edge labels
  // clamp inside the card instead of centring half off it.
  const half = labelWidth / 2;
  const clampedX =
    containerWidth && containerWidth > labelWidth + 4
      ? Math.min(containerWidth - half - 2, Math.max(half + 2, x))
      : x;
  return (
    <div
      className="absolute"
      style={{
        left: clampedX,
        top:
          position === "top"
            ? Math.max(0, plotTop - 20)
            : plotBottom != null
              ? plotBottom + 6
              : undefined,
        bottom: plotBottom != null || position === "top" ? undefined : 12,
        width: 0,
        display: "flex",
        justifyContent: "center",
      }}
    >
      <m.span
        animate={{ opacity }}
        className={cn("whitespace-nowrap text-chart-label text-xs")}
        initial={{ opacity: 1 }}
        transition={{ duration: 0.4, ease: "easeInOut" }}
      >
        {label}
      </m.span>
    </div>
  );
}

export function BarXAxis(props: BarXAxisProps) {
  const { containerRef, barScale } = useChartStable();
  const container = useChartPortalContainer(containerRef);
  if (!container) {
    return null;
  }

  if (!barScale) {
    return null;
  }

  return <BarXAxisInner {...props} container={container} />;
}

const BarXAxisInner = memo(function BarXAxisInner({
  tickerHalfWidth = 50,
  showAllLabels = false,
  maxLabels = 12,
  numTicks = 5,
  formatLargeNumbers = true,
  formatValue,
  yAxisId,
  position = "bottom",
  container,
}: BarXAxisProps & { container: HTMLDivElement }) {
  const {
    margin,
    tooltipData,
    barScale,
    bandWidth,
    barXAccessor,
    data,
    width,
    innerHeight,
    orientation,
  } = useChart();
  // Horizontal bars: categories sit on BarYAxis and the bottom axis is the
  // value scale (which runs along x there).
  const isHorizontal = orientation === "horizontal";
  const valueScale = useYScale(yAxisId);

  const resolvedMaxLabels = useMemo(
    () => resolveResponsiveChartLabelCount(maxLabels, width, 12),
    [maxLabels, width]
  );

  // Generate labels for each bar
  const labelsToShow = useMemo(() => {
    if (isHorizontal) {
      const tickValues = valueScale.ticks(numTicks);
      const axisFormat = axisFormatterFor(formatValue, tickValues);
      const ticks = tickValues.map((value) => ({
        label: formatValueLabel(value, formatLargeNumbers, axisFormat),
        x: valueScale(value) + margin.left,
      }));
      // scale.ticks(5) can return 9 ticks; in a narrow card their
      // labels ("200M400M600M…", "$-614.6K$154.6K$923.8K") overlapped
      // into one garbled string. Thin evenly until neighbouring
      // labels clear each other (~6.4px/char at 11px + gap).
      if (ticks.length > 2) {
        const labelW = Math.max(...ticks.map((t) => t.label.length)) * 7.2 + 16;
        const spacing = (ticks[ticks.length - 1].x - ticks[0].x) / (ticks.length - 1);
        const step = Math.max(1, Math.ceil(labelW / Math.max(spacing, 1)));
        if (step > 1) {
          // Evenly spaced only: forcing the last tick in put it one
          // step from its neighbour and the pair overlapped again.
          return ticks.filter((_, i) => i % step === 0);
        }
      }
      return ticks;
    }
    if (!(barScale && bandWidth && barXAccessor)) {
      return [];
    }

    const allLabels = data.map((d) => {
      const label = barXAccessor(d);
      const bandX = barScale(label) ?? 0;
      // Center the label under the bar group
      const x = bandX + bandWidth / 2 + margin.left;
      return { label, x };
    });

    // Consecutive duplicate categories (store x category rows:
    // "Seattle Flagship" x4) label once, centred over the run;
    // repeating them diagonally overlapped into mush.
    const clean = (v: string) => v.replace(/\u200b/g, "");
    const deduped: typeof allLabels = [];
    for (const item of allLabels) {
      const prev = deduped[deduped.length - 1] as
        | (typeof item & { run?: number })
        | undefined;
      if (prev && clean(prev.label) === clean(item.label)) {
        prev.run = (prev.run ?? 1) + 1;
        prev.x += (item.x - prev.x) / prev.run;
      } else {
        deduped.push({ ...item });
      }
    }
    // Rotated labels need ~13px of band spacing to clear the
    // neighbouring diagonal; thin evenly only below that. The old
    // 16px threshold halved the labels (even step) on cards where
    // every month still fit rotated.
    const spacing =
      deduped.length > 1
        ? (deduped[deduped.length - 1].x - deduped[0].x) /
          (deduped.length - 1)
        : Infinity;
    const fitMax =
      spacing < 13
        ? Math.max(2, Math.floor((width || 320) / 13))
        : resolvedMaxLabels;
    const cap = Math.min(resolvedMaxLabels, fitMax);
    if (showAllLabels || deduped.length <= cap) {
      return deduped;
    }
    const step = Math.ceil(deduped.length / Math.max(1, cap));
    const shown = deduped.filter((_, i) => i % step === 0);
    // Keep the last category (Dec) when it clears the previous
    // shown label instead of dropping it off the thinned axis.
    const lastIdx = deduped.length - 1;
    if (lastIdx % step !== 0 && (lastIdx % step) * spacing >= 13) {
      shown.push(deduped[lastIdx]);
    }
    return shown;
  }, [
    barScale,
    bandWidth,
    barXAccessor,
    data,
    margin.left,
    showAllLabels,
    resolvedMaxLabels,
    isHorizontal,
    valueScale,
    numTicks,
    formatLargeNumbers,
    formatValue,
  ]);

  // The hover fade clears room for a category ticker under the crosshair;
  // value ticks on horizontal bars have no ticker to make room for.
  const isHovering = !isHorizontal && tooltipData !== null;
  // ~6.4px per char at 11px: rotate when the longest full label cannot
  // fit inside its band (labels are never truncated upstream anymore).
  const rotateLabels =
    !isHorizontal &&
    Boolean(bandWidth) &&
    labelsToShow.some(
      (item) => item.label.replace(/\u200b/g, "").length * 6.4 > (bandWidth ?? 0) + 4
    );
  const crosshairX = tooltipData ? tooltipData.x + margin.left : null;

  return createPortal(
    <div className="pointer-events-none absolute inset-0">
      {labelsToShow.map((item) => (
        <BarXAxisLabel
          crosshairX={crosshairX}
          isHovering={isHovering}
          key={`${item.label}-${item.x}`}
          label={item.label.replace(/\u200b/g, "")}
          plotBottom={margin.top + innerHeight}
          plotTop={margin.top}
          position={position}
          containerWidth={width}
          rotate={rotateLabels}
          tickerHalfWidth={tickerHalfWidth}
          x={item.x}
        />
      ))}
    </div>,
    container
  );
});

BarXAxis.displayName = "BarXAxis";

export default BarXAxis;
