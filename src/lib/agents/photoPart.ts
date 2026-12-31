// Loads a photo for the AI to look at. Links come from the browser, so only
// fetch from where Merqt uploads.
export async function photoPart(url: string): Promise<{ inlineData: { mimeType: string; data: string } } | null> {
  if (!url.startsWith('https://res.cloudinary.com/')) return null
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(6_000) })
      if (res.ok) {
        const data = Buffer.from(await res.arrayBuffer()).toString('base64')
        return { inlineData: { mimeType: res.headers.get('content-type') ?? 'image/jpeg', data } }
      }
      if (res.status < 500 && res.status !== 429) return null
    } catch {
      // dropped or too slow - worth one more go
    }
  }
  return null
}
