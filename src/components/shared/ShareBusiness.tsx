'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { businessUrl, shareMessage, whatsappShareUrl } from '@/lib/share'

type Props = {
  business: Parameters<typeof shareMessage>[0]
  isOwner: boolean
}

export function ShareBusiness({ business, isOwner }: Props) {
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null)

  async function copy() {
    try {
      await navigator.clipboard.writeText(businessUrl(business.slug))
      setCopied('yes')
      setTimeout(() => setCopied(null), 2000)
    } catch {
      setCopied('failed')
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <a
        href={whatsappShareUrl(shareMessage(business, isOwner))}
        target="_blank"
        rel="noopener noreferrer"
        className={`inline-flex items-center gap-2 rounded font-semibold whitespace-nowrap px-4 py-2 text-[13px] border ${
          isOwner ? 'bg-merqt-success-dark text-merqt-surface border-transparent' : 'text-merqt-success-dark border-merqt-border'
        }`}
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 21l1.7-5A8.5 8.5 0 1 1 8 19.4z" />
        </svg>
        Share on WhatsApp
      </a>
      <Button variant="ghost" onClick={copy}>{copied === 'yes' ? 'Link copied' : 'Copy link'}</Button>
      {copied === 'failed' && <span className="text-xs text-merqt-text-muted break-all">{businessUrl(business.slug)}</span>}
    </div>
  )
}
