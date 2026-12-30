import { GROUPS, TRADE_GROUPS, TradeChoice, groupOf } from '@/lib/trades'

const FIELD = 'w-full border border-merqt-border rounded px-3 py-2 text-sm bg-merqt-surface outline-none focus:border-merqt-indigo'

export function TradeSelect({
  value, onChange, emptyLabel, groupLabel = (g) => (g === 'Other' ? 'Something else' : `Other ${g.toLowerCase()}`), className = FIELD, label,
}: {
  value: TradeChoice
  onChange: (next: TradeChoice) => void
  emptyLabel: string
  groupLabel?: (group: string) => string
  className?: string
  label: string
}) {
  return (
    <select
      aria-label={label}
      className={className}
      value={value.trade ? `t:${value.trade}` : value.category ? `g:${value.category}` : ''}
      onChange={(e) => {
        const [kind, name] = [e.target.value.slice(0, 2), e.target.value.slice(2)]
        if (kind === 't:') onChange({ category: groupOf(name) ?? 'Other', trade: name })
        else onChange({ category: name, trade: null })
      }}
    >
      <option value="">{emptyLabel}</option>
      {GROUPS.map((g) => (
        <optgroup key={g} label={g}>
          {TRADE_GROUPS[g].map((t) => <option key={t} value={`t:${t}`}>{t}</option>)}
          <option value={`g:${g}`}>{groupLabel(g)}</option>
        </optgroup>
      ))}
    </select>
  )
}
