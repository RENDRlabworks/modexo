import type { CodeFile, Entry, Project } from './types'
import { highlight, langForFile } from './highlight'
import { licenseLabel, typeLabel } from './taxonomy'
import { formatSeconds } from './media'
import { zip, type ZipFile } from './zip'

/**
 * Copy for AI. Everything an AI coding tool needs to rebuild a component, as Markdown:
 * what it is, where it came from, how to install it, every file, and the prompts.
 *
 * Two shapes: one document for the clipboard, with the code inline, and a folder (zipped)
 * with a README that points at the screenshot, clip and code files next to it.
 */

/** Markdown code fence names for highlight.js ids. */
const FENCE: Record<string, string> = { xml: 'html', javascript: 'jsx', typescript: 'tsx' }

function fence(content: string, lang: string) {
  // Use a fence longer than any backtick run inside the content.
  const longest = Math.max(2, ...(content.match(/`+/g) ?? []).map((m) => m.length))
  const ticks = '`'.repeat(longest + 1)
  return `${ticks}${FENCE[lang] ?? lang}\n${content}\n${ticks}`
}

export function installFor(e: Pick<Entry, 'installCommand' | 'dependencies'>) {
  return e.installCommand || (e.dependencies.length ? `npm i ${e.dependencies.join(' ')}` : '')
}

/** Paths, relative to the entry's README, of what sits next to it in a folder. */
interface FolderParts {
  screenshot: string
  clip?: string
  files: string[]
  html?: string
  css?: string
}

interface BundleOptions {
  /** Heading level of the title: 1 alone, 2 inside a project. */
  depth?: number
  /** How the entry is used in the project being copied. */
  note?: string
  folder?: FolderParts
}

export function entryBundle(e: Entry, opts: BundleOptions = {}): string {
  const depth = opts.depth ?? 1
  const h = (level: number) => '#'.repeat(depth + level - 1)
  const out: string[] = []
  out.push(`${h(1)} ${e.name || 'Component'}`)
  const facts = [
    `Source: ${e.sourceUrl}`,
    e.type && `Type: ${typeLabel(e.type)}`,
    e.tech.length > 0 && `Tech: ${e.tech.join(', ')}`,
    e.license !== 'unknown' && `License: ${licenseLabel(e.license)}`,
    opts.note && `Used for: ${opts.note}`,
    opts.folder?.clip && `Clip: [${opts.folder.clip}](${opts.folder.clip}), ${formatSeconds(e.clipDuration)}`,
  ].filter(Boolean)
  out.push(facts.map((f) => `- ${f}`).join('\n'))
  if (opts.folder) out.push(`![Screenshot of ${e.name || 'the component'}](${opts.folder.screenshot})`)
  if (e.prompts.length) {
    out.push(`${h(2)} What to build`)
    out.push(e.prompts.join('\n\n'))
  }
  const install = installFor(e)
  if (install) {
    out.push(`${h(2)} Install`)
    out.push(fence(install, 'bash'))
  }
  if (e.files.length) {
    out.push(`${h(2)} ${e.files.length > 1 ? 'Files' : 'Code'}`)
    if (opts.folder) {
      out.push(opts.folder.files.map((p) => `- [${p}](${p})`).join('\n'))
    } else {
      for (const f of e.files) {
        if (f.name) out.push(`${h(3)} ${f.name}`)
        out.push(fence(f.content, langForFile(f)))
      }
    }
  }
  if (e.reference) {
    out.push(`${h(2)} Reference from the live site`)
    out.push('Rendered markup and computed styles, for matching the look. Not production source.')
    if (opts.folder) {
      out.push([opts.folder.html, opts.folder.css].filter(Boolean).map((p) => `- [${p}](${p})`).join('\n'))
    } else {
      if (e.reference.html) out.push(fence(e.reference.html, 'html'))
      if (e.reference.css) out.push(fence(e.reference.css, 'css'))
    }
  }
  return out.join('\n\n') + '\n'
}

export interface ProjectPart {
  entry: Entry
  note: string
}

function projectHead(p: Project, parts: ProjectPart[], link: (i: number) => string | null) {
  const out: string[] = []
  out.push(`# ${p.name || 'Untitled project'}`)
  const facts = [p.link && `Link: ${p.link}`, `${parts.length} ${parts.length === 1 ? 'component' : 'components'}, saved in Modexo`]
  out.push(facts.filter(Boolean).map((f) => `- ${f}`).join('\n'))
  if (p.notes.trim()) out.push(p.notes.trim())
  out.push(
    parts
      .map(({ entry: e, note }, i) => {
        const name = e.name || 'Component'
        const href = link(i)
        const label = href ? `[${name}](${href})` : name
        const extra = [e.type && typeLabel(e.type), note].filter(Boolean).join(': ')
        return `${i + 1}. ${label}${extra ? ` (${extra})` : ''}`
      })
      .join('\n'),
  )
  return out
}

/** A whole project as one document: the project, then each component in it. */
export function projectBundle(p: Project, parts: ProjectPart[]): string {
  const out = projectHead(p, parts, () => null)
  for (const { entry, note } of parts) out.push(entryBundle(entry, { depth: 2, note }).trimEnd())
  return out.join('\n\n') + '\n'
}

/** Rough token count for a bundle, for warning before a paste fills a chat. */
export const estimateTokens = (text: string) => Math.ceil(text.length / 4)

export function formatTokens(n: number) {
  if (n < 1000) return `${n}`
  return n < 10_000 ? `${(n / 1000).toFixed(1)}k` : `${Math.round(n / 1000)}k`
}

// ---------------------------------------------------------------- folders

export function slugify(s: string, fallback = 'component') {
  const out = s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/, '')
  return out || fallback
}

const MEDIA_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'video/webm': 'webm',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
}
export const extOf = (b: Blob, fallback: string) => MEDIA_EXT[b.type.split(';')[0]] ?? fallback

const CODE_EXT: Record<string, string> = {
  xml: 'html',
  css: 'css',
  scss: 'scss',
  javascript: 'jsx',
  typescript: 'tsx',
  json: 'json',
  bash: 'sh',
  swift: 'swift',
  kotlin: 'kt',
  python: 'py',
  markdown: 'md',
}

/** File names for an entry's code, made safe and unique. Unnamed files get one from their language. */
export function codeFileNames(files: CodeFile[]): string[] {
  const used = new Set<string>()
  return files.map((f, i) => {
    // Keep folders ("lib/utils.ts"), but never let a name climb out of the files folder.
    let name = f.name
      .split(/[\\/]+/)
      .map((part) => part.replace(/[^\w.@+-]+/g, '-').replace(/^[.-]+/, ''))
      .filter(Boolean)
      .join('/')
    if (!name) {
      const lang = langForFile(f) || highlight(f.content.slice(0, 4000), '').lang
      name = `${files.length > 1 ? `code-${i + 1}` : 'code'}.${CODE_EXT[lang] ?? 'txt'}`
    }
    let unique = name
    for (let n = 2; used.has(unique.toLowerCase()); n++) unique = name.replace(/(\.[^.]*)?$/, `-${n}$1`)
    used.add(unique.toLowerCase())
    return unique
  })
}

async function bytes(b: Blob) {
  return new Uint8Array(await b.arrayBuffer())
}

/**
 * One entry's folder, with paths relative to it: README.md, screenshot, clip, code files and the reference.
 * The library folder (see folder.ts) stores each component the same way.
 */
export async function entryFiles(e: Entry, note?: string): Promise<ZipFile[]> {
  const out: ZipFile[] = []
  const date = new Date(e.updatedAt)
  const screenshot = `screenshot.${extOf(e.image, 'png')}`
  out.push({ path: screenshot, data: await bytes(e.image), date })
  let clip: string | undefined
  if (e.clip) {
    clip = `clip.${extOf(e.clip, 'webm')}`
    out.push({ path: clip, data: await bytes(e.clip), date })
  }
  const names = codeFileNames(e.files)
  const files = names.map((n) => `files/${n}`)
  e.files.forEach((f, i) => out.push({ path: files[i], data: f.content.replace(/\s*$/, '\n'), date }))
  let html: string | undefined
  let css: string | undefined
  if (e.reference?.html) {
    html = 'reference/reference.html'
    out.push({ path: html, data: e.reference.html, date })
  }
  if (e.reference?.css) {
    css = 'reference/reference.css'
    out.push({ path: css, data: e.reference.css, date })
  }
  const readme = entryBundle(e, { note, folder: { screenshot, clip, files, html, css } })
  out.unshift({ path: 'README.md', data: readme, date })
  return out
}

async function entryFolder(e: Entry, dir: string, note?: string): Promise<ZipFile[]> {
  return (await entryFiles(e, note)).map((f) => ({ ...f, path: `${dir}/${f.path}` }))
}

export async function entryZip(e: Entry): Promise<{ blob: Blob; name: string }> {
  const dir = slugify(e.name || e.sourceUrl.replace(/^https?:\/\/(www\.)?/, ''))
  return { blob: zip(await entryFolder(e, dir)), name: `${dir}.zip` }
}

export async function projectZip(p: Project, parts: ProjectPart[]): Promise<{ blob: Blob; name: string }> {
  const root = slugify(p.name, 'project')
  const width = String(parts.length).length < 2 ? 2 : String(parts.length).length
  const dirs = parts.map(({ entry }, i) => `${String(i + 1).padStart(width, '0')}-${slugify(entry.name || 'component')}`)
  const files: ZipFile[] = []
  const head = projectHead(p, parts, (i) => `${dirs[i]}/README.md`)
  head.push('Each component has its own folder with a README, its screenshot and its code.')
  files.push({ path: `${root}/README.md`, data: head.join('\n\n') + '\n', date: new Date(p.updatedAt) })
  for (let i = 0; i < parts.length; i++) {
    files.push(...(await entryFolder(parts[i].entry, `${root}/${dirs[i]}`, parts[i].note)))
  }
  return { blob: zip(files), name: `${root}.zip` }
}

// ---------------------------------------------------------------- screenshot to clipboard

/** PNG is the one image type every browser's clipboard takes. */
async function asPng(b: Blob): Promise<Blob> {
  if (b.type === 'image/png') return b
  const bmp = await createImageBitmap(b)
  const canvas = document.createElement('canvas')
  canvas.width = bmp.width
  canvas.height = bmp.height
  canvas.getContext('2d')!.drawImage(bmp, 0, 0)
  bmp.close()
  return new Promise((res, rej) => canvas.toBlob((png) => (png ? res(png) : rej(new Error('Could not convert'))), 'image/png'))
}

export async function copyImage(b: Blob): Promise<boolean> {
  if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') return false
  try {
    // Passing a promise keeps the click's permission in Safari while the PNG is made.
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': asPng(b) })])
    return true
  } catch {
    return false
  }
}
