'use client'

import { useCallback, useRef, useState } from 'react'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import { executeTool, TOOL_DEFINITIONS, type ToolName } from '@/lib/tools/index'
import { SYSTEM_PROMPT } from '@/lib/system-prompt'
import type { TraceEvent } from '@/components/ActivityLog'
import { buildSceneElements, applyCamera, isRegistered, resolveId, unregisterElements, arrowReferencesDeletedElements, focusOnElements, type ElementSkeleton } from '@/lib/excalidraw-helpers'

export type SessionStatus = 'idle' | 'connecting' | 'listening' | 'thinking' | 'speaking' | 'error'

interface UseRealtimeSessionOptions {
  excalidrawApiRef: React.MutableRefObject<ExcalidrawImperativeAPI | null>
  mode: 'ptt' | 'vad'
  onTrace?: (event: TraceEvent) => void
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
  onTrace,
}: UseRealtimeSessionOptions): UseRealtimeSessionReturn {
  const [status, setStatus] = useState<SessionStatus>('idle')

  const pcRef = useRef<RTCPeerConnection | null>(null)
  const dcRef = useRef<RTCDataChannel | null>(null)
  const audioStreamRef = useRef<MediaStream | null>(null)
  const reconnectAttemptsRef = useRef(0)
  const activeResponseRef = useRef(false) // tracks if AI is mid-response
  // Accumulate function_call_arguments.delta chunks per call_id.
  // The .done event's `arguments` field can be truncated for large payloads.
  const argBufferRef = useRef<Map<string, string>>(new Map())
  // Track function call names by call_id (set via response.output_item.added)
  const callNameRef = useRef<Map<string, string>>(new Map())
  // Track how many elements were already streamed per call_id (to avoid re-adding)
  const streamedCountRef = useRef<Map<string, number>>(new Map())
  // Keep onTrace in a ref so it doesn't need to be in dependency arrays
  const onTraceRef = useRef(onTrace)
  onTraceRef.current = onTrace

  const emit = useCallback((ev: Omit<TraceEvent, 'id' | 'ts'>) => {
    onTraceRef.current?.({
      ...ev,
      id: crypto.randomUUID(),
      ts: Date.now(),
    })
  }, [])

  /** Parse as many complete elements as possible from a partial JSON string.
   *  Handles both `{"elements":[...]}` and bare `[...]` formats. */
  const parsePartialElements = useCallback((str: string): ElementSkeleton[] => {
    try {
      const parsed = JSON.parse(str)
      return Array.isArray(parsed) ? parsed : (parsed?.elements ?? [])
    } catch { /* partial */ }
    // Find the array start
    const arrStart = str.indexOf('[')
    if (arrStart < 0) return []
    const sub = str.slice(arrStart)
    const lastBrace = sub.lastIndexOf('}')
    if (lastBrace < 0) return []
    try {
      return JSON.parse(sub.slice(0, lastBrace + 1) + ']')
    } catch {}
    return []
  }, [])

  const sendEvent = useCallback((event: unknown) => {
    if (dcRef.current?.readyState === 'open') {
      dcRef.current.send(JSON.stringify(event))
    }
  }, [])

  const requestFollowupResponse = useCallback(() => {
    sendEvent({ type: 'response.create' })
  }, [sendEvent])

  const handleServerEvent = useCallback(async (event: Record<string, unknown>) => {
    switch (event.type) {
      case 'session.created':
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
        emit({ type: 'status', title: 'Session ready' })
        break

      case 'input_audio_buffer.speech_started':
        setStatus('listening')
        break

      case 'conversation.item.input_audio_transcription.completed': {
        const transcript = (event as { transcript?: string }).transcript
        if (transcript) {
          emit({ type: 'text', title: 'You said', detail: transcript })
        }
        break
      }

      case 'conversation.item.input_audio_transcription.failed': {
        emit({ type: 'error', title: 'Transcription failed' })
        break
      }

      case 'response.created':
        setStatus('thinking')
        activeResponseRef.current = true
        break

      case 'response.done':
        activeResponseRef.current = false
        break

      case 'response.audio_transcript.delta': {
        // We just want the final transcript, not every delta character
        break
      }

      case 'response.audio_transcript.done': {
        const transcript = (event as { transcript?: string }).transcript
        if (transcript) {
          emit({ type: 'text', title: 'AI said', detail: transcript })
        }
        break
      }

      case 'response.audio.delta':
        setStatus('speaking')
        break

      case 'response.audio.done':
        setStatus('listening')
        break

      case 'response.output_item.added': {
        // Register function call name so delta handler knows which tool is streaming
        const item = (event as any).item
        if (item?.type === 'function_call' && item.call_id && item.name) {
          callNameRef.current.set(item.call_id, item.name)
        }
        break
      }

      case 'response.function_call_arguments.delta': {
        // Accumulate chunks — the .done event's `arguments` may be truncated
        const { call_id: deltaCallId, delta } = event as { call_id: string; delta: string }
        if (!deltaCallId || !delta) break

        const prev = argBufferRef.current.get(deltaCallId) ?? ''
        const next = prev + delta
        argBufferRef.current.set(deltaCallId, next)

        // Stream partial elements to canvas for create_elements calls
        const api = excalidrawApiRef.current
        if (api && callNameRef.current.get(deltaCallId) === 'create_elements') {
          const partial = parsePartialElements(next)
          // Drop the last element (likely incomplete) — MCP pattern
          const safe = partial.length > 1 ? partial.slice(0, -1) : []
          const alreadyStreamed = streamedCountRef.current.get(deltaCallId) ?? 0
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
          streamedCountRef.current.set(deltaCallId, alreadyStreamed + newOnes.length)
        }
        break
      }

      case 'response.function_call_arguments.done': {
        const api = excalidrawApiRef.current
        if (!api) break
        const { call_id, name, arguments: argsFromEvent } = event as {
          call_id: string; name: string; arguments: string
        }

        // Prefer our accumulated buffer — the event field can be truncated
        // for large payloads (e.g. create_elements with 20+ shapes).
        const accumulated = argBufferRef.current.get(call_id) ?? ''
        argBufferRef.current.delete(call_id)
        callNameRef.current.delete(call_id)
        streamedCountRef.current.delete(call_id)
        const argsStr = accumulated.length >= (argsFromEvent?.length ?? 0)
          ? accumulated
          : (argsFromEvent ?? accumulated)

        let args: unknown
        try {
          args = JSON.parse(argsStr)
        } catch (err) {
          emit({
            type: 'error',
            title: 'JSON parse failed',
            detail: `${name}: ${(err as Error).message} (payload ${argsStr.length} chars)`,
          })
          // Send error back so the model can retry with a smaller batch
          sendEvent({
            type: 'conversation.item.create',
            item: {
              type: 'function_call_output',
              call_id,
              output: `Error: arguments JSON was malformed — ${(err as Error).message}. Please retry with a smaller batch; split large create_elements calls into two smaller ones if needed.`,
            },
          })
          requestFollowupResponse()
          break
        }

        const isSearch = name === 'exa_search'
        const argPreview = isSearch
          ? `"${(args as { query?: string }).query ?? ''}"`
          : name === 'create_elements'
            ? (() => {
                const elements = (args as { elements?: ElementSkeleton[] }).elements ?? []
                const realCount = elements.filter(el => el.type !== 'cameraUpdate' && el.type !== 'delete').length
                const cameraCount = elements.filter(el => el.type === 'cameraUpdate').length
                const deleteCount = elements.filter(el => el.type === 'delete').length
                return `${realCount} real, ${cameraCount} camera, ${deleteCount} delete`
              })()
            : name === 'update_elements'
              ? `${(args as { updates?: unknown[] }).updates?.length ?? 0} update(s)`
              : name === 'delete_elements'
                ? `${(args as { ids?: unknown[] }).ids?.length ?? 0} delete(s)`
                : Object.keys(args as Record<string, unknown>).join(', ')
        emit({
          type: isSearch ? 'search' : 'tool_call',
          title: name.replace(/_/g, ' '),
          detail: argPreview,
        })
        
        try {
          const result = await executeTool(name as ToolName, args, api, emit)
          emit({
            type: 'tool_result',
            title: `${name.replace(/_/g, ' ')} done`,
            detail: result.length > 120 ? result.slice(0, 120) + '…' : result,
          })

          sendEvent({
            type: 'conversation.item.create',
            item: {
              type: 'function_call_output',
              call_id,
              output: result,
            },
          })
          requestFollowupResponse()
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err)
          console.error(`Tool execution error for ${name}:`, err)
          emit({ type: 'error', title: `${name} failed`, detail: msg })
          sendEvent({
            type: 'conversation.item.create',
            item: {
              type: 'function_call_output',
              call_id,
              output: `Error executing tool: ${msg}`,
            },
          })
          requestFollowupResponse()
        }
        break
      }

      case 'error': {
        const errCode = (event.error as Record<string, unknown>)?.code
        // Ignore active-response race: this happens when PTT fires mid-response
        if (errCode === 'conversation_already_has_active_response') {
          console.warn('PTT fired while response in progress — ignoring')
          break
        }
        console.error('OpenAI Realtime error:', event)
        setStatus('error')
        break
      }
    }
  }, [excalidrawApiRef, mode, requestFollowupResponse, sendEvent])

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
    // Don't request a new response if one is already running
    if (!activeResponseRef.current) {
      sendEvent({ type: 'response.create' })
    }
  }, [mode, sendEvent])

  return { status, connect, disconnect, startListening, stopListening }
}
