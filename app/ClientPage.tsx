'use client'

import { useRef, useState, useCallback, useEffect } from 'react'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import type { Editor } from '@tldraw/tldraw'
import { DiagramCanvas } from '@/components/DiagramCanvas'
import { TldrawCanvas } from '@/components/TldrawCanvas'
import { VoiceControl } from '@/components/VoiceControl'
import { Toolbar } from '@/components/Toolbar'
import { ActivityLog, type TraceEvent } from '@/components/ActivityLog'
import { useRealtimeSession } from '@/hooks/useRealtimeSession'
import { useTldrawRealtimeSession } from '@/hooks/useTldrawRealtimeSession'
import { clearCanvas } from '@/lib/tools/clear-canvas'
import { clearCanvas as clearTldrawCanvas } from '@/lib/tldraw-tools/clear-canvas'

export default function Home() {
  // ── Excalidraw canvas ──────────────────────────────────────────────
  const [excalidrawApi, setExcalidrawApi] = useState<ExcalidrawImperativeAPI | null>(null)
  const excalidrawApiRef = useRef<ExcalidrawImperativeAPI | null>(null)

  const handleExcalidrawApiReady = useCallback((api: ExcalidrawImperativeAPI) => {
    excalidrawApiRef.current = api
    setExcalidrawApi(api)
  }, [])

  // ── TL Draw canvas ─────────────────────────────────────────────────
  const tldrawEditorRef = useRef<Editor | null>(null)
  const handleTldrawEditorReady = useCallback((editor: Editor) => {
    tldrawEditorRef.current = editor
  }, [])

  // ── Mode ───────────────────────────────────────────────────────────
  const [mode, setMode] = useState<'ptt' | 'vad'>('ptt')

  useEffect(() => {
    const saved = localStorage.getItem('voice-diagram-mode')
    if (saved === 'ptt' || saved === 'vad') setMode(saved)
  }, [])

  const handleModeChange = useCallback((newMode: 'ptt' | 'vad') => {
    setMode(newMode)
    localStorage.setItem('voice-diagram-mode', newMode)
  }, [])

  // ── Shared audio stream ────────────────────────────────────────────
  const sharedStreamRef = useRef<MediaStream | null>(null)
  const getSharedAudioStream = useCallback(async (): Promise<MediaStream> => {
    if (!sharedStreamRef.current) {
      sharedStreamRef.current = await navigator.mediaDevices.getUserMedia({ audio: true })
    }
    return sharedStreamRef.current
  }, [])

  // ── Activity logs (separate per canvas) ───────────────────────────
  const [excalidrawEvents, setExcalidrawEvents] = useState<TraceEvent[]>([])
  const [tldrawEvents, setTldrawEvents] = useState<TraceEvent[]>([])

  const handleExcalidrawTrace = useCallback((ev: TraceEvent) => {
    setExcalidrawEvents(prev => [...prev.slice(-49), ev])
  }, [])

  const handleTldrawTrace = useCallback((ev: TraceEvent) => {
    setTldrawEvents(prev => [...prev.slice(-49), ev])
  }, [])

  // ── Sessions ───────────────────────────────────────────────────────
  const excalidrawSession = useRealtimeSession({
    excalidrawApiRef,
    mode,
    onTrace: handleExcalidrawTrace,
    getAudioStream: getSharedAudioStream,
  })

  const tldrawSession = useTldrawRealtimeSession({
    tldrawEditorRef,
    mode,
    onTrace: handleTldrawTrace,
    getAudioStream: getSharedAudioStream,
  })

  // ── Combined controls (both sessions simultaneously) ───────────────
  const connect = useCallback(() => {
    excalidrawSession.connect()
    tldrawSession.connect()
  }, [excalidrawSession, tldrawSession])

  const disconnect = useCallback(() => {
    excalidrawSession.disconnect()
    tldrawSession.disconnect()
    // Stop the shared audio tracks once both sessions are down
    sharedStreamRef.current?.getTracks().forEach(t => t.stop())
    sharedStreamRef.current = null
  }, [excalidrawSession, tldrawSession])

  const startListening = useCallback(() => {
    excalidrawSession.startListening()
    tldrawSession.startListening()
  }, [excalidrawSession, tldrawSession])

  const stopListening = useCallback(() => {
    excalidrawSession.stopListening()
    tldrawSession.stopListening()
  }, [excalidrawSession, tldrawSession])

  // Combined status: prefer the "more active" state across both sessions
  const combinedStatus = deriveStatus(excalidrawSession.status, tldrawSession.status)

  // ── Clear handlers ─────────────────────────────────────────────────
  const handleClearExcalidraw = useCallback(async () => {
    if (excalidrawApiRef.current) {
      await clearCanvas({} as any, excalidrawApiRef.current)
    }
  }, [])

  const handleClearTldraw = useCallback(async () => {
    if (tldrawEditorRef.current) {
      await clearTldrawCanvas({}, tldrawEditorRef.current)
    }
  }, [])

  return (
    <main className="w-screen h-screen overflow-hidden flex flex-col">
      {/* Split canvas area */}
      <div className="flex flex-1 overflow-hidden">
        {/* Excalidraw pane */}
        <div className="relative flex-1 flex flex-col border-r border-gray-200">
          <div className="flex items-center justify-between px-3 py-1.5 bg-gray-50 border-b border-gray-200 text-xs font-medium text-gray-500 select-none">
            <span>Excalidraw</span>
            <StatusPill status={excalidrawSession.status} />
          </div>
          <div className="flex-1 overflow-hidden">
            <DiagramCanvas onApiReady={handleExcalidrawApiReady} />
          </div>
          {/* Excalidraw toolbar + log */}
          <div className="absolute bottom-4 left-4 z-20">
            <Toolbar excalidrawApi={excalidrawApi} onClear={handleClearExcalidraw} />
          </div>
          <div className="absolute bottom-4 right-4 z-20">
            <ActivityLog events={excalidrawEvents} />
          </div>
        </div>

        {/* TL Draw pane */}
        <div className="relative flex-1 flex flex-col">
          <div className="flex items-center justify-between px-3 py-1.5 bg-gray-50 border-b border-gray-200 text-xs font-medium text-gray-500 select-none">
            <span>tldraw</span>
            <StatusPill status={tldrawSession.status} />
          </div>
          <div className="flex-1 overflow-hidden">
            <TldrawCanvas onEditorReady={handleTldrawEditorReady} />
          </div>
          {/* TL Draw clear button + log */}
          <div className="absolute bottom-4 left-4 z-20">
            <button
              onClick={handleClearTldraw}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-white/90 backdrop-blur-sm border border-gray-200 rounded-lg shadow text-gray-600 hover:bg-gray-50 hover:text-gray-900 transition-colors"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
              Clear
            </button>
          </div>
          <div className="absolute bottom-4 right-4 z-20">
            <ActivityLog events={tldrawEvents} />
          </div>
        </div>
      </div>

      {/* Unified voice control at the bottom */}
      <VoiceControl
        status={combinedStatus}
        excalidrawStatus={excalidrawSession.status}
        tldrawStatus={tldrawSession.status}
        mode={mode}
        onModeChange={handleModeChange}
        onConnect={connect}
        onDisconnect={disconnect}
        onStartListening={startListening}
        onStopListening={stopListening}
        onReconnect={connect}
      />
    </main>
  )
}

// Derive a single representative status from two session statuses.
// Priority: error > thinking > speaking > connecting > listening > idle
function deriveStatus(a: string, b: string): string {
  const priority = ['error', 'thinking', 'speaking', 'connecting', 'listening', 'idle']
  const ai = priority.indexOf(a)
  const bi = priority.indexOf(b)
  return priority[Math.min(ai, bi)] ?? 'idle'
}

function StatusPill({ status }: { status: string }) {
  const color = {
    idle: 'bg-gray-100 text-gray-400',
    connecting: 'bg-amber-100 text-amber-600 animate-pulse',
    listening: 'bg-green-100 text-green-600',
    thinking: 'bg-amber-100 text-amber-600',
    speaking: 'bg-blue-100 text-blue-600',
    error: 'bg-red-100 text-red-600',
  }[status] ?? 'bg-gray-100 text-gray-400'

  return (
    <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${color}`}>
      {status}
    </span>
  )
}
