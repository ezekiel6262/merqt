'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useUser } from '@clerk/nextjs'
import { CldUploadWidget } from 'next-cloudinary'
import { useSupabaseClient } from '@/lib/supabase/client'
import { ensureUserRow } from '@/lib/ensureUser'
import { returnPath } from '@/lib/returnTo'
import { makeSlug } from '@/lib/slug'
import { setStoredActiveSellerId } from '@/lib/activeSeller'
import { getInitials } from '@/lib/format'
import { DEFAULT_COUNTRY, countryName, currencyOf, phoneExample } from '@/lib/countries'
import { useVisitorCountry } from '@/lib/useVisitorCountry'
import { placeLabel } from '@/lib/places'
import { TradeSelect } from '@/components/shared/TradeSelect'
import { PlaceFields, ServiceAreas } from '@/components/shared/PlaceFields'
import { CurrencySelect } from '@/components/shared/CurrencySelect'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { StepDots } from '@/components/ui/StepDots'
import { LocationPicker } from '@/components/shared/LocationPicker'
import { EMPTY_LOCATION, type BusinessLocation } from '@/lib/businessLocation'
import { ONLINE_PAYMENTS } from '@/lib/payments'

const STEP_LABELS = ['Basics', 'Location', 'Details', 'Review']
const DRAFT_KEY = 'merqt_onboarding_draft'

