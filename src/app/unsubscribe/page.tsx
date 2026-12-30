import type { Metadata } from 'next'
import { EMAIL_TOPICS } from '@/lib/emailAlerts'
import { UnsubscribeClient } from './UnsubscribeClient'

export const metadata: Metadata = { title: 'Email alerts | Merqt', robots: { index: false }, referrer: 'no-referrer' }

export default function UnsubscribePage({ searchParams }: { searchParams: { t?: string; topic?: string } }) {
  const topic = EMAIL_TOPICS.find((t) => t === searchParams.topic)
  return <UnsubscribeClient token={typeof searchParams.t === 'string' ? searchParams.t : ''} topic={topic ?? null} />
}
