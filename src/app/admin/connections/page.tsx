import { notFound } from 'next/navigation'
import { currentUserIsAdmin } from '@/lib/admin'
import { KIND_LABEL, PostKind } from '@/lib/businessPosts'
import { createAdminClient } from '@/lib/supabase/admin'
import { ProjectsQueueClient } from '../projects/ProjectsQueueClient'

export const dynamic = 'force-dynamic'

export default async function AdminConnectionsPage() {
  if (!(await currentUserIsAdmin())) notFound()

  const { data: flagged } = await createAdminClient()
    .from('business_posts')
    .select('id, kind, item, quantity, details, moderation_reason, seller:sellers(business_name)')
    .eq('moderation_status', 'flagged')
    .order('created_at', { ascending: true })

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const items = (flagged ?? []).map((p: any) => ({
    id: p.id,
    title: `${KIND_LABEL[p.kind as PostKind]}: ${p.item}`,
    description: [p.quantity, p.details].filter(Boolean).join(' - '),
    moderation_reason: p.moderation_reason,
    owner: { name: p.seller?.business_name },
  }))

  return (
    <ProjectsQueueClient
      initialProjects={items}
      endpoint="/api/admin/connections"
      heading="Flagged business posts"
      intro="Offers and needs the AI safety check flagged or could not check, waiting on a human decision."
    />
  )
}
