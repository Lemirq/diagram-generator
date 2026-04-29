import type { Editor } from '@tldraw/tldraw'
import { toRichText } from 'tldraw'
import { tldrawIdFor, shapeExists } from '@/lib/tldraw-helpers'

interface ShapeUpdate {
  id: string
  changes: {
    x?: number
    y?: number
    width?: number
    height?: number
    label?: string
    color?: string
    fill?: 'none' | 'semi' | 'solid'
    opacity?: number
    dash?: string
  }
}

interface UpdateShapesArgs {
  updates: ShapeUpdate[]
}

export async function updateShapes(args: UpdateShapesArgs, editor: Editor): Promise<string> {
  const updates = args.updates ?? []
  let updated = 0
  const missing: string[] = []

  for (const { id, changes } of updates) {
    if (!shapeExists(editor, id)) {
      missing.push(id)
      continue
    }

    const shapeId = tldrawIdFor(id)
    const shape = editor.getShape(shapeId)
    if (!shape) continue

    const partial: Record<string, unknown> = { id: shapeId }

    if (changes.x !== undefined) partial.x = changes.x
    if (changes.y !== undefined) partial.y = changes.y
    if (changes.opacity !== undefined) partial.opacity = changes.opacity

    const propsChanges: Record<string, unknown> = {}
    if (changes.width !== undefined) propsChanges.w = changes.width
    if (changes.height !== undefined) propsChanges.h = changes.height
    if (changes.label !== undefined) propsChanges.richText = toRichText(changes.label)
    if (changes.color !== undefined) propsChanges.color = changes.color
    if (changes.fill !== undefined) propsChanges.fill = changes.fill === 'solid' ? 'solid' : changes.fill === 'semi' ? 'semi' : 'none'
    if (changes.dash !== undefined) propsChanges.dash = changes.dash

    if (Object.keys(propsChanges).length > 0) {
      partial.props = propsChanges
    }

    editor.updateShape(partial as any)
    updated++
  }

  const result = [`Updated ${updated} shape(s).`]
  if (missing.length > 0) result.push(`Not found: ${missing.join(', ')}.`)
  return result.join(' ')
}
