import type { Entry } from './types'
import type { Capture } from './extension'
import { cleanTitle } from './extension'
import { dependenciesFromCode, ruleFill } from './autofill'
import { findDuplicate } from './draft'
import { normalizeUrl, readImage } from './media'

/**
 * One-click saves from the extension go straight into the library. This builds the entry the
 * add form would have saved untouched: the capture's parts, with the rules filling the rest.
 *
 * Saving the same component again updates the entry already there (new picture, new code)
 * instead of adding a second copy. When that replaces its code, `replaced` holds the entry as it
 * was, so the change can be undone. A retake swaps the picture on the entry it was taken for.
 */
export async function entryFromCapture(
  c: Capture,
  entries: Entry[],
): Promise<{ entry: Entry; updated: boolean; replaced?: Entry } | null> {
  if (!c.image) throw new Error('The capture has no picture.')
  const picture = await readImage(c.image)
  const now = Date.now()

  if (c.retakeOf) {
    const own = entries.find((e) => e.id === c.retakeOf) ?? findDuplicate(entries, c.url, [])
    if (!own) return null
    return {
      entry: { ...own, ...picture, reference: c.reference ?? own.reference, updatedAt: now },
      updated: true,
    }
  }

  const files = c.files
    .map((f) => ({ name: f.name.trim(), lang: f.lang, content: f.content.replace(/\s+$/, '') }))
    .filter((f) => f.content)

  const same = findDuplicate(entries, c.url, files)
  if (same) {
    // Saving the page again is how a bad save gets fixed, so its code replaces the old code
    // rather than joining it. With no code this time, the old code stays.
    return {
      entry: {
        ...same,
        ...picture,
        files: files.length ? files : same.files,
        dependencies: files.length
          ? c.dependencies.length
            ? c.dependencies
            : dependenciesFromCode(files)
          : [...new Set([...same.dependencies, ...c.dependencies])],
        installCommand: c.installCommand.trim() || same.installCommand,
        reference: c.reference ?? same.reference,
        updatedAt: now,
      },
      updated: true,
      replaced: files.length && !sameFiles(files, same.files) ? same : undefined,
    }
  }

  const name = c.name || cleanTitle(c.title)
  const r = ruleFill({
    name,
    sourceUrl: c.url,
    tags: [],
    files,
    dependencies: c.dependencies,
    installCommand: c.installCommand,
    reference: c.reference,
  })
  return {
    entry: {
      // The capture's id, so a retake from the extension finds this entry.
      id: c.id,
      createdAt: now,
      updatedAt: now,
      name: name || r.name || 'Untitled component',
      sourceUrl: normalizeUrl(c.url),
      tags: [],
      files,
      dependencies: c.dependencies.length ? c.dependencies : r.dependencies,
      installCommand: c.installCommand.trim(),
      license: r.license || 'unknown',
      type: r.type,
      tech: r.tech,
      reference: c.reference,
      prompts: [],
      ...picture,
      clip: null,
      clipW: 0,
      clipH: 0,
      clipDuration: 0,
    },
    updated: false,
  }
}

/** Whether two sets of files hold the same code, whatever their order and trailing space. */
function sameFiles(a: { content: string }[], b: { content: string }[]) {
  const key = (fs: { content: string }[]) => JSON.stringify(fs.map((f) => f.content.trim()).sort())
  return key(a) === key(b)
}
