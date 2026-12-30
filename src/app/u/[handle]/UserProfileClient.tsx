'use client'
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useUser } from '@clerk/nextjs'
import { CldUploadWidget } from 'next-cloudinary'
import { getInitials, timeAgo } from '@/lib/format'
import { useSupabaseClient } from '@/lib/supabase/client'
import { ensureUserRow } from '@/lib/ensureUser'
import { resolveOrCreateOwnSellerId, resolveSellerIdForMessaging } from '@/lib/shimSeller'
import { NATIONWIDE, locationLabel } from '@/lib/places'
import { Button } from '@/components/ui/Button'
import { Avatar } from '@/components/ui/Avatar'

const REPUTATION_TONE: Record<string, string> = {
  New: 'bg-merqt-bg border border-merqt-border text-merqt-text-muted',
  Emerging: 'bg-merqt-indigo-soft text-merqt-indigo-dark',
  Skilled: 'bg-merqt-indigo-soft text-merqt-indigo-dark',
  Expert: 'bg-merqt-ochre-soft text-merqt-ochre-dark',
  Master: 'bg-merqt-ochre-dark text-merqt-surface',
}

function verificationLabel(status: string) {
  if (status === 'order_verified') return 'Order-verified'
  if (status === 'client_confirmed') return 'Client-confirmed'
  if (status === 'pending_confirmation') return 'Awaiting confirmation'
  return 'Unverified'
}

function verificationTone(status: string) {
  if (status === 'order_verified' || status === 'client_confirmed') return 'bg-merqt-success-soft text-merqt-success-dark'
  if (status === 'pending_confirmation') return 'bg-merqt-indigo-soft text-merqt-indigo-dark'
  return 'bg-merqt-bg border border-merqt-border text-merqt-text-muted'
}

const STRIPE_BG =
  'repeating-linear-gradient(45deg, oklch(0.92 0.03 265), oklch(0.92 0.03 265) 10px, oklch(0.995 0.004 70) 10px, oklch(0.995 0.004 70) 20px)'

