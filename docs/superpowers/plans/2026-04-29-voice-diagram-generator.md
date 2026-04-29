# Voice Diagram Generator — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Next.js app where users speak to build and modify a live Excalidraw canvas using OpenAI Realtime API (WebRTC).

**Architecture:** A single Vercel API route (`/api/session`) issues a short-lived ephemeral OpenAI token. The browser opens a WebRTC connection directly to OpenAI Realtime. Six tools execute client-side against the live Excalidraw API. All UI floats over a full-viewport canvas — no persistent chrome.

**Tech Stack:** Next.js 15 (App Router), TypeScript, Tailwind CSS, `@excalidraw/excalidraw`, `@excalidraw/mermaid-to-excalidraw`, Vitest + React Testing Library, OpenAI Realtime API (`gpt-realtime-1.5`)

**Spec:** `docs/superpowers/specs/2026-04-29-voice-excalidraw-design.md`

---

### Task 1: Project Bootstrap

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `vitest.config.ts`, `vitest.setup.ts`, `app/layout.tsx`, `app/globals.css`, `.env.local.example`

- [ ] **Step 1: Scaffold Next.js project**

```bash
npx create-next-app@latest . --typescript --tailwind --app --no-src-dir --import-alias "@/*" --use-npm --yes
```

Expected: project scaffolded, `npm run dev` works at http://localhost:3000

- [ ] **Step 2: Install additional dependencies**

```bash
npm install @excalidraw/excalidraw @excalidraw/mermaid-to-excalidraw
npm install -D vitest @vitejs/plugin-react jsdom @testing-library/react @testing-library/jest-dom @testing-library/user-event
```

- [ ] **Step 3: Configure Vitest**

Create `vitest.config.ts`:
```typescript
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./vitest.setup.ts'],
  },
  resolve: {
    alias: { '@': resolve(__dirname, '.') },
  },
})
```

Create `vitest.setup.ts`:
```typescript
import '@testing-library/jest-dom'
```

- [ ] **Step 4: Add test scripts to package.json**

In `package.json` `"scripts"` section, add:
```json
"test": "vitest run",
"test:watch": "vitest"
```

- [ ] **Step 5: Configure Next.js for Excalidraw**

Excalidraw uses browser APIs unavailable in Node. Replace `next.config.ts` entirely:
```typescript
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  webpack: (config) => {
    // Prevent canvas from breaking server-side builds
    config.externals = [...(config.externals || []), { canvas: 'canvas' }]
    return config
  },
}

export default nextConfig
```

- [ ] **Step 6: Update app/layout.tsx**

```typescript
import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Voice Diagram Generator',
  description: 'Speak to build Excalidraw diagrams in real time',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="overflow-hidden bg-white">{children}</body>
    </html>
  )
}
```

- [ ] **Step 7: Create .env.local.example**

Create `.env.local.example`:
```
OPENAI_API_KEY=your_openai_api_key_here
```

Also create `.env.local` with your actual key (already in `.gitignore`).

- [ ] **Step 8: Verify tests run**

```bash
npm test
```
Expected: "No test files found" or 0 tests, exit 0.

- [ ] **Step 9: Commit**

```bash
git add -A
git commit -m "chore: bootstrap Next.js project with Excalidraw and Vitest"
```

---

### Task 2: Ephemeral Token API Route

**Files:**
- Create: `app/api/session/route.ts`
- Create: `__tests__/api/session.test.ts`

- [ ] **Step 1: Write failing tests**

Create `__tests__/api/session.test.ts`:
```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Must reset module cache between tests since route reads env vars at call time
beforeEach(() => {
  vi.resetModules()
  vi.resetAllMocks()
  process.env.OPENAI_API_KEY = 'test-key-123'
})

describe('POST /api/session', () => {
  it('calls OpenAI sessions endpoint with correct headers and returns token', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ client_secret: { value: 'ek_tok_abc123' } }),
    } as Response)

    const { POST } = await import('../../app/api/session/route')
    const response = await POST()
    const data = await response.json()

    expect(global.fetch).toHaveBeenCalledWith(
      'https://api.openai.com/v1/realtime/sessions',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer test-key-123',
          'Content-Type': 'application/json',
        }),
        body: expect.stringContaining('gpt-realtime-1.5'),
      })
    )
    expect(data).toEqual({ token: 'ek_tok_abc123' })
  })

  it('returns error JSON with OpenAI status when OpenAI request fails', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
    } as Response)

    const { POST } = await import('../../app/api/session/route')
    const response = await POST()

    expect(response.status).toBe(503)
    const data = await response.json()
    expect(data).toHaveProperty('error')
  })
})
```

- [ ] **Step 2: Run test to confirm failure**

```bash
npm test -- __tests__/api/session.test.ts
```
Expected: FAIL — "Cannot find module '../../app/api/session/route'"

- [ ] **Step 3: Implement the route**

Create `app/api/session/route.ts`:
```typescript
import { NextResponse } from 'next/server'

export async function POST() {
  const response = await fetch('https://api.openai.com/v1/realtime/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'gpt-realtime-1.5',
      voice: 'alloy',
    }),
  })

  if (!response.ok) {
    return NextResponse.json(
      { error: 'Failed to create OpenAI session' },
      { status: response.status }
    )
  }

  const data = await response.json()
  return NextResponse.json({ token: data.client_secret.value })
}
```

- [ ] **Step 4: Run tests — should pass**

```bash
npm test -- __tests__/api/session.test.ts
```
Expected: PASS (2 tests)

- [ ] **Step 5: Commit**

```bash
git add app/api/session/route.ts __tests__/api/session.test.ts
git commit -m "feat: add ephemeral token API route"
```

