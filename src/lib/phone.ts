import parsePhoneNumber, { type CountryCode } from 'libphonenumber-js/min'
import { COUNTRIES, DEFAULT_COUNTRY } from './countries'

// The full international number, digits only, from whatever someone typed:
// 0803 123 4567, +233 24 123 4567 or 00447700900123. A number without a
// country code is read as one from the business's country. Null when it can't
// be a real number. Use on the server or load it when needed: it is large.
export function fullNumber(raw: string | null | undefined, country?: string | null): string | null {
  const home = (country || DEFAULT_COUNTRY) as CountryCode
  const text = (raw ?? '').trim().replace(/^00/, '+').replace(/^\+2340(?=\d{10}$)/, '+234')
  const digits = text.replace(/\D/g, '')
  const dial = COUNTRIES.find((c) => c.code === home)?.dial ?? ''
  const read = (number: string) => {
    try {
      return parsePhoneNumber(number, home)
    } catch {
      return undefined
    }
  }
  // People also write the country code and leave out the +.
  const attempts = digits.startsWith(dial) ? [`+${digits}`, text] : [text, `+${digits}`]
  const number = attempts.map(read).find((n) => n?.isValid())
    // New number ranges take a while to be recognised, so trust a clear +.
    ?? (text.startsWith('+') ? [read(text)].find((n) => n?.isPossible()) : undefined)
  return number ? number.number.slice(1) : null
}
