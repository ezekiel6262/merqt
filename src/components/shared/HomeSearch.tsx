'use client'

import { FormEvent, useState } from 'react'
import { useRouter } from 'next/navigation'
import { TradeChoice } from '@/lib/trades'
import { Button } from '@/components/ui/Button'
import { TradeSelect } from './TradeSelect'
import { PlaceFields } from './PlaceFields'

export function HomeSearch() {
  const router = useRouter()
  const [choice, setChoice] = useState<TradeChoice>({ category: '', trade: null })
  const [text, setText] = useState('')
  const [state, setState] = useState('')
  const [area, setArea] = useState('')

  function open(near: boolean) {
    const params = new URLSearchParams()
    if (text) params.set('q', text)
    else if (choice.trade) params.set('trade', choice.trade)
    else if (choice.category) params.set('category', choice.category)
    if (near) params.set('near', '1')
    else if (state) {
      params.set('state', state)
      if (area.trim()) params.set('area', area.trim())
    }
    router.push(`/discover?${params}`)
  }

  return (
    <section className="max-w-6xl mx-auto mb-7">
      <h1 className="sr-only">Find a business or worker</h1>
      <form
        onSubmit={(e: FormEvent) => { e.preventDefault(); open(false) }}
        className="bg-merqt-surface border border-merqt-border rounded-card p-4 grid gap-2 md:grid-cols-[1fr_1.4fr_auto_auto]"
      >
        <TradeSelect
          label="Who do you need?"
          emptyLabel="Who do you need?"
          groupLabel={(g) => (g === 'Other' ? 'Anything else' : `All ${g.toLowerCase()}`)}
          value={choice}
          onChange={setChoice}
          onText={setText}
        />
        <PlaceFields state={state} area={area} emptyLabel="Anywhere in Nigeria" areaPlaceholder="Any area" onChange={(s, a) => { setState(s); setArea(a) }} />
        <Button type="submit">Search</Button>
        <Button type="button" variant="ghost" onClick={() => open(true)}>Near me</Button>
      </form>
    </section>
  )
}
