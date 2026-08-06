import type { SupabaseClient } from '@supabase/supabase-js'

// Resolves the caller's own seller_id for attaching a project to - reuses a
// real business if they have one, or creates an invisible "shim" seller the
// first time someone with no business posts proof of work. The shim exists
// purely so the existing messaging/order/review machinery (all keyed off
// seller_id) keeps working unchanged - see merqt-proof-of-work-migration.sql.
export async function resolveOrCreateOwnSellerId(
  supabase: SupabaseClient,
  userId: string,
  displayName: string
): Promise<string> {
  const { data: existing } = await supabase
    .from('sellers')
    .select('id, is_personal_shim')
    .eq('user_id', userId)
    .order('is_personal_shim', { ascending: true })
    .limit(1)
    .maybeSingle()

  if (existing) return existing.id

  const slug = `_shim-${crypto.randomUUID().slice(0, 12)}`
  const { data: created, error } = await supabase
    .from('sellers')
    .insert({
      user_id: userId,
      business_name: displayName || 'Merqt member',
      slug,
      category: 'Other',
      city: 'Unspecified',
      is_personal_shim: true,
    })
    .select('id')
    .single()

  if (error || !created) throw error ?? new Error('Could not set up your profile for hiring')
  return created.id
}

// Looks up (never creates) a seller_id to message a given person through -
// only the profile owner's own project-posting flow creates a shim seller,
// so someone with zero projects simply has no seller_id to message yet.
export async function resolveSellerIdForMessaging(
  supabase: SupabaseClient,
  targetUserId: string
): Promise<string | null> {
  const { data } = await supabase
    .from('sellers')
    .select('id')
    .eq('user_id', targetUserId)
    .order('is_personal_shim', { ascending: true })
    .limit(1)
    .maybeSingle()
  return data?.id ?? null
}
