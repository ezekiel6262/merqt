// Keeps a half-written request while someone signs in. It lives in this tab
// only, and goes once the request is posted or they sign out.
const KEY = 'merqt_request_draft'

export type RequestDraft = {
  description: string
  category: string
  location: string
  country: string
  budget: string
  image: string | null
  urgency: 'urgent' | 'this_week' | 'flexible'
}

export const EMPTY_REQUEST: RequestDraft = {
  description: '', category: '', location: '', country: '', budget: '', image: null, urgency: 'flexible',
}

export function loadRequestDraft(): RequestDraft | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    return raw ? { ...EMPTY_REQUEST, ...JSON.parse(raw) } : null
  } catch {
    return null
  }
}

export function saveRequestDraft(draft: RequestDraft) {
  try {
    const empty = !draft.description && !draft.category && !draft.location && !draft.budget && !draft.image
    if (empty) sessionStorage.removeItem(KEY)
    else sessionStorage.setItem(KEY, JSON.stringify(draft))
  } catch {
    // storage unavailable - the form still works, it just won't be remembered
  }
}
