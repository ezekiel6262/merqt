import type { SupabaseClient } from '@supabase/supabase-js'

// Marks an order as paid, once. Both the client's return from Paystack and
// Paystack's own message land here, in either order. The amount must already
// have been checked. If the order was cancelled meanwhile, the database marks
// it for a refund.
export async function recordOrderPayment(admin: SupabaseClient, orderId: string, reference: string, chargeKobo?: number) {
  const { error } = await admin
    .from('orders')
    .update({ payment_status: 'paid', paid_at: new Date().toISOString(), paystack_reference: reference, paystack_fee: typeof chargeKobo === 'number' ? chargeKobo / 100 : null })
    .eq('id', orderId)
    .eq('payment_status', 'pending')
  if (error) {
    console.error('Order payment was not saved:', orderId, error.message)
    return null
  }
  const { data } = await admin.from('orders').select('status, payment_status').eq('id', orderId).single()
  return data && data.payment_status !== 'pending' ? { cancelled: data.status === 'cancelled' } : null
}

// References look like merqt_<order id>_<time>. Premium ones don't match.
export function orderIdFromReference(reference: unknown): string | null {
  return typeof reference === 'string' ? reference.match(/^merqt_([0-9a-f-]{36})_\d+$/)?.[1] ?? null : null
}
