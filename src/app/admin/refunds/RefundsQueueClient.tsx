'use client'
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState } from 'react'
import { formatNaira } from '@/lib/format'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'

const day = (value: string) => new Date(value).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })

export function RefundsQueueClient({ initialRefunds }: { initialRefunds: any[] }) {
  const [refunds, setRefunds] = useState(initialRefunds)
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<{ id: string; message: string } | null>(null)

  async function markRefunded(orderId: string) {
    setBusyId(orderId)
    setError(null)
    try {
      const res = await fetch(`/api/admin/refunds/${orderId}/mark-refunded`, { method: 'POST' })
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error)
      setRefunds((prev) => prev.filter((r) => r.id !== orderId))
    } catch (err: any) {
      setError({ id: orderId, message: err?.message || 'That was not saved. Please try again.' })
    } finally {
      setBusyId(null)
      setConfirmingId(null)
    }
  }

  return (
    <div className="min-h-screen bg-merqt-bg py-8 px-5">
      <div className="max-w-2xl mx-auto">
        <h1 className="font-serif text-2xl font-semibold text-merqt-text mb-1">Refunds to send</h1>
        <p className="text-sm text-merqt-text-muted mb-6">
          These clients paid through Merqt and the order was cancelled. In your Paystack dashboard, search for the payment
          reference and refund it. Then mark it done here, and Merqt tells the client.
        </p>

        {refunds.length === 0 && (
          <Card className="p-8 text-center">
            <p className="text-sm text-merqt-text-muted">No refunds waiting.</p>
          </Card>
        )}

        <div className="flex flex-col gap-3.5">
          {refunds.map((r) => (
            <Card key={r.id} className="p-4">
              <div className="flex justify-between items-start gap-3 mb-2">
                <div className="min-w-0">
                  <p className="font-semibold text-sm">Refund {r.buyer?.name || 'a client'}</p>
                  <p className="text-xs text-merqt-text-muted break-words">{r.buyer?.email}</p>
                </div>
                <p className="font-mono text-sm font-semibold text-merqt-indigo">{formatNaira(r.total_amount)}</p>
              </div>
              <div className="text-xs text-merqt-text-muted space-y-1 mb-3">
                <p>{r.product?.name} from {r.seller?.business_name}</p>
                <p>
                  {r.paid_at && `Paid ${day(r.paid_at)} · `}Cancelled {day(r.status_changed_at)}
                  {r.cancel_reason && ` · ${r.cancel_reason}`}
                </p>
                {r.paystack_reference && (
                  <p>Payment reference: <span className="font-mono break-all select-all text-merqt-text">{r.paystack_reference}</span></p>
                )}
              </div>
              {error?.id === r.id && <p className="text-xs text-merqt-ochre-dark mb-2">{error?.message}</p>}
              {confirmingId === r.id ? (
                <div>
                  <p className="text-sm mb-2">Have you already sent {formatNaira(r.total_amount)} back in Paystack? The client will be told it&apos;s on the way.</p>
                  <div className="flex gap-2">
                    <Button variant="ghost" className="flex-1" onClick={() => setConfirmingId(null)}>Not yet</Button>
                    <Button variant="primary" className="flex-1" disabled={busyId === r.id} onClick={() => markRefunded(r.id)}>
                      {busyId === r.id ? 'Saving...' : 'Yes, it is sent'}
                    </Button>
                  </div>
                </div>
              ) : (
                <Button variant="primary" className="w-full" onClick={() => setConfirmingId(r.id)}>I&apos;ve refunded this client</Button>
              )}
            </Card>
          ))}
        </div>
      </div>
    </div>
  )
}
