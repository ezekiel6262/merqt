import { createClient } from '@/lib/supabase/server'
import { RequestsBoardClient } from './RequestsBoardClient'

export const dynamic = 'force-dynamic'

export default async function RequestsPage() {
  const supabase = createClient()

  const { data: requests } = await supabase
    .from('buyer_requests')
    .select('*, buyer:users(name, avatar_url, slug)')
    .eq('status', 'open')
    .order('created_at', { ascending: false })

  const { data: availableNow } = await supabase
    .from('sellers')
    .select('id, business_name, slug, logo_url, category, trade')
    .eq('available_now', true)
    .eq('is_personal_shim', false)
    .is('deactivated_at', null)
    .limit(20)

  return <RequestsBoardClient initialRequests={requests ?? []} availableNow={availableNow ?? []} />
}
