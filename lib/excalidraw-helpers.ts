import { convertToExcalidrawElements } from '@excalidraw/excalidraw'
import type { ExcalidrawElement, ExcalidrawTextElement } from '@excalidraw/excalidraw/element/types'
import type { AppState, ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'

const CAMERA_LERP_SPEED = 0.18
const CAMERA_SETTLE_DELTA = 0.5

interface ViewportRect {
  x: number
  y: number
  width: number
  height: number
}

interface CameraController {
  animated: ViewportRect | null
  target: ViewportRect | null
  frame: number | null
}

const cameraControllers = new WeakMap<ExcalidrawImperativeAPI, CameraController>()
const MIN_LABEL_BOX_WIDTH = 120
const MIN_LABEL_BOX_HEIGHT = 60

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

export function getArrowSemanticBindings(element: ExcalidrawElement): {
  start?: string
  end?: string
} {
  if (element.type !== 'arrow') return {}
  const customData = element.customData
  return {
    start: typeof customData?.semanticStartBinding === 'string' ? customData.semanticStartBinding : undefined,
    end: typeof customData?.semanticEndBinding === 'string' ? customData.semanticEndBinding : undefined,
  }
}

export function arrowReferencesDeletedElements(
  element: ExcalidrawElement,
  deletedSemanticIds: Set<string>,
  deletedExcalidrawIds: Set<string>
): boolean {
  if (element.type !== 'arrow') return false
  const arrow = element
  if (
    (arrow.startBinding && deletedExcalidrawIds.has(arrow.startBinding.elementId)) ||
    (arrow.endBinding && deletedExcalidrawIds.has(arrow.endBinding.elementId))
  ) {
    return true
  }

  const semantic = getArrowSemanticBindings(element)
  return (
    (semantic.start !== undefined && deletedSemanticIds.has(semantic.start)) ||
    (semantic.end !== undefined && deletedSemanticIds.has(semantic.end))
  )
}

function getElementBounds(element: ExcalidrawElement): { x1: number; y1: number; x2: number; y2: number } {
  if (element.type === 'arrow' || element.type === 'line') {
    const points = (element.points ?? []).map(([px, py]) => ({ x: element.x + px, y: element.y + py }))
    const xs = [element.x, ...points.map(p => p.x)]
    const ys = [element.y, ...points.map(p => p.y)]
    return {
      x1: Math.min(...xs),
      y1: Math.min(...ys),
      x2: Math.max(...xs),
      y2: Math.max(...ys),
    }
  }
  return {
    x1: element.x,
    y1: element.y,
    x2: element.x + element.width,
    y2: element.y + element.height,
  }
}

function boxesOverlap(
  a: { x1: number; y1: number; x2: number; y2: number },
  b: { x1: number; y1: number; x2: number; y2: number },
  padding = 8
): boolean {
  return !(
    a.x2 + padding <= b.x1 ||
    b.x2 + padding <= a.x1 ||
    a.y2 + padding <= b.y1 ||
    b.y2 + padding <= a.y1
  )
}

function isLikelyZone(element: ExcalidrawElement): boolean {
  if (element.type !== 'rectangle') return false
  return (element.opacity ?? 100) <= 40 && (element.width >= 320 || element.height >= 160)
}

function describeElement(element: ExcalidrawElement): string {
  return getSemanticId(element.id) ?? element.id
}

export function findLayoutIssues(elements: readonly ExcalidrawElement[]): string[] {
  const visible = elements.filter(el => !el.isDeleted)
  const byId = new Map(visible.map(el => [el.id, el]))
  const zones = visible.filter(isLikelyZone)
  const titleBandHeight = 64
  const candidates = visible.filter(el => {
    if (el.type === 'arrow' || el.type === 'line') return false
    if (isLikelyZone(el)) return false
    if (el.type === 'text' && el.containerId) return false
    return true
  })

  const issues: string[] = []

  for (const element of visible) {
    if (element.type !== 'text' || !element.containerId) continue
    const container = byId.get(element.containerId)
    if (!container || container.isDeleted) continue
    const text = element as ExcalidrawTextElement
    const maxWidth = Math.max(container.width - 24, 40)
    const maxHeight = Math.max(container.height - 18, 24)
    if (text.width > maxWidth || text.height > maxHeight) {
      issues.push(`${describeElement(container)} label is too large for its box`)
    }
    if (issues.length >= 6) return issues
  }

  for (const zone of zones) {
    const titleBand = {
      x1: zone.x + 8,
      y1: zone.y + 8,
      x2: zone.x + zone.width - 8,
      y2: zone.y + titleBandHeight,
    }
    for (const candidate of candidates) {
      if (candidate.id === zone.id) continue
      if (candidate.type === 'text' && !candidate.containerId) {
        const textBounds = getElementBounds(candidate)
        if (boxesOverlap(textBounds, titleBand, 0)) continue
      }
      if (boxesOverlap(getElementBounds(candidate), titleBand, 0)) {
        issues.push(`${describeElement(candidate)} intrudes into ${describeElement(zone)} title area`)
      }
      if (issues.length >= 6) return issues
    }
  }

  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const a = candidates[i]
      const b = candidates[j]
      if (boxesOverlap(getElementBounds(a), getElementBounds(b))) {
        issues.push(`${describeElement(a)} overlaps ${describeElement(b)}`)
      }
      if (issues.length >= 6) return issues
    }
  }

  return issues
}

