import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { checkRateLimit } from '@/lib/agents/rateLimit'
import { fullNumber } from '@/lib/phone'
import { createAdminClient } from '@/lib/supabase/admin'
import { CHECK_MINUTES, MERQT_WHATSAPP, checkMessage, newCode } from '@/lib/whatsappVerify'

export const dynamic = 'force-dynamic'

async function ownBusiness(userId: string, sellerId: unknown) {
  if (typeof sellerId !== 'string') return null
  const { data } = await createAdminClient()
    .from('sellers').select('id, business_name, country, whatsapp, whatsapp_verified_at, user:users!inner(clerk_id)')
    .eq('id', sellerId).eq('user.clerk_id', userId).maybeSingle()
  return data
}

// Starts a check: gives the owner a message to send from their WhatsApp.
export async function POST(req: Request) {
  const { userId } = auth()
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!MERQT_WHATSAPP || !process.env.WHATSAPP_APP_SECRET) {
    return NextResponse.json({ error: 'Verifying numbers is not available yet' }, { status: 503 })
  }
  const body = await req.json().catch(() => null)
  const seller = await ownBusiness(userId, body?.sellerId)
  if (!seller) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (seller.whatsapp_verified_at) return NextResponse.json({ verified: true })
  if (!(await checkRateLimit(`whatsapp:${userId}`))) {
    return NextResponse.json({ error: 'Too many tries. Wait a few minutes and try again.' }, { status: 429 })
  }

  const number = fullNumber(seller.whatsapp, seller.country)
  if (!number) return NextResponse.json({ error: 'Add your WhatsApp number first' }, { status: 400 })

  const admin = createAdminClient()
  const code = newCode()
  // Saved with its country code, so what gets verified is exactly this number.
  const { error: saveError } = await admin.from('sellers').update({ whatsapp: `+${number}` }).eq('id', seller.id)
  const { error } = saveError ? { error: saveError } : await admin.from('whatsapp_checks').upsert({
    seller_id: seller.id, number, code, problem: null,
    expires_at: new Date(Date.now() + CHECK_MINUTES * 60_000).toISOString(),
  })
  if (error) {
    console.error('Could not start WhatsApp check:', error)
    return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 })
  }
  return NextResponse.json({ code, message: checkMessage(seller.business_name, code) })
}

// Whether the message has arrived yet.
export async function GET(req: Request) {
  const { userId } = auth()
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const seller = await ownBusiness(userId, new URL(req.url).searchParams.get('sellerId'))
  if (!seller) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { data: check } = await createAdminClient()
    .from('whatsapp_checks').select('problem, expires_at').eq('seller_id', seller.id).maybeSingle()
  return NextResponse.json({
    verified: !!seller.whatsapp_verified_at,
    problem: check?.problem ?? null,
    expired: !check || new Date(check.expires_at) < new Date(),
  })
}
