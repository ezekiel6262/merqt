import { createClient } from '@/lib/supabase/server'
import { PUBLIC_SELLER_COLUMNS } from '@/lib/sellerColumns'
import { DiscoverClient } from './DiscoverClient'

export const dynamic = 'force-dynamic'

export default async function DiscoverPage() {
  const supabase = createClient()

  const { data: sellers } = await supabase
    .from('sellers')
    .select(PUBLIC_SELLER_COLUMNS)
    .is('deactivated_at', null)
    .eq('is_personal_shim', false)
    .order('rating', { ascending: false })

  const { data: people } = await supabase
    .from('users')
    .select('id, name, slug, avatar_url, headline, skills, years_experience, reputation_score, reputation_tier, created_at')
    .not('headline', 'is', null)
    .order('reputation_score', { ascending: false })

  const { data: peopleProjects } = await supabase
    .from('projects')
    .select('user_id, photos')
    .eq('moderation_status', 'approved')
    .order('created_at', { ascending: false })
    .limit(300)

  return (
    <DiscoverClient
      sellers={sellers ?? []}
      people={people ?? []}
      peopleProjects={peopleProjects ?? []}
    />
  )
}