function normalizeViewport(viewport: ViewportRect): ViewportRect {
  const ratio = viewport.width / viewport.height
  if (Math.abs(ratio - 4 / 3) < 0.01) return viewport
  return ratio > 4 / 3
    ? { ...viewport, height: Math.round(viewport.width * 3 / 4) }
    : { ...viewport, width: Math.round(viewport.height * 4 / 3) }
}

function getCameraController(api: ExcalidrawImperativeAPI): CameraController {
  let controller = cameraControllers.get(api)
  if (!controller) {
    controller = { animated: null, target: null, frame: null }
    cameraControllers.set(api, controller)
  }
  return controller
}

function getCanvasSize(api: ExcalidrawImperativeAPI): { width: number; height: number } {
  const appState = api.getAppState()
  const width = appState.width > 0 ? appState.width : window.innerWidth
  const height = appState.height > 0 ? appState.height : window.innerHeight
  return { width, height }
}

function updateViewport(api: ExcalidrawImperativeAPI, viewport: ViewportRect): void {
  const { width: canvasWidth, height: canvasHeight } = getCanvasSize(api)
  const zoom = Math.min(canvasWidth / viewport.width, canvasHeight / viewport.height) * 0.88
  const scrollX = (canvasWidth / 2) - (viewport.x + viewport.width / 2) * zoom
  const scrollY = (canvasHeight / 2) - (viewport.y + viewport.height / 2) * zoom
  api.updateScene({ appState: { scrollX, scrollY, zoom: { value: zoom as AppState['zoom']['value'] } } })
}

function animateViewport(api: ExcalidrawImperativeAPI): void {
  const controller = getCameraController(api)
  if (!controller.animated || !controller.target) {
    controller.frame = null
    return
  }

  const animated = controller.animated
  const target = controller.target

  animated.x += (target.x - animated.x) * CAMERA_LERP_SPEED
  animated.y += (target.y - animated.y) * CAMERA_LERP_SPEED
  animated.width += (target.width - animated.width) * CAMERA_LERP_SPEED
  animated.height += (target.height - animated.height) * CAMERA_LERP_SPEED
  updateViewport(api, animated)

  const delta = Math.abs(target.x - animated.x)
    + Math.abs(target.y - animated.y)
    + Math.abs(target.width - animated.width)
    + Math.abs(target.height - animated.height)

  if (delta > CAMERA_SETTLE_DELTA) {
    controller.frame = requestAnimationFrame(() => animateViewport(api))
    return
  }

  controller.animated = { ...target }
  updateViewport(api, controller.animated)
  controller.frame = null
}

