'use client'
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useUser } from '@clerk/nextjs'
import { useSupabaseClient } from '@/lib/supabase/client'
import { ensureUserRow } from '@/lib/ensureUser'
import { signInUrl } from '@/lib/returnTo'
import { resolveActiveSellerId } from '@/lib/activeSeller'
import { urgencyClasses, urgencyLabel, respondToRequest, isRequestTerminal, cancelRequest } from '@/lib/requests'
import { formatNaira } from '@/lib/format'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Avatar } from '@/components/ui/Avatar'

export function RequestDetailClient({ request }: { request: any }) {
  const { user } = useUser()
  const supabase = useSupabaseClient()
  const router = useRouter()

  const [ownUserId, setOwnUserId] = useState<string | null>(null)
  const [responding, setResponding] = useState(false)
  const [claimed, setClaimed] = useState(request.status !== 'open')
  const [status, setStatus] = useState(request.status)
  const [confirmingCancel, setConfirmingCancel] = useState(false)
  const [cancelling, setCancelling] = useState(false)

  useEffect(() => {
    async function loadOwnUserId() {
      if (!user) return
      const { data } = await supabase.from('users').select('id').eq('clerk_id', user.id).single()
      if (data) setOwnUserId(data.id)
    }
    loadOwnUserId()
  }, [user])

  async function respond() {
    if (!user) { router.push(signInUrl()); return }
    setResponding(true)
    try {
      const userId = await ensureUserRow(supabase, user)
      const { data: sellerRows } = await supabase.from('sellers').select('id').eq('user_id', userId).eq('is_personal_shim', false).is('deactivated_at', null)
      const sellerId = resolveActiveSellerId(sellerRows ?? [])
      if (!sellerId) { router.push('/onboarding'); return }

      const conversationId = await respondToRequest(supabase, request, sellerId, userId)
      if (conversationId) {
        router.push(`/activity?tab=messages&convo=${conversationId}`)
      } else {
        setClaimed(true) // someone else claimed it first
      }
    } finally {
      setResponding(false)
    }
  }

  async function cancel() {
    setCancelling(true)
    try {
      const ok = await cancelRequest(supabase, request.id)
      if (ok) setStatus('cancelled')
    } finally {
      setCancelling(false)
      setConfirmingCancel(false)
    }
  }

  const isOwnRequest = request.buyer_id === ownUserId

  return (
    <div className="min-h-screen bg-merqt-bg py-8 px-5">
      <div className="max-w-2xl mx-auto">
        <Link href="/requests" className="text-xs font-semibold text-merqt-indigo mb-4 inline-block">
          ← Back to requests
        </Link>

        <Card className="p-5">
          <div className="flex justify-between items-start mb-3">
            {request.buyer?.slug ? (
              <Link href={`/u/${request.buyer.slug}`} className="flex items-center gap-2.5">
                <Avatar src={request.buyer?.avatar_url} name={request.buyer?.name || 'Client'} size={40} />
                <div>
                  <div className="text-sm font-semibold">{request.buyer?.name || 'Client'}</div>
                  <div className="text-xs text-merqt-text-muted">
                    {request.location && `${request.location} · `}
                    {new Date(request.created_at).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })}
                  </div>
                </div>
              </Link>
            ) : (
              <div className="flex items-center gap-2.5">
                <Avatar src={request.buyer?.avatar_url} name={request.buyer?.name || 'Client'} size={40} />
                <div>
                  <div className="text-sm font-semibold">{request.buyer?.name || 'Client'}</div>
                  <div className="text-xs text-merqt-text-muted">
                    {request.location && `${request.location} · `}
                    {new Date(request.created_at).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })}
                  </div>
                </div>
              </div>
            )}
            <span className={`text-[11px] font-semibold px-2.5 py-1 rounded whitespace-nowrap ${urgencyClasses(request.urgency)}`}>
              {urgencyLabel(request.urgency)}
            </span>
          </div>

          <p className="text-sm leading-relaxed mb-3.5">{request.description}</p>

          {request.image_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={request.image_url} alt="" className="w-full rounded mb-3.5" />
          )}

          <div className="flex items-center gap-2.5 flex-wrap mb-4">
            {request.category && (
              <span className="text-[11px] font-semibold px-2.5 py-1 rounded bg-merqt-indigo-soft text-merqt-indigo-dark">
                {request.category}
              </span>
            )}
            {request.budget && <span className="text-xs text-merqt-text-muted">Budget: {formatNaira(request.budget)}</span>}
          </div>

          {isOwnRequest ? (
            <div>
              {status === 'cancelled' ? (
                <span className="text-sm text-merqt-text-muted">You cancelled this request</span>
              ) : confirmingCancel ? (
                <div className="flex items-center gap-2.5">
                  <span className="text-sm text-merqt-text-muted">Cancel this request?</span>
                  <button onClick={() => setConfirmingCancel(false)}
                    className="border border-merqt-border rounded px-3 py-1.5 text-xs font-semibold text-merqt-text">
                    Keep it
                  </button>
                  <button onClick={cancel} disabled={cancelling}
                    className="bg-merqt-ochre-dark text-merqt-surface rounded px-3 py-1.5 text-xs font-semibold disabled:opacity-50">
                    {cancelling ? 'Cancelling...' : 'Yes, cancel'}
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-3">
                  <span className="text-sm text-merqt-text-muted">This is your request</span>
                  {!isRequestTerminal(status) && (
                    <button onClick={() => setConfirmingCancel(true)}
                      className="border border-merqt-border rounded px-3 py-1.5 text-xs font-semibold text-merqt-text-muted">
                      Cancel request
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : claimed ? (
            <span className="text-sm text-merqt-text-muted">This request is no longer open</span>
          ) : (
            <Button variant="primary" disabled={responding} onClick={respond}>
              {responding ? 'Responding...' : 'I can help'}
            </Button>
          )}
        </Card>
      </div>
    </div>
  )
}
