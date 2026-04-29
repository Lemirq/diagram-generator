import { NextResponse } from 'next/server'

export async function POST() {
  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json(
      { error: 'Server misconfiguration: OPENAI_API_KEY is not set' },
      { status: 500 }
    )
  }

  try {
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
    const token = data?.client_secret?.value
    if (typeof token !== 'string') {
      return NextResponse.json({ error: 'Unexpected response from OpenAI' }, { status: 502 })
    }
    return NextResponse.json({ token })
  } catch {
    return NextResponse.json({ error: 'Failed to reach OpenAI' }, { status: 503 })
  }
}