// ── Element Skeletons ─────────────────────────────────────────────
export interface ElementSkeleton {
  id: string
  type: 'rectangle' | 'ellipse' | 'diamond' | 'arrow' | 'text' | 'line'
    | 'cameraUpdate' | 'delete' // pseudo-elements
  x: number
  y: number
  width?: number
  height?: number
  /** For shapes: inline label with auto-centering. For text elements: the text content. For arrows: edge label. */
  label?: string | { text: string; fontSize?: number }
  style?: {
    strokeColor?: string
    backgroundColor?: string
    roughness?: 0 | 1
    strokeStyle?: 'solid' | 'dashed' | 'dotted'
    strokeWidth?: 1 | 2 | 3
    opacity?: number
    fillStyle?: 'solid' | 'hachure' | 'cross-hatch'
  }
  /** Rounded corners — pass true to add roundness type 3 */
  rounded?: boolean
  /** Arrow arrowheads. Default: endArrowhead='arrow', startArrowhead=null */
  endArrowhead?: 'arrow' | 'bar' | 'dot' | 'triangle' | null
  startArrowhead?: 'arrow' | 'bar' | 'dot' | 'triangle' | null
  startBinding?: string  // semantic ID of source element
  endBinding?: string    // semantic ID of target element
  /** Optional precise edge anchor: [0,0.5]=left, [1,0.5]=right, [0.5,0]=top, [0.5,1]=bottom */
  startFixedPoint?: [number, number]
  endFixedPoint?: [number, number]
  // --- pseudo-element fields ---
  /** cameraUpdate: scene coordinate visible area. Use 4:3 ratios: 400×300, 600×450, 800×600, 1200×900 */
  // x, y = top-left corner in scene coords; width, height = visible area
  /** delete: comma-separated semantic IDs to remove */
  ids?: string
}

function getSkeletonText(skeleton: ElementSkeleton): { text: string; fontSize: number } | null {
  if (!skeleton.label) return null
  if (typeof skeleton.label === 'object') {
    return { text: skeleton.label.text, fontSize: skeleton.label.fontSize ?? 16 }
  }
  return { text: skeleton.label, fontSize: skeleton.type === 'text' ? 20 : 16 }
}

function estimateTextSize(text: string, fontSize: number): { width: number; height: number } {
  const lines = text.split('\n')
  const longest = lines.reduce((max, line) => Math.max(max, line.length), 0)
  return {
    width: Math.max(1, Math.round(longest * fontSize * 0.58)),
    height: Math.max(1, Math.round(lines.length * fontSize * 1.35)),
  }
}

function getSkeletonBounds(skeleton: ElementSkeleton): { x1: number; y1: number; x2: number; y2: number } {
  if (skeleton.type === 'text') {
    const textInfo = getSkeletonText(skeleton) ?? { text: ' ', fontSize: 20 }
    const size = estimateTextSize(textInfo.text, textInfo.fontSize)
    return {
      x1: skeleton.x,
      y1: skeleton.y,
      x2: skeleton.x + size.width,
      y2: skeleton.y + size.height,
    }
  }

  const width = skeleton.width ?? (skeleton.type === 'arrow' || skeleton.type === 'line' ? 100 : 200)
  const height = skeleton.height ?? (skeleton.type === 'arrow' || skeleton.type === 'line' ? 0 : 80)
  return {
    x1: skeleton.x,
    y1: skeleton.y,
    x2: skeleton.x + width,
    y2: skeleton.y + height,
  }
}

function skeletonCenter(skeleton: ElementSkeleton): { x: number; y: number } {
  const bounds = getSkeletonBounds(skeleton)
  return {
    x: (bounds.x1 + bounds.x2) / 2,
    y: (bounds.y1 + bounds.y2) / 2,
  }
}

function isZoneSkeleton(skeleton: ElementSkeleton): boolean {
  return skeleton.type === 'rectangle'
    && (skeleton.style?.opacity ?? 100) <= 40
    && ((skeleton.width ?? 0) >= 320 || (skeleton.height ?? 0) >= 160)
}

function isContainerSkeleton(skeleton: ElementSkeleton): boolean {
  return skeleton.type === 'rectangle'
    && !skeleton.label
    && (skeleton.width ?? 0) >= 260
    && (skeleton.height ?? 0) >= 160
}

