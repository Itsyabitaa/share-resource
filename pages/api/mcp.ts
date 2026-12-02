import type { NextApiRequest, NextApiResponse } from 'next'
import { setMcpUnauthorized, userIdFromMcpRequest } from '../../lib/mcpOauth'
import { shareMarkdown } from '../../lib/shareMarkdown'
import { clientKey, rateLimit } from '../../lib/rateLimit'
import {
  countFoldersByUser,
  createFolder,
  getFoldersByUser,
  getUserPlan,
  resolveOwnedFolderId,
} from '../../lib/dbSchema'
import { canCreateFolder, folderLimitMessage } from '../../lib/planLimits'
import { flattenTree } from '../../lib/folderTree'
import { inviteToShare } from '../../lib/shareInvites'
import { folderLinkUrl, manageFolderLink } from '../../lib/folderLinks'
import {
  deleteOwnedDocument,
  listOwnedDocuments,
  readOwnedDocument,
  updateOwnedDocument,
} from '../../lib/documentOps'
import {
  claimVerifiedInvites,
  deleteShare,
  getShareById,
  listIncomingShares,
  listOutgoingShares,
} from '../../lib/workspaceShares'

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '10mb',
    },
  },
}

const SHARE_TOOL = {
  name: 'share_to_mdnest',
  description:
    'Publish markdown on md-nest and return a link the other person can open. The link is public by default and is never listed on the Explore page. Set is_public to false only when the user explicitly wants a private copy they alone can open. Optionally save it into one of the user\'s folders with folder_id (get ids from list_mdnest_folders).',
  inputSchema: {
    type: 'object',
    properties: {
      markdown: { type: 'string', description: 'Markdown to publish' },
      title: { type: 'string', description: 'Optional title. Defaults to the first heading.' },
      is_public: {
        type: 'boolean',
        description: 'Defaults to true. False means only the token owner (and people the folder is shared with) can open the nest. A public link is not listed on Explore.',
      },
      folder_id: {
        type: 'string',
        description: 'Optional folder id to save the document into. People that folder is shared with can then read it, even when private.',
      },
    },
    required: ['markdown'],
  },
}

const LIST_FOLDERS_TOOL = {
  name: 'list_mdnest_folders',
  description:
    'List the user\'s md-nest folders as a tree (folders can be nested inside other folders), with their ids.',
  inputSchema: { type: 'object', properties: {} },
}

const CREATE_FOLDER_TOOL = {
  name: 'create_mdnest_folder',
  description:
    'Create a folder in the user\'s md-nest workspace. Pass parent_folder_id to put it inside another folder.',
  inputSchema: {
    type: 'object',
    properties: {
      name: { type: 'string', description: 'Folder name' },
      parent_folder_id: { type: 'string', description: 'Optional id of the folder to create it inside' },
    },
    required: ['name'],
  },
}

const SHARE_WITH_PERSON_TOOL = {
  name: 'share_mdnest_with_person',
  description:
    'Give another person read-only access by email to a folder (including every subfolder and document inside it) or to the user\'s whole workspace. Private documents in scope become readable by that person. Only use scope "workspace" when the user clearly asked to share everything. Returns an invite link the person must open while signed in with that email if they have no account yet.',
  inputSchema: {
    type: 'object',
    properties: {
      email: { type: 'string', description: 'Email address of the person to share with' },
      scope: {
        type: 'string',
        enum: ['folder', 'workspace'],
        description: '"folder" shares one folder and everything nested in it; "workspace" shares every document the user owns.',
      },
      folder_id: { type: 'string', description: 'Required when scope is "folder". Get ids from list_mdnest_folders.' },
    },
    required: ['email', 'scope'],
  },
}

const FOLDER_LINK_TOOL = {
  name: 'mdnest_folder_link',
  description:
    'Manage the shareable link of a folder ("anyone with the link can view"). The link opens the folder, every subfolder, and every document inside, including private ones, without signing in. Use action "get" to read the current link, "enable" to create it, "reset" to replace it (the old link stops working), "disable" to turn it off. Only enable when the user asked for a link.',
  inputSchema: {
    type: 'object',
    properties: {
      folder_id: { type: 'string', description: 'Folder id from list_mdnest_folders' },
      action: { type: 'string', enum: ['get', 'enable', 'reset', 'disable'], description: 'Defaults to "get".' },
    },
    required: ['folder_id'],
  },
}

const LIST_SHARES_TOOL = {
  name: 'list_mdnest_shares',
  description:
    'List who the user has shared folders / their workspace with, and what other people have shared with the user. Includes share ids for revoking.',
  inputSchema: { type: 'object', properties: {} },
}

