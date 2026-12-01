import { randomBytes } from 'crypto'
import sql from './neonClient'
import { ensureFolderParentColumn, getFileById, isFileExpired } from './dbSchema'
import { isFileRemoved } from './moderation'
import { publicSiteOrigin } from './shareMarkdown'
import { getSharedContents } from './workspaceShares'

/**
 * Folder links: "anyone with the link can view".
 *
 * A folder gets an unguessable share_token. Whoever has /f/<token> can read
 * the folder, every subfolder nested in it, and every document inside them,
 * including private ones. NULL token = link sharing is off. Resetting issues a
 * new token, which immediately breaks the old link.
 */

let columnReady: Promise<void> | null = null

export function ensureFolderLinkColumn() {
  if (!columnReady) {
    columnReady = (async () => {
      await ensureFolderParentColumn()
      await sql`ALTER TABLE folders ADD COLUMN IF NOT EXISTS share_token TEXT`
      await sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_folders_share_token ON folders(share_token) WHERE share_token IS NOT NULL`
    })().catch((error) => {
      columnReady = null
      throw error
    })
  }
  return columnReady
}

export function folderLinkUrl(token: string, origin = publicSiteOrigin()) {
  return `${origin}/f/${token}`
}

function newToken() {
  return randomBytes(18).toString('base64url')
}

export function isValidFolderToken(token: unknown): token is string {
  return typeof token === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(token)
}

export type FolderLinkAction = 'get' | 'enable' | 'disable' | 'reset'

/** Owner-only. Returns the current token (null = link off), or undefined if the folder isn't theirs. */
export async function manageFolderLink(
  folderId: string,
  userId: string,
  action: FolderLinkAction
): Promise<{ token: string | null; name: string } | undefined> {
  await ensureFolderLinkColumn()
  const rows = await sql`
    SELECT id, name, share_token FROM folders WHERE id = ${folderId} AND user_id = ${userId}
  `
  const folder = rows[0] as { id: string; name: string; share_token: string | null } | undefined
  if (!folder) return undefined

  if (action === 'get') return { token: folder.share_token, name: folder.name }
  if (action === 'enable' && folder.share_token) return { token: folder.share_token, name: folder.name }

  const token = action === 'disable' ? null : newToken()
  await sql`
    UPDATE folders SET share_token = ${token}, updated_at = NOW()
    WHERE id = ${folderId} AND user_id = ${userId}
  `
  return { token, name: folder.name }
}

export type LinkedFolder = {
  id: string
  name: string
  owner_id: string
  owner_name: string | null
}

export async function getFolderByToken(token: string): Promise<LinkedFolder | undefined> {
  if (!isValidFolderToken(token)) return undefined
  await ensureFolderLinkColumn()
  const rows = await sql`
    SELECT f.id, f.name, f.user_id AS owner_id, u.name AS owner_name
    FROM folders f
    JOIN "user" u ON u.id = f.user_id
    WHERE f.share_token = ${token}
  `
  return rows[0] as LinkedFolder | undefined
}

/** Folder tree + documents reachable through the link. */
export async function getLinkedFolderContents(folder: LinkedFolder) {
  return getSharedContents({ owner_id: folder.owner_id, folder_id: folder.id })
}

/**
 * One document through the link — only if it sits inside the linked folder
 * (or a subfolder), belongs to the folder owner, and is not expired/removed.
 */
export async function getLinkedDocument(
  folder: LinkedFolder,
  folderIds: Set<string>,
  fileId: string
) {
  if (!/^[0-9a-f-]{36}$/i.test(fileId)) return null
  const file = await getFileById(fileId)
  if (!file || !file.folder_id || !folderIds.has(file.folder_id)) return null
  if (String(file.user_id) !== String(folder.owner_id)) return null
  if (isFileExpired(file.expires_at) || isFileRemoved(file.moderation_status)) return null

  const response = await fetch(file.cloudinary_url)
  if (!response.ok) return null
  const content = await response.text()
  return {
    id: file.id,
    title: file.title,
    author: file.author ?? null,
    created_at: file.created_at,
    updated_at: file.updated_at,
    folder_id: file.folder_id,
    content,
  }
}
