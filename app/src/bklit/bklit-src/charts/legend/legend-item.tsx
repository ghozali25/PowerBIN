"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useLegend, useLegendItem } from "./legend-context";

export interface LegendItemProps {
  /** Container class name */
  className?: string;
  /** Children components (LegendMarker, LegendLabel, LegendValue, LegendProgress) */
  children: ReactNode;
}

export function LegendItem({ className = "", children }: LegendItemProps) {
  const { hoveredIndex, setHoveredIndex } = useLegend();
  const { index, isHovered, item } = useLegendItem();

  return (
    // biome-ignore lint/a11y/noNoninteractiveElementInteractions: Legend item hover interaction
    // biome-ignore lint/a11y/noStaticElementInteractions: Legend item hover interaction
    <div
      className={cn(
        "cursor-pointer rounded-lg px-2 py-1.5 transition-all duration-150 ease-out",
        isHovered && "bg-legend-muted",
        className
      )}
      data-hovered={isHovered ? "" : undefined}
      data-legend-index={item.sourceIndex ?? undefined}
      data-legend-label={item.sourceIndex != null ? item.label : undefined}
      onMouseEnter={() => setHoveredIndex(index)}
      onMouseLeave={() => {
        if (hoveredIndex === index) setHoveredIndex(null);
      }}
    >
      {children}
    </div>
  );
}

LegendItem.displayName = "LegendItem";
