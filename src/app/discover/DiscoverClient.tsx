'use client'
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { computeTrustBadges } from '@/lib/badges'
import { SearchPlace, distanceText, locationLabel, matchPlace, nearestPlace, placeLabel, pointFor } from '@/lib/places'
import { TradeChoice, matchesText } from '@/lib/trades'
import { useGeolocation } from '@/lib/useGeolocation'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Avatar } from '@/components/ui/Avatar'
import { TradeSelect } from '@/components/shared/TradeSelect'
import { PlaceFields } from '@/components/shared/PlaceFields'

type Sort = 'recommended' | 'rating' | 'orders'
type DirectoryFilter = 'all' | 'businesses' | 'people'
export type InitialSearch = { q: string; category: string; trade: string | null; state: string; area: string; near: boolean }

const PILL = 'px-3 py-1.5 rounded-pill border border-merqt-border bg-merqt-surface text-xs text-merqt-text whitespace-nowrap'

const REPUTATION_TONE: Record<string, string> = {
  New: 'bg-merqt-bg border border-merqt-border text-merqt-text-muted',
  Emerging: 'bg-merqt-indigo-soft text-merqt-indigo-dark',
  Skilled: 'bg-merqt-indigo-soft text-merqt-indigo-dark',
  Expert: 'bg-merqt-ochre-soft text-merqt-ochre-dark',
  Master: 'bg-merqt-ochre-dark text-merqt-surface',
}

