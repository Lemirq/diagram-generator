import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import { buildSceneElements, applyCamera, isRegistered, resolveId, unregisterElements, arrowReferencesDeletedElements, findLayoutIssues, focusOnElements, type ElementSkeleton } from '@/lib/excalidraw-helpers'

export async function createElements(
  args: { elements: ElementSkeleton[] },
  api: ExcalidrawImperativeAPI
): Promise<string> {
  const allElements = args.elements ?? []
  const results: string[] = []
  let realCount = 0
  let skippedCount = 0

  // Process elements in order — real elements are batched, pseudo-elements
  // (cameraUpdate, delete) are handled immediately when encountered.
  const pendingReal: ElementSkeleton[] = []

  const flushPending = () => {
    if (pendingReal.length === 0) return
    const toCreate = pendingReal.filter(el => !isRegistered(el.id))
    skippedCount += pendingReal.length - toCreate.length
    if (toCreate.length > 0) {
      const built = buildSceneElements(toCreate, api.getSceneElements())
      api.updateScene({ elements: [...api.getSceneElements(), ...built] })
      focusOnElements(api, built)
      realCount += toCreate.length
    }
    pendingReal.length = 0
  }

  for (const el of allElements) {
    if (el.type === 'cameraUpdate') {
      flushPending()
      applyCamera({ x: el.x ?? 0, y: el.y ?? 0, width: el.width ?? 800, height: el.height ?? 600 }, api)
    } else if (el.type === 'delete') {
      flushPending()
      // ids is comma-separated semantic IDs
      const idsToDelete = (el.ids ?? '').split(',').map(s => s.trim()).filter(Boolean)
      if (idsToDelete.length > 0) {
        const excalidrawIds = new Set(
          idsToDelete.map(id => resolveId(id)).filter((id): id is string => id != null)
        )
        const semanticIds = new Set(idsToDelete)
        const remaining = api.getSceneElements().filter(e => {
          if (excalidrawIds.has(e.id)) return false
          if (arrowReferencesDeletedElements(e, semanticIds, excalidrawIds)) return false
          return true
        })
        api.updateScene({ elements: remaining })
        unregisterElements(idsToDelete)
        results.push(`Deleted: ${idsToDelete.join(', ')}`)
      }
    } else {
      pendingReal.push(el)
    }
  }

  // Flush any remaining real elements
  flushPending()

  const cameraCount = allElements.filter(e => e.type === 'cameraUpdate').length
  const deleteCount = allElements.filter(e => e.type === 'delete').length
  const layoutIssues = findLayoutIssues(api.getSceneElements())
  const allIds = allElements
    .filter(e => e.type !== 'cameraUpdate' && e.type !== 'delete')
    .map(e => e.id)
    .join(', ')
  const skippedNote = skippedCount > 0 ? ` (${skippedCount} already streamed)` : ''
  const layoutNote = layoutIssues.length > 0
    ? `\nLayout warning: ${layoutIssues.join('; ')}. Fix overlaps with update_elements or delete/recreate before declaring the diagram complete.`
    : ''
  if (realCount === 0 && cameraCount > 0 && deleteCount === 0 && results.length === 0) {
    return `Camera updated. No real elements created yet. Continue with another create_elements call that adds shapes/arrows.${layoutNote}`
  }
  if (results.length > 0) {
    return `Created ${realCount} element(s)${skippedNote}: ${allIds}\n${results.join('\n')}${layoutNote}`
  }
  return `Created ${realCount} element(s)${skippedNote}: ${allIds}${layoutNote}`
}
