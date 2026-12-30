import { readFile } from 'fs/promises'
import path from 'path'
import { ImageResponse } from 'next/og'
import { createClient } from '@/lib/supabase/server'
import { getInitials } from '@/lib/format'

export const dynamic = 'force-dynamic'

// The picture WhatsApp and other apps show when a Merqt link is shared.
// ?business=<slug> draws that business; without it, Merqt itself.

const INDIGO = '#2b457d'
const INK = '#1f1a14'
const MUTED = '#6b635b'

const FONT_FILES = ['latin', 'latin-ext', 'vietnamese'].flatMap((set) => [
  { name: `serif-${set}`, weight: 700 as const, file: `source-serif-4-${set}-700-normal.woff` },
  { name: `sans-${set}`, weight: 400 as const, file: `ibm-plex-sans-${set}-400-normal.woff` },
])
const SERIF = 'serif-latin, serif-latin-ext, serif-vietnamese'
const SANS = 'sans-latin, sans-latin-ext, sans-vietnamese'

let fonts: Promise<{ name: string; weight: 400 | 700; data: Buffer }[]> | null = null
function loadFonts() {
  fonts ??= Promise.all(FONT_FILES.map(async ({ name, weight, file }) => ({
    name, weight, data: await readFile(path.join(process.cwd(), 'src/assets/share-fonts', file)),
  }))).catch((err) => { fonts = null; throw err })
  return fonts
}

// People can put any address in logo_url, so only fetch our image host, and
// ask it for a small square JPEG. WhatsApp ignores pictures over about 300 KB.
async function loadLogo(url: string | null): Promise<string | null> {
  const match = url?.match(/^https:\/\/res\.cloudinary\.com\/([\w-]+)\/image\/upload\/([\w\-./%]+)$/)
  if (!match) return null
  try {
    const res = await fetch(`https://res.cloudinary.com/${match[1]}/image/upload/c_fill,w_200,h_200,f_jpg,q_80/${match[2]}`, {
      signal: AbortSignal.timeout(3000), redirect: 'error', cache: 'no-store',
    })
    if (!res.ok || res.headers.get('content-type') !== 'image/jpeg') return null
    return `data:image/jpeg;base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`
  } catch {
    return null
  }
}

const shorten = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trim()}…` : text)

function Star() {
  return (
    <svg width="34" height="34" viewBox="0 0 24 24" fill="#bd821a">
      <path d="M12 2l3 6.6 7.2.8-5.4 4.9 1.5 7.1L12 17.8l-6.3 3.6 1.5-7.1L1.8 9.4 9 8.6z" />
    </svg>
  )
}

// WhatsApp often crops the picture to a square, so everything stays inside the
// middle 600 pixels.
function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', background: '#fbf4ec', fontFamily: SANS, color: INK }}>
      <div style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, alignItems: 'center', justifyContent: 'center', width: 590, textAlign: 'center' }}>{children}</div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: 88, background: INDIGO, color: '#fffdfb', fontFamily: SERIF, fontSize: 46 }}>merqt</div>
    </div>
  )
}

const CENTRED = { display: 'flex', justifyContent: 'center', textAlign: 'center' } as const

export async function GET(req: Request) {
  const slug = new URL(req.url).searchParams.get('business')?.slice(0, 100)
  let content = (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <div style={{ ...CENTRED, fontFamily: SERIF, fontSize: 72, lineHeight: 1.1, color: INDIGO }}>Find independent businesses near you</div>
      <div style={{ ...CENTRED, fontSize: 34, color: MUTED, marginTop: 24 }}>Plumbers, chefs, cleaners, food sellers and more</div>
    </div>
  )

  if (slug) {
    const { data: b } = await createClient()
      .from('sellers')
      .select('business_name, trade, category, city, rating, order_count, verified, logo_url, is_personal_shim, deactivated_at')
      .eq('slug', slug).maybeSingle()
    if (!b || b.is_personal_shim || b.deactivated_at) return new Response('Not found', { status: 404 })

    const logo = await loadLogo(b.logo_url)
    const name = shorten(b.business_name.trim(), 44)
    const rating = Number(b.rating ?? 0)
    // Long names wrap, so they get smaller type and a smaller picture.
    const photo = name.length > 26 ? 150 : 200
    content = (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
          <img src={logo} width={photo} height={photo} style={{ borderRadius: 24, border: '2px solid #d6cbbf' }} />
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: photo, height: photo, borderRadius: 24, background: '#dbe5fa', color: INDIGO, fontFamily: SERIF, fontSize: photo * 0.44 }}>
            {getInitials(name)}
          </div>
        )}
        <div style={{ ...CENTRED, fontFamily: SERIF, fontSize: name.length > 26 ? 42 : name.length > 16 ? 52 : 68, lineHeight: 1.1, marginTop: 24 }}>{name}</div>
        {(b.trade ?? b.category) && <div style={{ ...CENTRED, fontSize: 38, marginTop: 12 }}>{b.trade ?? b.category}</div>}
        {b.city && <div style={{ ...CENTRED, fontSize: 34, color: MUTED, marginTop: 2 }}>{shorten(b.city, 32)}</div>}
        {(rating > 0 || b.verified) && (
          <div style={{ display: 'flex', alignItems: 'center', fontSize: 30, marginTop: 12 }}>
            {rating > 0 && <Star />}
            {rating > 0 && <div style={{ display: 'flex', margin: b.verified ? '0 24px 0 10px' : '0 0 0 10px' }}>{rating.toFixed(1)}</div>}
            {b.verified && <div style={{ display: 'flex', background: '#d3ecd9', color: '#17492b', padding: '4px 16px', borderRadius: 8 }}>Verified</div>}
          </div>
        )}
      </div>
    )
  }

  return new ImageResponse(<Frame>{content}</Frame>, {
    width: 1200, height: 630, fonts: await loadFonts(),
    headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800' },
  })
}
