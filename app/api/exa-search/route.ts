import type { NextRequest } from 'next/server'

export async function POST(req: NextRequest) {
  const { query } = await req.json()

  if (!query) {
    return Response.json({ error: 'query is required' }, { status: 400 })
  }

  const apiKey = process.env.EXA_API_KEY
  if (!apiKey) {
    return Response.json({ error: 'EXA_API_KEY not configured' }, { status: 500 })
  }

  const res = await fetch('https://api.exa.ai/search', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
    },
    body: JSON.stringify({
      query,
      numResults: 5,
      useAutoprompt: true,
      contents: { text: { maxCharacters: 800 } },
    }),
  })

  if (!res.ok) {
    const err = await res.text()
    return Response.json({ error: err }, { status: res.status })
  }

  const data = await res.json()

  // Return condensed results to keep token count low
  const results = (data.results ?? []).map((r: {
    title?: string
    url?: string
    text?: string
    publishedDate?: string
  }) => ({
    title: r.title,
    url: r.url,
    snippet: r.text,
    date: r.publishedDate,
  }))

  return Response.json({ results })
}
