'use client'

import { useCallback, useRef, useState } from 'react'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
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
  }, [excalidrawApiRef, mode, sendEvent])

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
