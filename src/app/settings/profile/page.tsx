'use client'
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useUser } from '@clerk/nextjs'
import { CldUploadWidget } from 'next-cloudinary'
import { useSupabaseClient } from '@/lib/supabase/client'
import { DEFAULT_COUNTRY } from '@/lib/countries'
import { useVisitorCountry } from '@/lib/useVisitorCountry'
import { ensureUserRow } from '@/lib/ensureUser'
import { makeSlug } from '@/lib/slug'
import { getInitials } from '@/lib/format'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { PlaceFields } from '@/components/shared/PlaceFields'

export default function ProfileSettingsPage() {
  const { user } = useUser()
  const supabase = useSupabaseClient()
  const router = useRouter()

  const [userId, setUserId] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [name, setName] = useState('')
  const [bio, setBio] = useState('')
  const [headline, setHeadline] = useState('')
  const [skillsInput, setSkillsInput] = useState('')
  const [yearsExperience, setYearsExperience] = useState('')
  const [certificationsInput, setCertificationsInput] = useState('')
  const [hasBusiness, setHasBusiness] = useState(false)
  const [chosenCountry, setCountry] = useState('')
  const visitorCountry = useVisitorCountry()
  const country = chosenCountry || visitorCountry || DEFAULT_COUNTRY
  const [state, setState] = useState('')
  const [area, setArea] = useState('')
  const [slug, setSlug] = useState('')
  const [avatarUrl, setAvatarUrl] = useState('')
  const [coverPhotoUrl, setCoverPhotoUrl] = useState('')
  const [nameChangedAt, setNameChangedAt] = useState<string | null>(null)
  const [slugChangedAt, setSlugChangedAt] = useState<string | null>(null)
  const [networkVisible, setNetworkVisible] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  function cooldownDaysLeft(changedAt: string | null): number {
    if (!changedAt) return 0
    const unlockAt = new Date(changedAt).getTime() + 30 * 24 * 60 * 60 * 1000
    return Math.max(0, Math.ceil((unlockAt - Date.now()) / (24 * 60 * 60 * 1000)))
  }

  const nameDaysLeft = cooldownDaysLeft(nameChangedAt)
  const slugDaysLeft = cooldownDaysLeft(slugChangedAt)

  useEffect(() => {
    async function load() {
      if (!user) return
      const id = await ensureUserRow(supabase, user)
      const { data } = await supabase.from('users')
        .select('name, bio, headline, skills, years_experience, certifications, country, state, area, slug, avatar_url, cover_photo_url, name_changed_at, slug_changed_at, network_visible')
        .eq('id', id).single()
      setUserId(id)
      setName(data?.name ?? '')
      setBio(data?.bio ?? '')
      setHeadline(data?.headline ?? '')
      setSkillsInput((data?.skills ?? []).join(', '))
      setYearsExperience(data?.years_experience != null ? String(data.years_experience) : '')
      setCertificationsInput((data?.certifications ?? []).join(', '))
      setCountry(data?.state ? data.country : '')
      setState(data?.state ?? '')
      setArea(data?.area ?? '')
      setSlug(data?.slug ?? '')
      setAvatarUrl(data?.avatar_url ?? '')
      setCoverPhotoUrl(data?.cover_photo_url ?? '')
      setNameChangedAt(data?.name_changed_at ?? null)
      setSlugChangedAt(data?.slug_changed_at ?? null)
      setNetworkVisible(!!data?.network_visible)
      const { count } = await supabase.from('sellers').select('id', { count: 'exact', head: true }).eq('user_id', id).eq('is_personal_shim', false)
      setHasBusiness(!!count)
      setLoaded(true)
    }
    load()
  }, [user])

  async function handleSave() {
    if (!userId) return
    setSaving(true)
    setError('')
    setSaved(false)
    try {
      const link = slug.trim() ? makeSlug(slug) : null
      const { error: updateErr } = await supabase
        .from('users')
        .update({
          name: name.trim(),
          bio: bio.trim() || null,
          headline: headline.trim() || null,
          skills: skillsInput.trim() ? skillsInput.split(',').map((s) => s.trim()).filter(Boolean) : null,
          years_experience: yearsExperience.trim() ? parseInt(yearsExperience, 10) : null,
          certifications: certificationsInput.trim() ? certificationsInput.split(',').map((s) => s.trim()).filter(Boolean) : null,
          country,
          state: state.trim() || null,
          area: area.trim() || null,
          slug: link,
          avatar_url: avatarUrl || null,
          cover_photo_url: coverPhotoUrl || null,
          network_visible: networkVisible,
        })
        .eq('id', userId)

      if (updateErr) {
        if (updateErr.code === '23505') throw new Error('That profile link is already taken - try another.')
        throw updateErr
      }
      setSlug(link ?? '')
      setSaved(true)
    } catch (err) {
      setError((err as { message?: string })?.message ?? 'Something went wrong')
    } finally {
      setSaving(false)
    }
  }

  if (!loaded) {
    return <div className="min-h-screen bg-merqt-bg" />
  }

  return (
    <div className="min-h-screen bg-merqt-bg py-8 px-5">
      <div className="max-w-lg mx-auto">
        <h1 className="font-serif text-2xl font-semibold text-merqt-text mb-1">Your profile</h1>
        <p className="text-sm text-merqt-text-muted mb-6">This is you as a person. Customers find you through a business.</p>

        {!hasBusiness && (
          <Card className="p-4 mb-4 flex items-center justify-between gap-3 flex-wrap">
            <p className="text-sm flex-1 min-w-[200px]">
              <span className="font-semibold">Offer a service or sell something?</span> Create a business so customers can find you. That includes professionals, experts and people who work alone.
            </p>
            <Link href="/onboarding"><Button size="sm">Create a business</Button></Link>
          </Card>
        )}

        <Card className="p-5 space-y-4">
          <div className="relative h-28 sm:h-36 -m-5 mb-0 rounded-t-card overflow-hidden bg-merqt-indigo-soft">
            {coverPhotoUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={coverPhotoUrl} alt="" className="w-full h-full object-cover" />
            )}
            <CldUploadWidget uploadPreset="merqt_products" onSuccess={(result: any) => setCoverPhotoUrl(result.info.secure_url)}>
              {({ open }) => (
                <button
                  type="button"
                  onClick={() => open()}
                  className="absolute bottom-2.5 right-2.5 bg-merqt-surface/90 text-merqt-text text-xs font-semibold px-2.5 py-1.5 rounded shadow-sm"
                >
                  {coverPhotoUrl ? 'Change cover photo' : '+ Add cover photo'}
                </button>
              )}
            </CldUploadWidget>
          </div>

          <div className="flex items-center gap-4 pt-4">
            {avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatarUrl} alt={name} className="w-16 h-16 rounded-card object-cover flex-shrink-0" />
            ) : (
              <div className="w-16 h-16 rounded-card bg-merqt-indigo-soft flex items-center justify-center text-merqt-indigo-dark text-xl font-semibold flex-shrink-0">
                {getInitials(name || 'M')}
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <CldUploadWidget uploadPreset="merqt_products" onSuccess={(result: any) => setAvatarUrl(result.info.secure_url)}>
                {({ open }) => (
                  <button type="button" onClick={() => open()} className="text-[13px] font-semibold text-merqt-indigo text-left">
                    Upload a photo
                  </button>
                )}
              </CldUploadWidget>
              {user?.imageUrl && avatarUrl !== user.imageUrl && (
                <button
                  type="button"
                  onClick={() => setAvatarUrl(user.imageUrl)}
                  className="text-[13px] font-semibold text-merqt-text-muted text-left"
                >
                  Use my Google photo instead
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold mb-1">Name</label>
            <input
              className="w-full border border-merqt-border rounded px-3 py-2 text-sm outline-none focus:border-merqt-indigo disabled:bg-merqt-bg disabled:text-merqt-text-muted"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={nameDaysLeft > 0}
            />
            {nameDaysLeft > 0 && (
              <p className="text-xs text-merqt-text-muted mt-1">
                To help prevent impersonation, you can change your name once every 30 days. You can change it again in {nameDaysLeft} day{nameDaysLeft === 1 ? '' : 's'}.
              </p>
            )}
          </div>

          <div>
            <label className="block text-sm font-semibold mb-1">
              Profile link <span className="font-normal text-merqt-text-muted">(optional)</span>
            </label>
            <input
              className="w-full border border-merqt-border rounded px-3 py-2 text-sm outline-none focus:border-merqt-indigo disabled:bg-merqt-bg disabled:text-merqt-text-muted"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="e.g. zek"
              disabled={slugDaysLeft > 0}
            />
            {slug.trim() && (
              <p className="text-xs text-merqt-text-muted mt-1">Your link: merqt.com/u/{makeSlug(slug)}</p>
            )}
            {slugDaysLeft > 0 && (
              <p className="text-xs text-merqt-text-muted mt-1">
                You can change your profile link again in {slugDaysLeft} day{slugDaysLeft === 1 ? '' : 's'}.
              </p>
            )}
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
              placeholder="A little about you..."
            />
          </div>

          <div>
            <label className="block text-sm font-semibold mb-1">
              Where are you based? <span className="font-normal text-merqt-text-muted">(shown on your profile)</span>
            </label>
            <PlaceFields country={country} state={state} area={area} onChange={(p) => { setCountry(p.country); setState(p.state); setArea(p.area) }} />
          </div>

          <div>
            <label className="block text-sm font-semibold mb-1">
              Headline <span className="font-normal text-merqt-text-muted">(optional)</span>
            </label>
            <input
              className="w-full border border-merqt-border rounded px-3 py-2 text-sm outline-none focus:border-merqt-indigo"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="e.g. Founder of Zara Fabrics"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold mb-1">
              Skills / specialties <span className="font-normal text-merqt-text-muted">(comma separated)</span>
            </label>
            <input
              className="w-full border border-merqt-border rounded px-3 py-2 text-sm outline-none focus:border-merqt-indigo"
              value={skillsInput}
              onChange={(e) => setSkillsInput(e.target.value)}
              placeholder="e.g. residential wiring, panel upgrades, emergency callouts"
            />
          </div>

          <div className="flex gap-3">
            <div className="flex-1">
              <label className="block text-sm font-semibold mb-1">
                Years experience <span className="font-normal text-merqt-text-muted">(optional)</span>
              </label>
              <input
                type="number"
                className="w-full border border-merqt-border rounded px-3 py-2 text-sm outline-none focus:border-merqt-indigo"
                value={yearsExperience}
                onChange={(e) => setYearsExperience(e.target.value)}
                placeholder="12"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold mb-1">
              Certifications <span className="font-normal text-merqt-text-muted">(comma separated, optional)</span>
            </label>
            <input
              className="w-full border border-merqt-border rounded px-3 py-2 text-sm outline-none focus:border-merqt-indigo"
              value={certificationsInput}
              onChange={(e) => setCertificationsInput(e.target.value)}
              placeholder="e.g. Licensed Electrician, OSHA Certified"
            />
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={networkVisible}
              onChange={(e) => setNetworkVisible(e.target.checked)}
            />
            Show my followers and following on my public profile
          </label>

          {error && <p className="text-sm text-merqt-ochre-dark">{error}</p>}
          {saved && !error && <p className="text-sm text-merqt-success-dark">Saved.</p>}

          <div className="flex gap-2">
            <Button variant="ghost" className="flex-1" onClick={() => router.back()}>Back</Button>
            <Button variant="primary" className="flex-1" disabled={saving || !name.trim()} onClick={handleSave}>
              {saving ? 'Saving...' : 'Save'}
            </Button>
          </div>
        </Card>

        <Link href="/settings/account" className="block mt-4 text-[13px] font-semibold text-merqt-indigo">
          Manage email, password &amp; account security →
        </Link>
      </div>
    </div>
  )
}
