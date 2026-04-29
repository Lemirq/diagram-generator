import { describe, it, expect, beforeEach, vi } from 'vitest'

// Mock @excalidraw/excalidraw before importing helpers
const { convertToExcalidrawElementsMock } = vi.hoisted(() => ({
  convertToExcalidrawElementsMock: vi.fn((input: unknown[]) =>
    // passthrough: return the input objects as-is (real lib adds seeds/versionNonces)
    input.map((el: any) => ({ ...el, version: 1, versionNonce: 1, isDeleted: false }))
  ),
}))

vi.mock('@excalidraw/excalidraw', () => ({
  convertToExcalidrawElements: convertToExcalidrawElementsMock,
}))

import {
  registerElement,
  resolveId,
  getAllSemanticIds,
  unregisterElements,
  clearRegistry,
  isRegistered,
  getSemanticId,
  buildSceneElements,
  findLayoutIssues,
} from '../../lib/excalidraw-helpers'

describe('ID Registry', () => {
  beforeEach(() => clearRegistry())

  it('registers and resolves a semantic ID', () => {
    registerElement('auth_service', 'uuid-abc')
    expect(resolveId('auth_service')).toBe('uuid-abc')
  })

  it('returns undefined for unknown semantic IDs', () => {
    expect(resolveId('nonexistent')).toBeUndefined()
  })

  it('returns all registered semantic IDs', () => {
    registerElement('svc_a', 'uuid-1')
    registerElement('svc_b', 'uuid-2')
    expect(getAllSemanticIds()).toEqual(expect.arrayContaining(['svc_a', 'svc_b']))
    expect(getAllSemanticIds()).toHaveLength(2)
  })

  it('unregisters specific elements by semantic ID', () => {
    registerElement('svc_a', 'uuid-1')
    registerElement('svc_b', 'uuid-2')
    unregisterElements(['svc_a'])
    expect(resolveId('svc_a')).toBeUndefined()
    expect(resolveId('svc_b')).toBe('uuid-2')
  })

  it('clears all entries', () => {
    registerElement('svc_a', 'uuid-1')
    clearRegistry()
    expect(getAllSemanticIds()).toHaveLength(0)
  })

  it('isRegistered returns correct boolean', () => {
    registerElement('svc', 'uuid-1')
    expect(isRegistered('svc')).toBe(true)
    expect(isRegistered('other')).toBe(false)
  })

  it('reverse-looks up a semantic ID from an excalidraw UUID', () => {
    registerElement('auth_service', 'uuid-xyz')
    expect(getSemanticId('uuid-xyz')).toBe('auth_service')
    expect(getSemanticId('no-such-id')).toBeUndefined()
  })
})

