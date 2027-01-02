"use client";

import {
  type GeoPermissibleObjects,
  geoBounds,
  geoDistance,
  geoGraticule,
  geoPath,
} from "d3-geo";
import { useEffect, useId, useMemo, useRef } from "react";
import { cn } from "@/lib/utils";
import { globeChromeLayout, globeLabelOpacity, globeLabelReservedBoxes, globeScreenLabels, pinHeadPoint } from "../../../../lib/geo";
import { CHART_SCALE_VARS } from "../chart-scale";
import {
  type GlobeDrawer,
  type GlobeDrawState,
  type GlobeFeature as GlobeFeatureType,
  useGlobeInteraction,
  useGlobeStable,
} from "./globe-context";
import {
  type GlobePatternStyle,
  patternBaseSpacing,
  type SurfaceBox,
  surfaceGeometry,
  surfaceLattice,
} from "./globe-surface-pattern";

const SPHERE: GeoPermissibleObjects = { type: "Sphere" };
/** Markers fade out over this many degrees as they cross the horizon. */
const HORIZON_FADE_DEG = 6;

/** Register a per-frame drawer that always sees the latest props. */
function useGlobeDrawer(drawer: GlobeDrawer) {
  const { registerDrawer, invalidate } = useGlobeStable();
  const drawerRef = useRef(drawer);
  drawerRef.current = drawer;
  useEffect(
    () => registerDrawer((state) => drawerRef.current(state)),
    [registerDrawer]
  );
  // Prop changes redraw on the next frame.
  useEffect(() => {
    invalidate();
  });
}

/* -------------------------------------------------------------------------- */
/* GlobeSphere                                                                */
/* -------------------------------------------------------------------------- */

export interface GlobeSphereProps {
  /** Ocean fill (the globe disc / the flat map's frame). Default: "var(--muted)" */
  fill?: string;
  /** Default: 0.5 */
  fillOpacity?: number;
  /** Outline colour; omit for no outline. */
  stroke?: string;
  /** Default: 1 */
  strokeWidth?: number;
  className?: string;
}

export function GlobeSphere({
  fill = "var(--muted)",
  fillOpacity = 0.5,
  stroke,
  strokeWidth = 1,
  className,
}: GlobeSphereProps) {
  const ref = useRef<SVGPathElement>(null);
  useGlobeDrawer(({ path }) => {
    ref.current?.setAttribute("d", path(SPHERE) ?? "");
  });
  return (
    <path
      className={className}
      fill={fill}
      fillOpacity={fillOpacity}
      pointerEvents="none"
      ref={ref}
      stroke={stroke ?? "none"}
      strokeWidth={strokeWidth}
    />
  );
}

GlobeSphere.displayName = "GlobeSphere";

/* -------------------------------------------------------------------------- */
/* GlobeGraticule                                                             */
/* -------------------------------------------------------------------------- */

export interface GlobeGraticuleProps {
  /** Grid step `[longitude, latitude]` in degrees. Default: [10, 10] */
  step?: [number, number];
  /** Default: "var(--chart-grid)" */
  stroke?: string;
  /** Default: 0.5 */
  strokeWidth?: number;
  /** Fade out while the camera is focused or zoomed. Default: true */
  hideOnFocus?: boolean;
  className?: string;
}

export function GlobeGraticule({
  step = [10, 10],
  stroke = "var(--chart-grid)",
  strokeWidth = 0.5,
  hideOnFocus = true,
  className,
}: GlobeGraticuleProps) {
  const ref = useRef<SVGPathElement>(null);
  const [stepLon, stepLat] = step;
  const graticule = useMemo(
    () => geoGraticule().step([stepLon, stepLat])(),
    [stepLon, stepLat]
  );
  const { focusedKey } = useGlobeInteraction();
  useGlobeDrawer(({ path }) => {
    ref.current?.setAttribute("d", path(graticule) ?? "");
  });
  return (
    <path
      className={cn(
        "transition-opacity duration-300 motion-reduce:transition-none",
        className
      )}
      fill="none"
      opacity={hideOnFocus && focusedKey !== null ? 0 : 1}
      pointerEvents="none"
      ref={ref}
      stroke={stroke}
      strokeWidth={strokeWidth}
    />
  );
}

GlobeGraticule.displayName = "GlobeGraticule";

