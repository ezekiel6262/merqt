import { notFound } from 'next/navigation'
import { currentUserIsAdmin } from '@/lib/admin'
import { createAdminClient } from '@/lib/supabase/admin'
import { RefundsQueueClient } from './RefundsQueueClient'

export const dynamic = 'force-dynamic'

export default async function AdminRefundsPage() {
  if (!(await currentUserIsAdmin())) notFound()

  const admin = createAdminClient()
  const { data: refunds, error } = await admin
    .from('orders')
    .select('id, total_amount, paid_at, status_changed_at, cancel_reason, paystack_reference, product:products(name), seller:sellers(business_name), buyer:users(name, email)')
    .eq('refund_status', 'needed')
    .order('status_changed_at', { ascending: true })
  // An empty list here would read as "nobody is owed money".
  if (error) throw new Error('Could not load refunds')

  return <RefundsQueueClient initialRefunds={refunds ?? []} />
}
