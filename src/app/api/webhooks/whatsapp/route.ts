/* eslint-disable @typescript-eslint/no-explicit-any */
import { createHmac, timingSafeEqual } from 'crypto'
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { findCode, sameNumber } from '@/lib/whatsappVerify'

export const dynamic = 'force-dynamic'

// Meta calls this once, when the address is added to the Meta app.
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams
  const token = process.env.WHATSAPP_VERIFY_TOKEN
  if (!token || params.get('hub.mode') !== 'subscribe' || params.get('hub.verify_token') !== token) {
    return new NextResponse('Forbidden', { status: 403 })
  }
  return new NextResponse(params.get('hub.challenge') ?? '', { headers: { 'Content-Type': 'text/plain' } })
}

function fromMeta(body: string, signature: string | null): boolean {
  const secret = process.env.WHATSAPP_APP_SECRET
  if (!secret || !signature) return false
  const expected = Buffer.from(`sha256=${createHmac('sha256', secret).update(body).digest('hex')}`)
  const given = Buffer.from(signature)
  return expected.length === given.length && timingSafeEqual(expected, given)
}

// Every message sent to Merqt's WhatsApp number. Only verification codes are
// used, and nothing is stored from the rest.
export async function POST(req: Request) {
  const body = await req.text()
  if (!fromMeta(body, req.headers.get('x-hub-signature-256'))) return new NextResponse('Forbidden', { status: 403 })

  let messages: any[] = []
  try {
    messages = (JSON.parse(body).entry ?? []).flatMap((e: any) => e.changes ?? []).flatMap((c: any) => c.value?.messages ?? [])
  } catch {
    return NextResponse.json({ ok: true })
  }

  const admin = createAdminClient()
  for (const message of messages) {
    const code = typeof message?.text?.body === 'string' ? findCode(message.text.body) : null
    if (!code) continue
    const { data: check, error } = await admin
      .from('whatsapp_checks').select('seller_id, number').eq('code', code).gt('expires_at', new Date().toISOString()).maybeSingle()
    // Meta sends it again after an error.
    if (error) return new NextResponse('Try again', { status: 500 })
    if (!check) continue

    // People who use a WhatsApp username can hide their number.
    const sender = typeof message.from === 'string' && /^\d+$/.test(message.from) ? message.from : null
    if (!sender || !sameNumber(sender, check.number)) {
      await admin.from('whatsapp_checks').update({ problem: sender ? 'different_number' : 'hidden_number' }).eq('code', code)
      continue
    }
    // Matching on the number too: it may have been changed since the check began.
    const { error: saveError } = await admin
      .from('sellers').update({ whatsapp_verified_at: new Date().toISOString() })
      .eq('id', check.seller_id).eq('whatsapp', `+${check.number}`)
    if (saveError) return new NextResponse('Try again', { status: 500 })
    await admin.from('whatsapp_checks').delete().eq('code', code)
  }
  return NextResponse.json({ ok: true })
}
