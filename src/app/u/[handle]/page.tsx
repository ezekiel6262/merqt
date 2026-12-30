import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { UserProfileClient } from './UserProfileClient'

export default async function UserProfilePage({
  params,
}: {
  params: { handle: string }
}) {
  const raw = decodeURIComponent(params.handle)
  const slug = raw.startsWith('@') ? raw.slice(1) : raw

  const supabase = createClient()

  const { data: profileUser } = await supabase
    .from('users')
    .select('id, clerk_id, name, avatar_url, cover_photo_url, bio, headline, skills, years_experience, certifications, service_radius_km, category, trade, state, area, service_areas, network_visible, order_count, previous_name, previous_name_until, reputation_score, reputation_tier, created_at')
    .eq('slug', slug)
    .single()

  if (!profileUser) notFound()

  const { data: sellers } = await supabase
    .from('sellers')
    .select('slug, business_name')
    .eq('user_id', profileUser.id)
    .eq('is_personal_shim', false)
    .order('created_at', { ascending: true })
    .limit(1)

  return <UserProfileClient profileUser={profileUser} seller={sellers?.[0] ?? null} />
}