function normalizeSkeletonLayout(skeletons: ElementSkeleton[]): ElementSkeleton[] {
  const normalized = skeletons.map(skeleton => ({
    ...skeleton,
    style: skeleton.style ? { ...skeleton.style } : undefined,
    label: typeof skeleton.label === 'object' ? { ...skeleton.label } : skeleton.label,
  }))

  const consumedTextIds = new Set<string>()
  const shapes = normalized.filter(s => s.type === 'rectangle' || s.type === 'ellipse' || s.type === 'diamond')
  const texts = normalized.filter(s => s.type === 'text')

  for (const text of texts) {
    const textInfo = getSkeletonText(text)
    if (!textInfo) continue
    const textBounds = getSkeletonBounds(text)
    const textCenter = skeletonCenter(text)
    let bestContainer: ElementSkeleton | undefined
    let bestArea = Infinity

    for (const shape of shapes) {
      if (shape.label) continue
      if (isZoneSkeleton(shape) || isContainerSkeleton(shape)) continue
      const bounds = getSkeletonBounds(shape)
      const center = skeletonCenter(shape)
      const containsText = (
        textBounds.x1 >= bounds.x1 + 8 &&
        textBounds.y1 >= bounds.y1 + 8 &&
        textBounds.x2 <= bounds.x2 - 8 &&
        textBounds.y2 <= bounds.y2 - 8
      )
      const nearTopInside = (
        textBounds.x1 >= bounds.x1 + 8 &&
        textBounds.x2 <= bounds.x2 - 8 &&
        textBounds.y1 >= bounds.y1 - 12 &&
        textBounds.y2 <= bounds.y1 + (bounds.y2 - bounds.y1) * 0.55
      )
      const nearCenter = (
        Math.abs(textCenter.x - center.x) <= Math.max(32, (bounds.x2 - bounds.x1) * 0.22) &&
        Math.abs(textCenter.y - center.y) <= Math.max(24, (bounds.y2 - bounds.y1) * 0.22)
      )
      if (!(containsText || nearTopInside) || !nearCenter) continue

      const area = (bounds.x2 - bounds.x1) * (bounds.y2 - bounds.y1)
      if (area < bestArea) {
        bestArea = area
        bestContainer = shape
      }
    }

    if (!bestContainer) continue
    bestContainer.label = { text: textInfo.text, fontSize: textInfo.fontSize }
    consumedTextIds.add(text.id)
  }

  for (const shape of shapes) {
    const textInfo = getSkeletonText(shape)
    if (!textInfo) continue
    const size = estimateTextSize(textInfo.text, textInfo.fontSize)
    const requiredWidth = Math.max(MIN_LABEL_BOX_WIDTH, size.width + 40)
    const requiredHeight = Math.max(MIN_LABEL_BOX_HEIGHT, size.height + 28)
    const currentWidth = shape.width ?? 200
    const currentHeight = shape.height ?? 80
    if (requiredWidth > currentWidth) {
      const delta = requiredWidth - currentWidth
      shape.x -= Math.round(delta / 2)
      shape.width = requiredWidth
    }
    if (requiredHeight > currentHeight) {
      const delta = requiredHeight - currentHeight
      shape.y -= Math.round(delta / 2)
      shape.height = requiredHeight
    }
  }

  const containers = normalized.filter(s => isZoneSkeleton(s) || isContainerSkeleton(s))
  const remainingTexts = normalized.filter(s => s.type === 'text' && !consumedTextIds.has(s.id))

  for (const container of containers) {
    const bounds = getSkeletonBounds(container)
    const padding = isZoneSkeleton(container) ? 28 : 20
    const titleText = remainingTexts.find(text => {
      const textBounds = getSkeletonBounds(text)
      return (
        textBounds.x1 >= bounds.x1 + 12 &&
        textBounds.x2 <= bounds.x1 + (bounds.x2 - bounds.x1) * 0.55 &&
        textBounds.y1 >= bounds.y1 + 8 &&
        textBounds.y1 <= bounds.y1 + 34
      )
    })

    const titleBandHeight = titleText
      ? Math.max(64, estimateTextSize(getSkeletonText(titleText)?.text ?? '', getSkeletonText(titleText)?.fontSize ?? 16).height + 28)
      : (isZoneSkeleton(container) ? 64 : 56)
    const minY = bounds.y1 + titleBandHeight + 12
    const maxY = bounds.y2 - padding
    const minX = bounds.x1 + padding
    const maxX = bounds.x2 - padding

    if (titleText) {
      titleText.x = bounds.x1 + 20
      titleText.y = bounds.y1 + 16
    }

    for (const child of normalized) {
      if (child.id === container.id) continue
      if (child.type === 'arrow' || child.type === 'line') continue
      if (child.type === 'text' && child.id === titleText?.id) continue
      const center = skeletonCenter(child)
      if (center.x < bounds.x1 || center.x > bounds.x2 || center.y < bounds.y1 || center.y > bounds.y2) continue
      const childBounds = getSkeletonBounds(child)
      const childWidth = childBounds.x2 - childBounds.x1
      const childHeight = childBounds.y2 - childBounds.y1

      if (child.y < minY) {
        child.y = minY
      }
      if (child.y + childHeight > maxY) {
        child.y = Math.max(minY, maxY - childHeight)
      }
      if (child.x < minX) {
        child.x = minX
      }
      if (child.x + childWidth > maxX) {
        child.x = Math.max(minX, maxX - childWidth)
      }

      if (isZoneSkeleton(container) && isContainerSkeleton(child)) {
        const availableWidth = (bounds.x2 - bounds.x1) - padding * 2
        if (childWidth <= availableWidth && childWidth >= availableWidth * 0.45) {
          child.x = bounds.x1 + Math.round(((bounds.x2 - bounds.x1) - childWidth) / 2)
        }
      }
    }
  }

  return normalized.filter(s => !consumedTextIds.has(s.id))
}

