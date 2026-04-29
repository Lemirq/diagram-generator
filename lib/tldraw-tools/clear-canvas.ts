import type { Editor } from '@tldraw/tldraw'
import { clearRegistry } from '@/lib/tldraw-helpers'

export async function clearCanvas(_args: unknown, editor: Editor): Promise<string> {
  const shapes = editor.getCurrentPageShapes()
  if (shapes.length === 0) {
    clearRegistry()
    return 'Canvas already empty.'
  }
  editor.deleteShapes(shapes.map(s => s.id))
  clearRegistry()
  return `Cleared ${shapes.length} shape(s).`
}
