import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import { parseMermaidToExcalidraw } from '@excalidraw/mermaid-to-excalidraw'
import { convertToExcalidrawElements } from '@excalidraw/excalidraw'

export async function addFromMermaid(
  args: { syntax: string },
  api: ExcalidrawImperativeAPI
): Promise<string> {
  const { elements: skeletons } = await parseMermaidToExcalidraw(args.syntax)
  const converted = convertToExcalidrawElements(skeletons)
  const existing = api.getSceneElements()
  api.updateScene({ elements: [...existing, ...converted] })
  return `Added ${converted.length} element(s) from mermaid diagram.`
}
