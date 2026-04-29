import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@excalidraw/excalidraw', () => ({
  convertToExcalidrawElements: (input: unknown[]) =>
    input.map((el: any) => ({ ...el, version: 1, versionNonce: 1, isDeleted: false })),
}))
vi.mock('@excalidraw/mermaid-to-excalidraw', () => ({
  parseMermaidToExcalidraw: vi.fn().mockResolvedValue({
    elements: [
      { id: 'mermaid-1', type: 'rectangle', x: 0, y: 0, width: 200, height: 80, version: 1, versionNonce: 1, isDeleted: false },
    ],
    files: {},
  }),
}))

import { clearRegistry, registerElement } from '../../lib/excalidraw-helpers'
import { createElements } from '../../lib/tools/create-elements'
import { updateElements } from '../../lib/tools/update-elements'
import { deleteElements } from '../../lib/tools/delete-elements'
import { getSceneSummary } from '../../lib/tools/get-scene-summary'
import { clearCanvas } from '../../lib/tools/clear-canvas'
import { addFromMermaid } from '../../lib/tools/add-from-mermaid'

// Minimal mock of ExcalidrawImperativeAPI
function makeApi(existingElements: any[] = []) {
  let elements = [...existingElements]
  return {
    getSceneElements: vi.fn(() => elements),
    updateScene: vi.fn(({ elements: newEls }) => { elements = newEls }),
  } as any
}

describe('createElements', () => {
  beforeEach(() => clearRegistry())

  it('adds new elements to the scene', async () => {
    const api = makeApi()
    const result = await createElements(
      { elements: [{ id: 'svc_a', type: 'rectangle', x: 100, y: 100, width: 200, height: 80 }] },
      api
    )
    expect(api.updateScene).toHaveBeenCalled()
    expect(result).toContain('Created')
    expect(result).toContain('svc_a')
  })

  it('merges new elements with existing scene elements', async () => {
    const existing = [{ id: 'ex-uuid', type: 'ellipse', x: 0, y: 0, isDeleted: false }]
    const api = makeApi(existing)
    await createElements(
      { elements: [{ id: 'svc_b', type: 'rectangle', x: 300, y: 100 }] },
      api
    )
    const calledWith = api.updateScene.mock.calls[0][0].elements
    expect(calledWith.length).toBeGreaterThanOrEqual(2)
    expect(calledWith.some((e: any) => e.id === 'ex-uuid')).toBe(true)
  })

  it('reports layout warnings when created elements overlap', async () => {
    const api = makeApi()
    const result = await createElements(
      {
        elements: [
          { id: 'svc_a', type: 'rectangle', x: 0, y: 0, width: 160, height: 64 },
          { id: 'svc_b', type: 'rectangle', x: 80, y: 20, width: 160, height: 64 },
        ],
      },
      api
    )

    expect(result).toContain('Layout warning')
    expect(result).toContain('svc_a')
    expect(result).toContain('svc_b')
  })
})

describe('updateElements', () => {
  beforeEach(() => {
    clearRegistry()
    registerElement('svc_a', 'uuid-svc-a')
  })

  it('applies changes to a known element', async () => {
    const existing = [{ id: 'uuid-svc-a', type: 'rectangle', x: 100, y: 100, isDeleted: false }]
    const api = makeApi(existing)
    const result = await updateElements(
      { updates: [{ id: 'svc_a', changes: { x: 300 } }] },
      api
    )
    const updated = api.updateScene.mock.calls[0][0].elements.find((e: any) => e.id === 'uuid-svc-a')
    expect(updated.x).toBe(300)
    expect(result).toContain('Updated')
  })

  it('returns error for unknown semantic ID without touching the scene', async () => {
    const api = makeApi()
    const result = await updateElements(
      { updates: [{ id: 'unknown_id', changes: { x: 999 } }] },
      api
    )
    expect(api.updateScene).not.toHaveBeenCalled()
    expect(result).toContain('unknown_id')
    expect(result.toLowerCase()).toContain('not found')
  })
})

describe('deleteElements', () => {
  beforeEach(() => {
    clearRegistry()
    registerElement('svc_a', 'uuid-svc-a')
    registerElement('arrow_1', 'uuid-arrow-1')
  })

  it('removes elements and their bound arrows', async () => {
    const existing = [
      { id: 'uuid-svc-a', type: 'rectangle', isDeleted: false },
      {
        id: 'uuid-arrow-1',
        type: 'arrow',
        isDeleted: false,
        startBinding: { elementId: 'uuid-svc-a' },
        endBinding: { elementId: 'uuid-other' },
      },
    ]
    const api = makeApi(existing)
    const result = await deleteElements({ ids: ['svc_a'] }, api)
    const remaining = api.updateScene.mock.calls[0][0].elements
    expect(remaining.find((e: any) => e.id === 'uuid-svc-a')).toBeUndefined()
    expect(remaining.find((e: any) => e.id === 'uuid-arrow-1')).toBeUndefined()
    expect(result).toContain('Deleted')
  })

  it('removes arrows that track semantic bindings in customData', async () => {
    const existing = [
      { id: 'uuid-svc-a', type: 'rectangle', isDeleted: false },
      {
        id: 'uuid-arrow-2',
        type: 'arrow',
        isDeleted: false,
        customData: { semanticStartBinding: 'svc_a', semanticEndBinding: 'svc_b' },
      },
    ]
    const api = makeApi(existing)
    await deleteElements({ ids: ['svc_a'] }, api)
    const remaining = api.updateScene.mock.calls[0][0].elements
    expect(remaining.find((e: any) => e.id === 'uuid-arrow-2')).toBeUndefined()
  })

  it('returns error for unknown IDs without modifying scene', async () => {
    const api = makeApi()
    const result = await deleteElements({ ids: ['ghost_element'] }, api)
    expect(api.updateScene).not.toHaveBeenCalled()
    expect(result.toLowerCase()).toContain('not found')
  })
})

describe('getSceneSummary', () => {
  beforeEach(() => {
    clearRegistry()
    registerElement('auth_service', 'uuid-auth')
  })

  it('returns formatted summary of scene elements', async () => {
    const existing = [
      { id: 'uuid-auth', type: 'rectangle', x: 200, y: 300, isDeleted: false, text: '' },
      { id: 'uuid-other', type: 'ellipse', x: 500, y: 300, isDeleted: false, text: '' },
    ]
    const api = makeApi(existing)
    const result = await getSceneSummary({}, api)
    expect(result).toContain('auth_service')
    expect(result).toContain('rectangle')
    expect(result).toMatch(/\(\d+, \d+\)/)  // contains coordinates
  })

  it('reports empty canvas', async () => {
    const api = makeApi([])
    const result = await getSceneSummary({}, api)
    expect(result.toLowerCase()).toContain('empty')
  })
})

describe('clearCanvas', () => {
  it('empties the scene and clears the registry', async () => {
    registerElement('some_el', 'uuid-1')
    const api = makeApi([{ id: 'uuid-1', type: 'rectangle', isDeleted: false }])
    const result = await clearCanvas({}, api)
    expect(api.updateScene).toHaveBeenCalledWith({ elements: [] })
    expect(result).toContain('cleared')
  })
})

describe('addFromMermaid', () => {
  beforeEach(() => clearRegistry())

  it('parses mermaid syntax and adds elements to the scene', async () => {
    const api = makeApi()
    const result = await addFromMermaid(
      { syntax: 'graph LR\n  A --> B' },
      api
    )
    expect(api.updateScene).toHaveBeenCalled()
    expect(result).toContain('Added')
  })
})
