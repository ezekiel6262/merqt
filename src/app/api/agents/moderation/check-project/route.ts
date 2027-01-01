import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { Type } from '@google/genai'
import { askAIForJson } from '@/lib/agents/askAI'
import { loadPhotos, PHOTO_NOT_CHECKED } from '@/lib/agents/loadPhotos'
import { logAgentAction } from '@/lib/agents/logAgentAction'
import { MAX_PHOTOS } from '@/lib/photos'
import { createAdminClient } from '@/lib/supabase/admin'

export const maxDuration = 60

export async function POST(req: Request) {
  const { userId } = auth()
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { projectId } = await req.json()
  if (!projectId) return NextResponse.json({ error: 'projectId is required' }, { status: 400 })

  const admin = createAdminClient()
  const { data: userRow } = await admin.from('users').select('id').eq('clerk_id', userId).single()
  if (!userRow) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  // A reason means this version was already checked: asking again could be
  // used to keep trying until the AI lets something through.
  const { data: project } = await admin
    .from('projects').select('id, title, description, photos')
    .eq('id', projectId).eq('user_id', userRow.id)
    .eq('moderation_status', 'flagged').is('moderation_reason', null).maybeSingle()
  if (!project) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { title, description, photos } = project

  let parsed: { verdict: 'approved' | 'flagged'; reason: string; flaggedCategory: string | null; confidence: number | null } = {
    verdict: 'flagged',
    reason: 'Could not complete an automated safety check for this project yet.',
    flaggedCategory: 'other',
    confidence: null,
  }

  try {
    if ((photos ?? []).length > MAX_PHOTOS) {
      parsed.reason = `Projects can have up to ${MAX_PHOTOS} photos.`
      throw new Error('Too many photos')
    }
    const imageParts = await loadPhotos(photos ?? [])
    if (!imageParts) {
      parsed.reason = PHOTO_NOT_CHECKED
      throw new Error(PHOTO_NOT_CHECKED)
    }

    const prompt = `You are a content reviewer for Merqt, a public professional reputation network used in Nigeria and other countries. A member has posted a completed project to their portfolio - this is proof-of-work content, publicly visible on their profile.

Project title: "${title}"
Description: "${description ?? ''}"

Flag ONLY if the project contains or depicts one of these specific violations: explicit or adult sexual content, illegal activity or items (weapons, drugs, counterfeit goods), hate symbols or hateful content, or obvious scam/spam text (fake giveaways, phishing links, requests for bank/card details, nonsensical repeated text). Do NOT flag for vague or sparse descriptions, informal writing, or ordinary imperfect work photos - members are showing real completed jobs, often photographed casually on-site, and that is completely normal.

Respond with:
- verdict: "approved" or "flagged"
- reason: if flagged, one short sentence explaining why, written to be shown to the member. Empty string if approved.
- flaggedCategory: one of "explicit_content", "prohibited_item", "hate_content", "scam_or_spam", "other" if flagged, or "none" if approved.
- confidence: your confidence in the verdict, 0 to 1.`

    const raw = await askAIForJson({
      contents: [{ role: 'user', parts: [{ text: prompt }, ...imageParts] }],
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            verdict: { type: Type.STRING, enum: ['approved', 'flagged'] },
            reason: { type: Type.STRING },
            flaggedCategory: {
              type: Type.STRING,
              enum: ['explicit_content', 'prohibited_item', 'hate_content', 'scam_or_spam', 'other', 'none'],
            },
            confidence: { type: Type.NUMBER },
          },
          required: ['verdict', 'reason', 'flaggedCategory', 'confidence'],
        },
      },
    })
    parsed = {
      verdict: raw.verdict === 'approved' ? 'approved' : 'flagged',
      reason: typeof raw.reason === 'string' ? raw.reason : '',
      flaggedCategory: raw.flaggedCategory === 'none' ? null : (raw.flaggedCategory ?? null),
      confidence: typeof raw.confidence === 'number' ? raw.confidence : null,
    }
  } catch (err) {
    // Fails closed, matching the listing moderation agent - a technical
    // hiccup leaves the project pending review rather than silently public.
    console.error('Project moderation check failed, defaulting to flagged:', err)
  }

  // They may have edited it while it was being checked. Then this result is for
  // something else, and the edit waits for review.
  const { data: current } = await admin
    .from('projects').select('title, description, photos').eq('id', project.id).maybeSingle()
  if (JSON.stringify([current?.title, current?.description, current?.photos]) !== JSON.stringify([title, description, photos])) {
    return NextResponse.json({ error: 'This project changed while it was being checked' }, { status: 409 })
  }

  let save = admin.from('projects').update({
    moderation_status: parsed.verdict,
    moderation_reason: parsed.verdict === 'approved' ? null : parsed.reason || 'Flagged for a closer look.',
  }).eq('id', project.id)
  // Approve only these exact photos, even if they change at this very moment.
  if (parsed.verdict === 'approved') {
    save = photos ? save.eq('photos', `{${photos.map((p: string) => JSON.stringify(p)).join(',')}}`) : save.is('photos', null)
  }
  const { error: saveError } = await save
  if (saveError) {
    console.error('Could not save project moderation result:', saveError)
    return NextResponse.json({ error: 'Could not save the check' }, { status: 500 })
  }

  await logAgentAction({
    agentName: 'moderation_agent',
    entityType: 'clerk_user',
    entityId: userId,
    actionType: 'project_check',
    input: { projectId: project.id, title, description, photoCount: (photos ?? []).length },
    output: parsed,
    confidence: parsed.confidence,
  })

  return NextResponse.json(parsed)
}
