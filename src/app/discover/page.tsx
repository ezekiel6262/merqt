import { createClient } from '@/lib/supabase/server'
import { PUBLIC_SELLER_COLUMNS } from '@/lib/sellerColumns'
import { STATES } from '@/lib/places'
import { GROUPS, TRADES, groupOf } from '@/lib/trades'
import { DiscoverClient } from './DiscoverClient'

export const dynamic = 'force-dynamic'

type Params = Record<string, string | string[] | undefined>

export default async function DiscoverPage({ searchParams }: { searchParams: Params }) {
  const param = (key: string) => (typeof searchParams[key] === 'string' ? (searchParams[key] as string).slice(0, 100) : '')
  const trade = TRADES.includes(param('trade')) ? param('trade') : null
  const category = trade ? groupOf(trade)! : GROUPS.includes(param('category')) ? param('category') : ''
  const state = STATES.includes(param('state')) ? param('state') : ''

  const supabase = createClient()

  const { data: sellers } = await supabase
    .from('sellers')
    .select(PUBLIC_SELLER_COLUMNS)
    .is('deactivated_at', null)
    .eq('is_personal_shim', false)
    .order('rating', { ascending: false })

  const { data: people } = await supabase
    .from('users')
    .select('id, name, slug, avatar_url, headline, skills, bio, category, trade, state, area, service_areas, service_radius_km, latitude, longitude, years_experience, reputation_score, reputation_tier, created_at')
    .or('headline.not.is.null,category.not.is.null')
    .not('slug', 'is', null)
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
      initial={{ q: param('q'), category, trade, state, area: state && param('area'), near: param('near') === '1' }}
    />
  )
}
