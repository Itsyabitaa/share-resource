import type { NextApiRequest, NextApiResponse } from 'next'
import { auth } from '../../../lib/auth'
import { rateLimit } from '../../../lib/rateLimit'
import { inviteToShare } from '../../../lib/shareInvites'
import {
  claimVerifiedInvites,
  listIncomingShares,
  listOutgoingShares,
} from '../../../lib/workspaceShares'

/**
 * GET  /api/shares            -> { outgoing, incoming }
 * POST /api/shares { email, folderId? }
 *      folderId omitted / null -> share the whole workspace
 *      folderId set            -> share that folder and every subfolder inside it
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await auth.api.getSession({ headers: req.headers as any })
  const user = session?.user
  if (!user?.id) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  if (req.method === 'GET') {
    try {
      await claimVerifiedInvites(user.id).catch((error) => {
        console.error('Claiming verified invites failed:', error)
      })
      const [outgoing, incoming] = await Promise.all([
        listOutgoingShares(user.id),
        listIncomingShares(user.id),
      ])
      return res.status(200).json({ outgoing, incoming })
    } catch (error) {
      console.error('Error listing shares:', error)
      return res.status(500).json({ error: 'Failed to load shares' })
    }
  }

  if (req.method === 'POST') {
    const limit = rateLimit(`shares:${user.id}`, 30, 60 * 60 * 1000)
    if (!limit.ok) {
      return res.status(429).json({ error: 'Too many invitations. Try again later.' })
    }

    try {
      const result = await inviteToShare({
        ownerId: user.id,
        email: req.body?.email,
        folderId: req.body?.folderId,
      })
      if ('error' in result) {
        return res.status(result.status).json({ error: result.error })
      }
      const { share, created, emailSent, inviteUrl } = result
      return res.status(created ? 201 : 200).json({ share, created, emailSent, inviteUrl })
    } catch (error) {
      console.error('Error creating share:', error)
      return res.status(500).json({ error: 'Failed to share' })
    }
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
