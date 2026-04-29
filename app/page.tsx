'use client'

import { useRef, useState, useCallback, useEffect } from 'react'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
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
