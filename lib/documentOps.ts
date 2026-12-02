import { deleteOwnedFile, getAllUserFiles, getFileById, resolveOwnedFolderId, updateOwnedFile } from './dbSchema'
import { getCloudinaryConfig } from './userCredentials'
import { destroyRaw, extractPublicId, uploadMarkdown } from './cloudinaryOps'
import { publicSiteOrigin } from './shareMarkdown'

/**
 * Owner-only document operations shared by the MCP connector. Updating keeps
 * the document id, so its link (/file/<id>) and every place that points to it
 * keep working — no re-uploading as a new file.
 */

export function documentUrl(id: string) {
  return `${publicSiteOrigin()}/file/${id}`
}

export type OwnedDocSummary = {
  id: string
  title: string
  folder_id: string | null
  is_public: boolean
  created_at: string
  updated_at?: string
  url: string
}

export async function listOwnedDocuments(
  userId: string,
  options: { folderId?: string | null; search?: string; limit?: number } = {}
): Promise<OwnedDocSummary[]> {
  const rows = (await getAllUserFiles(userId)) as any[]
  const search = options.search?.trim().toLowerCase()
  return rows
    .filter((row) => options.folderId === undefined || (row.folder_id || null) === options.folderId)
    .filter((row) => !search || String(row.title || '').toLowerCase().includes(search))
    .slice(0, options.limit ?? 200)
    .map((row) => ({
      id: row.id,
      title: row.title,
      folder_id: row.folder_id ?? null,
      is_public: !!row.is_public,
      created_at: row.created_at,
      updated_at: row.updated_at,
      url: documentUrl(row.id),
    }))
}

async function getOwned(userId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const file = await getFileById(id)
  if (!file || String(file.user_id) !== String(userId)) return null
  return file
}

export async function readOwnedDocument(userId: string, id: string) {
  const file = await getOwned(userId, id)
  if (!file) return null
  const response = await fetch(file.cloudinary_url)
  if (!response.ok) throw new Error('Could not load the document content')
  return {
    id: file.id,
    title: file.title,
    folder_id: file.folder_id ?? null,
    is_public: !!file.is_public,
    updated_at: file.updated_at,
    url: documentUrl(file.id),
    content: await response.text(),
  }
}

export type UpdateResult =
  | { ok: true; id: string; title: string; url: string; changed: string[] }
  | { ok: false; error: string }

export async function updateOwnedDocument(
  userId: string,
  id: string,
  changes: { content?: string; title?: string; folderId?: string | null; isPublic?: boolean }
): Promise<UpdateResult> {
  const file = await getOwned(userId, id)
  if (!file) return { ok: false, error: 'Document not found (or not yours).' }

  const changed: string[] = []
  let cloudinaryUrl: string | undefined
  let fileSize: number | undefined

  if (typeof changes.content === 'string') {
    if (!changes.content.trim()) return { ok: false, error: 'New content is empty.' }
    const config = await getCloudinaryConfig(userId)
    // Same storage id as before, so the document is replaced in place.
    const publicId = extractPublicId(file.cloudinary_url) || `md-nest/${id}`
    const uploaded = await uploadMarkdown(changes.content, config, publicId)
    cloudinaryUrl = uploaded.secure_url
    fileSize = changes.content.length
    changed.push('content')
  }

  let folderId: string | null | undefined
  if (changes.folderId !== undefined) {
    if (changes.folderId === null) {
      folderId = null
    } else {
      const owned = await resolveOwnedFolderId(changes.folderId, userId)
      if (!owned) return { ok: false, error: 'Folder not found. Use list_mdnest_folders.' }
      folderId = owned
    }
    changed.push('folder')
  }

  const title = changes.title?.trim() ? changes.title.trim().slice(0, 255) : undefined
  if (title) changed.push('title')
  if (typeof changes.isPublic === 'boolean') changed.push('visibility')

  if (!changed.length) return { ok: false, error: 'Nothing to change. Pass markdown, title, folder_id, or is_public.' }

  const updated = await updateOwnedFile(id, userId, {
    title,
    isPublic: changes.isPublic,
    folderId,
    cloudinaryUrl,
    fileSize,
  })
  if (!updated) return { ok: false, error: 'Document not found (or not yours).' }

  return { ok: true, id, title: updated.title, url: documentUrl(id), changed }
}

export async function deleteOwnedDocument(userId: string, id: string) {
  const file = await getOwned(userId, id)
  if (!file) return null
  const config = await getCloudinaryConfig(userId)
  const publicId = extractPublicId(file.cloudinary_url)
  if (publicId) {
    await destroyRaw(publicId, config).catch((error) => console.error('Cloudinary delete failed:', error))
  }
  const deleted = await deleteOwnedFile(id, userId)
  return deleted ? { title: file.title } : null
}
