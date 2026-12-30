import { timingSafeEqual } from 'crypto'
import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { renderAlert, unsubscribeUrls, type EmailAlert } from '@/lib/emailAlerts'
import { verifiedEmail } from '@/lib/verifiedEmail'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const FROM = process.env.EMAIL_FROM || 'Merqt <alerts@mail.merqt.com>'

function matches(given: string, expected: string) {
  const a = Buffer.from(given)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

// Called once a minute by the database while alerts are waiting (see
// merqt-email-alerts-migration.sql).
export async function POST(req: Request) {
  const given = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? ''
  const admin = createAdminClient()
  const { data: row } = await admin.from('email_sender_secret').select('secret').single()
  if (!row?.secret || !matches(given, row.secret)) {
    return NextResponse.json({ error: 'Not allowed' }, { status: 401 })
  }

  const key = process.env.RESEND_API_KEY
  if (!key) return NextResponse.json({ error: 'Email is not set up' }, { status: 503 })

  const { data, error } = await admin.rpc('claim_email_alerts', { p_limit: 20 })
  if (error) return NextResponse.json({ error: 'Could not load alerts' }, { status: 500 })

  const update = (id: string, values: Record<string, unknown>) => admin.from('email_alerts').update(values).eq('id', id)
  const retryIn = (minutes: number) => ({
    claimed_until: null,
    send_after: new Date(Date.now() + minutes * 60_000).toISOString(),
  })
  const alerts = (data ?? []) as (EmailAlert & { clerk_id: string })[]
  const started = Date.now()
  let sent = 0

  for (let i = 0; i < alerts.length; i++) {
    const alert = alerts[i]
    // Anything not reached is released by the five minute hold.
    if (Date.now() - started > 40_000) break
    try {
      const email = renderAlert(alert)
      const to = email && (await verifiedEmail(alert.clerk_id))
      if (!email || !to) {
        await update(alert.id, { outcome: 'skipped', detail: email ? 'no verified email' : 'unknown type' })
        continue
      }

      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        signal: AbortSignal.timeout(10_000),
        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
          'User-Agent': 'merqt',
          // A retry after a lost reply won't send the same email twice.
          'Idempotency-Key': alert.id,
        },
        body: JSON.stringify({
          from: FROM,
          to,
          ...email,
          headers: {
            'List-Unsubscribe': `<${unsubscribeUrls(alert).oneClick}>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          },
        }),
      })

      if (res.ok) {
        await update(alert.id, { outcome: 'sent', sent_at: new Date().toISOString(), detail: null })
        sent++
        continue
      }

      const problem = (await res.json().catch(() => null))?.name ?? 'unknown'
      const detail = `${res.status} ${problem}`
      console.error('Email alert not sent:', detail)
      if ([401, 403, 429].includes(res.status)) {
        // The account's problem, not this email's: put the rest back and wait.
        const wait = retryIn(problem === 'rate_limit_exceeded' ? 1 : 60)
        await Promise.all(alerts.slice(i).map((a) => update(a.id, { ...wait, detail, attempts: 0 })))
        break
      }
      const permanent = res.status === 400 || res.status === 422
      await update(alert.id, permanent ? { outcome: 'failed', detail } : { ...retryIn(5), detail })
    } catch (err) {
      const gone = (err as { status?: number })?.status === 404
      await update(alert.id, gone ? { outcome: 'skipped', detail: 'no account' } : { ...retryIn(5), detail: 'could not reach a service' })
    }
  }

  return NextResponse.json({ sent, claimed: alerts.length })
}
