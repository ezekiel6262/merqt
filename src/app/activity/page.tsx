'use client'
/* eslint-disable @typescript-eslint/no-explicit-any */

import { Suspense, useEffect, useState } from 'react'
import { useUser } from '@clerk/nextjs'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { CldUploadWidget } from 'next-cloudinary'
import { useSupabaseClient } from '@/lib/supabase/client'
import { ensureUserRow } from '@/lib/ensureUser'
import { openConversation } from '@/lib/conversations'
import { formatMoney, formatNaira } from '@/lib/format'
import { ONLINE_PAYMENTS } from '@/lib/payments'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Skeleton } from '@/components/ui/Skeleton'
import { StatusPill, TypeTag } from '@/components/ui/StatusPill'
import { Avatar } from '@/components/ui/Avatar'
import { isRequestTerminal, cancelRequest, urgencyClasses, urgencyLabel } from '@/lib/requests'

const CANCEL_REASONS = ['Changed my mind', 'Found another seller', 'No longer needed', 'Other']

function isTerminal(status: string) {
  return status === 'delivered' || status === 'completed' || status === 'cancelled'
}

type Tab = 'orders' | 'messages'

export default function ActivityPage() {
  return (
    <Suspense fallback={<div className="p-10 text-merqt-text-muted">Loading...</div>}>
      <ActivityInner />
    </Suspense>
  )
}