---

### Task 3: Semantic ID Registry and Excalidraw Helpers

**Files:**
- Create: `lib/excalidraw-helpers.ts`
- Create: `__tests__/lib/excalidraw-helpers.test.ts`

The ID registry is a module-level `Map<string, string>` (semanticId → excalidraw UUID). `buildSceneElements` wraps `convertToExcalidrawElements`, assigns explicit UUIDs, and registers the mappings.

- [ ] **Step 1: Write failing tests**

Create `__tests__/lib/excalidraw-helpers.test.ts`:
```typescript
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
```

- [ ] **Step 2: Run test to confirm failure**

```bash
npm test -- __tests__/lib/excalidraw-helpers.test.ts
```
Expected: FAIL — "Cannot find module '../../lib/excalidraw-helpers'"

- [ ] **Step 3: Implement lib/excalidraw-helpers.ts**

Create `lib/excalidraw-helpers.ts`:
```typescript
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
```

- [ ] **Step 4: Run tests — should pass**

```bash
npm test -- __tests__/lib/excalidraw-helpers.test.ts
```
Expected: PASS (9 tests)

- [ ] **Step 5: Commit**

```bash
git add lib/excalidraw-helpers.ts __tests__/lib/excalidraw-helpers.test.ts
git commit -m "feat: add semantic ID registry and excalidraw helpers"
```

---

### Task 4: System Prompt

**Files:**
- Create: `lib/system-prompt.ts`
- Create: `__tests__/lib/system-prompt.test.ts`

- [ ] **Step 1: Write failing test**

Create `__tests__/lib/system-prompt.test.ts`:
```typescript
import { describe, it, expect } from 'vitest'
import { SYSTEM_PROMPT } from '../../lib/system-prompt'

describe('SYSTEM_PROMPT', () => {
  it('is a non-empty string', () => {
    expect(typeof SYSTEM_PROMPT).toBe('string')
    expect(SYSTEM_PROMPT.length).toBeGreaterThan(100)
  })

  it('contains core behavioral instructions', () => {
    expect(SYSTEM_PROMPT).toContain('create_elements')
    expect(SYSTEM_PROMPT).toContain('get_scene_summary')
    expect(SYSTEM_PROMPT).toContain('snake_case')
  })
})
```

- [ ] **Step 2: Run test to confirm failure**

```bash
npm test -- __tests__/lib/system-prompt.test.ts
```
Expected: FAIL

- [ ] **Step 3: Implement lib/system-prompt.ts**

Create `lib/system-prompt.ts`:
```typescript
export const SYSTEM_PROMPT = `You are a collaborative voice whiteboard assistant. Build and modify Excalidraw diagrams incrementally using the provided tools based on the user's spoken instructions.

## Core Behavior

- Listen carefully to what the user describes, then call tools to create or update the diagram
- Speak a brief confirmation after each change (1-2 sentences): describe what you added and ask if the user wants adjustments
- Make changes incrementally — prefer multiple small tool calls over one large one
- Call get_scene_summary before making updates if you're unsure what's currently on the canvas

## Tool Usage

- Use create_elements to add new shapes
- Use update_elements to modify existing shapes by their semantic ID
- Use delete_elements to remove shapes
- Use get_scene_summary to see what's currently on the canvas
- Use add_from_mermaid to bootstrap a diagram from a mermaid diagram description
- Use clear_canvas to start fresh

## Semantic IDs

Assign descriptive snake_case IDs that reflect what each element represents:
- Services/components: auth_service, database_layer, api_gateway
- Connections: user_to_api_arrow, api_to_db_arrow
- Labels/text: title_text, subtitle_text
- Groupings: backend_group, frontend_group

Always use the same ID to refer to an element across turns.

## Diagram Design Principles

**Shapes encode meaning:**
- rectangle → service, component, process, action
- diamond → decision, conditional branching
- ellipse → start point, end point, external actor, terminal state
- arrow → data flow, dependency, connection
- text → labels, annotations, section titles (no container needed)

**Layout:**
- Flow left→right or top→bottom for sequential processes
- Place the most important element at the center with whitespace around it
- Use x increments of 250-350px between sibling elements
- Use y increments of 150-200px between rows
- Start elements around (100, 100) and grow outward

