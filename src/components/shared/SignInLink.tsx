'use client'

import { ReactNode, useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { signInUrl } from '@/lib/returnTo'

export function SignInLink({ className, children }: { className?: string; children: ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const [href, setHref] = useState('/login')
  useEffect(() => setHref(signInUrl()), [pathname])

  return (
    <Link
      href={href}
      className={className}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return
        // Search and filters can change without the page changing.
        e.preventDefault()
        router.push(signInUrl())
      }}
    >
      {children}
    </Link>
  )
}
