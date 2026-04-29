'use client'

import { useCallback, useRef, useState } from 'react'
import type { TraceEvent } from '@/components/ActivityLog'

export type SessionStatus = 'idle' | 'connecting' | 'listening' | 'thinking' | 'speaking' | 'error'

export interface UseRealtimeSessionCoreOptions {
  getAudioStream: () => Promise<MediaStream>
  mode: 'ptt' | 'vad'
  onTrace?: (event: TraceEvent) => void
  toolDefinitions: unknown[]
  systemPrompt: string
  executeTool: (name: string, args: unknown) => Promise<string>
  /** Called on every function_call_arguments.delta — for streaming to canvas */
  onArgDelta?: (callId: string, toolName: string, accumulated: string) => void
  /** Called when a function call completes — for cleanup */
  onArgCallDone?: (callId: string) => void
}

export interface UseRealtimeSessionCoreReturn {
  status: SessionStatus
  connect: () => void
  disconnect: () => void
  startListening: () => void
  stopListening: () => void
}

const MAX_RECONNECT_ATTEMPTS = 3

export function useRealtimeSessionCore({
  getAudioStream,
  mode,
  onTrace,
  toolDefinitions,
  systemPrompt,
  executeTool,
  onArgDelta,
  onArgCallDone,
}: UseRealtimeSessionCoreOptions): UseRealtimeSessionCoreReturn {
  const [status, setStatus] = useState<SessionStatus>('idle')

  const pcRef = useRef<RTCPeerConnection | null>(null)
  const dcRef = useRef<RTCDataChannel | null>(null)
  const audioStreamRef = useRef<MediaStream | null>(null)
  const reconnectAttemptsRef = useRef(0)
  const activeResponseRef = useRef(false)
  const argBufferRef = useRef<Map<string, string>>(new Map())
  const callNameRef = useRef<Map<string, string>>(new Map())
  const onTraceRef = useRef(onTrace)
  onTraceRef.current = onTrace

  const emit = useCallback((ev: Omit<TraceEvent, 'id' | 'ts'>) => {
    onTraceRef.current?.({ ...ev, id: crypto.randomUUID(), ts: Date.now() })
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
            instructions: systemPrompt,
            voice: 'alloy',
            turn_detection: mode === 'vad' ? { type: 'server_vad' } : null,
            tools: toolDefinitions,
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
        if (transcript) emit({ type: 'text', title: 'You said', detail: transcript })
        break
      }

      case 'conversation.item.input_audio_transcription.failed':
        emit({ type: 'error', title: 'Transcription failed' })
        break

      case 'response.created':
        setStatus('thinking')
        activeResponseRef.current = true
        break

      case 'response.done':
        activeResponseRef.current = false
        break

      case 'response.audio_transcript.done': {
        const transcript = (event as { transcript?: string }).transcript
        if (transcript) emit({ type: 'text', title: 'AI said', detail: transcript })
        break
      }

      case 'response.audio.delta':
        setStatus('speaking')
        break

      case 'response.audio.done':
        setStatus('listening')
        break

      case 'response.output_item.added': {
        const item = (event as any).item
        if (item?.type === 'function_call' && item.call_id && item.name) {
          callNameRef.current.set(item.call_id, item.name)
        }
        break
      }

      case 'response.function_call_arguments.delta': {
        const { call_id: deltaCallId, delta } = event as { call_id: string; delta: string }
        if (!deltaCallId || !delta) break

        const prev = argBufferRef.current.get(deltaCallId) ?? ''
        const next = prev + delta
        argBufferRef.current.set(deltaCallId, next)

        const toolName = callNameRef.current.get(deltaCallId)
        if (toolName && onArgDelta) {
          onArgDelta(deltaCallId, toolName, next)
        }
        break
      }

      case 'response.function_call_arguments.done': {
        const { call_id, name, arguments: argsFromEvent } = event as {
          call_id: string; name: string; arguments: string
        }

        const accumulated = argBufferRef.current.get(call_id) ?? ''
        argBufferRef.current.delete(call_id)
        callNameRef.current.delete(call_id)
        onArgCallDone?.(call_id)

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
          sendEvent({
            type: 'conversation.item.create',
            item: {
              type: 'function_call_output',
              call_id,
              output: `Error: arguments JSON was malformed — ${(err as Error).message}. Please retry with a smaller batch.`,
            },
          })
          requestFollowupResponse()
          break
        }

        const isSearch = name === 'exa_search'
        emit({
          type: isSearch ? 'search' : 'tool_call',
          title: name.replace(/_/g, ' '),
          detail: isSearch ? `"${(args as { query?: string }).query ?? ''}"` : '',
        })

        try {
          const result = await executeTool(name, args)
          emit({
            type: 'tool_result',
            title: `${name.replace(/_/g, ' ')} done`,
            detail: result.length > 120 ? result.slice(0, 120) + '…' : result,
          })
          sendEvent({
            type: 'conversation.item.create',
            item: { type: 'function_call_output', call_id, output: result },
          })
          requestFollowupResponse()
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err)
          emit({ type: 'error', title: `${name} failed`, detail: msg })
          sendEvent({
            type: 'conversation.item.create',
            item: { type: 'function_call_output', call_id, output: `Error: ${msg}` },
          })
          requestFollowupResponse()
        }
        break
      }

      case 'error': {
        const errCode = (event.error as Record<string, unknown>)?.code
        if (errCode === 'conversation_already_has_active_response') {
          console.warn('PTT fired while response in progress — ignoring')
          break
        }
        console.error('OpenAI Realtime error:', event)
        setStatus('error')
        break
      }
    }
  }, [mode, systemPrompt, toolDefinitions, executeTool, onArgDelta, onArgCallDone, sendEvent, requestFollowupResponse, emit])

  const connectInternal = useCallback(async () => {
    setStatus('connecting')
    try {
      const { token } = await fetch('/api/session', { method: 'POST' }).then(r => r.json())

      const pc = new RTCPeerConnection()
      pcRef.current = pc

      const stream = await getAudioStream()
      audioStreamRef.current = stream
      stream.getTracks().forEach(track => {
        if (mode === 'ptt') track.enabled = false
        pc.addTrack(track, stream)
      })

      const audioEl = new Audio()
      audioEl.autoplay = true
      pc.ontrack = (e) => { audioEl.srcObject = e.streams[0] }

      const dc = pc.createDataChannel('oai-events')
      dcRef.current = dc
      dc.onmessage = (e) => handleServerEvent(JSON.parse(e.data))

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
  }, [mode, getAudioStream, handleServerEvent])

  const handleDisconnect = useCallback(() => {
    if (reconnectAttemptsRef.current >= MAX_RECONNECT_ATTEMPTS) {
      setStatus('error')
      return
    }
    const delay = Math.pow(2, reconnectAttemptsRef.current) * 1000
    reconnectAttemptsRef.current += 1
    setTimeout(() => connectInternal(), delay)
  }, [connectInternal])

  const connect = useCallback(() => connectInternal(), [connectInternal])

  const disconnect = useCallback(() => {
    // Don't stop audio tracks — caller manages the shared stream lifecycle
    pcRef.current?.close()
    pcRef.current = null
    dcRef.current = null
    audioStreamRef.current = null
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
    if (!activeResponseRef.current) {
      sendEvent({ type: 'response.create' })
    }
  }, [mode, sendEvent])

  return { status, connect, disconnect, startListening, stopListening }
}
