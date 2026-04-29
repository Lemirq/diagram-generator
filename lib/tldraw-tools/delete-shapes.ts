import type { Editor } from '@tldraw/tldraw'
import { tldrawIdFor, unregisterShapes } from '@/lib/tldraw-helpers'

interface DeleteShapesArgs {
  ids: string[]
}

export async function deleteShapes(args: DeleteShapesArgs, editor: Editor): Promise<string> {
  const ids = args.ids ?? []
  if (ids.length === 0) return 'No IDs provided.'

  const tldrawIds = ids.map(id => tldrawIdFor(id))
  const existing = tldrawIds.filter(id => editor.getShape(id) !== undefined)

  if (existing.length === 0) return `None of ${ids.join(', ')} found on canvas.`

  editor.deleteShapes(existing)
  unregisterShapes(ids)

  return `Deleted ${existing.length} shape(s).`
}
