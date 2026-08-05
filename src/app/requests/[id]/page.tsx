import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { RequestDetailClient } from './RequestDetailClient'

export default async function RequestDetailPage({
  params,
}: {
  params: { id: string }
}) {
  const supabase = createClient()

  const { data: request } = await supabase
    .from('buyer_requests')
    .select('*, buyer:users(name, avatar_url, slug)')
    .eq('id', params.id)
    .single()

  if (!request) notFound()

  return <RequestDetailClient request={request} />
}