const REVOKE_SHARE_TOOL = {
  name: 'revoke_mdnest_share',
  description:
    'Stop sharing: remove one person\'s access to a folder or workspace (owner), or remove something shared with the user from their list. Get share_id from list_mdnest_shares.',
  inputSchema: {
    type: 'object',
    properties: {
      share_id: { type: 'string', description: 'Share id from list_mdnest_shares' },
    },
    required: ['share_id'],
  },
}

const LIST_DOCUMENTS_TOOL = {
  name: 'list_mdnest_documents',
  description:
    'List the user\u2019s own md-nest documents with their ids and links. Filter by folder_id (use "none" for documents not in any folder) and/or a title search. Use this to find a document before reading or updating it.',
  inputSchema: {
    type: 'object',
    properties: {
      folder_id: { type: 'string', description: 'Only documents directly in this folder. "none" = not in a folder.' },
      search: { type: 'string', description: 'Case-insensitive text to match in titles' },
    },
  },
}

const READ_DOCUMENT_TOOL = {
  name: 'read_mdnest_document',
  description: 'Get the current markdown of one of the user\u2019s documents, so it can be revised.',
  inputSchema: {
    type: 'object',
    properties: { document_id: { type: 'string', description: 'Id from list_mdnest_documents' } },
    required: ['document_id'],
  },
}

const UPDATE_DOCUMENT_TOOL = {
  name: 'update_mdnest_document',
  description:
    'Edit one of the user\u2019s existing documents IN PLACE. The link stays the same, so anything pointing to it (other documents, shared folders, people who have it) keeps working. Prefer this over publishing a new copy when a document changes. Pass markdown to replace the whole content, and/or title, folder_id (move it; "none" removes it from its folder), is_public.',
  inputSchema: {
    type: 'object',
    properties: {
      document_id: { type: 'string', description: 'Id from list_mdnest_documents' },
      markdown: { type: 'string', description: 'Full new markdown (replaces the old content)' },
      title: { type: 'string', description: 'New title' },
      folder_id: { type: 'string', description: 'Move into this folder; "none" = no folder' },
      is_public: { type: 'boolean', description: 'Change who can open it with the link' },
    },
    required: ['document_id'],
  },
}

const DELETE_DOCUMENT_TOOL = {
  name: 'delete_mdnest_document',
  description:
    'Permanently delete one of the user\u2019s documents. Its link stops working. Only use when the user asked to delete it (for example, cleaning up duplicate copies).',
  inputSchema: {
    type: 'object',
    properties: { document_id: { type: 'string', description: 'Id from list_mdnest_documents' } },
    required: ['document_id'],
  },
}

const TOOLS = [
  SHARE_TOOL,
  LIST_DOCUMENTS_TOOL,
  READ_DOCUMENT_TOOL,
  UPDATE_DOCUMENT_TOOL,
  DELETE_DOCUMENT_TOOL,
  LIST_FOLDERS_TOOL,
  CREATE_FOLDER_TOOL,
  SHARE_WITH_PERSON_TOOL,
  FOLDER_LINK_TOOL,
  LIST_SHARES_TOOL,
  REVOKE_SHARE_TOOL,
]

type Rpc = {
  jsonrpc?: string
  id?: string | number | null
  method?: string
  params?: { name?: string; arguments?: Record<string, unknown> }
}

type ToolOutput = { content: Array<{ type: 'text'; text: string }>; isError?: boolean }

function rpcResult(id: Rpc['id'], result: unknown) {
  return { jsonrpc: '2.0', id, result }
}

function rpcError(id: Rpc['id'], code: number, message: string) {
  return { jsonrpc: '2.0', id, error: { code, message } }
}

function text(message: string): ToolOutput {
  return { content: [{ type: 'text', text: message }] }
}

