import { NextResponse } from 'next/server'
import { inNigeria } from '@/lib/businessLocation'

// Proxied server-side so the Google Maps API key never reaches the client -
// same reasoning as the moderation agent proxying Cloudinary images for
// Gemini instead of handing out a client-side key. Public, no auth: it just
// renders a static map image for whatever lat/lng is passed in, and seller
// coordinates are already public data once the seller row itself is.
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const lat = Number(searchParams.get('lat'))
  const lng = Number(searchParams.get('lng'))
  if (!inNigeria(lat, lng)) return NextResponse.json({ error: 'A place in Nigeria is required' }, { status: 400 })

  const params = new URLSearchParams({
    center: `${lat},${lng}`,
    zoom: '16',
    size: '600x240',
    scale: '2',
    markers: `color:0x4338ca|${lat},${lng}`,
    key: process.env.GOOGLE_PLACES_API_KEY!,
  })

  const res = await fetch(`https://maps.googleapis.com/maps/api/staticmap?${params.toString()}`)
  if (!res.ok) {
    console.error('Static Maps API error', res.status, await res.text())
    return NextResponse.json({ error: 'Could not load map' }, { status: 502 })
  }

  const buffer = await res.arrayBuffer()
  return new NextResponse(buffer, {
    headers: {
      'Content-Type': res.headers.get('content-type') ?? 'image/png',
      'Cache-Control': 'public, max-age=86400',
    },
  })
}
