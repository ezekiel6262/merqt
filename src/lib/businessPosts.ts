import type { SupabaseClient } from '@supabase/supabase-js'

export type PostKind = 'offer' | 'need'
export const KIND_LABEL: Record<PostKind, string> = { offer: 'Offers', need: 'Looking for' }

// Words that describe an item without saying what it is. Matching on these
// would pair fresh ginger with fresh fish.
const VAGUE = new Set([
  'a', 'an', 'the', 'and', 'or', 'of', 'for', 'to', 'in', 'with', 'my', 'we', 'fresh', 'dried', 'dry', 'raw', 'quality', 'good', 'best', 'new', 'used',
  'bulk', 'large', 'small', 'local', 'organic', 'buyer', 'seller', 'supplier', 'supply', 'supplies', 'service', 'services', 'product', 'products', 'food', 'goods', 'farm', 'nigerian',
])

function singular(word: string) {
  if (word.length > 4 && word.endsWith('ies')) return word.slice(0, -3) + 'y'
  if (word.length > 4 && /(ch|sh|x|ss|to)es$/.test(word)) return word.slice(0, -2)
  return word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word
}

export function cleanTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const tags = raw
    .filter((t): t is string => typeof t === 'string')
    .map((t) => t.toLowerCase().replace(new RegExp('[^\\p{L}\\p{N} -]+', 'gu'), ' ').trim().split(/\s+/).map(singular).join(' '))
    .filter((t) => t.length >= 2 && t.length <= 40 && !VAGUE.has(t))
  return Array.from(new Set(tags)).slice(0, 12)
}

// Used when the AI is unavailable, so an approved post can still match.
export const tagsFromItem = (item: string) => cleanTags(item.split(/[\s,/&]+/))

export async function openBusinessConversation(
  supabase: SupabaseClient,
  me: { userId: string; sellerIds: string[] },
  them: { sellerId: string; userId: string }
): Promise<string> {
  // They may already have written to one of my businesses - keep one thread.
  if (me.sellerIds.length > 0) {
    const { data } = await supabase.from('conversations').select('id')
      .eq('buyer_id', them.userId).in('seller_id', me.sellerIds).limit(1).maybeSingle()
    if (data) return data.id
  }
  const { data: existing } = await supabase.from('conversations').select('id')
    .eq('buyer_id', me.userId).eq('seller_id', them.sellerId).maybeSingle()
  if (existing) return existing.id
  const { data: created, error } = await supabase.from('conversations')
    .insert({ buyer_id: me.userId, seller_id: them.sellerId }).select('id').single()
  if (error) throw error
  return created.id
}
