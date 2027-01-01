import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { Type } from '@google/genai'
import { askAIForJson, QUICK } from '@/lib/agents/askAI'
import { logAgentAction } from '@/lib/agents/logAgentAction'
import { checkRateLimit } from '@/lib/agents/rateLimit'
import { GROUPS, TRADES, groupOf } from '@/lib/trades'
import { COUNTRIES, DEFAULT_COUNTRY, countryName, isCountry } from '@/lib/countries'
import { STATES } from '@/lib/places'
import { visitorCountry } from '@/lib/visitorCountry'

export const maxDuration = 60

export async function POST(req: Request) {
  const { userId } = auth()

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  const allowed = await checkRateLimit(`concierge:${ip}`)
  if (!allowed) {
    return NextResponse.json({ error: 'Too many searches - please wait a moment and try again.' }, { status: 429 })
  }

  const { query, country: looking } = await req.json()
  if (!query || typeof query !== 'string' || query.trim().length < 3) {
    return NextResponse.json({ error: 'query is required' }, { status: 400 })
  }

  let parsed = {
    category: null as string | null,
    trade: null as string | null,
    country: null as string | null,
    state: null as string | null,
    area: null as string | null,
    keywords: [] as string[],
    explanation: 'Showing results matching your keywords.',
  }

  const home = (isCountry(looking) && looking) || visitorCountry(req.headers) || DEFAULT_COUNTRY

  try {
    const prompt = `You are a search-intent parser for Merqt, a trade marketplace used in many countries, where buyers browse a directory of sellers/service providers.
A buyer typed this free-text search: "${query}"
The buyer is probably in ${countryName(home)}. Use that only to settle a place name that exists in more than one country.

Merqt's fixed trades are: ${TRADES.join(', ')}.
Merqt's broader categories are: ${GROUPS.join(', ')}.
Nigeria's states are: ${STATES.join(', ')}.

Extract structured search intent from the buyer's text:
- trade: the single best-matching trade from the fixed list, or "null" if none clearly fits. Never invent one.
- category: the single best-matching Merqt category from the fixed list, or "null" if nothing in the text maps to one of them. Never invent a category outside this list.
- country: the two-letter ISO code of the country the place they named is in ("Lekki" is NG, "Accra" is GH, "London" is GB unless they say otherwise), or "null" if they named no place. Never guess a country when no place is mentioned.
- state: in Nigeria, the state from the fixed list, including when they only name a town or area inside it ("Lekki" is in Lagos, "Wuse" is in Abuja (FCT)). In any other country, the city, including when they only name an area inside it ("Osu" is in Accra, "Peckham" is in London). "null" if they only named a country or no place.
- area: the smaller town or area they named, e.g. "Lekki" or "Osu", or "null" if they only named a country, state or city, or no place.
- keywords: 2-5 short lowercase words or phrases from the buyer's intent (e.g. the service type, occasion, or descriptive terms) useful for matching against a seller's bio and business name. Do not include the place, trade or category name itself as a keyword if already captured above.
- explanation: one short, friendly sentence (under 20 words) telling the buyer what you searched for, e.g. "Showing photographers in Lekki, Lagos." Written for the buyer, not a debug log. If trade, category and country are all "null", write a sentence acknowledging you're showing keyword matches instead.

Only extract what the fixed lists and buyer's own words support. Never fabricate a price, date, or rating filter - Merqt's current search cannot check those.`

    const raw = await askAIForJson({
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            trade: { type: Type.STRING, enum: [...TRADES, 'null'] },
            category: { type: Type.STRING, enum: [...GROUPS, 'null'] },
            country: { type: Type.STRING, enum: [...COUNTRIES.map((c) => c.code), 'null'] },
            state: { type: Type.STRING },
            area: { type: Type.STRING },
            keywords: { type: Type.ARRAY, items: { type: Type.STRING } },
            explanation: { type: Type.STRING },
          },
          required: ['trade', 'category', 'country', 'state', 'area', 'keywords', 'explanation'],
        },
      },
    }, QUICK)
    const trade = TRADES.includes(raw.trade) ? raw.trade : null
    const words = (value: unknown) => (typeof value === 'string' && value !== 'null' ? value.replace(/,/g, '').trim().slice(0, 60) : '') || null
    const country = isCountry(raw.country) ? raw.country : STATES.includes(raw.state) ? DEFAULT_COUNTRY : null
    const named = country && words(raw.state)
    const state = country === DEFAULT_COUNTRY && !STATES.includes(named ?? '') ? null : named
    parsed = {
      trade,
      category: trade ? groupOf(trade) : GROUPS.includes(raw.category) ? raw.category : null,
      country,
      state,
      area: state && words(raw.area),
      keywords: Array.isArray(raw.keywords) ? raw.keywords.slice(0, 5) : [query],
      explanation: typeof raw.explanation === 'string' ? raw.explanation : parsed.explanation,
    }
  } catch (err) {
    // Fail open toward plain keyword matching - a Gemini outage or transient
    // 503 must not break the buyer's ability to search at all.
    console.error('Concierge search_parse failed:', err)
    parsed.keywords = [query]
  }

  await logAgentAction({
    agentName: 'concierge_agent',
    entityType: 'clerk_user',
    entityId: userId ?? null,
    actionType: 'search_parse',
    input: { query },
    output: parsed,
    confidence: null,
  })

  return NextResponse.json(parsed)
}
