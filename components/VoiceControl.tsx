'use client'

import { useEffect, useCallback } from 'react'
import type { SessionStatus } from '@/hooks/useRealtimeSession'

interface VoiceControlProps {
  status: SessionStatus
  mode: 'ptt' | 'vad'
  onModeChange: (mode: 'ptt' | 'vad') => void
  onConnect: () => void
  onDisconnect: () => void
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
  onDisconnect,
  onStartListening,
  onStopListening,
  onReconnect,
}: VoiceControlProps) {
  // Backtick PTT — avoids conflict with Excalidraw's spacebar pan
  useEffect(() => {
    if (mode !== 'ptt') return
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Backquote' && !e.repeat) {
        e.preventDefault()
        onStartListening()
      }
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Backquote') onStopListening()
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

        {/* Stop button — visible whenever a session is active */}
        {(status === 'listening' || status === 'thinking' || status === 'speaking' || status === 'connecting') && (
          <>
            <div className="w-px h-5 bg-gray-200" />
            <button
              onClick={onDisconnect}
              className="flex items-center gap-1 px-2 py-1 rounded-full text-xs text-red-500 hover:bg-red-50 hover:text-red-700 transition-colors font-medium"
              title="Stop session"
            >
              <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24">
                <rect x="6" y="6" width="12" height="12" rx="1" />
              </svg>
              Stop
            </button>
          </>
        )}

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
          Hold <kbd className="bg-gray-100 px-1 rounded border border-gray-300">`</kbd> to speak
        </p>
      )}
    </div>
  )
}
