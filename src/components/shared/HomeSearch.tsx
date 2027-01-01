'use client'

import { FormEvent, useState } from 'react'
import { useRouter } from 'next/navigation'
import { TradeChoice } from '@/lib/trades'
import { Button } from '@/components/ui/Button'
import { TradeSelect } from './TradeSelect'
import { PlaceFields, type Place } from './PlaceFields'
import { useVisitorCountry } from '@/lib/useVisitorCountry'

export function HomeSearch() {
  const router = useRouter()
  const [choice, setChoice] = useState<TradeChoice>({ category: '', trade: null })
  const [text, setText] = useState('')
  const [chosen, setChosen] = useState<Place | null>(null)
  const visitorCountry = useVisitorCountry()
  const place = chosen ?? { country: visitorCountry, state: '', area: '' }

  function open(near: boolean) {
    const params = new URLSearchParams()
    if (text) params.set('q', text)
    else if (choice.trade) params.set('trade', choice.trade)
    else if (choice.category) params.set('category', choice.category)
    if (near) params.set('near', '1')
    else {
      params.set('country', place.country || 'any')
      if (place.state.trim()) params.set('state', place.state.trim())
      if (place.area.trim()) params.set('area', place.area.trim())
    }
    router.push(`/discover?${params}`)
  }

  return (
    <section className="max-w-6xl mx-auto mb-7">
      <h1 className="sr-only">Find a business</h1>
      <form
        onSubmit={(e: FormEvent) => { e.preventDefault(); open(false) }}
        className="bg-merqt-surface border border-merqt-border rounded-card p-4 grid gap-2 md:grid-cols-[1fr_1.9fr_auto_auto]"
      >
        <TradeSelect
          label="Who do you need?"
          emptyLabel="Who do you need?"
          groupLabel={(g) => (g === 'Other' ? 'Anything else' : `All ${g.toLowerCase()}`)}
          value={choice}
          onChange={setChoice}
          onText={setText}
        />
        <PlaceFields {...place} anyCountryLabel="Any country" stateLabel="Any state" areaPlaceholder="Any area" onChange={setChosen} />
        <Button type="submit">Search</Button>
        <Button type="button" variant="ghost" onClick={() => open(true)}>Near me</Button>
      </form>
    </section>
  )
}
