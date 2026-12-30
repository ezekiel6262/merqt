import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { PUBLIC_SELLER_COLUMNS } from '@/lib/sellerColumns'
import { OrderClient } from './OrderClient'

export default async function OrderPage({
  params,
  searchParams,
}: {
  params: { id: string }
  searchParams: { offer?: string; verify?: string; orderId?: string }
}) {
  const supabase = createClient()

  const { data: product } = await supabase
    .from('products')
    .select('*')
    .eq('id', params.id)
    .eq('moderation_status', 'approved')
    .single()

  if (!product) notFound()

  const { data: seller } = await supabase
    .from('sellers')
    .select(PUBLIC_SELLER_COLUMNS)
    .eq('id', product.seller_id)
    .is('deactivated_at', null)
    .single()

  if (!seller) notFound()

  return (
    <OrderClient
      product={product}
      seller={seller}
      offerId={searchParams.offer}
      verifyReference={searchParams.verify}
      verifyOrderId={searchParams.orderId}
    />
  )
}