import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import { clearRegistry } from '@/lib/excalidraw-helpers'

export async function clearCanvas(
  _args: Record<string, never>,
  api: ExcalidrawImperativeAPI
): Promise<string> {
  api.updateScene({ elements: [] })
  clearRegistry()
  return 'Canvas cleared. Ready for a new diagram.'
}
