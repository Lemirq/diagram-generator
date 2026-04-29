# Voice-Powered Excalidraw Diagram Generator — Design Spec

**Date:** 2026-04-29  
**Status:** Approved  
**Audience:** Personal / dev tool (single user)

---

## Overview

A Next.js web app where you speak naturally to build and modify a live Excalidraw canvas. You say "draw a microservices architecture with three services" and the diagram appears in real time. Follow-up voice commands incrementally update the same scene. The AI speaks brief confirmations after each change.

**Core constraint:** The OpenAI Realtime API (WebRTC) drives all interaction. The Vercel backend is minimal — a single stateless token endpoint.

---

## Architecture

### Connection Model

```
Browser                          Vercel (server)          OpenAI Realtime
──────                           ───────────────          ───────────────
useRealtimeSession
  └─ POST /api/session ─────────► route.ts
                                   └─ POST /realtime/sessions ──► OpenAI
                                   ◄─ { client_secret.value }  ──
  ◄─ { token } ────────────────
  └─ RTCPeerConnection (WebRTC) ────────────────────────────────► OpenAI
       audio stream (mic/speaker) ◄──────────────────────────────
       data channel (tools)       ◄──────────────────────────────
```

The Vercel function issues a short-lived ephemeral token (one HTTP call, stateless). All audio and tool traffic travels directly browser ↔ OpenAI via WebRTC. The server never sees audio or tool payloads.

### Runtime Data Flow

1. User holds spacebar (PTT) or speaks (VAD) → mic audio streams to OpenAI
2. Model reasons, emits `response.function_call` on data channel
3. `useRealtimeSession` dispatches call to matching tool handler
4. Tool executes against `excalidrawAPI` (client-side), updates canvas instantly
5. Tool result sent back via `conversation.item.create` + `response.create`
6. Model speaks confirmation audio through WebRTC; client plays it via Web Audio API

---

## File Structure

```
app/
├── page.tsx                    Single page, composes all components
├── layout.tsx
└── api/
    └── session/
        └── route.ts            POST → OpenAI ephemeral token (~10 lines)

components/
├── DiagramCanvas.tsx           Excalidraw wrapper, exposes excalidrawAPI ref
├── VoiceControl.tsx            Floating pill: mic button, PTT/VAD toggle, status
└── Toolbar.tsx                 Corner buttons: save .excalidraw, load file, clear

hooks/
└── useRealtimeSession.ts       WebRTC setup, session config, tool dispatch, reconnect

lib/
├── tools/
│   ├── index.ts                Tool registry and JSON schema definitions
│   ├── create-elements.ts
│   ├── update-elements.ts
│   ├── delete-elements.ts
│   ├── get-scene-summary.ts
│   ├── clear-canvas.ts
│   └── add-from-mermaid.ts
├── excalidraw-helpers.ts       convertToExcalidrawElements wrappers, ID registry
└── system-prompt.ts            AI persona + diagram design principles
```

---

## UI Layout

**Full-canvas with floating controls.** Excalidraw takes 100% of the viewport.

- **Bottom-center:** floating voice control pill — mic button, PTT/VAD toggle, session status indicator
- **Bottom-left corner:** tiny Save and Load buttons (icon-only, tooltip on hover)
- **No persistent chrome.** The canvas is the entire UI.

### Voice Status States

| State | Indicator |
|-------|-----------|
| Idle | Grey mic icon |
| Listening | Green pulse ring around mic |
| Processing | Amber spinner |
| Speaking | Blue waveform animation |
| Error | Red icon + reconnect button |

---

## Tool API

All tools are defined as JSON schemas in `lib/tools/index.ts` and passed to the Realtime session config. The model calls them; `useRealtimeSession` executes them client-side.

### `create_elements(elements: ElementSkeleton[])`

Adds new shapes to the canvas. Each skeleton contains:
```ts
{
  id: string            // semantic ID, e.g. "auth_service"
  type: "rectangle" | "ellipse" | "diamond" | "arrow" | "text" | "line"
  x: number
  y: number
  width?: number
  height?: number
  label?: string
  style?: {
    strokeColor?: string
    backgroundColor?: string
    roughness?: 0 | 1
    strokeStyle?: "solid" | "dashed" | "dotted"
    strokeWidth?: 1 | 2 | 3
  }
  startBinding?: string   // semantic ID of source element (arrows)
  endBinding?: string     // semantic ID of target element (arrows)
}
```

Uses `convertToExcalidrawElements` to produce valid Excalidraw JSON (seeds, versionNonces, boundElements wiring). Registers each semantic ID → Excalidraw UUID in the ID registry. Calls `excalidrawAPI.updateScene`.

### `update_elements(updates: Array<{ id: string, changes: Partial<ElementSkeleton> }>)`

Modifies existing elements by semantic ID. Merges changes onto the current scene. Handles rebinding arrows when endpoints change.

