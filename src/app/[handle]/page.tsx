import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { PUBLIC_SELLER_COLUMNS } from '@/lib/sellerColumns'
import { businessMetadata } from '@/lib/share'
import { fullNumber } from '@/lib/phone'
import { computeExtendedBadgeSignals } from '@/lib/sellerStats'
import { Card } from '@/components/ui/Card'
import { ProfileClient } from './ProfileClient'

export async function generateMetadata({ params }: { params: { handle: string } }): Promise<Metadata> {
  const slug = decodeURIComponent(params.handle).replace(/^@/, '')
  const { data: seller } = await createClient().from('sellers').select(PUBLIC_SELLER_COLUMNS).eq('slug', slug).single()
  if (!seller || seller.is_personal_shim || seller.deactivated_at) return { robots: { index: false } }
  return businessMetadata(seller)
}

export default async function ProfilePage({
  params,
}: {
  params: { handle: string }
}) {
  // The handle comes in as "%40zekfabrics" or "@zekfabrics" - strip the @
  const raw = decodeURIComponent(params.handle)
  const slug = raw.startsWith('@') ? raw.slice(1) : raw

  const supabase = createClient()

  const { data: seller } = await supabase
    .from('sellers')
    .select(PUBLIC_SELLER_COLUMNS)
    .eq('slug', slug)
    .single()

  if (!seller || seller.is_personal_shim) notFound()

  if (seller.deactivated_at) {
    return (
      <div className="min-h-screen bg-merqt-bg py-8 px-5 flex items-center justify-center">
        <Card className="p-6 max-w-sm text-center">
          <p className="text-sm text-merqt-text-muted">This business is no longer active on Merqt.</p>
        </Card>
      </div>
    )
  }

  const { data: reviews } = await supabase
    .from('reviews')
    .select('*, buyer:users(name), product:products(name)')
    .eq('seller_id', seller.id)
    .eq('hidden', false)
    .order('created_at', { ascending: false })

  const { data: businessPosts } = await supabase
    .from('business_posts')
    .select('id, kind, item, quantity')
    .eq('seller_id', seller.id).eq('active', true).eq('moderation_status', 'approved')
    .order('created_at', { ascending: false })

  const badgeSignals = await computeExtendedBadgeSignals(seller.id)

  return <ProfileClient seller={seller} whatsappNumber={fullNumber(seller.whatsapp, seller.country)} reviews={reviews ?? []} businessPosts={businessPosts ?? []} badgeSignals={badgeSignals} />
}
