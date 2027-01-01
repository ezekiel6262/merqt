'use client'

import { useState, useEffect } from 'react'
import { useUser } from '@clerk/nextjs'
import { useSupabaseClient } from '@/lib/supabase/client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { formatMoney, formatNaira } from '@/lib/format'
import { DEFAULT_CURRENCY } from '@/lib/countries'
import { ONLINE_PAYMENTS } from '@/lib/payments'
import { ESCROW_FEE_LABEL, escrowFee, sellerShare } from '@/lib/fees'
import { DISPUTE_CATEGORY_LABEL } from '@/lib/disputes'
import { resolveActiveSellerId } from '@/lib/activeSeller'
import { openConversation } from '@/lib/conversations'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { StatusPill, TypeTag } from '@/components/ui/StatusPill'
import { Skeleton } from '@/components/ui/Skeleton'

// Product flow: pending > confirmed > dispatched > delivered
const PRODUCT_FLOW: Record<string, string> = {
  pending: 'confirmed',
  confirmed: 'dispatched',
  dispatched: 'delivered',
}
const PRODUCT_LABEL: Record<string, string> = {
  pending: 'Confirm order',
  confirmed: 'Mark dispatched',
  dispatched: 'Mark delivered',
}

// Service flow: pending > accepted > in_progress > completed
const SERVICE_FLOW: Record<string, string> = {
  pending: 'accepted',
  accepted: 'in_progress',
  in_progress: 'completed',
}
const SERVICE_LABEL: Record<string, string> = {
  pending: 'Accept request',
  accepted: 'Mark in progress',
  in_progress: 'Mark completed',
}

const CANCEL_REASONS = ['Out of stock', 'Unable to fulfill', 'Client unresponsive', 'Other']

// Buyer request flow (after a seller claims one): responded > in_progress > completed
const REQUEST_FLOW: Record<string, string> = {
  responded: 'in_progress',
  in_progress: 'completed',
}
const REQUEST_LABEL: Record<string, string> = {
  responded: 'Mark in progress',
  in_progress: 'Mark completed',
}

const STUCK_THRESHOLD_MS = 48 * 60 * 60 * 1000

function isTerminal(status: string) {
  return status === 'delivered' || status === 'completed' || status === 'cancelled'
}

// An online order isn't real until it is paid for.
function awaitingPayment(order: any) {
  return order.payment_method === 'platform' && order.payment_status === 'pending'
}

