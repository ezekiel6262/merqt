'use client'
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useUser } from '@clerk/nextjs'
import { useSupabaseClient } from '@/lib/supabase/client'
import { resolveActiveSellerId } from '@/lib/activeSeller'
import { signInUrl } from '@/lib/returnTo'
import { KIND_LABEL, PostKind, openBusinessConversation } from '@/lib/businessPosts'
import { DEFAULT_COUNTRY, countryName } from '@/lib/countries'
import { STATES } from '@/lib/places'
import { matchesText } from '@/lib/trades'
import { Avatar } from '@/components/ui/Avatar'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Skeleton } from '@/components/ui/Skeleton'
import { NetworkTabs } from '@/components/shared/NetworkTabs'
import { SignInLink } from '@/components/shared/SignInLink'

const ANY_COUNTRY = 'any'
const POST_COLUMNS =
  'id, seller_id, kind, item, quantity, details, country, state, active, moderation_status, moderation_reason, created_at, seller:sellers!inner(id, user_id, business_name, slug, logo_url, category, trade, city, verified, deactivated_at)'
const FIELD = 'w-full min-w-0 border border-merqt-border rounded px-3 py-2 text-sm bg-merqt-surface outline-none focus:border-merqt-indigo'

export default function BusinessConnectionsPage() {
  const { user, isLoaded } = useUser()
  const supabase = useSupabaseClient()
  const router = useRouter()

  const [loading, setLoading] = useState(true)
  const [userId, setUserId] = useState<string | null>(null)
  const [mySellers, setMySellers] = useState<any[]>([])
  const [sellerId, setSellerId] = useState('')
  const [myPosts, setMyPosts] = useState<any[]>([])
  const [matches, setMatches] = useState<Record<string, any[]>>({})
  const [everyone, setEveryone] = useState<any[]>([])

  const [kind, setKind] = useState<PostKind>('offer')
  const [item, setItem] = useState('')
  const [quantity, setQuantity] = useState('')
  const [state, setState] = useState('')
  const [details, setDetails] = useState('')
  const [posting, setPosting] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const [browseKind, setBrowseKind] = useState<PostKind | ''>('')
  const [browseText, setBrowseText] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [confirmingId, setConfirmingId] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!isLoaded) return
    const { data: all } = await supabase.from('business_posts').select(POST_COLUMNS)
      .eq('active', true).eq('moderation_status', 'approved').is('seller.deactivated_at', null)
      .order('created_at', { ascending: false }).limit(200)
    const publicPosts: any[] = all ?? []
    setEveryone(publicPosts)

    const { data: me } = user ? await supabase.from('users').select('id').eq('clerk_id', user.id).maybeSingle() : { data: null }
    if (!me) { setLoading(false); return }
    setUserId(me.id)
    const { data: sellers } = await supabase.from('sellers').select('id, business_name, country')
      .eq('user_id', me.id).eq('is_personal_shim', false).is('deactivated_at', null).order('created_at', { ascending: true })
    const mine = sellers ?? []
    setMySellers(mine)
    setSellerId((prev) => prev || resolveActiveSellerId(mine) || '')
    if (mine.length === 0) { setLoading(false); return }

    const [{ data: own }, { data: pairs }] = await Promise.all([
      supabase.from('business_posts').select(POST_COLUMNS).in('seller_id', mine.map((s: any) => s.id)).order('created_at', { ascending: false }),
      supabase.rpc('my_business_matches'),
    ])
    setMyPosts(own ?? [])

    const byId = new Map(publicPosts.map((p) => [p.id, p]))
    const missing = Array.from(new Set((pairs ?? []).map((p: any) => p.match_id as string))).filter((id) => !byId.has(id as string)) as string[]
    if (missing.length > 0) {
      const { data: older } = await supabase.from('business_posts').select(POST_COLUMNS).in('id', missing.slice(0, 100))
      for (const p of older ?? []) byId.set((p as any).id, p)
    }
    const grouped: Record<string, any[]> = {}
    for (const { post_id, match_id } of (pairs ?? []) as any[]) {
      const match = byId.get(match_id)
      if (match) (grouped[post_id] ??= []).push(match)
    }
    setMatches(grouped)
    setLoading(false)
  }, [isLoaded, user, supabase])

  useEffect(() => { load() }, [load])

  async function submit() {
    setPosting(true); setError(''); setMessage('')
    try {
      const res = await fetch('/api/agents/connections/post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sellerId, kind, item, quantity, state: state === ANY_COUNTRY ? '' : state, anyCountry: state === ANY_COUNTRY, details }),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error ?? 'Something went wrong'); return }
      setItem(''); setQuantity(''); setDetails(''); setState('')
      setMessage(data.verdict === 'approved'
        ? "Posted. Any matches are below, and we'll notify you about new ones."
        : `Saved, and under review before others can see it. ${data.reason}`)
      await load()
    } catch {
      setError('Could not reach Merqt. Check your connection and try again.')
    } finally {
      setPosting(false)
    }
  }

  async function change(id: string, action: 'pause' | 'resume' | 'delete') {
    setBusyId(id); setError('')
    const table = supabase.from('business_posts')
    const { error: changeError } = await (action === 'delete' ? table.delete().eq('id', id) : table.update({ active: action === 'resume' }).eq('id', id))
    if (changeError) setError(changeError.message)
    setConfirmingId(null)
    await load()
    setBusyId(null)
  }

  async function contact(post: any, mine?: any) {
    if (!user) { router.push(signInUrl()); return }
    if (!userId || mySellers.length === 0) { router.push('/onboarding'); return }
    setBusyId(post.id); setError('')
    try {
      const conversationId = await openBusinessConversation(
        supabase, { userId, sellerIds: mySellers.map((s) => s.id) }, { sellerId: post.seller.id, userId: post.seller.user_id }
      )
      const myName = mySellers.find((s) => s.id === (mine?.seller_id ?? sellerId))?.business_name?.trim()
      const draft = `Hi, this is ${myName} on Merqt. ${post.kind === 'offer' ? `I saw you offer ${post.item} and I'm interested.` : `I saw you're looking for ${post.item} and I can help.`}`
      router.push(`/activity?${new URLSearchParams({ tab: 'messages', convo: conversationId, draft })}`)
    } catch (err: any) {
      setError(err.message ?? 'Could not open a conversation')
    } finally {
      setBusyId(null)
    }
  }

  const postingCountry = mySellers.find((s) => s.id === sellerId)?.country ?? DEFAULT_COUNTRY
  const mySellerIds = useMemo(() => new Set(mySellers.map((s) => s.id)), [mySellers])
  const browse = everyone.filter((p) =>
    (!browseKind || p.kind === browseKind) &&
    matchesText(browseText, { ...p.seller, name: p.item, bio: p.details, headline: p.state })
  )

  function renderPost(post: any, mine?: any) {
    return (
      <Card key={post.id} className="p-3.5 min-w-0">
        <div className="flex items-center justify-between gap-2 min-h-[24px]">
          <p className="text-[11px] font-bold text-merqt-text-muted">{KIND_LABEL[post.kind as PostKind]}</p>
          {post.seller.verified && <Badge label="Identity verified" tone="success" />}
        </div>
        <p className="text-[15px] font-semibold break-words">{post.item}</p>
        <p className="text-xs text-merqt-text-muted mb-2">
          {[post.quantity, post.state ? `For businesses in or serving ${post.state}` : !post.country ? 'Open to any country' : null].filter(Boolean).join(' · ')}
        </p>
        {post.details && <p className="text-sm mb-2.5 break-words">{post.details}</p>}
        <div className="flex items-center gap-2.5 border-t border-merqt-border pt-2.5">
          <Link href={`/@${post.seller.slug}`} className="flex items-center gap-2.5 min-w-0 flex-1">
            <Avatar src={post.seller.logo_url} name={post.seller.business_name} size={32} shape="square" />
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold truncate">{post.seller.business_name}</span>
              <span className="block text-[11.5px] text-merqt-text-muted truncate">{post.seller.trade ?? post.seller.category} · {post.seller.city}</span>
            </span>
          </Link>
          {!mySellerIds.has(post.seller_id) && (
            <Button size="sm" disabled={busyId === post.id} onClick={() => contact(post, mine)}>Message</Button>
          )}
        </div>
      </Card>
    )
  }

  return (
    <div className="min-h-screen bg-merqt-bg py-7 px-5">
      <div className="max-w-3xl mx-auto">
        <NetworkTabs current="business" />
        <h1 className="font-serif text-2xl font-semibold text-merqt-text mb-1">Business connections</h1>
        <p className="text-sm text-merqt-text-muted mb-5">
          Say what your business offers or needs, like a ginger farmer looking for an exporter. Merqt finds the businesses that fit.
        </p>

        {loading ? (
          <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-card" />)}</div>
        ) : (
          <>
            {mySellers.length === 0 ? (
              <Card className="p-4 mb-7 flex items-center justify-between gap-3 flex-wrap">
                <p className="text-sm">You need a business profile to post and message other businesses here.</p>
                {user ? <Link href="/onboarding"><Button>Create one</Button></Link> : <SignInLink><Button>Sign in</Button></SignInLink>}
              </Card>
            ) : (
              <Card className="p-4 mb-7 space-y-3">
                {mySellers.length > 1 && (
                  <select aria-label="Posting as" className={FIELD} value={sellerId} onChange={(e) => { setSellerId(e.target.value); setState('') }}>
                    {mySellers.map((s) => <option key={s.id} value={s.id}>{s.business_name}</option>)}
                  </select>
                )}
                <div className="flex gap-2">
                  {(['offer', 'need'] as PostKind[]).map((k) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={kind === k}
                      onClick={() => setKind(k)}
                      className={`flex-1 py-2 rounded border text-sm font-semibold ${kind === k ? 'bg-merqt-indigo-soft text-merqt-indigo-dark border-merqt-indigo' : 'border-merqt-border text-merqt-text-muted'}`}
                    >
                      {k === 'offer' ? 'We offer' : "We're looking for"}
                    </button>
                  ))}
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <input aria-label="What is it?" className={FIELD} maxLength={80} value={item} onChange={(e) => setItem(e.target.value)} placeholder="What is it? e.g. Fresh ginger" />
                  <input aria-label="How much?" className={FIELD} maxLength={60} value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="How much? e.g. 5 tonnes a month" />
                </div>
                <select aria-label="Where should the other business be?" className={FIELD} value={state} onChange={(e) => setState(e.target.value)}>
                  <option value="">Connect me with businesses anywhere in {countryName(postingCountry)}</option>
                  <option value={ANY_COUNTRY}>Connect me with businesses in any country</option>
                  {postingCountry === DEFAULT_COUNTRY && STATES.map((s) => <option key={s} value={s}>Only businesses in or serving {s}</option>)}
                </select>
                <textarea aria-label="Details" className={`${FIELD} resize-none`} rows={2} maxLength={500} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Anything else they should know (optional)" />
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs text-merqt-text-muted">Anyone on Merqt can see this.</p>
                  <Button disabled={posting || item.trim().length < 2} onClick={submit}>{posting ? 'Posting...' : 'Post'}</Button>
                </div>
              </Card>
            )}
            {message && <p role="status" className="text-sm text-merqt-success-dark mb-4">{message}</p>}
            {error && <p role="alert" className="text-sm text-merqt-ochre-dark mb-4">{error}</p>}

            {myPosts.length > 0 && (
              <section className="mb-8">
                <h2 className="font-serif text-lg font-semibold mb-3">Your posts and matches</h2>
                <div className="space-y-5">
                  {myPosts.map((p) => {
                    const found = matches[p.id] ?? []
                    const live = p.active && p.moderation_status === 'approved'
                    return (
                      <div key={p.id}>
                        <div className="flex items-baseline gap-x-3 gap-y-1 flex-wrap mb-2">
                          <p className="text-sm font-semibold break-words">{KIND_LABEL[p.kind as PostKind]}: {p.item}</p>
                          {p.moderation_status !== 'rejected' && (
                            <button disabled={busyId === p.id} onClick={() => change(p.id, p.active ? 'pause' : 'resume')} className="text-xs font-semibold text-merqt-indigo">
                              {p.active ? 'Pause' : 'Resume'}
                            </button>
                          )}
                          {confirmingId === p.id ? (
                            <button disabled={busyId === p.id} onClick={() => change(p.id, 'delete')} className="text-xs font-semibold text-merqt-ochre-dark">Delete for good?</button>
                          ) : (
                            <button onClick={() => setConfirmingId(p.id)} className="text-xs font-semibold text-merqt-text-muted">Delete</button>
                          )}
                        </div>
                        {found.length > 0 ? (
                          <div className="grid gap-3 sm:grid-cols-2">{found.map((m) => renderPost(m, p))}</div>
                        ) : (
                          <p className="text-xs text-merqt-text-muted">
                            {p.moderation_status === 'rejected' ? `Not approved: ${p.moderation_reason}`
                              : p.moderation_status === 'flagged' ? `Under review. ${p.moderation_reason ?? ''}`
                              : live ? "No matches yet. We'll notify you when a business fits." : 'Paused. Others can\'t see it.'}
                          </p>
                        )}
                      </div>
                    )
                  })}
                </div>
              </section>
            )}

            <section>
              <h2 className="font-serif text-lg font-semibold mb-3">All businesses</h2>
              <div className="flex gap-2 mb-4">
                <input aria-label="Search posts" className={FIELD} value={browseText} onChange={(e) => setBrowseText(e.target.value)} placeholder="Search, e.g. ginger" />
                <select aria-label="Show" className={`${FIELD} max-w-[150px]`} value={browseKind} onChange={(e) => setBrowseKind(e.target.value as PostKind | '')}>
                  <option value="">Everything</option>
                  <option value="offer">Offers</option>
                  <option value="need">Looking for</option>
                </select>
              </div>
              {browse.length === 0 ? (
                <Card className="p-8 text-center">
                  <p className="text-sm text-merqt-text-muted">{everyone.length === 0 ? 'No posts yet. Be the first to say what you offer or need.' : 'Nothing matches that search.'}</p>
                </Card>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">{browse.map((p) => renderPost(p))}</div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  )
}
