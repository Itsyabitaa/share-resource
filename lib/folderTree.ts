/**
 * Helpers for nested folders (folders inside folders). Safe on client and server.
 */

export type TreeFolder = {
  id: string
  name: string
  parent_id?: string | null
}

export type FlatFolder<T extends TreeFolder> = T & { depth: number; hasChildren: boolean }

/** Map of parentId ("" for top level) -> children, sorted by name. Orphans go top level. */
export function childrenMap<T extends TreeFolder>(folders: T[]): Map<string, T[]> {
  const ids = new Set(folders.map((folder) => folder.id))
  const map = new Map<string, T[]>()
  for (const folder of folders) {
    const parent = folder.parent_id && ids.has(folder.parent_id) ? folder.parent_id : ''
    const list = map.get(parent) || []
    list.push(folder)
    map.set(parent, list)
  }
  map.forEach((list) => list.sort((a, b) => a.name.localeCompare(b.name)))
  return map
}

/**
 * Depth-first flattening for rendering indented lists.
 * `collapsed` hides the children of those folder ids.
 */
export function flattenTree<T extends TreeFolder>(
  folders: T[],
  options: { rootId?: string | null; collapsed?: Set<string> } = {}
): FlatFolder<T>[] {
  const map = childrenMap(folders)
  const out: FlatFolder<T>[] = []
  const seen = new Set<string>()

  const walk = (parentKey: string, depth: number) => {
    for (const folder of map.get(parentKey) || []) {
      if (seen.has(folder.id)) continue
      seen.add(folder.id)
      const hasChildren = (map.get(folder.id) || []).length > 0
      out.push({ ...folder, depth, hasChildren })
      if (hasChildren && !options.collapsed?.has(folder.id)) walk(folder.id, depth + 1)
    }
  }

  if (options.rootId) {
    const root = folders.find((folder) => folder.id === options.rootId)
    if (root) {
      seen.add(root.id)
      const hasChildren = (map.get(root.id) || []).length > 0
      out.push({ ...root, depth: 0, hasChildren })
      if (hasChildren && !options.collapsed?.has(root.id)) walk(root.id, 1)
    }
  } else {
    walk('', 0)
  }
  return out
}

/** The folder itself plus every folder nested inside it. */
export function descendantIds<T extends TreeFolder>(folders: T[], rootId: string): Set<string> {
  const map = childrenMap(folders)
  const result = new Set<string>([rootId])
  const stack = [rootId]
  while (stack.length) {
    const current = stack.pop()!
    for (const child of map.get(current) || []) {
      if (!result.has(child.id)) {
        result.add(child.id)
        stack.push(child.id)
      }
    }
  }
  return result
}

/** Path from the top-level folder down to `folderId` (inclusive). */
export function folderPath<T extends TreeFolder>(folders: T[], folderId: string | null): T[] {
  const byId = new Map(folders.map((folder) => [folder.id, folder]))
  const path: T[] = []
  const seen = new Set<string>()
  let current = folderId ? byId.get(folderId) : undefined
  while (current && !seen.has(current.id)) {
    seen.add(current.id)
    path.unshift(current)
    current = current.parent_id ? byId.get(current.parent_id) : undefined
  }
  return path
}

/** Label with indentation, for <select> options. */
export function indentLabel(name: string, depth: number) {
  return `${'   '.repeat(depth)}${depth ? '↳ ' : ''}${name}`
}
