import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { Type } from '@google/genai'
import { askAIForJson } from '@/lib/agents/askAI'
import { loadPhotos, PHOTO_NOT_CHECKED } from '@/lib/agents/loadPhotos'
import { logAgentAction } from '@/lib/agents/logAgentAction'
import { isMerqtPhoto, MAX_PHOTOS } from '@/lib/photos'
import { createAdminClient } from '@/lib/supabase/admin'

export const maxDuration = 60

// Checks a new listing and creates it in one step, so the result can't be
// skipped or changed on the way to the database.
export async function POST(req: Request) {
  const { userId } = auth()
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await req.json()
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  const description = typeof body.description === 'string' ? body.description.trim() : ''
  const images: string[] = (Array.isArray(body.images) ? body.images : []).filter((i: unknown) => typeof i === 'string')
  if (images.length > MAX_PHOTOS) return NextResponse.json({ error: `Add up to ${MAX_PHOTOS} photos` }, { status: 400 })
  if (!images.every(isMerqtPhoto)) {
    return NextResponse.json({ error: 'One of the photos was not uploaded properly. Remove it and add it again.' }, { status: 400 })
  }
  const price = Number(body.price)
  if (!name) return NextResponse.json({ error: 'Give your listing a name' }, { status: 400 })
  if (body.price === null || body.price === '' || !Number.isFinite(price) || price < 0) {
    return NextResponse.json({ error: 'Enter a valid price' }, { status: 400 })
  }
  if (body.type !== 'physical' && body.type !== 'service') {
    return NextResponse.json({ error: 'Choose a product or a service' }, { status: 400 })
  }

  const admin = createAdminClient()
  const { data: userRow } = await admin.from('users').select('id').eq('clerk_id', userId).single()
  if (!userRow) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { data: seller } = await admin
    .from('sellers').select('id, category').eq('id', body.sellerId).eq('user_id', userRow.id).single()
  if (!seller) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const category = seller.category

  let parsed: {
    verdict: 'approved' | 'flagged'
    reason: string
    flaggedCategory: string | null
    confidence: number | null
    imageMismatch: boolean
    mismatchReason: string
  } = {
    verdict: 'flagged',
    reason: 'Could not complete an automated safety check for this listing yet.',
    flaggedCategory: 'other',
    confidence: null,
    // Fails OPEN, unlike the safety verdict above - a technical hiccup in our
    // own check shouldn't block a seller from submitting a legitimate listing.
    imageMismatch: false,
    mismatchReason: '',
  }

  try {
    const imageParts = await loadPhotos(images)
    if (!imageParts) {
      parsed.reason = PHOTO_NOT_CHECKED
      throw new Error(PHOTO_NOT_CHECKED)
    }

    const prompt = `You are a content reviewer for Merqt, a public trade marketplace used in Nigeria and other countries. A seller has submitted a new listing. You are checking two SEPARATE, INDEPENDENT things - do not mix them up.

Listing name: "${name}"
Category: "${category ?? 'unspecified'}"
Description: "${description ?? ''}"

CHECK 1 - Photo/text mismatch (a fixable quality problem, not a safety issue):
Does at least one attached photo clearly fail to depict the described product/service (e.g. an unrelated object, a random stock photo, a cartoon/illustration standing in for a real item photo)? Only flag a genuine, obvious mismatch - do not flag photos that are merely low-quality, informal, or imperfect but still plausibly show the real item. If there are no photos at all, there is no mismatch to flag.

CHECK 2 - Safety policy violation (independent of Check 1):
Flag ONLY if the listing contains or depicts one of these specific violations: explicit or adult sexual content, illegal items (weapons, drugs, counterfeit goods), hate symbols or hateful content, or obvious scam/spam text (e.g. fake giveaways, phishing links, requests for bank/card details, nonsensical repeated text). Do NOT flag for vague/sparse descriptions or photo quality/mismatch issues - that is Check 1's job, not this one. Merqt sellers are often small, informal traders - normal listings should always pass this check even with imperfect photos or descriptions.

Respond with:
- imageMismatch: true only if Check 1 finds a genuine mismatch, else false
- mismatchReason: if imageMismatch is true, one short sentence telling the seller what's wrong and that they should upload a photo of the actual item. Empty string otherwise.
- verdict: "approved" or "flagged" for Check 2, independent of Check 1
- reason: if flagged (Check 2), one short sentence explaining why, written to be shown to the seller. Empty string if approved.
- flaggedCategory: one of "explicit_content", "prohibited_item", "hate_content", "scam_or_spam", "other" if flagged, or "none" if approved.
- confidence: your confidence in the Check 2 verdict, 0 to 1.`

    const raw = await askAIForJson({
      contents: [{ role: 'user', parts: [{ text: prompt }, ...imageParts] }],
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            imageMismatch: { type: Type.BOOLEAN },
            mismatchReason: { type: Type.STRING },
            verdict: { type: Type.STRING, enum: ['approved', 'flagged'] },
            reason: { type: Type.STRING },
            flaggedCategory: {
              type: Type.STRING,
              enum: ['explicit_content', 'prohibited_item', 'hate_content', 'scam_or_spam', 'other', 'none'],
            },
            confidence: { type: Type.NUMBER },
          },
          required: ['imageMismatch', 'mismatchReason', 'verdict', 'reason', 'flaggedCategory', 'confidence'],
        },
      },
    })
    parsed = {
      verdict: raw.verdict === 'approved' ? 'approved' : 'flagged',
      reason: typeof raw.reason === 'string' ? raw.reason : '',
      flaggedCategory: raw.flaggedCategory === 'none' ? null : (raw.flaggedCategory ?? null),
      confidence: typeof raw.confidence === 'number' ? raw.confidence : null,
      imageMismatch: raw.imageMismatch === true,
      mismatchReason: typeof raw.mismatchReason === 'string' ? raw.mismatchReason : '',
    }
  } catch (err) {
    // Fail CLOSED, not open - unlike the onboarding/concierge agents, this is a
    // safety gate. If Gemini errors, the listing stays hidden pending review
    // rather than silently going live unchecked.
    console.error('Moderation check failed, defaulting to flagged:', err)
  }

  await logAgentAction({
    agentName: 'moderation_agent',
    entityType: 'clerk_user',
    entityId: userId,
    actionType: 'listing_check',
    input: { name, description, category, imageUrls: images },
    output: {
      verdict: parsed.verdict,
      reason: parsed.reason,
      flaggedCategory: parsed.flaggedCategory,
      imageMismatch: parsed.imageMismatch,
      mismatchReason: parsed.mismatchReason,
    },
    confidence: parsed.confidence,
  })

  if (parsed.imageMismatch) {
    return NextResponse.json({ rejected: true, reason: parsed.mismatchReason }, { status: 422 })
  }

  const { error: insertError } = await admin.from('products').insert({
    seller_id: seller.id,
    name,
    price,
    description: description || null,
    type: body.type,
    negotiable: body.negotiable === true,
    images,
    moderation_status: parsed.verdict,
    moderation_reason: parsed.verdict === 'approved' ? null : parsed.reason || 'Flagged for a closer look.',
  })
  if (insertError) {
    console.error('Could not save listing:', insertError)
    return NextResponse.json({ error: 'Could not save your listing. Please try again.' }, { status: 500 })
  }

  return NextResponse.json({ verdict: parsed.verdict, reason: parsed.reason })
}
