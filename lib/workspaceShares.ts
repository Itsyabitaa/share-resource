import sql from './neonClient'
import { canAccessFile, isFileExpired, type FileRecord } from './dbSchema'
import { isFileRemoved } from './moderation'

/**
 * Workspace / folder sharing.
 *
 * A share grants one person (identified by email, so it also works for people
 * who sign up later) read-only access to either:
 *   - one folder of the owner (folder_id set), or
 *   - the owner's whole workspace (folder_id NULL) — every document they own.
 *
 * Recipients can open private documents covered by a share, but only the owner
 * can edit, move, or delete them.
 */

export type ShareScope = 'workspace' | 'folder'

export type WorkspaceShare = {
  id: string
  owner_id: string
  folder_id: string | null
  folder_name: string | null
  recipient_email: string
  recipient_name: string | null
  recipient_registered: boolean
  created_at: string
}

export type IncomingShare = {
  id: string
  owner_id: string
  owner_name: string | null
  owner_email: string
  folder_id: string | null
  folder_name: string | null
  created_at: string
}

export type SharedDoc = {
  id: string
  title: string
  author: string | null
  created_at: string
  updated_at: string
  folder_id: string | null
  is_public: boolean
}

let tableReady: Promise<void> | null = null

export function ensureWorkspaceSharesTable() {
  if (!tableReady) {
    tableReady = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS workspace_shares (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          owner_id TEXT NOT NULL,
          folder_id UUID REFERENCES folders(id) ON DELETE CASCADE,
          recipient_email TEXT NOT NULL,
          permission TEXT NOT NULL DEFAULT 'view',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `
      // One share per (owner, scope, recipient). COALESCE lets the unique index
      // treat "whole workspace" (NULL folder) as a single value.
      await sql`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_workspace_shares_unique
        ON workspace_shares (owner_id, COALESCE(folder_id, '00000000-0000-0000-0000-000000000000'::uuid), recipient_email)
      `
      await sql`CREATE INDEX IF NOT EXISTS idx_workspace_shares_recipient ON workspace_shares (recipient_email)`
      await sql`CREATE INDEX IF NOT EXISTS idx_workspace_shares_owner ON workspace_shares (owner_id)`
    })().catch((error) => {
      tableReady = null
      throw error
    })
  }
  return tableReady
}

export function normalizeEmail(email: unknown): string | null {
  if (typeof email !== 'string') return null
  const trimmed = email.trim().toLowerCase()
  if (!trimmed || trimmed.length > 254) return null
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return null
  return trimmed
}

export async function createShare(options: {
  ownerId: string
  folderId: string | null
  recipientEmail: string
}): Promise<{ share: WorkspaceShare; created: boolean }> {
  await ensureWorkspaceSharesTable()
  const inserted = await sql`
    INSERT INTO workspace_shares (owner_id, folder_id, recipient_email)
    VALUES (${options.ownerId}, ${options.folderId}, ${options.recipientEmail})
    ON CONFLICT DO NOTHING
    RETURNING id
  `
  const created = inserted.length > 0

  const shares = await listOutgoingShares(options.ownerId)
  const share = shares.find(
    (item) =>
      item.recipient_email === options.recipientEmail &&
      (item.folder_id || null) === (options.folderId || null)
  )
  if (!share) throw new Error('Share could not be created')
  return { share, created }
}

export async function listOutgoingShares(ownerId: string): Promise<WorkspaceShare[]> {
  await ensureWorkspaceSharesTable()
  const rows = await sql`
    SELECT
      s.id,
      s.owner_id,
      s.folder_id,
      f.name AS folder_name,
      s.recipient_email,
      u.name AS recipient_name,
      (u.id IS NOT NULL) AS recipient_registered,
      s.created_at::text AS created_at
    FROM workspace_shares s
    LEFT JOIN folders f ON f.id = s.folder_id
    LEFT JOIN "user" u ON LOWER(u.email) = s.recipient_email
    WHERE s.owner_id = ${ownerId}
    ORDER BY s.created_at DESC
  `
  return rows as WorkspaceShare[]
}

export async function listIncomingShares(userEmail: string): Promise<IncomingShare[]> {
  await ensureWorkspaceSharesTable()
  const email = userEmail.trim().toLowerCase()
  const rows = await sql`
    SELECT
      s.id,
      s.owner_id,
      o.name AS owner_name,
      o.email AS owner_email,
      s.folder_id,
      f.name AS folder_name,
      s.created_at::text AS created_at
    FROM workspace_shares s
    JOIN "user" o ON o.id = s.owner_id
    LEFT JOIN folders f ON f.id = s.folder_id
    WHERE s.recipient_email = ${email}
    ORDER BY s.created_at DESC
  `
  return rows as IncomingShare[]
}

export async function getShareById(id: string) {
  await ensureWorkspaceSharesTable()
  const rows = await sql`
    SELECT
      s.id,
      s.owner_id,
      o.name AS owner_name,
      o.email AS owner_email,
      s.folder_id,
      f.name AS folder_name,
      s.recipient_email,
      s.created_at::text AS created_at
    FROM workspace_shares s
    JOIN "user" o ON o.id = s.owner_id
    LEFT JOIN folders f ON f.id = s.folder_id
    WHERE s.id = ${id}
  `
  return rows[0] as (IncomingShare & { recipient_email: string }) | undefined
}

export async function deleteShare(id: string) {
  await ensureWorkspaceSharesTable()
  const rows = await sql`DELETE FROM workspace_shares WHERE id = ${id} RETURNING id`
  return rows.length > 0
}

/** Folders and documents visible through a share (read-only view). */
export async function getSharedContents(share: { owner_id: string; folder_id: string | null }) {
  const folders = share.folder_id
    ? await sql`
        SELECT id, name FROM folders WHERE id = ${share.folder_id} AND user_id = ${share.owner_id}
      `
    : await sql`
        SELECT id, name FROM folders WHERE user_id = ${share.owner_id} ORDER BY created_at ASC
      `

  const rows = share.folder_id
    ? await sql`
        SELECT id, title, author, created_at::text AS created_at, updated_at::text AS updated_at,
               folder_id, is_public, expires_at::text AS expires_at,
               COALESCE(moderation_status, 'active') AS moderation_status
        FROM files
        WHERE user_id::text = ${share.owner_id} AND folder_id = ${share.folder_id}
        ORDER BY updated_at DESC
      `
    : await sql`
        SELECT id, title, author, created_at::text AS created_at, updated_at::text AS updated_at,
               folder_id, is_public, expires_at::text AS expires_at,
               COALESCE(moderation_status, 'active') AS moderation_status
        FROM files
        WHERE user_id::text = ${share.owner_id}
        ORDER BY updated_at DESC
      `

  const files: SharedDoc[] = (rows as any[])
    .filter((row) => !isFileExpired(row.expires_at) && !isFileRemoved(row.moderation_status))
    .map((row) => ({
      id: row.id,
      title: row.title,
      author: row.author ?? null,
      created_at: row.created_at,
      updated_at: row.updated_at,
      folder_id: row.folder_id ?? null,
      is_public: !!row.is_public,
    }))

  return { folders: folders as Array<{ id: string; name: string }>, files }
}

/** True when `userId` received a share covering this file (whole workspace or its folder). */
export async function hasSharedAccess(
  file: Pick<FileRecord, 'user_id' | 'folder_id'>,
  userId?: string | null
): Promise<boolean> {
  if (!userId || !file.user_id) return false
  await ensureWorkspaceSharesTable()
  const rows = await sql`
    SELECT 1
    FROM workspace_shares s
    JOIN "user" u ON LOWER(u.email) = s.recipient_email
    WHERE u.id = ${userId}
      AND s.owner_id = ${String(file.user_id)}
      AND (s.folder_id IS NULL OR s.folder_id = ${file.folder_id ?? null})
    LIMIT 1
  `
  return rows.length > 0
}

/**
 * Full access check: the normal rules (public / owner / guest link) plus
 * workspace and folder shares. Expiry and moderation still always apply.
 */
export async function canViewFile(
  file: FileRecord,
  userId?: string | null,
  options?: { isAdmin?: boolean }
): Promise<boolean> {
  if (canAccessFile(file, userId, options)) return true
  if (isFileExpired(file.expires_at)) return false
  if (isFileRemoved(file.moderation_status) && !options?.isAdmin) return false
  return hasSharedAccess(file, userId)
}
