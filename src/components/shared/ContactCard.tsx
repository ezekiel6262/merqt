'use client'
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useEffect, useState } from 'react'
import { countryName, phoneExample } from '@/lib/countries'
import { whatsappChatUrl } from '@/lib/share'
import { useSupabaseClient } from '@/lib/supabase/client'
import { CHECK_MINUTES, MERQT_WHATSAPP } from '@/lib/whatsappVerify'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'

const FIELD = 'w-full border border-merqt-border rounded px-3 py-2 text-sm outline-none focus:border-merqt-indigo'
const PROBLEMS: Record<string, string> = {
  different_number: 'That message came from a different WhatsApp number. Send it from the number above, or edit the number.',
  hidden_number: "WhatsApp is hiding your number from us because you use a username, so we can't confirm it this way yet.",
}

export function ContactCard({ seller, onSaved }: { seller: any; onSaved: () => Promise<void> }) {
  const supabase = useSupabaseClient()
  const [editing, setEditing] = useState(false)
  const [whatsapp, setWhatsapp] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [check, setCheck] = useState<{ code: string; message: string } | null>(null)
  const verified = !!seller.whatsapp_verified_at

  function edit() {
    setWhatsapp(seller.whatsapp ?? '')
    setPhone(seller.phone ?? '')
    setError('')
    setCheck(null)
    setEditing(true)
  }

  async function save() {
    setBusy(true)
    setError('')
    try {
      const { fullNumber } = await import('@/lib/phone')
      const chat = fullNumber(whatsapp, seller.country)
      if (whatsapp.trim() && !chat) {
        setError(`That WhatsApp number doesn't look right for ${countryName(seller.country)}. Include the country code, like ${phoneExample(seller.country)}.`)
        return
      }
      const call = fullNumber(phone, seller.country)
      const { error: saveError } = await supabase.from('sellers').update({
        whatsapp: chat ? `+${chat}` : null,
        phone: call ? `+${call}` : phone.trim() || null,
      }).eq('id', seller.id)
      if (saveError) throw saveError
      await onSaved()
      setEditing(false)
    } catch {
      setError('Could not save. Try again.')
    } finally {
      setBusy(false)
    }
  }

  async function startCheck() {
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/businesses/whatsapp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sellerId: seller.id }),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error); return }
      if (!data.verified) setCheck(data)
      await onSaved()
    } catch {
      setError('Something went wrong. Try again.')
    } finally {
      setBusy(false)
    }
  }

  // Watches for the message, including when they come back from WhatsApp.
  useEffect(() => {
    if (!check || verified) return
    let live = true
    async function look() {
      try {
        const res = await fetch(`/api/businesses/whatsapp?sellerId=${seller.id}`)
        if (!res.ok || !live) return
        const data = await res.json()
        if (!live) return
        if (data.verified) { setError(''); setCheck(null); await onSaved() }
        else if (data.expired) { setCheck(null); setError('That code ran out. Start again to get a new one.') }
        else setError(PROBLEMS[data.problem] ?? '')
      } catch {
        // offline for a moment - the next look will catch up
      }
    }
    const timer = setInterval(look, 4000)
    window.addEventListener('focus', look)
    return () => { live = false; clearInterval(timer); window.removeEventListener('focus', look) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [check, verified, seller.id])

  return (
    <Card className="p-3.5 mb-5">
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-sm font-semibold">Contact</h2>
        {!editing && <button type="button" onClick={edit} className="text-xs font-semibold text-merqt-indigo">Edit</button>}
      </div>

      {editing ? (
        <div className="space-y-3">
          <div>
            <label htmlFor="contact-whatsapp" className="block text-xs font-semibold mb-1">WhatsApp</label>
            <input id="contact-whatsapp" type="tel" className={FIELD} maxLength={30} value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder={phoneExample(seller.country)} />
            <p className="text-xs text-merqt-text-muted mt-1">
              Customers message you here from your profile.{verified && ' If you change it, you will need to verify the new number.'}
            </p>
          </div>
          <div>
            <label htmlFor="contact-phone" className="block text-xs font-semibold mb-1">Phone</label>
            <input id="contact-phone" type="tel" className={FIELD} maxLength={30} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={phoneExample(seller.country)} />
          </div>
          {error && <p role="alert" className="text-[13px] text-merqt-ochre-dark">{error}</p>}
          <div className="flex gap-2.5">
            <Button variant="primary" disabled={busy} onClick={save}>{busy ? 'Saving...' : 'Save contact'}</Button>
            <Button variant="ghost" disabled={busy} onClick={() => { setEditing(false); setError('') }}>Cancel</Button>
          </div>
        </div>
      ) : (
        <div className="text-sm space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-merqt-text-muted">WhatsApp:</span>
            <span>{seller.whatsapp || 'Not added'}</span>
            {verified && <Badge label="Verified" tone="success" />}
          </div>
          <p><span className="text-merqt-text-muted">Phone:</span> {seller.phone || 'Not added'}</p>

          {MERQT_WHATSAPP && seller.whatsapp && !verified && (
            <div className="pt-1.5">
              {check ? (
                <>
                  <p className="text-[13px] mb-2.5">
                    Open WhatsApp on {seller.whatsapp} and press send. The message is already written. Then come back here.
                  </p>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <a href={whatsappChatUrl(MERQT_WHATSAPP, check.message)} target="_blank" rel="noopener noreferrer"
                      className="inline-block rounded font-semibold px-4 py-2 text-[13px] bg-merqt-indigo text-merqt-surface">
                      Open WhatsApp
                    </a>
                    <Button variant="ghost" onClick={() => { setCheck(null); setError('') }}>Cancel</Button>
                  </div>
                  <p role="status" className="text-xs text-merqt-text-muted mt-2">
                    Waiting for your message. Using another device? Send <span className="font-mono font-semibold">{check.code}</span> to +{MERQT_WHATSAPP} within {CHECK_MINUTES} minutes.
                  </p>
                </>
              ) : (
                <>
                  <p className="text-[13px] text-merqt-text-muted mb-2.5">
                    Show customers this number is really yours. It&apos;s free and takes one WhatsApp message.
                  </p>
                  <Button variant="primary" disabled={busy} onClick={startCheck}>{busy ? 'Starting...' : 'Verify this number'}</Button>
                </>
              )}
            </div>
          )}
          {error && <p role="alert" className="text-[13px] text-merqt-ochre-dark">{error}</p>}
        </div>
      )}
    </Card>
  )
}
