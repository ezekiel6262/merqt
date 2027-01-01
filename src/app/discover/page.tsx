import { createClient } from '@/lib/supabase/server'
import { PUBLIC_SELLER_COLUMNS } from '@/lib/sellerColumns'
import { DEFAULT_COUNTRY, isCountry } from '@/lib/countries'
import { STATES } from '@/lib/places'
import { visitorCountry } from '@/lib/visitorCountry'
import { GROUPS, TRADES, groupOf } from '@/lib/trades'
import { DiscoverClient } from './DiscoverClient'

export const dynamic = 'force-dynamic'

type Params = Record<string, string | string[] | undefined>

export default async function DiscoverPage({ searchParams }: { searchParams: Params }) {
  const param = (key: string) => (typeof searchParams[key] === 'string' ? (searchParams[key] as string).slice(0, 100) : '')
  const trade = TRADES.includes(param('trade')) ? param('trade') : null
  const category = trade ? groupOf(trade)! : GROUPS.includes(param('category')) ? param('category') : ''
  const near = param('near') === '1'
  // Older links only name a state, which is always a Nigerian one.
  const asked = param('country') || (STATES.includes(param('state')) ? DEFAULT_COUNTRY : '')

  const supabase = createClient()

  // Only businesses are listed. A personal profile is just the person.
  const { data: sellers } = await supabase
    .from('sellers')
    .select(PUBLIC_SELLER_COLUMNS)
    .is('deactivated_at', null)
    .eq('is_personal_shim', false)
    .order('rating', { ascending: false })

  // Start with the visitor's own country, if anyone there is on Merqt yet.
  const here = visitorCountry()
  const country = near ? '' : isCountry(asked) ? asked : !asked && sellers?.some((s) => s.country === here) ? here : ''
  const named = param('state').replace(/,/g, '').trim()
  const state = country && (country !== DEFAULT_COUNTRY || STATES.includes(named)) ? named : ''

  return (
    <DiscoverClient
      sellers={sellers ?? []}
      initial={{ q: param('q'), category, trade, country, state, area: state && param('area'), near }}
    />
  )
}
