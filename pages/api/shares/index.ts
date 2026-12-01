import type { NextApiRequest, NextApiResponse } from 'next'
import { auth } from '../../../lib/auth'
import { getUserByEmail, resolveOwnedFolderId } from '../../../lib/dbSchema'
import { rateLimit } from '../../../lib/rateLimit'
import { sendWorkspaceShareEmail } from '../../../lib/email'
import { publicSiteOrigin } from '../../../lib/shareMarkdown'
import {
  createShare,
  listIncomingShares,
  listOutgoingShares,
  normalizeEmail,
} from '../../../lib/workspaceShares'

/**
 * GET  /api/shares            -> { outgoing, incoming }
 * POST /api/shares { email, folderId? }
 *      folderId omitted / null -> share the whole workspace
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await auth.api.getSession({ headers: req.headers as any })
  const user = session?.user
  if (!user?.id) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  if (req.method === 'GET') {
    try {
      const [outgoing, incoming] = await Promise.all([
        listOutgoingShares(user.id),
        user.email ? listIncomingShares(user.email) : Promise.resolve([]),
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

    const email = normalizeEmail(req.body?.email)
    if (!email) {
      return res.status(400).json({ error: 'Enter a valid email address' })
    }
    if (user.email && email === user.email.trim().toLowerCase()) {
      return res.status(400).json({ error: "You can't share with yourself" })
    }

    const rawFolderId = req.body?.folderId
    let folderId: string | null = null
    if (rawFolderId !== undefined && rawFolderId !== null && rawFolderId !== '') {
      const owned = await resolveOwnedFolderId(rawFolderId, user.id)
      if (!owned) {
        return res.status(404).json({ error: 'Folder not found' })
      }
      folderId = owned
    }

    try {
      const { share, created } = await createShare({
        ownerId: user.id,
        folderId,
        recipientEmail: email,
      })

      let emailSent = false
      if (created) {
        const recipient = await getUserByEmail(email).catch(() => undefined)
        const result = await sendWorkspaceShareEmail({
          to: email,
          ownerName: user.name?.trim() || user.email || 'An md-nest user',
          scopeLabel: share.folder_name ? `the folder "${share.folder_name}"` : 'their workspace',
          url: `${publicSiteOrigin()}/shared/${share.id}`,
          isRegistered: !!recipient,
        }).catch((error) => {
          console.error('Share email failed:', error)
          return { ok: false as const }
        })
        emailSent = result.ok
      }

      return res.status(created ? 201 : 200).json({ share, created, emailSent })
    } catch (error) {
      console.error('Error creating share:', error)
      return res.status(500).json({ error: 'Failed to share' })
    }
  }

  return res.status(405).json({ error: 'Method not allowed' })
}
