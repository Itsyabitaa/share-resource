import React, { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/router'
import Link from 'next/link'
import { signOut, useSession } from '../lib/auth-client'
import { useTheme } from '../lib/ThemeContext'
import { useAppPaths } from '../lib/appPaths'
import { useSidebar } from '../lib/SidebarContext'
import { canCreateFolder, folderLimitMessage } from '../lib/planLimits'
import { alertMessage, confirmAction } from '../lib/swal'
import ShareAccessDialog from './ShareAccessDialog'
import { flattenTree } from '../lib/folderTree'

export interface Folder {
  id: string
  name: string
  created_at: string
  /** Folder this one lives inside; null/undefined = top level */
  parent_id?: string | null
}

interface SidebarProps {
  isOpen?: boolean
  activeFolderId: string | null
  onSelectFolder: (folderId: string | null) => void
  onCreateFileInFolder?: (folderId: string) => void
}

function IconFolder({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M3 7a2 2 0 0 1 2-2h5l2 2h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
    </svg>
  )
}

function IconPlus({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

function IconEdit({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 20h4l10.5-10.5a1.5 1.5 0 0 0-4.24-4.24L4 15.76V20z" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
    </svg>
  )
}

function IconTrash({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m2 0v12a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V7h12z" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function IconDocs({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M8 4h8l4 4v12a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
      <path d="M16 4v4h4" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
    </svg>
  )
}

function IconInbox({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 6h16v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6z" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
      <path d="M4 10h5l2 3h2l2-3h5" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
    </svg>
  )
}

function IconShare({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="9" cy="8" r="3.25" stroke="currentColor" strokeWidth="1.75" />
      <path d="M3.5 19a5.5 5.5 0 0 1 11 0" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <path d="M18 8v6M15 11h6" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  )
}

function IconFolderPlus({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M3 7a2 2 0 0 1 2-2h5l2 2h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
      <path d="M12 10.5v5M9.5 13h5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  )
}

function IconChevron({ open, size = 12 }: { open: boolean; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      style={{ transform: open ? 'rotate(90deg)' : 'none', transition: 'transform 0.15s ease' }}
    >
      <path d="M9 6l6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function IconDashboard({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 4h7v9H4V4zM13 4h7v5h-7V4zM13 11h7v9h-7v-9zM4 15h7v5H4v-5z" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
    </svg>
  )
}

function IconExplore({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.75" />
      <path d="M8 12h8M12 8v8" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  )
}

function IconSettings({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.75" />
      <path d="M12 2v2M12 20v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M2 12h2M20 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  )
}

function IconCompose({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 20h9M4 20h1l8.5-8.5a1.5 1.5 0 0 0-4.24-4.24L1 15.76V20z" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
    </svg>
  )
}

function IconCollapse({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="2" stroke="currentColor" strokeWidth="1.75" />
      <path d="M9 4v16" stroke="currentColor" strokeWidth="1.75" />
    </svg>
  )
}

function IconSearch({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="11" cy="11" r="6" stroke="currentColor" strokeWidth="1.75" />
      <path d="M16 16l4 4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  )
}

function IconPosts({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M6 4h12v16H6V4z" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
      <path d="M9 8h6M9 12h6M9 16h4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  )
}

function IconTrending({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 18l6-6 4 4 6-8" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M15 8h5v5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function IconActivity({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.75" />
      <path d="M12 8v4l3 2" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  )
}

function IconUsers({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M16 19a4 4 0 0 0-8 0" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <circle cx="12" cy="10" r="3" stroke="currentColor" strokeWidth="1.75" />
      <path d="M4 19a6 6 0 0 1 12 0" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  )
}

function IconAnalytics({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5 19V9M12 19V5M19 19v-7" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  )
}

type AdminTab = 'overview' | 'analytics' | 'posts' | 'viral' | 'activity' | 'accounts' | 'api-keys' | 'announcements'

function IconApiKeys() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M21 2l-2 2m-7.6 7.6a6.5 6.5 0 1 1-9.2 9.2 6.5 6.5 0 0 1 9.2-9.2z" />
      <path d="M16 8l-5 5" />
    </svg>
  )
}

const adminNav: { tab: AdminTab; label: string; Icon: typeof IconDashboard }[] = [
  { tab: 'overview', label: 'Dashboard', Icon: IconDashboard },
  { tab: 'analytics', label: 'Analytics', Icon: IconAnalytics },
  { tab: 'posts', label: 'Posts', Icon: IconPosts },
  { tab: 'viral', label: 'Viral', Icon: IconTrending },
  { tab: 'activity', label: 'Activity', Icon: IconActivity },
  { tab: 'accounts', label: 'Accounts', Icon: IconUsers },
  { tab: 'api-keys', label: 'Groq keys', Icon: IconApiKeys },
  { tab: 'announcements', label: 'Announce', Icon: IconApiKeys },
]

function IconMore({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="5" cy="12" r="1.8" />
      <circle cx="12" cy="12" r="1.8" />
      <circle cx="19" cy="12" r="1.8" />
    </svg>
  )
}

function IconSun({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.75" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  )
}

function IconMoon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
    </svg>
  )
}

function IconLogout({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function IconSpark({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2L12 3z" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
    </svg>
  )
}

function IconShield({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6l8-3z" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
    </svg>
  )
}

type RecentDoc = { id: string; title: string; created_at: string; updated_at?: string; folder_id: string | null }

const RECENTS_LIMIT = 30

/** Small localStorage-backed boolean, for remembering open/closed sections. */
function usePersistentFlag(key: string, initial: boolean) {
  const [value, setValue] = useState(initial)
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(key)
      if (stored !== null) setValue(stored === '1')
    } catch {
      /* ignore */
    }
  }, [key])
  const update = (next: boolean) => {
    setValue(next)
    try {
      window.localStorage.setItem(key, next ? '1' : '0')
    } catch {
      /* ignore */
    }
  }
  return [value, update] as const
}

export default function Sidebar({
  isOpen = false,
  activeFolderId,
  onSelectFolder,
  onCreateFileInFolder,
}: SidebarProps) {
  const { data: session } = useSession()
  const { apiPath, sitePath } = useAppPaths()
  const { closeSidebar, toggleSidebar } = useSidebar()
  const { theme, toggleTheme } = useTheme()
  const router = useRouter()
  const [folders, setFolders] = useState<Folder[]>([])
  const [docs, setDocs] = useState<RecentDoc[]>([])
  const [fileCounts, setFileCounts] = useState<Record<string, number>>({ all: 0, unassigned: 0 })
  const [isCreating, setIsCreating] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const [createParentId, setCreateParentId] = useState<string | null>(null)
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [isAdmin, setIsAdmin] = useState(false)
  const [userPlan, setUserPlan] = useState<'free' | 'pro'>('free')
  const [shareFolder, setShareFolder] = useState<Folder | null>(null)
  const [folderMenuId, setFolderMenuId] = useState<string | null>(null)
  const [accountOpen, setAccountOpen] = useState(false)
  const [adminOpen, setAdminOpen] = useState(false)
  const [foldersOpen, setFoldersOpen] = usePersistentFlag('mdnest.sidebar.folders', true)
  const [recentsOpen, setRecentsOpen] = usePersistentFlag('mdnest.sidebar.recents', true)

  const isWorkspace = router.pathname === '/workspace'
  const isExplore = router.pathname === '/explore'
  const isShared = router.pathname.startsWith('/shared')
  const isAdminPage = router.pathname === '/admin'
  const adminTab = typeof router.query.tab === 'string' ? router.query.tab : 'overview'
  const activeDocId =
    (router.pathname === '/file/[id]' || router.pathname === '/edit/[id]') && typeof router.query.id === 'string'
      ? router.query.id
      : null

  const loadData = async () => {
    try {
      const [foldersRes, filesRes] = await Promise.all([
        fetch(apiPath('/folders')),
        fetch(apiPath('/user/files')),
      ])

      if (foldersRes.ok) {
        const data = await foldersRes.json()
        setFolders(data.folders || [])
      }

      if (filesRes.ok) {
        const data = await filesRes.json()
        const files: RecentDoc[] = data.files || []
        const counts: Record<string, number> = { all: files.length, unassigned: 0 }
        for (const file of files) {
          if (!file.folder_id) counts.unassigned += 1
          else counts[file.folder_id] = (counts[file.folder_id] || 0) + 1
        }
        setFileCounts(counts)
        setDocs(files)
      }
    } catch (error) {
      console.error('Failed to load sidebar data:', error)
    }
  }

  useEffect(() => {
    if (!session?.user) {
      setIsAdmin(false)
      setUserPlan('free')
      return
    }

    fetch(apiPath('/profile'))
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        setIsAdmin(!!data?.isAdmin)
        setUserPlan(data?.plan === 'pro' ? 'pro' : 'free')
      })
      .catch(() => {
        setIsAdmin(false)
        setUserPlan('free')
      })
  }, [session?.user?.id, apiPath])

  // Refresh on navigation so new / renamed / moved documents show up in Recents.
  useEffect(() => {
    if (session?.user) loadData()
    setFolderMenuId(null)
    setAccountOpen(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.id, router.pathname, router.query.id, router.query.folder])

  // Close popovers on Escape / outside click.
  useEffect(() => {
    if (!folderMenuId && !accountOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFolderMenuId(null)
        setAccountOpen(false)
      }
    }
    const onClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement
      if (!target.closest('[data-sidebar-popover]')) {
        setFolderMenuId(null)
        setAccountOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onClick)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mousedown', onClick)
    }
  }, [folderMenuId, accountOpen])

  const activeKey = useMemo(() => {
    if (!isWorkspace) return activeFolderId
    if (typeof router.query.folder === 'string') return router.query.folder
    return null
  }, [isWorkspace, activeFolderId, router.query.folder])

  const recentDocs = useMemo(
    () =>
      [...docs]
        .sort((a, b) => (b.updated_at || b.created_at).localeCompare(a.updated_at || a.created_at))
        .slice(0, RECENTS_LIMIT),
    [docs]
  )

  const afterNavigate = () => {
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 900px)').matches) {
      closeSidebar()
    }
  }

  const go = (path: string) => {
    router.push(sitePath(path))
    setAccountOpen(false)
    afterNavigate()
  }

  const goAdmin = (tab: AdminTab) => {
    const href = tab === 'overview' ? sitePath('/admin') : `${sitePath('/admin')}?tab=${tab}`
    router.push(href)
    setAccountOpen(false)
    afterNavigate()
  }

  const goWorkspace = (folderId: string | null) => {
    onSelectFolder(folderId)
    if (folderId === null) {
      router.push(sitePath('/workspace'))
    } else if (folderId === 'unassigned') {
      router.push(`${sitePath('/workspace')}?folder=unassigned`)
    } else {
      router.push(`${sitePath('/workspace')}?folder=${encodeURIComponent(folderId)}`)
    }
    afterNavigate()
  }

  const canAddFolder = canCreateFolder(userPlan, folders.length)

  const startCreateFolder = (parentId: string | null) => {
    if (!canAddFolder) {
      void alertMessage({ text: folderLimitMessage(userPlan), icon: 'warning' })
      return
    }
    setFoldersOpen(true)
    setCreateParentId(parentId)
    setNewFolderName('')
    setIsCreating(true)
    setFolderMenuId(null)
  }

  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) return

    try {
      const res = await fetch(apiPath('/folders'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newFolderName.trim(), parentId: createParentId }),
      })

      const data = await res.json().catch(() => ({}))

      if (res.ok) {
        setNewFolderName('')
        setIsCreating(false)
        if (createParentId) {
          const parent = createParentId
          setCollapsed((current) => {
            const next = new Set(current)
            next.delete(parent)
            return next
          })
        }
        setCreateParentId(null)
        await loadData()
        goWorkspace(data.folder.id)
        return
      }

      await alertMessage({ text: data.error || folderLimitMessage(userPlan), icon: 'warning' })
    } catch (error) {
      console.error('Failed to create folder:', error)
    }
  }

  const handleDeleteFolder = async (folder: Folder) => {
    setFolderMenuId(null)
    const ok = await confirmAction({
      title: 'Delete folder?',
      text: `Delete "${folder.name}"? Its documents and subfolders move up one level, nothing is deleted.`,
      confirmText: 'Delete folder',
      danger: true,
      icon: 'warning',
    })
    if (!ok) return

    try {
      const res = await fetch(apiPath(`/folders/${folder.id}`), { method: 'DELETE' })
      if (res.ok) {
        if (activeKey === folder.id) goWorkspace(null)
        await loadData()
      }
    } catch (error) {
      console.error('Failed to delete folder:', error)
    }
  }

  const startRename = (folder: Folder) => {
    setFolderMenuId(null)
    setRenamingId(folder.id)
    setRenameValue(folder.name)
  }

  const commitRename = async (folderId: string) => {
    const name = renameValue.trim()
    setRenamingId(null)
    if (!name) return

    try {
      const res = await fetch(apiPath(`/folders/${folderId}`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      })
      if (res.ok) await loadData()
    } catch (error) {
      console.error('Failed to rename folder:', error)
    }
  }

  const handleSignOut = async () => {
    await signOut()
    window.location.href = sitePath('/')
  }

  if (!session?.user) return null

  const userInitial = (session.user.name || session.user.email || 'U')[0].toUpperCase()
  const displayName = session.user.name || session.user.email?.split('@')[0] || 'Account'

  return (
    <aside className={`workspace-sidebar${isOpen ? ' is-open' : ''}`}>
      <div className="sidebar-top">
        <Link href={sitePath('/')} className="sidebar-brand" onClick={afterNavigate}>
          md-nest
        </Link>
        <div className="sidebar-top-actions">
          <button
            type="button"
            className="sidebar-icon-btn sidebar-collapse-btn"
            onClick={toggleSidebar}
            aria-label="Close sidebar"
            title="Close sidebar"
          >
            <IconCollapse />
          </button>
        </div>
      </div>

      <nav className="sidebar-menu sidebar-menu-compact" aria-label="Main">
        <Link href={sitePath('/')} className="sidebar-menu-item" onClick={afterNavigate}>
          <IconPlus size={18} />
          <span>New document</span>
        </Link>
        <button
          type="button"
          className="sidebar-menu-item"
          onClick={() => {
            router.push(`${sitePath('/workspace')}?focusSearch=1`)
            afterNavigate()
          }}
        >
          <IconSearch />
          <span>Search</span>
        </button>
        <button
          type="button"
          className={`sidebar-menu-item${isWorkspace && !activeKey ? ' is-active' : ''}`}
          onClick={() => goWorkspace(null)}
        >
          <IconDocs />
          <span>Documents</span>
          <span className="sidebar-menu-meta">{fileCounts.all}</span>
        </button>
        <button
          type="button"
          className={`sidebar-menu-item${isShared ? ' is-active' : ''}`}
          onClick={() => go('/shared')}
        >
          <IconShare size={18} />
          <span>Shared with me</span>
        </button>
        <button
          type="button"
          className={`sidebar-menu-item${isExplore ? ' is-active' : ''}`}
          onClick={() => go('/explore')}
        >
          <IconExplore />
          <span>Explore</span>
        </button>
      </nav>

      <div className="sidebar-scroll">
        {/* ---------- Folders (foldable) ---------- */}
        <div className="sidebar-section">
          <div className="sidebar-section-head">
            <button
              type="button"
              className="sidebar-section-toggle"
              onClick={() => setFoldersOpen(!foldersOpen)}
              aria-expanded={foldersOpen}
            >
              <span>Folders</span>
              <IconChevron open={foldersOpen} size={11} />
            </button>
            <button
              type="button"
              className="sidebar-icon-btn"
              onClick={() => (isCreating && createParentId === null ? setIsCreating(false) : startCreateFolder(null))}
              title={canAddFolder ? 'New folder' : folderLimitMessage(userPlan)}
              aria-label="New folder"
            >
              <IconPlus size={14} />
            </button>
          </div>

          {foldersOpen && (
            <>
              {isCreating && (
                <div className="sidebar-create">
                  <input
                    type="text"
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleCreateFolder()
                      if (e.key === 'Escape') {
                        setIsCreating(false)
                        setNewFolderName('')
                        setCreateParentId(null)
                      }
                    }}
                    placeholder={
                      createParentId
                        ? `Inside “${folders.find((item) => item.id === createParentId)?.name || 'folder'}”`
                        : 'Folder name'
                    }
                    autoFocus
                  />
                  <button type="button" className="sidebar-create-btn" onClick={handleCreateFolder}>
                    Add
                  </button>
                </div>
              )}

              <div className="sidebar-folder-list">
                {folders.length === 0 && !isCreating ? (
                  <button type="button" className="sidebar-empty sidebar-empty-action" onClick={() => startCreateFolder(null)}>
                    + Create your first folder
                  </button>
                ) : (
                  flattenTree(folders, { collapsed }).map((folder) => {
                    const isActive = activeKey === folder.id
                    const isRenaming = renamingId === folder.id
                    const isOpenFolder = !collapsed.has(folder.id)
                    const indent = folder.depth * 14
                    const menuOpen = folderMenuId === folder.id

                    if (isRenaming) {
                      return (
                        <div key={folder.id} className="sidebar-folder-item is-renaming" style={{ marginLeft: indent }}>
                          <input
                            className="sidebar-rename-input"
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitRename(folder.id)
                              if (e.key === 'Escape') setRenamingId(null)
                            }}
                            onBlur={() => commitRename(folder.id)}
                            autoFocus
                          />
                        </div>
                      )
                    }

                    return (
                      <div
                        key={folder.id}
                        className={`sidebar-folder-item${isActive ? ' is-active' : ''}${menuOpen ? ' menu-open' : ''}`}
                        style={{ marginLeft: indent, gridTemplateColumns: '18px minmax(0, 1fr) auto', position: 'relative' }}
                      >
                        {folder.hasChildren ? (
                          <button
                            type="button"
                            className="sidebar-icon-btn"
                            style={{ width: 18, minWidth: 18, padding: 0 }}
                            aria-label={isOpenFolder ? `Collapse ${folder.name}` : `Expand ${folder.name}`}
                            aria-expanded={isOpenFolder}
                            onClick={() =>
                              setCollapsed((current) => {
                                const next = new Set(current)
                                if (next.has(folder.id)) next.delete(folder.id)
                                else next.add(folder.id)
                                return next
                              })
                            }
                          >
                            <IconChevron open={isOpenFolder} />
                          </button>
                        ) : (
                          <span aria-hidden="true" />
                        )}
                        <button
                          type="button"
                          className="sidebar-folder-main"
                          style={{ paddingLeft: 4 }}
                          onClick={() => goWorkspace(folder.id)}
                        >
                          <span className="sidebar-folder-leading">
                            <IconFolder size={16} />
                            <span className="sidebar-folder-name">{folder.name}</span>
                          </span>
                          <span className="sidebar-count sidebar-folder-count">{fileCounts[folder.id] || 0}</span>
                        </button>
                        <div className="sidebar-folder-actions" data-sidebar-popover>
                          <button
                            type="button"
                            className="sidebar-icon-btn"
                            title="Folder options"
                            aria-label={`Options for ${folder.name}`}
                            aria-haspopup="menu"
                            aria-expanded={menuOpen}
                            onClick={() => setFolderMenuId(menuOpen ? null : folder.id)}
                          >
                            <IconMore />
                          </button>
                          {menuOpen && (
                            <div className="sidebar-popover sidebar-popover-right" role="menu">
                              {onCreateFileInFolder && (
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setFolderMenuId(null)
                                    onCreateFileInFolder(folder.id)
                                    afterNavigate()
                                  }}
                                >
                                  <IconCompose size={15} /> New document here
                                </button>
                              )}
                              <button type="button" role="menuitem" onClick={() => startCreateFolder(folder.id)}>
                                <IconFolderPlus size={15} /> New folder inside
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setFolderMenuId(null)
                                  setShareFolder(folder)
                                }}
                              >
                                <IconShare size={15} /> Share
                              </button>
                              <button type="button" role="menuitem" onClick={() => startRename(folder)}>
                                <IconEdit size={15} /> Rename
                              </button>
                              <div className="sidebar-popover-divider" />
                              <button type="button" role="menuitem" className="danger" onClick={() => handleDeleteFolder(folder)}>
                                <IconTrash size={15} /> Delete
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })
                )}
              </div>
            </>
          )}
        </div>

        {/* ---------- Recents: just documents, like a chat list ---------- */}
        <div className="sidebar-section">
          <div className="sidebar-section-head">
            <button
              type="button"
              className="sidebar-section-toggle"
              onClick={() => setRecentsOpen(!recentsOpen)}
              aria-expanded={recentsOpen}
            >
              <span>Recents</span>
              <IconChevron open={recentsOpen} size={11} />
            </button>
          </div>

          {recentsOpen && (
            <div className="sidebar-doc-list">
              {recentDocs.length === 0 ? (
                <p className="sidebar-empty">No documents yet</p>
              ) : (
                recentDocs.map((doc) => (
                  <Link
                    key={doc.id}
                    href={sitePath(`/file/${doc.id}`)}
                    className={`sidebar-doc-item${activeDocId === doc.id ? ' is-active' : ''}`}
                    onClick={afterNavigate}
                    title={doc.title || 'Untitled'}
                  >
                    {doc.title || 'Untitled'}
                  </Link>
                ))
              )}
              {docs.length > RECENTS_LIMIT && (
                <button type="button" className="sidebar-doc-item sidebar-view-all" onClick={() => goWorkspace(null)}>
                  View all
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <ShareAccessDialog
        open={!!shareFolder}
        folder={shareFolder ? { id: shareFolder.id, name: shareFolder.name } : null}
        onClose={() => setShareFolder(null)}
      />

      {/* ---------- Account: settings & everything else folded into one menu ---------- */}
      <div className="sidebar-footer" data-sidebar-popover style={{ position: 'relative' }}>
        {accountOpen && (
          <div className="sidebar-popover sidebar-popover-up" role="menu">
            <div className="sidebar-popover-header">
              <span className="sidebar-user-name">{session.user.name || displayName}</span>
              <span className="sidebar-user-plan">{session.user.email}</span>
            </div>
            <button type="button" role="menuitem" onClick={() => go('/dashboard')}>
              <IconDashboard size={15} /> Dashboard
            </button>
            <button type="button" role="menuitem" onClick={() => go('/settings')}>
              <IconSettings size={15} /> Settings
            </button>
            <button type="button" role="menuitem" onClick={() => go('/pricing')}>
              <IconSpark size={15} /> {userPlan === 'pro' ? 'Your plan' : 'Upgrade to Pro'}
            </button>
            <button type="button" role="menuitem" onClick={toggleTheme}>
              {theme === 'light' ? <IconMoon size={15} /> : <IconSun size={15} />}
              {theme === 'light' ? 'Dark mode' : 'Light mode'}
            </button>
            {isAdmin && (
              <>
                <div className="sidebar-popover-divider" />
                <button
                  type="button"
                  role="menuitem"
                  aria-expanded={adminOpen}
                  onClick={() => setAdminOpen((open) => !open)}
                >
                  <IconShield size={15} /> Admin
                  <span style={{ marginLeft: 'auto' }}>
                    <IconChevron open={adminOpen} size={11} />
                  </span>
                </button>
                {adminOpen &&
                  adminNav.map(({ tab, label, Icon }) => {
                    const isActive = isAdminPage && (adminTab === tab || (tab === 'overview' && !router.query.tab))
                    return (
                      <button
                        key={tab}
                        type="button"
                        role="menuitem"
                        className={`sidebar-popover-sub${isActive ? ' is-active' : ''}`}
                        onClick={() => goAdmin(tab)}
                      >
                        <Icon /> {label}
                      </button>
                    )
                  })}
              </>
            )}
            <div className="sidebar-popover-divider" />
            <button type="button" role="menuitem" onClick={handleSignOut}>
              <IconLogout size={15} /> Sign out
            </button>
          </div>
        )}

        <button
          type="button"
          className={`sidebar-user-card${accountOpen ? ' is-open' : ''}`}
          onClick={() => setAccountOpen((open) => !open)}
          aria-haspopup="menu"
          aria-expanded={accountOpen}
        >
          {session.user.image ? (
            <img src={session.user.image} alt="" className="sidebar-user-avatar" />
          ) : (
            <span className="sidebar-user-avatar placeholder">{userInitial}</span>
          )}
          <span className="sidebar-user-copy">
            <span className="sidebar-user-name">{displayName}</span>
            <span className="sidebar-user-plan">{userPlan === 'pro' ? 'Pro plan' : 'Free plan'}</span>
          </span>
          <IconChevron open={accountOpen} size={12} />
        </button>
      </div>
    </aside>
  )
}
