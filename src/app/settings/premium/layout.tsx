import { notFound } from 'next/navigation'
import { ONLINE_PAYMENTS } from '@/lib/payments'

export default function PremiumLayout({ children }: { children: React.ReactNode }) {
  if (!ONLINE_PAYMENTS) notFound()
  return children
}
