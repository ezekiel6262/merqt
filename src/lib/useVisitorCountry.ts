'use client'

import { useEffect, useState } from 'react'

let asked: Promise<string> | null = null

// The visitor's likely country, or '' until known. Only ever a starting point
// for a form: people can always change it.
export function useVisitorCountry(): string {
  const [country, setCountry] = useState('')
  useEffect(() => {
    let live = true
    asked ??= fetch('/api/country').then((r) => r.json()).then((d) => d.country ?? '').catch(() => '')
    asked.then((c) => { if (live) setCountry(c) })
    return () => { live = false }
  }, [])
  return country
}
