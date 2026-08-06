'use client'
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { CATEGORIES, CITIES } from '@/lib/constants'
import { computeTrustBadges } from '@/lib/badges'
import { haversineKm } from '@/lib/geo'
import { useGeolocation } from '@/lib/useGeolocation'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Avatar } from '@/components/ui/Avatar'

const CHIP_CATEGORIES = ['All', ...CATEGORIES]
const CATEGORY_SHORT_LABEL: Record<string, string> = {
  'Fashion and Textiles': 'Fashion',
  'Food and Catering': 'Catering',
  'Electronics and Gadgets': 'Electronics',
  'Home Services': 'Home Services',
  'Beauty and Wellness': 'Beauty',
  'Creative Services': 'Creative',
  'Professional Services': 'Professional',
  Other: 'Other',
}
type Sort = 'recommended' | 'rating' | 'orders' | 'distance'
type DirectoryFilter = 'all' | 'businesses' | 'people'
type ConciergeResult = { category: string | null; city: string | null; keywords: string[]; explanation: string }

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
}: {
  sellers: any[]
  people: any[]
  peopleProjects: any[]
}) {
  const [directoryFilter, setDirectoryFilter] = useState<DirectoryFilter>('all')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All')
  const [location, setLocation] = useState('All locations')
  const [sort, setSort] = useState<Sort>('recommended')
  const [verifiedOnly, setVerifiedOnly] = useState(false)
  const [availableNowOnly, setAvailableNowOnly] = useState(false)

  const { myLocation, locationStatus, requestLocation } = useGeolocation()
  const [radiusKm, setRadiusKm] = useState(20)

  const [nlQuery, setNlQuery] = useState('')
  const [nlSearching, setNlSearching] = useState(false)
  const [nlResult, setNlResult] = useState<ConciergeResult | null>(null)

  async function runConciergeSearch() {
    if (nlQuery.trim().length < 3) return
    setNlSearching(true)
    try {
      const res = await fetch('/api/agents/concierge/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: nlQuery }),
      })
      const data = await res.json()
      if (!data.error) {
        setNlResult(data)
        if (data.category) setCategory(data.category)
      }
    } catch {
      setNlResult(null)
    } finally {
      setNlSearching(false)
    }
  }

  const sellersWithDistance = useMemo(() => {
    return sellers.map((s) => ({
      ...s,
      distanceKm:
        myLocation && s.latitude != null && s.longitude != null
          ? haversineKm(myLocation.lat, myLocation.lng, Number(s.latitude), Number(s.longitude))
          : null,
    }))
  }, [sellers, myLocation])

  const filteredSellers = useMemo(() => {
    const list = sellersWithDistance.filter((s) => {
      const matchesCategory = category === 'All' || s.category === category
      const matchesLocation = location === 'All locations' || s.city === location
      const matchesVerified = !verifiedOnly || s.verified
      const matchesAvailableNow = !availableNowOnly || s.available_now
      const matchesRadius = s.distanceKm === null || s.distanceKm <= radiusKm

      if (nlResult) {
        const matchesNlCity = !nlResult.city || s.city === nlResult.city
        const matchesNlKeywords =
          nlResult.keywords.length === 0 ||
          nlResult.keywords.some((k: string) =>
            s.business_name.toLowerCase().includes(k.toLowerCase()) ||
            s.category.toLowerCase().includes(k.toLowerCase()) ||
            (s.bio && s.bio.toLowerCase().includes(k.toLowerCase()))
          )
        return matchesCategory && matchesLocation && matchesVerified && matchesAvailableNow && matchesRadius && matchesNlCity && matchesNlKeywords
      }

      const q = search.toLowerCase().trim()
      const matchesSearch =
        q === '' ||
        s.business_name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.city.toLowerCase().includes(q) ||
        (s.bio && s.bio.toLowerCase().includes(q))
      return matchesCategory && matchesLocation && matchesVerified && matchesAvailableNow && matchesRadius && matchesSearch
    })

    return list.slice().sort((a, b) => {
      if (sort === 'rating') return Number(b.rating) - Number(a.rating)
      if (sort === 'orders') return b.order_count - a.order_count
      if (sort === 'distance') {
        if (a.distanceKm === null) return 1
        if (b.distanceKm === null) return -1
        return a.distanceKm - b.distanceKm
      }
      return 0
    })
  }, [sellersWithDistance, category, location, verifiedOnly, availableNowOnly, radiusKm, nlResult, search, sort])

  const peopleThumbnails = useMemo(() => {
    const map = new Map<string, string>()
    for (const p of peopleProjects) {
      if (!map.has(p.user_id) && p.photos?.[0]) map.set(p.user_id, p.photos[0])
    }
    return map
  }, [peopleProjects])

  const filteredPeople = useMemo(() => {
    const q = search.toLowerCase().trim()
    if (q === '') return people
    return people.filter((p) =>
      p.name?.toLowerCase().includes(q) ||
      p.headline?.toLowerCase().includes(q) ||
      (p.skills ?? []).some((s: string) => s.toLowerCase().includes(q))
    )
  }, [people, search])

  // "All" has no single field both shapes rank well on (star rating vs
  // verified-project count aren't comparable) - newest-first is the neutral
  // shared field. Rating/orders/distance sort stays scoped to businesses-only.
  const directoryItems = useMemo(() => {
    const businesses = filteredSellers.map((s) => ({ ...s, __type: 'business' as const }))
    const professionals = filteredPeople.map((p) => ({ ...p, __type: 'person' as const }))
    if (directoryFilter === 'businesses') return businesses
    if (directoryFilter === 'people') return professionals
    return [...businesses, ...professionals].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    )
  }, [filteredSellers, filteredPeople, directoryFilter])

  const showBusinessFilters = directoryFilter !== 'people'

  return (
    <div className="min-h-screen bg-merqt-bg py-8 px-5">
      <div className="max-w-5xl mx-auto">
        <div className="flex justify-between items-start gap-3 flex-wrap mb-1.5">
          <h1 className="font-serif text-[28px] font-semibold text-merqt-text">Discover</h1>
          <Link href="/requests" className="text-sm font-semibold text-merqt-indigo whitespace-nowrap">
            Need something done? Post a request →
          </Link>
        </div>
        <p className="text-sm text-merqt-text-muted mb-5">Find professionals and businesses by proof of work.</p>

        <div className="flex gap-2 flex-wrap items-center mb-5">
          {(['all', 'businesses', 'people'] as DirectoryFilter[]).map((f) => (
            <button
              key={f}
              onClick={() => setDirectoryFilter(f)}
              className={'text-xs px-3.5 py-1.5 rounded-pill border font-semibold whitespace-nowrap ' +
                (directoryFilter === f
                  ? 'bg-merqt-indigo-soft text-merqt-indigo-dark border-merqt-indigo'
                  : 'bg-merqt-surface text-merqt-text-muted border-merqt-border')}
            >
              {f === 'all' ? 'All' : f === 'businesses' ? 'Businesses' : 'Professionals'}
            </button>
          ))}
        </div>

        {showBusinessFilters && (
          <div className="mb-3">
            <div className="flex gap-2">
              <input
                className="flex-1 border border-merqt-border rounded px-4 py-2.5 text-sm bg-merqt-surface focus:outline-none focus:border-merqt-indigo"
                value={nlQuery}
                onChange={(e) => setNlQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') runConciergeSearch() }}
                placeholder='Try "wedding photographer in Lagos" or "AC repair in Ikeja"'
              />
              <Button
                variant="primary"
                onClick={runConciergeSearch}
                disabled={nlQuery.trim().length < 3 || nlSearching}
              >
                {nlSearching ? 'Searching...' : 'Search'}
              </Button>
            </div>
            {nlResult?.explanation && (
              <p className="text-xs text-merqt-indigo-dark mt-2">{nlResult.explanation}</p>
            )}
          </div>
        )}

        <div className="mb-4">
          <input
            className="w-full border border-merqt-border rounded px-4 py-2.5 text-sm bg-merqt-surface focus:outline-none focus:border-merqt-indigo"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={showBusinessFilters ? 'Search businesses, professionals, skills, or city' : 'Search by name, skill, or specialty'}
          />
        </div>

        {showBusinessFilters && (
          <>
            <div className="flex gap-2 flex-wrap items-center mb-3">
              {CHIP_CATEGORIES.map((c) => (
                <button key={c} onClick={() => { setCategory(c); setNlResult(null); setNlQuery('') }}
                  className={'text-xs px-3 py-1.5 rounded-pill border font-semibold whitespace-nowrap ' +
                    (category === c
                      ? 'bg-merqt-indigo-soft text-merqt-indigo-dark border-merqt-indigo'
                      : 'bg-merqt-surface text-merqt-text-muted border-merqt-border')}>
                  {c === 'All' ? 'All' : CATEGORY_SHORT_LABEL[c] ?? c}
                </button>
              ))}
            </div>

            <div className="flex gap-2 flex-wrap items-center mb-3 sm:justify-end">
              <select
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="flex-1 sm:flex-none min-w-0 px-3 py-1.5 rounded-pill text-xs font-semibold border border-merqt-border bg-merqt-surface text-merqt-text"
              >
                <option>All locations</option>
                {CITIES.map((c) => <option key={c}>{c}</option>)}
              </select>

              <select
                value={sort}
                onChange={(e) => {
                  const next = e.target.value as Sort
                  setSort(next)
                  if (next === 'distance' && locationStatus === 'idle') requestLocation()
                }}
                className="flex-1 sm:flex-none min-w-0 px-3 py-1.5 rounded-pill text-xs font-semibold border border-merqt-border bg-merqt-surface text-merqt-text"
              >
                <option value="recommended">Sort: Recommended</option>
                <option value="rating">Sort: Rating, high to low</option>
                <option value="orders">Sort: Most orders</option>
                <option value="distance">Sort: Distance, nearest</option>
              </select>
            </div>

            <div className="flex gap-3 flex-wrap items-center mb-6">
              {locationStatus === 'granted' ? (
                <label className="flex items-center gap-2.5 px-3 py-1.5 rounded-pill border border-merqt-border bg-merqt-surface text-xs text-merqt-text whitespace-nowrap">
                  Within {radiusKm} km
                  <input
                    type="range"
                    min={1}
                    max={100}
                    value={radiusKm}
                    onChange={(e) => setRadiusKm(Number(e.target.value))}
                    className="w-32 accent-merqt-indigo"
                  />
                </label>
              ) : (
                <button
                  type="button"
                  onClick={requestLocation}
                  disabled={locationStatus === 'requesting'}
                  className="text-xs font-semibold px-3 py-1.5 rounded-pill border border-merqt-border bg-merqt-surface text-merqt-text-muted whitespace-nowrap"
                >
                  {locationStatus === 'requesting'
                    ? 'Getting your location...'
                    : locationStatus === 'denied'
                    ? "Location unavailable - can't filter by distance"
                    : 'Enable location to filter by distance'}
                </button>
              )}

              <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-pill border border-merqt-border bg-merqt-surface text-xs text-merqt-text cursor-pointer whitespace-nowrap">
                <input type="checkbox" checked={verifiedOnly} onChange={(e) => setVerifiedOnly(e.target.checked)} />
                Verified only
              </label>

              <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-pill border border-merqt-border bg-merqt-surface text-xs text-merqt-text cursor-pointer whitespace-nowrap">
                <input type="checkbox" checked={availableNowOnly} onChange={(e) => setAvailableNowOnly(e.target.checked)} />
                Available now
              </label>
            </div>
          </>
        )}

        <p className="text-sm text-merqt-text-muted mb-3">
          {directoryItems.length} {directoryItems.length === 1 ? 'result' : 'results'}
          {showBusinessFilters && category !== 'All' ? ' in ' + category : ''}
        </p>

        {directoryItems.length === 0 ? (
          <Card className="p-10 text-center">
            <p className="text-sm text-merqt-text-muted">
              {directoryFilter === 'people'
                ? 'No one matches yet - people show up here once they add a headline on their profile.'
                : 'Nothing matches your search yet.'}
            </p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {directoryItems.map((item) => {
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
                      <p className="text-xs text-merqt-text-muted mb-2">{s.category} · {s.city}</p>

                      {badges.length > 0 && (
                        <div className="flex gap-1.5 flex-wrap mb-2.5">
                          {badges.slice(0, 2).map((b) => <Badge key={b.key} label={b.label} tone={b.tone} />)}
                        </div>
                      )}

                      <div className="flex gap-4 font-mono text-xs border-t border-merqt-border pt-2.5">
                        <span>{Number(s.rating).toFixed(1)} ★</span>
                        <span>{s.order_count} orders</span>
                        <span>{Math.round(s.completion_rate)}%</span>
                        {s.distanceKm !== null && <span>{s.distanceKm.toFixed(1)} km</span>}
                      </div>
                    </Card>
                  </Link>
                )
              }

              const p = item
              const thumb = peopleThumbnails.get(p.id)
              return (
                <Link key={`person-${p.id}`} href={p.slug ? `/u/${p.slug}` : '#'}>
                  <Card className="h-full hover:border-merqt-indigo transition-colors cursor-pointer overflow-hidden">
                    {thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={thumb} alt="" className="w-full h-32 object-cover" />
                    ) : (
                      <div className="w-full h-32 bg-merqt-indigo-soft" />
                    )}
                    <div className="p-4">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <p className="font-semibold text-[15px]">{p.name || 'Merqt member'}</p>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-pill bg-merqt-bg border border-merqt-border text-merqt-text-muted whitespace-nowrap">
                          Professional
                        </span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-pill whitespace-nowrap ${REPUTATION_TONE[p.reputation_tier] ?? REPUTATION_TONE.New}`}>
                          {p.reputation_tier ?? 'New'}
                        </span>
                      </div>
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
