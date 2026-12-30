import { NextResponse } from 'next/server'
import { auth } from '@clerk/nextjs/server'
import { GoogleGenAI, Type } from '@google/genai'
import { logAgentAction } from '@/lib/agents/logAgentAction'
import { createAdminClient } from '@/lib/supabase/admin'
import { IDENTITY_BUCKET, isOwnIdentityPath } from '@/lib/identityDocuments'

export async function POST(req: Request) {
  const { userId } = auth()
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { documentPath, sellerId } = await req.json()
  if (!sellerId) return NextResponse.json({ error: 'sellerId is required' }, { status: 400 })

  const admin = createAdminClient()
  const { data: userRow } = await admin.from('users').select('id').eq('clerk_id', userId).single()
  if (!userRow) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const { data: sellerRow } = await admin
    .from('sellers').select('id, business_name, verified').eq('id', sellerId).eq('user_id', userRow.id).single()
  if (!sellerRow) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (sellerRow.verified) return NextResponse.json({ error: 'This business is already verified' }, { status: 400 })
  if (!isOwnIdentityPath(documentPath, sellerRow.id)) {
    return NextResponse.json({ error: 'That document could not be found' }, { status: 400 })
  }

  const { data: file, error: downloadError } = await admin.storage.from(IDENTITY_BUCKET).download(documentPath)
  if (downloadError || !file) {
    return NextResponse.json({ error: 'That document could not be found. Please upload it again.' }, { status: 400 })
  }

  // This is NOT a legal identity check - it cannot confirm the document is
  // authentic or belongs to this seller. It only filters out obviously
  // invalid submissions before a human reviews the rest. It can reject;
  // it can never approve - sellers.verified only changes via a human
  // admin decision in /admin/verifications.
  let status: 'pending' | 'rejected' = 'pending'
  let reason = ''

  try {
    const documentPart = {
      inlineData: { mimeType: file.type, data: Buffer.from(await file.arrayBuffer()).toString('base64') },
    }

    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! })
    const prompt = `You are a pre-screening assistant for Merqt, a trade marketplace in Nigeria. A seller ("${sellerRow.business_name}") has uploaded a document for identity verification.

You CANNOT confirm this document is authentic or that it belongs to this person - that requires a human reviewer. Your ONLY job is to catch obviously invalid submissions before a human looks at the rest.

Look at the attached image and decide:
- looksLikeValidDocument: true if the image plausibly shows a government-issued ID (national ID, driver's license, passport, voter's card) or a business registration/CAC certificate. false if it is blank, an unrelated photo (e.g. a product photo, a selfie with no visible document, a meme, a screenshot of something else entirely).
- reason: one short sentence. If false, explain what's wrong so the seller knows what to resubmit. If true, just note what type of document it appears to be.

Never claim to verify the person's actual identity or the document's authenticity - only whether the right TYPE of document was submitted.`

    const result = await ai.models.generateContent({
      model: 'gemini-flash-latest',
      contents: [{ role: 'user', parts: [{ text: prompt }, documentPart] }],
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            looksLikeValidDocument: { type: Type.BOOLEAN },
            reason: { type: Type.STRING },
          },
          required: ['looksLikeValidDocument', 'reason'],
        },
      },
    })

    const raw = JSON.parse(result.text ?? '{}')
    if (raw.looksLikeValidDocument === false) {
      status = 'rejected'
      reason = typeof raw.reason === 'string' ? raw.reason : 'This does not look like a valid ID or business document.'
    } else {
      status = 'pending'
      reason = ''
    }
  } catch (err) {
    // Fail toward "pending", not "rejected" - a technical hiccup on our side
    // shouldn't punish a seller who submitted a legitimate document. It also
    // never fails toward auto-approval either way.
    console.error('Identity pre-check failed, leaving pending for manual review:', err)
  }

  const { data: previous } = await admin
    .from('seller_identity_documents').select('storage_path').eq('seller_id', sellerRow.id).maybeSingle()

  const { error: documentError } = await admin.from('seller_identity_documents').upsert({
    seller_id: sellerRow.id,
    storage_path: documentPath,
    rejection_reason: reason || null,
    uploaded_at: new Date().toISOString(),
  })
  const { error: statusError } = documentError
    ? { error: documentError }
    : await admin.from('sellers').update({ identity_status: status }).eq('id', sellerRow.id)
  if (statusError) {
    console.error('Could not save identity submission:', statusError)
    return NextResponse.json({ error: 'Could not save your document. Please try again.' }, { status: 500 })
  }

  // Don't hold on to an ID that has been replaced.
  if (previous?.storage_path && previous.storage_path !== documentPath) {
    const { error: removeError } = await admin.storage.from(IDENTITY_BUCKET).remove([previous.storage_path])
    if (removeError) console.error('Could not remove replaced identity document:', removeError)
  }

  await logAgentAction({
    agentName: 'identity_verification_agent',
    entityType: 'clerk_user',
    entityId: userId,
    actionType: 'document_precheck',
    input: { sellerId: sellerRow.id },
    output: { status, reason },
    confidence: null,
  })

  return NextResponse.json({ status, reason })
}
