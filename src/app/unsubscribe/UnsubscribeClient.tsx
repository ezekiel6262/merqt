'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { TOPIC_LABELS, type EmailTopic } from '@/lib/emailAlerts'

export function UnsubscribeClient({ token, topic }: { token: string; topic: EmailTopic | null }) {
  const [state, setState] = useState<'ask' | 'saving' | 'done'>('ask')
  const [error, setError] = useState(token && topic ? '' : 'This link is not valid')
  const name = topic ? TOPIC_LABELS[topic].title.toLowerCase() : ''

  async function turnOff() {
    setState('saving')
    setError('')
    try {
      const res = await fetch(`/api/emails/unsubscribe?t=${encodeURIComponent(token)}&topic=${topic}`, { method: 'POST' })
      if (!res.ok) throw new Error((await res.json()).error)
      setState('done')
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Something went wrong. Try again.')
      setState('ask')
    }
  }

  return (
    <div className="min-h-screen bg-merqt-bg flex items-center justify-center px-4">
      <Card className="p-6 max-w-sm w-full text-center">
        <h1 className="font-serif text-xl font-bold mb-2">
          {state === 'done' ? 'Done' : topic ? `Turn off ${name} emails?` : 'Email alerts'}
        </h1>
        {topic && (
          <p className="text-sm text-merqt-text-muted mb-4">
            {state === 'done' ? `You won’t get emails about ${name} any more.` : 'You’ll still see them when you open Merqt.'}
          </p>
        )}
        {error && <p className="text-sm text-merqt-ochre-dark mb-4">{error}</p>}
        {state !== 'done' && topic && token && (
          <Button variant="primary" className="w-full mb-3" disabled={state === 'saving'} onClick={turnOff}>
            {state === 'saving' ? 'Turning off...' : 'Turn off'}
          </Button>
        )}
        <Link href="/settings/notifications" className="text-[13px] font-semibold text-merqt-indigo">Choose which emails you get</Link>
      </Card>
    </div>
  )
}
