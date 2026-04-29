'use client'

import dynamic from 'next/dynamic'
import type { Editor } from '@tldraw/tldraw'

const TldrawInner = dynamic(
  () => import('tldraw').then(mod => {
    function Inner({ onMount }: { onMount: (editor: Editor) => void }) {
      return (
        <mod.Tldraw
          onMount={onMount}
          hideUi={false}
        />
      )
    }
    return { default: Inner }
  }),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full flex items-center justify-center bg-white text-gray-400 text-sm">
        Loading canvas...
      </div>
    ),
  }
)

interface TldrawCanvasProps {
  onEditorReady: (editor: Editor) => void
}

export function TldrawCanvas({ onEditorReady }: TldrawCanvasProps) {
  return (
    <div className="w-full h-full">
      <TldrawInner onMount={onEditorReady} />
    </div>
  )
}
