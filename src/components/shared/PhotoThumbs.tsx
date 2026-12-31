'use client'

export function PhotoThumbs({ urls, onRemove }: { urls: string[]; onRemove: (index: number) => void }) {
  if (urls.length === 0) return null
  return (
    <div className="flex gap-3 mt-4 flex-wrap">
      {urls.map((url, i) => (
        <div key={i} className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt={`Photo ${i + 1}`} className="w-16 h-16 object-cover rounded border border-merqt-border" />
          <button
            type="button"
            onClick={() => onRemove(i)}
            aria-label={`Remove photo ${i + 1}`}
            className="absolute -top-2 -right-2 w-7 h-7 rounded-full bg-merqt-surface border border-merqt-border text-merqt-text text-sm font-bold leading-none flex items-center justify-center"
          >
            ×
          </button>
        </div>
      ))}
    </div>
  )
}
