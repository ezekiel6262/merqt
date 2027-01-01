import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { checkRateLimit } from '@/lib/agents/rateLimit'
import { inCountry } from '@/lib/businessLocation'
import { DEFAULT_COUNTRY, countryName, isCountry } from '@/lib/countries'

// Finds a business, street or landmark on Google Maps.
export async function POST(req: Request) {
  const { userId } = auth()
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json().catch(() => null)
  const query = typeof body?.query === 'string' ? body.query.trim().slice(0, 150) : ''
  const near = typeof body?.near === 'string' ? body.near.trim().slice(0, 100) : ''
  const country = isCountry(body?.country) ? body.country : DEFAULT_COUNTRY
  if (query.length < 3) return NextResponse.json({ error: 'Type at least 3 letters' }, { status: 400 })
  if (!(await checkRateLimit(`location:${userId}`))) {
    return NextResponse.json({ error: 'Too many searches. Try again in a few minutes.' }, { status: 429 })
  }

  try {
    const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': process.env.GOOGLE_PLACES_API_KEY!,
        'X-Goog-FieldMask': 'places.id,places.displayName,places.formattedAddress,places.location',
      },
      body: JSON.stringify({
        textQuery: [query, near, near.endsWith(countryName(country)) ? '' : countryName(country)].filter(Boolean).join(', '),
        regionCode: country, languageCode: 'en', pageSize: 6,
      }),
    })
    if (!res.ok) throw new Error(`Places search ${res.status}`)
    const data = await res.json()
    /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
    const results = (data.places ?? []).filter((p: any) => inCountry(country, p.location?.latitude, p.location?.longitude)).map((p: any) => ({
      placeId: p.id,
      name: p.displayName?.text ?? '',
      address: p.formattedAddress ?? '',
      lat: p.location.latitude,
      lng: p.location.longitude,
    }))
    return NextResponse.json({ results })
  } catch (err) {
    console.error('Location search failed:', err instanceof Error ? err.message : 'unknown')
    return NextResponse.json({ error: 'Google Maps did not answer. Try again.' }, { status: 502 })
  }
}
