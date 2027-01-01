import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { placeNameMatches } from '@/lib/placeMatch'
import { inCountry, MAX_ADDRESS } from '@/lib/businessLocation'
import { countryName } from '@/lib/countries'

// Saves where a business is. Done here because a matching Google Maps listing
// earns a badge, so it has to be looked up, not taken on trust.
export async function POST(req: Request) {
  const { userId } = auth()
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json().catch(() => null)
  const address = typeof body?.address === 'string' ? body.address.replace(/\s+/g, ' ').trim() : ''
  const { sellerId, placeId, lat, lng } = body ?? {}
  if (typeof sellerId !== 'string' || address.length > MAX_ADDRESS) {
    return NextResponse.json({ error: 'Check the address and try again' }, { status: 400 })
  }

  const admin = createAdminClient()
  const { data: seller } = await admin
    .from('sellers').select('id, business_name, country, user:users!inner(clerk_id)')
    .eq('id', sellerId).eq('user.clerk_id', userId).maybeSingle()
  if (!seller) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (lat != null && !inCountry(seller.country, lat, lng)) {
    return NextResponse.json({ error: `That pin is outside ${countryName(seller.country)}` }, { status: 400 })
  }

  const values: Record<string, unknown> = {
    address: address || null,
    latitude: lat ?? null,
    longitude: lat != null ? lng : null,
    google_place_id: null,
    hours: null,
  }

  let onGoogle = false
  if (placeId != null) {
    if (typeof placeId !== 'string' || !/^[\w-]{10,300}$/.test(placeId)) {
      return NextResponse.json({ error: 'Pick the place again' }, { status: 400 })
    }
    try {
      const res = await fetch(`https://places.googleapis.com/v1/places/${placeId}`, {
        signal: AbortSignal.timeout(8000),
        headers: {
          'X-Goog-Api-Key': process.env.GOOGLE_PLACES_API_KEY!,
          'X-Goog-FieldMask': 'id,displayName,formattedAddress,location,regularOpeningHours',
        },
      })
      if (!res.ok) throw new Error(`Place details ${res.status}`)
      const place = await res.json()
      if (!inCountry(seller.country, place.location?.latitude, place.location?.longitude)) throw new Error('Place has no usable location')
      values.latitude = place.location.latitude
      values.longitude = place.location.longitude
      values.address = address || (place.formattedAddress ?? '').slice(0, MAX_ADDRESS) || null
      // The place may just be the building or street the business is on.
      onGoogle = placeNameMatches(seller.business_name, place.displayName?.text ?? '')
      if (onGoogle) {
        values.google_place_id = place.id
        values.hours = place.regularOpeningHours?.weekdayDescriptions ?? null
      }
    } catch (err) {
      console.error('Place lookup failed:', err instanceof Error ? err.message : 'unknown')
      return NextResponse.json({ error: 'Google Maps did not answer. Try again.' }, { status: 502 })
    }
  }

  const { error } = await admin.from('sellers').update(values).eq('id', seller.id)
  if (error) return NextResponse.json({ error: 'Could not save. Try again.' }, { status: 500 })
  return NextResponse.json({ ok: true, onGoogle })
}
