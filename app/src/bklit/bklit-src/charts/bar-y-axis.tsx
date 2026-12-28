"use client";

import { m } from "motion/react";
import { memo, useMemo } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { yAxisLabelFont, yAxisLabelIndices } from "../../../lib/chartLayout";
import {
  useChart,
  useChartPortalContainer,
  useChartStable,
} from "./chart-context";

export interface BarYAxisProps {
  /** Whether to show all labels or skip some for dense data. Default: true */
  showAllLabels?: boolean;
  /** Maximum number of labels to show. Default: 20 */
  maxLabels?: number;
}

interface BarYAxisLabelProps {
  label: string;
  y: number;
  bandHeight: number;
  isHovered: boolean;
  /** Category gutter width: the label truncates to the gutter, not a
   * fixed 140px that overflowed a narrow gutter and clipped the
   * start of every long category name. */
  gutterWidth: number;
}

function BarYAxisLabel({
  label,
  y,
  bandHeight,
  isHovered,
  gutterWidth,
}: BarYAxisLabelProps) {
  return (
    <div
      className="absolute right-0 flex items-center justify-end pr-2"
      style={{
        top: y,
        height: bandHeight,
      }}
    >
      <m.span
        animate={{
          opacity: isHovered ? 1 : 0.7,
          color: isHovered
            ? "var(--foreground)"
            : "var(--chart-label, var(--color-zinc-500))",
        }}
        className={cn("truncate whitespace-nowrap text-right text-xs")}
        initial={{
          opacity: 0.7,
          color: "var(--chart-label, var(--color-zinc-500))",
        }}
        style={{
          maxWidth: Math.max(24, gutterWidth - 12),
          // Font shrinks with the band so every category label stays
          // instead of alternate months thinning away, and with the
          // gutter so a long name fits whole before it truncates.
          fontSize: Math.max(
            8,
            Math.min(
              yAxisLabelFont(bandHeight),
              (gutterWidth - 12) / Math.max(1, label.length * 0.58)
            )
          ),
        }}
        title={label}
        transition={{ duration: 0.15 }}
      >
        {label}
      </m.span>
    </div>
  );
}

export function BarYAxis(props: BarYAxisProps) {
  const { containerRef, barScale } = useChartStable();

  const container = useChartPortalContainer(containerRef);
  if (!container) {
    return null;
  }

  if (!barScale) {
    return null;
  }

  return <BarYAxisInner {...props} container={container} />;
}

const BarYAxisInner = memo(function BarYAxisInner({
  showAllLabels = true,
  maxLabels = 20,
  container,
}: BarYAxisProps & { container: HTMLDivElement }) {
  const { margin, barScale, bandWidth, barXAccessor, data, hoveredBarIndex } =
    useChart();

  // Generate labels for each bar
  const labelsToShow = useMemo(() => {
    if (!(barScale && bandWidth && barXAccessor)) {
      return [];
    }

    const allLabels = data.map((d, i) => {
      const label = barXAccessor(d);
      const bandY = barScale(label) ?? 0;
      // Center the label vertically within the band
      const y = bandY + margin.top;
      return { label, y, bandHeight: bandWidth, index: i };
    });

    // Consecutive duplicates (store x segment rows) label once,
    // centred over the run; bands under 13px thin evenly so
    // labels never stack on each other.
    const clean = (v: string) => v.replace(/\u200b/g, "");
    const deduped: typeof allLabels = [];
    for (const item of allLabels) {
      const prev = deduped[deduped.length - 1] as
        | (typeof item & { run?: number })
        | undefined;
      if (prev && clean(prev.label) === clean(item.label)) {
        prev.run = (prev.run ?? 1) + 1;
        prev.y += (item.y - prev.y) / prev.run;
        prev.bandHeight += item.bandHeight;
      } else {
        deduped.push({ ...item });
      }
    }
    // Every label down to an 8.5px band (font shrinks); even-step
    // thinning only below that. showAllLabels is honoured — it used
    // to be accepted and ignored, so Apr/May/Jul vanished from a
    // 12-month y axis whose bands were merely snug.
    const keep = new Set(
      yAxisLabelIndices(deduped.length, bandWidth ?? 0, maxLabels, showAllLabels)
    );
    return deduped.filter((_, i) => keep.has(i));
  }, [
    barScale,
    bandWidth,
    barXAccessor,
    data,
    margin.top,
    showAllLabels,
    maxLabels,
  ]);

  return createPortal(
    <div
      className="pointer-events-none absolute top-0 bottom-0"
      style={{
        left: 0,
        width: margin.left,
      }}
    >
      {labelsToShow.map((item) => (
        <BarYAxisLabel
          bandHeight={item.bandHeight}
          gutterWidth={margin.left}
          isHovered={hoveredBarIndex === item.index}
          key={`${item.label}-${item.y}`}
          label={item.label.replace(/\u200b/g, "")}
          y={item.y}
        />
      ))}
    </div>,
    container
  );
});

BarYAxis.displayName = "BarYAxis";

export default BarYAxis;
