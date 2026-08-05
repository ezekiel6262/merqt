import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { GoogleGenAI, Type } from '@google/genai'
import { logAgentAction } from '@/lib/agents/logAgentAction'
import { createAdminClient } from '@/lib/supabase/admin'

const TIP_TTL_MS = 24 * 60 * 60 * 1000

export async function POST(req: Request) {
  const { userId } = auth()
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { sellerId } = await req.json()
  if (!sellerId) return NextResponse.json({ error: 'sellerId is required' }, { status: 400 })

  const admin = createAdminClient()

  const { data: userRow } = await admin.from('users').select('id').eq('clerk_id', userId).single()
  if (!userRow) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const { data: seller } = await admin
    .from('sellers')
    .select('id, category, rating, order_count, completion_rate, growth_tip, growth_tip_generated_at')
    .eq('id', sellerId)
    .eq('user_id', userRow.id)
    .single()
  if (!seller) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const isFresh =
    seller.growth_tip &&
    seller.growth_tip_generated_at &&
    Date.now() - new Date(seller.growth_tip_generated_at).getTime() < TIP_TTL_MS

  if (isFresh) {
    return NextResponse.json({ tip: seller.growth_tip, cached: true })
  }

  const { data: products } = await admin.from('products').select('images').eq('seller_id', sellerId)
  const listingCount = products?.length ?? 0
  const listingsWithoutPhotos = (products ?? []).filter((p) => !p.images || p.images.length === 0).length

  const { data: peers } = await admin
    .from('sellers')
    .select('rating, order_count, completion_rate')
    .eq('category', seller.category)
    .is('deactivated_at', null)
    .neq('id', sellerId)

  const peerCount = peers?.length ?? 0
  const avg = (key: 'rating' | 'order_count' | 'completion_rate') =>
    peerCount > 0 ? peers!.reduce((sum, p) => sum + Number(p[key] ?? 0), 0) / peerCount : null

  let tip = seller.growth_tip ?? ''

  try {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! })
    const prompt = `You are a growth coach for sellers on Merqt, a trade marketplace in Nigeria. Give this seller ONE short, specific, actionable tip to improve their business on the platform, based on their own numbers compared to similar sellers.

This seller (category: ${seller.category}):
- Rating: ${Number(seller.rating).toFixed(1)} out of 5
- Completed orders: ${seller.order_count}
- Completion rate: ${Math.round(seller.completion_rate)}%
- Listings: ${listingCount} total, ${listingsWithoutPhotos} with no photo

${peerCount > 0 ? `Other sellers in the same category (${peerCount} of them) average:
- Rating: ${avg('rating')?.toFixed(1)}
- Completed orders: ${avg('order_count')?.toFixed(1)}
- Completion rate: ${Math.round(avg('completion_rate') ?? 0)}%` : 'No other sellers in this category yet to compare against - base the tip on their own numbers alone.'}

Rules: one sentence, specific and actionable (not generic encouragement like "keep up the good work"), friendly but direct tone. If they have listings with no photo, that is usually the single highest-impact fix - prioritize it unless something else clearly matters more.`

    const result = await ai.models.generateContent({
      model: 'gemini-flash-latest',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: { tip: { type: Type.STRING } },
          required: ['tip'],
        },
      },
    })

    const raw = JSON.parse(result.text ?? '{}')
    if (typeof raw.tip === 'string' && raw.tip.trim()) {
      tip = raw.tip.trim()
      await admin
        .from('sellers')
        .update({ growth_tip: tip, growth_tip_generated_at: new Date().toISOString() })
        .eq('id', sellerId)
    }
  } catch (err) {
    // Fails open - informational only, keep serving the last cached tip if any.
    console.error('Growth tip generation failed:', err)
  }

  await logAgentAction({
    agentName: 'seller_growth_agent',
    entityType: 'seller',
    entityId: sellerId,
    actionType: 'growth_tip',
    input: { category: seller.category, listingCount, listingsWithoutPhotos, peerCount },
    output: { tip },
    confidence: null,
  })

  return NextResponse.json({ tip, cached: false })
}