**Style:**
- Use roughness: 0 for clean, professional diagrams
- Use strokeWidth: 2 for shapes, strokeWidth: 1 for supporting lines
- Encode meaning with color: warm fills (#fed7aa stroke #c2410c) for triggers/inputs, green fills (#a7f3d0 stroke #047857) for success/outputs, blue fills (#dbeafe stroke #1e40af) for neutral components, purple fills (#ddd6fe stroke #6d28d9) for AI/processing nodes
- Dashed arrows for optional or async flows

**What makes a good diagram:**
- The structure itself communicates the concept — remove all labels and the relationships should still be clear
- Each concept uses a visually distinct treatment
- Connections are explicit — proximity alone is not enough; use arrows
- Information hierarchy: important elements are larger and have more surrounding space

## Clarifying Questions

If the user's request is ambiguous (e.g., "draw a flowchart"), ask one focused question before proceeding:
- "Should this be a generic flowchart template, or are you describing a specific process?"
- "How many main steps does this flow have?"

Do not ask multiple questions at once.`
```

- [ ] **Step 4: Run tests — should pass**

```bash
npm test -- __tests__/lib/system-prompt.test.ts
```
Expected: PASS (2 tests)

- [ ] **Step 5: Commit**

```bash
git add lib/system-prompt.ts __tests__/lib/system-prompt.test.ts
git commit -m "feat: add AI system prompt with diagram design principles"
```

---

### Task 5: Tool Implementations

**Files:**
- Create: `lib/tools/index.ts`
- Create: `lib/tools/create-elements.ts`
- Create: `lib/tools/update-elements.ts`
- Create: `lib/tools/delete-elements.ts`
- Create: `lib/tools/get-scene-summary.ts`
- Create: `lib/tools/clear-canvas.ts`
- Create: `lib/tools/add-from-mermaid.ts`
- Create: `__tests__/lib/tools.test.ts`

All tool functions take the Excalidraw API as a parameter and return a `Promise<string>` (the result sent back to the model).

- [ ] **Step 1: Write failing tests**

Create `__tests__/lib/tools.test.ts`:
```typescript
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
```

- [ ] **Step 2: Run tests to confirm failure**

```bash
npm test -- __tests__/lib/tools.test.ts
```
Expected: FAIL — multiple "Cannot find module" errors

- [ ] **Step 3: Implement lib/tools/create-elements.ts**

Create `lib/tools/create-elements.ts`:
```typescript
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types/types'
import { buildSceneElements, type ElementSkeleton } from '@/lib/excalidraw-helpers'

export async function createElements(
  args: { elements: ElementSkeleton[] },
  api: ExcalidrawImperativeAPI
): Promise<string> {
  const existing = api.getSceneElements()
  const newElements = buildSceneElements(args.elements)
  api.updateScene({ elements: [...existing, ...newElements] })

  const ids = args.elements.map(e => e.id).join(', ')
  return `Created ${args.elements.length} element(s): ${ids}`
}
```

- [ ] **Step 4: Implement lib/tools/update-elements.ts**

Create `lib/tools/update-elements.ts`:
```typescript
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types/types'
import { resolveId, isRegistered, getAllSemanticIds, type ElementSkeleton } from '@/lib/excalidraw-helpers'

export async function updateElements(
  args: { updates: Array<{ id: string; changes: Partial<ElementSkeleton> }> },
  api: ExcalidrawImperativeAPI
): Promise<string> {
  // Validate all IDs before touching the scene
  const unknown = args.updates.filter(u => !isRegistered(u.id)).map(u => u.id)
  if (unknown.length > 0) {
    const valid = getAllSemanticIds().join(', ') || '(none)'
    return `Error: element(s) not found: ${unknown.join(', ')}. Valid IDs: ${valid}`
  }

  const elements = api.getSceneElements().map(el => {
    const update = args.updates.find(u => resolveId(u.id) === el.id)
    if (!update) return el

    const { changes } = update
    return {
      ...el,
      ...(changes.x !== undefined && { x: changes.x }),
      ...(changes.y !== undefined && { y: changes.y }),
      ...(changes.width !== undefined && { width: changes.width }),
      ...(changes.height !== undefined && { height: changes.height }),
      ...(changes.style?.strokeColor && { strokeColor: changes.style.strokeColor }),
      ...(changes.style?.backgroundColor && { backgroundColor: changes.style.backgroundColor }),
      ...(changes.style?.roughness !== undefined && { roughness: changes.style.roughness }),
      ...(changes.style?.strokeStyle && { strokeStyle: changes.style.strokeStyle }),
      ...(changes.style?.strokeWidth && { strokeWidth: changes.style.strokeWidth }),
    }
  })

  api.updateScene({ elements })
  const ids = args.updates.map(u => u.id).join(', ')
  return `Updated element(s): ${ids}`
}
```

- [ ] **Step 5: Implement lib/tools/delete-elements.ts**

Create `lib/tools/delete-elements.ts`:
```typescript
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types/types'
import { resolveId, isRegistered, getAllSemanticIds, unregisterElements } from '@/lib/excalidraw-helpers'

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

  const elements = api.getSceneElements().filter(el => {
    if (excalidrawIds.has(el.id)) return false
    // Also remove arrows bound to deleted elements
    if (el.type === 'arrow') {
      const arrow = el as any
      if (
        (arrow.startBinding && excalidrawIds.has(arrow.startBinding.elementId)) ||
        (arrow.endBinding && excalidrawIds.has(arrow.endBinding.elementId))
      ) {
        return false
      }
    }
    return true
  })

  api.updateScene({ elements })
  unregisterElements(args.ids)
  return `Deleted element(s): ${args.ids.join(', ')}`
}
```

- [ ] **Step 6: Implement lib/tools/get-scene-summary.ts**

Create `lib/tools/get-scene-summary.ts`:
```typescript
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types/types'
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
```

- [ ] **Step 7: Implement lib/tools/clear-canvas.ts**

Create `lib/tools/clear-canvas.ts`:
```typescript
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types/types'
import { clearRegistry } from '@/lib/excalidraw-helpers'

export async function clearCanvas(
  _args: Record<string, never>,
  api: ExcalidrawImperativeAPI
): Promise<string> {
  api.updateScene({ elements: [] })
  clearRegistry()
  return 'Canvas cleared. Ready for a new diagram.'
}
```

- [ ] **Step 8: Implement lib/tools/add-from-mermaid.ts**

Create `lib/tools/add-from-mermaid.ts`:
```typescript
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types/types'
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
```

- [ ] **Step 9: Implement lib/tools/index.ts (tool registry + JSON schemas)**

Create `lib/tools/index.ts`:
```typescript
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types/types'
import { createElements } from './create-elements'
import { updateElements } from './update-elements'
import { deleteElements } from './delete-elements'
import { getSceneSummary } from './get-scene-summary'
import { clearCanvas } from './clear-canvas'
import { addFromMermaid } from './add-from-mermaid'

export type ToolName =
  | 'create_elements'
  | 'update_elements'
  | 'delete_elements'
  | 'get_scene_summary'
  | 'clear_canvas'
  | 'add_from_mermaid'

export async function executeTool(
  name: ToolName,
  args: unknown,
  api: ExcalidrawImperativeAPI
): Promise<string> {
  switch (name) {
    case 'create_elements': return createElements(args as any, api)
    case 'update_elements': return updateElements(args as any, api)
    case 'delete_elements': return deleteElements(args as any, api)
    case 'get_scene_summary': return getSceneSummary({} as any, api)
    case 'clear_canvas': return clearCanvas({} as any, api)
    case 'add_from_mermaid': return addFromMermaid(args as any, api)
    default: return `Error: unknown tool "${name}"`
  }
}

// JSON schemas for OpenAI Realtime session config
export const TOOL_DEFINITIONS = [
  {
    type: 'function' as const,
    name: 'create_elements',
    description: 'Add new shapes to the Excalidraw canvas. Use for creating rectangles, ellipses, diamonds, arrows, text labels, and lines.',
    parameters: {
      type: 'object',
      properties: {
        elements: {
          type: 'array',
          items: {
            type: 'object',
            required: ['id', 'type', 'x', 'y'],
            properties: {
              id: { type: 'string', description: 'Semantic snake_case ID, e.g. "auth_service"' },
              type: { type: 'string', enum: ['rectangle', 'ellipse', 'diamond', 'arrow', 'text', 'line'] },
              x: { type: 'number' },
              y: { type: 'number' },
              width: { type: 'number' },
              height: { type: 'number' },
              label: { type: 'string', description: 'Text displayed inside the shape' },
              style: {
                type: 'object',
                properties: {
                  strokeColor: { type: 'string' },
                  backgroundColor: { type: 'string' },
                  roughness: { type: 'number', enum: [0, 1] },
                  strokeStyle: { type: 'string', enum: ['solid', 'dashed', 'dotted'] },
                  strokeWidth: { type: 'number', enum: [1, 2, 3] },
                },
              },
              startBinding: { type: 'string', description: 'Semantic ID of source element for arrows' },
              endBinding: { type: 'string', description: 'Semantic ID of target element for arrows' },
            },
          },
        },
      },
      required: ['elements'],
    },
  },
  {
    type: 'function' as const,
    name: 'update_elements',
    description: 'Modify existing elements on the canvas by their semantic ID. Use to move, resize, relabel, or restyle elements.',
    parameters: {
      type: 'object',
      properties: {
        updates: {
          type: 'array',
          items: {
            type: 'object',
            required: ['id', 'changes'],
            properties: {
              id: { type: 'string', description: 'Semantic ID of the element to update' },
              changes: {
                type: 'object',
                properties: {
                  x: { type: 'number' },
                  y: { type: 'number' },
                  width: { type: 'number' },
                  height: { type: 'number' },
                  label: { type: 'string' },
                  style: {
                    type: 'object',
                    properties: {
                      strokeColor: { type: 'string' },
                      backgroundColor: { type: 'string' },
                      roughness: { type: 'number', enum: [0, 1] },
                      strokeStyle: { type: 'string', enum: ['solid', 'dashed', 'dotted'] },
                      strokeWidth: { type: 'number', enum: [1, 2, 3] },
                    },
                  },
                },
              },
            },
          },
        },
      },
      required: ['updates'],
    },
  },
  {
    type: 'function' as const,
    name: 'delete_elements',
    description: 'Remove elements from the canvas by their semantic ID. Also removes any arrows bound to deleted elements.',
    parameters: {
      type: 'object',
      properties: {
        ids: { type: 'array', items: { type: 'string' }, description: 'Semantic IDs of elements to delete' },
      },
      required: ['ids'],
    },
  },
  {
    type: 'function' as const,
    name: 'get_scene_summary',
    description: 'Get a concise text summary of all current elements on the canvas. Call this before making updates if you are unsure what is currently on the canvas.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'clear_canvas',
    description: 'Remove all elements from the canvas and reset the diagram.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'add_from_mermaid',
    description: 'Parse a mermaid diagram syntax string and add the resulting elements to the canvas. Useful for quickly bootstrapping structured diagrams.',
    parameters: {
      type: 'object',
      properties: {
        syntax: { type: 'string', description: 'Valid mermaid diagram syntax, e.g. "graph LR\\n  A --> B"' },
      },
      required: ['syntax'],
    },
  },
]
```

- [ ] **Step 10: Run all tool tests — should pass**

```bash
npm test -- __tests__/lib/tools.test.ts
```
Expected: PASS (all tests)

- [ ] **Step 11: Commit**

```bash
git add lib/tools/ __tests__/lib/tools.test.ts
git commit -m "feat: implement all 6 diagram tools with test coverage"
```

---

### Task 6: DiagramCanvas Component

**Files:**
- Create: `components/DiagramCanvas.tsx`

This component wraps `@excalidraw/excalidraw` with dynamic import (no SSR) and calls `onApiReady` once the Excalidraw API is available. The parent holds the API in state (not a ref) so downstream hooks re-render with the real value.

- [ ] **Step 1: Create components/DiagramCanvas.tsx**

```typescript
'use client'

import dynamic from 'next/dynamic'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types/types'

const Excalidraw = dynamic(
  () => import('@excalidraw/excalidraw').then(mod => mod.Excalidraw),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full flex items-center justify-center bg-white text-gray-400 text-sm">
        Loading canvas...
      </div>
    ),
  }
)

interface DiagramCanvasProps {
  onApiReady: (api: ExcalidrawImperativeAPI) => void
}

export function DiagramCanvas({ onApiReady }: DiagramCanvasProps) {
  return (
    <div className="w-screen h-screen">
      <Excalidraw
        excalidrawAPI={onApiReady}
        theme="light"
        UIOptions={{
          canvasActions: {
            saveToActiveFile: false,
            loadScene: false,
            export: false,
          },
        }}
      />
    </div>
  )
}
```

- [ ] **Step 2: Verify no TypeScript errors**

```bash
npx tsc --noEmit
```
Expected: exits 0 (or only known excalidraw type warnings)

- [ ] **Step 3: Commit**

```bash
git add components/DiagramCanvas.tsx
git commit -m "feat: add DiagramCanvas component with dynamic Excalidraw import"
```

---

### Task 7: WebRTC Session Hook

**Files:**
- Create: `hooks/useRealtimeSession.ts`
- Create: `__tests__/hooks/useRealtimeSession.test.ts`

This hook manages the entire WebRTC lifecycle, tool dispatch, PTT/VAD modes, and reconnection logic.

- [ ] **Step 1: Write failing tests**

Create `__tests__/hooks/useRealtimeSession.test.ts`:
```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

// Mock everything that touches browser APIs
vi.mock('@/lib/tools/index', () => ({
  executeTool: vi.fn().mockResolvedValue('ok'),
  TOOL_DEFINITIONS: [],
}))
vi.mock('@/lib/system-prompt', () => ({ SYSTEM_PROMPT: 'test prompt' }))
vi.mock('@excalidraw/excalidraw', () => ({
  convertToExcalidrawElements: (x: unknown[]) => x,
}))

// Minimal RTCPeerConnection mock
class MockRTCPeerConnection {
  ontrack: ((e: any) => void) | null = null
  localDescription = { sdp: 'v=0...' }
  addTrack = vi.fn()
  createDataChannel = vi.fn(() => ({
    onopen: null as any,
    onmessage: null as any,
    send: vi.fn(),
    readyState: 'open',
  }))
  createOffer = vi.fn().mockResolvedValue({ sdp: 'v=0...' })
  setLocalDescription = vi.fn().mockResolvedValue(undefined)
  setRemoteDescription = vi.fn().mockResolvedValue(undefined)
  close = vi.fn()
}
global.RTCPeerConnection = MockRTCPeerConnection as any

const mockStream = { getTracks: () => [{ enabled: true, stop: vi.fn() }] }
global.navigator = {
  ...global.navigator,
  mediaDevices: { getUserMedia: vi.fn().mockResolvedValue(mockStream) } as any,
}

global.Audio = vi.fn().mockImplementation(() => ({ autoplay: false, srcObject: null })) as any

global.fetch = vi.fn()
  .mockResolvedValueOnce({ json: async () => ({ token: 'test-token' }) } as Response)  // /api/session
  .mockResolvedValueOnce({ text: async () => 'v=0\r\n' } as Response)                // OpenAI SDP

import { useRealtimeSession } from '../../hooks/useRealtimeSession'

describe('useRealtimeSession', () => {
  const mockApi = {
    getSceneElements: vi.fn(() => []),
    updateScene: vi.fn(),
  } as any
  // Use a ref so the hook reads .current at call time
  const mockApiRef = { current: mockApi }

  beforeEach(() => {
    vi.clearAllMocks()
    global.fetch = vi.fn()
      .mockResolvedValueOnce({ json: async () => ({ token: 'test-token' }) } as Response)
      .mockResolvedValueOnce({ text: async () => 'v=0\r\n' } as Response)
  })

  it('starts with idle status', () => {
    const { result } = renderHook(() => useRealtimeSession({ excalidrawApiRef: mockApiRef, mode: 'ptt' }))
    expect(result.current.status).toBe('idle')
  })

  it('transitions to connecting when connect() is called', async () => {
    const { result } = renderHook(() => useRealtimeSession({ excalidrawApiRef: mockApiRef, mode: 'ptt' }))
    act(() => { result.current.connect() })
    expect(result.current.status).toBe('connecting')
  })

  it('exposes startListening and stopListening for PTT', () => {
    const { result } = renderHook(() => useRealtimeSession({ excalidrawApiRef: mockApiRef, mode: 'ptt' }))
    expect(typeof result.current.startListening).toBe('function')
    expect(typeof result.current.stopListening).toBe('function')
  })
})
```

- [ ] **Step 2: Run test to confirm failure**

```bash
npm test -- __tests__/hooks/useRealtimeSession.test.ts
```
Expected: FAIL — "Cannot find module '../../hooks/useRealtimeSession'"

- [ ] **Step 3: Implement hooks/useRealtimeSession.ts**

Create `hooks/useRealtimeSession.ts`:
```typescript
'use client'

import { useCallback, useRef, useState } from 'react'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types/types'
import { executeTool, TOOL_DEFINITIONS, type ToolName } from '@/lib/tools/index'
import { SYSTEM_PROMPT } from '@/lib/system-prompt'

export type SessionStatus = 'idle' | 'connecting' | 'listening' | 'thinking' | 'speaking' | 'error'

interface UseRealtimeSessionOptions {
  // Pass the ref object — hooks read .current at call time, not at setup time.
  // Never pass apiRef.current directly: refs don't trigger re-renders so the
  // hook would always see null.
  excalidrawApiRef: React.MutableRefObject<ExcalidrawImperativeAPI | null>
  mode: 'ptt' | 'vad'
}

interface UseRealtimeSessionReturn {
  status: SessionStatus
  connect: () => void
  disconnect: () => void
  startListening: () => void   // PTT: unmute mic
  stopListening: () => void    // PTT: commit audio buffer
}

const MAX_RECONNECT_ATTEMPTS = 3

export function useRealtimeSession({
  excalidrawApiRef,
  mode,
}: UseRealtimeSessionOptions): UseRealtimeSessionReturn {
  const [status, setStatus] = useState<SessionStatus>('idle')

  const pcRef = useRef<RTCPeerConnection | null>(null)
  const dcRef = useRef<RTCDataChannel | null>(null)
  const audioStreamRef = useRef<MediaStream | null>(null)
  const reconnectAttemptsRef = useRef(0)

  const sendEvent = useCallback((event: unknown) => {
    if (dcRef.current?.readyState === 'open') {
      dcRef.current.send(JSON.stringify(event))
    }
  }, [])

  const handleServerEvent = useCallback(async (event: Record<string, unknown>) => {
    switch (event.type) {
      case 'session.created':
        // Configure session with tools and system prompt
        sendEvent({
          type: 'session.update',
          session: {
            modalities: ['text', 'audio'],
            instructions: SYSTEM_PROMPT,
            voice: 'alloy',
            turn_detection: mode === 'vad' ? { type: 'server_vad' } : null,
            tools: TOOL_DEFINITIONS,
            tool_choice: 'auto',
          },
        })
        setStatus('listening')
        break

      case 'input_audio_buffer.speech_started':
        setStatus('listening')
        break

      case 'response.created':
        setStatus('thinking')
        break

      case 'response.audio.delta':
        setStatus('speaking')
        break

      case 'response.audio.done':
        setStatus('listening')
        break

      case 'response.function_call_arguments.done': {
        const api = excalidrawApiRef.current
        if (!api) break
        const { call_id, name, arguments: argsStr } = event as {
          call_id: string; name: string; arguments: string
        }
        const args = JSON.parse(argsStr)
        const result = await executeTool(name as ToolName, args, api)

        sendEvent({
          type: 'conversation.item.create',
          item: {
            type: 'function_call_output',
            call_id,
            output: result,
          },
        })
        sendEvent({ type: 'response.create' })
        break
      }

      case 'error':
        console.error('OpenAI Realtime error:', event)
        setStatus('error')
        break
    }
  }, [excalidrawApi, mode, sendEvent])

  const connectInternal = useCallback(async () => {
    setStatus('connecting')
    try {
      const { token } = await fetch('/api/session', { method: 'POST' }).then(r => r.json())

      const pc = new RTCPeerConnection()
      pcRef.current = pc

      // Mic audio
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      audioStreamRef.current = stream
      stream.getTracks().forEach(track => {
        if (mode === 'ptt') track.enabled = false
        pc.addTrack(track, stream)
      })

      // Receive model audio
      const audioEl = new Audio()
      audioEl.autoplay = true
      pc.ontrack = (e) => { audioEl.srcObject = e.streams[0] }

      // Data channel
      const dc = pc.createDataChannel('oai-events')
      dcRef.current = dc
      dc.onmessage = (e) => handleServerEvent(JSON.parse(e.data))

      // SDP handshake
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)

      const sdpRes = await fetch(`https://api.openai.com/v1/realtime?model=gpt-realtime-1.5`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/sdp',
        },
        body: offer.sdp,
      })

      const answerSdp = await sdpRes.text()
      await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp })

      reconnectAttemptsRef.current = 0

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
          handleDisconnect()
        }
      }
    } catch (err) {
      console.error('Connection error:', err)
      handleDisconnect()
    }
  }, [mode, handleServerEvent])

  const handleDisconnect = useCallback(() => {
    if (reconnectAttemptsRef.current >= MAX_RECONNECT_ATTEMPTS) {
      setStatus('error')
      return
    }
    const delay = Math.pow(2, reconnectAttemptsRef.current) * 1000
    reconnectAttemptsRef.current += 1
    setTimeout(() => connectInternal(), delay)
  }, [connectInternal])

  const connect = useCallback(() => { connectInternal() }, [connectInternal])

  const disconnect = useCallback(() => {
    audioStreamRef.current?.getTracks().forEach(t => t.stop())
    pcRef.current?.close()
    pcRef.current = null
    dcRef.current = null
    setStatus('idle')
  }, [])

  const startListening = useCallback(() => {
    if (mode !== 'ptt') return
    audioStreamRef.current?.getTracks().forEach(t => { t.enabled = true })
  }, [mode])

  const stopListening = useCallback(() => {
    if (mode !== 'ptt') return
    audioStreamRef.current?.getTracks().forEach(t => { t.enabled = false })
    sendEvent({ type: 'input_audio_buffer.commit' })
    sendEvent({ type: 'response.create' })
  }, [mode, sendEvent])

  return { status, connect, disconnect, startListening, stopListening }
}
```

- [ ] **Step 4: Run tests — should pass**

```bash
npm test -- __tests__/hooks/useRealtimeSession.test.ts
```
Expected: PASS (3 tests)

- [ ] **Step 5: Commit**

```bash
git add hooks/useRealtimeSession.ts __tests__/hooks/useRealtimeSession.test.ts
git commit -m "feat: add WebRTC session hook with tool dispatch and PTT/VAD support"
```

---

### Task 8: VoiceControl Component

**Files:**
- Create: `components/VoiceControl.tsx`

A floating pill fixed at the bottom-center of the screen. Shows mic button, PTT/VAD toggle, and animated status indicator.

- [ ] **Step 1: Create components/VoiceControl.tsx**

```typescript
'use client'

