import type { SupabaseClient } from '@supabase/supabase-js'

// Finds the chat between a client and a business, or starts one.
export async function openConversation(supabase: SupabaseClient, buyerId: string, sellerId: string): Promise<string> {
  const { data: existing } = await supabase
    .from('conversations').select('id').eq('buyer_id', buyerId).eq('seller_id', sellerId).limit(1).maybeSingle()
  if (existing) return existing.id

  const { data: created, error } = await supabase
    .from('conversations').insert({ buyer_id: buyerId, seller_id: sellerId }).select('id').single()
  if (error) throw error
  return created.id
}
