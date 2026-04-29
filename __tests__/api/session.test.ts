import { describe, it, expect, vi, beforeEach } from 'vitest'

// Must reset module cache between tests since route reads env vars at call time
beforeEach(() => {
  vi.resetModules()
  vi.resetAllMocks()
  process.env.OPENAI_API_KEY = 'test-key-123'
})

describe('POST /api/session', () => {
  it('calls OpenAI sessions endpoint with correct headers and returns token', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ client_secret: { value: 'ek_tok_abc123' } }),
    } as Response)

    const { POST } = await import('../../app/api/session/route')
    const response = await POST()
    const data = await response.json()

    expect(global.fetch).toHaveBeenCalledWith(
      'https://api.openai.com/v1/realtime/sessions',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer test-key-123',
          'Content-Type': 'application/json',
        }),
        body: expect.stringContaining('gpt-realtime-1.5'),
      })
    )
    expect(data).toEqual({ token: 'ek_tok_abc123' })
  })

  it('returns error JSON with OpenAI status when OpenAI request fails', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
    } as Response)

    const { POST } = await import('../../app/api/session/route')
    const response = await POST()

    expect(response.status).toBe(503)
    const data = await response.json()
    expect(data).toHaveProperty('error')
  })

  it('returns 500 when OPENAI_API_KEY is not set', async () => {
    delete process.env.OPENAI_API_KEY
    const { POST } = await import('../../app/api/session/route')
    const response = await POST()
    expect(response.status).toBe(500)
    const data = await response.json()
    expect(data).toHaveProperty('error')
  })

  it('returns 502 when OpenAI response is missing client_secret', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({}),
    } as Response)
    const { POST } = await import('../../app/api/session/route')
    const response = await POST()
    expect(response.status).toBe(502)
    const data = await response.json()
    expect(data).toHaveProperty('error')
  })

  it('returns 503 when fetch throws (network error)', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('DNS failure'))
    const { POST } = await import('../../app/api/session/route')
    const response = await POST()
    expect(response.status).toBe(503)
    const data = await response.json()
    expect(data).toHaveProperty('error')
  })
})
