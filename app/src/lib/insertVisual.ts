// Insert → Buttons / Shapes / Image / Sparklines and Design → Page size /
// Page background / Wallpaper: the PBIR `objects` a new visual is created
// with (`report.visual.add` objects) and the page presets. Encodings match
// what the renderer reads (shape.tileShape, visualLink, general.imageUrl).

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }
export type JsonObject = Record<string, JsonValue>

const literal = (value: string): JsonObject => ({ expr: { Literal: { Value: value } } })
const textProp = (value: string): JsonObject => literal(`'${value.replace(/'/g, "''")}'`)
const boolProp = (value: boolean): JsonObject => literal(value ? 'true' : 'false')
const props = (properties: JsonObject): JsonObject[] => [{ properties }]

export interface InsertSpec {
  visualType: string
  width: number
  height: number
  objects?: JsonObject
  containerObjects?: JsonObject
}

export const SHAPES: { id: string; label: string }[] = [
  { id: 'rectangle', label: 'Rectangle' },
  { id: 'roundedRectangle', label: 'Rounded rectangle' },
  { id: 'oval', label: 'Oval' },
  { id: 'triangle', label: 'Triangle' },
  { id: 'diamond', label: 'Diamond' },
  { id: 'pentagon', label: 'Pentagon' },
  { id: 'hexagon', label: 'Hexagon' },
  { id: 'arrow', label: 'Right arrow' },
  { id: 'chevron', label: 'Chevron' },
  { id: 'heart', label: 'Heart' },
  { id: 'plus', label: 'Plus' },
  { id: 'star', label: 'Star' },
]

export function shapeSpec(tileShape: string): InsertSpec {
  return {
    visualType: 'basicShape',
    width: 160,
    height: 120,
    objects: { shape: props({ tileShape: textProp(tileShape) }) },
  }
}

export type ButtonActionSpec =
  | { kind: 'blank' }
  | { kind: 'back' }
  | { kind: 'page'; pageName: string; label: string }
  | { kind: 'applyAllSlicers' }
  | { kind: 'clearAllSlicers' }

/** An action button; navigation buttons carry their label as visible text. */
export function buttonSpec(action: ButtonActionSpec): InsertSpec {
  const link: JsonObject = { show: boolProp(action.kind !== 'blank') }
  let label: string | null = null
  switch (action.kind) {
    case 'back':
      link.type = textProp('Back')
      label = 'Back'
      break
    case 'page':
      link.type = textProp('PageNavigation')
      link.navigationSection = textProp(action.pageName)
      label = action.label
      break
    case 'applyAllSlicers':
      link.type = textProp('ApplyAllSlicers')
      label = 'Apply'
      break
    case 'clearAllSlicers':
      link.type = textProp('ClearAllSlicers')
      label = 'Clear slicers'
      break
    case 'blank':
      break
  }
  const objects: JsonObject = { visualLink: props(link) }
  if (label) objects.text = props({ show: boolProp(true), text: textProp(label) })
  return { visualType: 'actionButton', width: 140, height: 48, objects }
}

/** An image visual from a data URI picked on disk (never a web URL). */
export function imageSpec(dataUri: string): InsertSpec {
  return {
    visualType: 'image',
    width: 320,
    height: 240,
    objects: {
      general: props({ imageUrl: { image: { url: textProp(dataUri), scaling: 'Fit' } } }),
    },
  }
}

/** A sparkline: a small line chart without title or axes. */
export function sparklineSpec(): InsertSpec {
  return {
    visualType: 'lineChart',
    width: 240,
    height: 80,
    objects: {
      categoryAxis: props({ show: boolProp(false) }),
      valueAxis: props({ show: boolProp(false) }),
      legend: props({ show: boolProp(false) }),
    },
    containerObjects: { title: props({ show: boolProp(false) }) },
  }
}

export const PAGE_SIZES: { id: string; label: string; width: number; height: number }[] = [
  { id: '16-9', label: '16:9 (1280 × 720)', width: 1280, height: 720 },
  { id: '4-3', label: '4:3 (960 × 720)', width: 960, height: 720 },
  { id: 'letter', label: 'Letter (1056 × 816)', width: 1056, height: 816 },
  { id: 'tooltip', label: 'Tooltip (320 × 240)', width: 320, height: 240 },
  { id: 'mobile', label: 'Mobile (420 × 740)', width: 420, height: 740 },
]

export const PAGE_COLORS: { label: string; color: string }[] = [
  { label: 'White', color: '#FFFFFF' },
  { label: 'Warm paper', color: '#F7F5EF' },
  { label: 'Light grey', color: '#F2F2F2' },
  { label: 'PowerBIN navy', color: '#1D4E79' },
  { label: 'Charcoal', color: '#252423' },
  { label: 'None (theme default)', color: '' },
]
