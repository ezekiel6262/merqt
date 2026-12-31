import { isMerqtPhoto } from '@/lib/photos'

export const PHOTO_NOT_CHECKED = 'We could not open one of the photos to check it.'

type Part = { inlineData: { mimeType: string; data: string } }

// Loads photos for the AI to look at. Null means at least one could not be
// opened, so whatever it belongs to has not been fully checked.
export async function loadPhotos(urls: string[]): Promise<Part[] | null> {
  const parts = await Promise.all(urls.map(loadPhoto))
  return parts.every((part): part is Part => part !== null) ? parts : null
}

async function loadPhoto(url: string): Promise<Part | null> {
  // An animation is more than one picture, and the AI would only see the first.
  if (!isMerqtPhoto(url) || /\.gif$/i.test(url)) return null
  // Phone photos can be too big to send, or in a format the AI can't open.
  const smaller = url.replace('/image/upload/', '/image/upload/c_limit,w_1280,h_1280,q_auto,f_jpg/')
  for (const address of [smaller, url]) {
    try {
      const res = await fetch(address, { signal: AbortSignal.timeout(6_000) })
      const mimeType = res.headers.get('content-type') ?? ''
      if (res.ok && mimeType.startsWith('image/')) {
        return { inlineData: { mimeType, data: Buffer.from(await res.arrayBuffer()).toString('base64') } }
      }
    } catch {
      // dropped or too slow - worth one more go
    }
  }
  return null
}
