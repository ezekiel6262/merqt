'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useUser } from '@clerk/nextjs'
import { CldUploadWidget } from 'next-cloudinary'
import { useSupabaseClient } from '@/lib/supabase/client'
import { ensureUserRow } from '@/lib/ensureUser'
import { makeSlug } from '@/lib/slug'
import { setStoredActiveSellerId } from '@/lib/activeSeller'
import { getInitials } from '@/lib/format'
import { placeLabel } from '@/lib/places'
import { TradeSelect } from '@/components/shared/TradeSelect'
import { PlaceFields, ServiceAreas } from '@/components/shared/PlaceFields'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { StepDots } from '@/components/ui/StepDots'
import { LocationMap } from '@/components/shared/LocationMap'

const STEP_LABELS = ['Basics', 'Location', 'Details', 'Review']
const DRAFT_KEY = 'merqt_onboarding_draft'

type PlaceResult = { placeId: string; name: string; address: string; lat: number | null; lng: number | null; types: string[] }
type PlaceMeta = { placeId: string; lat: number | null; lng: number | null; hours: string[] | null }
type Draft = {
  step: number
  businessName: string
  logoUrl: string
  category: string
  trade: string | null
  state: string
  area: string
  serviceAreas: string[]
  address: string
  phone: string
  noPhysicalOffice: boolean
  bio: string
  whatsapp: string
}