type Draft = {
  step: number
  businessName: string
  logoUrl: string
  category: string
  trade: string | null
  country: string
  currency: string
  state: string
  area: string
  serviceAreas: string[]
  location: BusinessLocation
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
  const [chosenCountry, setCountry] = useState('')
  const [chosenCurrency, setCurrency] = useState('')
  const visitorCountry = useVisitorCountry()
  const country = chosenCountry || visitorCountry || DEFAULT_COUNTRY
  const currency = chosenCurrency || currencyOf(country)
  const [state, setState] = useState('')
  const [area, setArea] = useState('')
  const [serviceAreas, setServiceAreas] = useState<string[]>([])
  const city = state.trim() && placeLabel({ country, state: state.trim(), area: area.trim() || undefined })
  const [location, setLocation] = useState<BusinessLocation>(EMPTY_LOCATION)
  const [phone, setPhone] = useState('')
  const [noPhysicalOffice, setNoPhysicalOffice] = useState(false)
  const [bio, setBio] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY)
      if (!raw) return
      const draft = JSON.parse(raw) as Partial<Draft>
      if (draft.businessName) setBusinessName(draft.businessName)
      if (draft.logoUrl) setLogoUrl(draft.logoUrl)
      if (draft.category) setCategory(draft.category)
      if (draft.trade) setTrade(draft.trade)
      // Drafts from before other countries existed are Nigerian.
      if (draft.country || draft.state) setCountry(draft.country || DEFAULT_COUNTRY)
      if (draft.currency) setCurrency(draft.currency)
      if (draft.state) setState(draft.state)
      if (draft.area) setArea(draft.area)
      if (Array.isArray(draft.serviceAreas)) setServiceAreas(draft.serviceAreas)
      if (draft.location) setLocation({ ...EMPTY_LOCATION, ...draft.location })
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
    const draft: Draft = { step, businessName, logoUrl, category, trade, country: chosenCountry, currency: chosenCurrency, state, area, serviceAreas, location, phone, noPhysicalOffice, bio, whatsapp }
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft))
    } catch {
      // storage unavailable (private browsing etc.) - progress just won't survive a refresh
    }
  }, [step, businessName, logoUrl, category, trade, chosenCountry, chosenCurrency, state, area, serviceAreas, location, phone, noPhysicalOffice, bio, whatsapp])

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
    router.push(returnPath() ?? '/discover')
  }

  // Saved with the country code, so they still work from anywhere.
  async function checkNumbers() {
    setError('')
    const { fullNumber } = await import('@/lib/phone')
    const chat = fullNumber(whatsapp, country)
    if (whatsapp.trim() && !chat) {
      setError(`That WhatsApp number doesn't look right for ${countryName(country)}. Include the country code, like ${phoneExample(country)}.`)
      return
    }
    const call = fullNumber(phone, country)
    if (chat) setWhatsapp(`+${chat}`)
    if (call) setPhone(`+${call}`)
    setStep(3)
  }

  async function handleSubmit() {
    if (!user) return
    setLoading(true)
    setError('')

    try {
      const userId = await ensureUserRow(supabase, user)

      const where = noPhysicalOffice ? null : location
      const { data: created, error: sellerErr } = await supabase.from('sellers').insert({
        user_id: userId,
        business_name: businessName,
        logo_url: logoUrl || null,
        slug: makeSlug(businessName),
        bio: bio || null,
        category,
        trade,
        city,
        country,
        currency,
        state: state.trim(),
        area: area.trim() || null,
        service_areas: serviceAreas,
        whatsapp: whatsapp || null,
        address: where?.address.trim() || null,
        latitude: where?.lat ?? null,
        longitude: where?.lng ?? null,
        phone: phone || null,
      }).select('id').single()
      if (sellerErr) throw sellerErr

      if (where?.placeId) {
        try {
          await fetch('/api/businesses/location', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ sellerId: created.id, ...where }),
          })
        } catch {
          // The business and its pin are saved either way - only the Maps badge is missing.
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
              {ONLINE_PAYMENTS
                ? 'Your account can have 1 business profile. Upgrade to Premium to launch up to 5.'
                : 'You have added as many businesses as your account allows for now.'}
            </p>
            <div className="flex gap-2.5 justify-center">
              <Link href="/dashboard"><Button variant="ghost" size="lg">Go to dashboard</Button></Link>
              {ONLINE_PAYMENTS && <Link href="/settings/premium"><Button variant="primary" size="lg">Upgrade to Premium</Button></Link>}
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
              <PlaceFields
                country={country}
                state={state}
                area={area}
                onChange={(next) => {
                  if (next.country !== country) { setServiceAreas([]); setCurrency(''); setLocation(EMPTY_LOCATION) }
                  setCountry(next.country); setState(next.state); setArea(next.area)
                }}
              />
              <p className="text-xs text-merqt-text-muted mt-1">Pick a suggestion or type your own. Adding your area helps people near you find you.</p>
            </div>

            <div>
              <label className="block text-sm font-semibold mb-1">What currency do you charge in?</label>
              <CurrencySelect value={currency} onChange={(next) => { setCountry(country); setCurrency(next) }} />
              <p className="text-xs text-merqt-text-muted mt-1">All your prices show in this currency. You can&apos;t change it while you have listings.</p>
            </div>

            <ServiceAreas country={country} value={serviceAreas} onChange={(next) => { setCountry(country); setServiceAreas(next) }} />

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
                    if (e.target.checked) setLocation(EMPTY_LOCATION)
                  }}
                />
                I have no physical office (I work remotely / from home)
              </label>
            </div>

            {!noPhysicalOffice && (
              <div className="border-t border-merqt-border pt-4">
                <p className="text-sm text-merqt-text-muted mb-3">
                  Have an office, shop or workshop? Add it so customers can get directions. You can also do this later.
                </p>
                <LocationPicker value={location} onChange={setLocation} near={city} country={country} suggestion={businessName} />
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
                placeholder={phoneExample(country)}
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
                placeholder={phoneExample(country)}
              />
            </div>

            {error && <p role="alert" className="text-sm text-merqt-ochre-dark">{error}</p>}
            <div className="flex gap-2.5">
              <Button variant="ghost" size="lg" onClick={() => setStep(1)}>Back</Button>
              <Button variant="primary" size="lg" className="flex-1" onClick={checkNumbers}>Continue</Button>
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
                  {noPhysicalOffice ? 'No physical office' : location.address || (location.lat != null ? 'Pinned on the map' : 'Not provided')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-merqt-text-muted">Prices in</span>
                <span>{currency}</span>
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
