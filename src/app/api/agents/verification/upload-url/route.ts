import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { IDENTITY_BUCKET, IDENTITY_FILE_TYPES } from '@/lib/identityDocuments'

// Hands the owner a one-time link to upload straight into the private bucket.
// Going direct keeps large phone photos clear of the server's request limit;
// the bucket itself enforces file size and type.
export async function POST(req: Request) {
  const { userId } = auth()
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { sellerId, contentType } = await req.json()
  if (!sellerId) return NextResponse.json({ error: 'sellerId is required' }, { status: 400 })
  const extension = Object.hasOwn(IDENTITY_FILE_TYPES, contentType) ? IDENTITY_FILE_TYPES[contentType] : null
  if (!extension) {
    return NextResponse.json({ error: 'Upload a JPG, PNG, WebP or PDF file' }, { status: 400 })
  }

  const admin = createAdminClient()
  const { data: userRow } = await admin.from('users').select('id').eq('clerk_id', userId).single()
  if (!userRow) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const { data: seller } = await admin
    .from('sellers').select('id, verified').eq('id', sellerId).eq('user_id', userRow.id).single()
  if (!seller) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (seller.verified) return NextResponse.json({ error: 'This business is already verified' }, { status: 400 })

  const path = `${seller.id}/${crypto.randomUUID()}.${extension}`
  const { data, error } = await admin.storage.from(IDENTITY_BUCKET).createSignedUploadUrl(path)
  if (error || !data) {
    console.error('Could not create identity upload link:', error)
    return NextResponse.json({ error: 'Could not start the upload. Please try again.' }, { status: 500 })
  }

  return NextResponse.json({ path, uploadUrl: data.signedUrl })
}