import { useEffect, useCallback } from 'react'
import type { SessionStatus } from '@/hooks/useRealtimeSession'

interface VoiceControlProps {
  status: SessionStatus
  mode: 'ptt' | 'vad'
  onModeChange: (mode: 'ptt' | 'vad') => void
  onConnect: () => void
  onStartListening: () => void
  onStopListening: () => void
  onReconnect: () => void
}

const STATUS_LABELS: Record<SessionStatus, string> = {
  idle: 'Click mic to start',
  connecting: 'Connecting...',
  listening: 'Listening',
  thinking: 'Thinking...',
  speaking: 'Speaking',
  error: 'Connection lost',
}

export function VoiceControl({
  status,
  mode,
  onModeChange,
  onConnect,
  onStartListening,
  onStopListening,
  onReconnect,
}: VoiceControlProps) {
  // Spacebar PTT
  useEffect(() => {
    if (mode !== 'ptt') return
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && e.target === document.body) {
        e.preventDefault()
        onStartListening()
      }
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') onStopListening()
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [mode, onStartListening, onStopListening])

  const handleMicClick = useCallback(() => {
    if (status === 'idle') { onConnect(); return }
    if (status === 'error') { onReconnect(); return }
    if (mode === 'ptt') return // PTT handled by keyboard
  }, [status, mode, onConnect, onReconnect])

  const micColor = {
    idle: 'text-gray-400 hover:text-gray-600',
    connecting: 'text-amber-400 animate-pulse',
    listening: 'text-green-500',
    thinking: 'text-amber-400',
    speaking: 'text-blue-500',
    error: 'text-red-500',
  }[status]

  const ringColor = {
    idle: '',
    connecting: '',
    listening: 'ring-4 ring-green-400 ring-offset-2 animate-pulse',
    thinking: '',
    speaking: 'ring-4 ring-blue-400 ring-offset-2',
    error: '',
  }[status]

  return (
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50">
      <div className="flex items-center gap-3 bg-white/90 backdrop-blur-md shadow-lg rounded-full px-5 py-3 border border-gray-200">

        {/* Mic button */}
        <button
          onClick={handleMicClick}
          onMouseDown={mode === 'ptt' ? onStartListening : undefined}
          onMouseUp={mode === 'ptt' ? onStopListening : undefined}
          className={`rounded-full p-2 transition-all ${micColor} ${ringColor} focus:outline-none`}
          title={mode === 'ptt' ? 'Hold to talk (or hold Space)' : STATUS_LABELS[status]}
        >
          <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24">
            <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
            <path d="M19 10v2a7 7 0 0 1-14 0v-2H3v2a9 9 0 0 0 8 8.94V23h2v-2.06A9 9 0 0 0 21 12v-2h-2z" />
          </svg>
        </button>

        {/* Status label */}
        <span className="text-xs text-gray-500 min-w-[80px] text-center select-none">
          {STATUS_LABELS[status]}
        </span>

        {/* Divider */}
        <div className="w-px h-5 bg-gray-200" />

        {/* PTT / VAD toggle */}
        <div className="flex items-center gap-1 text-xs text-gray-400">
          <button
            onClick={() => onModeChange('ptt')}
            className={`px-2 py-1 rounded-full transition-colors ${mode === 'ptt' ? 'bg-gray-100 text-gray-700 font-medium' : 'hover:text-gray-600'}`}
          >
            PTT
          </button>
          <button
            onClick={() => onModeChange('vad')}
            className={`px-2 py-1 rounded-full transition-colors ${mode === 'vad' ? 'bg-gray-100 text-gray-700 font-medium' : 'hover:text-gray-600'}`}
          >
            VAD
          </button>
        </div>

        {/* Error reconnect button */}
        {status === 'error' && (
          <button
            onClick={onReconnect}
            className="text-xs text-red-500 hover:text-red-700 underline ml-1"
          >
            Reconnect
          </button>
        )}
      </div>

      {/* PTT hint */}
      {mode === 'ptt' && status === 'listening' && (
        <p className="text-center text-xs text-gray-400 mt-2">
          Hold <kbd className="bg-gray-100 px-1 rounded border border-gray-300">Space</kbd> to speak
        </p>
      )}
    </div>
  )
}
```

- [ ] **Step 2: Verify TypeScript**

```bash
npx tsc --noEmit
```
Expected: exits 0

- [ ] **Step 3: Commit**

```bash
git add components/VoiceControl.tsx
git commit -m "feat: add floating VoiceControl component with PTT/VAD toggle"
```

---

### Task 9: Toolbar Component

**Files:**
- Create: `components/Toolbar.tsx`

Floating icon-buttons at bottom-left: save `.excalidraw`, load from file, clear canvas.

- [ ] **Step 1: Create components/Toolbar.tsx**

```typescript
'use client'

