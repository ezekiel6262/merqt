import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { PUBLIC_SELLER_COLUMNS } from '@/lib/sellerColumns'
import { RequestClient } from './RequestClient'

export default async function RequestPage({
  params,
}: {
  params: { id: string }
}) {
  const supabase = createClient()

  const { data: service } = await supabase
    .from('products')
    .select('*')
    .eq('id', params.id)
    .eq('moderation_status', 'approved')
    .single()

  if (!service) notFound()

  const { data: seller } = await supabase
    .from('sellers')
    .select(PUBLIC_SELLER_COLUMNS)
    .eq('id', service.seller_id)
    .is('deactivated_at', null)
    .single()

  if (!seller) notFound()

  return <RequestClient service={service} seller={seller} />
}