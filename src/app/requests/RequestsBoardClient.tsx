'use client'
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { CITIES, PLACES, STATES, placeLabel } from '@/lib/places'
import { DEFAULT_COUNTRY, currencyOf } from '@/lib/countries'
import { useVisitorCountry } from '@/lib/useVisitorCountry'
import { CountrySelect } from '@/components/shared/PlaceFields'
import { TRADES } from '@/lib/trades'
import { useRouter } from 'next/navigation'
import { useUser } from '@clerk/nextjs'
import { CldUploadWidget } from 'next-cloudinary'
import { currencySign, formatMoney } from '@/lib/format'
import { useSupabaseClient } from '@/lib/supabase/client'
import { ensureUserRow } from '@/lib/ensureUser'
import { signInUrl } from '@/lib/returnTo'
import { EMPTY_REQUEST, loadRequestDraft, RequestDraft, saveRequestDraft } from '@/lib/requestDraft'
import { resolveActiveSellerId } from '@/lib/activeSeller'
import { URGENCY_OPTIONS, urgencyClasses, urgencyLabel, requestPlace, respondToRequest } from '@/lib/requests'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Avatar } from '@/components/ui/Avatar'

const PLACE_LABELS = STATES.flatMap((state) => Object.keys(PLACES[state]).map((area) => placeLabel({ state, area })))

