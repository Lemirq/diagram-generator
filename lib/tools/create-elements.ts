import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import { buildSceneElements, type ElementSkeleton } from '@/lib/excalidraw-helpers'

export async function createElements(
  args: { elements: ElementSkeleton[] },
  api: ExcalidrawImperativeAPI
): Promise<string> {
  const existing = api.getSceneElements()
  const newElements = buildSceneElements(args.elements)
  api.updateScene({ elements: [...existing, ...newElements] })

  const ids = args.elements.map(e => e.id).join(', ')
  return `Created ${args.elements.length} element(s): ${ids}`
}
