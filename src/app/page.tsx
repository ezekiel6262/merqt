'use client'
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useUser } from '@clerk/nextjs'
import { useSupabaseClient } from '@/lib/supabase/client'
import { PUBLIC_SELLER_COLUMNS } from '@/lib/sellerColumns'
import { ensureUserRow } from '@/lib/ensureUser'
import { distanceText, matchPlace, nearestPlace } from '@/lib/places'
import { useGeolocation } from '@/lib/useGeolocation'
import { HomeSearch } from '@/components/shared/HomeSearch'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Skeleton } from '@/components/ui/Skeleton'
import { Avatar } from '@/components/ui/Avatar'
import { PostSocialBar } from '@/components/shared/PostSocialBar'
import { PostOwnerControls } from '@/components/shared/PostOwnerControls'

function timeAgoShort(dateStr: string) {
  const hours = Math.floor((Date.now() - new Date(dateStr).getTime()) / (60 * 60 * 1000))
  if (hours < 1) return 'just now'
  if (hours < 24) return `${hours}h`
  return `${Math.floor(hours / 24)}d`
}

const aroundMe = (point: { lat: number; lng: number }) => ({ where: nearestPlace(point), point, radiusKm: 30 })
const byDistance = (a: { distanceKm: number | null }, b: { distanceKm: number | null }) =>
  (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999)

