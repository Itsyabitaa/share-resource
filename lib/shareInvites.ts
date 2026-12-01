import sql from './neonClient'
import { getUserByEmail, resolveOwnedFolderId } from './dbSchema'
import { sendWorkspaceShareEmail } from './email'
import { publicSiteOrigin } from './shareMarkdown'
import { createShare, normalizeEmail, type WorkspaceShare } from './workspaceShares'

export type InviteResult =
  | {
      ok: true
      share: WorkspaceShare
      created: boolean
      emailSent: boolean
      inviteUrl: string
    }
  | { ok: false; status: number; error: string }

/**
 * Give one person view access to the owner's whole workspace (folderId empty)
 * or to one folder and everything nested inside it. Used by the website API
 * and the MCP connector so both behave the same.
 */
export async function inviteToShare(options: {
  ownerId: string
  email: unknown
  folderId?: unknown
}): Promise<InviteResult> {
  const email = normalizeEmail(options.email)
  if (!email) return { ok: false, status: 400, error: 'Enter a valid email address' }

  const ownerRows = await sql`SELECT name, email FROM "user" WHERE id = ${options.ownerId}`
  const owner = ownerRows[0] as { name: string | null; email: string | null } | undefined
  if (!owner) return { ok: false, status: 401, error: 'Unknown account' }
  if (owner.email && email === owner.email.trim().toLowerCase()) {
    return { ok: false, status: 400, error: "You can't share with yourself" }
  }

  let folderId: string | null = null
  const rawFolderId = options.folderId
  if (rawFolderId !== undefined && rawFolderId !== null && rawFolderId !== '') {
    const owned = await resolveOwnedFolderId(rawFolderId, options.ownerId)
    if (!owned) return { ok: false, status: 404, error: 'Folder not found' }
    folderId = owned
  }

  const recipient = await getUserByEmail(email).catch(() => undefined)
  const { share, created } = await createShare({
    ownerId: options.ownerId,
    folderId,
    recipientEmail: email,
    recipientUserId: recipient?.id ?? null,
  })
  const inviteUrl = `${publicSiteOrigin()}/shared/${share.id}?invite=${share.invite_token}`

  let emailSent = false
  if (created) {
    const result = await sendWorkspaceShareEmail({
      to: email,
      ownerName: owner.name?.trim() || owner.email || 'An md-nest user',
      scopeLabel: share.folder_name ? `the folder "${share.folder_name}"` : 'their workspace',
      url: inviteUrl,
      isRegistered: !!recipient,
    }).catch((error) => {
      console.error('Share email failed:', error)
      return { ok: false as const }
    })
    emailSent = result.ok
  }

  return { ok: true, share, created, emailSent, inviteUrl }
}
