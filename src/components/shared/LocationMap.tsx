import { mapsLinks } from '@/lib/businessLocation'

type Props = {
  lat?: number | string | null
  lng?: number | string | null
  address?: string | null
  placeId?: string | null
  city?: string | null
  country?: string | null
}

export function LocationMap(props: Props) {
  const { lat, lng, address } = props
  const links = mapsLinks(props)
  if (!links) return null
  return (
    <div>
      {address && <p className="text-sm text-merqt-text mb-2.5 break-words">{address}</p>}
      {lat != null && lng != null && (
        <a href={links.view} target="_blank" rel="noopener noreferrer" className="block mb-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/api/maps/static?lat=${lat}&lng=${lng}`}
            alt={address ? `Map showing ${address}` : 'Location map'}
            className="w-full min-h-24 rounded-card border border-merqt-border object-cover"
          />
        </a>
      )}
      <div className="flex flex-wrap gap-2.5">
        <a href={links.directions} target="_blank" rel="noopener noreferrer"
          className="inline-block rounded font-semibold px-4 py-2 text-[13px] bg-merqt-indigo text-merqt-surface">
          Get directions
        </a>
        <a href={links.view} target="_blank" rel="noopener noreferrer"
          className="inline-block rounded font-semibold px-4 py-2 text-[13px] text-merqt-text border border-merqt-border">
          Open in Google Maps
        </a>
      </div>
    </div>
  )
}