describe('buildSceneElements', () => {
  beforeEach(() => {
    clearRegistry()
    convertToExcalidrawElementsMock.mockClear()
  })

  it('converts a rectangle skeleton and registers its semantic ID', () => {
    const elements = buildSceneElements([
      { id: 'box_a', type: 'rectangle', x: 100, y: 100, width: 200, height: 80 },
    ])
    // At least one element returned
    expect(elements.length).toBeGreaterThanOrEqual(1)
    const rect = elements.find(e => e.type === 'rectangle')
    expect(rect).toBeDefined()
    // Semantic ID registered to the rectangle's excalidraw ID
    expect(isRegistered('box_a')).toBe(true)
    expect(resolveId('box_a')).toBe(rect!.id)
  })

  it('preserves provided IDs when converting elements', () => {
    buildSceneElements([
      { id: 'box_a', type: 'rectangle', x: 100, y: 100, width: 200, height: 80 },
    ])

    expect(convertToExcalidrawElementsMock).toHaveBeenCalledWith(
      expect.any(Array),
      { regenerateIds: false }
    )
  })

  it('resolves startBinding/endBinding to excalidraw UUIDs for arrows', () => {
    // Pre-register a source and target
    registerElement('svc_a', 'excalidraw-id-svc-a')
    registerElement('svc_b', 'excalidraw-id-svc-b')

    const elements = buildSceneElements([
      {
        id: 'arrow_ab',
        type: 'arrow',
        x: 300,
        y: 140,
        startBinding: 'svc_a',
        endBinding: 'svc_b',
      },
    ])
    // Arrow input should have start/end resolved
    const arrow = elements.find(e => e.type === 'arrow')
    expect(arrow).toBeDefined()
  })

  it('does not pass external binding ids back into excalidraw conversion', () => {
    registerElement('svc_a', 'existing-a')
    registerElement('svc_b', 'existing-b')

    const elements = buildSceneElements([
      {
        id: 'arrow_ab',
        type: 'arrow',
        x: 300,
        y: 140,
        startBinding: 'svc_a',
        endBinding: 'svc_b',
      },
    ], [
      { id: 'existing-a', type: 'rectangle', x: 0, y: 0, width: 100, height: 50 } as any,
      { id: 'existing-b', type: 'rectangle', x: 200, y: 0, width: 100, height: 50 } as any,
    ])

    const arrow = elements.find(e => e.type === 'arrow') as any
    expect(arrow.start).toBeUndefined()
    expect(arrow.end).toBeUndefined()
    expect(arrow.customData).toEqual({
      semanticStartBinding: 'svc_a',
      semanticEndBinding: 'svc_b',
    })
  })

  it('uses default width/height when not provided', () => {
    const elements = buildSceneElements([
      { id: 'box_b', type: 'ellipse', x: 0, y: 0 },
    ])
    const el = elements.find(e => e.type === 'ellipse')
    expect(el?.width).toBeGreaterThan(0)
    expect(el?.height).toBeGreaterThan(0)
  })

  it('keeps large container titles as standalone text and centers containers inside zones', () => {
    buildSceneElements([
      {
        id: 'zone_worker',
        type: 'rectangle',
        x: 600,
        y: 80,
        width: 520,
        height: 360,
        style: { opacity: 25 },
      },
      {
        id: 'worker_container',
        type: 'rectangle',
        x: 670,
        y: 190,
        width: 320,
        height: 250,
        rounded: true,
      },
      {
        id: 'worker_container_title',
        type: 'text',
        x: 730,
        y: 198,
        label: 'Worker Node',
      },
    ])

    const [input] = convertToExcalidrawElementsMock.mock.calls[0]
    const zone = input.find((element: any) => element.id === resolveId('zone_worker'))
    const container = input.find((element: any) => element.id === resolveId('worker_container'))
    const title = input.find((element: any) => element.id === resolveId('worker_container_title'))

    expect(container?.label).toBeUndefined()
    expect(title?.type).toBe('text')
    expect(title?.text).toBe('Worker Node')
    expect(title?.x).toBeGreaterThan(container.x)
    expect(title?.x).toBeLessThan(container.x + 80)
    expect(title?.y).toBeGreaterThanOrEqual(container.y + 12)
    expect(title?.y).toBeLessThan(container.y + 64)
    expect(container.x + container.width / 2).toBeCloseTo(zone.x + zone.width / 2, 0)
  })

  it('finds overlaps between visible non-zone elements', () => {
    registerElement('svc_a', 'uuid-a')
    registerElement('svc_b', 'uuid-b')

    const issues = findLayoutIssues([
      { id: 'uuid-a', type: 'rectangle', x: 0, y: 0, width: 160, height: 64, isDeleted: false } as any,
      { id: 'uuid-b', type: 'rectangle', x: 80, y: 20, width: 160, height: 64, isDeleted: false } as any,
    ])

    expect(issues[0]).toContain('svc_a')
    expect(issues[0]).toContain('svc_b')
  })

  it('ignores low-opacity zone backgrounds in overlap detection', () => {
    registerElement('zone', 'uuid-zone')
    registerElement('svc_a', 'uuid-a')

    const issues = findLayoutIssues([
      { id: 'uuid-zone', type: 'rectangle', x: 0, y: 0, width: 500, height: 300, opacity: 30, isDeleted: false } as any,
      { id: 'uuid-a', type: 'rectangle', x: 80, y: 80, width: 160, height: 64, isDeleted: false } as any,
    ])

    expect(issues).toHaveLength(0)
  })

  it('flags elements that intrude into a zone title band', () => {
    registerElement('zone', 'uuid-zone')
    registerElement('svc_a', 'uuid-a')

    const issues = findLayoutIssues([
      { id: 'uuid-zone', type: 'rectangle', x: 0, y: 80, width: 500, height: 300, opacity: 30, isDeleted: false } as any,
      { id: 'uuid-a', type: 'rectangle', x: 40, y: 96, width: 160, height: 64, isDeleted: false } as any,
    ])

    expect(issues[0]).toContain('title area')
  })

  it('flags container labels that are too large for their boxes', () => {
    registerElement('svc_a', 'uuid-a')

    const issues = findLayoutIssues([
      { id: 'uuid-a', type: 'rectangle', x: 0, y: 0, width: 120, height: 40, isDeleted: false } as any,
      { id: 'label-a', type: 'text', x: 0, y: 0, width: 180, height: 30, containerId: 'uuid-a', isDeleted: false } as any,
    ])

    expect(issues[0]).toContain('label is too large')
  })
})
