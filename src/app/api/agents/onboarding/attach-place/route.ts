import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { placeNameMatches } from '@/lib/placeMatch'

// Links a new business to its Google Maps listing. Done here because the
// link earns a badge, so the listing has to be looked up, not taken on trust.
export async function POST(req: Request) {
  const { userId } = auth()
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { sellerId, placeId } = await req.json()
  if (!sellerId || typeof placeId !== 'string' || !/^[\w-]{10,300}$/.test(placeId)) {
    return NextResponse.json({ error: 'sellerId and placeId are required' }, { status: 400 })
  }

  const admin = createAdminClient()
  const { data: userRow } = await admin.from('users').select('id').eq('clerk_id', userId).single()
  if (!userRow) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { data: seller } = await admin
    .from('sellers').select('id, business_name').eq('id', sellerId).eq('user_id', userRow.id).single()
  if (!seller) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const placeRes = await fetch(`https://places.googleapis.com/v1/places/${placeId}`, {
    headers: {
      'X-Goog-Api-Key': process.env.GOOGLE_PLACES_API_KEY!,
      'X-Goog-FieldMask': 'id,displayName,location',
    },
  })
  if (!placeRes.ok) return NextResponse.json({ error: 'Could not fetch place details' }, { status: 502 })
  const place = await placeRes.json()

  if (!placeNameMatches(seller.business_name, place.displayName?.text ?? '')) {
    return NextResponse.json({ matched: false })
  }

  const { error } = await admin.from('sellers').update({
    google_place_id: place.id,
    latitude: place.location?.latitude ?? null,
    longitude: place.location?.longitude ?? null,
  }).eq('id', seller.id)
  if (error) return NextResponse.json({ error: 'Could not save' }, { status: 500 })

  return NextResponse.json({ matched: true })
}