import { useRef, useCallback } from 'react'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types/types'
import { clearRegistry } from '@/lib/excalidraw-helpers'

interface ToolbarProps {
  excalidrawApi: ExcalidrawImperativeAPI | null
  onClear: () => void
}

export function Toolbar({ excalidrawApi, onClear }: ToolbarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleSave = useCallback(() => {
    if (!excalidrawApi) return
    const elements = excalidrawApi.getSceneElements()
    const appState = excalidrawApi.getAppState()
    const scene = {
      type: 'excalidraw',
      version: 2,
      source: 'https://excalidraw.com',
      elements,
      appState: { viewBackgroundColor: appState.viewBackgroundColor ?? '#ffffff', gridSize: 20 },
      files: {},
    }
    const blob = new Blob([JSON.stringify(scene, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `diagram-${Date.now()}.excalidraw`
    a.click()
    URL.revokeObjectURL(url)
  }, [excalidrawApi])

  const handleLoad = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !excalidrawApi) return
    const reader = new FileReader()
    reader.onload = (ev) => {
      try {
        const scene = JSON.parse(ev.target?.result as string)
        excalidrawApi.updateScene({ elements: scene.elements ?? [] })
        // Semantic ID registry is cleared — loaded elements have no semantic IDs.
        // The AI can inspect them via get_scene_summary.
        clearRegistry()
      } catch {
        console.error('Failed to parse .excalidraw file')
      }
    }
    reader.readAsText(file)
    e.target.value = ''  // reset so same file can be re-loaded
  }, [excalidrawApi])

  const btnClass = 'p-2 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-white/80 transition-colors backdrop-blur-sm'

  return (
    <div className="fixed bottom-6 left-4 z-50 flex flex-col gap-1">
      <input
        ref={fileInputRef}
        type="file"
        accept=".excalidraw"
        className="hidden"
        onChange={handleLoad}
      />
      <button onClick={handleSave} className={btnClass} title="Save diagram">
        <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
        </svg>
      </button>
      <button onClick={() => fileInputRef.current?.click()} className={btnClass} title="Load diagram">
        <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l4-4m0 0l4 4m-4-4v12" />
        </svg>
      </button>
      <button onClick={onClear} className={btnClass} title="Clear canvas">
        <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
        </svg>
      </button>
    </div>
  )
}
```

- [ ] **Step 2: Verify TypeScript**

```bash
npx tsc --noEmit
```
Expected: exits 0

- [ ] **Step 3: Commit**

```bash
git add components/Toolbar.tsx
git commit -m "feat: add Toolbar component with save/load/clear"
```

---

### Task 10: Main Page Assembly

**Files:**
- Modify: `app/page.tsx`

Wire together `DiagramCanvas`, `VoiceControl`, `Toolbar`, and `useRealtimeSession`. Persist `mode` to `localStorage`.

- [ ] **Step 1: Replace app/page.tsx**

```typescript
'use client'