export default function OnboardingPage() {
  const { user } = useUser()
  const supabase = useSupabaseClient()
  const router = useRouter()

  const [limitChecked, setLimitChecked] = useState(false)
  const [atLimit, setAtLimit] = useState(false)

  const [step, setStep] = useState(0)
  const [businessName, setBusinessName] = useState('')
  const [logoUrl, setLogoUrl] = useState('')
  const [category, setCategory] = useState('')
  const [trade, setTrade] = useState<string | null>(null)
  const [state, setState] = useState('')
  const [area, setArea] = useState('')
  const [serviceAreas, setServiceAreas] = useState<string[]>([])
  const city = state && placeLabel({ state, area: area.trim() || undefined })
  const [address, setAddress] = useState('')
  const [phone, setPhone] = useState('')
  const [noPhysicalOffice, setNoPhysicalOffice] = useState(false)
  const [bio, setBio] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const [searching, setSearching] = useState(false)
  const [placeResults, setPlaceResults] = useState<PlaceResult[]>([])
  const [searched, setSearched] = useState(false)
  const [selectedPlace, setSelectedPlace] = useState<PlaceResult | null>(null)
  const [verifying, setVerifying] = useState(false)
  const [placeMeta, setPlaceMeta] = useState<PlaceMeta | null>(null)
  const [verification, setVerification] = useState<{ categoryMatch: boolean; matchedCategory: string; reasoning: string } | null>(null)

  async function searchPlaces() {
    setSearching(true)
    setSearched(false)
    setSelectedPlace(null)
    setPlaceMeta(null)
    setVerification(null)
    try {
      const res = await fetch('/api/agents/onboarding/search-places', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ businessName, city }),
      })
      const data = await res.json()
      setPlaceResults(data.results ?? [])
    } catch {
      setPlaceResults([])
    } finally {
      setSearching(false)
      setSearched(true)
    }
  }

  async function confirmSelectedPlace() {
    if (!selectedPlace) return
    setVerifying(true)
    try {
      const res = await fetch('/api/agents/onboarding/verify-place', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ placeId: selectedPlace.placeId, businessName, category: trade ?? category, city }),
      })
      const data = await res.json()
      if (data.place) {
        setAddress(data.place.address ?? '')
        setPhone(data.place.phone ?? '')
        setPlaceMeta({ placeId: data.place.placeId, lat: data.place.lat, lng: data.place.lng, hours: data.place.hours })
        setVerification(data.verification)
        setPlaceResults([])
        setSelectedPlace(null)
      }
    } finally {
      setVerifying(false)
    }
  }

  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY)
      if (!raw) return
      const draft = JSON.parse(raw) as Partial<Draft>
      if (draft.businessName) setBusinessName(draft.businessName)
      if (draft.logoUrl) setLogoUrl(draft.logoUrl)
      if (draft.category) setCategory(draft.category)
      if (draft.trade) setTrade(draft.trade)
      if (draft.state) setState(draft.state)
      if (draft.area) setArea(draft.area)
      if (Array.isArray(draft.serviceAreas)) setServiceAreas(draft.serviceAreas)
      if (draft.address) setAddress(draft.address)
      if (draft.phone) setPhone(draft.phone)
      if (draft.noPhysicalOffice) setNoPhysicalOffice(draft.noPhysicalOffice)
      if (draft.bio) setBio(draft.bio)
      if (draft.whatsapp) setWhatsapp(draft.whatsapp)
      // Drafts from before states existed go back to the first step for one.
      if (typeof draft.step === 'number') setStep(draft.state ? draft.step : 0)
    } catch {
      // corrupted or unavailable storage - just start fresh
    }
  }, [])

  useEffect(() => {
    const draft: Draft = { step, businessName, logoUrl, category, trade, state, area, serviceAreas, address, phone, noPhysicalOffice, bio, whatsapp }
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
    } catch {
      // storage unavailable (private browsing etc.) - progress just won't survive a refresh
    }
  }, [step, businessName, logoUrl, category, trade, state, area, serviceAreas, address, phone, noPhysicalOffice, bio, whatsapp])

  useEffect(() => {
    async function checkLimit() {
      if (!user) return
      const userId = await ensureUserRow(supabase, user)
      const { data: userRow } = await supabase
        .from('users').select('max_businesses').eq('id', userId).single()
      const { count } = await supabase
        .from('sellers').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('is_personal_shim', false)
      setAtLimit((count ?? 0) >= (userRow?.max_businesses ?? 1))
      setLimitChecked(true)
    }
    checkLimit()
  }, [user])

  async function handleSkip() {
    if (user) {
      try {
        await ensureUserRow(supabase, user)
      } catch {
        // if this fails, the user row still gets created lazily on the next page they visit
      }
    }
    router.push('/discover')
  }

  async function handleSubmit() {
    if (!user) return
    setLoading(true)
    setError('')

    try {
      const userId = await ensureUserRow(supabase, user)

      const { data: created, error: sellerErr } = await supabase.from('sellers').insert({
        user_id: userId,
        business_name: businessName,
        logo_url: logoUrl || null,
        slug: makeSlug(businessName),
        bio: bio || null,
        category,
        trade,
        city,
        state,
        area: area.trim() || null,
        service_areas: serviceAreas,
        whatsapp: whatsapp || null,
        address: noPhysicalOffice ? null : address || null,
        phone: phone || null,
        ...(placeMeta && {
          latitude: placeMeta.lat,
          longitude: placeMeta.lng,
          hours: placeMeta.hours,
        }),
      }).select('id').single()
      if (sellerErr) throw sellerErr

      if (placeMeta) {
        try {
          await fetch('/api/agents/onboarding/attach-place', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sellerId: created.id, placeId: placeMeta.placeId }),
          })
        } catch {
          // The business is saved either way - only the Maps badge is missing.
        }
      }

      await supabase.from('users').update({ role: 'seller' }).eq('id', userId)

      try {
        localStorage.removeItem(DRAFT_KEY)
      } catch {
        // non-fatal - worst case a stale draft prefills a future attempt
      }

      // Open the dashboard on the business just made, ready to share.
      setStoredActiveSellerId(created.id)
      router.push('/dashboard?new=1')
    } catch (err) {
      console.error('Onboarding error:', err)
      setError((err as { message?: string })?.message ?? 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  const basicsValid = businessName.length >= 3 && category !== '' && city !== ''

  if (limitChecked && atLimit) {
    return (
      <div className="min-h-screen bg-merqt-bg flex items-start justify-center pt-12 px-4 pb-12">
        <div className="w-full max-w-lg">
          <Card className="p-6 text-center">
            <h1 className="font-serif text-2xl font-semibold text-merqt-text mb-2">You&apos;ve reached your business limit</h1>
            <p className="text-merqt-text-muted text-sm mb-5">
              Your account can have 1 business profile. Upgrade to Premium to launch up to 5.
            </p>
            <div className="flex gap-2.5 justify-center">
              <Link href="/dashboard"><Button variant="ghost" size="lg">Go to dashboard</Button></Link>
              <Link href="/settings/premium"><Button variant="primary" size="lg">Upgrade to Premium</Button></Link>
            </div>
          </Card>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-merqt-bg flex items-start justify-center pt-12 px-4 pb-12">
      <div className="w-full max-w-lg">
        <div className="flex justify-end mb-2">
          <button type="button" onClick={handleSkip} className="text-[13px] font-semibold text-merqt-text-muted hover:text-merqt-text">
            Skip for now →
          </button>
        </div>
        <div className="text-center mb-7">
          <h1 className="font-serif text-2xl font-semibold text-merqt-text mb-1.5">Set up your business</h1>
          <p className="text-merqt-text-muted text-sm">Professional, expert, shop or working alone: if you offer something, this is how customers find you. It takes 2 minutes. Just looking? Skip this and browse.</p>
        </div>

        <StepDots steps={STEP_LABELS} current={step} />

        {step === 0 && (
          <Card className="p-5 space-y-4">
            <div className="flex items-center gap-3.5">
              {logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logoUrl} alt="" className="w-14 h-14 rounded object-cover flex-shrink-0" />
              ) : (
                <div className="w-14 h-14 rounded bg-merqt-indigo-soft flex items-center justify-center text-merqt-indigo-dark font-semibold flex-shrink-0">
                  {getInitials(businessName || 'M')}
                </div>
              )}
              <div>
                <label className="block text-sm font-semibold mb-1">
                  Business logo <span className="font-normal text-merqt-text-muted">(optional)</span>
                </label>
                <CldUploadWidget uploadPreset="merqt_products" onSuccess={(result: any) => setLogoUrl(result.info.secure_url)}>
                  {({ open }) => (
                    <button type="button" onClick={() => open()} className="text-[13px] font-semibold text-merqt-indigo">
                      {logoUrl ? 'Change photo' : '+ Upload a photo'}
                    </button>
                  )}
                </CldUploadWidget>
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold mb-1">Business name</label>
              <input
                className="w-full border border-merqt-border rounded px-3 py-2 text-sm outline-none focus:border-merqt-indigo"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="e.g. Zara Fabrics Lagos"
              />
              <p className="text-xs text-merqt-text-muted mt-1">Work alone? Use your own name, like Tunde Plumbing.</p>
              {businessName.length >= 3 && (
                <p className="text-xs text-merqt-text-muted mt-1">
                  Your link: merqt.com/@{makeSlug(businessName)}
                </p>
              )}
            </div>

            <div>
              <label className="block text-sm font-semibold mb-1">What do you do?</label>
              <TradeSelect
                label="What do you do?"
                emptyLabel="Select your trade"
                value={{ category, trade }}
                onChange={(next) => { setCategory(next.category); setTrade(next.trade) }}
              />
            </div>

            <div>
              <label className="block text-sm font-semibold mb-1">Where are you based?</label>
              <PlaceFields state={state} area={area} onChange={(s, a) => { setState(s); setArea(a) }} />
              <p className="text-xs text-merqt-text-muted mt-1">Pick a suggestion or type your own. Adding your area helps people near you find you.</p>
            </div>

            <ServiceAreas value={serviceAreas} onChange={setServiceAreas} />

            <Button variant="primary" size="lg" className="w-full" disabled={!basicsValid} onClick={() => setStep(1)}>
              Continue
            </Button>
          </Card>
        )}

        {step === 1 && (
          <Card className="p-5 space-y-4">
            <div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={noPhysicalOffice}
                  onChange={(e) => {
                    setNoPhysicalOffice(e.target.checked)
                    if (e.target.checked) {
                      setAddress('')
                      setPlaceMeta(null)
                      setVerification(null)
                      setPlaceResults([])
                      setSelectedPlace(null)
                    }
                  }}
                />
                I have no physical office (I work remotely / from home)
              </label>
            </div>

            {!noPhysicalOffice && (
              <div className="border-t border-merqt-border pt-4">
                <label className="block text-sm font-semibold mb-1">
                  Find your business on Google Maps <span className="font-normal text-merqt-text-muted">(optional)</span>
                </label>
                <p className="text-xs text-merqt-text-muted mb-2">
                  Can&apos;t find your business? No problem - just fill in the address below yourself.
                </p>
                <button
                  type="button"
                  onClick={searchPlaces}
                  disabled={businessName.length < 3 || city === '' || searching}
                  className={`w-full py-2 rounded border-2 font-semibold text-sm ${
                    businessName.length >= 3 && city !== '' && !searching
                      ? 'border-merqt-indigo text-merqt-indigo'
                      : 'border-merqt-border text-merqt-text-muted cursor-not-allowed'
                  }`}
                >
                  {searching ? 'Searching...' : 'Search Google Maps'}
                </button>

                {searched && placeResults.length === 0 && !placeMeta && (
                  <p className="text-xs text-merqt-text-muted mt-2">No matching listing found - no problem, just continue below.</p>
                )}

                {placeResults.length > 0 && !selectedPlace && (
                  <div className="mt-2 space-y-2">
                    {placeResults.map((p) => (
                      <button
                        key={p.placeId}
                        type="button"
                        onClick={() => setSelectedPlace(p)}
                        className="w-full text-left border border-merqt-border rounded p-2 text-sm hover:border-merqt-indigo"
                      >
                        <p className="font-semibold">{p.name}</p>
                        <p className="text-xs text-merqt-text-muted">{p.address}</p>
                      </button>
                    ))}
                  </div>
                )}

                {selectedPlace && (
                  <div className="mt-2 border border-merqt-border rounded p-3 space-y-2">
                    <p className="text-sm font-semibold">Is this your business?</p>
                    <p className="text-sm">{selectedPlace.name}</p>
                    <p className="text-xs text-merqt-text-muted">{selectedPlace.address}</p>
                    <div className="flex gap-2 pt-1">
                      <Button variant="ghost" size="sm" className="flex-1" disabled={verifying} onClick={() => setSelectedPlace(null)}>
                        Choose a different one
                      </Button>
                      <Button variant="primary" size="sm" className="flex-1" disabled={verifying} onClick={confirmSelectedPlace}>
                        {verifying ? 'Checking...' : 'Yes, this is correct'}
                      </Button>
                    </div>
                  </div>
                )}

                {placeMeta && verification && (
                  <div className="mt-2 border border-merqt-indigo rounded p-3 space-y-1">
                    <p className={`text-xs ${verification.categoryMatch ? 'text-merqt-text-muted' : 'text-merqt-ochre-dark'}`}>
                      {verification.reasoning}
                    </p>
                    {placeMeta.hours && (
                      <p className="text-xs text-merqt-text-muted">{placeMeta.hours.join(' · ')}</p>
                    )}
                    {placeMeta.lat != null && placeMeta.lng != null && (
                      <LocationMap lat={placeMeta.lat} lng={placeMeta.lng} address={address} />
                    )}
                    <p className="text-xs text-merqt-text-muted">Address and phone below have been filled in - you can still edit them.</p>
                    <button
                      type="button"
                      onClick={() => { setPlaceMeta(null); setVerification(null); setSearched(false) }}
                      className="text-xs text-merqt-indigo font-semibold"
                    >
                      Search again
                    </button>
                  </div>
                )}
              </div>
            )}

            {!noPhysicalOffice && (
              <div>
                <label className="block text-sm font-semibold mb-1">
                  Address <span className="font-normal text-merqt-text-muted">(optional)</span>
                </label>
                <input
                  className="w-full border border-merqt-border rounded px-3 py-2 text-sm outline-none focus:border-merqt-indigo"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="e.g. 12 Adeola Odeku St, Victoria Island"
                />
              </div>
            )}

            <div className="flex gap-2.5">
              <Button variant="ghost" size="lg" onClick={() => setStep(0)}>Back</Button>
              <Button variant="primary" size="lg" className="flex-1" onClick={() => setStep(2)}>Continue</Button>
            </div>
          </Card>
        )}

        {step === 2 && (
          <Card className="p-5 space-y-4">
            <div>
              <label className="block text-sm font-semibold mb-1">
                Phone <span className="font-normal text-merqt-text-muted">(optional)</span>
              </label>
              <input
                className="w-full border border-merqt-border rounded px-3 py-2 text-sm outline-none focus:border-merqt-indigo"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+234 800 000 0000"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold mb-1">
                Bio <span className="font-normal text-merqt-text-muted">(optional)</span>
              </label>
              <textarea
                className="w-full border border-merqt-border rounded px-3 py-2 text-sm resize-none outline-none focus:border-merqt-indigo"
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Tell clients what you sell..."
              />
            </div>

            <div>
              <label className="block text-sm font-semibold mb-1">
                WhatsApp <span className="font-normal text-merqt-text-muted">(optional)</span>
              </label>
              <input
                className="w-full border border-merqt-border rounded px-3 py-2 text-sm outline-none focus:border-merqt-indigo"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="+234 800 000 0000"
              />
            </div>

            <div className="flex gap-2.5">
              <Button variant="ghost" size="lg" onClick={() => setStep(1)}>Back</Button>
              <Button variant="primary" size="lg" className="flex-1" onClick={() => setStep(3)}>Continue</Button>
            </div>
          </Card>
        )}

        {step === 3 && (
          <Card className="p-5">
            <div className="text-[15px] font-semibold mb-4">Review your profile</div>
            <div className="flex items-center gap-3 mb-4">
              {logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logoUrl} alt="" className="w-12 h-12 rounded object-cover flex-shrink-0" />
              ) : (
                <div className="w-12 h-12 rounded bg-merqt-indigo-soft flex items-center justify-center text-merqt-indigo-dark font-semibold flex-shrink-0">
                  {getInitials(businessName || 'M')}
                </div>
              )}
              <div>
                <p className="font-semibold text-sm">{businessName}</p>
                <p className="text-xs text-merqt-text-muted">{trade ?? category} · {city}</p>
              </div>
            </div>

            <div className="flex flex-col gap-2 text-[13.5px] mb-5">
              <div className="flex justify-between">
                <span className="text-merqt-text-muted">Address</span>
                <span className="max-w-[260px] text-right">
                  {noPhysicalOffice ? 'No physical office' : address || 'Not provided'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-merqt-text-muted">Phone</span>
                <span>{phone || 'Not provided'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-merqt-text-muted">WhatsApp</span>
                <span>{whatsapp || 'Not provided'}</span>
              </div>
              {bio && (
                <div className="border-t border-merqt-border pt-2">
                  <span className="text-merqt-text-muted">Bio</span>
                  <p className="mt-1">{bio}</p>
                </div>
              )}
            </div>

            {error && <p className="text-sm text-merqt-ochre-dark mb-2.5">{error}</p>}

            <div className="flex gap-2.5">
              <Button variant="ghost" size="lg" onClick={() => setStep(2)}>Back</Button>
              <Button variant="primary" size="lg" className="flex-1" disabled={loading} onClick={handleSubmit}>
                {loading ? 'Creating your profile...' : 'Launch my Merqt profile'}
              </Button>
            </div>
          </Card>
        )}
      </div>
    </div>
  )
}