function ActivityInner() {
  const { user } = useUser()
  const supabase = useSupabaseClient()
  const searchParams = useSearchParams()

  const [tab, setTab] = useState<Tab>(searchParams.get('tab') === 'messages' ? 'messages' : 'orders')

  const [orders, setOrders] = useState<any[]>([])
  const [offers, setOffers] = useState<any[]>([])
  const [requests, setRequests] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [confirmingCancelRequestId, setConfirmingCancelRequestId] = useState<string | null>(null)
  const [cancellingRequestId, setCancellingRequestId] = useState<string | null>(null)
  const [orderError, setOrderError] = useState<{ id: string; message: string } | null>(null)
  const [reviewing, setReviewing] = useState<string | null>(null)
  const [rating, setRating] = useState(5)
  const [body, setBody] = useState('')
  const [reviewPhotos, setReviewPhotos] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [reporting, setReporting] = useState<string | null>(null)
  const [reportReason, setReportReason] = useState('')
  const [reportSaving, setReportSaving] = useState(false)

  const [confirmingCancelId, setConfirmingCancelId] = useState<string | null>(null)
  const [cancelReasonDraft, setCancelReasonDraft] = useState<Record<string, string>>({})
  const [releasingId, setReleasingId] = useState<string | null>(null)

  // Messages
  const [ownUserId, setOwnUserId] = useState<string | null>(null)
  const [conversations, setConversations] = useState<any[]>([])
  const [selectedConvoId, setSelectedConvoId] = useState<string | null>(searchParams.get('convo'))
  const [messageDraft, setMessageDraft] = useState((searchParams.get('draft') ?? '').slice(0, 500))
  const [sending, setSending] = useState(false)

  async function loadActivity() {
    if (!user) return

    const { data: userRow } = await supabase
      .from('users').select('id').eq('clerk_id', user.id).single()
    if (!userRow) { setLoading(false); return }

    const { data: orderRows } = await supabase
      .from('orders')
      .select('*, product:products(name), seller:sellers(business_name, slug), review:reviews(id, rating, body)')
      .eq('buyer_id', userRow.id)
      .order('created_at', { ascending: false })

    setOrders(orderRows ?? [])

    const { data: offerRows } = await supabase
      .from('offers')
      .select('*, product:products(name, price), seller:sellers(business_name, slug, currency)')
      .eq('buyer_id', userRow.id)
      .order('created_at', { ascending: false })

    setOffers(offerRows ?? [])

    const { data: requestRows } = await supabase
      .from('buyer_requests')
      .select('*, respondingSeller:sellers(business_name, slug)')
      .eq('buyer_id', userRow.id)
      .order('created_at', { ascending: false })

    setRequests(requestRows ?? [])
    setLoading(false)
  }

  async function cancelOwnRequest(requestId: string) {
    setCancellingRequestId(requestId)
    try {
      await cancelRequest(supabase, requestId)
      loadActivity()
    } finally {
      setCancellingRequestId(null)
      setConfirmingCancelRequestId(null)
    }
  }

  async function loadConversations() {
    if (!user) return
    const userId = await ensureUserRow(supabase, user)
    setOwnUserId(userId)

    const { data: sellerRows } = await supabase.from('sellers').select('id').eq('user_id', userId)
    const sellerIds = (sellerRows ?? []).map((s) => s.id)

    const orFilter = sellerIds.length > 0
      ? `buyer_id.eq.${userId},seller_id.in.(${sellerIds.join(',')})`
      : `buyer_id.eq.${userId}`

    const { data: convoRows } = await supabase
      .from('conversations')
      .select('*, buyer:users(name, avatar_url, slug), seller:sellers(business_name, slug, logo_url, is_personal_shim), messages(id, text, sender_user_id, read_at, created_at)')
      .or(orFilter)
      .order('created_at', { ascending: false })

    setConversations(convoRows ?? [])
  }

  useEffect(() => { loadActivity(); loadConversations() }, [user])

  useEffect(() => {
    if (!user) return
    const channel = supabase
      .channel('activity-messages')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, () => {
        loadConversations()
      })
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [supabase, user])

  useEffect(() => {
    if (selectedConvoId && ownUserId && conversations.length > 0) {
      const convo = conversations.find((c) => c.id === selectedConvoId)
      const unreadIds = (convo?.messages ?? [])
        .filter((m: any) => m.sender_user_id !== ownUserId && !m.read_at)
        .map((m: any) => m.id)
      if (unreadIds.length > 0) {
        supabase.from('messages').update({ read_at: new Date().toISOString() }).in('id', unreadIds)
          .then(() => loadConversations())
      }
    }
  }, [selectedConvoId, ownUserId, conversations.length])

  async function submitReview(order: any) {
    if (!user) return
    setSaving(true)

    const { data: userRow } = await supabase
      .from('users').select('id').eq('clerk_id', user.id).single()

    if (!userRow) { setSaving(false); return }

    setOrderError(null)
    const { data: newReview, error: reviewError } = await supabase.from('reviews').insert({
      order_id: order.id,
      buyer_id: userRow.id,
      seller_id: order.seller_id,
      product_id: order.product_id,
      rating,
      body: body || null,
      photo_urls: reviewPhotos.length > 0 ? reviewPhotos : null,
    }).select('id').single()

    // Keep what they wrote so they can try again.
    if (reviewError) {
      setOrderError({ id: order.id, message: reviewError.message })
      setSaving(false)
      return
    }

    if (newReview) {
      // Awaited (not fire-and-forget) so the request can't be dropped by the
      // page navigating or the component unmounting before it lands - it
      // still never blocks the review from being saved, since that already
      // happened above, and any failure here is swallowed silently.
      try {
        const res = await fetch('/api/agents/review-intelligence/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reviewId: newReview.id, rating, body }),
        })
        if (!res.ok) console.error('Review intelligence check returned', res.status)
      } catch (err) {
        console.error('Review intelligence check failed to reach the server:', err)
      }
    }

    setReviewing(null)
    setRating(5)
    setBody('')
    setReviewPhotos([])
    setSaving(false)
    loadActivity()
  }

  async function submitDispute(order: any) {
    if (reportReason.trim().length < 3) return
    setReportSaving(true)
    setOrderError(null)
    try {
      const res = await fetch('/api/agents/shepherd/report-dispute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: order.id, reason: reportReason }),
      })
      if (!res.ok) throw new Error()
      setReporting(null)
      setReportReason('')
      loadActivity()
    } catch {
      setOrderError({ id: order.id, message: 'Your report was not sent. Please try again.' })
    } finally {
      setReportSaving(false)
    }
  }

  async function confirmReceived(order: any) {
    setReleasingId(order.id)
    setOrderError(null)
    try {
      const { error } = await supabase
        .from('orders').update({ confirmed_at: new Date().toISOString() }).eq('id', order.id)
      if (error) setOrderError({ id: order.id, message: error.message })
      else loadActivity()
    } finally {
      setReleasingId(null)
    }
  }

  async function releasePayment(order: any) {
    setReleasingId(order.id)
    setOrderError(null)
    try {
      const { error } = await supabase
        .from('orders')
        .update({ payment_status: 'released', released_at: new Date().toISOString() })
        .eq('id', order.id)
      if (error) setOrderError({ id: order.id, message: error.message })
      else loadActivity()
    } finally {
      setReleasingId(null)
    }
  }

  async function finishPayment(order: any) {
    setReleasingId(order.id)
    setOrderError(null)
    try {
      const res = await fetch('/api/payments/paystack/initialize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: order.id }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      window.location.href = data.authorizationUrl
    } catch (err: any) {
      setOrderError({ id: order.id, message: err?.message || 'Could not start payment. Please try again.' })
      setReleasingId(null)
    }
  }

  async function messageBusiness(order: any) {
    setOrderError(null)
    try {
      const convo = await openConversation(supabase, order.buyer_id, order.seller_id)
      await loadConversations()
      setSelectedConvoId(convo)
      setMessageDraft(`Hi, about my order for ${order.product?.name ?? 'your listing'}: `)
      setTab('messages')
    } catch {
      setOrderError({ id: order.id, message: 'Could not open the chat. Please try again.' })
    }
  }

  async function confirmCancel(order: any) {
    const reason = cancelReasonDraft[order.id]
    if (!reason) return
    const { error } = await supabase
      .from('orders')
      .update({ status: 'cancelled', status_changed_at: new Date().toISOString(), cancel_reason: reason })
      .eq('id', order.id)
    setOrderError(error ? { id: order.id, message: error.message } : null)
    setConfirmingCancelId(null)
    loadActivity()
  }

  async function sendMessage() {
    if (!ownUserId || !selectedConvoId || messageDraft.trim().length === 0) return
    setSending(true)
    try {
      await supabase.from('messages').insert({
        conversation_id: selectedConvoId,
        sender_user_id: ownUserId,
        text: messageDraft.trim(),
      })
      setMessageDraft('')
      loadConversations()
    } finally {
      setSending(false)
    }
  }

  const totalUnread = conversations.reduce((sum, c) => {
    return sum + (c.messages ?? []).filter((m: any) => m.sender_user_id !== ownUserId && !m.read_at).length
  }, 0)
  const reviewNeededCount = orders.filter((o) => (o.status === 'delivered' || o.status === 'completed') && !o.review).length

  const selectedConvo = conversations.find((c) => c.id === selectedConvoId)
  const selectedConvoIAmBuyer = !!(selectedConvo && ownUserId && selectedConvo.buyer_id === ownUserId)
  const selectedConvoProfileHref = selectedConvo
    ? selectedConvoIAmBuyer
      ? selectedConvo.seller?.slug && !selectedConvo.seller.is_personal_shim ? `/@${selectedConvo.seller.slug}` : null
      : selectedConvo.buyer?.slug ? `/u/${selectedConvo.buyer.slug}` : null
    : null

  if (loading) return (
    <div className="min-h-screen bg-merqt-bg py-8 px-5">
      <div className="max-w-2xl mx-auto space-y-3">
        <Skeleton className="h-8 w-40" />
        {[1, 2, 3].map((i) => (
          <Card key={i} className="p-4 space-y-3">
            <div className="flex items-center gap-2.5">
              <Skeleton className="w-9 h-9 rounded-full" />
              <Skeleton className="h-4 w-32" />
            </div>
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
          </Card>
        ))}
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-merqt-bg py-8 px-5">
      <div className="max-w-2xl mx-auto">

        <h1 className="font-serif text-2xl font-semibold text-merqt-text mb-5">Activity</h1>

        <div className="flex gap-1 mb-6 border-b border-merqt-border">
          <button
            onClick={() => setTab('orders')}
            className={`px-4 py-2.5 text-sm font-semibold border-b-2 -mb-px flex items-center gap-1.5 ${tab === 'orders' ? 'text-merqt-indigo border-merqt-indigo' : 'text-merqt-text-muted border-transparent'}`}
          >
            Orders &amp; requests
            {reviewNeededCount > 0 && (
              <span className="min-w-[16px] h-4 px-1 rounded-full bg-merqt-ochre-dark text-merqt-surface text-[9.5px] font-bold flex items-center justify-center">{reviewNeededCount}</span>
            )}
          </button>
          <button
            onClick={() => setTab('messages')}
            className={`px-4 py-2.5 text-sm font-semibold border-b-2 -mb-px flex items-center gap-1.5 ${tab === 'messages' ? 'text-merqt-indigo border-merqt-indigo' : 'text-merqt-text-muted border-transparent'}`}
          >
            Messages
            {totalUnread > 0 && (
              <span className="min-w-[16px] h-4 px-1 rounded-full bg-merqt-ochre-dark text-merqt-surface text-[9.5px] font-bold flex items-center justify-center">{totalUnread}</span>
            )}
          </button>
        </div>

        {tab === 'orders' && (
          <>
            {requests.length > 0 && (
              <>
                <h2 className="font-serif text-lg font-semibold text-merqt-text mb-3.5">Your requests</h2>
                <div className="flex flex-col gap-3.5 mb-7">
                  {requests.map((r) => (
                    <Card key={r.id} className="p-4">
                      <div className="flex justify-between items-start mb-2 gap-3">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                            <StatusPill label={r.status} cancelled={r.status === 'cancelled'} />
                            <span className={`text-[10px] font-semibold px-2 py-0.5 rounded whitespace-nowrap ${urgencyClasses(r.urgency)}`}>
                              {urgencyLabel(r.urgency)}
                            </span>
                          </div>
                          <Link href={`/requests/${r.id}`} className="block">
                            <p className="text-sm">{r.description}</p>
                          </Link>
                          {r.respondingSeller && (
                            <p className="text-xs text-merqt-text-muted mt-1">
                              {r.status === 'cancelled' ? 'Was being helped by' : 'Being helped by'} {r.respondingSeller.business_name}
                            </p>
                          )}
                        </div>
                      </div>

                      {confirmingCancelRequestId === r.id ? (
                        <div className="flex items-center gap-2.5 mt-1">
                          <span className="text-xs text-merqt-text-muted">Cancel this request?</span>
                          <button onClick={() => setConfirmingCancelRequestId(null)}
                            className="border border-merqt-border rounded px-3 py-1.5 text-xs font-semibold text-merqt-text">
                            Keep it
                          </button>
                          <button
                            onClick={() => cancelOwnRequest(r.id)}
                            disabled={cancellingRequestId === r.id}
                            className="bg-merqt-ochre-dark text-merqt-surface rounded px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                          >
                            {cancellingRequestId === r.id ? 'Cancelling...' : 'Yes, cancel'}
                          </button>
                        </div>
                      ) : !isRequestTerminal(r.status) && (
                        <button onClick={() => setConfirmingCancelRequestId(r.id)}
                          className="mt-2 border border-merqt-border text-merqt-text-muted rounded px-3 py-1.5 text-xs font-semibold">
                          Cancel request
                        </button>
                      )}
                    </Card>
                  ))}
                </div>
              </>
            )}

            {offers.length > 0 && (
              <>
                <h2 className="font-serif text-lg font-semibold text-merqt-text mb-3.5">Offers you&apos;ve sent</h2>
                <div className="flex flex-col gap-3.5 mb-7">
                  {offers.map((o) => (
                    <Card key={o.id} className="p-4">
                      <div className="flex justify-between items-start mb-2 gap-3">
                        <div>
                          <p className="font-semibold text-sm">{o.product?.name}</p>
                          <p className="text-xs text-merqt-text-muted mb-1.5">
                            {o.seller?.business_name} · listed at {formatMoney(o.product?.price ?? 0, o.seller?.currency)}
                          </p>
                          <StatusPill label={o.status} />
                        </div>
                        <p className="font-mono text-sm font-semibold text-merqt-indigo">{formatMoney(o.amount, o.seller?.currency)}</p>
                      </div>
                      {o.status === 'accepted' && !o.resulting_order_id && (
                        <a href={`/order/${o.product_id}?offer=${o.id}`}>
                          <Button variant="primary" className="w-full">Complete your order</Button>
                        </a>
                      )}
                    </Card>
                  ))}
                </div>
              </>
            )}

            {orders.length === 0 && requests.length === 0 && offers.length === 0 && (
              <Card className="p-8 text-center">
                <p className="text-sm text-merqt-text-muted">No activity yet. Your orders and requests will show up here.</p>
              </Card>
            )}

            <div className="flex flex-col gap-3.5">
              {orders.map((o) => {
                const hasReview = !!o.review
                const isDelivered = o.status === 'delivered' || o.status === 'completed'
                const isCancelled = o.status === 'cancelled'
                const cancellable = !isTerminal(o.status)
                return (
                  <Card key={o.id} className="p-4">
                    <div className="flex justify-between items-start mb-2 gap-3">
                      <div>
                        <div className="flex items-center gap-2 mb-1.5">
                          <TypeTag label={o.is_service ? 'Service request' : 'Product order'} kind={o.is_service ? 'service' : 'product'} />
                        </div>
                        <p className="font-semibold text-sm">{o.product?.name}</p>
                        <p className="text-xs text-merqt-text-muted mb-1.5">{o.seller?.business_name}</p>
                        <StatusPill label={o.status} cancelled={isCancelled} />
                      </div>
                      <p className="font-mono text-sm font-semibold text-merqt-indigo">{formatMoney(o.total_amount, o.currency)}</p>
                    </div>

                    {isCancelled && o.cancel_reason && (
                      <p className="text-[11.5px] text-merqt-text-muted mt-1">Cancellation reason: {o.cancel_reason}</p>
                    )}

                    {o.refund_status && (
                      <p className="text-xs bg-merqt-indigo-soft text-merqt-indigo-dark rounded p-2.5 mt-2">
                        {o.refund_status === 'needed'
                          ? `You paid ${formatNaira(o.total_amount)} for this order. Merqt has been told to refund you.`
                          : `Merqt sent your ${formatNaira(o.total_amount)} refund${o.refunded_at ? ` on ${new Date(o.refunded_at).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })}` : ''}. Your bank may take a few days to show it.`}
                      </p>
                    )}

                    {ONLINE_PAYMENTS && o.payment_method === 'platform' && o.payment_status === 'pending' && !isTerminal(o.status) && (
                      <div className="bg-merqt-indigo-soft rounded p-2.5 mt-2 mb-2">
                        <p className="text-xs text-merqt-indigo-dark mb-2">
                          You haven&apos;t paid for this order yet. {o.seller?.business_name} will start once you do.
                        </p>
                        <Button variant="primary" className="w-full" disabled={releasingId === o.id} onClick={() => finishPayment(o)}>
                          {releasingId === o.id ? 'Opening payment...' : 'Finish payment'}
                        </Button>
                      </div>
                    )}

                    {isDelivered && o.payment_status === 'paid' && (
                      <div className="bg-merqt-success-soft border border-merqt-success rounded p-2.5 mt-2 mb-2">
                        <p className="text-xs text-merqt-success-dark mb-2">
                          Merqt is holding this payment in escrow. Confirm once you&apos;ve received your order to release it to {o.seller?.business_name}.
                        </p>
                        <Button
                          variant="primary"
                          className="w-full"
                          disabled={releasingId === o.id}
                          onClick={() => releasePayment(o)}
                        >
                          {releasingId === o.id ? 'Releasing...' : 'Confirm received & release payment'}
                        </Button>
                      </div>
                    )}

                    {isDelivered && o.payment_status !== 'paid' && !o.confirmed_at && o.dispute_status !== 'reported' && (
                      <div className="bg-merqt-indigo-soft rounded p-2.5 mt-2 mb-2">
                        <p className="text-xs text-merqt-indigo-dark mb-2">
                          {o.seller?.business_name} marked this as {o.status}. Did you get what you ordered?
                        </p>
                        <Button variant="primary" className="w-full" disabled={releasingId === o.id} onClick={() => confirmReceived(o)}>
                          {releasingId === o.id ? 'Confirming...' : 'Yes, I got it'}
                        </Button>
                      </div>
                    )}
                    {orderError?.id === o.id && <p className="text-xs text-merqt-ochre-dark mt-1">{orderError?.message}</p>}

                    {isDelivered && o.payment_status === 'released' && (
                      <p className="text-[11.5px] text-merqt-success-dark mt-1 mb-1">Payment released to the business.</p>
                    )}

                    <Button variant="ghost" className="w-full mt-2" onClick={() => messageBusiness(o)}>
                      Message {o.seller?.business_name}
                    </Button>

                    {isDelivered && !hasReview && reviewing !== o.id && (
                      <Button variant="ghost" className="w-full mt-2" onClick={() => setReviewing(o.id)}>
                        Leave a review
                      </Button>
                    )}

                    {isDelivered && hasReview && (
                      <div className="border-t border-merqt-border pt-3 mt-2">
                        <p className="text-xs font-semibold text-merqt-text-muted mb-1.5">Your review</p>
                        <div className="font-mono text-merqt-ochre-dark mb-1">
                          {'★'.repeat(o.review.rating)}{'☆'.repeat(5 - o.review.rating)}
                        </div>
                        {o.review.body && (
                          <p className="text-sm text-merqt-text">{o.review.body}</p>
                        )}
                      </div>
                    )}

                    {reviewing === o.id && (
                      <div className="border-t border-merqt-border pt-3 mt-2 space-y-3">
                        <div>
                          <label className="block text-sm font-semibold mb-1">Your rating</label>
                          <div className="flex gap-1">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <button key={star} onClick={() => setRating(star)}
                                className={'text-2xl ' + (star <= rating ? 'text-merqt-ochre' : 'text-merqt-border')}>
                                ★
                              </button>
                            ))}
                          </div>
                        </div>
                        <div>
                          <label className="block text-sm font-semibold mb-1">Comment (optional)</label>
                          <textarea className="w-full border border-merqt-border rounded px-3 py-2 text-sm resize-none outline-none focus:border-merqt-indigo"
                            rows={2} value={body} onChange={(e) => setBody(e.target.value)}
                            placeholder="How was your experience?" />
                        </div>
                        <div>
                          <label className="block text-sm font-semibold mb-1">Photos (optional)</label>
                          <div className="flex gap-2 flex-wrap">
                            {reviewPhotos.map((url, i) => (
                              <div key={url} className="relative w-14 h-14 rounded overflow-hidden border border-merqt-border">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={url} alt="" className="w-full h-full object-cover" />
                                <button
                                  type="button"
                                  onClick={() => setReviewPhotos((prev) => prev.filter((_, idx) => idx !== i))}
                                  className="absolute top-0 right-0 bg-merqt-text text-merqt-surface text-[10px] w-4 h-4 flex items-center justify-center"
                                >
                                  ×
                                </button>
                              </div>
                            ))}
                            {reviewPhotos.length < 4 && (
                              <CldUploadWidget
                                uploadPreset="merqt_products"
                                onSuccess={(result: any) => setReviewPhotos((prev) => [...prev, result.info.secure_url])}
                              >
                                {({ open }) => (
                                  <button
                                    type="button"
                                    onClick={() => open()}
                                    className="w-14 h-14 rounded border border-dashed border-merqt-border text-merqt-text-muted text-xs flex items-center justify-center"
                                  >
                                    + Add
                                  </button>
                                )}
                              </CldUploadWidget>
                            )}
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <Button variant="ghost" className="flex-1" onClick={() => setReviewing(null)}>Cancel</Button>
                          <Button variant="primary" className="flex-1" disabled={saving} onClick={() => submitReview(o)}>
                            {saving ? 'Submitting...' : 'Submit review'}
                          </Button>
                        </div>
                      </div>
                    )}

                    {confirmingCancelId === o.id ? (
                      <div className="border-t border-merqt-border pt-3 mt-2">
                        <div className="text-[12.5px] text-merqt-text-muted mb-2">
                          Why are you cancelling this {o.is_service ? 'request' : 'order'}?
                        </div>
                        <select
                          value={cancelReasonDraft[o.id] ?? ''}
                          onChange={(e) => setCancelReasonDraft((prev) => ({ ...prev, [o.id]: e.target.value }))}
                          className="w-full border border-merqt-border rounded px-2.5 py-2 text-sm outline-none mb-2.5"
                        >
                          <option value="">Select a reason</option>
                          {CANCEL_REASONS.map((r) => <option key={r} value={r}>{r}</option>)}
                        </select>
                        <div className="flex items-center gap-2.5 justify-end">
                          <button onClick={() => setConfirmingCancelId(null)}
                            className="border border-merqt-border rounded px-3 py-1.5 text-xs font-semibold text-merqt-text">
                            Keep it
                          </button>
                          <button
                            onClick={() => confirmCancel(o)}
                            disabled={!cancelReasonDraft[o.id]}
                            className="bg-merqt-ochre-dark text-merqt-surface rounded px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                          >
                            Yes, cancel
                          </button>
                        </div>
                      </div>
                    ) : cancellable && (
                      <button onClick={() => setConfirmingCancelId(o.id)}
                        className="mt-2 border border-merqt-border text-merqt-text-muted rounded px-3 py-1.5 text-xs font-semibold">
                        Cancel
                      </button>
                    )}

                    {o.dispute_status === 'reported' ? (
                      <p className="text-center text-sm text-merqt-ochre-dark font-semibold border-t border-merqt-border pt-3 mt-3">
                        Reported - the business has been notified
                      </p>
                    ) : reporting !== o.id ? (
                      <Button variant="ghost" className="w-full mt-2" onClick={() => setReporting(o.id)}>
                        Report a problem
                      </Button>
                    ) : (
                      <div className="border-t border-merqt-border pt-3 mt-2 space-y-3">
                        <div>
                          <label className="block text-sm font-semibold mb-1">What went wrong?</label>
                          <textarea className="w-full border border-merqt-border rounded px-3 py-2 text-sm resize-none outline-none focus:border-merqt-indigo"
                            rows={2} value={reportReason} onChange={(e) => setReportReason(e.target.value)}
                            placeholder="Tell us what happened..." />
                        </div>
                        <div className="flex gap-2">
                          <Button variant="ghost" className="flex-1" onClick={() => { setReporting(null); setReportReason('') }}>
                            Cancel
                          </Button>
                          <Button variant="danger" className="flex-1" disabled={reportSaving || reportReason.trim().length < 3} onClick={() => submitDispute(o)}>
                            {reportSaving ? 'Submitting...' : 'Submit report'}
                          </Button>
                        </div>
                      </div>
                    )}
                  </Card>
                )
              })}
            </div>
          </>
        )}

        {tab === 'messages' && (
          <div className="grid grid-cols-1 sm:grid-cols-[240px_1fr] border border-merqt-border rounded-card bg-merqt-surface overflow-hidden min-h-[420px]">
            <div className={`border-b sm:border-b-0 sm:border-r border-merqt-border overflow-y-auto max-h-96 sm:max-h-none ${selectedConvoId ? 'hidden sm:block' : ''}`}>
              <div className="font-semibold text-sm p-4">Conversations</div>
              {conversations.length === 0 && (
                <p className="px-4 pb-4 text-xs text-merqt-text-muted">No conversations yet. Message a business from their profile.</p>
              )}
              {conversations.map((c) => {
                const iAmBuyer = c.buyer && ownUserId && c.buyer_id === ownUserId
                const otherName = iAmBuyer ? c.seller?.business_name : c.buyer?.name || 'Client'
                const otherAvatar = iAmBuyer ? c.seller?.logo_url : c.buyer?.avatar_url
                const msgs = c.messages ?? []
                const last = msgs[msgs.length - 1]
                const unread = msgs.filter((m: any) => m.sender_user_id !== ownUserId && !m.read_at).length
                return (
                  <div
                    key={c.id}
                    onClick={() => setSelectedConvoId(c.id)}
                    className={`flex items-center gap-2.5 px-4 py-3 cursor-pointer border-b border-merqt-border ${selectedConvoId === c.id ? 'bg-merqt-indigo-soft' : 'hover:bg-merqt-bg'}`}
                  >
                    <Avatar src={otherAvatar} name={otherName || '?'} size={36} shape={iAmBuyer ? 'square' : 'circle'} />
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-semibold truncate">{otherName}</div>
                      <div className="text-xs text-merqt-text-muted truncate">{last?.text ?? 'No messages yet'}</div>
                    </div>
                    {unread > 0 && (
                      <div className="min-w-[18px] h-[18px] px-1 rounded-full bg-merqt-indigo text-merqt-surface text-[10.5px] font-bold flex items-center justify-center flex-shrink-0">{unread}</div>
                    )}
                  </div>
                )
              })}
            </div>

            <div className={`flex flex-col ${selectedConvoId ? '' : 'hidden sm:flex'}`}>
              {!selectedConvo ? (
                <div className="flex-1 flex items-center justify-center text-sm text-merqt-text-muted p-8 text-center">
                  Select a conversation to view messages.
                </div>
              ) : (
                <>
                  <div className="p-4 border-b border-merqt-border flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setSelectedConvoId(null)}
                      className="sm:hidden text-merqt-text-muted flex-shrink-0 text-lg leading-none"
                      aria-label="Back to conversations"
                    >
                      ←
                    </button>
                    {selectedConvoProfileHref ? (
                      <Link href={selectedConvoProfileHref} className="flex items-center gap-2.5 hover:underline">
                        <Avatar
                          src={selectedConvoIAmBuyer ? selectedConvo.seller?.logo_url : selectedConvo.buyer?.avatar_url}
                          name={selectedConvoIAmBuyer ? selectedConvo.seller?.business_name : selectedConvo.buyer?.name || 'Client'}
                          size={30}
                          shape={selectedConvoIAmBuyer ? 'square' : 'circle'}
                        />
                        <span className="font-semibold text-sm">
                          {selectedConvoIAmBuyer ? selectedConvo.seller?.business_name : selectedConvo.buyer?.name || 'Client'}
                        </span>
                      </Link>
                    ) : (
                      <>
                        <Avatar
                          src={selectedConvoIAmBuyer ? selectedConvo.seller?.logo_url : selectedConvo.buyer?.avatar_url}
                          name={selectedConvoIAmBuyer ? selectedConvo.seller?.business_name : selectedConvo.buyer?.name || 'Client'}
                          size={30}
                          shape={selectedConvoIAmBuyer ? 'square' : 'circle'}
                        />
                        <span className="font-semibold text-sm">
                          {selectedConvoIAmBuyer ? selectedConvo.seller?.business_name : selectedConvo.buyer?.name || 'Client'}
                        </span>
                      </>
                    )}
                  </div>
                  <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-2.5 max-h-96">
                    {(selectedConvo.messages ?? []).map((m: any) => {
                      const mine = m.sender_user_id === ownUserId
                      return (
                        <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                          <div className={`max-w-[75%] px-3 py-2 rounded-lg text-sm ${mine ? 'bg-merqt-indigo text-merqt-surface' : 'bg-merqt-bg text-merqt-text'}`}>
                            {m.text}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                  <div className="p-4 border-t border-merqt-border flex gap-2.5">
                    <input
                      value={messageDraft}
                      onChange={(e) => setMessageDraft(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') sendMessage() }}
                      placeholder="Write a message"
                      className="flex-1 border border-merqt-border rounded px-3 py-2 text-sm outline-none focus:border-merqt-indigo"
                    />
                    <Button variant="primary" disabled={sending || messageDraft.trim().length === 0} onClick={sendMessage}>
                      Send
                    </Button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

      </div>
    </div>
  )
}
