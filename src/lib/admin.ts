import { auth } from '@clerk/nextjs/server'
import { verifiedEmail } from '@/lib/verifiedEmail'

// Single-admin gate for the review queues. Not a full roles system - just
// enough to keep /admin and its actions restricted to the one person
// reviewing submissions for now.
const ADMIN_EMAILS = ['orimogunjeolarenwaju@gmail.com']

export async function currentUserIsAdmin(): Promise<boolean> {
  const { userId } = auth()
  if (!userId) return false
  try {
    const email = await verifiedEmail(userId)
    return !!email && ADMIN_EMAILS.includes(email.toLowerCase())
  } catch {
    return false
  }
}
