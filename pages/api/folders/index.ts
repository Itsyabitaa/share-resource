import type { NextApiRequest, NextApiResponse } from 'next'
import {
  countFoldersByUser,
  createFolder,
  ensureFolderParentColumn,
  getFoldersByUser,
  getUserPlan,
  resolveOwnedFolderId,
} from '../../../lib/dbSchema'
import { auth } from '../../../lib/auth'
import { canCreateFolder, folderLimitMessage } from '../../../lib/planLimits'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await auth.api.getSession({
    headers: req.headers as any
  })
  const userId = session?.user?.id

  if (!userId) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  if (req.method === 'GET') {
    try {
      const folders = await getFoldersByUser(userId)
      return res.status(200).json({ folders })
    } catch (error) {
      console.error('Error fetching folders:', error)
      return res.status(500).json({ error: 'Failed to fetch folders' })
    }
  }

  if (req.method === 'POST') {
    try {
      const { name, parentId } = req.body
      if (!name || typeof name !== 'string' || !name.trim()) {
        return res.status(400).json({ error: 'Folder name is required' })
      }

      // Optional: create the folder inside another folder.
      let parent: string | null = null
      if (parentId) {
        await ensureFolderParentColumn()
        const owned = await resolveOwnedFolderId(parentId, userId)
        if (!owned) {
          return res.status(404).json({ error: 'Parent folder not found' })
        }
        parent = owned
      }

      const [plan, foldersUsed] = await Promise.all([
        getUserPlan(userId),
        countFoldersByUser(userId),
      ])

      if (!canCreateFolder(plan, foldersUsed)) {
        return res.status(403).json({ error: folderLimitMessage(plan) })
      }

      const folder = await createFolder(name.trim(), userId, parent)
      return res.status(201).json({ folder })
    } catch (error) {
      console.error('Error creating folder:', error)
      return res.status(500).json({ error: 'Failed to create folder' })
    }
  }

  return res.status(405).end()
}
