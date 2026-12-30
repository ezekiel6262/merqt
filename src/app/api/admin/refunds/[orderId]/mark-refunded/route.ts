import { NextResponse } from 'next/server'
import { currentUserIsAdmin } from '@/lib/admin'
import { createAdminClient } from '@/lib/supabase/admin'

export async function POST(_req: Request, { params }: { params: { orderId: string } }) {
  if (!(await currentUserIsAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { data, error } = await createAdminClient()
    .from('orders')
    .update({ refund_status: 'refunded', refunded_at: new Date().toISOString() })
    .eq('id', params.orderId)
    .eq('refund_status', 'needed')
    .select('id')

  if (error) return NextResponse.json({ error: 'That was not saved. Please try again.' }, { status: 500 })
  if (!data.length) return NextResponse.json({ error: 'This order has no refund waiting' }, { status: 409 })
  return NextResponse.json({ ok: true })
}
