export async function exaSearch(args: { query: string }): Promise<string> {
  const res = await fetch('/api/exa-search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: args.query }),
  })

  if (!res.ok) {
    return `Exa search failed: ${await res.text()}`
  }

  const { results, error } = await res.json()
  if (error) return `Exa search error: ${error}`

  if (!results?.length) return 'No results found.'

  return results
    .map((r: { title?: string; url?: string; snippet?: string }, i: number) =>
      `[${i + 1}] ${r.title ?? 'Untitled'}\n${r.url}\n${r.snippet ?? ''}`.trim()
    )
    .join('\n\n')
}
