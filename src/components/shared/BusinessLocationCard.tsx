'use client'
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { LocationMap } from '@/components/shared/LocationMap'
import { LocationPicker } from '@/components/shared/LocationPicker'
import { EMPTY_LOCATION, type BusinessLocation } from '@/lib/businessLocation'

export function BusinessLocationCard({ seller, onSaved }: { seller: any; onSaved: () => Promise<void> }) {
  const current: BusinessLocation = {
    address: seller.address ?? '',
    lat: seller.latitude != null ? Number(seller.latitude) : null,
    lng: seller.longitude != null ? Number(seller.longitude) : null,
    // A move clears the pin, and the old listing must not bring it back.
    placeId: seller.latitude != null ? seller.google_place_id ?? null : null,
  }
  const hasLocation = !!current.address || current.lat != null
  const [draft, setDraft] = useState<BusinessLocation | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function save(next: BusinessLocation) {
    setSaving(true)
    setError('')
    try {
      const res = await fetch('/api/businesses/location', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sellerId: seller.id, ...next }),
      })
      if (!res.ok) throw new Error((await res.json()).error)
      await onSaved()
      setDraft(null)
    } catch (err) {
      setError((err instanceof Error && err.message) || 'Could not save. Try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="p-3.5 mb-5">
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-sm font-semibold">Location</h2>
        {!draft && hasLocation && (
          <button type="button" onClick={() => setDraft(current)} className="text-xs font-semibold text-merqt-indigo">Edit</button>
        )}
      </div>

      {draft ? (
        <>
          <LocationPicker value={draft} onChange={setDraft} near={seller.city ?? ''} country={seller.country} suggestion={seller.business_name ?? ''} />
          {error && <p role="alert" className="text-[13px] text-merqt-ochre-dark mt-3">{error}</p>}
          <div className="flex flex-wrap gap-2.5 mt-4">
            <Button variant="primary" disabled={saving || (!draft.address.trim() && draft.lat == null)} onClick={() => save(draft)}>
              {saving ? 'Saving...' : 'Save location'}
            </Button>
            <Button variant="ghost" disabled={saving} onClick={() => { setDraft(null); setError('') }}>Cancel</Button>
            {hasLocation && <Button variant="ghost" disabled={saving} onClick={() => save(EMPTY_LOCATION)}>Remove location</Button>}
          </div>
        </>
      ) : hasLocation ? (
        <LocationMap lat={current.lat} lng={current.lng} address={current.address} placeId={current.placeId} city={seller.city} country={seller.country} />
      ) : (
        <>
          <p className="text-[13px] text-merqt-text-muted mb-3">
            Have an office, shop or workshop? Add it so customers can get directions on Google Maps.
          </p>
          <Button variant="primary" onClick={() => setDraft(EMPTY_LOCATION)}>Add location</Button>
        </>
      )}
    </Card>
  )
}
