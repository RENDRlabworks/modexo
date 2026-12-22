import type { CodeFile } from './types'
import { looksLikeCode } from './guess'
import { normalizeUrl } from './media'

/**
 * The ways a component comes in by hand: a picture, a clip, a link or code, pasted or dropped anywhere in the app.
 * Whatever arrives becomes a draft for the add form.
 */

export interface Draft {
  image?: Blob
  clip?: Blob
  url?: string
  files?: CodeFile[]
  /** Where it was started from, so adding from inside a category files it there. */
  category?: string
}

const CODE_FILE = /\.(tsx?|jsx?|mjs|cjs|css|scss|sass|less|html?|vue|svelte|astro|json|sh|swift|kt|py|glsl|frag|vert|mdx?)$/i
/** More than this is a build output or a data file, not a component. */
const CODE_MAX = 400_000

/** What was pasted: a picture or clip first, then a link, then code. Null for anything else. */
export function draftFromPaste(data: DataTransfer): Draft | null {
  const files = Array.from(data.files)
  const image = files.find((f) => f.type.startsWith('image/'))
  if (image) return { image }
  const clip = files.find((f) => f.type.startsWith('video/'))
  if (clip) return { clip }
  const text = data.getData('text/plain')
  // One word that is an address. Code can hold addresses too, but never only one.
  const url = /^\S+$/.test(text.trim()) ? normalizeUrl(text) : ''
  if (url) return { url }
  return looksLikeCode(text) ? { files: [{ name: '', lang: '', content: text.trimEnd() }] } : null
}

/** What was dropped: the first picture or clip, and any code files with it. */
export async function draftFromFiles(files: File[]): Promise<Draft | null> {
  const image = files.find((f) => f.type.startsWith('image/'))
  const clip = image ? undefined : files.find((f) => f.type.startsWith('video/'))
  const code = await Promise.all(
    files
      .filter((f) => CODE_FILE.test(f.name) && !f.type.startsWith('video/') && f.size <= CODE_MAX)
      .map(async (f) => ({ name: f.name, lang: '', content: (await f.text()).trimEnd() })),
  )
  if (!image && !clip && !code.length) return null
  return { image, clip, files: code.length ? code : undefined }
}