/* -------------------------------------------------------------------------- */
/* GlobeFeature                                                               */
/* -------------------------------------------------------------------------- */

export interface GlobeFeatureProps {
  /** One fill for every region (overrides `getFeatureColor`). */
  fill?: string;
  /** Per-region fill. Default: cycles the chart scale colours. */
  getFeatureColor?: (feature: GlobeFeatureType, index: number) => string;
  /** Border colour. Default: "var(--background)" */
  stroke?: string;
  /** Default: 0.5 */
  strokeWidth?: number;
  /** Opacity of other regions while one is hovered or focused. Default: 0.4 */
  fadedOpacity?: number;
  /**
   * Regions to hatch with the surface pattern, e.g. those with no data. The
   * pattern is drawn on the sphere, so it rotates and unrolls with the map.
   */
  getFeaturePattern?: (feature: GlobeFeatureType, index: number) => boolean;
  /** Default: "diagonal" */
  pattern?: GlobePatternStyle;
  /**
   * Distance between pattern lines in degrees (min 0.25; "dots" min 2.5 to
   * keep the dot count light). Default: 2
   */
  patternSpacing?: number;
  /** Pattern line width (dot radius for "dots") in px. Default: 0.75 */
  patternStrokeWidth?: number;
  /** Default: "var(--muted-foreground)" */
  patternColor?: string;
  /** Default: 0.45 */
  patternOpacity?: number;
  /** Keep pattern density on screen roughly constant while zoomed. Default: true */
  patternRefine?: boolean;
  className?: string;
}

export function GlobeFeature({
  fill,
  getFeatureColor,
  stroke = "var(--background)",
  strokeWidth = 0.5,
  fadedOpacity = 0.4,
  getFeaturePattern,
  pattern = "diagonal",
  patternSpacing = 2,
  patternStrokeWidth = 0.75,
  patternColor = "var(--muted-foreground)",
  patternOpacity = 0.45,
  patternRefine = true,
  className,
}: GlobeFeatureProps) {
  const { features, uid: chartUid } = useGlobeStable();
  // Per-layer ids, so two GlobeFeature layers don't share clip paths.
  const uid = `${chartUid}-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const { hoveredFeatureIndex, focusedFeatureIndex, dragging } =
    useGlobeInteraction();
  const pathRefs = useRef<(SVGPathElement | null)[]>([]);
  const hatchRef = useRef<SVGPathElement>(null);
  const hatchCacheRef = useRef<{
    key: string;
    boxes: SurfaceBox[] | undefined;
    geometry: GeoPermissibleObjects;
  } | null>(null);

  const patterned = useMemo(() => {
    if (!getFeaturePattern) {
      return [];
    }
    const indices: number[] = [];
    features.forEach((item, index) => {
      if (getFeaturePattern(item.feature, index)) {
        indices.push(index);
      }
    });
    return indices;
  }, [features, getFeaturePattern]);
  const hasPattern = patterned.length > 0;
  const baseSpacing = patternBaseSpacing(pattern, patternSpacing);
  const dotsStyle = pattern === "dots";
  // Dots are only generated inside the patterned regions' boxes.
  const boxes = useMemo<SurfaceBox[] | undefined>(() => {
    if (!dotsStyle) {
      return undefined;
    }
    const out: SurfaceBox[] = [];
    for (const index of patterned) {
      const item = features[index];
      if (!item) {
        continue;
      }
      const box = geoBounds(item.feature) as SurfaceBox;
      if (box.flat().every(Number.isFinite)) {
        out.push(box);
      }
    }
    return out;
  }, [dotsStyle, features, patterned]);

  useGlobeDrawer((state: GlobeDrawState) => {
    const { path, projection, camera } = state;
    for (let i = 0; i < features.length; i++) {
      const item = features[i];
      const el = pathRefs.current[i];
      if (item && el) {
        el.setAttribute("d", path(item.feature) ?? "");
      }
    }
    const hatch = hatchRef.current;
    if (!(hasPattern && hatch)) {
      return;
    }
    // Lon/lat lattice through the same projection as the regions.
    const { spacing, window } = surfaceLattice(
      baseSpacing,
      camera.zoom,
      patternRefine,
      [camera.lon, camera.lat]
    );
    const key = `${pattern}|${spacing}|${window.lon0}|${window.lon1}|${window.lat0}|${window.lat1}`;
    if (
      hatchCacheRef.current?.key !== key ||
      hatchCacheRef.current.boxes !== boxes
    ) {
      hatchCacheRef.current = {
        key,
        boxes,
        geometry: surfaceGeometry(pattern, spacing, window, boxes),
      };
    }
    const hatchPath =
      pattern === "dots"
        ? geoPath(projection).digits(1).pointRadius(patternStrokeWidth)
        : path;
    hatch.setAttribute("d", hatchPath(hatchCacheRef.current.geometry) ?? "");
  });

  const spotlight = dragging
    ? focusedFeatureIndex
    : (focusedFeatureIndex ?? hoveredFeatureIndex);
  const opacityFor = (index: number) =>
    spotlight === null || spotlight === index ? 1 : fadedOpacity;
  const colorFor = (feature: GlobeFeatureType, index: number) =>
    fill ??
    getFeatureColor?.(feature, index) ??
    CHART_SCALE_VARS[index % CHART_SCALE_VARS.length] ??
    "var(--chart-1)";

  const clipId = `${uid}-pattern-clip`;
  const patternDimmed = spotlight !== null && !patterned.includes(spotlight);

  return (
    <g className={className} stroke={stroke} strokeWidth={strokeWidth}>
      {features.map((item, index) => (
        <path
          className="transition-[fill-opacity] duration-200 motion-reduce:transition-none"
          data-globe-feature={index}
          fill={colorFor(item.feature, index)}
          fillOpacity={opacityFor(index)}
          id={`${uid}-feature-${index}`}
          key={index}
          ref={(el) => {
            pathRefs.current[index] = el;
          }}
        />
      ))}
      {hasPattern && (
        <>
          <defs>
            <clipPath id={clipId}>
              {patterned.map((index) => (
                <use href={`#${uid}-feature-${index}`} key={index} />
              ))}
            </clipPath>
          </defs>
          <g
            clipPath={`url(#${clipId})`}
            opacity={patternOpacity * (patternDimmed ? fadedOpacity : 1)}
            pointerEvents="none"
          >
            <path
              fill={dotsStyle ? patternColor : "none"}
              ref={hatchRef}
              stroke={dotsStyle ? "none" : patternColor}
              strokeLinecap="round"
              strokeWidth={patternStrokeWidth}
            />
          </g>
        </>
      )}
    </g>
  );
}

