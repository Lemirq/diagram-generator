import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import { resolveId, isRegistered, getAllSemanticIds, type ElementSkeleton } from '@/lib/excalidraw-helpers'

export async function updateElements(
  args: { updates: Array<{ id: string; changes: Partial<ElementSkeleton> }> },
  api: ExcalidrawImperativeAPI
): Promise<string> {
  // Validate all IDs before touching the scene
  const unknown = args.updates.filter(u => !isRegistered(u.id)).map(u => u.id)
  if (unknown.length > 0) {
    const valid = getAllSemanticIds().join(', ') || '(none)'
    return `Error: element(s) not found: ${unknown.join(', ')}. Valid IDs: ${valid}`
  }

  const elements = api.getSceneElements().map(el => {
    const update = args.updates.find(u => resolveId(u.id) === el.id)
    if (!update) return el

    const { changes } = update
    return {
      ...el,
      ...(changes.x !== undefined && { x: changes.x }),
      ...(changes.y !== undefined && { y: changes.y }),
      ...(changes.width !== undefined && { width: changes.width }),
      ...(changes.height !== undefined && { height: changes.height }),
      ...(changes.style?.strokeColor && { strokeColor: changes.style.strokeColor }),
      ...(changes.style?.backgroundColor && { backgroundColor: changes.style.backgroundColor }),
      ...(changes.style?.roughness !== undefined && { roughness: changes.style.roughness }),
      ...(changes.style?.strokeStyle && { strokeStyle: changes.style.strokeStyle }),
      ...(changes.style?.strokeWidth && { strokeWidth: changes.style.strokeWidth }),
      ...(changes.style?.opacity !== undefined && { opacity: changes.style.opacity }),
      ...(changes.style?.fillStyle && { fillStyle: changes.style.fillStyle }),
    }
  })

  api.updateScene({ elements })
  const ids = args.updates.map(u => u.id).join(', ')
  return `Updated element(s): ${ids}`
}
