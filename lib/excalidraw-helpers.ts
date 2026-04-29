import { convertToExcalidrawElements } from '@excalidraw/excalidraw'

// ── Semantic ID Registry ─────────────────────────────────────────
const registry = new Map<string, string>()

export function registerElement(semanticId: string, excalidrawId: string): void {
  registry.set(semanticId, excalidrawId)
}

export function resolveId(semanticId: string): string | undefined {
  return registry.get(semanticId)
}

export function getAllSemanticIds(): string[] {
  return Array.from(registry.keys())
}

export function unregisterElements(semanticIds: string[]): void {
  semanticIds.forEach(id => registry.delete(id))
}

export function clearRegistry(): void {
  registry.clear()
}

export function isRegistered(semanticId: string): boolean {
  return registry.has(semanticId)
}

/** Reverse lookup: excalidraw UUID → semantic ID */
export function getSemanticId(excalidrawId: string): string | undefined {
  for (const [semId, exId] of registry.entries()) {
    if (exId === excalidrawId) return semId
  }
  return undefined
}

// ── Element Skeletons ─────────────────────────────────────────────
export interface ElementSkeleton {
  id: string
  type: 'rectangle' | 'ellipse' | 'diamond' | 'arrow' | 'text' | 'line'
  x: number
  y: number
  width?: number
  height?: number
  label?: string
  style?: {
    strokeColor?: string
    backgroundColor?: string
    roughness?: 0 | 1
    strokeStyle?: 'solid' | 'dashed' | 'dotted'
    strokeWidth?: 1 | 2 | 3
  }
  startBinding?: string  // semantic ID of source element
  endBinding?: string    // semantic ID of target element
}

/**
 * Converts ElementSkeletons → full Excalidraw elements.
 * Resolves semantic binding IDs to Excalidraw UUIDs.
 * Registers new semantic IDs into the registry.
 */
export function buildSceneElements(skeletons: ElementSkeleton[]): ReturnType<typeof convertToExcalidrawElements> {
  // Generate deterministic UUIDs so we can match after conversion
  const uuids = skeletons.map(() => crypto.randomUUID())

  const input = skeletons.map((skel, i) => {
    const base: Record<string, unknown> = {
      id: uuids[i],
      type: skel.type,
      x: skel.x,
      y: skel.y,
      width: skel.width ?? 200,
      height: skel.height ?? 80,
      roughness: skel.style?.roughness ?? 0,
      strokeWidth: skel.style?.strokeWidth ?? 2,
      strokeStyle: skel.style?.strokeStyle ?? 'solid',
    }
    if (skel.style?.strokeColor) base.strokeColor = skel.style.strokeColor
    if (skel.style?.backgroundColor) base.backgroundColor = skel.style.backgroundColor
    if (skel.label) base.label = { text: skel.label }

    if (skel.type === 'arrow') {
      if (skel.startBinding) {
        const startId = resolveId(skel.startBinding)
        if (startId) base.start = { id: startId }
      }
      if (skel.endBinding) {
        const endId = resolveId(skel.endBinding)
        if (endId) base.end = { id: endId }
      }
    }

    return base
  })

  const converted = convertToExcalidrawElements(
    input as Parameters<typeof convertToExcalidrawElements>[0]
  )

  // Register semantic IDs: find each converted element by its UUID
  skeletons.forEach((skel, i) => {
    const el = converted.find((e) => e.id === uuids[i])
    if (el) registerElement(skel.id, el.id)
  })

  return converted
}