GlobeFeature.displayName = "GlobeFeature";

/* -------------------------------------------------------------------------- */
/* GlobeMarker                                                                */
/* -------------------------------------------------------------------------- */

export type GlobeMarkerPulse = "none" | "hover" | "always" | "onChange";

export interface GlobeMarkerProps {
  /** `[longitude, latitude]` */
  coordinates: [number, number];
  /** Name shown in the tooltip (and beside the marker with `showLabel`). */
  label: string;
  /** Optional value, shown in the tooltip and label (e.g. live users). */
  value?: number;
  /** Unique key for focus and hover. Default: `label` */
  id?: string;
  /** Marker diameter in px. It stays this size while the map zooms. Default: 6 */
  size?: number;
  /** Default: "var(--foreground)" */
  color?: string;
  /** Ring around the dot. Default: "var(--background)" */
  stroke?: string;
  /** Default: 1 */
  strokeWidth?: number;
  /**
   * Ripple ring: off, while hovered/focused, always, or once each time
   * `value` changes. Respects reduced motion. Default: "hover"
   */
  pulse?: GlobeMarkerPulse;
  /** Always draw the label beside the marker. Default: false */
  showLabel?: boolean;
  /** Format `value` in the label. Default: `String(value)` */
  formatValue?: (value: number) => string;
  /** Pin stem length in px, drawn outward from the sphere centre
   * (up in flat view): the PowerBA globe pin — small anchor dot at
   * the place, bullet head at the outer stem end. Default: 0. */
  stem?: number;
  className?: string;
}