export default function Home() {
  const { user } = useUser()
  const supabase = useSupabaseClient()
  const router = useRouter()

  const [loading, setLoading] = useState(true)
  const [posts, setPosts] = useState<any[]>([])
  const [postCandidates, setPostCandidates] = useState<any[]>([])
  const [sellers, setSellers] = useState<any[]>([])
  const [nearbySellerCandidates, setNearbySellerCandidates] = useState<any[]>([])
  const [nearbyUserCandidates, setNearbyUserCandidates] = useState<any[]>([])

  const { myLocation, locationStatus, requestLocation } = useGeolocation()

  const [ownUserId, setOwnUserId] = useState<string | null>(null)
  const [ownSellerIds, setOwnSellerIds] = useState<Set<string>>(new Set())
  const [followedSellerIds, setFollowedSellerIds] = useState<Set<string>>(new Set())
  const [followedUserIds, setFollowedUserIds] = useState<Set<string>>(new Set())

  async function loadHome() {
    const [{ data: postRows }, { data: sellerRows }, { data: nearbySellerRows }, { data: nearbyUserRows }] = await Promise.all([
      supabase.from('posts')
        .select('*, author:users(name, avatar_url, slug), seller:sellers(business_name, slug, logo_url, category), original:posts!repost_of_post_id(*, author:users(name, avatar_url, slug), seller:sellers(business_name, slug, logo_url, category))')
        .order('created_at', { ascending: false }).limit(20),
      supabase.from('sellers').select(PUBLIC_SELLER_COLUMNS).eq('is_personal_shim', false).is('deactivated_at', null).order('rating', { ascending: false }).limit(4),
      supabase.from('sellers').select('id, business_name, slug, logo_url, category, trade, city, state, area, service_areas, rating, order_count, latitude, longitude')
        .eq('is_personal_shim', false).is('deactivated_at', null).not('state', 'is', null).limit(100),
      supabase.from('users').select('id, name, avatar_url, slug, category, trade, headline, state, area, service_areas, service_radius_km, latitude, longitude')
        .or('headline.not.is.null,category.not.is.null').or('latitude.not.is.null,state.not.is.null').limit(100),
    ])
    setPostCandidates(postRows ?? [])
    setPosts((postRows ?? []).slice(0, 8))
    setSellers(sellerRows ?? [])
    setNearbySellerCandidates(nearbySellerRows ?? [])
    setNearbyUserCandidates(nearbyUserRows ?? [])
    setLoading(false)
  }

  useEffect(() => { loadHome() }, [])

  useEffect(() => {
    async function loadOwnUserId() {
      if (!user) return
      const { data } = await supabase.from('users').select('id').eq('clerk_id', user.id).single()
      if (!data) return
      setOwnUserId(data.id)

      const { data: ownSellerRows } = await supabase.from('sellers').select('id').eq('user_id', data.id)
      setOwnSellerIds(new Set((ownSellerRows ?? []).map((s) => s.id)))

      const { data: followRows } = await supabase
        .from('follows').select('seller_id, followee_user_id').eq('follower_id', data.id)
      setFollowedSellerIds(new Set((followRows ?? []).map((f: any) => f.seller_id).filter(Boolean)))
      setFollowedUserIds(new Set((followRows ?? []).map((f: any) => f.followee_user_id).filter(Boolean)))
    }
    loadOwnUserId()
  }, [user])

  useEffect(() => {
    async function rerankFeed() {
      if (!ownUserId || postCandidates.length < 4) return

      const interestSellerIds = Array.from(new Set([...Array.from(followedSellerIds), ...Array.from(ownSellerIds)]))
      let followedCategories: string[] = []
      let ownCategory: string | null = null
      if (interestSellerIds.length > 0) {
        const { data: interestSellers } = await supabase
          .from('sellers').select('id, category').in('id', interestSellerIds)
        followedCategories = Array.from(new Set(
          (interestSellers ?? []).filter((s) => followedSellerIds.has(s.id)).map((s) => s.category)
        ))
        ownCategory = (interestSellers ?? []).find((s) => ownSellerIds.has(s.id))?.category ?? null
      }

      try {
        const res = await fetch('/api/agents/feed/rerank', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            posts: postCandidates.map((p) => {
              const displayPost = p.repost_of_post_id && p.original ? p.original : p
              return {
                id: p.id,
                isSeller: !!displayPost.seller_id,
                category: displayPost.seller?.category ?? null,
                hoursAgo: Math.round((Date.now() - new Date(p.created_at).getTime()) / (60 * 60 * 1000)),
                excerpt: (displayPost.text ?? '').slice(0, 140),
              }
            }),
            interests: { followedCategories, ownCategory },
          }),
        })
        const data = await res.json()
        if (Array.isArray(data.order) && data.order.length > 0) {
          const byId = new Map(postCandidates.map((p) => [p.id, p]))
          const reordered = data.order.map((id: string) => byId.get(id)).filter(Boolean)
          if (reordered.length > 0) setPosts(reordered.slice(0, 8))
        }
      } catch {
        // Fails open - feed just stays in the recency order already showing.
      }
    }
    rerankFeed()
  }, [ownUserId, postCandidates, followedSellerIds, ownSellerIds])

  const nearbySellers = useMemo(() => {
    if (!myLocation) return []
    return nearbySellerCandidates
      .map((s) => ({ ...s, ...matchPlace(s, aroundMe(myLocation)) }))
      .filter((s) => s.matches)
      .sort(byDistance)
      .slice(0, 4)
  }, [myLocation, nearbySellerCandidates])

  const nearbyBuyers = useMemo(() => {
    if (!myLocation) return []
    return nearbyUserCandidates
      .filter((u) => u.id !== ownUserId)
      .map((u) => ({ ...u, ...matchPlace(u, aroundMe(myLocation)) }))
      .filter((u) => u.matches)
      .sort(byDistance)
      .slice(0, 4)
  }, [myLocation, nearbyUserCandidates, ownUserId])

  async function toggleFollowSeller(sellerId: string) {
    if (!user) { router.push('/login'); return }
    const userId = await ensureUserRow(supabase, user)
    if (followedSellerIds.has(sellerId)) {
      await supabase.from('follows').delete().eq('follower_id', userId).eq('seller_id', sellerId)
      setFollowedSellerIds((prev) => { const next = new Set(prev); next.delete(sellerId); return next })
    } else {
      await supabase.from('follows').insert({ follower_id: userId, seller_id: sellerId })
      setFollowedSellerIds((prev) => new Set(prev).add(sellerId))
    }
  }

  async function toggleFollowUser(followeeUserId: string) {
    if (!user) { router.push('/login'); return }
    const userId = await ensureUserRow(supabase, user)
    if (followedUserIds.has(followeeUserId)) {
      await supabase.from('follows').delete().eq('follower_id', userId).eq('followee_user_id', followeeUserId)
      setFollowedUserIds((prev) => { const next = new Set(prev); next.delete(followeeUserId); return next })
    } else {
      await supabase.from('follows').insert({ follower_id: userId, followee_user_id: followeeUserId })
      setFollowedUserIds((prev) => new Set(prev).add(followeeUserId))
    }
  }

  if (loading) return (
    <div className="min-h-screen bg-merqt-bg py-7 px-5">
      <HomeSearch />
      <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-[300px_1fr_300px] gap-5">
        <div className="space-y-2.5">
          <Skeleton className="h-5 w-32 mb-1" />
          {[1, 2].map((i) => <Skeleton key={i} className="h-24 rounded-card" />)}
        </div>
        <div className="space-y-3.5">
          <Skeleton className="h-24 rounded-card" />
          {[1, 2, 3].map((i) => <Skeleton key={i} className="h-32 rounded-card" />)}
        </div>
        <div className="space-y-2.5">
          <Skeleton className="h-5 w-24 mb-1" />
          {[1, 2, 3].map((i) => <Skeleton key={i} className="h-20 rounded-card" />)}
        </div>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-merqt-bg py-7 px-5">
      <HomeSearch />
      <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-[300px_1fr_300px] gap-5">

        {/* Professionals around you */}
        <div>
          <div className="mb-5">
            <div className="flex justify-between items-baseline mb-3">
              <h3 className="font-serif text-base font-semibold text-merqt-text">Professionals around you</h3>
            </div>
            {locationStatus !== 'granted' ? (
              <Card className="p-3">
                <p className="text-xs text-merqt-text-muted mb-2">See professionals near you and follow them.</p>
                <Button variant="ghost" size="sm" disabled={locationStatus === 'requesting'} onClick={requestLocation}>
                  {locationStatus === 'requesting' ? 'Locating...' : locationStatus === 'denied' ? 'Location unavailable' : 'Show professionals near me'}
                </Button>
              </Card>
            ) : nearbyBuyers.length === 0 ? (
              <p className="text-xs text-merqt-text-muted">No professionals listed near you yet.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {nearbyBuyers.map((b) => {
                  const buyerInfo = (
                    <div className="flex items-center gap-2.5 flex-1 min-w-0">
                      <Avatar src={b.avatar_url} name={b.name || 'Professional'} size={32} />
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-semibold truncate">{b.name || 'Professional'}</div>
                        <div className="text-[11px] text-merqt-text-muted">{[b.trade ?? b.category, distanceText(b)].filter(Boolean).join(' · ')}</div>
                      </div>
                    </div>
                  )
                  return (
                    <Card key={b.id} className="p-2.5 flex items-center gap-2.5">
                      {b.slug ? <Link href={`/u/${b.slug}`} className="flex-1 min-w-0">{buyerInfo}</Link> : buyerInfo}
                      <button
                        onClick={() => toggleFollowUser(b.id)}
                        className={`rounded px-2 py-1 text-[11px] font-semibold flex-shrink-0 ${followedUserIds.has(b.id) ? 'border border-merqt-border text-merqt-text-muted' : 'bg-merqt-indigo text-merqt-surface'}`}
                      >
                        {followedUserIds.has(b.id) ? 'Following' : 'Follow'}
                      </button>
                    </Card>
                  )
                })}
              </div>
            )}
          </div>

          <Card className="p-3.5">
            <p className="text-sm font-semibold mb-1">Need something done?</p>
            <p className="text-xs text-merqt-text-muted mb-2.5">Post what you need and let businesses respond.</p>
            <Link href="/requests">
              <Button variant="primary" size="sm" className="w-full">Post a request →</Button>
            </Link>
          </Card>
        </div>

        {/* Feed */}
        <div>
          <div className="flex justify-between items-baseline mb-3">
            <h3 className="font-serif text-base font-semibold text-merqt-text">Feeds</h3>
            <Link href="/network" className="text-xs font-semibold text-merqt-indigo">See all</Link>
          </div>
          <div className="flex flex-col gap-3.5">
            {posts.length === 0 && (
              <Card className="p-6 text-center">
                <p className="text-sm text-merqt-text-muted">No posts yet.</p>
              </Card>
            )}
            {posts.map((post) => {
              const isRepost = !!post.repost_of_post_id && !!post.original
              const displayPost = isRepost ? post.original : post
              const isSeller = !!displayPost.seller_id
              const authorName = isSeller ? displayPost.seller?.business_name : displayPost.author?.name || 'Client'
              const profileHref = isSeller
                ? displayPost.seller?.slug ? `/@${displayPost.seller.slug}` : null
                : displayPost.author?.slug ? `/u/${displayPost.author.slug}` : null
              const authorAvatar = (
                <Avatar
                  src={isSeller ? displayPost.seller?.logo_url : displayPost.author?.avatar_url}
                  name={authorName}
                  size={28}
                  shape={isSeller ? 'square' : 'circle'}
                />
              )
              const isOwnPost = isSeller ? ownSellerIds.has(displayPost.seller_id) : displayPost.author_user_id === ownUserId
              const isFollowingAuthor = isSeller ? followedSellerIds.has(displayPost.seller_id) : followedUserIds.has(displayPost.author_user_id)
              return (
                <Card key={post.id} className="p-4">
                  {isRepost && (
                    <p className="text-xs text-merqt-text-muted mb-2 flex items-center gap-1.5">
                      <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M17 2 21 6l-4 4" /><path d="M3 11V9a2 2 0 0 1 2-2h16" />
                        <path d="M7 22 3 18l4-4" /><path d="M21 13v2a2 2 0 0 1-2 2H3" />
                      </svg>
                      {post.author?.name || 'Someone'} reposted
                    </p>
                  )}
                  <div className="flex items-center gap-2 mb-2">
                    {profileHref ? (
                      <Link href={profileHref} className="flex items-center gap-2">
                        {authorAvatar}
                        <span className="text-sm font-semibold">{authorName}</span>
                      </Link>
                    ) : (
                      <>
                        {authorAvatar}
                        <span className="text-sm font-semibold">{authorName}</span>
                      </>
                    )}
                    {isSeller && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-merqt-indigo-soft text-merqt-indigo-dark">
                        Business
                      </span>
                    )}
                    <span className="text-xs text-merqt-text-muted">
                      {timeAgoShort(displayPost.created_at)}{displayPost.edited_at && ' · edited'}
                    </span>
                    <div className="flex-1" />
                    {!isOwnPost && (isSeller ? displayPost.seller_id : displayPost.author_user_id) && (
                      <button
                        onClick={() => isSeller ? toggleFollowSeller(displayPost.seller_id) : toggleFollowUser(displayPost.author_user_id)}
                        className={`rounded px-2.5 py-1 text-[11px] font-semibold flex-shrink-0 ${isFollowingAuthor ? 'border border-merqt-border text-merqt-text-muted' : 'bg-merqt-indigo text-merqt-surface'}`}
                      >
                        {isFollowingAuthor ? 'Following' : 'Follow'}
                      </button>
                    )}
                  </div>
                  <p className="text-sm leading-relaxed mb-2">{displayPost.text}</p>
                  {displayPost.image_url && <img src={displayPost.image_url} alt="" className="w-full rounded object-cover max-h-72" />}
                  <PostSocialBar postId={displayPost.id} shareUrl="/network" onReposted={loadHome} isOwnPost={isOwnPost} />
                  <PostOwnerControls post={displayPost} isOwnPost={isOwnPost} onChanged={loadHome} />
                </Card>
              )
            })}
          </div>
        </div>

        {/* Businesses around you */}
        <div>
          <div className="mb-5">
            <div className="flex justify-between items-baseline mb-3">
              <h3 className="font-serif text-base font-semibold text-merqt-text">Businesses around you</h3>
            </div>
            {locationStatus !== 'granted' ? (
              <Card className="p-3">
                <p className="text-xs text-merqt-text-muted mb-2">See businesses closest to you.</p>
                <Button variant="ghost" size="sm" disabled={locationStatus === 'requesting'} onClick={requestLocation}>
                  {locationStatus === 'requesting' ? 'Locating...' : locationStatus === 'denied' ? 'Location unavailable' : 'Show businesses near me'}
                </Button>
              </Card>
            ) : nearbySellers.length === 0 ? (
              <p className="text-xs text-merqt-text-muted">No businesses listed near you yet.</p>
            ) : (
              <div className="flex flex-col gap-2.5">
                {nearbySellers.map((s) => (
                  <Link key={s.id} href={`/@${s.slug}`}>
                    <Card className="p-3 hover:border-merqt-indigo transition-colors">
                      <div className="flex gap-2.5 items-center mb-1.5">
                        <Avatar src={s.logo_url} name={s.business_name} size={40} shape="square" />
                        <div className="min-w-0 flex-1">
                          <div className="text-[13px] font-semibold truncate">{s.business_name}</div>
                          <div className="text-[11.5px] text-merqt-text-muted truncate">{s.trade ?? s.category} · {s.city}</div>
                        </div>
                      </div>
                      <div className="text-[11px] text-merqt-text-muted">{distanceText(s)}</div>
                    </Card>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-between items-baseline mb-3">
            <h3 className="font-serif text-base font-semibold text-merqt-text">Businesses</h3>
            <Link href="/discover" className="text-xs font-semibold text-merqt-indigo">See all</Link>
          </div>
          <div className="flex flex-col gap-2.5">
            {sellers.map((s) => (
              <Link key={s.id} href={`/@${s.slug}`}>
                <Card className="p-3 hover:border-merqt-indigo transition-colors">
                  <div className="flex gap-2.5 items-center mb-2">
                    <Avatar src={s.logo_url} name={s.business_name} size={44} shape="square" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-semibold truncate">{s.business_name}</div>
                      <div className="text-[11.5px] text-merqt-text-muted truncate">{s.trade ?? s.category} · {s.city}</div>
                    </div>
                  </div>
                  <div className="flex gap-3 font-mono text-[11.5px] text-merqt-text-muted">
                    <span>{Number(s.rating).toFixed(1)} ★</span>
                    <span>{s.order_count} orders</span>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
          <Link href="/onboarding" className="block text-[12.5px] font-semibold text-merqt-indigo mt-3.5">
            Become a business →
          </Link>
        </div>

      </div>
    </div>
  )
}
