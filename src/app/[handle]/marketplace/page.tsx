import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { PUBLIC_SELLER_COLUMNS } from '@/lib/sellerColumns'
import { businessMetadata } from '@/lib/share'
import { MarketplaceClient } from './MarketplaceClient'

export async function generateMetadata({ params }: { params: { handle: string } }): Promise<Metadata> {
  const slug = decodeURIComponent(params.handle).replace(/^@/, '')
  const { data: seller } = await createClient().from('sellers').select(PUBLIC_SELLER_COLUMNS).eq('slug', slug).single()
  if (!seller || seller.is_personal_shim || seller.deactivated_at) return { robots: { index: false } }
  return businessMetadata(seller, '/marketplace')
}

export default async function MarketplacePage({
  params,
}: {
  params: { handle: string }
}) {
  const raw = decodeURIComponent(params.handle)
  const slug = raw.startsWith('@') ? raw.slice(1) : raw

  const supabase = createClient()

  const { data: seller } = await supabase
    .from('sellers')
    .select(PUBLIC_SELLER_COLUMNS)
    .eq('slug', slug)
    .single()

  if (!seller || seller.is_personal_shim) notFound()

  const { data: products } = await supabase
    .from('products')
    .select('*')
    .eq('seller_id', seller.id)
    .eq('moderation_status', 'approved')

  return <MarketplaceClient seller={seller} products={products ?? []} />
}
