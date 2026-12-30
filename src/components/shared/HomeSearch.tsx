'use client'

import { FormEvent, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { TradeChoice } from '@/lib/trades'
import { Button } from '@/components/ui/Button'
import { TradeSelect } from './TradeSelect'
import { PlaceFields } from './PlaceFields'

const POPULAR = ['Plumber', 'Private Chef', 'Cleaner', 'Food Seller', 'Dispatch Rider', 'Tailor']

export function HomeSearch() {
  const router = useRouter()
  const [choice, setChoice] = useState<TradeChoice>({ category: '', trade: null })
  const [state, setState] = useState('')
  const [area, setArea] = useState('')

  function open(near: boolean) {
    const params = new URLSearchParams()
    if (choice.trade) params.set('trade', choice.trade)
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
      <h1 className="font-serif text-[28px] sm:text-[36px] leading-tight font-semibold text-merqt-text mb-4">
        Where independent businesses get found
      </h1>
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
        />
        <PlaceFields state={state} area={area} emptyLabel="Anywhere in Nigeria" areaPlaceholder="Any area" onChange={(s, a) => { setState(s); setArea(a) }} />
        <Button type="submit">Search</Button>
        <Button type="button" variant="ghost" onClick={() => open(true)}>Near me</Button>
      </form>
      <div className="flex gap-x-4 gap-y-1 flex-wrap mt-3 text-[13px] font-semibold text-merqt-indigo">
        {POPULAR.map((t) => <Link key={t} href={`/discover?trade=${encodeURIComponent(t)}`} className="py-1">{t}</Link>)}
      </div>
    </section>
  )
}
