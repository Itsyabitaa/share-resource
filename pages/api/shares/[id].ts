import type { NextApiRequest, NextApiResponse } from 'next'
import { auth } from '../../../lib/auth'
import {
  claimShareWithToken,
  deleteShare,
  getShareById,
  getSharedContents,
} from '../../../lib/workspaceShares'

/**
 * GET    /api/shares/:id[?invite=token] -> share info + read-only contents
 *        (owner, bound recipient, or invitee accepting with the emailed token)
 * DELETE /api/shares/:id -> owner revokes, or recipient removes it from their list
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await auth.api.getSession({ headers: req.headers as any })
  const user = session?.user
  if (!user?.id) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  const { id } = req.query
  if (!id || typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) {
    return res.status(400).json({ error: 'Invalid share ID' })
  }

  let share = await getShareById(id).catch(() => undefined)
  const invite = typeof req.query.invite === 'string' ? req.query.invite : ''

  if (share && !share.recipient_user_id && invite && user.email && share.owner_id !== user.id) {
    const claimed = await claimShareWithToken({
      shareId: share.id,
      token: invite,
      userId: user.id,
      userEmail: user.email,
    }).catch(() => false)
    if (claimed) share = await getShareById(id).catch(() => undefined)
  }

  const isOwner = !!share && share.owner_id === user.id
  const isRecipient = !!share && share.recipient_user_id === user.id

  if (!share || (!isOwner && !isRecipient)) {
    return res.status(404).json({ error: 'Share not found' })
  }

  if (req.method === 'GET') {
    try {
      const contents = await getSharedContents(share)
      return res.status(200).json({
        share: {
          id: share.id,
          owner_name: share.owner_name,
          owner_email: share.owner_email,
          folder_id: share.folder_id,
          folder_name: share.folder_name,
          created_at: share.created_at,
          scope: share.folder_id ? 'folder' : 'workspace',
        },
        isOwner,
        ...contents,
      })
    } catch (error) {
      console.error('Error loading shared contents:', error)
      return res.status(500).json({ error: 'Failed to load shared documents' })
    }
  }

  if (req.method === 'DELETE') {
    try {
      await deleteShare(share.id)
      return res.status(200).json({ success: true })
    } catch (error) {
      console.error('Error deleting share:', error)
      return res.status(500).json({ error: 'Failed to remove share' })
    }
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
