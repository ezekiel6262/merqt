import { notFound } from 'next/navigation'
import Link from 'next/link'
import { currentUserIsAdmin } from '@/lib/admin'
import { ONLINE_PAYMENTS } from '@/lib/payments'

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!(await currentUserIsAdmin())) notFound()

  return (
    <div>
      <div className="bg-merqt-surface border-b border-merqt-border">
        <div className="max-w-2xl mx-auto px-5 h-11 flex items-center gap-4 overflow-x-auto">
          <Link href="/admin" className="text-[13px] font-semibold text-merqt-text-muted hover:text-merqt-text">
            Overview
          </Link>
          {ONLINE_PAYMENTS && <Link href="/admin/refunds" className="text-[13px] font-semibold text-merqt-text-muted hover:text-merqt-text">
            Refunds
          </Link>}
          <Link href="/admin/verifications" className="text-[13px] font-semibold text-merqt-text-muted hover:text-merqt-text">
            Verifications
          </Link>
          <Link href="/admin/reviews" className="text-[13px] font-semibold text-merqt-text-muted hover:text-merqt-text">
            Reviews
          </Link>
          <Link href="/admin/listings" className="text-[13px] font-semibold text-merqt-text-muted hover:text-merqt-text">
            Listings
          </Link>
          <Link href="/admin/projects" className="text-[13px] font-semibold text-merqt-text-muted hover:text-merqt-text">
            Projects
          </Link>
          <Link href="/admin/connections" className="text-[13px] font-semibold text-merqt-text-muted hover:text-merqt-text">
            Connections
          </Link>
          <Link href="/admin/disputes" className="text-[13px] font-semibold text-merqt-text-muted hover:text-merqt-text">
            Disputes
          </Link>
          {ONLINE_PAYMENTS && <Link href="/admin/payouts" className="text-[13px] font-semibold text-merqt-text-muted hover:text-merqt-text">
            Payouts
          </Link>}
          <Link href="/admin/analytics" className="text-[13px] font-semibold text-merqt-text-muted hover:text-merqt-text">
            Analytics
          </Link>
        </div>
      </div>
      {children}
    </div>
  )
}
