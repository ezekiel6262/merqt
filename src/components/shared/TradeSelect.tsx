'use client'

import { KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from 'react'
import { GROUPS, TRADE_GROUPS, TradeChoice, matchesText } from '@/lib/trades'

type Option = { key: string; label: string; group: string; choice: TradeChoice }

// A searchable list: typing narrows it, using everyday words as well as the
// trade names ("maid" finds Housekeeper).
export function TradeSelect({
  value, onChange, emptyLabel, groupLabel = (g) => (g === 'Other' ? 'Something else' : `Other ${g.toLowerCase()}`), label, onText,
}: {
  value: TradeChoice
  onChange: (next: TradeChoice) => void
  emptyLabel: string
  groupLabel?: (group: string) => string
  label: string
  // Set where typed words are useful even if nothing in the list is picked.
  onText?: (text: string) => void
}) {
  const listId = useId()
  const listRef = useRef<HTMLUListElement>(null)
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [active, setActive] = useState(0)

  const selected = value.trade ?? (value.category ? groupLabel(value.category) : '')
  const query = text.trim()

  const options = useMemo(() => {
    const all: Option[] = GROUPS.flatMap((g) => [
      ...TRADE_GROUPS[g].map((t) => ({ key: t, label: t, group: g, choice: { category: g, trade: t } })),
      { key: `all-${g}`, label: groupLabel(g), group: g, choice: { category: g, trade: null } },
    ])
    // The first row clears a choice, so it only appears once there is one.
    if (!query) return selected ? [{ key: 'none', label: emptyLabel, group: '', choice: { category: '', trade: null } }, ...all] : all
    // Trade names first, then everyday words for them, then the wider group.
    const rank = (o: Option) =>
      matchesText(query, { name: o.label }) ? 0 : matchesText(query, { trade: o.choice.trade }) ? 1 : matchesText(query, { name: o.group }) ? 2 : 3
    return all.filter((o) => rank(o) < 3).sort((a, b) => rank(a) - rank(b))
    // groupLabel is a fixed label function, recreated on each parent render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, emptyLabel, selected])

  useEffect(() => {
    if (open) listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [active, open])

  function type(next: string) {
    setText(next)
    setActive(0)
    setOpen(true)
    onText?.(next.trim())
  }

  function show() {
    setActive(query ? 0 : Math.max(0, options.findIndex((o) => o.label === selected)))
    setOpen(true)
  }

  function pick(option: Option) {
    onChange(option.choice)
    setText('')
    onText?.('')
    setOpen(false)
  }

  function leave() {
    setOpen(false)
    if (onText || !query) return
    const sure = options.find((o) => o.label.toLowerCase() === query.toLowerCase()) ?? (options.length === 1 ? options[0] : null)
    if (sure) pick(sure)
    else setText('')
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) show()
      else setActive((i) => Math.min(Math.max(i + (e.key === 'ArrowDown' ? 1 : -1), 0), Math.max(options.length - 1, 0)))
    } else if (e.key === 'Enter' && open && options[active]) {
      e.preventDefault()
      pick(options[active])
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  return (
    <div className="relative min-w-0">
      <input
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && options[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        maxLength={60}
        className="w-full border border-merqt-border rounded pl-3 pr-8 py-2 text-sm bg-merqt-surface outline-none focus:border-merqt-indigo"
        value={open || text ? text : selected}
        placeholder={open ? 'Type to search, e.g. plumber' : emptyLabel}
        onFocus={show}
        onClick={() => { if (!open) show() }}
        onChange={(e) => type(e.target.value)}
        onBlur={leave}
        onKeyDown={onKeyDown}
      />
      <svg aria-hidden viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-merqt-text-muted">
        <path d="m6 9 6 6 6-6" />
      </svg>
      {open && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={label}
          // Keeps focus in the box, so a tap or scroll here isn't a blur.
          onMouseDown={(e) => e.preventDefault()}
          className="absolute left-0 right-0 top-full mt-1 z-40 max-h-72 overflow-y-auto overscroll-contain bg-merqt-surface border border-merqt-border rounded shadow-md py-1 text-sm"
        >
          {options.length === 0 && (
            <li role="presentation" className="px-3 py-2 text-merqt-text-muted">
              {onText ? `No trade called "${query}". Press Search to look for it anyway.` : 'No match. Try another word.'}
            </li>
          )}
          {options.map((o, i) => (
            <li key={o.key} role="presentation">
              {!query && o.group && o.group !== options[i - 1]?.group && (
                <p className="px-3 pt-3 pb-1 text-[11px] font-bold text-merqt-text-muted">{o.group}</p>
              )}
              <div
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onClick={() => pick(o)}
                onMouseMove={() => setActive(i)}
                className={`px-3 py-2 cursor-pointer ${i === active ? 'bg-merqt-indigo-soft text-merqt-indigo-dark' : ''}`}
              >
                {o.label}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
