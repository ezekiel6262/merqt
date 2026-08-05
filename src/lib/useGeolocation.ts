import { useState } from 'react'

export type LocationStatus = 'idle' | 'requesting' | 'granted' | 'denied'

export function useGeolocation() {
  const [myLocation, setMyLocation] = useState<{ lat: number; lng: number } | null>(null)
  const [locationStatus, setLocationStatus] = useState<LocationStatus>('idle')

  function requestLocation() {
    if (!navigator.geolocation) { setLocationStatus('denied'); return }
    setLocationStatus('requesting')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setMyLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude })
        setLocationStatus('granted')
      },
      () => setLocationStatus('denied'),
      { timeout: 10000 }
    )
  }

  return { myLocation, locationStatus, requestLocation }
}
