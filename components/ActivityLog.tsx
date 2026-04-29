'use client'

import { useEffect, useRef, useState } from 'react'

export interface TraceEvent {
  id: string
  ts: number
  type: 'tool_call' | 'tool_result' | 'text' | 'status' | 'search' | 'error'
  title: string
  detail?: string
}

interface ActivityLogProps {
  events: TraceEvent[]
}

const TYPE_META: Record<TraceEvent['type'], { icon: string; color: string; bg: string }> = {
  tool_call:   { icon: '⚙️', color: 'text-violet-300', bg: 'bg-violet-500/10' },
  tool_result: { icon: '✓',  color: 'text-emerald-300', bg: 'bg-emerald-500/10' },
  text:        { icon: '💬', color: 'text-blue-300',    bg: 'bg-blue-500/10' },
  status:      { icon: '◉',  color: 'text-gray-400',    bg: 'bg-gray-500/10' },
  search:      { icon: '🔍', color: 'text-amber-300',   bg: 'bg-amber-500/10' },
  error:       { icon: '✗',  color: 'text-red-400',     bg: 'bg-red-500/10' },
}

function formatTime(ts: number) {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

export function ActivityLog({ events }: ActivityLogProps) {
  const [collapsed, setCollapsed] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)

  // Auto-scroll to bottom on new events
  useEffect(() => {
    if (!collapsed) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [events, collapsed])

  return (
    <div
      className="fixed bottom-24 right-4 z-50 flex flex-col"
      style={{ width: 320 }}
    >
      {/* Header */}
      <button
        onClick={() => setCollapsed(c => !c)}
        className="flex items-center justify-between px-3 py-2 rounded-t-xl bg-gray-900/95 backdrop-blur border border-gray-700/60 border-b-0 text-xs text-gray-300 hover:text-white transition-colors select-none"
      >
        <span className="flex items-center gap-2 font-medium">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          Activity
          {events.length > 0 && (
            <span className="bg-gray-700 text-gray-400 rounded-full px-1.5 py-0.5 text-[10px]">
              {events.length}
            </span>
          )}
        </span>
        <svg
          className={`w-3.5 h-3.5 transition-transform ${collapsed ? 'rotate-180' : ''}`}
          fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {/* Body */}
      {!collapsed && (
        <div
          className="bg-gray-900/95 backdrop-blur border border-gray-700/60 rounded-b-xl overflow-y-auto flex flex-col gap-0.5 p-2"
          style={{ maxHeight: 340 }}
        >
          {events.length === 0 && (
            <p className="text-center text-gray-600 text-xs py-6">
              No activity yet
            </p>
          )}
          {events.map(ev => {
            const meta = TYPE_META[ev.type]
            return (
              <div
                key={ev.id}
                className={`rounded-lg px-2.5 py-2 ${meta.bg} flex flex-col gap-0.5`}
              >
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px]">{meta.icon}</span>
                  <span className={`text-[11px] font-semibold truncate flex-1 ${meta.color}`}>
                    {ev.title}
                  </span>
                  <span className="text-[9px] text-gray-600 shrink-0">
                    {formatTime(ev.ts)}
                  </span>
                </div>
                {ev.detail && (
                  <p className="text-[10px] text-gray-400 leading-relaxed pl-5 line-clamp-3 break-words">
                    {ev.detail}
                  </p>
                )}
              </div>
            )
          })}
          <div ref={bottomRef} />
        </div>
      )}
    </div>
  )
}
