import type { Editor, TLShapeId } from '@tldraw/tldraw'

// TL Draw shape IDs are deterministic: `shape:${semanticId}`
export function tldrawIdFor(semanticId: string): TLShapeId {
  return `shape:${semanticId}` as TLShapeId
}

// Registry tracks which semantic IDs have been created on the canvas
const registry = new Set<string>()

export function registerShape(semanticId: string): void {
  registry.add(semanticId)
}

export function isRegistered(semanticId: string): boolean {
  return registry.has(semanticId)
}

export function unregisterShapes(semanticIds: string[]): void {
  semanticIds.forEach(id => registry.delete(id))
}

export function clearRegistry(): void {
  registry.clear()
}

export function getAllSemanticIds(): string[] {
  return Array.from(registry.values())
}

/** Verify the shape actually exists on the canvas */
export function shapeExists(editor: Editor, semanticId: string): boolean {
  return editor.getShape(tldrawIdFor(semanticId)) !== undefined
}
