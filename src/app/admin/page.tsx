import { notFound } from 'next/navigation'
import { auth } from '@clerk/nextjs/server'
import { currentUserIsAdmin } from '@/lib/admin'
import { ONLINE_PAYMENTS } from '@/lib/payments'
import Link from 'next/link'
import { createAdminClient } from '@/lib/supabase/admin'
import { Card } from '@/components/ui/Card'

export const dynamic = 'force-dynamic'

async function count(admin: ReturnType<typeof createAdminClient>, table: string, filters: Record<string, string | boolean>) {
  let query = admin.from(table).select('id', { count: 'exact', head: true })
  for (const [col, val] of Object.entries(filters)) query = query.eq(col, val)
  const { count: n } = await query
  return n ?? 0
}

export default async function AdminOverviewPage() {
  if (!(await currentUserIsAdmin())) notFound()

  const admin = createAdminClient()

  const [pendingVerifications, flaggedReviews, flaggedListings, flaggedProjects, flaggedPosts, openDisputes, pendingPayouts, refundsNeeded, totalSellers, totalOrders] = await Promise.all([
    count(admin, 'sellers', { identity_status: 'pending' }),
    count(admin, 'reviews', { flagged_suspicious: true, hidden: false }),
    count(admin, 'products', { moderation_status: 'flagged' }),
    count(admin, 'projects', { moderation_status: 'flagged' }),
    count(admin, 'business_posts', { moderation_status: 'flagged' }),
    count(admin, 'orders', { dispute_status: 'reported' }),
    count(admin, 'orders', { payment_status: 'released', payout_status: 'pending' }),
    count(admin, 'orders', { refund_status: 'needed' }),
    count(admin, 'sellers', { is_personal_shim: false }),
    count(admin, 'orders', {}),
  ])

  // Refund alerts go to whoever this page has already checked is the admin.
  const { data: me } = await admin.from('users').select('id').eq('clerk_id', auth().userId!).maybeSingle()
  if (me) await admin.from('platform_settings').upsert({ key: 'admin_user_id', value: me.id })

  const cards = [
    { label: 'Refunds to send', value: refundsNeeded, href: '/admin/refunds' },
    { label: 'Pending verifications', value: pendingVerifications, href: '/admin/verifications' },
    { label: 'Flagged reviews', value: flaggedReviews, href: '/admin/reviews' },
    { label: 'Flagged listings', value: flaggedListings, href: '/admin/listings' },
    { label: 'Flagged projects', value: flaggedProjects, href: '/admin/projects' },
    { label: 'Flagged business posts', value: flaggedPosts, href: '/admin/connections' },
    { label: 'Open disputes', value: openDisputes, href: '/admin/disputes' },
    { label: 'Pending payouts', value: pendingPayouts, href: '/admin/payouts' },
    // With payments off, only show these if money is still owed.
  ].filter((c) => ONLINE_PAYMENTS || c.value > 0 || !['/admin/refunds', '/admin/payouts'].includes(c.href))

  return (
    <div className="min-h-screen bg-merqt-bg py-8 px-5">
      <div className="max-w-2xl mx-auto">
        <h1 className="font-serif text-2xl font-semibold text-merqt-text mb-1">Admin overview</h1>
        <p className="text-sm text-merqt-text-muted mb-6">
          {totalSellers} businesses · {totalOrders} orders on the platform
        </p>

        <div className="grid grid-cols-2 gap-3.5">
          {cards.map((c) => (
            <Link key={c.href} href={c.href}>
              <Card className="p-4 hover:border-merqt-indigo transition-colors">
                <p className="font-mono text-2xl font-semibold text-merqt-indigo mb-1">{c.value}</p>
                <p className="text-sm text-merqt-text-muted">{c.label}</p>
              </Card>
            </Link>
          ))}
        </div>
      </div>
    </div>
  )
}
