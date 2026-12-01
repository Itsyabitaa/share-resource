import { useEffect, useMemo, useState, type ReactElement } from 'react'
import type { GetServerSideProps } from 'next'
import Head from 'next/head'
import Link from 'next/link'
import { useRouter } from 'next/router'
import MarkdownDocument from '../../components/MarkdownDocument'
import { useAppPaths } from '../../lib/appPaths'
import { childrenMap } from '../../lib/folderTree'

type TreeFolder = { id: string; name: string; parent_id: string | null }
type LinkDoc = { id: string; title: string; folder_id: string | null; updated_at: string }
type OpenDoc = {
  id: string
  title: string
  author: string | null
  created_at: string
  updated_at: string
  folder_id: string | null
  content: string
}

type Props = {
  token: string
  folder: { id: string; name: string; ownerName: string | null }
  folders: TreeFolder[]
  files: LinkDoc[]
  doc: OpenDoc | null
  docMissing: boolean
}

export const getServerSideProps: GetServerSideProps<Props> = async (context) => {
  const { getFolderByToken, getLinkedFolderContents, getLinkedDocument } = await import('../../lib/folderLinks')
  const token = typeof context.params?.token === 'string' ? context.params.token : ''
  const folder = await getFolderByToken(token).catch(() => undefined)
  if (!folder) return { notFound: true }

  context.res.setHeader('X-Robots-Tag', 'noindex, nofollow')

  const contents = await getLinkedFolderContents(folder)
  const folderIds = new Set(contents.folders.map((item) => item.id))
  const docId = typeof context.query.doc === 'string' ? context.query.doc : ''
  const doc = docId ? await getLinkedDocument(folder, folderIds, docId).catch(() => null) : null

  return {
    props: {
      token,
      folder: { id: folder.id, name: folder.name, ownerName: folder.owner_name || null },
      folders: contents.folders.map((item) => ({ id: item.id, name: item.name, parent_id: item.parent_id ?? null })),
      files: contents.files.map((file) => ({
        id: file.id,
        title: file.title,
        folder_id: file.folder_id,
        updated_at: file.updated_at,
      })),
      doc,
      docMissing: !!docId && !doc,
    },
  }
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function FolderIcon({ open = false }: { open?: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      {open ? (
        <path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v1H7.5a2 2 0 0 0-1.9 1.4L3 19V7zM5.6 11.4A2 2 0 0 1 7.5 10H22l-2.6 8.6A2 2 0 0 1 17.5 20H3l2.6-8.6z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      ) : (
        <path d="M3 7a2 2 0 0 1 2-2h5l2 2h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      )}
    </svg>
  )
}

function DocIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M14 3v5h5M8.5 13h7M8.5 17h5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      style={{ transform: open ? 'rotate(90deg)' : 'none', transition: 'transform 0.15s ease' }}
    >
      <path d="M9 6l6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export default function FolderLinkPage({ token, folder, folders, files, doc, docMissing }: Props) {
  const router = useRouter()
  const { sitePath } = useAppPaths()
  const [search, setSearch] = useState('')
  const [closed, setClosed] = useState<Set<string>>(() => new Set())
  const [explorerOpen, setExplorerOpen] = useState(false)
  const [copied, setCopied] = useState(false)

  const basePath = sitePath(`/f/${token}`)
  const docHref = (id: string) => `${basePath}?doc=${encodeURIComponent(id)}`

  // Close the mobile explorer after picking a document.
  useEffect(() => setExplorerOpen(false), [doc?.id])

  const kids = useMemo(() => childrenMap(folders), [folders])
  const docsByFolder = useMemo(() => {
    const map = new Map<string, LinkDoc[]>()
    for (const file of files) {
      const key = file.folder_id || folder.id
      const list = map.get(key) || []
      list.push(file)
      map.set(key, list)
    }
    map.forEach((list) => list.sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true })))
    return map
  }, [files, folder.id])

  // Reading order (depth-first, same as the tree) for previous / next.
  const orderedDocs = useMemo(() => {
    const out: LinkDoc[] = []
    const walk = (folderId: string) => {
      out.push(...(docsByFolder.get(folderId) || []))
      for (const child of kids.get(folderId) || []) walk(child.id)
    }
    walk(folder.id)
    return out
  }, [docsByFolder, kids, folder.id])

  const folderNames = useMemo(() => new Map(folders.map((item) => [item.id, item.name])), [folders])
  const query = search.trim().toLowerCase()
  const matches = query ? orderedDocs.filter((file) => file.title.toLowerCase().includes(query)) : []

  const position = doc ? orderedDocs.findIndex((file) => file.id === doc.id) : -1
  const prevDoc = position > 0 ? orderedDocs[position - 1] : null
  const nextDoc = position >= 0 && position < orderedDocs.length - 1 ? orderedDocs[position + 1] : null

  const toggle = (id: string) =>
    setClosed((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${basePath}`)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      /* ignore */
    }
  }

  const renderDocs = (folderId: string, depth: number) =>
    (docsByFolder.get(folderId) || []).map((file) => (
      <Link
        key={file.id}
        href={docHref(file.id)}
        className={`flink-node flink-doc${doc?.id === file.id ? ' is-active' : ''}`}
        style={{ paddingLeft: 10 + depth * 16 }}
        scroll={false}
      >
        <DocIcon />
        <span>{file.title || 'Untitled'}</span>
      </Link>
    ))

  const renderFolder = (item: TreeFolder, depth: number): ReactElement => {
    const isOpen = !closed.has(item.id)
    return (
      <div key={item.id}>
        <button
          type="button"
          className="flink-node flink-folder"
          style={{ paddingLeft: 4 + depth * 16 }}
          onClick={() => toggle(item.id)}
          aria-expanded={isOpen}
        >
          <Chevron open={isOpen} />
          <FolderIcon open={isOpen} />
          <span>{item.name}</span>
        </button>
        {isOpen && (
          <>
            {(kids.get(item.id) || []).map((child) => renderFolder(child, depth + 1))}
            {renderDocs(item.id, depth + 1)}
          </>
        )}
      </div>
    )
  }

  const rootSubfolders = kids.get(folder.id) || []
  const rootDocs = docsByFolder.get(folder.id) || []
  const totalDocs = files.length

  return (
    <div className="flink-page">
      <Head>
        <title>{doc ? `${doc.title} · ${folder.name}` : folder.name} · md-nest</title>
        <meta name="robots" content="noindex, nofollow" />
      </Head>

      <aside className={`flink-explorer${explorerOpen ? ' is-open' : ''}`}>
        <div className="flink-explorer-head">
          <Link href={basePath} className="flink-folder-title" scroll={false}>
            <FolderIcon open />
            <span>{folder.name}</span>
          </Link>
          <p className="flink-sub">
            {folder.ownerName ? `Shared by ${folder.ownerName} · ` : ''}View only · {totalDocs} document{totalDocs === 1 ? '' : 's'}
          </p>
          <input
            className="flink-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search in this folder…"
            aria-label="Search documents in this folder"
          />
        </div>

        <nav className="flink-tree" aria-label="Folder contents">
          {query ? (
            matches.length === 0 ? (
              <p className="flink-empty">No matches.</p>
            ) : (
              matches.map((file) => (
                <Link
                  key={file.id}
                  href={docHref(file.id)}
                  className={`flink-node flink-doc${doc?.id === file.id ? ' is-active' : ''}`}
                  scroll={false}
                >
                  <DocIcon />
                  <span>
                    {file.title || 'Untitled'}
                    {file.folder_id && file.folder_id !== folder.id && (
                      <em className="flink-node-path">{folderNames.get(file.folder_id)}</em>
                    )}
                  </span>
                </Link>
              ))
            )
          ) : totalDocs === 0 && rootSubfolders.length === 0 ? (
            <p className="flink-empty">This folder is empty.</p>
          ) : (
            <>
              {rootSubfolders.map((child) => renderFolder(child, 0))}
              {renderDocs(folder.id, 0)}
            </>
          )}
        </nav>
      </aside>

      <main className="flink-main">
        <div className="flink-toolbar">
          <button type="button" className="header-btn flink-explorer-toggle" onClick={() => setExplorerOpen((open) => !open)}>
            {explorerOpen ? 'Close' : 'Browse folder'}
          </button>
          <span className="flink-crumbs">
            <Link href={basePath} scroll={false}>{folder.name}</Link>
            {doc?.folder_id && doc.folder_id !== folder.id && <> / {folderNames.get(doc.folder_id)}</>}
            {doc && <> / <strong>{doc.title}</strong></>}
          </span>
          <button type="button" className="header-btn" onClick={copyLink}>
            {copied ? 'Link copied' : 'Copy link'}
          </button>
        </div>

        {docMissing && (
          <div className="flink-notice">That document isn't in this folder anymore, or it has expired.</div>
        )}

        {doc ? (
          <article className="flink-reader">
            <header className="paper-mast">
              <h1 className="paper-title">{doc.title}</h1>
              <p className="paper-meta">
                {doc.author && <span>{doc.author}</span>}
                <span>Updated {formatDate(doc.updated_at)}</span>
              </p>
            </header>
            <div className="doc-card">
              <MarkdownDocument markdown={doc.content} omitMatchingTitle={doc.title} />
            </div>
            <nav className="flink-pager" aria-label="Previous and next document">
              {prevDoc ? (
                <Link href={docHref(prevDoc.id)} className="flink-pager-link">
                  <small>Previous</small>
                  <span>{prevDoc.title}</span>
                </Link>
              ) : <span />}
              {nextDoc ? (
                <Link href={docHref(nextDoc.id)} className="flink-pager-link is-next">
                  <small>Next</small>
                  <span>{nextDoc.title}</span>
                </Link>
              ) : <span />}
            </nav>
          </article>
        ) : (
          <section className="flink-overview">
            <p className="composer-kicker">Shared folder · view only</p>
            <h1 className="page-title">{folder.name}</h1>
            <p className="page-subtitle">
              {folder.ownerName ? `${folder.ownerName} shared this folder with a link. ` : ''}
              Open any document to start reading.
            </p>

            {rootSubfolders.length > 0 && (
              <div className="flink-grid">
                {rootSubfolders.map((child) => {
                  const count = (docsByFolder.get(child.id) || []).length
                  return (
                    <button
                      key={child.id}
                      type="button"
                      className="flink-card"
                      onClick={() => {
                        setClosed((current) => {
                          const next = new Set(current)
                          next.delete(child.id)
                          return next
                        })
                        const first = orderedDocs.find((file) => file.folder_id === child.id)
                        if (first) router.push(docHref(first.id), undefined, { scroll: false })
                        else setExplorerOpen(true)
                      }}
                    >
                      <FolderIcon />
                      <strong>{child.name}</strong>
                      <small>{count} document{count === 1 ? '' : 's'}</small>
                    </button>
                  )
                })}
              </div>
            )}

            {rootDocs.length > 0 && (
              <div className="flink-grid">
                {rootDocs.map((file) => (
                  <Link key={file.id} href={docHref(file.id)} className="flink-card" scroll={false}>
                    <DocIcon />
                    <strong>{file.title || 'Untitled'}</strong>
                    <small>Updated {formatDate(file.updated_at)}</small>
                  </Link>
                ))}
              </div>
            )}

            {totalDocs === 0 && <p className="flink-empty">There are no documents in this folder yet.</p>}
          </section>
        )}
      </main>
    </div>
  )
}
