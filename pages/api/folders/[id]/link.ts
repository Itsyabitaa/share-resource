import type { NextApiRequest, NextApiResponse } from 'next'
import { auth } from '../../../../lib/auth'
import { folderLinkUrl, manageFolderLink, type FolderLinkAction } from '../../../../lib/folderLinks'

/**
 * Owner-only management of a folder's "anyone with the link" sharing.
 * GET  /api/folders/:id/link                  -> { enabled, url }
 * POST /api/folders/:id/link { action }       action: enable | disable | reset
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await auth.api.getSession({ headers: req.headers as any })
  const userId = session?.user?.id
  if (!userId) return res.status(401).json({ error: 'Unauthorized' })

  const { id } = req.query
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) {
    return res.status(400).json({ error: 'Invalid folder ID' })
  }

  let action: FolderLinkAction
  if (req.method === 'GET') {
    action = 'get'
  } else if (req.method === 'POST') {
    const requested = req.body?.action
    if (requested !== 'enable' && requested !== 'disable' && requested !== 'reset') {
      return res.status(400).json({ error: 'action must be enable, disable, or reset' })
    }
    action = requested
  } else {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const result = await manageFolderLink(id, userId, action)
    if (!result) return res.status(404).json({ error: 'Folder not found' })
    return res.status(200).json({
      enabled: !!result.token,
      token: result.token,
      url: result.token ? folderLinkUrl(result.token) : null,
    })
  } catch (error) {
    console.error('Folder link error:', error)
    return res.status(500).json({ error: 'Failed to update folder link' })
  }
}