function toolError(message: string): ToolOutput {
  return { content: [{ type: 'text', text: message }], isError: true }
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

async function runTool(
  name: string,
  args: Record<string, unknown>,
  userId: string,
  req: NextApiRequest
): Promise<ToolOutput> {
  switch (name) {
    case 'share_to_mdnest': {
      const limit = rateLimit(`mcp-share:${userId}:${clientKey(req)}`, 40, 15 * 60 * 1000)
      if (!limit.ok) return toolError('Too many shares. Try again later.')

      const markdown = typeof args.markdown === 'string' ? args.markdown : ''
      const title = typeof args.title === 'string' ? args.title : undefined
      const isPublic = args.is_public !== false
      let folderId: string | null = null
      if (str(args.folder_id)) {
        folderId = (await resolveOwnedFolderId(str(args.folder_id), userId)) || null
        if (!folderId) return toolError('Folder not found. Use list_mdnest_folders to get a valid folder id.')
      }

      const shared = await shareMarkdown({ userId, content: markdown, title, isPublic, listOnExplore: false, folderId })
      const visibility = shared.isPublic
        ? 'Anyone with this link can read it. It is not listed on Explore.'
        : folderId
          ? 'This nest is private. Only you and people this folder is shared with can open it.'
          : 'This nest is private. Only you can open it.'
      return text(`${shared.url}\n${visibility}`)
    }

    case 'list_mdnest_documents': {
      const rawFolder = str(args.folder_id)
      const folderId = rawFolder === '' ? undefined : rawFolder === 'none' ? null : rawFolder
      const docs = await listOwnedDocuments(userId, { folderId, search: str(args.search) || undefined })
      if (!docs.length) return text('No matching documents.')
      const lines = docs.map(
        (doc) => `- ${doc.title} | id: ${doc.id} | ${doc.is_public ? 'public' : 'private'} | ${doc.url}`
      )
      return text(`${docs.length} document${docs.length === 1 ? '' : 's'}:\n${lines.join('\n')}`)
    }

    case 'read_mdnest_document': {
      const doc = await readOwnedDocument(userId, str(args.document_id))
      if (!doc) return toolError('Document not found (or not yours). Use list_mdnest_documents.')
      return text(`Title: ${doc.title}\nLink: ${doc.url}\n\n${doc.content}`)
    }

    case 'update_mdnest_document': {
      const limit = rateLimit(`mcp-update:${userId}`, 120, 15 * 60 * 1000)
      if (!limit.ok) return toolError('Too many updates. Try again later.')
      const rawFolder = args.folder_id
      const folderId =
        rawFolder === undefined || rawFolder === null || rawFolder === ''
          ? undefined
          : rawFolder === 'none'
            ? null
            : str(rawFolder)
      const result = await updateOwnedDocument(userId, str(args.document_id), {
        content: typeof args.markdown === 'string' ? args.markdown : undefined,
        title: typeof args.title === 'string' ? args.title : undefined,
        folderId,
        isPublic: typeof args.is_public === 'boolean' ? args.is_public : undefined,
      })
      if ('error' in result) return toolError(result.error)
      return text(`Updated "${result.title}" (${result.changed.join(', ')}). Same link as before:\n${result.url}`)
    }

    case 'delete_mdnest_document': {
      const deleted = await deleteOwnedDocument(userId, str(args.document_id))
      if (!deleted) return toolError('Document not found (or not yours).')
      return text(`Deleted "${deleted.title}". Its link no longer works.`)
    }

    case 'list_mdnest_folders': {
      const folders = (await getFoldersByUser(userId)) as Array<{ id: string; name: string; parent_id: string | null }>
      if (!folders.length) return text('No folders yet. Create one with create_mdnest_folder.')
      const lines = flattenTree(folders).map(
        (folder) => `${'  '.repeat(folder.depth)}- ${folder.name} (id: ${folder.id})`
      )
      return text(`Folders (indented = inside the folder above):\n${lines.join('\n')}`)
    }

    case 'create_mdnest_folder': {
      const folderName = str(args.name).slice(0, 255)
      if (!folderName) return toolError('Folder name is required.')

      const [plan, used] = await Promise.all([getUserPlan(userId), countFoldersByUser(userId)])
      if (!canCreateFolder(plan, used)) return toolError(folderLimitMessage(plan))

      let parentId: string | null = null
      if (str(args.parent_folder_id)) {
        parentId = (await resolveOwnedFolderId(str(args.parent_folder_id), userId)) || null
        if (!parentId) return toolError('Parent folder not found. Use list_mdnest_folders to get a valid id.')
      }
      const folder = await createFolder(folderName, userId, parentId)
      return text(`Created folder "${folder.name}" (id: ${folder.id})${parentId ? ' inside the parent folder' : ''}.`)
    }

    case 'share_mdnest_with_person': {
      const limit = rateLimit(`shares:${userId}`, 30, 60 * 60 * 1000)
      if (!limit.ok) return toolError('Too many invitations. Try again later.')

      const scope = str(args.scope)
      if (scope !== 'folder' && scope !== 'workspace') {
        return toolError('scope must be "folder" or "workspace".')
      }
      if (scope === 'folder' && !str(args.folder_id)) {
        return toolError('folder_id is required when scope is "folder". Use list_mdnest_folders to find it.')
      }

      const result = await inviteToShare({
        ownerId: userId,
        email: args.email,
        folderId: scope === 'folder' ? str(args.folder_id) : null,
      })
      if ('error' in result) return toolError(result.error)

      const { share, created, emailSent, inviteUrl } = result
      const what = share.folder_name
        ? `the folder "${share.folder_name}" and everything inside it`
        : 'the whole workspace'
      if (!created) {
        return text(`${share.recipient_email} already has access to ${what}.${share.accepted ? '' : `\nInvite link (still pending): ${inviteUrl}`}`)
      }
      const lines = [`Shared ${what} with ${share.recipient_email} (view only; only the owner can edit).`]
      if (share.accepted) {
        lines.push('They already have an md-nest account and can open it under "Shared with me".')
      } else {
        lines.push(`They get access after opening this invite link while signed in with that email:\n${inviteUrl}`)
      }
      lines.push(emailSent ? 'An invitation email was sent.' : 'No email was sent; send them the link yourself.')
      lines.push(`Share id: ${share.id}`)
      return text(lines.join('\n'))
    }

    case 'mdnest_folder_link': {
      const folderId = str(args.folder_id)
      if (!/^[0-9a-f-]{36}$/i.test(folderId)) return toolError('Invalid folder id. Use list_mdnest_folders.')
      const action = str(args.action) || 'get'
      if (action !== 'get' && action !== 'enable' && action !== 'reset' && action !== 'disable') {
        return toolError('action must be get, enable, reset, or disable.')
      }
      const result = await manageFolderLink(folderId, userId, action)
      if (!result) return toolError('Folder not found.')
      if (!result.token) {
        return text(
          action === 'disable'
            ? `Link sharing is now off for "${result.name}". The old link no longer works.`
            : `"${result.name}" has no link yet. Call again with action "enable" to create one.`
        )
      }
      const prefix = action === 'reset' ? 'New link (the old one stopped working)' : 'Folder link'
      return text(
        `${prefix} for "${result.name}":
${folderLinkUrl(result.token)}
Anyone with this link can view the folder, its subfolders, and all documents inside, without signing in.`
      )
    }

    case 'list_mdnest_shares': {
      await claimVerifiedInvites(userId).catch(() => undefined)
      const [outgoing, incoming] = await Promise.all([listOutgoingShares(userId), listIncomingShares(userId)])
      const out = outgoing.length
        ? outgoing
            .map((share) => `- ${share.folder_id ? `Folder "${share.folder_name}"` : 'Whole workspace'} → ${share.recipient_email}${share.accepted ? '' : ' (invite pending)'} (share id: ${share.id})`)
            .join('\n')
        : '- nothing'
      const inc = incoming.length
        ? incoming
            .map((share) => `- ${share.folder_id ? `Folder "${share.folder_name}"` : 'Workspace'} from ${share.owner_name || share.owner_email} (share id: ${share.id})`)
            .join('\n')
        : '- nothing'
      return text(`Shared by you:\n${out}\n\nShared with you:\n${inc}`)
    }

    case 'revoke_mdnest_share': {
      const shareId = str(args.share_id)
      if (!/^[0-9a-f-]{36}$/i.test(shareId)) return toolError('Invalid share id.')
      const share = await getShareById(shareId)
      if (!share || (share.owner_id !== userId && share.recipient_user_id !== userId)) {
        return toolError('Share not found.')
      }
      await deleteShare(share.id)
      return text(
        share.owner_id === userId
          ? `Removed ${share.recipient_email}'s access.`
          : 'Removed it from your shared list.'
      )
    }

    default:
      return toolError(`Unknown tool: ${name}`)
  }
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method === 'GET' || req.method === 'DELETE') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Use POST for MCP JSON-RPC' })
  }
  if (req.method !== 'POST') return res.status(405).end()

  const body = req.body as Rpc
  if (!body || body.jsonrpc !== '2.0' || !body.method) {
    return res.status(400).json(rpcError(body?.id ?? null, -32600, 'Invalid JSON-RPC request'))
  }

  if (body.id == null) {
    return res.status(202).end()
  }

  const userId = await userIdFromMcpRequest(req.headers.authorization)
  if (!userId) {
    setMcpUnauthorized(res)
    return res.status(401).json({ error: 'unauthorized' })
  }

  if (body.method === 'initialize') {
    return res.status(200).json(rpcResult(body.id, {
      protocolVersion: '2025-03-26',
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'md-nest', version: '1.2.0' },
    }))
  }

  if (body.method === 'tools/list') {
    return res.status(200).json(rpcResult(body.id, { tools: TOOLS }))
  }

  if (body.method === 'ping') {
    return res.status(200).json(rpcResult(body.id, {}))
  }

  if (body.method !== 'tools/call') {
    return res.status(200).json(rpcError(body.id, -32601, `Method not found: ${body.method}`))
  }

  try {
    const output = await runTool(body.params?.name || '', body.params?.arguments || {}, userId, req)
    return res.status(200).json(rpcResult(body.id, output))
  } catch (error) {
    console.error('MCP tool failed:', error)
    const message = error instanceof Error ? error.message : 'Request failed'
    return res.status(200).json(rpcResult(body.id, toolError(message)))
  }
}
