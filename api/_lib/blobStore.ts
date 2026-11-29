import { del, get, issueSignedToken, list, presignUrl, put } from '@vercel/blob'
import type { Store } from './library.js'

const access = 'private' as const

export const blobStore: Store = {
  async list(prefix) {
    const out: string[] = []
    let cursor: string | undefined
    do {
      const page = await list({ prefix, cursor, limit: 1000 })
      out.push(...page.blobs.map((b) => b.pathname))
      cursor = page.hasMore ? page.cursor : undefined
    } while (cursor)
    return out
  },
  async readText(path) {
    const r = await get(path, { access, useCache: false })
    if (!r || r.statusCode !== 200) return null
    return new Response(r.stream).text()
  },
  async writeText(path, text) {
    await put(path, text, {
      access,
      contentType: 'application/json',
      addRandomSuffix: false,
      allowOverwrite: true,
      cacheControlMaxAge: 60,
    })
  },
  async del(paths) {
    if (paths.length) await del(paths)
  },
  async signedUrls(paths) {
    if (!paths.length) return {}
    const validUntil = Date.now() + 60 * 60 * 1000
    const token = await issueSignedToken({ pathname: '*', operations: ['get'], validUntil })
    const entries = await Promise.all(
      paths.map(async (p) => [p, (await presignUrl(token, { operation: 'get', pathname: p, access, validUntil })).presignedUrl]),
    )
    return Object.fromEntries(entries)
  },
}
