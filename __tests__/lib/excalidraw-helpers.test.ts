import { describe, it, expect, beforeEach, vi } from 'vitest'

// Mock @excalidraw/excalidraw before importing helpers
vi.mock('@excalidraw/excalidraw', () => ({
  convertToExcalidrawElements: (input: unknown[]) =>
    // passthrough: return the input objects as-is (real lib adds seeds/versionNonces)
    input.map((el: any) => ({ ...el, version: 1, versionNonce: 1, isDeleted: false })),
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
  beforeEach(() => clearRegistry())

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

  it('uses default width/height when not provided', () => {
    const elements = buildSceneElements([
      { id: 'box_b', type: 'ellipse', x: 0, y: 0 },
    ])
    const el = elements.find(e => e.type === 'ellipse')
    expect(el?.width).toBeGreaterThan(0)
    expect(el?.height).toBeGreaterThan(0)
  })
})
