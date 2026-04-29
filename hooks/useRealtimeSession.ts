'use client'

import { useCallback, useRef } from 'react'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import { executeTool, TOOL_DEFINITIONS, type ToolName } from '@/lib/tools/index'
import { SYSTEM_PROMPT } from '@/lib/system-prompt'
import type { TraceEvent } from '@/components/ActivityLog'
import {
  buildSceneElements, applyCamera, isRegistered, resolveId,
  unregisterElements, arrowReferencesDeletedElements, focusOnElements,
  type ElementSkeleton,
} from '@/lib/excalidraw-helpers'
import { useRealtimeSessionCore, type SessionStatus, type UseRealtimeSessionCoreReturn } from './useRealtimeSessionCore'

export type { SessionStatus }

interface UseRealtimeSessionOptions {
  excalidrawApiRef: React.MutableRefObject<ExcalidrawImperativeAPI | null>
  mode: 'ptt' | 'vad'
  onTrace?: (event: TraceEvent) => void
  getAudioStream: () => Promise<MediaStream>
}

/** Parse as many complete elements as possible from a partial JSON string. */
function parsePartialElements(str: string): ElementSkeleton[] {
  try {
    const parsed = JSON.parse(str)
    return Array.isArray(parsed) ? parsed : (parsed?.elements ?? [])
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

export function useRealtimeSession({
  excalidrawApiRef,
  mode,
  onTrace,
  getAudioStream,
}: UseRealtimeSessionOptions): UseRealtimeSessionCoreReturn {
  const streamedCountRef = useRef<Map<string, number>>(new Map())

  const executeToolFn = useCallback(async (name: string, args: unknown): Promise<string> => {
    const api = excalidrawApiRef.current
    if (!api) return 'Error: Excalidraw not ready'
    return executeTool(name as ToolName, args, api, onTrace ? (ev) => onTrace({ ...ev, id: crypto.randomUUID(), ts: Date.now() }) : undefined)
  }, [excalidrawApiRef, onTrace])

  const onArgDelta = useCallback((callId: string, toolName: string, accumulated: string) => {
    const api = excalidrawApiRef.current
    if (!api || toolName !== 'create_elements') return

    const partial = parsePartialElements(accumulated)
    const safe = partial.length > 1 ? partial.slice(0, -1) : []
    const alreadyStreamed = streamedCountRef.current.get(callId) ?? 0
    const newOnes = safe.slice(alreadyStreamed)

    const pendingReal: ElementSkeleton[] = []
    const flushPending = () => {
      if (pendingReal.length === 0) return
      const toCreate = pendingReal.filter(el => !isRegistered(el.id))
      if (toCreate.length > 0) {
        const built = buildSceneElements(toCreate, api.getSceneElements())
        if (built.length > 0) {
          api.updateScene({ elements: [...api.getSceneElements(), ...built] })
          focusOnElements(api, built)
        }
      }
      pendingReal.length = 0
    }

    for (const el of newOnes) {
      if (el.type === 'cameraUpdate') {
        flushPending()
        applyCamera({ x: el.x ?? 0, y: el.y ?? 0, width: el.width ?? 800, height: el.height ?? 600 }, api)
      } else if (el.type === 'delete') {
        flushPending()
        const idsToDelete = (el.ids ?? '').split(',').map((s: string) => s.trim()).filter(Boolean)
        if (idsToDelete.length > 0) {
          const excalidrawIds = new Set(
            idsToDelete.map((id: string) => resolveId(id)).filter((id: string | undefined): id is string => id != null)
          )
          const semanticIds = new Set(idsToDelete)
          const remaining = api.getSceneElements().filter((e: any) => {
            if (excalidrawIds.has(e.id)) return false
            if (arrowReferencesDeletedElements(e, semanticIds, excalidrawIds)) return false
            return true
          })
          api.updateScene({ elements: remaining })
          unregisterElements(idsToDelete)
        }
      } else {
        pendingReal.push(el)
      }
    }
    flushPending()
    streamedCountRef.current.set(callId, alreadyStreamed + newOnes.length)
  }, [excalidrawApiRef])

  const onArgCallDone = useCallback((callId: string) => {
    streamedCountRef.current.delete(callId)
  }, [])

  return useRealtimeSessionCore({
    getAudioStream,
    mode,
    onTrace,
    toolDefinitions: TOOL_DEFINITIONS,
    systemPrompt: SYSTEM_PROMPT,
    executeTool: executeToolFn,
    onArgDelta,
    onArgCallDone,
  })
}