export function GlobeMarker({
  coordinates,
  label,
  value,
  id,
  size = 6,
  color = "var(--foreground)",
  stroke = "var(--background)",
  strokeWidth = 1,
  pulse = "hover",
  showLabel = false,
  formatValue = String,
  stem = 0,
  className,
}: GlobeMarkerProps) {
  const key = id ?? label;
  const { registerMarker, width, height } = useGlobeStable();
  const stemRef = useRef<SVGLineElement>(null);
  const headRef = useRef<SVGGElement>(null);
  const { hoveredMarker, focusedKey } = useGlobeInteraction();
  const ref = useRef<SVGGElement>(null);
  const [lon, lat] = coordinates;

  useEffect(
    () => registerMarker({ key, label, coordinates: [lon, lat], value }),
    [registerMarker, key, label, lon, lat, value]
  );

  // Count value changes so "onChange" replays its ripple.
  const changesRef = useRef({ value, count: 0 });
  if (changesRef.current.value !== value) {
    changesRef.current = { value, count: changesRef.current.count + 1 };
  }
  const changes = changesRef.current.count;

  useGlobeDrawer(({ projection, clipAngle, centre, centrePx }) => {
    const el = ref.current;
    if (!el) {
      return;
    }
    let opacity = 1;
    if (clipAngle !== null) {
      const distance = (geoDistance([lon, lat], centre) * 180) / Math.PI;
      opacity = Math.max(
        0,
        Math.min(1, (clipAngle - distance) / HORIZON_FADE_DEG)
      );
    }
    const point = projection([lon, lat]);
    if (!point || opacity <= 0) {
      el.setAttribute("visibility", "hidden");
      return;
    }
    el.setAttribute("visibility", "visible");
    el.setAttribute("opacity", opacity.toFixed(3));
    el.setAttribute(
      "transform",
      `translate(${point[0].toFixed(1)},${point[1].toFixed(1)})`
    );
    if (stem > 0) {
      // Outward from the disc centre in globe view (the disc sits
      // left of the facing panel, so the frame centre skewed
      // every stem), straight up in flat view (clipAngle null),
      // like the catalog pin. The bullet sits at the outer stem
      // end (PowerBA reference), shortened at the frame edge so
      // a limb pin's head stays on the card.
      const [hx, hy] = pinHeadPoint(
        point[0], point[1], stem, centrePx, width, height,
        clipAngle === null,
      );
      const ex = (hx - point[0]).toFixed(1);
      const ey = (hy - point[1]).toFixed(1);
      stemRef.current?.setAttribute("x2", ex);
      stemRef.current?.setAttribute("y2", ey);
      headRef.current?.setAttribute("transform", `translate(${ex},${ey})`);
    }
  });

  const r = size / 2;
  const active = hoveredMarker?.key === key || focusedKey === key;
  const fontSize = width < 480 ? 10 : 11;
  const text = value === undefined ? label : `${label} · ${formatValue(value)}`;

  return (
    <g
      className={cn("cursor-pointer", className)}
      data-globe-marker={key}
      ref={ref}
      visibility="hidden"
    >
      {stem > 0 && (
        <line
          ref={stemRef}
          stroke={color}
          strokeLinecap="round"
          strokeWidth={2.4}
          x1={0}
          x2={0}
          y1={0}
          y2={-stem}
        />
      )}
      {stem > 0 && (
        <circle fill={color} r={2} stroke={stroke} strokeWidth={1} />
      )}
      <g ref={headRef} transform={stem > 0 ? `translate(0,${-stem})` : undefined}>
      {(pulse === "always" || (pulse === "hover" && active)) && (
        <circle
          className="origin-center animate-ping [transform-box:fill-box] motion-reduce:hidden"
          fill={color}
          opacity={0.22}
          r={r}
        />
      )}
      {pulse === "onChange" && changes > 0 && (
        <circle
          className="origin-center animate-[ping_1s_cubic-bezier(0,0,0.2,1)_1_forwards] [transform-box:fill-box] motion-reduce:hidden"
          fill={color}
          key={changes}
          opacity={0.45}
          r={r}
        />
      )}
      {/* Larger invisible hit target (fingers), on the bullet. */}
      <circle fill="transparent" r={Math.max(11, r + 6)} />
      <circle fill={color} r={r} stroke={stroke} strokeWidth={strokeWidth} />
      {showLabel && (
        <text
          className="font-medium"
          fill="var(--foreground)"
          fontSize={fontSize}
          paintOrder="stroke"
          pointerEvents="none"
          stroke="var(--background)"
          strokeLinejoin="round"
          strokeWidth={3}
          x={r + 5}
          y={fontSize / 3}
        >
          {text}
        </text>
      )}
      </g>
    </g>
  );
}

