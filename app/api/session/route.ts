import { NextResponse } from 'next/server'

export async function POST() {
  const response = await fetch('https://api.openai.com/v1/realtime/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'gpt-realtime-1.5',
      voice: 'alloy',
    }),
  })

  if (!response.ok) {
    return NextResponse.json(
      { error: 'Failed to create OpenAI session' },
      { status: response.status }
    )
  }

  const data = await response.json()
  return NextResponse.json({ token: data.client_secret.value })
}
