import type { Editor } from '@tldraw/tldraw'
import { createShapeId, createBindingId, toRichText } from 'tldraw'
import { registerShape, isRegistered, tldrawIdFor } from '@/lib/tldraw-helpers'

export interface TldrawShapeSpec {
  type: 'rectangle' | 'ellipse' | 'diamond' | 'text' | 'arrow' | 'zoomToFit'
  id?: string
  x?: number
  y?: number
  width?: number
  height?: number
  // geo shapes
  label?: string
  color?: string
  fill?: 'none' | 'semi' | 'solid'
  opacity?: number
  dash?: 'solid' | 'dashed' | 'dotted'
  // text shapes
  text?: string
  size?: 's' | 'm' | 'l' | 'xl'
  // arrows
  startId?: string
  endId?: string
  arrowhead?: 'arrow' | 'none' | 'dot' | 'bar'
}

const COLOR_MAP: Record<string, string> = {
  blue: 'blue',
  green: 'green',
  red: 'red',
  orange: 'orange',
  yellow: 'yellow',
  violet: 'violet',
  grey: 'grey',
  gray: 'grey',
  black: 'black',
  white: 'white',
  'light-blue': 'light-blue',
  'light-green': 'light-green',
  'light-violet': 'light-violet',
}

function toTldrawColor(c?: string): string {
  if (!c) return 'black'
  return COLOR_MAP[c.toLowerCase()] ?? 'black'
}

function toTldrawFill(f?: string): string {
  if (f === 'solid') return 'solid'
  if (f === 'semi') return 'semi'
  return 'none'
}

export function applyTldrawShape(editor: Editor, spec: TldrawShapeSpec): void {
  if (spec.type === 'zoomToFit') {
    editor.zoomToFit({ animation: { duration: 300 } })
    return
  }

  if (!spec.id) return

  if (spec.type === 'arrow') {
    const arrowId = createShapeId(spec.id)

    if (isRegistered(spec.id)) return
    registerShape(spec.id)

    editor.createShape({
      id: arrowId,
      type: 'arrow',
      x: spec.x ?? 0,
      y: spec.y ?? 0,
      opacity: spec.opacity ?? 1,
      props: {
        richText: toRichText(spec.label ?? ''),
        color: toTldrawColor(spec.color) as any,
        size: 'm',
        dash: (spec.dash ?? 'solid') as any,
        arrowheadStart: 'none' as any,
        arrowheadEnd: (spec.arrowhead ?? 'arrow') as any,
        start: { x: 0, y: 0 },
        end: { x: 100, y: 0 },
        bend: 0,
      },
    })

    const bindings: Parameters<Editor['createBindings']>[0] = []
    if (spec.startId) {
      bindings.push({
        id: createBindingId(),
        type: 'arrow',
        fromId: arrowId,
        toId: tldrawIdFor(spec.startId),
        props: { terminal: 'start', normalizedAnchor: { x: 0.5, y: 0.5 }, isExact: false, isPrecise: false, snap: 'edge' },
      } as any)
    }
    if (spec.endId) {
      bindings.push({
        id: createBindingId(),
        type: 'arrow',
        fromId: arrowId,
        toId: tldrawIdFor(spec.endId),
        props: { terminal: 'end', normalizedAnchor: { x: 0.5, y: 0.5 }, isExact: false, isPrecise: false, snap: 'edge' },
      } as any)
    }
    if (bindings.length > 0) {
      editor.createBindings(bindings)
    }
    return
  }

  if (spec.type === 'text') {
    if (isRegistered(spec.id)) return
    registerShape(spec.id)
    editor.createShape({
      id: createShapeId(spec.id),
      type: 'text',
      x: spec.x ?? 0,
      y: spec.y ?? 0,
      opacity: spec.opacity ?? 1,
      props: {
        richText: toRichText(spec.text ?? spec.label ?? ''),
        color: toTldrawColor(spec.color) as any,
        size: (spec.size ?? 'm') as any,
        font: 'sans' as any,
        textAlign: 'middle' as any,
        autoSize: true,
        w: spec.width ?? 200,
        scale: 1,
      },
    })
    return
  }

  // geo shape (rectangle, ellipse, diamond)
  if (isRegistered(spec.id)) return
  registerShape(spec.id)
  const geoType = spec.type === 'rectangle' ? 'rectangle' : spec.type
  editor.createShape({
    id: createShapeId(spec.id),
    type: 'geo',
    x: spec.x ?? 0,
    y: spec.y ?? 0,
    opacity: spec.opacity ?? 1,
    props: {
      geo: geoType as any,
      w: spec.width ?? 160,
      h: spec.height ?? 64,
      richText: toRichText(spec.label ?? ''),
      color: toTldrawColor(spec.color) as any,
      fill: toTldrawFill(spec.fill) as any,
      size: 'm' as any,
      font: 'sans' as any,
      align: 'middle' as any,
      verticalAlign: 'middle' as any,
      dash: (spec.dash ?? 'solid') as any,
      growY: 0,
      scale: 1,
      url: '',
      labelColor: 'black' as any,
    },
  })
}

interface CreateShapesArgs {
  shapes: TldrawShapeSpec[]
}

export async function createShapes(args: CreateShapesArgs, editor: Editor): Promise<string> {
  const shapes = args.shapes ?? []
  let created = 0
  let skipped = 0

  for (const spec of shapes) {
    if (spec.type === 'zoomToFit') {
      applyTldrawShape(editor, spec)
      continue
    }
    if (!spec.id) { skipped++; continue }
    if (isRegistered(spec.id)) { skipped++; continue }
    applyTldrawShape(editor, spec)
    created++
  }

  return `Created ${created} shape(s)${skipped > 0 ? `, skipped ${skipped} (already exist)` : ''}.`
}