export function UserProfileClient({
  profileUser,
  seller,
}: {
  profileUser: any
  seller: { slug: string; business_name: string } | null
}) {
  const { user } = useUser()
  const supabase = useSupabaseClient()
  const router = useRouter()
  const [isOwnProfile, setIsOwnProfile] = useState(false)
  const [following, setFollowing] = useState(false)
  const [followLoading, setFollowLoading] = useState(false)
  const [followerCount, setFollowerCount] = useState(0)
  const [followingCount, setFollowingCount] = useState(0)
  const [listModal, setListModal] = useState<'followers' | 'following' | null>(null)
  const [listItems, setListItems] = useState<any[]>([])
  const [listLoading, setListLoading] = useState(false)
  const [reviewsGiven, setReviewsGiven] = useState<any[]>([])
  const [ownUserId, setOwnUserId] = useState<string | null>(null)
  const [projects, setProjects] = useState<any[]>([])
  const [canMessage, setCanMessage] = useState(false)
  const [messaging, setMessaging] = useState(false)

  const [showAddProject, setShowAddProject] = useState(false)
  const [projectTitle, setProjectTitle] = useState('')
  const [projectDescription, setProjectDescription] = useState('')
  const [projectPhotos, setProjectPhotos] = useState<string[]>([])
  const [projectCostRange, setProjectCostRange] = useState('')
  const [projectDuration, setProjectDuration] = useState('')
  const [clientSearch, setClientSearch] = useState('')
  const [clientResults, setClientResults] = useState<any[]>([])
  const [selectedClient, setSelectedClient] = useState<{ id: string; name: string; slug: string | null } | null>(null)
  const [linkableOrders, setLinkableOrders] = useState<any[]>([])
  const [selectedOrderId, setSelectedOrderId] = useState('')
  const [savingProject, setSavingProject] = useState(false)
  const [projectError, setProjectError] = useState('')

  const [confirmingProjectId, setConfirmingProjectId] = useState<string | null>(null)
  const [confirmRating, setConfirmRating] = useState(5)
  const [confirmError, setConfirmError] = useState('')
  const [confirmBusyId, setConfirmBusyId] = useState<string | null>(null)

  // profileUser.order_count is a denormalized column (kept in sync by a DB
  // trigger) rather than a live count query, because `orders` RLS only
  // allows the buyer or seller involved to read a given row - a live count
  // from another viewer's session would always come back 0.
  const orderCount = profileUser.order_count ?? 0

  useEffect(() => {
    async function loadStats() {
      const { data: reviews } = await supabase
        .from('reviews')
        .select('*, seller:sellers(business_name, slug, is_personal_shim)')
        .eq('buyer_id', profileUser.id)
        .order('created_at', { ascending: false })
        .limit(5)
      setReviewsGiven(reviews ?? [])
    }
    loadStats()
  }, [profileUser.id, supabase])

  async function loadProjects() {
    const { data } = await supabase
      .from('projects')
      .select('*, client:users!client_user_id(name, slug)')
      .eq('user_id', profileUser.id)
      .order('created_at', { ascending: false })
    setProjects(data ?? [])
  }

  useEffect(() => { loadProjects() }, [profileUser.id, supabase])

  useEffect(() => {
    async function loadLinkableOrders() {
      if (!showAddProject || !user) return
      const { data: viewerRow } = await supabase.from('users').select('id').eq('clerk_id', user.id).single()
      if (!viewerRow) return
      const { data: mySellers } = await supabase.from('sellers').select('id').eq('user_id', viewerRow.id)
      const sellerIds = (mySellers ?? []).map((s) => s.id)
      if (sellerIds.length === 0) { setLinkableOrders([]); return }
      const { data: orders } = await supabase
        .from('orders')
        .select('id, total_amount, created_at, product:products(name)')
        .in('seller_id', sellerIds)
        .in('status', ['delivered', 'completed'])
        .order('created_at', { ascending: false })
      const usedOrderIds = new Set(projects.map((p) => p.order_id).filter(Boolean))
      setLinkableOrders((orders ?? []).filter((o) => !usedOrderIds.has(o.id)))
    }
    loadLinkableOrders()
  }, [showAddProject, user, supabase, projects])

  useEffect(() => {
    async function loadOwnUserId() {
      if (!user) return
      const { data } = await supabase.from('users').select('id').eq('clerk_id', user.id).single()
      if (data) setOwnUserId(data.id)
    }
    loadOwnUserId()
  }, [user, supabase])

  useEffect(() => {
    async function checkMessageable() {
      if (user && user.id === profileUser.clerk_id) return
      const sellerId = await resolveSellerIdForMessaging(supabase, profileUser.id)
      setCanMessage(!!sellerId)
    }
    checkMessageable()
  }, [profileUser.id, profileUser.clerk_id, user, supabase])

  useEffect(() => {
    async function loadCounts() {
      const [{ count: followers }, { count: followingN }] = await Promise.all([
        supabase.from('follows').select('id', { count: 'exact', head: true }).eq('followee_user_id', profileUser.id),
        supabase.from('follows').select('id', { count: 'exact', head: true }).eq('follower_id', profileUser.id),
      ])
      setFollowerCount(followers ?? 0)
      setFollowingCount(followingN ?? 0)
    }
    loadCounts()
  }, [profileUser.id, supabase])

  async function openList(kind: 'followers' | 'following') {
    setListModal(kind)
    setListLoading(true)
    try {
      if (kind === 'followers') {
        const { data } = await supabase
          .from('follows')
          .select('follower:users!follower_id(id, name, avatar_url, slug)')
          .eq('followee_user_id', profileUser.id)
        setListItems((data ?? []).map((r: any) => r.follower).filter(Boolean).map((u: any) => ({ ...u, isBusiness: false })))
      } else {
        const { data } = await supabase
          .from('follows')
          .select('sellers(id, business_name, slug, logo_url), followee:users!followee_user_id(id, name, avatar_url, slug)')
          .eq('follower_id', profileUser.id)
        const items = (data ?? []).map((r: any) =>
          r.sellers ? { ...r.sellers, name: r.sellers.business_name, avatar_url: r.sellers.logo_url, isBusiness: true }
            : r.followee ? { ...r.followee, isBusiness: false }
            : null
        ).filter(Boolean)
        setListItems(items)
      }
    } finally {
      setListLoading(false)
    }
  }

  useEffect(() => {
    if (user && user.id === profileUser.clerk_id) setIsOwnProfile(true)
  }, [user, profileUser.clerk_id])

  useEffect(() => {
    async function checkFollowing() {
      if (!user || user.id === profileUser.clerk_id) return
      const { data: viewerRow } = await supabase.from('users').select('id').eq('clerk_id', user.id).single()
      if (!viewerRow) return
      const { data } = await supabase
        .from('follows').select('id').eq('follower_id', viewerRow.id).eq('followee_user_id', profileUser.id).single()
      setFollowing(!!data)
    }
    checkFollowing()
  }, [user, profileUser.id, profileUser.clerk_id, supabase])

  async function toggleFollow() {
    if (!user) { router.push('/login'); return }
    setFollowLoading(true)
    try {
      const viewerId = await ensureUserRow(supabase, user)
      if (following) {
        await supabase.from('follows').delete().eq('follower_id', viewerId).eq('followee_user_id', profileUser.id)
        setFollowing(false)
      } else {
        await supabase.from('follows').insert({ follower_id: viewerId, followee_user_id: profileUser.id })
        setFollowing(true)
      }
    } finally {
      setFollowLoading(false)
    }
  }

  async function messageUser() {
    if (!user) { router.push('/login'); return }
    setMessaging(true)
    try {
      const sellerId = await resolveSellerIdForMessaging(supabase, profileUser.id)
      if (!sellerId) return
      const viewerId = await ensureUserRow(supabase, user)
      const { data: existing } = await supabase
        .from('conversations').select('id').eq('buyer_id', viewerId).eq('seller_id', sellerId).single()
      let conversationId = existing?.id
      if (!conversationId) {
        const { data: created, error } = await supabase
          .from('conversations').insert({ buyer_id: viewerId, seller_id: sellerId }).select('id').single()
        if (error) throw error
        conversationId = created.id
      }
      router.push(`/activity?tab=messages&convo=${conversationId}`)
    } finally {
      setMessaging(false)
    }
  }

  async function searchClients() {
    if (clientSearch.trim().length < 2) { setClientResults([]); return }
    const { data } = await supabase
      .from('users')
      .select('id, name, slug')
      .ilike('name', `%${clientSearch.trim()}%`)
      .neq('id', profileUser.id)
      .limit(5)
    setClientResults(data ?? [])
  }

  async function addProject() {
    if (!user || projectTitle.trim().length === 0) return
    setSavingProject(true)
    setProjectError('')
    try {
      const viewerId = await ensureUserRow(supabase, user)
      const sellerId = await resolveOrCreateOwnSellerId(supabase, viewerId, user.fullName ?? user.username ?? 'Merqt member')

      // The database sets verification and moderation status itself.
      const { data: created, error: insertError } = await supabase.from('projects').insert({
        user_id: viewerId,
        seller_id: sellerId,
        order_id: selectedOrderId || null,
        title: projectTitle.trim(),
        description: projectDescription.trim() || null,
        photos: projectPhotos.length > 0 ? projectPhotos : null,
        cost_range: projectCostRange.trim() || null,
        duration: projectDuration.trim() || null,
        client_user_id: selectedOrderId ? null : selectedClient?.id ?? null,
      }).select('id').single()
      if (insertError) throw insertError

      try {
        await fetch('/api/agents/moderation/check-project', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ projectId: created.id }),
        })
      } catch {
        // Saved but unchecked - it stays hidden until an admin reviews it.
      }

      setProjectTitle(''); setProjectDescription(''); setProjectPhotos([]); setProjectCostRange(''); setProjectDuration('')
      setSelectedClient(null); setClientSearch(''); setClientResults([]); setSelectedOrderId('')
      setShowAddProject(false)
      loadProjects()
    } catch (err) {
      setProjectError((err as { message?: string })?.message ?? 'Something went wrong')
    } finally {
      setSavingProject(false)
    }
  }

  async function respondToProject(project: any, confirm: boolean) {
    setConfirmBusyId(project.id)
    setConfirmError('')
    try {
      const { error } = await supabase.rpc('respond_to_project', {
        p_project_id: project.id,
        p_confirm: confirm,
        p_rating: confirm ? confirmRating : null,
      })
      if (error) throw error
      setConfirmingProjectId(null)
      await loadProjects()
    } catch (err: any) {
      setConfirmError(err.message ?? 'Something went wrong')
    } finally {
      setConfirmBusyId(null)
    }
  }

  return (
    <div className="min-h-screen bg-merqt-bg py-8 px-5">
      <div className="max-w-2xl mx-auto">
        <div className="bg-merqt-surface border border-merqt-border rounded-card overflow-hidden">
          {profileUser.cover_photo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={profileUser.cover_photo_url} alt="" className="w-full h-28 sm:h-36 object-cover" />
          ) : (
            <div className="h-16" style={{ background: STRIPE_BG }} />
          )}
          <div className="p-6">
            <div className="flex justify-between items-start gap-4 mb-4 flex-wrap">
              <div className="flex gap-4">
                {profileUser.avatar_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={profileUser.avatar_url}
                    alt={profileUser.name}
                    className="w-16 h-16 rounded-card object-cover flex-shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-card bg-merqt-indigo-soft flex items-center justify-center text-merqt-indigo-dark text-xl font-semibold flex-shrink-0">
                    {getInitials(profileUser.name || 'M')}
                  </div>
                )}
                <div>
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <h1 className="font-serif text-2xl font-semibold text-merqt-text leading-tight">
                      {profileUser.name || 'Merqt member'}
                    </h1>
                    <span className={`text-[10.5px] font-bold px-2 py-0.5 rounded-pill whitespace-nowrap ${REPUTATION_TONE[profileUser.reputation_tier] ?? REPUTATION_TONE.New}`}>
                      {profileUser.reputation_tier ?? 'New'}
                    </span>
                  </div>
                  {(profileUser.category || profileUser.state) && (
                    <p className="text-sm text-merqt-text-muted mb-1">
                      {[profileUser.trade ?? profileUser.category, locationLabel(profileUser)].filter(Boolean).join(' · ')}
                    </p>
                  )}
                  {profileUser.headline && (
                    <p className="text-sm font-semibold text-merqt-text-muted mb-1">{profileUser.headline}</p>
                  )}
                  {profileUser.previous_name && profileUser.previous_name_until && new Date(profileUser.previous_name_until) > new Date() && (
                    <p className="text-xs text-merqt-text-muted mb-1">Formerly known as {profileUser.previous_name}</p>
                  )}
                  <div className="text-sm text-merqt-text-muted mb-1.5">
                    On Merqt since {timeAgo(profileUser.created_at)} · {profileUser.reputation_score ?? 0} verified project{profileUser.reputation_score === 1 ? '' : 's'}
                  </div>
                  <div className="flex gap-4">
                    <div className="text-sm">
                      <span className="font-semibold text-merqt-text">{orderCount}</span>{' '}
                      <span className="text-merqt-text-muted">Orders on Merqt</span>
                    </div>
                    {(isOwnProfile || profileUser.network_visible) && (
                      <>
                        <button type="button" onClick={() => openList('followers')} className="text-sm">
                          <span className="font-semibold text-merqt-text">{followerCount}</span>{' '}
                          <span className="text-merqt-text-muted">Followers</span>
                        </button>
                        <button type="button" onClick={() => openList('following')} className="text-sm">
                          <span className="font-semibold text-merqt-text">{followingCount}</span>{' '}
                          <span className="text-merqt-text-muted">Following</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex gap-2.5 items-center">
                {isOwnProfile ? (
                  <Link href="/settings/profile">
                    <Button variant="ghost">Edit profile</Button>
                  </Link>
                ) : (
                  <>
                    {canMessage && (
                      <Button variant="ghost" disabled={messaging} onClick={messageUser}>
                        {messaging ? '...' : 'Message'}
                      </Button>
                    )}
                    <Button variant={following ? 'ghost' : 'primary'} disabled={followLoading} onClick={toggleFollow}>
                      {followLoading ? '...' : following ? 'Following' : 'Follow'}
                    </Button>
                  </>
                )}
                {seller && (
                  <Link href={`/@${seller.slug}`}>
                    <Button variant="primary">View business profile</Button>
                  </Link>
                )}
              </div>
            </div>

            {profileUser.service_areas?.length > 0 && (
              <p className="text-sm text-merqt-text-muted mb-4">
                <span className="font-semibold text-merqt-text">Serves:</span> {profileUser.service_areas.map((a: string) => (a === NATIONWIDE ? 'All of Nigeria' : a)).join(' · ')}
              </p>
            )}

            {profileUser.bio && (
              <p className="text-[14.5px] leading-relaxed text-merqt-text border-t border-merqt-border pt-4">
                {profileUser.bio}
              </p>
            )}

            {(profileUser.skills?.length > 0 || profileUser.years_experience || profileUser.certifications?.length > 0) && (
              <div className="border-t border-merqt-border pt-4 mt-4 space-y-2">
                {profileUser.skills?.length > 0 && (
                  <div className="flex gap-1.5 flex-wrap">
                    {profileUser.skills.map((s: string) => (
                      <span key={s} className="text-[11px] font-semibold px-2.5 py-1 rounded-pill bg-merqt-indigo-soft text-merqt-indigo-dark">{s}</span>
                    ))}
                  </div>
                )}
                <div className="flex gap-4 text-xs text-merqt-text-muted flex-wrap">
                  {profileUser.years_experience && <span>{profileUser.years_experience} years experience</span>}
                  {profileUser.service_radius_km && <span>Travels up to {profileUser.service_radius_km} km</span>}
                </div>
                {profileUser.certifications?.length > 0 && (
                  <div className="flex gap-1.5 flex-wrap">
                    {profileUser.certifications.map((c: string) => (
                      <span key={c} className="text-[11px] font-semibold px-2.5 py-1 rounded-pill bg-merqt-success-soft text-merqt-success-dark">{c}</span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {reviewsGiven.length > 0 && (
              <div className="border-t border-merqt-border pt-4 mt-4">
                <p className="text-sm font-semibold mb-2.5">Reviews left for sellers</p>
                <div className="space-y-2.5">
                  {reviewsGiven.map((r) => (
                    <div key={r.id} className="text-sm">
                      <div className="flex items-center gap-1.5 mb-0.5">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <span key={star} className={star <= r.rating ? 'text-merqt-ochre-dark' : 'text-merqt-border'}>★</span>
                        ))}
                        {r.seller?.slug && !r.seller.is_personal_shim && (
                          <Link href={`/@${r.seller.slug}`} className="text-xs font-semibold text-merqt-indigo ml-1">
                            {r.seller.business_name}
                          </Link>
                        )}
                      </div>
                      {r.body && <p className="text-[13.5px] text-merqt-text-muted">{r.body}</p>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="border-t border-merqt-border pt-4 mt-4">
              <div className="flex justify-between items-center mb-3">
                <p className="text-sm font-semibold">Projects</p>
                {isOwnProfile && (
                  <button
                    type="button"
                    onClick={() => setShowAddProject((v) => !v)}
                    className="text-xs font-semibold text-merqt-indigo"
                  >
                    {showAddProject ? 'Cancel' : '+ Add project'}
                  </button>
                )}
              </div>

              {showAddProject && (
                <div className="border border-merqt-border rounded-card p-3.5 mb-3.5 space-y-2.5">
                  <input
                    className="w-full border border-merqt-border rounded px-3 py-2 text-sm outline-none focus:border-merqt-indigo"
                    value={projectTitle}
                    onChange={(e) => setProjectTitle(e.target.value)}
                    placeholder="e.g. Full home rewiring, Website redesign"
                  />
                  <textarea
                    className="w-full border border-merqt-border rounded px-3 py-2 text-sm resize-none outline-none focus:border-merqt-indigo"
                    rows={2}
                    value={projectDescription}
                    onChange={(e) => setProjectDescription(e.target.value)}
                    placeholder="What did the work involve?"
                  />
                  <div className="flex gap-2.5">
                    <input
                      className="flex-1 border border-merqt-border rounded px-3 py-2 text-sm outline-none focus:border-merqt-indigo"
                      value={projectCostRange}
                      onChange={(e) => setProjectCostRange(e.target.value)}
                      placeholder="Cost range (optional)"
                    />
                    <input
                      className="flex-1 border border-merqt-border rounded px-3 py-2 text-sm outline-none focus:border-merqt-indigo"
                      value={projectDuration}
                      onChange={(e) => setProjectDuration(e.target.value)}
                      placeholder="Duration (optional)"
                    />
                  </div>

                  <CldUploadWidget uploadPreset="merqt_products" onSuccess={(result: any) => setProjectPhotos((prev) => [...prev, result.info.secure_url])}>
                    {({ open }) => (
                      <button type="button" onClick={() => open()} className="w-full py-2 rounded border border-dashed border-merqt-indigo text-merqt-indigo text-sm font-semibold">
                        + Add photo
                      </button>
                    )}
                  </CldUploadWidget>
                  {projectPhotos.length > 0 && (
                    <div className="flex gap-2 flex-wrap">
                      {projectPhotos.map((url) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={url} src={url} alt="" className="w-14 h-14 object-cover rounded border border-merqt-border" />
                      ))}
                    </div>
                  )}

                  {linkableOrders.length > 0 && (
                    <div>
                      <label className="block text-xs font-semibold mb-1">
                        Link to a completed Merqt order <span className="font-normal text-merqt-text-muted">(strongest verification - skips client tagging below)</span>
                      </label>
                      <select
                        className="w-full border border-merqt-border rounded px-3 py-2 text-sm outline-none focus:border-merqt-indigo"
                        value={selectedOrderId}
                        onChange={(e) => { setSelectedOrderId(e.target.value); if (e.target.value) { setSelectedClient(null); setClientResults([]) } }}
                      >
                        <option value="">None - not linked to an order</option>
                        {linkableOrders.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.product?.name ?? 'Order'} · {new Date(o.created_at).toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {!selectedOrderId && (
                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      Tag the client <span className="font-normal text-merqt-text-muted">(optional - they&apos;ll be asked to confirm this happened)</span>
                    </label>
                    {selectedClient ? (
                      <div className="flex items-center justify-between border border-merqt-border rounded px-3 py-2 text-sm">
                        <span>{selectedClient.name}</span>
                        <button type="button" onClick={() => setSelectedClient(null)} className="text-xs text-merqt-text-muted">Remove</button>
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <input
                          className="flex-1 border border-merqt-border rounded px-3 py-2 text-sm outline-none focus:border-merqt-indigo"
                          value={clientSearch}
                          onChange={(e) => setClientSearch(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter') searchClients() }}
                          placeholder="Search an existing Merqt member by name"
                        />
                        <Button variant="ghost" size="sm" onClick={searchClients}>Find</Button>
                      </div>
                    )}
                    {clientResults.length > 0 && !selectedClient && (
                      <div className="mt-1.5 border border-merqt-border rounded divide-y divide-merqt-border">
                        {clientResults.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => { setSelectedClient(c); setClientResults([]) }}
                            className="w-full text-left px-3 py-2 text-sm hover:bg-merqt-bg"
                          >
                            {c.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  )}

                  {projectError && <p className="text-xs text-merqt-ochre-dark">{projectError}</p>}
                  <Button variant="primary" className="w-full" disabled={savingProject || projectTitle.trim().length === 0} onClick={addProject}>
                    {savingProject ? 'Posting...' : 'Post project'}
                  </Button>
                </div>
              )}

              {projects.length === 0 ? (
                <p className="text-sm text-merqt-text-muted">
                  {isOwnProfile ? 'Nothing posted yet - add proof of a completed project to start building your reputation.' : 'No projects posted yet.'}
                </p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {projects.map((p) => {
                    const showsConfirmBanner = ownUserId && p.client_user_id === ownUserId && p.verification_status === 'pending_confirmation'
                    return (
                      <div key={p.id} className="border border-merqt-border rounded-card overflow-hidden">
                        {p.photos?.[0] ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={p.photos[0]} alt={p.title} className="w-full h-24 object-cover" />
                        ) : (
                          <div className="w-full h-24 bg-merqt-indigo-soft" />
                        )}
                        <div className="p-2">
                          <p className="text-[12.5px] font-semibold truncate">{p.title}</p>
                          <span className={`inline-block mt-1 text-[10px] font-semibold px-1.5 py-0.5 rounded ${verificationTone(p.verification_status)}`}>
                            {verificationLabel(p.verification_status)}
                          </span>
                          {isOwnProfile && p.moderation_status !== 'approved' && (
                            <p className="mt-1 text-[10.5px] text-merqt-ochre-dark">
                              {p.moderation_status === 'rejected' ? `Not approved: ${p.moderation_reason}` : 'Under review - only you can see this.'}
                            </p>
                          )}
                          {showsConfirmBanner && (
                            confirmingProjectId === p.id ? (
                              <div className="mt-2 space-y-1.5">
                                <div className="flex gap-0.5">
                                  {[1, 2, 3, 4, 5].map((star) => (
                                    <button key={star} type="button" onClick={() => setConfirmRating(star)}
                                      className={'text-base ' + (star <= confirmRating ? 'text-merqt-ochre' : 'text-merqt-border')}>★</button>
                                  ))}
                                </div>
                                <button
                                  type="button"
                                  disabled={confirmBusyId === p.id}
                                  onClick={() => respondToProject(p, true)}
                                  className="w-full text-[11px] font-semibold px-2 py-1 rounded bg-merqt-indigo text-merqt-surface"
                                >
                                  {confirmBusyId === p.id ? '...' : 'Confirm it happened'}
                                </button>
                                <button
                                  type="button"
                                  disabled={confirmBusyId === p.id}
                                  onClick={() => respondToProject(p, false)}
                                  className="w-full text-[11px] font-semibold px-2 py-1 rounded border border-merqt-border text-merqt-text-muted"
                                >
                                  Not me / decline
                                </button>
                                {confirmError && <p className="text-[11px] text-merqt-ochre-dark">{confirmError}</p>}
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmingProjectId(p.id)}
                                className="mt-1.5 w-full text-[11px] font-semibold px-2 py-1 rounded bg-merqt-indigo-soft text-merqt-indigo-dark"
                              >
                                You were tagged - confirm?
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {listModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
          onClick={() => setListModal(null)}
        >
          <div
            className="bg-merqt-surface border border-merqt-border rounded-card w-full max-w-sm max-h-[70vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-merqt-border">
              <h2 className="font-serif text-lg font-semibold text-merqt-text">
                {listModal === 'followers' ? 'Followers' : 'Following'}
              </h2>
              <button type="button" onClick={() => setListModal(null)} className="text-merqt-text-muted text-xl leading-none">×</button>
            </div>
            <div className="overflow-y-auto flex-1">
              {listLoading ? (
                <p className="p-4 text-sm text-merqt-text-muted text-center">Loading...</p>
              ) : listItems.length === 0 ? (
                <p className="p-4 text-sm text-merqt-text-muted text-center">
                  {listModal === 'followers' ? 'No followers yet.' : 'Not following anyone yet.'}
                </p>
              ) : (
                listItems.map((item) => {
                  const href = item.slug ? (item.isBusiness ? `/@${item.slug}` : `/u/${item.slug}`) : null
                  const row = (
                    <>
                      <Avatar src={item.avatar_url} name={item.name} size={36} shape={item.isBusiness ? 'square' : 'circle'} />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold truncate">{item.name}</p>
                        {item.isBusiness && <p className="text-[11px] text-merqt-text-muted">Business</p>}
                      </div>
                    </>
                  )
                  return href ? (
                    <Link
                      key={item.id}
                      href={href}
                      onClick={() => setListModal(null)}
                      className="flex items-center gap-2.5 px-4 py-2.5 border-b border-merqt-border last:border-b-0 hover:bg-merqt-bg"
                    >
                      {row}
                    </Link>
                  ) : (
                    <div key={item.id} className="flex items-center gap-2.5 px-4 py-2.5 border-b border-merqt-border last:border-b-0">
                      {row}
                    </div>
                  )
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
