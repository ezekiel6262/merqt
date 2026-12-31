import { notFound } from 'next/navigation'
import { currentUserIsAdmin } from '@/lib/admin'
import { createAdminClient } from '@/lib/supabase/admin'
import { formatNaira } from '@/lib/format'
import { ONLINE_PAYMENTS } from '@/lib/payments'
import { Card } from '@/components/ui/Card'

export const dynamic = 'force-dynamic'

const AGENT_LABELS: Record<string, string> = {
  onboarding_agent: 'Onboarding',
  concierge_agent: 'Client concierge',
  moderation_agent: 'Listing moderation',
  shepherd_agent: 'Order-flow shepherd',
  review_intelligence_agent: 'Review intelligence',
  identity_verification_agent: 'Identity verification',
  seller_growth_agent: 'Business growth',
  feed_curation_agent: 'Feed curation',
}

function daysAgoIso(n: number) {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return d.toISOString()
}

function bucketByDay(rows: { created_at: string }[], days: number) {
  const buckets: { date: string; count: number }[] = []
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date()
    d.setDate(d.getDate() - i)
    buckets.push({ date: d.toISOString().slice(0, 10), count: 0 })
  }
  const byDate = new Map(buckets.map((b) => [b.date, b]))
  for (const r of rows) {
    const bucket = byDate.get(r.created_at.slice(0, 10))
    if (bucket) bucket.count++
  }
  return buckets
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function summarize(agentName: string, actionType: string, output: any): string {
  if (!output || typeof output !== 'object') return '-'
  switch (`${agentName}:${actionType}`) {
    case 'onboarding_agent:places_search':
      return `Found ${output.resultCount ?? 0} place${output.resultCount === 1 ? '' : 's'}`
    case 'onboarding_agent:places_verify':
      return output.verification?.reasoning ?? 'Verified place'
    case 'concierge_agent:search_parse':
      return output.explanation ?? '-'
    case 'moderation_agent:listing_check':
      if (output.imageMismatch) return `Rejected (photo mismatch): ${output.mismatchReason}`
      return output.verdict === 'approved' ? 'Approved' : `Flagged (${output.flaggedCategory ?? output.verdict}): ${output.reason}`
    case 'shepherd_agent:stuck_check':
      return output.note ?? 'Flagged as stuck'
    case 'shepherd_agent:dispute_report':
      return `${output.category ?? 'other'} - ${output.suggestedAction ?? ''}`
    case 'review_intelligence_agent:review_check':
      return output.flagged ? `Flagged: ${output.reason}` : 'Not flagged'
    case 'identity_verification_agent:document_precheck':
      return output.status === 'rejected' ? `Rejected: ${output.reason}` : 'Passed pre-check, queued for review'
    case 'seller_growth_agent:growth_tip':
      return output.tip ?? '-'
    case 'feed_curation_agent:feed_rerank':
      return `Reordered ${Array.isArray(output.order) ? output.order.length : '?'} posts`
    default: {
      const s = JSON.stringify(output)
      return s.length > 140 ? s.slice(0, 140) + '...' : s
    }
  }
}

type EscrowEarnings = {
  completed: number
  fees: number
  refunded: number
  paystack_charges: number
  held: number
  held_fees: number
}

function MoneyRow({ label, amount }: { label: string; amount: number }) {
  return (
    <div className="flex justify-between gap-3">
      <span>{label}</span>
      <span className="font-mono whitespace-nowrap">{amount < 0 ? `-${formatNaira(-amount)}` : formatNaira(amount)}</span>
    </div>
  )
}

function GrowthRow({ label, buckets, color }: { label: string; buckets: { date: string; count: number }[]; color: string }) {
  const max = Math.max(1, ...buckets.map((b) => b.count))
  const total = buckets.reduce((sum, b) => sum + b.count, 0)
  return (
    <div className="mb-4 last:mb-0">
      <div className="flex justify-between items-baseline mb-1.5">
        <span className="text-xs font-semibold text-merqt-text-muted">{label}</span>
        <span className="font-mono text-xs text-merqt-text-muted">{total} in 14 days</span>
      </div>
      <div className="flex items-end gap-1 h-10">
        {buckets.map((b) => (
          <div key={b.date} className="flex-1 h-full flex items-end" title={`${b.date}: ${b.count}`}>
            <div className={`w-full rounded-t ${color}`} style={{ height: `${Math.max(4, (b.count / max) * 100)}%` }} />
          </div>
        ))}
      </div>
    </div>
  )
}

