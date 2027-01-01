'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { countryName } from '@/lib/countries'
import { inCountry, mapsLinks, MAX_ADDRESS, type BusinessLocation } from '@/lib/businessLocation'

type Result = { placeId: string; name: string; address: string; lat: number; lng: number }

const INPUT = 'w-full border border-merqt-border rounded px-3 py-2 text-sm outline-none focus:border-merqt-indigo'

export function LocationPicker({ value, onChange, near, country, suggestion }: {
  value: BusinessLocation
  onChange: (next: BusinessLocation) => void
  // The state and area already chosen, to search there first.
  near: string
  country: string
  // What to search for when nothing is typed: the business name.
  suggestion: string
}) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Result[] | null>(null)
  const [busy, setBusy] = useState<'search' | 'locate' | null>(null)
  const [error, setError] = useState('')
  const [accuracy, setAccuracy] = useState<number | null>(null)
  const pinned = value.lat != null && value.lng != null
  const links = mapsLinks({ ...value, city: near, country })

  async function search() {
    const text = query.trim() || suggestion.trim()
    if (busy || text.length < 3) return
    setBusy('search')
    setError('')
    setResults(null)
    try {
      const res = await fetch('/api/businesses/location/search', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: text, near, country }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setResults(data.results)
    } catch (err) {
      setError((err instanceof Error && err.message) || 'Could not search. Try again.')
    } finally {
      setBusy(null)
    }
  }

  function useMyLocation() {
    if (!navigator.geolocation) { setError('This device can’t share its location. Search for the address instead.'); return }
    setBusy('locate')
    setError('')
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setBusy(null)
        if (!inCountry(country, coords.latitude, coords.longitude)) { setError(`You seem to be outside ${countryName(country)}. Search for the address instead.`); return }
        setResults(null)
        setAccuracy(Math.round(coords.accuracy))
        onChange({
          ...value, placeId: null,
          lat: Number(coords.latitude.toFixed(6)), lng: Number(coords.longitude.toFixed(6)),
        })
      },
      () => { setBusy(null); setError('We couldn’t get your location. Allow location for Merqt, or search for the address instead.') },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    )
  }

  function pick(r: Result) {
    setAccuracy(null)
    setResults(null)
    onChange({ address: r.address.slice(0, MAX_ADDRESS), lat: r.lat, lng: r.lng, placeId: r.placeId })
  }

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor="location-search" className="block text-sm font-semibold mb-1">Find it on Google Maps</label>
        <div className="flex gap-2">
          <input
            id="location-search"
            className={`${INPUT} min-w-0`}
            value={query}
            maxLength={150}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); search() } }}
            placeholder={suggestion || 'Business name, street or landmark'}
          />
          <Button variant="primary" type="button" disabled={!!busy || (query.trim() || suggestion.trim()).length < 3} onClick={search}>
            {busy === 'search' ? 'Searching...' : 'Search'}
          </Button>
        </div>
        <button type="button" disabled={!!busy} onClick={useMyLocation} className="mt-2 text-[13px] font-semibold text-merqt-indigo disabled:text-merqt-text-muted">
          {busy === 'locate' ? 'Finding you...' : 'I’m there now, use my location'}
        </button>
        {error && <p role="alert" className="text-[13px] text-merqt-ochre-dark mt-2">{error}</p>}

        {results && results.length > 0 && (
          <ul className="mt-3 border border-merqt-border rounded divide-y divide-merqt-border">
            {results.map((r) => (
              <li key={r.placeId}>
                <button type="button" onClick={() => pick(r)} className="w-full text-left p-2.5 hover:bg-merqt-bg">
                  <span className="block text-sm font-semibold">{r.name}</span>
                  <span className="block text-xs text-merqt-text-muted">{r.address}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {results && results.length === 0 && (
          <p className="text-[13px] text-merqt-text-muted mt-2">Nothing found. Try the street or a landmark close by, or use your location when you’re there.</p>
        )}
      </div>

      {pinned && links && (
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/maps/static?lat=${value.lat}&lng=${value.lng}`} alt="Map showing the pin for your business" className="w-full min-h-24 rounded-card border border-merqt-border" />
          <p className="text-[13px] text-merqt-text-muted mt-1.5">
            {accuracy !== null && accuracy > 50 ? `This could be off by about ${accuracy} metres. Try again outdoors, or search instead. ` : 'Is the pin in the right place? '}
            <a href={links.view} target="_blank" rel="noopener noreferrer" className="font-semibold text-merqt-indigo">Check on Google Maps</a>
            {' · '}
            <button type="button" onClick={() => { setAccuracy(null); onChange({ ...value, lat: null, lng: null, placeId: null }) }} className="font-semibold text-merqt-indigo">Remove pin</button>
          </p>
        </div>
      )}

      <div>
        <label htmlFor="location-address" className="block text-sm font-semibold mb-1">Address customers will see</label>
        <input
          id="location-address"
          className={INPUT}
          value={value.address}
          maxLength={MAX_ADDRESS}
          onChange={(e) => onChange({ ...value, address: e.target.value })}
          placeholder="e.g. Shop 12, Balogun Market, beside GTBank"
        />
        <p className="text-xs text-merqt-text-muted mt-1">Anyone can see this. Leave out your home address unless customers come there.</p>
      </div>

      <p className="text-[13px] text-merqt-text-muted border-t border-merqt-border pt-3">
        Not on Google Maps yet?{' '}
        <a href="https://business.google.com/create" target="_blank" rel="noopener noreferrer" className="font-semibold text-merqt-indigo">Add your business on Google</a>
        . It’s free, and Google will check that it’s yours. Your pin works on Merqt straight away.
      </p>
    </div>
  )
}