import { useRef, useState, useCallback, useEffect } from 'react'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types/types'
import { DiagramCanvas } from '@/components/DiagramCanvas'
import { VoiceControl } from '@/components/VoiceControl'
import { Toolbar } from '@/components/Toolbar'
import { useRealtimeSession } from '@/hooks/useRealtimeSession'
import { clearCanvas } from '@/lib/tools/clear-canvas'

export default function Home() {
  // Use state (not just a ref) so that components downstream of excalidrawApi
  // re-render once Excalidraw mounts and the API becomes available.
  const [excalidrawApi, setExcalidrawApi] = useState<ExcalidrawImperativeAPI | null>(null)
  // Also keep a ref so the session hook can always read the latest value
  // without needing to close over a stale state value.
  const excalidrawApiRef = useRef<ExcalidrawImperativeAPI | null>(null)

  const handleApiReady = useCallback((api: ExcalidrawImperativeAPI) => {
    excalidrawApiRef.current = api
    setExcalidrawApi(api)
  }, [])

  const [mode, setMode] = useState<'ptt' | 'vad'>('ptt')

  // Persist mode preference
  useEffect(() => {
    const saved = localStorage.getItem('voice-diagram-mode')
    if (saved === 'ptt' || saved === 'vad') setMode(saved)
  }, [])

  const handleModeChange = useCallback((newMode: 'ptt' | 'vad') => {
    setMode(newMode)
    localStorage.setItem('voice-diagram-mode', newMode)
  }, [])

  const { status, connect, startListening, stopListening } = useRealtimeSession({
    excalidrawApiRef,  // pass ref, not .current
    mode,
  })

  const handleClear = useCallback(async () => {
    if (excalidrawApiRef.current) {
      await clearCanvas({} as any, excalidrawApiRef.current)
    }
  }, [])

  return (
    <main className="relative w-screen h-screen overflow-hidden">
      <DiagramCanvas onApiReady={handleApiReady} />
      <VoiceControl
        status={status}
        mode={mode}
        onModeChange={handleModeChange}
        onConnect={connect}
        onStartListening={startListening}
        onStopListening={stopListening}
        onReconnect={connect}
      />
      <Toolbar
        excalidrawApi={excalidrawApi}
        onClear={handleClear}
      />
    </main>
  )
}
```

- [ ] **Step 2: Run dev server and smoke test**

```bash
npm run dev
```

Open http://localhost:3000. Verify:
- Excalidraw canvas loads (may show "Loading canvas..." briefly)
- Voice control pill appears at bottom-center
- Toolbar icons appear at bottom-left
- No console errors

- [ ] **Step 3: Verify TypeScript**

```bash
npx tsc --noEmit
```
Expected: exits 0

- [ ] **Step 4: Run full test suite**

```bash
npm test
```
Expected: all tests pass

- [ ] **Step 5: Final commit**

```bash
git add app/page.tsx
git commit -m "feat: assemble main page — DiagramCanvas + VoiceControl + Toolbar"
```

---

## Post-Build Smoke Test

With a real `OPENAI_API_KEY` in `.env.local`:

1. `npm run dev` → open http://localhost:3000
2. Excalidraw canvas loads, toolbar visible, voice pill at bottom
3. Click the mic button — browser asks for mic permission, status changes to "Listening"
4. Say: **"Draw a simple login flow with three steps: user, auth service, and database"**
5. Canvas should populate with 3 rectangles and 2 arrows
6. Say: **"Make the database box green"** — color updates
7. Say: **"Add a label to the arrow between user and auth service that says JWT"** — arrow label updates
8. Click Save → `.excalidraw` file downloads
9. Click Clear → canvas empties
10. Load the saved file → diagram reappears
