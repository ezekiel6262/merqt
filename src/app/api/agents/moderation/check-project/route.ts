import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { GoogleGenAI, Type } from '@google/genai'
import { logAgentAction } from '@/lib/agents/logAgentAction'

async function imageUrlToPart(url: string) {
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    const mimeType = res.headers.get('content-type') ?? 'image/jpeg'
    const buffer = await res.arrayBuffer()
    const data = Buffer.from(buffer).toString('base64')
    return { inlineData: { mimeType, data } }
  } catch {
    return null
  }
}

export async function POST(req: Request) {
  const { userId } = auth()
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { title, description, photos } = await req.json()
  if (!title) return NextResponse.json({ error: 'title is required' }, { status: 400 })

  let parsed: { verdict: 'approved' | 'flagged'; reason: string; flaggedCategory: string | null; confidence: number | null } = {
    verdict: 'flagged',
    reason: 'Could not complete an automated safety check for this project yet.',
    flaggedCategory: 'other',
    confidence: null,
  }

  try {
    const imageParts = (
      await Promise.all((Array.isArray(photos) ? photos : []).slice(0, 6).map(imageUrlToPart))
    ).filter((p): p is { inlineData: { mimeType: string; data: string } } => p !== null)

    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! })
    const prompt = `You are a content reviewer for Merqt, a public professional reputation network in Nigeria. A member has posted a completed project to their portfolio - this is proof-of-work content, publicly visible on their profile.

Project title: "${title}"
Description: "${description ?? ''}"

Flag ONLY if the project contains or depicts one of these specific violations: explicit or adult sexual content, illegal activity or items (weapons, drugs, counterfeit goods), hate symbols or hateful content, or obvious scam/spam text (fake giveaways, phishing links, requests for bank/card details, nonsensical repeated text). Do NOT flag for vague or sparse descriptions, informal writing, or ordinary imperfect work photos - members are showing real completed jobs, often photographed casually on-site, and that is completely normal.

Respond with:
- verdict: "approved" or "flagged"
- reason: if flagged, one short sentence explaining why, written to be shown to the member. Empty string if approved.
- flaggedCategory: one of "explicit_content", "prohibited_item", "hate_content", "scam_or_spam", "other" if flagged, or "none" if approved.
- confidence: your confidence in the verdict, 0 to 1.`

    const result = await ai.models.generateContent({
      model: 'gemini-flash-latest',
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

    const raw = JSON.parse(result.text ?? '{}')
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

  await logAgentAction({
    agentName: 'moderation_agent',
    entityType: 'clerk_user',
    entityId: userId,
    actionType: 'project_check',
    input: { title, description, photoCount: (photos ?? []).length },
    output: parsed,
    confidence: parsed.confidence,
  })

  return NextResponse.json(parsed)
}
