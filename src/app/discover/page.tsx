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

  // Only businesses are listed. A personal profile is just the person.
  const { data: sellers } = await supabase
    .from('sellers')
    .select(PUBLIC_SELLER_COLUMNS)
    .is('deactivated_at', null)
    .eq('is_personal_shim', false)
    .order('rating', { ascending: false })

  return (
    <DiscoverClient
      sellers={sellers ?? []}
      initial={{ q: param('q'), category, trade, state, area: state && param('area'), near: param('near') === '1' }}
    />
  )
}
