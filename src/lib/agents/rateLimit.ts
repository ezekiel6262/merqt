import { createAdminClient } from '@/lib/supabase/admin'

const WINDOW_MS = 10 * 60 * 1000
const MAX_REQUESTS = 20

// Fixed-window, best-effort - not atomic, so a burst can occasionally slip a
// couple requests past the limit. That's fine here: this exists to blunt
// abuse of a public Gemini-backed route, not to give a hard guarantee.
export async function checkRateLimit(key: string): Promise<boolean> {
  const admin = createAdminClient()
  try {
    const { data } = await admin.from('agent_rate_limits').select('window_start, count').eq('key', key).single()
    const now = new Date()

    if (!data || now.getTime() - new Date(data.window_start).getTime() > WINDOW_MS) {
      await admin.from('agent_rate_limits').upsert({ key, window_start: now.toISOString(), count: 1 })
      return true
    }

    if (data.count >= MAX_REQUESTS) return false

    await admin.from('agent_rate_limits').update({ count: data.count + 1 }).eq('key', key)
    return true
  } catch (err) {
    // Fail open - a limiter bug must never take down real search traffic.
    console.error('Rate limit check failed, allowing request:', err)
    return true
  }
}