GlobeMarker.displayName = "GlobeMarker";

/* -------------------------------------------------------------------------- */
/* GlobeLabels                                                                */
/* -------------------------------------------------------------------------- */

export interface GlobeLabelEntry {
  key: string;
  /** Plain name shown beside the marker (value lives in the panel/tooltip). */
  label: string;
  value: number;
  coordinates: [number, number];
  /** Pin stem length when the marker draws one: declutter avoids
   * the bullet head, not just the anchor dot. */
  stem?: number;
}

/**
 * Rotation-aware marker labels. The old static top-5 selection
 * (globeLabelIndices, 7° apart on the sphere) stacked labels as the
 * globe auto-rotated — screen distance collapses near the limb —
 * and country markers got no label at all, so FMCG countries were
 * unlabelled pins. This layer re-runs screen-space declutter on the
 * projected positions every frame: priority by value with hysteresis
 * for labels already shown, tile-size cap, back-hemisphere labels
 * hidden, limb labels faded. Direct DOM writes, no React churn.
 */
export function GlobeLabels({ entries }: { entries: GlobeLabelEntry[] }) {
  const { width, height } = useGlobeStable();
  const refs = useRef(new Map<string, SVGTextElement>());
  const shownRef = useRef<ReadonlySet<string>>(new Set());
  const fontSize = width > 0 && width < 240 ? 9 : width > 0 && width < 480 ? 10 : 11;
  useGlobeDrawer(({ projection, clipAngle, centre, centrePx }) => {
    const candidates = entries.map((e) => {
      const point = projection(e.coordinates);
      const distance = (geoDistance(e.coordinates, centre) * 180) / Math.PI;
      const opacity = globeLabelOpacity(distance, clipAngle);
      const head = point && e.stem
        ? pinHeadPoint(point[0], point[1], e.stem, centrePx, width, height,
            clipAngle === null)
        : point;
      return {
        key: e.key, text: e.label, value: e.value,
        x: point ? point[0] : Number.NaN, y: point ? point[1] : Number.NaN,
        pinX: head ? head[0] : Number.NaN,
        pinY: head ? head[1] : Number.NaN,
        visible: !!point && opacity > 0, opacity,
      };
    });
    // Keep labels off the chrome: Globe/Map toggle top-left, zoom
    // top-right, the passive facing panel bottom-right, and (on
    // roomy tiles, where it overlays instead of sitting in a
    // strip below) the legend bottom-left. The facing zone
    // matches the chrome layout the panel itself uses.
    // Row count matters: without it panelMaxHeight is the height
    // cap (~52% of the tile), reserving far more than the actual
    // four-row panel and dropping labels that would have fit.
    const chrome = globeChromeLayout(width, height, { rowCount: 4 });
    const reserved = globeLabelReservedBoxes(width, height, chrome);
    const placed = globeScreenLabels(candidates, width, height, {
      fontSize, previous: shownRef.current, reserved, truncate: true,
    });
    shownRef.current = new Set(placed.keys());
    for (const c of candidates) {
      const el = refs.current.get(c.key);
      if (!el) continue;
      const at = placed.get(c.key);
      if (!at) {
        el.setAttribute("visibility", "hidden");
        continue;
      }
      el.setAttribute("visibility", "visible");
      // Truncated on tiny tiles (declutter ellipsised it to fit
      // the free zone); full name returns when the card grows.
      if (el.textContent !== at.text) el.textContent = at.text;
      el.setAttribute("x", at.x.toFixed(1));
      el.setAttribute("y", at.y.toFixed(1));
      el.setAttribute("text-anchor", at.anchor);
      el.setAttribute("opacity", c.opacity.toFixed(3));
    }
  });
  return (
    <g pointerEvents="none">
      {entries.map((e) => (
        <text
          className="font-medium"
          data-globe-label={e.key}
          fill="var(--foreground)"
          fontSize={fontSize}
          key={e.key}
          paintOrder="stroke"
          ref={(el) => {
            if (el) refs.current.set(e.key, el);
            else refs.current.delete(e.key);
          }}
          stroke="var(--background)"
          strokeLinejoin="round"
          strokeWidth={3}
          visibility="hidden"
        >
          {e.label}
        </text>
      ))}
    </g>
  );
}

GlobeLabels.displayName = "GlobeLabels";
