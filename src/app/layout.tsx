import { Navbar } from '@/components/shared/Navbar'
import type { Metadata } from 'next'
import { ClerkProvider } from '@clerk/nextjs'
import { Source_Serif_4, IBM_Plex_Sans, IBM_Plex_Mono } from 'next/font/google'
import './globals.css'

const sourceSerif = Source_Serif_4({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-source-serif',
})

const plexSans = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-plex-sans',
})

const plexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-plex-mono',
})

const title = 'Merqt: where independent businesses get found'
const description = 'Find plumbers, chefs, cleaners, food sellers and other independent businesses near you, anywhere in Nigeria.'

export const metadata: Metadata = {
  metadataBase: new URL('https://merqt.com'),
  title,
  description,
  openGraph: { type: 'website', siteName: 'Merqt', title, description, images: [{ url: '/api/share-image?v=2', width: 1200, height: 630 }] },
  twitter: { card: 'summary_large_image' },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <ClerkProvider>
      <html lang="en" className={`${sourceSerif.variable} ${plexSans.variable} ${plexMono.variable}`}>
        <body>
          <Navbar />
          <div className="pb-16 md:pb-0">{children}</div>
        </body>
      </html>
    </ClerkProvider>
  )
}
