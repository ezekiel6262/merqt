'use client'

import { useId, useState } from 'react'
import { NATIONWIDE, PLACES, STATES, placeLabel } from '@/lib/places'

const FIELD = 'w-full min-w-0 border border-merqt-border rounded px-3 py-2 text-sm bg-merqt-surface outline-none focus:border-merqt-indigo disabled:bg-merqt-bg'

export function PlaceFields({
  state, area, onChange, emptyLabel = 'State', areaPlaceholder = 'Area, e.g. Lekki',
}: {
  state: string
  area: string
  onChange: (state: string, area: string) => void
  emptyLabel?: string
  areaPlaceholder?: string
}) {
  const listId = useId()
  return (
    <div className="flex gap-2">
      <select aria-label="State" className={FIELD} value={state} onChange={(e) => onChange(e.target.value, '')}>
        <option value="">{emptyLabel}</option>
        {STATES.map((s) => <option key={s} value={s}>{s}</option>)}
      </select>
      <input
        aria-label="Area"
        className={FIELD}
        list={listId}
        maxLength={60}
        value={area}
        disabled={!state}
        onChange={(e) => onChange(state, e.target.value)}
        placeholder={state ? areaPlaceholder : 'Choose a state first'}
      />
      <datalist id={listId}>
        {Object.keys(PLACES[state] ?? {}).map((a) => <option key={a} value={a} />)}
      </datalist>
    </div>
  )
}

export function ServiceAreas({ value, onChange }: { value: string[]; onChange: (next: string[]) => void }) {
  const [state, setState] = useState('')
  const [area, setArea] = useState('')
  const nationwide = value.includes(NATIONWIDE)

  function add() {
    const label = placeLabel({ state, area: area.trim().replace(/,/g, '') || undefined })
    if (!value.includes(label)) onChange([...value, label].slice(0, 30))
    setArea('')
  }

  return (
    <div>
      <label className="block text-sm font-semibold mb-1">
        Areas I serve <span className="font-normal text-merqt-text-muted">(optional)</span>
      </label>
      <p className="text-xs text-merqt-text-muted mb-2">
        Add everywhere you travel or deliver to, so clients there can find you. Leave the area empty for a whole state.
      </p>
      {value.length > 0 && (
        <div className="flex gap-1.5 flex-wrap mb-2">
          {value.map((label) => (
            <button
              key={label}
              type="button"
              aria-label={`Remove ${label}`}
              onClick={() => onChange(value.filter((v) => v !== label))}
              className="text-xs font-semibold px-2.5 py-1 rounded-pill bg-merqt-indigo-soft text-merqt-indigo-dark"
            >
              {label === NATIONWIDE ? 'All of Nigeria' : label} ×
            </button>
          ))}
        </div>
      )}
      {!nationwide && (
        <div className="space-y-2">
          <PlaceFields state={state} area={area} onChange={(s, a) => { setState(s); setArea(a) }} areaPlaceholder="Area (optional)" />
          <button
            type="button"
            disabled={!state || value.length >= 30}
            onClick={add}
            className="text-xs font-semibold text-merqt-indigo disabled:text-merqt-text-muted"
          >
            + Add {state ? placeLabel({ state, area: area.trim() || undefined }) : 'this place'}
          </button>
        </div>
      )}
      <label className="flex items-center gap-2 text-sm mt-2">
        <input type="checkbox" checked={nationwide} onChange={(e) => onChange(e.target.checked ? [NATIONWIDE] : [])} />
        I serve all of Nigeria
      </label>
    </div>
  )
}
