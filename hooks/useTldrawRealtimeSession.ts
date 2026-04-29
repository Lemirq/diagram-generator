'use client'

import { useCallback, useRef } from 'react'
import type { Editor } from '@tldraw/tldraw'
import { executeTldrawTool, TLDRAW_TOOL_DEFINITIONS, type TldrawToolName } from '@/lib/tldraw-tools/index'
import { TLDRAW_SYSTEM_PROMPT } from '@/lib/tldraw-system-prompt'
import { applyTldrawShape, type TldrawShapeSpec } from '@/lib/tldraw-tools/create-shapes'
import { isRegistered } from '@/lib/tldraw-helpers'
import type { TraceEvent } from '@/components/ActivityLog'
import { useRealtimeSessionCore, type UseRealtimeSessionCoreReturn } from './useRealtimeSessionCore'

interface UseTldrawRealtimeSessionOptions {
  tldrawEditorRef: React.MutableRefObject<Editor | null>
  mode: 'ptt' | 'vad'
  onTrace?: (event: TraceEvent) => void
  getAudioStream: () => Promise<MediaStream>
}

/** Parse as many complete shape specs as possible from a partial JSON string. */
function parsePartialShapes(str: string): TldrawShapeSpec[] {
  try {
    const parsed = JSON.parse(str)
    return Array.isArray(parsed) ? parsed : (parsed?.shapes ?? [])
  } catch { /* partial */ }
  const arrStart = str.indexOf('[')
  if (arrStart < 0) return []
  const sub = str.slice(arrStart)
  const lastBrace = sub.lastIndexOf('}')
  if (lastBrace < 0) return []
  try {
    return JSON.parse(sub.slice(0, lastBrace + 1) + ']')
  } catch {}
  return []
}

export function useTldrawRealtimeSession({
  tldrawEditorRef,
  mode,
  onTrace,
  getAudioStream,
}: UseTldrawRealtimeSessionOptions): UseRealtimeSessionCoreReturn {
  const streamedCountRef = useRef<Map<string, number>>(new Map())

  const executeToolFn = useCallback(async (name: string, args: unknown): Promise<string> => {
    const editor = tldrawEditorRef.current
    if (!editor) return 'Error: tldraw editor not ready'
    return executeTldrawTool(name as TldrawToolName, args, editor)
  }, [tldrawEditorRef])

  const onArgDelta = useCallback((callId: string, toolName: string, accumulated: string) => {
    const editor = tldrawEditorRef.current
    if (!editor || toolName !== 'create_shapes') return

    const partial = parsePartialShapes(accumulated)
    // Drop last element (likely incomplete) — same pattern as Excalidraw streaming
    const safe = partial.length > 1 ? partial.slice(0, -1) : []
    const alreadyStreamed = streamedCountRef.current.get(callId) ?? 0
    const newOnes = safe.slice(alreadyStreamed)

    for (const spec of newOnes) {
      if (spec.type === 'zoomToFit') {
        editor.zoomToFit({ animation: { duration: 300 } })
      } else if (spec.id && !isRegistered(spec.id)) {
        applyTldrawShape(editor, spec)
      }
    }

    streamedCountRef.current.set(callId, alreadyStreamed + newOnes.length)
  }, [tldrawEditorRef])

  const onArgCallDone = useCallback((callId: string) => {
    streamedCountRef.current.delete(callId)
  }, [])

  return useRealtimeSessionCore({
    getAudioStream,
    mode,
    onTrace,
    toolDefinitions: TLDRAW_TOOL_DEFINITIONS,
    systemPrompt: TLDRAW_SYSTEM_PROMPT,
    executeTool: executeToolFn,
    onArgDelta,
    onArgCallDone,
  })
}
