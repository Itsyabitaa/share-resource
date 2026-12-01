import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTheme } from '../lib/ThemeContext'
import { useAppPaths } from '../lib/appPaths'

type OutgoingShare = {
  id: string
  folder_id: string | null
  recipient_email: string
  recipient_name: string | null
  recipient_registered: boolean
  accepted: boolean
  invite_token: string
  created_at: string
}

type Props = {
  open: boolean
  onClose: () => void
  /** null = share the whole workspace */
  folder: { id: string; name: string } | null
}

export default function ShareAccessDialog({ open, onClose, folder }: Props) {
  const { colors } = useTheme()
  const { apiPath, sitePath } = useAppPaths()
  const [shares, setShares] = useState<OutgoingShare[]>([])
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)

  const folderId = folder?.id ?? null
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const inviteLink = (share: OutgoingShare) =>
    `${window.location.origin}${sitePath(`/shared/${share.id}`)}?invite=${share.invite_token}`

  const copyInvite = async (share: OutgoingShare) => {
    try {
      await navigator.clipboard.writeText(inviteLink(share))
      setCopiedId(share.id)
      setTimeout(() => setCopiedId((current) => (current === share.id ? null : current)), 2000)
    } catch {
      setMessage({ kind: 'error', text: 'Could not copy. Link: ' + inviteLink(share) })
    }
  }

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch(apiPath('/shares'))
      if (res.ok) {
        const data = await res.json()
        setShares(data.outgoing || [])
      }
    } finally {
      setLoading(false)
    }
  }, [apiPath])

  useEffect(() => {
    if (open) {
      setMessage(null)
      setEmail('')
      load()
    }
  }, [open, load])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const scoped = useMemo(
    () => shares.filter((share) => (share.folder_id || null) === folderId),
    [shares, folderId]
  )

  const handleInvite = async (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!email.trim() || busy) return
    setBusy(true)
    setMessage(null)
    try {
      const res = await fetch(apiPath('/shares'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), folderId }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setMessage({ kind: 'error', text: data.error || 'Could not share' })
        return
      }
      setEmail('')
      setMessage({
        kind: 'ok',
        text: !data.created
          ? 'This person already has access.'
          : data.share?.accepted
            ? data.emailSent
              ? 'Shared. They can open it from "Shared with me", and we emailed them too.'
              : 'Shared. They can open it from "Shared with me".'
            : data.emailSent
              ? 'Invite sent. They get access after opening the email link with that address.'
              : 'Invite created, but no email was sent. Use "Copy invite link" below and send it to them.',
      })
      load()
    } finally {
      setBusy(false)
    }
  }

  const handleRevoke = async (id: string) => {
    const res = await fetch(apiPath(`/shares/${id}`), { method: 'DELETE' })
    if (res.ok) {
      setShares((current) => current.filter((share) => share.id !== id))
    } else {
      setMessage({ kind: 'error', text: 'Could not remove access' })
    }
  }

  if (!open) return null

  const title = folder ? `Share "${folder.name}"` : 'Share your workspace'
  const description = folder
    ? 'People you add can view every document in this folder, including private ones. Only you can edit.'
    : 'People you add can view every document in your workspace, including private ones. Only you can edit.'

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.55)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
        padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 480,
          background: colors.cardBackground,
          color: colors.text,
          border: `1px solid ${colors.border}`,
          borderRadius: 16,
          padding: 24,
          boxShadow: colors.shadow,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.25rem' }}>{title}</h2>
            <p style={{ margin: '6px 0 0', fontSize: '0.9rem', color: colors.secondary, lineHeight: 1.5 }}>
              {description}
            </p>
          </div>
          <button type="button" className="header-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <form onSubmit={handleInvite} style={{ display: 'flex', gap: 8 }}>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            autoFocus
            className="workspace-search"
            style={{ flex: 1, borderColor: colors.border, background: colors.inputBackground, color: colors.text }}
          />
          <button type="submit" className="header-btn primary" disabled={busy || !email.trim()}>
            {busy ? 'Sharing…' : 'Share'}
          </button>
        </form>

        {message && (
          <p
            style={{
              margin: 0,
              fontSize: '0.88rem',
              color: message.kind === 'error' ? '#b91c1c' : colors.primary,
            }}
          >
            {message.text}
          </p>
        )}

        <div>
          <div className="workspace-folder-divider" style={{ padding: 0 }}>People with access</div>
          {loading ? (
            <p className="workspace-empty-hint">Loading…</p>
          ) : scoped.length === 0 ? (
            <p className="workspace-empty-hint" style={{ margin: '8px 0 0' }}>
              Only you can see this right now.
            </p>
          ) : (
            <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {scoped.map((share) => (
                <li
                  key={share.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    padding: '8px 10px',
                    borderRadius: 10,
                    border: `1px solid ${colors.border}`,
                  }}
                >
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {share.recipient_name || share.recipient_email}
                    </span>
                    <span style={{ display: 'block', fontSize: '0.8rem', color: colors.secondary }}>
                      {share.recipient_name ? `${share.recipient_email} · ` : ''}
                      {share.accepted
                        ? 'Can view'
                        : share.recipient_registered
                          ? 'Invite pending'
                          : 'Invite pending · not signed up yet'}
                    </span>
                  </span>
                  <span style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    {!share.accepted && (
                      <button type="button" className="header-btn" onClick={() => copyInvite(share)}>
                        {copiedId === share.id ? 'Copied' : 'Copy invite link'}
                      </button>
                    )}
                    <button type="button" className="header-btn" onClick={() => handleRevoke(share.id)}>
                      Remove
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}
