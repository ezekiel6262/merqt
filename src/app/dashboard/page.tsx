'use client'
import { CldUploadWidget } from 'next-cloudinary'
import { useState, useEffect } from 'react'
import { useUser } from '@clerk/nextjs'
import { useSupabaseClient } from '@/lib/supabase/client'
import Link from 'next/link'
import { currencySign, formatMoney, formatNaira } from '@/lib/format'
import { DEFAULT_COUNTRY, DEFAULT_CURRENCY, currencyOf } from '@/lib/countries'
import { CurrencySelect } from '@/components/shared/CurrencySelect'
import { ONLINE_PAYMENTS } from '@/lib/payments'
import { ESCROW_FEE_LABEL, escrowFee, sellerShare } from '@/lib/fees'
import { makeSlug } from '@/lib/slug'
import { placeLabel } from '@/lib/places'
import { TradeSelect } from '@/components/shared/TradeSelect'
import { PlaceFields, ServiceAreas } from '@/components/shared/PlaceFields'
import { IDENTITY_FILE_TYPES, IDENTITY_MAX_BYTES } from '@/lib/identityDocuments'
import { resolveActiveSellerId, setStoredActiveSellerId } from '@/lib/activeSeller'
import { PhotoThumbs } from '@/components/shared/PhotoThumbs'
import { MAX_PHOTOS } from '@/lib/photos'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { MetricCard } from '@/components/ui/Stat'
import { Skeleton } from '@/components/ui/Skeleton'
import { ShareBusiness } from '@/components/shared/ShareBusiness'
import { ContactCard } from '@/components/shared/ContactCard'
import { MERQT_WHATSAPP } from '@/lib/whatsappVerify'
import { BusinessLocationCard } from '@/components/shared/BusinessLocationCard'

