import { CURRENCIES } from '@/lib/countries'

export function CurrencySelect({ value, onChange, disabled }: { value: string; onChange: (code: string) => void; disabled?: boolean }) {
  return (
    <select
      aria-label="Currency"
      className="w-full border border-merqt-border rounded px-3 py-2 text-sm bg-merqt-surface outline-none focus:border-merqt-indigo disabled:bg-merqt-bg disabled:text-merqt-text-muted"
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    >
      {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.name} ({c.code})</option>)}
    </select>
  )
}
