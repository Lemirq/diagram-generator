import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import { resolveId, isRegistered, getAllSemanticIds, unregisterElements, arrowReferencesDeletedElements } from '@/lib/excalidraw-helpers'

export async function deleteElements(
  args: { ids: string[] },
  api: ExcalidrawImperativeAPI
): Promise<string> {
  const unknown = args.ids.filter(id => !isRegistered(id))
  if (unknown.length > 0) {
    const valid = getAllSemanticIds().join(', ') || '(none)'
    return `Error: element(s) not found: ${unknown.join(', ')}. Valid IDs: ${valid}`
  }

  const excalidrawIds = new Set(args.ids.map(id => resolveId(id)!))
  const semanticIds = new Set(args.ids)

  const elements = api.getSceneElements().filter(el => {
    if (excalidrawIds.has(el.id)) return false
    if (arrowReferencesDeletedElements(el, semanticIds, excalidrawIds)) return false
    return true
  })

  api.updateScene({ elements })
  unregisterElements(args.ids)
  return `Deleted element(s): ${args.ids.join(', ')}`
}
