import { NextResponse } from 'next/server'
import { visitorCountry } from '@/lib/visitorCountry'

export const dynamic = 'force-dynamic'

// Which country a visitor seems to be in, to fill in the form for them.
export async function GET() {
  return NextResponse.json({ country: visitorCountry() }, { headers: { 'Cache-Control': 'private, no-store' } })
}