function recenterBoundText(elements: ExcalidrawElement[]): ExcalidrawElement[] {
  const elementById = new Map(elements.map(element => [element.id, element]))

  return elements.map(element => {
    if (element.type !== 'text' || !element.containerId) return element
    const container = elementById.get(element.containerId)
    if (!container || container.type === 'arrow' || container.type === 'line') return element

    return {
      ...element,
      x: container.x + (container.width - element.width) / 2,
      y: container.y + (container.height - element.height) / 2,
    }
  })
}

export function focusOnElements(
  api: ExcalidrawImperativeAPI,
  elements: readonly ExcalidrawElement[],
  animate = true
): void {
  const focusable = elements.filter(element => {
    if (element.isDeleted) return false
    if (isLikelyZone(element)) return false
    if (element.type === 'text' && element.containerId) return false
    return true
  })

  const target = focusable.length > 0 ? focusable : elements.filter(element => !element.isDeleted)
  if (target.length === 0) return

  try {
    api.scrollToContent(target, {
      fitToViewport: true,
      viewportZoomFactor: 0.78,
      animate,
      duration: animate ? 280 : 0,
      minZoom: 0.15,
      maxZoom: 1.4,
    })
  } catch {
    // Non-critical — ignore viewport errors
  }
}

/**
 * Apply a cameraUpdate pseudo-element to the Excalidraw viewport.
 * Converts scene coordinates + camera size → scrollX/scrollY/zoom.
 */
export function applyCamera(
  camera: { x: number; y: number; width: number; height: number },
  api: ExcalidrawImperativeAPI
): void {
  try {
    const viewport = normalizeViewport(camera)
    const controller = getCameraController(api)
    controller.target = { ...viewport }

    if (!controller.animated) {
      controller.animated = { ...viewport }
      updateViewport(api, controller.animated)
      return
    }

    if (controller.frame) cancelAnimationFrame(controller.frame)
    controller.frame = requestAnimationFrame(() => animateViewport(api))
  } catch {
    // Non-critical — ignore viewport errors
  }
}

