import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { GoogleGenAI, Type } from '@google/genai'
import { logAgentAction } from '@/lib/agents/logAgentAction'

type CandidatePost = { id: string; isSeller: boolean; category: string | null; hoursAgo: number; excerpt: string }

export async function POST(req: Request) {
  const { userId } = auth()
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { posts, interests } = (await req.json()) as {
    posts: CandidatePost[]
    interests: { followedCategories: string[]; ownCategory: string | null }
  }
  if (!Array.isArray(posts) || posts.length === 0) return NextResponse.json({ order: [] })

  let order: string[] = posts.map((p) => p.id)

  try {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! })
    const candidateList = posts
      .map((p, i) => `${i + 1}. id=${p.id} | ${p.isSeller ? 'business' : 'buyer'} | category=${p.category ?? 'none'} | posted ${p.hoursAgo}h ago | "${p.excerpt}"`)
      .join('\n')

    const prompt = `You are ranking a social feed for a Merqt user (a trade marketplace in Nigeria).
Viewer's interests: follows businesses in these categories: ${interests.followedCategories.join(', ') || 'none'}. ${interests.ownCategory ? `They run a business in "${interests.ownCategory}".` : 'They are a buyer with no business of their own.'}

Candidate posts, newest first:
${candidateList}

Reorder these by how relevant/interesting they would be to this specific viewer, while still generally favoring recent posts - do not bury something posted minutes ago beneath something a week old just for a small relevance edge. Return the post ids in your recommended order, most relevant first, including every id exactly once.`

    const result = await ai.models.generateContent({
      model: 'gemini-flash-latest',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: { order: { type: Type.ARRAY, items: { type: Type.STRING } } },
          required: ['order'],
        },
      },
    })

    const raw = JSON.parse(result.text ?? '{}')
    if (Array.isArray(raw.order) && raw.order.length > 0) {
      const validIds = new Set(posts.map((p) => p.id))
      const cleaned = raw.order.filter((id: string) => validIds.has(id))
      // Anything Gemini dropped gets appended in its original recency order,
      // so a malformed response can never make a post silently disappear.
      const missing = order.filter((id) => !cleaned.includes(id))
      order = [...cleaned, ...missing]
    }
  } catch (err) {
    // Fails open - the client already has a recency-ordered feed to fall back to.
    console.error('Feed rerank failed, falling back to recency:', err)
  }

  await logAgentAction({
    agentName: 'feed_curation_agent',
    entityType: 'clerk_user',
    entityId: userId,
    actionType: 'feed_rerank',
    input: { postCount: posts.length, interests },
    output: { order },
    confidence: null,
  })

  return NextResponse.json({ order })
}
