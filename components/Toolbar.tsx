'use client'

import { useRef, useCallback } from 'react'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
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
