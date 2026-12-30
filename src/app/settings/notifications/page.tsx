'use client'

import { useEffect, useState } from 'react'
import { useUser } from '@clerk/nextjs'
import { useSupabaseClient } from '@/lib/supabase/client'
import { ensureUserRow } from '@/lib/ensureUser'
import { Card } from '@/components/ui/Card'
import { EMAIL_TOPICS, TOPIC_LABELS, type EmailTopic } from '@/lib/emailAlerts'

type Preferences = Record<EmailTopic, boolean>

export default function NotificationSettingsPage() {
  const { user } = useUser()
  const supabase = useSupabaseClient()
  const [userId, setUserId] = useState<string | null>(null)
  const [prefs, setPrefs] = useState<Preferences | null>(null)
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState('')

  useEffect(() => {
    async function load() {
      if (!user) return
      try {
        const id = await ensureUserRow(supabase, user)
        const { data, error } = await supabase
          .from('email_preferences').select('messages, orders, matches').eq('user_id', id).maybeSingle()
        if (error) throw error
        setUserId(id)
        setPrefs(data ?? { messages: true, orders: true, matches: true })
      } catch {
        setStatus('Could not load your settings. Refresh to try again.')
      }
    }
    load()
  }, [user])

  async function toggle(topic: EmailTopic) {
    if (!prefs || !userId || saving) return
    const next = { ...prefs, [topic]: !prefs[topic] }
    setPrefs(next)
    setSaving(true)
    setStatus('')
    const { error } = await supabase.from('email_preferences').upsert({ user_id: userId, ...next }, { onConflict: 'user_id' })
    if (error) setPrefs(prefs)
    setStatus(error ? 'Could not save. Try again.' : 'Saved.')
    setSaving(false)
  }

  return (
    <div className="min-h-screen bg-merqt-bg py-8 px-5">
      <div className="max-w-lg mx-auto">
        <h1 className="font-serif text-2xl font-bold mb-1">Email alerts</h1>
        <p className="text-sm text-merqt-text-muted mb-5">
          We’ll email {user?.primaryEmailAddress?.emailAddress ?? 'you'} so you don’t miss anything while you’re away.
        </p>
        <Card>
          {EMAIL_TOPICS.map((topic, i) => (
            <label key={topic} className={`flex items-start gap-3 p-4 cursor-pointer ${i ? 'border-t border-merqt-border' : ''}`}>
              <input
                type="checkbox"
                className="mt-1"
                checked={prefs?.[topic] ?? false}
                disabled={!prefs || saving}
                onChange={() => toggle(topic)}
              />
              <span>
                <span className="block text-sm font-semibold">{TOPIC_LABELS[topic].title}</span>
                <span className="block text-[13px] text-merqt-text-muted">{TOPIC_LABELS[topic].hint}</span>
              </span>
            </label>
          ))}
        </Card>
        <p role="status" className="text-sm text-merqt-text-muted mt-3 min-h-5">{status}</p>
      </div>
    </div>
  )
}
