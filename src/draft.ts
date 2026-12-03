import type { CodeFile, Entry, Reference } from './types'
import { normalizeUrl } from './media'

/** A component that hasn't been saved yet: a paste, a drop or a capture from the extension. */
export interface Draft {
  image?: Blob
  clip?: Blob
  url?: string
  name?: string
  files?: CodeFile[]
  dependencies?: string[]
  installCommand?: string
  reference?: Reference | null
}

/** Draft parts that carry over when a capture is added to an entry that already exists. */
export type MergeParts = Pick<Draft, 'clip' | 'files' | 'dependencies' | 'installCommand' | 'reference'>

const sameCode = (a: string, b: string) => a.trim() === b.trim()

/** An existing entry's fields with the new parts added, keeping what the entry already has. */
export function mergeInto(e: Entry, m: MergeParts) {
  const files = [...e.files]
  for (const f of m.files ?? []) if (f.content.trim() && !files.some((x) => sameCode(x.content, f.content))) files.push(f)
  return {
    files,
    dependencies: Array.from(new Set([...e.dependencies, ...(m.dependencies ?? [])])),
    installCommand: e.installCommand || m.installCommand || '',
    reference: e.reference ?? m.reference ?? null,
    clip: e.clip ?? m.clip ?? null,
  }
}

/** Address used to spot the same page saved twice: no hash, no trailing slash, no www. */
export function pageKey(url: string) {
  const n = normalizeUrl(url)
  if (!n) return ''
  try {
    const u = new URL(n)
    return `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}${u.search}`.toLowerCase()
  } catch {
    return ''
  }
}

/** Code short enough to be boilerplate (an import line, say) doesn't count as a match. */
const MIN_CODE = 40

/** An existing entry with the same page or the same code, if any. */
export function findDuplicate(entries: Entry[], url: string, files: CodeFile[], skipId?: string): Entry | null {
  const key = pageKey(url)
  const code = files.map((f) => f.content.trim()).filter((c) => c.length >= MIN_CODE)
  for (const e of entries) {
    if (e.id === skipId) continue
    if (key && pageKey(e.sourceUrl) === key) return e
    if (code.length && e.files.some((f) => code.includes(f.content.trim()))) return e
  }
  return null
}
