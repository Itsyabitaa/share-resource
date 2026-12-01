import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/router'
import { useSession } from '../../lib/auth-client'
import { useTheme } from '../../lib/ThemeContext'
import { useAppPaths } from '../../lib/appPaths'

type IncomingShare = {
  id: string
  owner_name: string | null
  owner_email: string
  folder_id: string | null
  folder_name: string | null
  created_at: string
}

type OutgoingShare = {
  id: string
  folder_id: string | null
  folder_name: string | null
  recipient_email: string
  recipient_name: string | null
  recipient_registered: boolean
  accepted: boolean
}

export default function SharedIndexPage() {
  const { data: session, isPending } = useSession()
  const { colors } = useTheme()
  const { apiPath, sitePath } = useAppPaths()
  const router = useRouter()
  const [incoming, setIncoming] = useState<IncomingShare[]>([])
  const [outgoing, setOutgoing] = useState<OutgoingShare[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!isPending && !session) {
      router.push(`${sitePath('/login')}?redirect=${encodeURIComponent('/shared')}`)
    }
  }, [session, isPending, router, sitePath])

  useEffect(() => {
    if (!session?.user) return
    fetch(apiPath('/shares'))
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        setIncoming(data?.incoming || [])
        setOutgoing(data?.outgoing || [])
      })
      .finally(() => setLoading(false))
  }, [session?.user?.id, apiPath])

  const revoke = async (id: string) => {
    const res = await fetch(apiPath(`/shares/${id}`), { method: 'DELETE' })
    if (res.ok) setOutgoing((current) => current.filter((share) => share.id !== id))
  }

  if (!session) return null

  const cardStyle = { borderColor: colors.border, background: colors.cardBackground }

  return (
    <div className="page-shell wide workspace-page" style={{ color: colors.text }}>
      <header className="workspace-header">
        <div>
          <p className="composer-kicker">Sharing</p>
          <h1 className="page-title">Shared with me</h1>
          <p className="page-subtitle">Workspaces and folders other people gave you access to.</p>
        </div>
      </header>

      {loading ? (
        <p className="workspace-empty-hint">Loading…</p>
      ) : (
        <>
          {incoming.length === 0 ? (
            <div className="workspace-empty" style={cardStyle}>
              <h2>Nothing shared yet</h2>
              <p>When someone shares a folder or workspace with {session.user.email}, it shows up here.</p>
            </div>
          ) : (
            <div className="workspace-doc-grid">
              {incoming.map((share) => (
                <article key={share.id} className="workspace-doc-card" style={cardStyle}>
                  <Link href={sitePath(`/shared/${share.id}`)} className="workspace-doc-title">
                    {share.folder_id ? share.folder_name || 'Shared folder' : `${share.owner_name || share.owner_email}'s workspace`}
                  </Link>
                  <div className="workspace-doc-meta">
                    <span className="workspace-pill">{share.folder_id ? 'Folder' : 'Workspace'}</span>
                    <span className="workspace-pill muted">From {share.owner_name || share.owner_email}</span>
                  </div>
                </article>
              ))}
            </div>
          )}

          <h2 style={{ marginTop: 40 }}>Shared by me</h2>
          {outgoing.length === 0 ? (
            <p className="workspace-empty-hint">
              You haven't shared anything. Use "Share workspace" or "Share folder" in your{' '}
              <Link href={sitePath('/workspace')}>workspace</Link>.
            </p>
          ) : (
            <div className="workspace-doc-grid">
              {outgoing.map((share) => (
                <article key={share.id} className="workspace-doc-card" style={cardStyle}>
                  <span className="workspace-doc-title">{share.recipient_name || share.recipient_email}</span>
                  <div className="workspace-doc-meta">
                    <span className="workspace-pill">
                      {share.folder_id ? `Folder: ${share.folder_name || 'Untitled'}` : 'Whole workspace'}
                    </span>
                    {!share.accepted && <span className="workspace-pill muted">Invite pending</span>}
                  </div>
                  <div className="workspace-doc-actions">
                    <button type="button" className="header-btn" onClick={() => revoke(share.id)}>
                      Remove access
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
