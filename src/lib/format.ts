import { DEFAULT_CURRENCY } from './countries'

// Currencies people know by a sign. "$" alone means US dollars, so the others
// say which dollar they are. Anything not listed shows its code.
const SIGNS: Record<string, string> = {
  NGN: '₦', USD: '$', GBP: '£', EUR: '€', GHS: 'GH₵', KES: 'KSh ', UGX: 'USh ', TZS: 'TSh ', ZAR: 'R', INR: '₹', PKR: '₨', BDT: '৳',
  CAD: 'CA$', AUD: 'A$', NZD: 'NZ$', SGD: 'S$', HKD: 'HK$', BRL: 'R$', MXN: 'MX$', JPY: 'JP¥', CNY: 'CN¥', KRW: '₩', PHP: '₱',
  VND: '₫', ILS: '₪', TRY: '₺', UAH: '₴', XOF: 'CFA ', XAF: 'FCFA ', LRD: 'L$', NAD: 'N$', JMD: 'J$', TTD: 'TT$', BBD: 'Bds$',
}

export const currencySign = (currency: string | null | undefined) => (SIGNS[currency || DEFAULT_CURRENCY] ?? currency ?? '').trim()

export function formatMoney(amount: number | string, currency?: string | null) {
  const code = currency || DEFAULT_CURRENCY
  const value = Number(amount)
  const digits = Number.isInteger(value) ? 0 : 2
  return (SIGNS[code] ?? `${code} `) + value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

// For payments through Merqt, which are only ever in naira.
export const formatNaira = (amount: number) => formatMoney(amount, 'NGN')

export function getInitials(name: string) {
  return name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('')
}

export function timeAgo(dateStr: string) {
  const ms = Date.now() - new Date(dateStr).getTime()
  const days = Math.floor(ms / (24 * 60 * 60 * 1000))
  if (days <= 0) return 'today'
  if (days === 1) return '1 day ago'
  if (days < 30) return `${days} days ago`
  const months = Math.floor(days / 30)
  if (months === 1) return '1 month ago'
  return `${months} months ago`
}
