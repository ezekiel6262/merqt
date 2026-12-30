import { NextResponse } from 'next/server'
import { currentUserIsAdmin } from '@/lib/admin'
import { createAdminClient } from '@/lib/supabase/admin'
import { IDENTITY_BUCKET } from '@/lib/identityDocuments'

const LINK_LIFETIME_SECONDS = 60

export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: { sellerId: string } }) {
  if (!(await currentUserIsAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const admin = createAdminClient()
  const { data: doc } = await admin
    .from('seller_identity_documents').select('storage_path').eq('seller_id', params.sellerId).maybeSingle()
  if (!doc?.storage_path) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const { data, error } = await admin.storage
    .from(IDENTITY_BUCKET).createSignedUrl(doc.storage_path, LINK_LIFETIME_SECONDS)
  if (error || !data) return NextResponse.json({ error: 'Could not open the document' }, { status: 500 })

  const response = NextResponse.redirect(data.signedUrl)
  response.headers.set('Cache-Control', 'no-store')
  response.headers.set('Referrer-Policy', 'no-referrer')
  return response
}
