import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import { getSemanticId } from '@/lib/excalidraw-helpers'

export async function getSceneSummary(
  _args: Record<string, never>,
  api: ExcalidrawImperativeAPI
): Promise<string> {
  const elements = api.getSceneElements().filter(el => !el.isDeleted)

  if (elements.length === 0) {
    return 'Canvas is empty. No elements yet.'
  }

  const lines = elements.map(el => {
    const semanticId = getSemanticId(el.id) ?? el.id
    const label = (el as any).text ?? (el as any).label?.text ?? ''
    const pos = `(${Math.round(el.x)}, ${Math.round(el.y)})`
    const labelPart = label ? ` "${label}"` : ''

    if (el.type === 'arrow') {
      const arrow = el as any
      const start = arrow.startBinding ? getSemanticId(arrow.startBinding.elementId) ?? arrow.startBinding.elementId : '?'
      const end = arrow.endBinding ? getSemanticId(arrow.endBinding.elementId) ?? arrow.endBinding.elementId : '?'
      return `- ${semanticId} [arrow]${labelPart} ${start} → ${end}`
    }

    return `- ${semanticId} [${el.type}]${labelPart} at ${pos}`
  })

  return `Elements (${elements.length}):\n${lines.join('\n')}`
}
