import { headers } from 'next/headers'
import { isCountry } from './countries'

// Vercel works this out from the connection. Empty when it can't tell.
export function visitorCountry(from: Pick<Headers, 'get'> = headers()): string {
  const code = from.get('x-vercel-ip-country')
  return isCountry(code) ? code : ''
}