export function RequestsBoardClient({ initialRequests, availableNow }: { initialRequests: any[]; availableNow: any[] }) {
  const { user, isLoaded } = useUser()
  const supabase = useSupabaseClient()
  const router = useRouter()

  const [requests, setRequests] = useState(initialRequests)
  const [requestSearch, setRequestSearch] = useState('')
  const [urgentOnly, setUrgentOnly] = useState(false)
  const [ownUserId, setOwnUserId] = useState<string | null>(null)

  const [draft, setDraft] = useState<RequestDraft>(EMPTY_REQUEST)
  const visitorCountry = useVisitorCountry()
  const country = draft.country || visitorCountry || DEFAULT_COUNTRY
  const [restored, setRestored] = useState(false)
  const [postError, setPostError] = useState('')
  const change = (values: Partial<RequestDraft>) => setDraft((prev) => ({ ...prev, ...values }))
  const [posting, setPosting] = useState(false)
  const [respondingId, setRespondingId] = useState<string | null>(null)

  useEffect(() => {
    async function loadOwnUserId() {
      if (!user) return
      const { data } = await supabase.from('users').select('id').eq('clerk_id', user.id).single()
      if (data) setOwnUserId(data.id)
    }
    loadOwnUserId()
  }, [user, supabase])

  useEffect(() => {
    const saved = loadRequestDraft()
    if (!saved) return
    setDraft(saved)
    setRestored(true)
  }, [])

  useEffect(() => saveRequestDraft(draft), [draft])

  async function reloadRequests() {
    const { data } = await supabase
      .from('buyer_requests').select('*, buyer:users(name, avatar_url, slug)').eq('status', 'open').order('created_at', { ascending: false })
    setRequests(data ?? [])
  }

  async function postRequest() {
    if (!user) { router.push(signInUrl()); return }
    if (draft.description.trim().length === 0) return
    setPosting(true)
    setPostError('')
    try {
      const userId = await ensureUserRow(supabase, user)
      const { error } = await supabase.from('buyer_requests').insert({
        buyer_id: userId,
        description: draft.description.trim(),
        category: draft.category || null,
        location: draft.location || null,
        country,
        currency: currencyOf(country),
        budget: draft.budget ? parseFloat(draft.budget) : null,
        urgency: draft.urgency,
        image_url: draft.image,
      })
      if (error) throw error
      setDraft(EMPTY_REQUEST)
      setRestored(false)
      reloadRequests()
    } catch {
      setPostError('Your request was not posted. Check your connection and try again.')
    } finally {
      setPosting(false)
    }
  }

  async function respond(request: any) {
    if (!user) { router.push(signInUrl()); return }
    setRespondingId(request.id)
    try {
      const userId = await ensureUserRow(supabase, user)
      const { data: sellerRows } = await supabase.from('sellers').select('id').eq('user_id', userId).eq('is_personal_shim', false).is('deactivated_at', null)
      const sellerId = resolveActiveSellerId(sellerRows ?? [])
      if (!sellerId) { router.push('/onboarding'); return }

      const conversationId = await respondToRequest(supabase, request, sellerId, userId)
      if (conversationId) {
        router.push(`/activity?tab=messages&convo=${conversationId}`)
      } else {
        reloadRequests() // someone else claimed it first
      }
    } finally {
      setRespondingId(null)
    }
  }

  const filteredRequests = useMemo(() => {
    const q = requestSearch.toLowerCase().trim()
    return requests.filter((r) => {
      if (urgentOnly && r.urgency !== 'urgent') return false
      if (q === '') return true
      return (
        r.description.toLowerCase().includes(q) ||
        (r.category && r.category.toLowerCase().includes(q)) ||
        requestPlace(r).toLowerCase().includes(q)
      )
    })
  }, [requests, requestSearch, urgentOnly])

  return (
    <div className="min-h-screen bg-merqt-bg py-8 px-5">
      <div className="max-w-3xl mx-auto">
        <h1 className="font-serif text-[28px] font-semibold text-merqt-text mb-1.5">Requests</h1>
        <p className="text-sm text-merqt-text-muted mb-5">Post what you need, or browse open requests and offer to help.</p>

        {availableNow.length > 0 && (
          <div className="mb-5">
            <p className="text-xs font-bold uppercase tracking-wide text-merqt-text-muted mb-2">Available right now</p>
            <div className="flex gap-2.5 overflow-x-auto pb-1">
              {availableNow.map((s) => (
                <Link key={s.id} href={`/@${s.slug}`} className="flex-shrink-0">
                  <Card className="p-2.5 flex items-center gap-2 pr-3.5">
                    <Avatar src={s.logo_url} name={s.business_name} size={28} shape="square" />
                    <div className="min-w-0">
                      <div className="text-[12px] font-semibold truncate max-w-[120px]">{s.business_name}</div>
                      <div className="text-[10.5px] text-merqt-text-muted">{s.trade ?? s.category}</div>
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          </div>
        )}

        <Card className="p-4 mb-5">
          <div className="text-sm font-semibold mb-3">Post what you need</div>
          {restored && user && (
            <p className="text-xs bg-merqt-indigo-soft text-merqt-indigo-dark rounded p-2.5 mb-3">
              We kept what you wrote. It isn&apos;t posted yet - tap Post request when you&apos;re ready.
            </p>
          )}
          <textarea
            value={draft.description}
            onChange={(e) => change({ description: e.target.value })}
            placeholder="What do you need help with?"
            className="w-full min-h-[56px] border border-merqt-border rounded px-3 py-2.5 text-sm outline-none focus:border-merqt-indigo resize-none mb-3"
          />
          <datalist id="request-trades">{TRADES.map((t) => <option key={t} value={t} />)}</datalist>
          <datalist id="request-places">{(country === DEFAULT_COUNTRY ? PLACE_LABELS : Object.keys(CITIES[country] ?? {})).map((l) => <option key={l} value={l} />)}</datalist>
          <div className="flex gap-2.5 mb-3 flex-wrap">
            <input
              value={draft.category}
              onChange={(e) => change({ category: e.target.value })}
              placeholder="Who do you need? (e.g. Plumber)"
              aria-label="Who do you need?"
              list="request-trades"
              className="flex-1 min-w-[160px] border border-merqt-border rounded px-3 py-2 text-sm outline-none focus:border-merqt-indigo"
            />
            <div className="flex-1 min-w-[160px]"><CountrySelect value={country} onChange={(next) => change({ country: next, location: '' })} /></div>
            <input
              value={draft.location}
              onChange={(e) => change({ location: e.target.value, country })}
              placeholder={country === DEFAULT_COUNTRY ? 'Where? (e.g. Lekki, Lagos)' : 'Where? (area and city)'}
              aria-label="Where?"
              list="request-places"
              className="flex-1 min-w-[160px] border border-merqt-border rounded px-3 py-2 text-sm outline-none focus:border-merqt-indigo"
            />
            <input
              value={draft.budget}
              onChange={(e) => change({ budget: e.target.value, country })}
              placeholder={`Budget in ${currencySign(currencyOf(country))} (optional)`}
              type="number"
              className="flex-1 min-w-[160px] border border-merqt-border rounded px-3 py-2 text-sm outline-none focus:border-merqt-indigo"
            />
          </div>
          <div className="flex items-center gap-2 flex-wrap mb-3">
            <CldUploadWidget uploadPreset="merqt_products" onSuccess={(result: any) => change({ image: result.info.secure_url })}>
              {({ open }) => (
                <button
                  type="button"
                  onClick={() => open()}
                  className="border border-dashed border-merqt-border text-merqt-text-muted rounded px-2.5 py-1.5 text-xs font-semibold"
                >
                  {draft.image ? '✓ Photo added' : '+ Photo'}
                </button>
              )}
            </CldUploadWidget>
            {draft.image && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={draft.image} alt="" className="w-9 h-9 object-cover rounded border border-merqt-border" />
            )}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs text-merqt-text-muted mr-1">Timeframe:</span>
            {URGENCY_OPTIONS.map((u) => (
              <button
                key={u.value}
                onClick={() => change({ urgency: u.value })}
                className={`text-xs font-semibold px-2.5 py-1.5 rounded ${draft.urgency === u.value ? urgencyClasses(u.value) : 'bg-merqt-bg border border-merqt-border text-merqt-text-muted'}`}
              >
                {u.label}
              </button>
            ))}
            <div className="flex-1" />
            <Button variant="primary" disabled={!isLoaded || posting || draft.description.trim().length === 0} onClick={postRequest}>
              {posting ? 'Posting...' : 'Post request'}
            </Button>
          </div>
          {postError && <p role="alert" className="text-xs text-merqt-ochre-dark mt-2.5">{postError}</p>}
        </Card>

        <input
          value={requestSearch}
          onChange={(e) => setRequestSearch(e.target.value)}
          placeholder="Search requests - who needs your service?"
          className="w-full mb-3 border border-merqt-border rounded px-3.5 py-2.5 text-sm bg-merqt-surface outline-none focus:border-merqt-indigo"
        />
        <label className="flex items-center gap-1.5 mb-4 w-fit px-3 py-1.5 rounded-pill border border-merqt-border bg-merqt-surface text-xs text-merqt-text cursor-pointer whitespace-nowrap">
          <input type="checkbox" checked={urgentOnly} onChange={(e) => setUrgentOnly(e.target.checked)} />
          Urgent only
        </label>

        <div className="flex flex-col gap-3">
          {filteredRequests.length === 0 && (
            <Card className="p-8 text-center">
              <p className="text-sm text-merqt-text-muted">No open requests right now.</p>
            </Card>
          )}
          {filteredRequests.map((r) => (
            <Card key={r.id} className="p-4">
              <div className="flex justify-between items-start mb-2">
                {r.buyer?.slug ? (
                  <Link href={`/u/${r.buyer.slug}`} className="flex items-center gap-2.5">
                    <Avatar src={r.buyer?.avatar_url} name={r.buyer?.name || 'Client'} size={32} />
                    <div>
                      <div className="text-sm font-semibold">{r.buyer?.name || 'Client'}</div>
                      <div className="text-xs text-merqt-text-muted">
                        {requestPlace(r)} · {new Date(r.created_at).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })}
                      </div>
                    </div>
                  </Link>
                ) : (
                  <div className="flex items-center gap-2.5">
                    <Avatar src={r.buyer?.avatar_url} name={r.buyer?.name || 'Client'} size={32} />
                    <div>
                      <div className="text-sm font-semibold">{r.buyer?.name || 'Client'}</div>
                      <div className="text-xs text-merqt-text-muted">
                        {requestPlace(r)} · {new Date(r.created_at).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })}
                      </div>
                    </div>
                  </div>
                )}
                <span className={`text-[11px] font-semibold px-2.5 py-1 rounded whitespace-nowrap ${urgencyClasses(r.urgency)}`}>
                  {urgencyLabel(r.urgency)}
                </span>
              </div>
              <Link href={`/requests/${r.id}`} className="block mb-2.5">
                <p className="text-[13.5px] leading-relaxed">{r.description}</p>
                {r.image_url && (
                  <span className="text-xs font-semibold text-merqt-indigo">View details and photo →</span>
                )}
              </Link>
              <div className="flex items-center gap-2.5 flex-wrap">
                {r.category && (
                  <span className="text-[11px] font-semibold px-2.5 py-1 rounded bg-merqt-indigo-soft text-merqt-indigo-dark">{r.category}</span>
                )}
                {r.budget && <span className="text-xs text-merqt-text-muted">Budget: {formatMoney(r.budget, r.currency)}</span>}
                <div className="flex-1" />
                {r.buyer_id === ownUserId ? (
                  <span className="text-xs text-merqt-text-muted">Your request</span>
                ) : (
                  <Button variant="primary" size="sm" disabled={respondingId === r.id} onClick={() => respond(r)}>
                    {respondingId === r.id ? 'Responding...' : 'I can help'}
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      </div>
    </div>
  )
}
