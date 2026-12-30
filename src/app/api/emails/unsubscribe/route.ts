import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { EMAIL_TOPICS } from '@/lib/emailAlerts'

const UUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/i

// POST only, so a mail app that opens links to scan them turns nothing off.
// Mail apps with their own unsubscribe button call this directly.
export async function POST(req: Request) {
  const params = new URL(req.url).searchParams
  const token = params.get('t') ?? ''
  const topic = EMAIL_TOPICS.find((t) => t === params.get('topic'))
  if (!UUID.test(token) || !topic) return NextResponse.json({ error: 'This link is not valid' }, { status: 400 })

  const { data, error } = await createAdminClient()
    .from('email_preferences').update({ [topic]: false }).eq('unsubscribe_token', token).select('user_id')
  if (error) return NextResponse.json({ error: 'Something went wrong. Try again.' }, { status: 500 })
  if (!data?.length) return NextResponse.json({ error: 'This link is not valid' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
