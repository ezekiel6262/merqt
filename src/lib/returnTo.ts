// Remembers where someone was when they were asked to sign in. The address
// travels as ?redirect_url=, the same name Clerk uses for protected pages.
const PARAM = 'redirect_url'

// Only ever a page on this site: links to the sign-in page can be made by
// anyone, and must not be able to send people somewhere else afterwards.
export function safeReturnPath(raw: string | null, origin: string): string | null {
  if (!raw || raw.length > 2000) return null
  let url: URL
  try {
    url = new URL(raw, origin)
  } catch {
    return null
  }
  if (url.origin !== origin || url.pathname.startsWith('//')) return null
  if (/^\/(login|register|sso-callback|api)(\/|$)/.test(url.pathname)) return null
  if (url.searchParams.has('_rsc')) url.searchParams.delete('_rsc')
  return url.pathname + url.search + url.hash
}

// The page waiting for them, read from the current address.
export function returnPath(): string | null {
  if (typeof window === 'undefined') return null
  return safeReturnPath(new URLSearchParams(window.location.search).get(PARAM), window.location.origin)
}

export function withReturn(page: string, path: string | null): string {
  return path ? `${page}?${PARAM}=${encodeURIComponent(path)}` : page
}

// Sign in, then come back to the page being looked at now.
export function signInUrl(): string {
  const { href, origin } = window.location
  return withReturn('/login', safeReturnPath(href, origin) ?? returnPath())
}

export function afterSignIn(path: string | null): string {
  return path ?? '/discover'
}

// New people are offered a business profile first, unless they were in the
// middle of dealing with a particular business, person or request.
export function afterSignUp(path: string | null): string {
  if (path && /^\/(order|request|requests|u|onboarding|(@|%40)[^/?#]+)([/?#]|$)/.test(path)) return path
  return withReturn('/onboarding', path)
}
