'use client'

import { AuthenticateWithRedirectCallback } from '@clerk/nextjs'
import { afterSignIn, afterSignUp, returnPath, withReturn } from '@/lib/returnTo'

export default function SSOCallbackPage() {
  const returnTo = returnPath()
  return (
    <div className="min-h-screen bg-merqt-bg flex items-center justify-center">
      <p className="text-sm text-merqt-text-muted">Signing you in...</p>
      <AuthenticateWithRedirectCallback
        signInUrl={withReturn('/login', returnTo)}
        signUpUrl={withReturn('/register', returnTo)}
        signInForceRedirectUrl={afterSignIn(returnTo)}
        signUpForceRedirectUrl={afterSignUp(returnTo)}
      />
    </div>
  )
}
