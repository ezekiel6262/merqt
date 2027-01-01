import { DEFAULT_COUNTRY, countryName } from './countries'

export type BusinessLocation = {
  // What customers read, e.g. "Shop 12, Balogun Market, beside GTBank".
  address: string
  lat: number | null
  lng: number | null
  // Set when it came from a place on Google Maps.
  placeId: string | null
}

export const EMPTY_LOCATION: BusinessLocation = { address: '', lat: null, lng: null, placeId: null }
export const MAX_ADDRESS = 200

export function isPoint(lat: unknown, lng: unknown): boolean {
  return typeof lat === 'number' && typeof lng === 'number' && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0)
}

// A box around Nigeria: catches a pin dropped abroad by mistake. Elsewhere
// any real point is accepted.
export function inCountry(country: string, lat: unknown, lng: unknown): boolean {
  if (!isPoint(lat, lng)) return false
  const [y, x] = [lat as number, lng as number]
  return country !== DEFAULT_COUNTRY || (y >= 4 && y <= 14 && x >= 2.5 && x <= 14.8)
}

type Mappable = {
  lat?: number | string | null
  lng?: number | string | null
  address?: string | null
  placeId?: string | null
  city?: string | null
  country?: string | null
}

// Links that open Google Maps, in the app on a phone. With only a written
// address, Google searches for it.
export function mapsLinks({ lat, lng, address, placeId, city, country }: Mappable): { view: string; directions: string } | null {
  const pinned = lat != null && lng != null
  if (!pinned && !address) return null
  const target = pinned ? `${lat},${lng}` : [address, city, countryName(country)].filter((part, i, all) => i < 2 || !all[1]?.endsWith(part!)).filter(Boolean).join(', ')
  const view = new URLSearchParams({ api: '1', query: target })
  const directions = new URLSearchParams({ api: '1', destination: target })
  if (pinned && placeId) {
    view.set('query_place_id', placeId)
    directions.set('destination_place_id', placeId)
  }
  return {
    view: `https://www.google.com/maps/search/?${view}`,
    directions: `https://www.google.com/maps/dir/?${directions}`,
  }
}
