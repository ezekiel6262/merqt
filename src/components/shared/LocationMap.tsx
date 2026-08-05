export function LocationMap({ lat, lng, address }: { lat: number; lng: number; address?: string | null }) {
  const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
  return (
    <div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/api/maps/static?lat=${lat}&lng=${lng}`}
        alt={address ? `Map showing ${address}` : 'Location map'}
        className="w-full rounded-card border border-merqt-border object-cover"
      />
      <a
        href={directionsUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="text-xs font-semibold text-merqt-indigo mt-1.5 inline-block"
      >
        Get directions →
      </a>
    </div>
  )
}
