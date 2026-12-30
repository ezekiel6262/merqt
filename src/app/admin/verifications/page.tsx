import { notFound } from 'next/navigation'
import { currentUserIsAdmin } from '@/lib/admin'
import { createAdminClient } from '@/lib/supabase/admin'
import { VerificationQueueClient } from './VerificationQueueClient'

export const dynamic = 'force-dynamic'

export default async function AdminVerificationsPage() {
  // The layout checks this too, but layouts don't reliably guard page data.
  if (!(await currentUserIsAdmin())) notFound()

  const admin = createAdminClient()
  const { data: pending } = await admin
    .from('sellers')
    .select('id, business_name, slug, category, trade, city, created_at, document:seller_identity_documents(storage_path)')
    .eq('identity_status', 'pending')
    .order('created_at', { ascending: true })

  const submissions = (pending ?? []).map(({ document, ...seller }) => {
    // One-to-one, but the untyped client can't tell and types it as a list.
    const doc = document as unknown as { storage_path: string | null } | null
    return { ...seller, hasDocument: !!doc?.storage_path, isPdf: !!doc?.storage_path?.endsWith('.pdf') }
  })

  return <VerificationQueueClient initialSubmissions={submissions} />
}
