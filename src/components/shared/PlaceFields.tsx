'use client'

import { useId, useState } from 'react'
import { COUNTRIES, DEFAULT_COUNTRY, countryName } from '@/lib/countries'
import { CITIES, PLACES, STATES, WORLDWIDE, serviceLabel } from '@/lib/places'

const FIELD = 'w-full min-w-0 border border-merqt-border rounded px-3 py-2 text-sm bg-merqt-surface outline-none focus:border-merqt-indigo disabled:bg-merqt-bg'

export type Place = { country: string; state: string; area: string }

export function CountrySelect({ value, onChange, emptyLabel, label = 'Country' }: {
  value: string
  onChange: (country: string) => void
  emptyLabel?: string
  label?: string
}) {
  return (
    <select aria-label={label} className={FIELD} value={value} onChange={(e) => onChange(e.target.value)}>
      {emptyLabel && <option value="">{emptyLabel}</option>}
      {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
    </select>
  )
}

// Nigeria has a fixed list of states. Everywhere else people type their city.
function StateAndArea({ country, state, area, onChange, emptyLabel, areaPlaceholder }: {
  country: string
  state: string
  area: string
  onChange: (state: string, area: string) => void
  emptyLabel?: string
  areaPlaceholder?: string
}) {
  const listId = useId()
  const nigeria = country === DEFAULT_COUNTRY
  return (
    <>
      {nigeria ? (
        <select aria-label="State" className={FIELD} value={state} onChange={(e) => onChange(e.target.value, '')}>
          <option value="">{emptyLabel ?? 'State'}</option>
          {STATES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      ) : (
        <>
          <input
            aria-label="City"
            className={FIELD}
            list={`${listId}-cities`}
            maxLength={60}
            value={state}
            disabled={!country}
            onChange={(e) => onChange(e.target.value.replace(/,/g, ''), area)}
            placeholder={country ? emptyLabel && emptyLabel !== 'State' ? 'Any city' : 'City' : 'Choose a country first'}
          />
          <datalist id={`${listId}-cities`}>
            {Object.keys(CITIES[country] ?? {}).map((c) => <option key={c} value={c} />)}
          </datalist>
        </>
      )}
      <input
        aria-label="Area"
        className={FIELD}
        list={listId}
        maxLength={60}
        value={area}
        disabled={!state}
        onChange={(e) => onChange(state, e.target.value)}
        placeholder={state ? areaPlaceholder ?? (nigeria ? 'Area, e.g. Lekki' : 'Area (optional)') : nigeria ? 'Choose a state first' : 'Area'}
      />
      <datalist id={listId}>
        {nigeria && Object.keys(PLACES[state] ?? {}).map((a) => <option key={a} value={a} />)}
      </datalist>
    </>
  )
}

export function PlaceFields({ country, state, area, onChange, anyCountryLabel, stateLabel, areaPlaceholder }: Place & {
  onChange: (place: Place) => void
  // Searching can cover every country. A business has to be in one.
  anyCountryLabel?: string
  stateLabel?: string
  areaPlaceholder?: string
}) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      <div className="col-span-2 sm:col-span-1">
        <CountrySelect value={country} emptyLabel={anyCountryLabel} onChange={(next) => onChange({ country: next, state: '', area: '' })} />
      </div>
      <StateAndArea
        country={country}
        state={state}
        area={area}
        emptyLabel={stateLabel}
        areaPlaceholder={areaPlaceholder}
        onChange={(s, a) => onChange({ country, state: s, area: s.trim() ? a : '' })}
      />
    </div>
  )
}

export function ServiceAreas({ country, value, onChange }: { country: string; value: string[]; onChange: (next: string[]) => void }) {
  const [state, setState] = useState('')
  const [area, setArea] = useState('')
  const nation = countryName(country)
  const everywhere = value.includes(WORLDWIDE)
  const nationwide = value.includes(nation)
  const label = serviceLabel({ state: state.trim(), area: area.trim().replace(/,/g, '') || undefined })

  function add() {
    if (!value.includes(label)) onChange([...value, label].slice(0, 30))
    setArea('')
  }

  return (
    <div>
      <label className="block text-sm font-semibold mb-1">
        Areas I serve <span className="font-normal text-merqt-text-muted">(optional)</span>
      </label>
      <p className="text-xs text-merqt-text-muted mb-2">
        Add everywhere you travel or deliver to, so clients there can find you.
        {' '}Leave the area empty for a whole {country === DEFAULT_COUNTRY ? 'state' : 'city'}.
      </p>
      {value.length > 0 && (
        <div className="flex gap-1.5 flex-wrap mb-2">
          {value.map((place) => (
            <button
              key={place}
              type="button"
              aria-label={`Remove ${place}`}
              onClick={() => onChange(value.filter((v) => v !== place))}
              className="text-xs font-semibold px-2.5 py-1 rounded-pill bg-merqt-indigo-soft text-merqt-indigo-dark"
            >
              {servedText(place, country)} ×
            </button>
          ))}
        </div>
      )}
      {!nationwide && !everywhere && (
        <div className="space-y-2">
          <div className="flex gap-2">
            <StateAndArea country={country} state={state} area={area} onChange={(s, a) => { setState(s); setArea(s.trim() ? a : '') }} areaPlaceholder="Area (optional)" />
          </div>
          <button
            type="button"
            disabled={!state.trim() || value.length >= 30}
            onClick={add}
            className="text-xs font-semibold text-merqt-indigo disabled:text-merqt-text-muted"
          >
            + Add {state.trim() ? label : 'this place'}
          </button>
        </div>
      )}
      <label className="flex items-center gap-2 text-sm mt-2">
        <input type="checkbox" checked={nationwide} onChange={(e) => onChange(e.target.checked ? [nation] : [])} />
        I serve all of {nation}
      </label>
      <label className="flex items-center gap-2 text-sm mt-2">
        <input type="checkbox" checked={everywhere} onChange={(e) => onChange(e.target.checked ? [WORLDWIDE] : [])} />
        I serve any country, online or by shipping
      </label>
    </div>
  )
}

// "Lagos" the way customers read it. The whole country is spelled out.
export function servedText(place: string, country: string | null | undefined) {
  if (place === WORLDWIDE) return 'Any country'
  return place === countryName(country) ? `All of ${place}` : place
}
