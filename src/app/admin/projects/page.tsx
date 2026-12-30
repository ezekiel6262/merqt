import { notFound } from 'next/navigation'
import { currentUserIsAdmin } from '@/lib/admin'
import { createAdminClient } from '@/lib/supabase/admin'
import { ProjectsQueueClient } from './ProjectsQueueClient'

export const dynamic = 'force-dynamic'

export default async function AdminProjectsPage() {
  // The layout checks this too, but layouts don't reliably guard page data.
  if (!(await currentUserIsAdmin())) notFound()

  const admin = createAdminClient()
  const { data: flagged } = await admin
    .from('projects')
    .select('id, title, description, photos, moderation_reason, created_at, owner:users!user_id(name)')
    .eq('moderation_status', 'flagged')
    .order('created_at', { ascending: true })

  return <ProjectsQueueClient initialProjects={flagged ?? []} />
}