### `delete_elements(ids: string[])`

Removes elements by semantic ID. Also removes any arrows whose `startBinding` or `endBinding` pointed to a deleted element. Clears entries from the ID registry.

### `get_scene_summary() → string`

Returns a concise plain-text description of the current scene:
```
Elements (7):
- auth_service [rectangle] "Auth Service" at (200, 300)
- db_layer [rectangle] "PostgreSQL" at (500, 300)
- jwt_arrow [arrow] auth_service → db_layer, label "JWT"
...
```
No raw JSON — keeps model context lean.

### `add_from_mermaid(syntax: string)`

Parses mermaid syntax using `@excalidraw/excalidraw`'s `parseMermaidToExcalidraw` utility, then calls `convertToExcalidrawElements` and updates the scene. Good for bootstrapping complex diagrams quickly.

### `clear_canvas()`

Calls `excalidrawAPI.updateScene({ elements: [] })` and clears the semantic ID registry.

---

## Semantic ID Registry

A client-side `Map<string, string>` (`semanticId → excalidrawId`) maintained in `excalidraw-helpers.ts`.

- **Purpose:** Lets the AI reference elements by meaningful names (`"auth_service"`) across multiple turns without knowing internal UUIDs.
- **Lifecycle:** Populated on `create_elements`, cleaned up on `delete_elements` and `clear_canvas`.
- **Collision handling:** If the AI reuses an ID, the registry overwrites the old entry (treated as an update intent).

---

## Voice Modes

### Push-to-Talk (PTT)
- Session connect → mic stream is active and attached to the WebRTC track (audio flows to OpenAI continuously)
- Spacebar held → client sends `input_audio_buffer.append` events; spacebar released → `input_audio_buffer.commit` sent → model processes
- Visual: mic button shows active state while held

### Voice Activity Detection (VAD)
- OpenAI server-side VAD handles silence detection — no client-side audio processing needed
- Client streams audio continuously; OpenAI decides when utterances end
- Visual: mic button pulses while session is live

User can toggle between modes via a switch in the voice control pill. Mode is persisted to `localStorage`.

---

## Session Lifecycle & Error Handling

### Startup
1. Page load → session is idle (no connection, no mic)
2. User activates mic (first use) → browser prompts for mic permission → session connects

### Reconnection
- On WebRTC disconnect: auto-reconnect with exponential backoff (1s, 2s, 4s), max 3 attempts
- After 3 failures: surface "Reconnect" button; do not loop infinitely

### Tool Errors
- Exceptions in tool handlers are caught; a structured error string is returned to the model as the tool result
- Model receives the error, speaks a human-friendly explanation, and may suggest alternatives
- The canvas state is never left in a partial/corrupted state (all tool handlers are atomic)

### Invalid Element References
- `update_elements` / `delete_elements` with unknown semantic IDs return an error result listing valid IDs; canvas is not touched

---

## System Prompt (key excerpt)

The full prompt lives in `lib/system-prompt.ts`. Core principles it encodes:

- **Persona:** "You are a collaborative voice whiteboard assistant. Build and modify Excalidraw diagrams using the provided tools."
- **Design philosophy:** Diagrams should argue, not display. Each shape's form should mirror its meaning (rectangles for services, diamonds for decisions, ellipses for start/end).
- **Layout guidance:** Think about positions before calling tools. Place elements with clear flow direction (left→right or top→bottom). Leave whitespace around important elements.
- **Incremental updates:** Make changes in small batches. Describe what you're doing verbally before and after tool calls.
- **Semantic IDs:** Use descriptive snake_case IDs that reflect what the element represents.
- **Colors:** Use semantic fill/stroke pairs that encode meaning (e.g., warm tones for triggers, green for success states).

---

## Persistence

**Local only.** No cloud storage.

- **Save:** `excalidrawAPI.getSceneElements()` → JSON.stringify → download as `diagram-<timestamp>.excalidraw`
- **Load:** File input `<input type="file" accept=".excalidraw">` → parse JSON → `excalidrawAPI.updateScene` + clear semantic ID registry. Loaded elements have no semantic IDs; the AI can inspect them via `get_scene_summary` and any new elements it creates will be addressable normally.

---

## Tech Stack

| Layer | Choice |
|-------|--------|
| Framework | Next.js (App Router) |
| Deployment | Vercel |
| Canvas | `@excalidraw/excalidraw` |
| Voice / AI | OpenAI Realtime API (`gpt-realtime-1.5`) via WebRTC |
| Styling | Tailwind CSS |
| Language | TypeScript |

No database, no auth, no external state. Single-page app with one API route.

---

## Out of Scope

- Multi-user collaboration
- Cloud save / diagram history
- Image input (upload sketch → recreate in Excalidraw)
- Auto-layout algorithms (dagre/elk) — the model reasons about coordinates
- MCP server wrapper
- Export to PNG/SVG (Excalidraw has this built into its own toolbar)
