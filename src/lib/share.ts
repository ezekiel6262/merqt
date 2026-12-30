import type { Metadata } from 'next'

export const SITE_URL = 'https://merqt.com'

type Shareable = {
  slug: string
  business_name: string
  trade?: string | null
  category?: string | null
  city?: string | null
  bio?: string | null
  rating?: number | string | null
  order_count?: number | null
  verified?: boolean | null
  logo_url?: string | null
}

export const businessUrl = (slug: string) => `${SITE_URL}/@${slug}`

// "Crop Farmer in Zaria, Kaduna"
export function whatAndWhere(b: Shareable): string {
  return [b.trade ?? b.category, b.city].filter(Boolean).join(' in ')
}

export function shareMessage(b: Shareable, isOwner: boolean): string {
  const about = whatAndWhere(b)
  const name = b.business_name.trim()
  return isOwner
    ? `Hi! ${name} is now on Merqt${about ? ` (${about})` : ''}. See what I offer and message or order here:\n${businessUrl(b.slug)}`
    : `Check out ${name} on Merqt${about ? ` (${about})` : ''}:\n${businessUrl(b.slug)}`
}

export const whatsappShareUrl = (message: string) => `https://wa.me/?text=${encodeURIComponent(message)}`

// WhatsApp only accepts the full international number, but people type
// 0803 123 4567. Returns null when it can't be a real number.
export function whatsappNumber(raw: string | null | undefined): string | null {
  let digits = (raw ?? '').replace(/\D/g, '').replace(/^00/, '')
  if (/^2340\d{10}$/.test(digits)) digits = `234${digits.slice(4)}`
  else if (/^0[789]\d{9}$/.test(digits)) digits = `234${digits.slice(1)}`
  else if (/^[789]\d{9}$/.test(digits)) digits = `234${digits}`
  return /^[1-9]\d{9,14}$/.test(digits) ? digits : null
}

export function whatsappChatUrl(raw: string | null | undefined, message: string): string | null {
  const number = whatsappNumber(raw)
  return number && `https://wa.me/${number}?text=${encodeURIComponent(message)}`
}

// Apps keep a copy of a preview picture for a long time, so its address
// changes whenever something shown on it does.
function pictureVersion(b: Shareable): string {
  // The leading number is the design: raise it when the picture's layout changes.
  const text = [2, b.business_name, b.trade ?? b.category, b.city, Number(b.rating ?? 0).toFixed(1), b.order_count, b.verified, b.logo_url].join('|')
  let hash = 5381
  for (let i = 0; i < text.length; i++) hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0
  return hash.toString(36)
}

export function businessMetadata(b: Shareable, page = ''): Metadata {
  const about = whatAndWhere(b)
  const name = b.business_name.trim()
  const title = about ? `${name}: ${about}` : name
  const rating = Number(b.rating ?? 0)
  const orders = b.order_count ?? 0
  const bio = (b.bio ?? '').replace(/\s+/g, ' ').trim()
  const description = [
    rating > 0 && `Rated ${rating.toFixed(1)} out of 5.`,
    orders > 0 && `${orders} ${orders === 1 ? 'order' : 'orders'} on Merqt.`,
    bio ? (bio.length > 140 ? `${bio.slice(0, 139).trim()}…` : bio) : 'See what they offer, read reviews and get in touch on Merqt.',
  ].filter(Boolean).join(' ')
  const url = `${businessUrl(b.slug)}${page}`
  const image = {
    url: `${SITE_URL}/api/share-image?business=${encodeURIComponent(b.slug)}&v=${pictureVersion(b)}`,
    width: 1200, height: 630, alt: title,
  }
  return {
    title: `${title} | Merqt`,
    description,
    alternates: { canonical: url },
    openGraph: { type: 'website', siteName: 'Merqt', title, description, url, images: [image] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  }
}