export default function DashboardPage() {
  const { user } = useUser()
  const supabase = useSupabaseClient()
  const [sellers, setSellers] = useState<any[]>([])
  const [activeSellerId, setActiveSellerId] = useState<string | null>(null)
  const [maxBusinesses, setMaxBusinesses] = useState(1)
  const seller = sellers.find((s) => s.id === activeSellerId) ?? null
  const [products, setProducts] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)

  // form fields
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const [description, setDescription] = useState('')
  const [type, setType] = useState('physical')
  const [negotiable, setNegotiable] = useState(false)
  const [images, setImages] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [statusMessage, setStatusMessage] = useState('')
  const [error, setError] = useState('')

  const [identityFile, setIdentityFile] = useState<File | null>(null)
  const [identityReasons, setIdentityReasons] = useState<Record<string, string>>({})
  const [identitySubmitting, setIdentitySubmitting] = useState(false)
  const [identityError, setIdentityError] = useState('')

  const [bizName, setBizName] = useState('')
  const [bizSlug, setBizSlug] = useState('')
  const [bizBio, setBizBio] = useState('')
  const [bizCategory, setBizCategory] = useState('')
  const [bizTrade, setBizTrade] = useState<string | null>(null)
  const [bizCountry, setBizCountry] = useState(DEFAULT_COUNTRY)
  const [bizCurrency, setBizCurrency] = useState(DEFAULT_CURRENCY)
  const [bizState, setBizState] = useState('')
  const [bizArea, setBizArea] = useState('')
  const [bizServiceAreas, setBizServiceAreas] = useState<string[]>([])
  const [bizSaving, setBizSaving] = useState(false)
  const [bizError, setBizError] = useState('')
  const [bizSaved, setBizSaved] = useState(false)
  const [editingBiz, setEditingBiz] = useState(false)
  const [justCreated, setJustCreated] = useState(false)
  const [showEditConsent, setShowEditConsent] = useState(false)

  const [deactivating, setDeactivating] = useState(false)
  const [deactivateError, setDeactivateError] = useState('')
  const [showDeactivateConfirm, setShowDeactivateConfirm] = useState(false)

  const [growthTip, setGrowthTip] = useState('')
  const [growthTipLoading, setGrowthTipLoading] = useState(false)

  function cooldownDaysLeft(changedAt: string | null | undefined): number {
    if (!changedAt) return 0
    const unlockAt = new Date(changedAt).getTime() + 30 * 24 * 60 * 60 * 1000
    return Math.max(0, Math.ceil((unlockAt - Date.now()) / (24 * 60 * 60 * 1000)))
  }

  const bizNameDaysLeft = cooldownDaysLeft(seller?.business_name_changed_at)
  const bizSlugDaysLeft = cooldownDaysLeft(seller?.slug_changed_at)

  async function saveBusinessProfile() {
    if (!seller) return
    setBizSaving(true)
    setBizError('')
    setBizSaved(false)
    try {
      const moved = bizCountry !== (seller.country ?? DEFAULT_COUNTRY)
      // Numbers typed without a country code belong to the old country.
      const numbers: { whatsapp?: string; phone?: string } = {}
      if (moved) {
        const { fullNumber } = await import('@/lib/phone')
        for (const field of ['whatsapp', 'phone'] as const) {
          const full = fullNumber(seller[field], seller.country)
          if (full) numbers[field] = `+${full}`
        }
      }
      const { error: updateErr } = await supabase
        .from('sellers')
        .update({
          business_name: bizName.trim(),
          slug: makeSlug(bizSlug),
          bio: bizBio.trim() || null,
          category: bizCategory,
          trade: bizTrade,
          city: placeLabel({ country: bizCountry, state: bizState.trim(), area: bizArea.trim() || undefined }),
          country: bizCountry,
          currency: bizCurrency,
          state: bizState.trim(),
          area: bizArea.trim() || null,
          service_areas: bizServiceAreas,
          ...numbers,
          // The map pin belongs to the old address once the business moves.
          ...(seller.state && (moved || bizState.trim() !== seller.state || (seller.area && bizArea.trim() !== seller.area)) && {
            latitude: null, longitude: null, address: null,
          }),
        })
        .eq('id', seller.id)

      if (updateErr) {
        if (updateErr.code === '23505') throw new Error('That business link is already taken - try another.')
        throw updateErr
      }
      await loadData()
      setBizSaved(true)
      setEditingBiz(false)
    } catch (err: any) {
      setBizError(err.message ?? 'Something went wrong')
    } finally {
      setBizSaving(false)
    }
  }

  function cancelEditBiz() {
    setBizName(seller?.business_name ?? '')
    setBizSlug(seller?.slug ?? '')
    setBizBio(seller?.bio ?? '')
    setBizCategory(seller?.category ?? '')
    setBizTrade(seller?.trade ?? null)
    setBizCountry(seller?.country ?? DEFAULT_COUNTRY)
    setBizCurrency(seller?.currency ?? DEFAULT_CURRENCY)
    setBizState(seller?.state ?? '')
    setBizArea(seller?.area ?? '')
    setBizServiceAreas(seller?.service_areas ?? [])
    setBizError('')
    setEditingBiz(false)
  }

  async function toggleDeactivate() {
    if (!seller) return
    setDeactivating(true)
    setDeactivateError('')
    try {
      const { error: updateErr } = await supabase
        .from('sellers')
        .update({ deactivated_at: seller.deactivated_at ? null : new Date().toISOString() })
        .eq('id', seller.id)
      if (updateErr) throw updateErr
      await loadData()
      setShowDeactivateConfirm(false)
    } catch (err: any) {
      setDeactivateError(err.message ?? 'Something went wrong')
    } finally {
      setDeactivating(false)
    }
  }

  async function loadProducts(sellerId: string) {
    const { data: productRows } = await supabase
      .from('products').select('*').eq('seller_id', sellerId)
      .order('created_at', { ascending: false })
    setProducts(productRows ?? [])
  }

  async function loadData() {
    if (!user) return

    const { data: userRow } = await supabase
      .from('users').select('id, max_businesses').eq('clerk_id', user.id).single()
    if (!userRow) { setLoading(false); return }
    setMaxBusinesses(userRow.max_businesses ?? 1)

    const { data: sellerRows } = await supabase
      .from('sellers').select('*').eq('user_id', userRow.id).eq('is_personal_shim', false).order('created_at', { ascending: true })
    const allSellers = sellerRows ?? []
    setSellers(allSellers)

    const { data: reasonRows } = await supabase
      .from('seller_identity_documents').select('seller_id, rejection_reason').in('seller_id', allSellers.map((s) => s.id))
    setIdentityReasons(Object.fromEntries(
      (reasonRows ?? []).filter((r) => r.rejection_reason).map((r) => [r.seller_id, r.rejection_reason])
    ))

    const resolved = resolveActiveSellerId(allSellers)
    setActiveSellerId(resolved)
    const activeSeller = allSellers.find((s) => s.id === resolved) ?? null
    if (activeSeller) {
      setBizName(activeSeller.business_name ?? '')
      setBizSlug(activeSeller.slug ?? '')
      setBizBio(activeSeller.bio ?? '')
      setBizCategory(activeSeller.category ?? '')
      setBizTrade(activeSeller.trade ?? null)
      setBizCountry(activeSeller.country ?? DEFAULT_COUNTRY)
      setBizCurrency(activeSeller.currency ?? DEFAULT_CURRENCY)
      setBizState(activeSeller.state ?? '')
      setBizArea(activeSeller.area ?? '')
      setBizServiceAreas(activeSeller.service_areas ?? [])
      await loadProducts(activeSeller.id)
    } else {
      setProducts([])
    }
    setLoading(false)
  }

  useEffect(() => { loadData() }, [user])

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('new')) setJustCreated(true)
  }, [])

  useEffect(() => {
    async function loadGrowthTip() {
      if (!activeSellerId) return
      setGrowthTipLoading(true)
      try {
        const res = await fetch('/api/agents/growth/tips', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sellerId: activeSellerId }),
        })
        const data = await res.json()
        setGrowthTip(data.tip ?? '')
      } catch {
        setGrowthTip('')
      } finally {
        setGrowthTipLoading(false)
      }
    }
    loadGrowthTip()
  }, [activeSellerId])

  function switchSeller(id: string) {
    setStoredActiveSellerId(id)
    setActiveSellerId(id)
    setEditingBiz(false)
    setShowForm(false)
    const next = sellers.find((s) => s.id === id)
    setBizName(next?.business_name ?? '')
    setBizSlug(next?.slug ?? '')
    setBizBio(next?.bio ?? '')
    setBizCategory(next?.category ?? '')
    setBizTrade(next?.trade ?? null)
    setBizCountry(next?.country ?? DEFAULT_COUNTRY)
    setBizCurrency(next?.currency ?? DEFAULT_CURRENCY)
    setBizState(next?.state ?? '')
    setBizArea(next?.area ?? '')
    setBizServiceAreas(next?.service_areas ?? [])
    loadProducts(id)
  }

  function updateActiveSellerLocal(patch: Record<string, any>) {
    setSellers((prev) => prev.map((s) => (s.id === activeSellerId ? { ...s, ...patch } : s)))
  }

  async function addProduct() {
    if (!seller || !name || !price) return
    setSaving(true)
    setStatusMessage('')
    setError('')

    try {
      const res = await fetch('/api/agents/moderation/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sellerId: seller.id, name, description, price, type, negotiable: type === 'physical' && negotiable, images }),
      })
      const data = await res.json()
      if (!res.ok) {
        // 422 is a photo/text mismatch: nothing was saved, so it can be fixed
        // and resubmitted right away.
        setError(data.reason ?? data.error ?? 'Something went wrong')
        return
      }

      setName(''); setPrice(''); setDescription(''); setType('physical'); setNegotiable(false); setImages([])
      setShowForm(false)
      setStatusMessage(
        data.verdict === 'flagged'
          ? `Your listing was added and is under review before it appears publicly. Reason: ${data.reason}`
          : 'Your listing is live.'
      )
      loadData()
    } catch {
      setError('Could not reach Merqt. Check your connection and try again.')
    } finally {
      setSaving(false)
    }
  }

  function chooseIdentityFile(file: File | null) {
    setIdentityError('')
    if (file && !Object.hasOwn(IDENTITY_FILE_TYPES, file.type)) {
      setIdentityFile(null)
      setIdentityError('Upload a JPG, PNG, WebP or PDF file')
      return
    }
    if (file && file.size > IDENTITY_MAX_BYTES) {
      setIdentityFile(null)
      setIdentityError('That file is over 10 MB. Try a smaller photo.')
      return
    }
    setIdentityFile(file)
  }

  async function submitIdentityDocument() {
    if (!identityFile || !seller) return
    setIdentitySubmitting(true)
    setIdentityError('')
    try {
      const linkRes = await fetch('/api/agents/verification/upload-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sellerId: seller.id, contentType: identityFile.type }),
      })
      const link = await linkRes.json()
      if (!linkRes.ok) throw new Error(link.error ?? 'Something went wrong')

      const uploadRes = await fetch(link.uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': identityFile.type },
        body: identityFile,
      })
      if (!uploadRes.ok) throw new Error('The upload did not go through. Please try again.')

      const res = await fetch('/api/agents/verification/identity-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ documentPath: link.path, sellerId: seller.id }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Something went wrong')
      setIdentityFile(null)
      loadData()
    } catch (err: any) {
      setIdentityError(err.message ?? 'Something went wrong')
    } finally {
      setIdentitySubmitting(false)
    }
  }

  if (loading) return (
    <div className="min-h-screen bg-merqt-bg py-8 px-5">
      <div className="max-w-2xl mx-auto">
        <Skeleton className="h-32 sm:h-40 rounded-card mb-4" />
        <div className="flex items-center gap-3 mb-6">
          <Skeleton className="w-12 h-12 rounded flex-shrink-0" />
          <Skeleton className="h-6 w-48" />
        </div>
        <Card className="p-3.5 mb-5 space-y-2">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3 w-32" />
        </Card>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 mb-5">
          {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-16 rounded-card" />)}
        </div>
      </div>
    </div>
  )
  if (!seller) return (
    <div className="p-10">
      <p className="text-merqt-text-muted">No profile found. <Link href="/onboarding" className="text-merqt-indigo font-semibold">Set one up</Link>.</p>
    </div>
  )

  return (
    <div className="min-h-screen bg-merqt-bg py-8 px-5">
      <div className="max-w-2xl mx-auto">

        {(sellers.length > 1 || sellers.length < maxBusinesses) && (
          <div className="flex items-center gap-2 flex-wrap mb-4">
            {sellers.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => switchSeller(s.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${
                  s.id === activeSellerId
                    ? 'bg-merqt-indigo text-merqt-surface border-merqt-indigo'
                    : 'bg-merqt-surface border-merqt-border text-merqt-text-muted'
                }`}
              >
                {s.business_name}
              </button>
            ))}
            {sellers.length < maxBusinesses && (
              <Link
                href="/onboarding"
                className="px-3 py-1.5 rounded-full text-xs font-semibold border border-dashed border-merqt-indigo text-merqt-indigo"
              >
                + Add business
              </Link>
            )}
          </div>
        )}

        <div className="relative h-32 sm:h-40 rounded-card overflow-hidden mb-4 bg-merqt-indigo-soft">
          {seller.cover_photo_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={seller.cover_photo_url} alt="" className="w-full h-full object-cover" />
          )}
          <CldUploadWidget
            uploadPreset="merqt_products"
            onSuccess={async (result: any) => {
              const cover_photo_url = result.info.secure_url
              updateActiveSellerLocal({ cover_photo_url })
              await supabase.from('sellers').update({ cover_photo_url }).eq('id', seller.id)
            }}
          >
            {({ open }) => (
              <button
                type="button"
                onClick={() => open()}
                className="absolute bottom-2.5 right-2.5 bg-merqt-surface/90 text-merqt-text text-xs font-semibold px-2.5 py-1.5 rounded shadow-sm"
              >
                {seller.cover_photo_url ? 'Change cover photo' : '+ Add cover photo'}
              </button>
            )}
          </CldUploadWidget>
        </div>

        <div className="flex items-center justify-between flex-wrap gap-3 mb-6">
          <div className="flex items-center gap-3">
            {seller.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={seller.logo_url} alt="" className="w-12 h-12 rounded object-cover flex-shrink-0" />
            ) : (
              <div className="w-12 h-12 rounded bg-merqt-indigo-soft flex items-center justify-center text-merqt-indigo-dark font-semibold flex-shrink-0">
                {seller.business_name?.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-merqt-text-muted">Dashboard</p>
              <h1 className="font-serif text-2xl font-semibold text-merqt-text leading-tight">{seller.business_name}</h1>
              <CldUploadWidget
                uploadPreset="merqt_products"
                onSuccess={async (result: any) => {
                  const logo_url = result.info.secure_url
                  updateActiveSellerLocal({ logo_url })
                  await supabase.from('sellers').update({ logo_url }).eq('id', seller.id)
                }}
              >
                {({ open }) => (
                  <button type="button" onClick={() => open()} className="text-[12.5px] font-semibold text-merqt-indigo">
                    {seller.logo_url ? 'Change logo' : '+ Add a business logo'}
                  </button>
                )}
              </CldUploadWidget>
            </div>
          </div>
          <Link href="/dashboard/orders"><Button variant="primary">Orders and requests</Button></Link>
        </div>

        {seller.slug && !seller.deactivated_at && (
          <Card className={`p-3.5 mb-5 ${justCreated ? 'border-merqt-success' : ''}`}>
            <h2 className="text-sm font-semibold mb-1">
              {justCreated ? `${seller.business_name} is on Merqt` : 'Bring your customers here'}
            </h2>
            <p className="text-[13px] text-merqt-text-muted mb-3">
              Send your page to customers on WhatsApp so they can see what you offer, order and leave reviews.
            </p>
            <ShareBusiness business={seller} isOwner />
          </Card>
        )}

        <Card className="p-3.5 mb-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-sm font-semibold">Business profile</div>
            {!editingBiz && (
              <button
                type="button"
                onClick={() => setShowEditConsent(true)}
                className="text-xs font-semibold text-merqt-indigo"
              >
                Edit
              </button>
            )}
          </div>

          {!editingBiz ? (
            <div className="text-sm">
              <p className="font-semibold">{seller.business_name}</p>
              {seller.slug && <p className="text-xs text-merqt-text-muted mt-0.5">merqt.com/@{seller.slug}</p>}
            </div>
          ) : (
            <>
              <div>
                <label className="block text-xs font-semibold mb-1">Business name</label>
                <input
                  className="w-full border border-merqt-border rounded px-3 py-2 text-sm outline-none focus:border-merqt-indigo disabled:bg-merqt-bg disabled:text-merqt-text-muted"
                  value={bizName}
                  onChange={(e) => setBizName(e.target.value)}
                  disabled={seller.verified || bizNameDaysLeft > 0}
                />
                {seller.verified ? (
                  <p className="text-xs text-merqt-text-muted mt-1">
                    Verified businesses can&apos;t change their name - contact support if you need this changed.
                  </p>
                ) : bizNameDaysLeft > 0 && (
                  <p className="text-xs text-merqt-text-muted mt-1">
                    To help prevent impersonation, you can change your business name once every 30 days
                    (and not while an order is active or disputed). You can change it again in {bizNameDaysLeft} day{bizNameDaysLeft === 1 ? '' : 's'}.
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Business link</label>
                <input
                  className="w-full border border-merqt-border rounded px-3 py-2 text-sm outline-none focus:border-merqt-indigo disabled:bg-merqt-bg disabled:text-merqt-text-muted"
                  value={bizSlug}
                  onChange={(e) => setBizSlug(e.target.value)}
                  disabled={seller.verified || bizSlugDaysLeft > 0}
                />
                {bizSlug.trim() && <p className="text-xs text-merqt-text-muted mt-1">Your link: merqt.com/@{makeSlug(bizSlug)}</p>}
                {!seller.verified && bizSlugDaysLeft > 0 && (
                  <p className="text-xs text-merqt-text-muted mt-1">
                    You can change your business link again in {bizSlugDaysLeft} day{bizSlugDaysLeft === 1 ? '' : 's'}.
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">What you do</label>
                <TradeSelect
                  label="What you do"
                  emptyLabel="Select your trade"
                  value={{ category: bizCategory, trade: bizTrade }}
                  onChange={(next) => { setBizCategory(next.category); setBizTrade(next.trade) }}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Where you&apos;re based</label>
                <PlaceFields
                  country={bizCountry}
                  state={bizState}
                  area={bizArea}
                  onChange={(next) => {
                    if (next.country !== bizCountry) {
                      setBizServiceAreas([])
                      if (products.length === 0) setBizCurrency(currencyOf(next.country))
                    }
                    setBizCountry(next.country); setBizState(next.state); setBizArea(next.area)
                  }}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Currency</label>
                <CurrencySelect value={bizCurrency} onChange={setBizCurrency} disabled={products.length > 0} />
                {products.length > 0 && (
                  <p className="text-xs text-merqt-text-muted mt-1">
                    To change currency, delete your listings first. That way no price changes meaning.
                  </p>
                )}
              </div>
              <ServiceAreas country={bizCountry} value={bizServiceAreas} onChange={setBizServiceAreas} />
              <div>
                <label className="block text-xs font-semibold mb-1">Bio</label>
                <textarea
                  className="w-full border border-merqt-border rounded px-3 py-2 text-sm resize-none outline-none focus:border-merqt-indigo"
                  rows={3}
                  value={bizBio}
                  onChange={(e) => setBizBio(e.target.value)}
                  placeholder="Tell clients what you sell..."
                />
              </div>
              {bizError && <p className="text-xs text-merqt-ochre-dark">{bizError}</p>}
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" disabled={bizSaving} onClick={cancelEditBiz}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={
                    bizSaving ||
                    !bizName.trim() || !bizCategory || !bizState.trim() ||
                    (bizName === seller.business_name &&
                      bizSlug === seller.slug &&
                      bizBio === (seller.bio ?? '') &&
                      bizCategory === seller.category &&
                      bizTrade === (seller.trade ?? null) &&
                      bizCountry === (seller.country ?? DEFAULT_COUNTRY) &&
                      bizCurrency === (seller.currency ?? DEFAULT_CURRENCY) &&
                      bizState === (seller.state ?? '') &&
                      bizArea === (seller.area ?? '') &&
                      bizServiceAreas.join('|') === (seller.service_areas ?? []).join('|'))
                  }
                  onClick={saveBusinessProfile}
                >
                  {bizSaving ? 'Saving...' : 'Save changes'}
                </Button>
              </div>
            </>
          )}
          {!editingBiz && bizSaved && !bizError && <p className="text-xs text-merqt-success-dark">Saved.</p>}
        </Card>

        {showEditConsent && (
          <div
            className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
            onClick={() => setShowEditConsent(false)}
          >
            <div
              className="bg-merqt-surface border border-merqt-border rounded-card w-full max-w-sm p-5"
              onClick={(e) => e.stopPropagation()}
            >
              <h2 className="font-serif text-lg font-semibold text-merqt-text mb-2">Edit your business profile?</h2>
              <p className="text-sm text-merqt-text-muted mb-4 leading-relaxed">
                Your business name and link can only be changed once every 30 days, and not while you have
                an active order or an open dispute. Clients may see a &quot;formerly known as&quot; note on your
                profile for 14 days after a change.
              </p>
              <div className="flex gap-2">
                <Button variant="ghost" className="flex-1" onClick={() => setShowEditConsent(false)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  className="flex-1"
                  onClick={() => { setShowEditConsent(false); setEditingBiz(true) }}
                >
                  Continue
                </Button>
              </div>
            </div>
          </div>
        )}

        {(() => {
          const checklist = [
            { done: products.length > 0, label: 'Add your first listing' },
            { done: !!seller.verified, label: 'Verify your identity' },
            ...(MERQT_WHATSAPP ? [{ done: !!seller.whatsapp_verified_at, label: 'Verify your WhatsApp number' }] : []),
            { done: !!(seller.bio && seller.bio.trim()), label: 'Write a bio for your profile' },
          ]
          const remaining = checklist.filter((c) => !c.done).length
          if (remaining === 0) return null
          return (
            <Card className="p-3.5 mb-5">
              <p className="text-sm font-semibold mb-2.5">Getting started ({checklist.length - remaining}/{checklist.length})</p>
              <div className="flex flex-col gap-2">
                {checklist.map((c) => (
                  <div key={c.label} className="flex items-center gap-2 text-sm">
                    <span
                      className={`w-4 h-4 rounded-full flex items-center justify-center flex-shrink-0 text-[10px] leading-none ${
                        c.done ? 'bg-merqt-success text-merqt-surface' : 'border border-merqt-border'
                      }`}
                    >
                      {c.done ? '✓' : ''}
                    </span>
                    <span className={c.done ? 'text-merqt-text-muted line-through' : 'text-merqt-text'}>{c.label}</span>
                  </div>
                ))}
              </div>
            </Card>
          )
        })()}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 mb-5">
          <MetricCard value={seller.order_count} label="Orders" />
          <MetricCard value={Number(seller.rating).toFixed(1)} label="Rating" />
          <MetricCard value={products.length} label="Listings" />
          <MetricCard value={`${Math.round(seller.completion_rate)}%`} label="Completion" />
        </div>

        <ContactCard key={`contact-${seller.id}`} seller={seller} onSaved={loadData} />
        <BusinessLocationCard key={seller.id} seller={seller} onSaved={loadData} />

        {(growthTip || growthTipLoading) && (
          <Card className="p-3.5 mb-5 bg-merqt-indigo-soft border-merqt-indigo">
            <p className="text-[11px] font-bold uppercase tracking-wide text-merqt-indigo-dark mb-1">Tip for you</p>
            <p className="text-sm text-merqt-indigo-dark">
              {growthTipLoading && !growthTip ? 'Thinking of a tip for you...' : growthTip}
            </p>
          </Card>
        )}

        <div className="flex gap-4 mb-6">
          <Link href={`/@${seller.slug}`} className="text-[13.5px] font-semibold text-merqt-indigo">View Merqt profile →</Link>
          <Link href={`/@${seller.slug}/marketplace`} className="text-[13.5px] font-semibold text-merqt-indigo">View marketplace page →</Link>
        </div>

        {seller.deactivated_at ? (
          <Card className="p-3.5 mb-5 border-merqt-ochre-dark">
            <p className="text-sm font-semibold mb-1">Your business is deactivated</p>
            <p className="text-xs text-merqt-text-muted mb-2.5">It&apos;s hidden from Discover and your public profile shows as no longer active. Reactivating brings it back exactly as it was.</p>
            {deactivateError && <p className="text-xs text-merqt-ochre-dark mb-2">{deactivateError}</p>}
            <Button variant="primary" size="sm" disabled={deactivating} onClick={toggleDeactivate}>
              {deactivating ? 'Reactivating...' : 'Reactivate business'}
            </Button>
          </Card>
        ) : seller.verified ? (
          <Card className="p-3.5 mb-5">
            <p className="text-sm font-semibold mb-1">Deactivate business</p>
            <p className="text-xs text-merqt-text-muted">Verified businesses can&apos;t be deactivated - contact support if you need this.</p>
          </Card>
        ) : (
          <Card className="p-3.5 mb-5">
            <p className="text-sm font-semibold mb-1">Deactivate business</p>
            <p className="text-xs text-merqt-text-muted mb-2.5">Hides your business from Discover and shows it as no longer active on your profile. Reversible - you can reactivate any time.</p>
            {deactivateError && <p className="text-xs text-merqt-ochre-dark mb-2">{deactivateError}</p>}
            <Button variant="ghost" size="sm" onClick={() => setShowDeactivateConfirm(true)}>
              Deactivate business
            </Button>
          </Card>
        )}

        {showDeactivateConfirm && (
          <div
            className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
            onClick={() => setShowDeactivateConfirm(false)}
          >
            <div
              className="bg-merqt-surface border border-merqt-border rounded-card w-full max-w-sm p-5"
              onClick={(e) => e.stopPropagation()}
            >
              <h2 className="font-serif text-lg font-semibold text-merqt-text mb-2">Deactivate {seller.business_name}?</h2>
              <p className="text-sm text-merqt-text-muted mb-4 leading-relaxed">
                Your business will be hidden from Discover and clients won&apos;t be able to place new orders or requests.
                You can reactivate it any time. This is blocked if you have an active order or open dispute.
              </p>
              <div className="flex gap-2">
                <Button variant="ghost" className="flex-1" onClick={() => setShowDeactivateConfirm(false)}>
                  Cancel
                </Button>
                <Button variant="primary" className="flex-1" disabled={deactivating} onClick={toggleDeactivate}>
                  {deactivating ? 'Deactivating...' : 'Deactivate'}
                </Button>
              </div>
            </div>
          </div>
        )}

        <Card className="p-3.5 mb-5">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={!!seller.available_now}
              onChange={async (e) => {
                const available_now = e.target.checked
                updateActiveSellerLocal({ available_now })
                await supabase.from('sellers').update({ available_now }).eq('id', seller.id)
              }}
            />
            I&apos;m available for urgent requests right now <span className="text-merqt-text-muted">(clients can filter Discover to businesses who are free now)</span>
          </label>
        </Card>

        <Card className="p-3.5 mb-5">
          <div className="text-sm font-semibold mb-1">Identity verification</div>
          {seller.verified ? (
            <p className="text-sm text-merqt-success-dark">✓ Verified</p>
          ) : seller.identity_status === 'pending' ? (
            <p className="text-sm text-merqt-text-muted">Under review - a real person checks this, usually within a couple of days.</p>
          ) : (
            <>
              <p className="text-xs text-merqt-text-muted mb-2.5">
                Upload a government ID or business registration (CAC) document. A person reviews it before your profile shows as verified. A CAC document also earns you a Registered business badge.
              </p>
              {seller.identity_status === 'rejected' && identityReasons[seller.id] && (
                <p className="text-xs text-merqt-ochre-dark mb-2.5">{identityReasons[seller.id]}</p>
              )}
              <label className="block w-full py-2 px-3 rounded border border-dashed border-merqt-indigo text-merqt-indigo text-sm font-semibold text-center mb-1.5 cursor-pointer truncate focus-within:ring-2 focus-within:ring-merqt-indigo">
                {identityFile ? `✓ ${identityFile.name}` : '+ Choose document'}
                <input
                  type="file"
                  className="sr-only"
                  accept={Object.keys(IDENTITY_FILE_TYPES).join(',')}
                  disabled={identitySubmitting}
                  onChange={(e) => chooseIdentityFile(e.target.files?.[0] ?? null)}
                />
              </label>
              <p className="text-xs text-merqt-text-muted mb-2">
                JPG, PNG, WebP or PDF, up to 10 MB. Stored privately, never shown on your profile.
              </p>
              {identityError && <p className="text-xs text-merqt-ochre-dark mb-2">{identityError}</p>}
              <Button
                variant="primary"
                className="w-full"
                disabled={!identityFile || identitySubmitting}
                onClick={submitIdentityDocument}
              >
                {identitySubmitting ? 'Submitting...' : 'Submit for verification'}
              </Button>
            </>
          )}
        </Card>

        {statusMessage && (
          <Card className="bg-merqt-indigo-soft border-merqt-indigo p-3.5 mb-5">
            <p className="text-sm text-merqt-indigo-dark">{statusMessage}</p>
          </Card>
        )}

        {/* Listings section */}
        <Card>
          <div className="flex items-center justify-between p-4 border-b border-merqt-border">
            <h2 className="font-serif text-lg font-semibold">Your listings ({products.length})</h2>
            <Button variant="primary" onClick={() => setShowForm(!showForm)}>
              {showForm ? 'Cancel' : '+ Add listing'}
            </Button>
          </div>

          {/* Add form */}
          {showForm && (
            <div className="p-4 border-b border-merqt-border bg-merqt-bg space-y-3">
              <div>
                <label className="block text-sm font-semibold mb-1">What are you listing?</label>
                <div className="flex gap-2">
                  <button onClick={() => setType('physical')}
                    className={`flex-1 py-2 rounded text-sm font-semibold border ${type === 'physical' ? 'bg-merqt-indigo text-merqt-surface border-merqt-indigo' : 'bg-merqt-surface border-merqt-border text-merqt-text-muted'}`}>
                    A product
                  </button>
                  <button onClick={() => setType('service')}
                    className={`flex-1 py-2 rounded text-sm font-semibold border ${type === 'service' ? 'bg-merqt-indigo text-merqt-surface border-merqt-indigo' : 'bg-merqt-surface border-merqt-border text-merqt-text-muted'}`}>
                    A service
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-sm font-semibold mb-1">
                  {type === 'physical' ? 'Product name' : 'Service name'}
                </label>
                <input className="w-full border border-merqt-border rounded px-3 py-2 text-sm outline-none focus:border-merqt-indigo"
                  value={name} onChange={(e) => setName(e.target.value)}
                  placeholder={type === 'physical' ? 'e.g. 6-yard Ankara print' : 'e.g. Fabric styling consultation'} />
              </div>
              <div>
                <label className="block text-sm font-semibold mb-1">Price ({currencySign(seller.currency)})</label>
                <input className="w-full border border-merqt-border rounded px-3 py-2 text-sm outline-none focus:border-merqt-indigo"
                  value={price} onChange={(e) => setPrice(e.target.value)}
                  placeholder="4500" type="number" />
                {ONLINE_PAYMENTS && seller.currency === 'NGN' && type === 'physical' && (
                  <p className="text-xs text-merqt-text-muted mt-1">
                    {Number(price) > 0
                      ? `If a client pays through Merqt, you receive ${formatNaira(sellerShare(Number(price), escrowFee(Number(price))))} after the ${ESCROW_FEE_LABEL} fee.`
                      : `Orders paid through Merqt have a ${ESCROW_FEE_LABEL} fee.`}{' '}
                    Orders paid directly to you are free.
                  </p>
                )}
              </div>
              <div>
                <label className="block text-sm font-semibold mb-1">Description (optional)</label>
                <textarea className="w-full border border-merqt-border rounded px-3 py-2 text-sm resize-none outline-none focus:border-merqt-indigo"
                  rows={2} value={description} onChange={(e) => setDescription(e.target.value)}
                  placeholder="Any details clients should know..." />
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1">Photos</label>
                <CldUploadWidget
                  uploadPreset="merqt_products"
                  onSuccess={(result: any) => {
                    setImages((prev) => [...prev, result.info.secure_url].slice(0, MAX_PHOTOS))
                  }}
                >
                  {({ open }) => (
                    <button
                      type="button"
                      onClick={() => open()}
                      disabled={images.length >= MAX_PHOTOS}
                      className="w-full py-2 rounded border border-dashed border-merqt-indigo text-merqt-indigo text-sm font-semibold disabled:opacity-60"
                    >
                      {images.length >= MAX_PHOTOS ? `${MAX_PHOTOS} photos is the most you can add` : '+ Upload photo'}
                    </button>
                  )}
                </CldUploadWidget>
                <PhotoThumbs urls={images} onRemove={(i) => setImages((prev) => prev.filter((_, n) => n !== i))} />
              </div>

              {type === 'physical' ? (
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={negotiable} onChange={(e) => setNegotiable(e.target.checked)} />
                  Allow clients to make offers
                </label>
              ) : (
                <p className="text-xs text-merqt-text-muted">Clients can suggest their budget when they request a service.</p>
              )}
              {error && <p className="text-sm text-merqt-ochre-dark">{error}</p>}
              <Button variant="primary" className="w-full" size="lg" disabled={!name || !price || saving} onClick={addProduct}>
                {saving ? 'Adding...' : 'Add to my profile'}
              </Button>
            </div>
          )}

          {/* Listings list */}
          <div className="divide-y divide-merqt-border">
            {products.length === 0 && !showForm && (
              <p className="p-6 text-center text-sm text-merqt-text-muted">
                Nothing listed yet. Click Add listing to add your first product or service.
              </p>
            )}
            {products.map((p) => (
              <div key={p.id} className="p-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold">{p.name}</p>
                      {p.moderation_status === 'flagged' && (
                        <span className="text-xs px-2 py-0.5 rounded bg-merqt-ochre-soft text-merqt-ochre-dark font-semibold">
                          Under review
                        </span>
                      )}
                      {p.moderation_status === 'rejected' && (
                        <span className="text-xs px-2 py-0.5 rounded bg-merqt-ochre-dark text-merqt-surface font-semibold">
                          Rejected
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-merqt-text-muted capitalize">
                      {p.type}{p.negotiable ? ' · offers allowed' : ''}
                    </p>
                  </div>
                  <p className="font-mono text-sm font-semibold text-merqt-indigo">{formatMoney(p.price, seller.currency)}</p>
                </div>
                {(p.moderation_status === 'flagged' || p.moderation_status === 'rejected') && p.moderation_reason && (
                  <p className="text-xs text-merqt-ochre-dark mt-1">{p.moderation_reason}</p>
                )}
              </div>
            ))}
          </div>
        </Card>

      </div>
    </div>
  )
}
