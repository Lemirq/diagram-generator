import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

// Mock everything that touches browser APIs
vi.mock('@/lib/tools/index', () => ({
  executeTool: vi.fn().mockResolvedValue('ok'),
  TOOL_DEFINITIONS: [],
}))
vi.mock('@/lib/system-prompt', () => ({ SYSTEM_PROMPT: 'test prompt' }))
vi.mock('@excalidraw/excalidraw', () => ({
  convertToExcalidrawElements: (x: unknown[]) => x,
}))

// Minimal RTCPeerConnection mock
class MockRTCPeerConnection {
  ontrack: ((e: any) => void) | null = null
  localDescription = { sdp: 'v=0...' }
  addTrack = vi.fn()
  createDataChannel = vi.fn(() => ({
    onopen: null as any,
    onmessage: null as any,
    send: vi.fn(),
    readyState: 'open',
  }))
  createOffer = vi.fn().mockResolvedValue({ sdp: 'v=0...' })
  setLocalDescription = vi.fn().mockResolvedValue(undefined)
  setRemoteDescription = vi.fn().mockResolvedValue(undefined)
  close = vi.fn()
}
global.RTCPeerConnection = MockRTCPeerConnection as any

const mockStream = { getTracks: () => [{ enabled: true, stop: vi.fn() }] }
global.navigator = {
  ...global.navigator,
  mediaDevices: { getUserMedia: vi.fn().mockResolvedValue(mockStream) } as any,
}

class MockAudio {
  autoplay = false
  srcObject = null
}
global.Audio = MockAudio as any

global.fetch = vi.fn()
  .mockResolvedValueOnce({ json: async () => ({ token: 'test-token' }) } as Response)  // /api/session
  .mockResolvedValueOnce({ text: async () => 'v=0\r\n' } as Response)                // OpenAI SDP

import { useRealtimeSession } from '../../hooks/useRealtimeSession'

describe('useRealtimeSession', () => {
  const mockApi = {
    getSceneElements: vi.fn(() => []),
    updateScene: vi.fn(),
  } as any
  // Use a ref so the hook reads .current at call time
  const mockApiRef = { current: mockApi }

  beforeEach(() => {
    vi.clearAllMocks()
    global.fetch = vi.fn()
      .mockResolvedValueOnce({ json: async () => ({ token: 'test-token' }) } as Response)
      .mockResolvedValueOnce({ text: async () => 'v=0\r\n' } as Response)
  })

  const getAudioStream = async () => mockStream as any as MediaStream

  it('starts with idle status', () => {
    const { result } = renderHook(() => useRealtimeSession({ excalidrawApiRef: mockApiRef, mode: 'ptt', getAudioStream }))
    expect(result.current.status).toBe('idle')
  })

  it('transitions to connecting when connect() is called', async () => {
    const { result } = renderHook(() => useRealtimeSession({ excalidrawApiRef: mockApiRef, mode: 'ptt', getAudioStream }))
    act(() => { result.current.connect() })
    expect(result.current.status).toBe('connecting')
  })

  it('exposes startListening and stopListening for PTT', () => {
    const { result } = renderHook(() => useRealtimeSession({ excalidrawApiRef: mockApiRef, mode: 'ptt', getAudioStream }))
    expect(typeof result.current.startListening).toBe('function')
    expect(typeof result.current.stopListening).toBe('function')
  })
})
