import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/router'
import { useSession } from '../../lib/auth-client'
import { useTheme } from '../../lib/ThemeContext'
import { useAppPaths } from '../../lib/appPaths'
import { confirmAction } from '../../lib/swal'
import { descendantIds, flattenTree } from '../../lib/folderTree'

type SharedDoc = {
  id: string
  title: string
  author: string | null
  updated_at: string
  folder_id: string | null
  is_public: boolean
}

type ShareInfo = {
  id: string
  owner_name: string | null
  owner_email: string
  folder_id: string | null
  folder_name: string | null
  scope: 'workspace' | 'folder'
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

export default function SharedSpacePage() {
  const { data: session, isPending } = useSession()
  const { colors } = useTheme()
  const { apiPath, sitePath } = useAppPaths()
  const router = useRouter()
  const shareId = typeof router.query.id === 'string' ? router.query.id : null
  const invite = typeof router.query.invite === 'string' ? router.query.invite : ''

  const [share, setShare] = useState<ShareInfo | null>(null)
  const [isOwner, setIsOwner] = useState(false)
  const [folders, setFolders] = useState<Array<{ id: string; name: string; parent_id: string | null }>>([])
  const [files, setFiles] = useState<SharedDoc[]>([])
  const [activeFolder, setActiveFolder] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing'>('loading')

  useEffect(() => {
    if (!isPending && !session && shareId) {
      const back = `/shared/${shareId}${invite ? `?invite=${encodeURIComponent(invite)}` : ''}`
      router.push(`${sitePath('/login')}?redirect=${encodeURIComponent(back)}`)
    }
  }, [session, isPending, shareId, invite, router, sitePath])

  useEffect(() => {
    if (!session?.user || !shareId) return
    setStatus('loading')
    const query = invite ? `?invite=${encodeURIComponent(invite)}` : ''
    fetch(apiPath(`/shares/${shareId}${query}`))
      .then(async (res) => {
        if (!res.ok) {
          setStatus('missing')
          return
        }
        const data = await res.json()
        setShare(data.share)
        setIsOwner(!!data.isOwner)
        setFolders(data.folders || [])
        setFiles(data.files || [])
        setStatus('ready')
        if (invite) {
          // Invite accepted; drop the token from the address bar.
          router.replace(sitePath(`/shared/${shareId}`), undefined, { shallow: true })
        }
      })
      .catch(() => setStatus('missing'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.id, shareId, apiPath])

  const folderNames = useMemo(
    () => Object.fromEntries(folders.map((folder) => [folder.id, folder.name])),
    [folders]
  )

  const folderTree = useMemo(() => flattenTree(folders), [folders])
  const subfolders = useMemo(
    () => (activeFolder && activeFolder !== 'unassigned'
      ? folderTree.filter((folder) => folder.parent_id === activeFolder)
      : []),
    [folderTree, activeFolder]
  )
  const nestedCount = (folderId: string) => {
    const ids = descendantIds(folders, folderId)
    return files.filter((file) => file.folder_id && ids.has(file.folder_id)).length
  }

  const visibleFiles = useMemo(() => {
    let list = files
    if (activeFolder === 'unassigned') list = list.filter((file) => !file.folder_id)
    else if (activeFolder) list = list.filter((file) => file.folder_id === activeFolder)
    if (search.trim()) {
      const q = search.trim().toLowerCase()
      list = list.filter((file) => file.title.toLowerCase().includes(q))
    }
    return list
  }, [files, activeFolder, search])

  const handleLeave = async () => {
    if (!share) return
    const ok = await confirmAction({
      title: isOwner ? 'Stop sharing?' : 'Remove from your list?',
      text: isOwner
        ? 'This person will lose access immediately.'
        : 'You will lose access to these documents unless the owner shares them again.',
      confirmText: isOwner ? 'Stop sharing' : 'Remove',
      danger: true,
      icon: 'warning',
    })
    if (!ok) return
    const res = await fetch(apiPath(`/shares/${share.id}`), { method: 'DELETE' })
    if (res.ok) router.push(sitePath(isOwner ? '/workspace' : '/shared'))
  }

  if (!session) return null

  if (status === 'missing') {
    return (
      <div className="page-shell" style={{ maxWidth: 640, margin: '48px auto', textAlign: 'center', color: colors.text }}>
        <p className="composer-kicker">Shared</p>
        <h1 className="page-title">Not available</h1>
        <p className="page-subtitle">
          This share doesn't exist or was revoked, or it was sent to a different email address than the one you're
          signed in with. If you were invited, open the link from your invitation email while signed in with that address.
        </p>
        <Link href={sitePath('/shared')} className="header-btn">Shared with me</Link>
      </div>
    )
  }

  if (status === 'loading' || !share) {
    return (
      <div className="page-shell wide" style={{ color: colors.text }}>
        <p className="workspace-empty-hint">Loading shared documents…</p>
      </div>
    )
  }

  const ownerLabel = share.owner_name || share.owner_email
  const heading = share.scope === 'folder' ? share.folder_name || 'Shared folder' : `${ownerLabel}'s workspace`
  const hasUnassigned = share.scope === 'workspace' && files.some((file) => !file.folder_id)
  const showFolderPanel = share.scope === 'workspace' || folders.length > 1

  return (
    <div className="page-shell wide workspace-page" style={{ color: colors.text }}>
      <header className="workspace-header">
        <div>
          <p className="composer-kicker">Shared with you · view only</p>
          <h1 className="page-title">{heading}</h1>
          <p className="page-subtitle">
            Shared by {ownerLabel} · {files.length} document{files.length === 1 ? '' : 's'}
          </p>
        </div>
        <div className="workspace-header-actions">
          <Link href={sitePath('/shared')} className="header-btn">All shared</Link>
          <button type="button" className="header-btn" onClick={handleLeave}>
            {isOwner ? 'Stop sharing' : 'Remove'}
          </button>
        </div>
      </header>

      <div className="workspace-layout">
        {showFolderPanel && (
          <aside className="workspace-folders-panel" style={{ borderColor: colors.border, background: colors.cardBackground }}>
            <button
              type="button"
              className={`workspace-folder-link${!activeFolder ? ' is-active' : ''}`}
              onClick={() => setActiveFolder(null)}
            >
              <span>All documents</span>
              <span className="workspace-count">{files.length}</span>
            </button>
            {hasUnassigned && (
              <button
                type="button"
                className={`workspace-folder-link${activeFolder === 'unassigned' ? ' is-active' : ''}`}
                onClick={() => setActiveFolder('unassigned')}
              >
                <span>Unassigned</span>
              </button>
            )}
            {folders.length > 0 && <div className="workspace-folder-divider">Folders</div>}
            {folderTree.map((folder) => (
              <button
                key={folder.id}
                type="button"
                className={`workspace-folder-link${activeFolder === folder.id ? ' is-active' : ''}`}
                style={{ paddingLeft: 8 + folder.depth * 16 }}
                onClick={() => setActiveFolder(folder.id)}
              >
                <span>{folder.name}</span>
                <span className="workspace-count">{nestedCount(folder.id)}</span>
              </button>
            ))}
          </aside>
        )}

        <section className="workspace-main" style={!showFolderPanel ? { gridColumn: '1 / -1' } : undefined}>
          <div className="workspace-toolbar">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search shared documents..."
              className="workspace-search"
              style={{ borderColor: colors.border, background: colors.inputBackground, color: colors.text }}
            />
          </div>

          {subfolders.length > 0 && (
            <div className="workspace-doc-grid" style={{ marginBottom: 16 }}>
              {subfolders.map((folder) => (
                <button
                  key={folder.id}
                  type="button"
                  className="workspace-doc-card"
                  onClick={() => setActiveFolder(folder.id)}
                  style={{ borderColor: colors.border, background: colors.cardBackground, color: 'inherit', textAlign: 'left', font: 'inherit', cursor: 'pointer' }}
                >
                  <span className="workspace-doc-title">📁 {folder.name}</span>
                  <span className="workspace-doc-meta">
                    <span className="workspace-pill">Folder</span>
                    <span className="workspace-pill muted">{nestedCount(folder.id)} documents</span>
                  </span>
                </button>
              ))}
            </div>
          )}

          {visibleFiles.length === 0 && subfolders.length > 0 ? null : visibleFiles.length === 0 ? (
            <div className="workspace-empty" style={{ borderColor: colors.border, background: colors.cardBackground }}>
              <h2>No documents here</h2>
              <p>{search.trim() ? 'No matches for your search.' : 'Nothing has been added yet.'}</p>
            </div>
          ) : (
            <div className="workspace-doc-grid">
              {visibleFiles.map((file) => (
                <article
                  key={file.id}
                  className="workspace-doc-card"
                  style={{ borderColor: colors.border, background: colors.cardBackground }}
                >
                  <Link href={sitePath(`/file/${file.id}`)} className="workspace-doc-title">
                    {file.title || 'Untitled'}
                  </Link>
                  <div className="workspace-doc-meta">
                    {showFolderPanel && (
                      <span className="workspace-pill">
                        {file.folder_id ? folderNames[file.folder_id] || 'Folder' : 'Unassigned'}
                      </span>
                    )}
                    <span className="workspace-pill muted">Updated {formatDate(file.updated_at)}</span>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