/** Get the closest edge point on `el` in the direction of `toward` */
function getEdgePoint(el: ExcalidrawElement, toward: { x: number; y: number }) {
  const cx = el.x + el.width / 2
  const cy = el.y + el.height / 2
  const dx = toward.x - cx
  const dy = toward.y - cy

  // Avoid zero-vector
  if (dx === 0 && dy === 0) return { x: cx, y: cy }

  const hw = el.width / 2
  const hh = el.height / 2

  // Find how many times we can scale the direction vector before hitting each wall
  const tX = dx !== 0 ? hw / Math.abs(dx) : Infinity
  const tY = dy !== 0 ? hh / Math.abs(dy) : Infinity
  const t = Math.min(tX, tY)

  return {
    x: cx + dx * t,
    y: cy + dy * t,
  }
}

/**
 * Converts ElementSkeletons → full Excalidraw elements.
 * Resolves semantic binding IDs to Excalidraw UUIDs.
 * For arrows, computes edge-to-edge points so they don't overlap shapes.
 * Registers new semantic IDs into the registry.
 */
export function buildSceneElements(
  skeletons: ElementSkeleton[],
  existingElements: readonly ExcalidrawElement[] = []
): ExcalidrawElement[] {
  const normalizedSkeletons = normalizeSkeletonLayout(skeletons)
  // Filter out pseudo-elements (cameraUpdate, delete) — handled separately
  const realSkeletons = normalizedSkeletons.filter(
    s => s.type !== 'cameraUpdate' && s.type !== 'delete'
  )
  // Generate deterministic UUIDs so we can match after conversion
  const uuids = realSkeletons.map(() => crypto.randomUUID())

  // Build a lookup map from excalidraw ID → element for quick coord lookups.
  // Include both existing elements AND new skeleton placeholders (for same-batch arrows)
  const elementById = new Map<string, ExcalidrawElement>()
  for (const el of existingElements) {
    elementById.set(el.id, el)
  }

  // First pass: register all new UUIDs as placeholder positions so arrows
  // in the same batch can reference them
  realSkeletons.forEach((skel, i) => {
    const placeholder = {
      id: uuids[i],
      x: skel.x,
      y: skel.y,
      width: skel.width ?? 200,
      height: skel.height ?? 80,
    } as ExcalidrawElement
    elementById.set(uuids[i], placeholder)
  })

  const input = realSkeletons.map((skel, i) => {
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
    if (skel.style?.opacity !== undefined) base.opacity = skel.style.opacity
    if (skel.rounded) base.roundness = { type: 3 }

    // fillStyle: always default to 'solid' — Excalidraw's default is 'hachure' which looks messy
    base.fillStyle = skel.style?.fillStyle ?? (skel.type !== 'arrow' && skel.type !== 'line' && skel.type !== 'text' ? 'solid' : undefined)
    if (base.fillStyle === undefined) delete base.fillStyle

    if (skel.type === 'text') {
      // Label can be string or object
      const textContent = typeof skel.label === 'object' ? skel.label.text : (skel.label ?? ' ')
      base.text = textContent
      if (typeof skel.label === 'object' && skel.label.fontSize) base.fontSize = skel.label.fontSize
    } else if (skel.label) {
      // Labeled shapes — pass as label object with optional fontSize
      if (typeof skel.label === 'object') {
        base.label = skel.label
      } else {
        base.label = { text: skel.label, fontSize: 16 }
      }
    }

    if (skel.type === 'arrow' || skel.type === 'line') {
      // Default fallback: explicit x/y → x+width, y+height
      let startX = skel.x
      let startY = skel.y
      let endX = skel.x + (skel.width ?? 100)
      let endY = skel.y + (skel.height ?? 0)

      /** Resolve a semantic binding to an element + compute the anchor point */
      const resolveBinding = (
        semanticId: string,
        fixedPoint?: [number, number]
      ): { el: ExcalidrawElement; px: number; py: number; source: 'batch' | 'existing' } | undefined => {
        const exId = resolveId(semanticId)
        const batchIdx = realSkeletons.findIndex(s => s.id === semanticId)
        const source = batchIdx >= 0 ? 'batch' : 'existing'
        const el = batchIdx >= 0
          ? elementById.get(uuids[batchIdx])
          : exId ? elementById.get(exId) : undefined
        if (!el) return undefined
        if (fixedPoint) {
          // fixedPoint [fx, fy] maps to absolute position on element bounding box
          const px = el.x + fixedPoint[0] * el.width
          const py = el.y + fixedPoint[1] * el.height
          return { el, px, py, source }
        }
        // Auto-calculate nearest edge (computed later after both sides known)
        const cx = el.x + el.width / 2
        const cy = el.y + el.height / 2
        return { el, px: cx, py: cy, source }
      }

      if (skel.type === 'arrow' && (skel.startBinding || skel.endBinding)) {
        const startInfo = skel.startBinding
          ? resolveBinding(skel.startBinding, skel.startFixedPoint)
          : undefined
        const endInfo = skel.endBinding
          ? resolveBinding(skel.endBinding, skel.endFixedPoint)
          : undefined
        const canBindStart = startInfo?.source === 'batch'
        const canBindEnd = endInfo?.source === 'batch'

        base.customData = {
          semanticStartBinding: skel.startBinding,
          semanticEndBinding: skel.endBinding,
        }

        if (startInfo && endInfo) {
          // If no fixedPoint given, compute proper edge points facing each other
          if (!skel.startFixedPoint || !skel.endFixedPoint) {
            const startCenter = { x: startInfo.el.x + startInfo.el.width / 2, y: startInfo.el.y + startInfo.el.height / 2 }
            const endCenter = { x: endInfo.el.x + endInfo.el.width / 2, y: endInfo.el.y + endInfo.el.height / 2 }
            if (!skel.startFixedPoint) { const e = getEdgePoint(startInfo.el, endCenter); startX = e.x; startY = e.y }
            else { startX = startInfo.px; startY = startInfo.py }
            if (!skel.endFixedPoint) { const e = getEdgePoint(endInfo.el, startCenter); endX = e.x; endY = e.y }
            else { endX = endInfo.px; endY = endInfo.py }
          } else {
            startX = startInfo.px; startY = startInfo.py
            endX = endInfo.px; endY = endInfo.py
          }
          if (canBindStart) {
            base.start = { id: startInfo.el.id, ...(skel.startFixedPoint ? { fixedPoint: skel.startFixedPoint } : {}) }
          }
          if (canBindEnd) {
            base.end = { id: endInfo.el.id, ...(skel.endFixedPoint ? { fixedPoint: skel.endFixedPoint } : {}) }
          }
        } else if (startInfo) {
          startX = startInfo.px; startY = startInfo.py
          if (canBindStart) base.start = { id: startInfo.el.id }
        } else if (endInfo) {
          endX = endInfo.px; endY = endInfo.py
          if (canBindEnd) base.end = { id: endInfo.el.id }
        }
      }


      // Arrow arrowheads
      base.endArrowhead = skel.endArrowhead !== undefined ? skel.endArrowhead : 'arrow'
      base.startArrowhead = skel.startArrowhead ?? null

      // Arrow labels (edge labels)
      if (skel.label) {
        if (typeof skel.label === 'object') {
          base.label = { textAlign: 'center', verticalAlign: 'middle', ...skel.label }
        } else {
          base.label = { text: skel.label, fontSize: 14, textAlign: 'center', verticalAlign: 'middle' }
        }
      }

      // Arrow origin = startX,startY; Excalidraw expects points relative to x,y
      base.x = startX
      base.y = startY
      base.points = [[0, 0], [endX - startX, endY - startY]]
      // Width/height for arrows is implicit from points — remove them
      delete base.width
      delete base.height
    }

    return base
  })

  // Only pass NEW skeletons to convertToExcalidrawElements
  const converted = convertToExcalidrawElements(
    input as Parameters<typeof convertToExcalidrawElements>[0],
    { regenerateIds: false }
  )
  const recentered = recenterBoundText(converted as ExcalidrawElement[])

  // Register semantic IDs
  realSkeletons.forEach((skel, i) => {
    const el = recentered.find((e) => e.id === uuids[i])
    if (el) registerElement(skel.id, el.id)
  })

  return recentered
}