export function DiscoverClient({
  sellers,
  people,
  peopleProjects,
  initial,
}: {
  sellers: any[]
  people: any[]
  peopleProjects: any[]
  initial: InitialSearch
}) {
  const [directoryFilter, setDirectoryFilter] = useState<DirectoryFilter>('all')
  const [search, setSearch] = useState(initial.q)
  const [choice, setChoice] = useState<TradeChoice>({ category: initial.category, trade: initial.trade })
  const [state, setState] = useState(initial.state)
  const [area, setArea] = useState(initial.area)
  const [nearMe, setNearMe] = useState(initial.near)
  const [sort, setSort] = useState<Sort>('recommended')
  const [verifiedOnly, setVerifiedOnly] = useState(false)
  const [availableNowOnly, setAvailableNowOnly] = useState(false)
  const [radiusKm, setRadiusKm] = useState(15)

  const { myLocation, locationStatus, requestLocation } = useGeolocation()

  const [asking, setAsking] = useState(false)
  const [explanation, setExplanation] = useState('')
  const [keywords, setKeywords] = useState<string[]>([])

  useEffect(() => {
    if (initial.near) requestLocation()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function clearAnswer() { setExplanation(''); setKeywords([]) }

  function searchNearMe() {
    clearAnswer()
    setNearMe(true); setState(''); setArea('')
    if (!myLocation) requestLocation()
  }

  // Turns a sentence into filters. If it can't, typing still filters the list.
  async function ask() {
    if (search.trim().length < 3) return
    setAsking(true)
    clearAnswer()
    try {
      const res = await fetch('/api/agents/concierge/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: search }),
      })
      const data = await res.json()
      if (!res.ok || (!data.trade && !data.category && !data.state)) return
      if (data.trade || data.category) setChoice({ category: data.category ?? '', trade: data.trade ?? null })
      if (data.state) { setNearMe(false); setState(data.state); setArea(data.area ?? '') }
      // With only a place understood, the other words still have to count.
      if (!data.trade && !data.category) setKeywords(data.keywords ?? [])
      setExplanation(data.explanation ?? '')
      setSearch('')
    } catch {
      // Offline or the AI is down - the typed words are still filtering.
    } finally {
      setAsking(false)
    }
  }

  const place: SearchPlace = useMemo(() => {
    if (nearMe) return { where: myLocation && nearestPlace(myLocation), point: myLocation, radiusKm }
    if (!state) return { where: null, point: null, radiusKm }
    const where = { state, area: area.trim() || undefined }
    return { where, point: where.area ? pointFor(where) : null, radiusKm }
  }, [nearMe, myLocation, state, area, radiusKm])

  const results = useMemo(() => {
    const everyone = [
      ...sellers.map((s) => ({ ...s, __type: 'business' as const })),
      ...people.map((p) => ({ ...p, __type: 'person' as const })),
    ]
    return everyone
      .filter((item) => {
        if (directoryFilter === 'businesses' && item.__type !== 'business') return false
        if (directoryFilter === 'people' && item.__type !== 'person') return false
        // Only businesses can be verified or mark themselves available.
        if (verifiedOnly && !item.verified) return false
        if (availableNowOnly && !item.available_now) return false
        if (choice.trade ? item.trade !== choice.trade && !matchesText(choice.trade, { ...item, category: null }) : choice.category && item.category !== choice.category) return false
        if (keywords.length > 0 && !keywords.some((k) => matchesText(k, item))) return false
        return matchesText(search, item)
      })
      .map((item) => ({ ...item, ...matchPlace(item, place) }))
      .filter((item) => item.matches)
      .sort((a, b) => {
        if (sort === 'rating') return Number(b.rating ?? 0) - Number(a.rating ?? 0)
        if (sort === 'orders') return (b.order_count ?? 0) - (a.order_count ?? 0)
        if (place.point) return (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999)
        // Ratings and proven projects aren't comparable, so newest first is
        // the one fair order across businesses and people.
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      })
  }, [sellers, people, directoryFilter, verifiedOnly, availableNowOnly, choice, keywords, search, place, sort])

  const peopleThumbnails = useMemo(() => {
    const map = new Map<string, string>()
    for (const p of peopleProjects) {
      if (!map.has(p.user_id) && p.photos?.[0]) map.set(p.user_id, p.photos[0])
    }
    return map
  }, [peopleProjects])

  const placeName = nearMe ? (myLocation ? 'near you' : '') : state ? `in ${placeLabel({ state, area: area.trim() || undefined })}` : ''
  const filtering = !!(search || choice.category || state || nearMe || verifiedOnly || availableNowOnly || keywords.length)

  function clearAll() {
    clearAnswer()
    setSearch(''); setChoice({ category: '', trade: null }); setState(''); setArea(''); setNearMe(false)
    setVerifiedOnly(false); setAvailableNowOnly(false); setDirectoryFilter('all')
  }

  return (
    <div className="min-h-screen bg-merqt-bg py-8 px-5">
      <div className="max-w-5xl mx-auto">
        <div className="flex justify-between items-start gap-3 flex-wrap mb-1.5">
          <h1 className="font-serif text-[28px] font-semibold text-merqt-text">Discover</h1>
          <Link href="/requests" className="text-sm font-semibold text-merqt-indigo whitespace-nowrap">
            Need something done? Post a request →
          </Link>
        </div>
        <p className="text-sm text-merqt-text-muted mb-5">Find independent businesses and workers near you.</p>

        <Card className="p-4 mb-4 space-y-3">
          <div className="flex gap-2">
            <input
              aria-label="Search"
              className="flex-1 min-w-0 border border-merqt-border rounded px-3 py-2 text-sm bg-merqt-surface outline-none focus:border-merqt-indigo"
              value={search}
              onChange={(e) => { setSearch(e.target.value); clearAnswer() }}
              onKeyDown={(e) => { if (e.key === 'Enter') ask() }}
              placeholder='Try "someone to fix my AC in Lekki"'
            />
            <Button onClick={ask} disabled={search.trim().length < 3 || asking}>{asking ? 'Searching...' : 'Search'}</Button>
          </div>
          {explanation && <p className="text-xs text-merqt-indigo-dark">{explanation}</p>}

          <div className="grid gap-2 md:grid-cols-[1fr_1.4fr_auto]">
            <TradeSelect
              label="Trade"
              emptyLabel="Any trade"
              groupLabel={(g) => (g === 'Other' ? 'Anything else' : `All ${g.toLowerCase()}`)}
              value={choice}
              onChange={(next) => { setChoice(next); clearAnswer() }}
            />
            <PlaceFields
              state={state}
              area={area}
              emptyLabel={nearMe ? 'Near me' : 'Anywhere in Nigeria'}
              areaPlaceholder="Any area"
              onChange={(s, a) => { setNearMe(false); setState(s); setArea(a); clearAnswer() }}
            />
            <Button variant={nearMe ? 'primary' : 'ghost'} aria-pressed={nearMe} disabled={locationStatus === 'requesting'} onClick={nearMe ? () => setNearMe(false) : searchNearMe}>
              {locationStatus === 'requesting' ? 'Locating...' : 'Near me'}
            </Button>
          </div>
          {nearMe && locationStatus === 'denied' && (
            <p className="text-xs text-merqt-ochre-dark">We couldn&apos;t get your location. Choose your state and area instead.</p>
          )}
        </Card>

        <div className="flex gap-2 flex-wrap items-center mb-5">
          {(['all', 'businesses', 'people'] as DirectoryFilter[]).map((f) => (
            <button
              key={f}
              onClick={() => setDirectoryFilter(f)}
              className={'text-xs px-3 py-1.5 rounded-pill border font-semibold whitespace-nowrap ' +
                (directoryFilter === f
                  ? 'bg-merqt-indigo-soft text-merqt-indigo-dark border-merqt-indigo'
                  : 'bg-merqt-surface text-merqt-text-muted border-merqt-border')}
            >
              {f === 'all' ? 'Everyone' : f === 'businesses' ? 'Businesses' : 'Solo workers'}
            </button>
          ))}
          <label className={`${PILL} flex items-center gap-1.5 cursor-pointer`}>
            <input type="checkbox" checked={verifiedOnly} onChange={(e) => setVerifiedOnly(e.target.checked)} />
            Verified only
          </label>
          <label className={`${PILL} flex items-center gap-1.5 cursor-pointer`}>
            <input type="checkbox" checked={availableNowOnly} onChange={(e) => setAvailableNowOnly(e.target.checked)} />
            Available now
          </label>
          {place.point && (
            <label className={`${PILL} flex items-center gap-2.5`}>
              Within {radiusKm} km
              <input type="range" min={1} max={100} value={radiusKm} onChange={(e) => setRadiusKm(Number(e.target.value))} className="w-24 accent-merqt-indigo" />
            </label>
          )}
          <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)} className={`${PILL} font-semibold`}>
            <option value="recommended">{place.point ? 'Nearest first' : 'Newest first'}</option>
            <option value="rating">Highest rated</option>
            <option value="orders">Most orders</option>
          </select>
        </div>

        <p className="text-sm text-merqt-text-muted mb-3">
          {results.length} {results.length === 1 ? 'result' : 'results'}
          {choice.trade || choice.category ? ` for ${choice.trade ?? choice.category}` : ''}{placeName && ` ${placeName}`}
          {filtering && <button onClick={clearAll} className="ml-2 font-semibold text-merqt-indigo">Clear</button>}
        </p>

        {results.length === 0 ? (
          <Card className="p-10 text-center">
            <p className="text-sm text-merqt-text-muted mb-3">No one here matches yet. Post what you need and let people come to you.</p>
            <Link href="/requests" className="text-sm font-semibold text-merqt-indigo">Post a request →</Link>
          </Card>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {results.map((item) => {
              if (item.__type === 'business') {
                const s = item
                const badges = computeTrustBadges(s)
                return (
                  <Link key={`business-${s.id}`} href={'/@' + s.slug}>
                    <Card className="p-4 h-full hover:border-merqt-indigo transition-colors cursor-pointer">
                      <div className="flex items-start justify-between mb-3 gap-2">
                        <Avatar src={s.logo_url} name={s.business_name} size={44} shape="square" />
                        <div className="flex flex-col items-end gap-1">
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-pill bg-merqt-bg border border-merqt-border text-merqt-text-muted whitespace-nowrap">
                            Business
                          </span>
                          {s.available_now && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-pill bg-merqt-success-soft text-merqt-success-dark whitespace-nowrap">
                              Available now
                            </span>
                          )}
                        </div>
                      </div>

                      <p className="font-semibold text-[15px] mb-0.5">{s.business_name}</p>
                      <p className="text-xs text-merqt-text-muted mb-2">{s.trade ?? s.category} · {s.city}</p>
                      {place.point && <p className="text-xs font-semibold text-merqt-indigo-dark mb-2">{distanceText(s)}</p>}

                      {badges.length > 0 && (
                        <div className="flex gap-1.5 flex-wrap mb-2.5">
                          {badges.slice(0, 2).map((b) => <Badge key={b.key} label={b.label} tone={b.tone} />)}
                        </div>
                      )}

                      <div className="flex gap-4 font-mono text-xs border-t border-merqt-border pt-2.5">
                        <span>{Number(s.rating).toFixed(1)} ★</span>
                        <span>{s.order_count} orders</span>
                        <span>{Math.round(s.completion_rate)}%</span>
                      </div>
                    </Card>
                  </Link>
                )
              }

              const p = item
              const thumb = peopleThumbnails.get(p.id)
              return (
                <Link key={`person-${p.id}`} href={`/u/${p.slug}`}>
                  <Card className="h-full hover:border-merqt-indigo transition-colors cursor-pointer overflow-hidden">
                    {thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={thumb} alt="" className="w-full h-32 object-cover" />
                    ) : null}
                    <div className="p-4">
                      {!thumb && <div className="mb-3"><Avatar src={p.avatar_url} name={p.name || 'Merqt member'} size={44} /></div>}
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <p className="font-semibold text-[15px]">{p.name || 'Merqt member'}</p>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-pill bg-merqt-bg border border-merqt-border text-merqt-text-muted whitespace-nowrap">
                          Solo worker
                        </span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-pill whitespace-nowrap ${REPUTATION_TONE[p.reputation_tier] ?? REPUTATION_TONE.New}`}>
                          {p.reputation_tier ?? 'New'}
                        </span>
                      </div>
                      {(p.trade || p.category || p.state) && (
                        <p className="text-xs text-merqt-text-muted mb-1">{[p.trade ?? p.category, locationLabel(p)].filter(Boolean).join(' · ')}</p>
                      )}
                      {place.point && <p className="text-xs font-semibold text-merqt-indigo-dark mb-1">{distanceText(p)}</p>}
                      <p className="text-xs text-merqt-text-muted mb-2">{p.headline}</p>
                      {p.skills?.length > 0 && (
                        <div className="flex gap-1.5 flex-wrap">
                          {p.skills.slice(0, 3).map((s: string) => (
                            <span key={s} className="text-[10.5px] font-semibold px-2 py-0.5 rounded-pill bg-merqt-indigo-soft text-merqt-indigo-dark">{s}</span>
                          ))}
                        </div>
                      )}
                    </div>
                  </Card>
                </Link>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