export default function SellerOrdersPage() {
  const router = useRouter()
  const [actionError, setActionError] = useState<{ id: string; message: string } | null>(null)
  const [openingChatId, setOpeningChatId] = useState<string | null>(null)
  const { user } = useUser()
  const supabase = useSupabaseClient()
  const [orders, setOrders] = useState<any[]>([])
  const [buyerRequests, setBuyerRequests] = useState<any[]>([])
  const [offers, setOffers] = useState<any[]>([])
  const [respondingOfferId, setRespondingOfferId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<'all' | 'products' | 'services'>('all')
  const [nudges, setNudges] = useState<Record<string, string>>({})

  const [confirmingCancelId, setConfirmingCancelId] = useState<string | null>(null)
  const [cancelReasonDraft, setCancelReasonDraft] = useState<Record<string, string>>({})
  const [activeSellerCount, setActiveSellerCount] = useState(0)
  const [activeSellerName, setActiveSellerName] = useState('')
  const [currency, setCurrency] = useState(DEFAULT_CURRENCY)

  async function loadOrders() {
    if (!user) return

    const { data: userRow } = await supabase
      .from('users').select('id').eq('clerk_id', user.id).single()
    if (!userRow) { setLoading(false); return }

    const { data: sellerRows } = await supabase
      .from('sellers').select('id, business_name, currency').eq('user_id', userRow.id).order('created_at', { ascending: true })
    const mySellers = sellerRows ?? []
    setActiveSellerCount(mySellers.length)
    const activeSellerId = resolveActiveSellerId(mySellers)
    if (!activeSellerId) { setLoading(false); return }
    const active = mySellers.find((s) => s.id === activeSellerId)
    setActiveSellerName(active?.business_name ?? '')
    setCurrency(active?.currency ?? DEFAULT_CURRENCY)

    const { data: orderRows } = await supabase
      .from('orders')
      .select('*, product:products(name, type), buyer:users(name)')
      .eq('seller_id', activeSellerId)
      .order('created_at', { ascending: false })

    setOrders(orderRows ?? [])

    const { data: requestRows } = await supabase
      .from('buyer_requests')
      .select('*, buyer:users(name)')
      .eq('responding_seller_id', activeSellerId)
      .order('created_at', { ascending: false })

    setBuyerRequests(requestRows ?? [])

    const { data: offerRows } = await supabase
      .from('offers')
      .select('*, product:products(name, price), buyer:users(name)')
      .eq('seller_id', activeSellerId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false })

    setOffers(offerRows ?? [])
    setLoading(false)
    checkStuckOrders(orderRows ?? [])
  }

  async function respondToOffer(offer: any, decision: 'accepted' | 'declined') {
    setRespondingOfferId(offer.id)
    try {
      const { error } = await supabase
        .from('offers')
        .update({ status: decision, responded_at: new Date().toISOString() })
        .eq('id', offer.id)
      setActionError(error ? { id: offer.id, message: error.message } : null)
      if (error) return
      setOffers((prev) => prev.filter((o) => o.id !== offer.id))
    } finally {
      setRespondingOfferId(null)
    }
  }

  useEffect(() => { loadOrders() }, [user])

  async function advanceRequestStatus(request: any) {
    const next = REQUEST_FLOW[request.status]
    if (!next) return
    const { data, error } = await supabase
      .from('buyer_requests').update({ status: next }).eq('id', request.id).select('id')
    setActionError(error || !data?.length
      ? { id: request.id, message: error?.message ?? 'This request has changed. Check it and try again.' }
      : null)
    loadOrders()
  }

  function checkStuckOrders(orderRows: any[]) {
    const now = Date.now()
    orderRows
      .filter((o) => !isTerminal(o.status) && now - new Date(o.status_changed_at).getTime() > STUCK_THRESHOLD_MS)
      .forEach(async (o) => {
        try {
          const res = await fetch('/api/agents/shepherd/stuck-check', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ orderId: o.id }),
          })
          const data = await res.json()
          if (data.stuck && data.note) {
            setNudges((prev) => ({ ...prev, [o.id]: data.note }))
          }
        } catch {
          // no nudge text available - badge alone (computed client-side) still shows
        }
      })
  }

  async function advanceStatus(order: any) {
    const flow = order.is_service ? SERVICE_FLOW : PRODUCT_FLOW
    const next = flow[order.status]
    if (!next) return

    const updates: any = { status: next, status_changed_at: new Date().toISOString() }
    if (next === 'delivered' || next === 'completed') {
      updates.delivered_at = new Date().toISOString()
    }
    const { error } = await supabase.from('orders').update(updates).eq('id', order.id)
    setActionError(error ? { id: order.id, message: error.message } : null)
    loadOrders()
  }

  async function messageClient(order: any) {
    setOpeningChatId(order.id)
    try {
      const convo = await openConversation(supabase, order.buyer_id, order.seller_id)
      router.push(`/activity?tab=messages&convo=${convo}&draft=${encodeURIComponent(`Hi, about your order for ${order.product?.name ?? 'my listing'}: `)}`)
    } catch {
      setActionError({ id: order.id, message: 'Could not open the chat. Please try again.' })
      setOpeningChatId(null)
    }
  }

  async function confirmCancel(order: any) {
    const reason = cancelReasonDraft[order.id]
    if (!reason) return
    const { error } = await supabase
      .from('orders')
      .update({ status: 'cancelled', status_changed_at: new Date().toISOString(), cancel_reason: reason })
      .eq('id', order.id)
    setActionError(error ? { id: order.id, message: error.message } : null)
    setConfirmingCancelId(null)
    loadOrders()
  }

  const filtered = orders.filter((o) => {
    if (filter === 'products') return !o.is_service
    if (filter === 'services') return o.is_service
    return true
  })

  if (loading) return (
    <div className="min-h-screen bg-merqt-bg py-8 px-5">
      <div className="max-w-2xl mx-auto space-y-3">
        <Skeleton className="h-8 w-56" />
        {[1, 2, 3].map((i) => (
          <Card key={i} className="p-4 space-y-3">
            <div className="flex justify-between items-center">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 w-16" />
            </div>
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-8 w-32" />
          </Card>
        ))}
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-merqt-bg py-8 px-5">
      <div className="max-w-2xl mx-auto">

        <div className="flex items-center justify-between mb-1">
          <h1 className="font-serif text-2xl font-semibold text-merqt-text">Incoming orders and requests</h1>
          <Link href="/dashboard" className="text-sm text-merqt-indigo font-semibold">Back to dashboard</Link>
        </div>
        {activeSellerCount > 1 && (
          <p className="text-xs text-merqt-text-muted mb-4">
            Showing orders for <span className="font-semibold">{activeSellerName}</span> - switch businesses from the dashboard.
          </p>
        )}
        {activeSellerCount <= 1 && <div className="mb-5" />}

        {/* Filter tabs */}
        <Card className="p-1 flex gap-1 mb-5">
          {(['all', 'products', 'services'] as const).map((f) => (
            <button key={f} onClick={() => setFilter(f)}
              className={'flex-1 py-2 rounded text-sm font-semibold capitalize ' +
                (filter === f ? 'bg-merqt-indigo text-merqt-surface' : 'text-merqt-text-muted')}>
              {f === 'all' ? 'All' : f}
            </button>
          ))}
        </Card>

        {offers.length > 0 && (
          <>
            <h2 className="font-serif text-lg font-semibold text-merqt-text mb-3.5">Pending offers</h2>
            <div className="flex flex-col gap-3.5 mb-7">
              {offers.map((o) => (
                <Card key={o.id} className="p-4">
                  <div className="flex items-start justify-between mb-2 gap-3">
                    <div className="flex-1">
                      <p className="font-semibold text-sm">{o.product?.name}</p>
                      <p className="text-xs text-merqt-text-muted">
                        From {o.buyer?.name || 'a client'} · listed at {formatMoney(o.product?.price ?? 0, currency)}
                      </p>
                    </div>
                    <p className="font-mono text-sm font-semibold text-merqt-indigo">{formatMoney(o.amount, currency)}</p>
                  </div>
                  {actionError?.id === o.id && <p className="text-xs text-merqt-ochre-dark mb-2">{actionError?.message}</p>}
                  {o.message && <p className="text-sm text-merqt-text-muted mb-3">&ldquo;{o.message}&rdquo;</p>}
                  {ONLINE_PAYMENTS && currency === 'NGN' && (
                    <p className="text-xs text-merqt-text-muted mb-3">
                      If they pay through Merqt, you receive {formatNaira(sellerShare(o.amount, escrowFee(o.amount)))} after the {ESCROW_FEE_LABEL} fee.
                    </p>
                  )}
                  <div className="flex gap-2">
                    <Button
                      variant="ghost"
                      className="flex-1"
                      disabled={respondingOfferId === o.id}
                      onClick={() => respondToOffer(o, 'declined')}
                    >
                      Decline
                    </Button>
                    <Button
                      variant="primary"
                      className="flex-1"
                      disabled={respondingOfferId === o.id}
                      onClick={() => respondToOffer(o, 'accepted')}
                    >
                      Accept
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          </>
        )}

        {filtered.length === 0 && (
          <Card className="p-8 text-center">
            <p className="text-sm text-merqt-text-muted">Nothing here yet. Orders and requests will appear as buyers send them.</p>
          </Card>
        )}

        <div className="flex flex-col gap-3.5">
          {filtered.map((o) => {
            const isCancelled = o.status === 'cancelled'
            const cancellable = !isTerminal(o.status)
            const actionLabel = (o.is_service ? SERVICE_LABEL : PRODUCT_LABEL)[o.status]
            return (
              <Card key={o.id} className="p-4">
                <div className="flex items-start justify-between mb-2 gap-3">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                      <TypeTag label={o.is_service ? 'Service request' : 'Product order'} kind={o.is_service ? 'service' : 'product'} />
                      <StatusPill label={o.status} cancelled={isCancelled} />
                      {o.payment_method === 'platform' && (
                        <span className="text-[10.5px] font-bold px-2 py-1 rounded-pill bg-merqt-success-soft text-merqt-success-dark">
                          {o.refund_status
                            ? o.refund_status === 'refunded' ? 'Client refunded' : 'Refund on the way'
                            : isCancelled
                            ? 'Never paid'
                            : o.payment_status === 'released'
                            ? 'Payment released'
                            : o.payment_status === 'paid'
                            ? 'Payment held in escrow'
                            : 'Awaiting payment'}
                        </span>
                      )}
                      {!isTerminal(o.status) && Date.now() - new Date(o.status_changed_at).getTime() > STUCK_THRESHOLD_MS && (
                        <span className="text-xs px-2 py-0.5 rounded bg-merqt-ochre-soft text-merqt-ochre-dark font-semibold">
                          Needs attention
                        </span>
                      )}
                    </div>
                    <p className="font-semibold text-sm">{o.product?.name}</p>
                    <p className="text-xs text-merqt-text-muted">
                      From {o.buyer?.name || 'a client'}
                    </p>
                  </div>
                  <p className="font-mono text-sm font-semibold text-merqt-indigo">{formatMoney(o.total_amount, o.currency)}</p>
                </div>

                {nudges[o.id] && (
                  <p className="text-xs text-merqt-ochre-dark bg-merqt-ochre-soft rounded p-2 mb-2">{nudges[o.id]}</p>
                )}

                {o.dispute_status === 'reported' && (
                  <div className="bg-merqt-ochre-soft border border-merqt-ochre rounded p-2 mb-2">
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <p className="text-xs text-merqt-ochre-dark font-semibold">Reported by buyer</p>
                      {o.dispute_category && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-merqt-ochre-dark text-merqt-surface">
                          {DISPUTE_CATEGORY_LABEL[o.dispute_category] ?? o.dispute_category}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-merqt-ochre-dark">{o.dispute_reason}</p>
                    {o.dispute_suggested_action && (
                      <p className="text-xs text-merqt-ochre-dark mt-1">
                        <span className="font-semibold">Suggested next step:</span> {o.dispute_suggested_action}
                      </p>
                    )}
                  </div>
                )}

                {/* Service request details */}
                {o.is_service && (
                  <div className="bg-merqt-bg rounded p-3 text-sm space-y-1 mb-3">
                    {o.request_description && (
                      <p><span className="text-merqt-text-muted">Needs:</span> {o.request_description}</p>
                    )}
                    {o.preferred_date && (
                      <p><span className="text-merqt-text-muted">When:</span> {o.preferred_date}</p>
                    )}
                    {o.delivery_address && (
                      <p><span className="text-merqt-text-muted">Where:</span> {o.delivery_address}</p>
                    )}
                    {o.budget && (
                      <p><span className="text-merqt-text-muted">Budget:</span> {formatMoney(o.budget, o.currency)}</p>
                    )}
                  </div>
                )}

                {/* Product order details */}
                {!o.is_service && (
                  <div className="bg-merqt-bg rounded p-3 text-sm space-y-1 mb-3">
                    <p><span className="text-merqt-text-muted">Quantity:</span> {o.quantity}</p>
                    {o.delivery_address && (
                      <p><span className="text-merqt-text-muted">Deliver to:</span> {o.delivery_address}{o.delivery_city ? ', ' + o.delivery_city : ''}</p>
                    )}
                    <p><span className="text-merqt-text-muted">Payment:</span> {o.payment_method === 'platform' ? 'Through Merqt' : 'Direct to you'}</p>
                    {o.note && (
                      <p className="break-words"><span className="text-merqt-text-muted">Note:</span> {o.note}</p>
                    )}
                  </div>
                )}

                {isCancelled && o.cancel_reason && (
                  <p className="text-[11.5px] text-merqt-text-muted mb-2">Cancellation reason: {o.cancel_reason}</p>
                )}

                {o.merqt_fee > 0 && !isCancelled && (
                  <div className="bg-merqt-indigo-soft text-merqt-indigo-dark rounded p-2.5 mb-2 text-xs">
                    <p className="font-semibold">You receive {formatNaira(sellerShare(o.total_amount, o.merqt_fee))}</p>
                    <p>{formatNaira(o.total_amount)} minus Merqt&apos;s {formatNaira(o.merqt_fee)} fee ({ESCROW_FEE_LABEL})</p>
                  </div>
                )}

                {awaitingPayment(o) && !isCancelled && (
                  <p className="text-xs text-merqt-text-muted mb-2">Waiting for the client to pay. Don&apos;t send anything yet.</p>
                )}
                {actionError?.id === o.id && <p className="text-xs text-merqt-ochre-dark mb-2">{actionError?.message}</p>}

                {confirmingCancelId === o.id ? (
                  <div className="border-t border-merqt-border pt-3">
                    <select
                      value={cancelReasonDraft[o.id] ?? ''}
                      onChange={(e) => setCancelReasonDraft((prev) => ({ ...prev, [o.id]: e.target.value }))}
                      className="w-full border border-merqt-border rounded px-2.5 py-2 text-sm outline-none mb-2.5"
                    >
                      <option value="">Select a reason</option>
                      {CANCEL_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
                    </select>
                    <div className="flex items-center gap-2 justify-end">
                      <button onClick={() => setConfirmingCancelId(null)}
                        className="border border-merqt-border rounded px-2.5 py-1.5 text-xs font-semibold text-merqt-text">
                        No
                      </button>
                      <button
                        onClick={() => confirmCancel(o)}
                        disabled={!cancelReasonDraft[o.id]}
                        className="bg-merqt-ochre-dark text-merqt-surface rounded px-2.5 py-1.5 text-xs font-semibold disabled:opacity-50"
                      >
                        Yes
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    {actionLabel && !isCancelled && !awaitingPayment(o) && (
                      <Button variant="primary" className="flex-1" onClick={() => advanceStatus(o)}>
                        {actionLabel}
                      </Button>
                    )}
                    {(o.status === 'delivered' || o.status === 'completed') && (
                      <p className="flex-1 text-center text-sm text-merqt-success-dark font-semibold self-center">
                        {o.is_service ? 'Completed' : 'Delivered'}
                      </p>
                    )}
                    <Button variant="ghost" disabled={openingChatId === o.id} onClick={() => messageClient(o)}>
                      Message
                    </Button>
                    {cancellable && (
                      <button onClick={() => setConfirmingCancelId(o.id)}
                        className="border border-merqt-border text-merqt-text-muted rounded px-3 py-2 text-xs font-semibold">
                        Cancel
                      </button>
                    )}
                  </div>
                )}
              </Card>
            )
          })}
        </div>

        {buyerRequests.length > 0 && (
          <>
            <h2 className="font-serif text-lg font-semibold text-merqt-text mt-7 mb-3.5">Requests you&apos;re helping with</h2>
            <div className="flex flex-col gap-3.5">
              {buyerRequests.map((r) => {
                const requestActionLabel = REQUEST_LABEL[r.status]
                const isDone = r.status === 'completed'
                return (
                  <Card key={r.id} className="p-4">
                    <div className="flex items-start justify-between mb-2 gap-3">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                          <TypeTag label="Client request" kind="service" />
                          <StatusPill label={r.status} cancelled={r.status === 'cancelled'} />
                        </div>
                        <p className="font-semibold text-sm">{r.description}</p>
                        <p className="text-xs text-merqt-text-muted">From {r.buyer?.name || 'a client'}</p>
                      </div>
                      {r.budget && <p className="font-mono text-sm font-semibold text-merqt-indigo">{formatMoney(r.budget, r.currency)}</p>}
                    </div>
                    {r.image_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={r.image_url} alt="" className="w-full max-h-56 object-cover rounded mb-2.5" />
                    )}
                    {actionError?.id === r.id && <p className="text-xs text-merqt-ochre-dark mb-2">{actionError?.message}</p>}
                    {requestActionLabel && (
                      <Button variant="primary" className="w-full" onClick={() => advanceRequestStatus(r)}>
                        {requestActionLabel}
                      </Button>
                    )}
                    {isDone && (
                      <p className="text-center text-sm text-merqt-success-dark font-semibold">Completed</p>
                    )}
                    {r.status === 'cancelled' && (
                      <p className="text-center text-sm text-merqt-text-muted font-semibold">Cancelled by the client</p>
                    )}
                  </Card>
                )
              })}
            </div>
          </>
        )}

      </div>
    </div>
  )
}
