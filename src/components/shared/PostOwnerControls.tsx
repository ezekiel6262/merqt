'use client'
/* eslint-disable @typescript-eslint/no-explicit-any */

import { useState } from 'react'
import { useSupabaseClient } from '@/lib/supabase/client'

const EDIT_WINDOW_MS = 20 * 60 * 1000

export function PostOwnerControls({
  post,
  isOwnPost,
  onChanged,
}: {
  post: any
  isOwnPost: boolean
  onChanged: () => void
}) {
  const supabase = useSupabaseClient()
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(post.text ?? '')
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState('')

  const withinEditWindow = Date.now() - new Date(post.created_at).getTime() < EDIT_WINDOW_MS

  if (!isOwnPost || !withinEditWindow) return null

  async function saveEdit() {
    if (text.trim().length === 0) return
    setSaving(true)
    setError('')
    try {
      const { error: updateErr } = await supabase
        .from('posts')
        .update({ text: text.trim(), edited_at: new Date().toISOString() })
        .eq('id', post.id)
      if (updateErr) throw updateErr
      setEditing(false)
      onChanged()
    } catch (err: any) {
      setError(err.message ?? 'Something went wrong')
    } finally {
      setSaving(false)
    }
  }

  async function deletePost() {
    if (!confirm('Delete this post?')) return
    setDeleting(true)
    try {
      await supabase.from('posts').delete().eq('id', post.id)
      onChanged()
    } finally {
      setDeleting(false)
    }
  }

  if (editing) {
    return (
      <div className="mt-2 space-y-2">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="w-full min-h-[64px] border border-merqt-border rounded px-3 py-2 text-sm outline-none focus:border-merqt-indigo resize-none"
        />
        {error && <p className="text-xs text-merqt-ochre-dark">{error}</p>}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => { setEditing(false); setText(post.text ?? ''); setError('') }}
            className="text-xs font-semibold text-merqt-text-muted"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={saveEdit}
            disabled={saving || text.trim().length === 0}
            className="text-xs font-semibold text-merqt-indigo disabled:text-merqt-text-muted"
          >
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex items-center gap-3 mt-1">
      <button type="button" onClick={() => setEditing(true)} className="text-xs font-semibold text-merqt-text-muted">
        Edit
      </button>
      <button type="button" onClick={deletePost} disabled={deleting} className="text-xs font-semibold text-merqt-text-muted">
        {deleting ? 'Deleting...' : 'Delete'}
      </button>
    </div>
  )
}
