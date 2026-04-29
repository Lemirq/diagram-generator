'use client'

import '@excalidraw/excalidraw/index.css'

import dynamic from 'next/dynamic'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'

const Excalidraw = dynamic(
  () => import('@excalidraw/excalidraw').then(mod => mod.Excalidraw),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full flex items-center justify-center bg-white text-gray-400 text-sm">
        Loading canvas...
      </div>
    ),
  }
)

interface DiagramCanvasProps {
  onApiReady: (api: ExcalidrawImperativeAPI) => void
}

export function DiagramCanvas({ onApiReady }: DiagramCanvasProps) {
  return (
    <div className="w-screen h-screen">
      <Excalidraw
        excalidrawAPI={onApiReady}
        theme="light"
        UIOptions={{
          canvasActions: {
            saveToActiveFile: false,
            loadScene: false,
            export: false,
          },
        }}
      />
    </div>
  )
}