export default async function AdminAnalyticsPage() {
  if (!(await currentUserIsAdmin())) notFound()

  const admin = createAdminClient()

  const [{ data: recentActions }, { data: allActions30d }, { data: userRows }, { data: sellerRows }, { data: orderRows }, { data: earnings }] = await Promise.all([
    admin.from('agent_actions').select('agent_name, action_type, output, confidence, created_at').order('created_at', { ascending: false }).limit(30),
    admin.from('agent_actions').select('agent_name, created_at').gte('created_at', daysAgoIso(30)),
    admin.from('users').select('created_at').gte('created_at', daysAgoIso(14)),
    admin.from('sellers').select('created_at').gte('created_at', daysAgoIso(14)),
    admin.from('orders').select('created_at').gte('created_at', daysAgoIso(14)),
    admin.rpc('escrow_earnings').single<EscrowEarnings>(),
  ])

  const agentCounts = new Map<string, number>()
  for (const a of allActions30d ?? []) {
    agentCounts.set(a.agent_name, (agentCounts.get(a.agent_name) ?? 0) + 1)
  }
  const agentRows = Array.from(agentCounts.entries()).sort((a, b) => b[1] - a[1])

  const signupBuckets = bucketByDay(userRows ?? [], 14)
  const sellerBuckets = bucketByDay(sellerRows ?? [], 14)
  const orderBuckets = bucketByDay(orderRows ?? [], 14)

  return (
    <div className="min-h-screen bg-merqt-bg py-8 px-5">
      <div className="max-w-2xl mx-auto">
        <h1 className="font-serif text-2xl font-semibold text-merqt-text mb-1">Analytics</h1>
        <p className="text-sm text-merqt-text-muted mb-6">Platform growth and agent activity, at a glance.</p>

        {ONLINE_PAYMENTS && earnings && (
          <Card className="p-4 mb-5">
            <p className="text-sm font-semibold mb-3">Earned from escrow orders (all time)</p>
            <div className="flex flex-col gap-2 text-sm">
              <MoneyRow label={`Fees from ${earnings.completed} completed order${earnings.completed === 1 ? '' : 's'}`} amount={earnings.fees} />
              <MoneyRow
                label={`Paystack charges${earnings.refunded ? `, including ${earnings.refunded} cancelled` : ''}`}
                amount={-earnings.paystack_charges}
              />
              <div className="border-t border-merqt-border pt-2 font-semibold">
                <MoneyRow label="Merqt kept" amount={Math.round((earnings.fees - earnings.paystack_charges) * 100) / 100} />
              </div>
            </div>
            <p className="text-xs text-merqt-text-muted mt-3">
              {earnings.held > 0 && `${formatNaira(earnings.held_fees)} more in fees from ${earnings.held} paid order${earnings.held === 1 ? '' : 's'} still in progress. `}
              Paystack&apos;s charge for sending payouts is not included.
            </p>
          </Card>
        )}

        <Card className="p-4 mb-5">
          <p className="text-sm font-semibold mb-3">Growth (last 14 days)</p>
          <GrowthRow label="New signups" buckets={signupBuckets} color="bg-merqt-indigo" />
          <GrowthRow label="New businesses" buckets={sellerBuckets} color="bg-merqt-ochre" />
          <GrowthRow label="Orders placed" buckets={orderBuckets} color="bg-merqt-success" />
        </Card>

        <Card className="p-4 mb-5">
          <p className="text-sm font-semibold mb-3">Agent activity (last 30 days)</p>
          {agentRows.length === 0 && <p className="text-xs text-merqt-text-muted">No agent activity yet in this window.</p>}
          <div className="flex flex-col gap-2">
            {agentRows.map(([name, count]) => (
              <div key={name} className="flex justify-between items-center text-sm">
                <span>{AGENT_LABELS[name] ?? name}</span>
                <span className="font-mono text-merqt-text-muted">{count}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-4">
          <p className="text-sm font-semibold mb-3">Recent activity</p>
          {(!recentActions || recentActions.length === 0) && (
            <p className="text-xs text-merqt-text-muted">No agent activity logged yet.</p>
          )}
          <div className="flex flex-col divide-y divide-merqt-border">
            {(recentActions ?? []).map((a, i) => (
              <div key={i} className="py-2.5 first:pt-0 last:pb-0">
                <div className="flex justify-between items-baseline gap-2 mb-1">
                  <span className="text-xs font-semibold">{AGENT_LABELS[a.agent_name] ?? a.agent_name}</span>
                  <span className="text-[11px] text-merqt-text-muted whitespace-nowrap">
                    {new Date(a.created_at).toLocaleString('en-NG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <p className="text-xs text-merqt-text-muted leading-relaxed">{summarize(a.agent_name, a.action_type, a.output)}</p>
              </div>
            ))}
          </div>
        </Card>

      </div>
    </div>
  )
}
