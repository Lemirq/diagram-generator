import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Voice Diagram Generator',
  description: 'Speak to build Excalidraw diagrams in real time',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="overflow-hidden bg-white">{children}</body>
    </html>
  )
}
