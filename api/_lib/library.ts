import { clearedCookie, isAuthed, passcode, passcodeMatches, sessionCookie } from './auth.js'

/** Storage the library handlers need. Vercel Blob in production, the file system in local dev. */
export interface Store {
  list(prefix: string): Promise<string[]>
  readText(path: string): Promise<string | null>
  writeText(path: string, text: string): Promise<void>
  del(paths: string[]): Promise<void>
  signedUrls(paths: string[]): Promise<Record<string, string>>
}

/** Entry metadata as stored remotely. Media is referenced by pathname. */
export interface RemoteEntry {
  id: string
  createdAt: number
  updatedAt: number
  name: string
  sourceUrl: string
  tags: string[]
  code: string
  codeLang: string
  prompts: string[]
  imageW: number
  imageH: number
  clipW: number
  clipH: number
  clipDuration: number
  imagePath: string
  thumbPath: string
  clipPath: string
  imageType: string
  thumbType: string
  clipType: string
}

interface Version {
  id: string
  updatedAt: number
  deleted: boolean
  path: string
}

const ID = /^[A-Za-z0-9_-]{6,80}$/
const MEDIA = /^media\/[A-Za-z0-9._/-]{1,200}$/
const VERSION = /^entries\/([A-Za-z0-9_-]+)\/(\d+)-([de])\.json$/

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers },
  })

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function parseVersion(path: string): Version | null {
  const m = VERSION.exec(path)
  return m ? { id: m[1], updatedAt: Number(m[2]), deleted: m[3] === 'd', path } : null
}

function latestOf(versions: Version[]) {
  return versions.reduce<Version | null>((a, v) => (!a || v.updatedAt > a.updatedAt ? v : a), null)
}

async function latestById(store: Store, prefix = 'entries/') {
  const byId = new Map<string, Version[]>()
  for (const p of await store.list(prefix)) {
    const v = parseVersion(p)
    if (!v) continue
    const arr = byId.get(v.id) ?? []
    arr.push(v)
    byId.set(v.id, arr)
  }
  return byId
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0)
const media = (v: unknown) => (typeof v === 'string' && MEDIA.test(v) ? v : '')

function sanitize(raw: Record<string, unknown>): RemoteEntry | null {
  const id = str(raw.id, 80)
  const updatedAt = num(raw.updatedAt)
  if (!ID.test(id) || !updatedAt) return null
  const imagePath = media(raw.imagePath)
  const thumbPath = media(raw.thumbPath)
  if (!imagePath || !thumbPath) return null
  return {
    id,
    createdAt: num(raw.createdAt) || updatedAt,
    updatedAt,
    name: str(raw.name, 500),
    sourceUrl: str(raw.sourceUrl, 4000),
    tags: Array.isArray(raw.tags) ? raw.tags.slice(0, 100).map((t) => str(t, 100)).filter(Boolean) : [],
    code: str(raw.code, 500_000),
    codeLang: str(raw.codeLang, 40),
    prompts: Array.isArray(raw.prompts) ? raw.prompts.slice(0, 100).map((p) => str(p, 50_000)).filter(Boolean) : [],
    imageW: num(raw.imageW),
    imageH: num(raw.imageH),
    clipW: num(raw.clipW),
    clipH: num(raw.clipH),
    clipDuration: num(raw.clipDuration),
    imagePath,
    thumbPath,
    clipPath: media(raw.clipPath),
    imageType: str(raw.imageType, 100),
    thumbType: str(raw.thumbType, 100),
    clipType: str(raw.clipType, 100),
  }
}

const mediaOf = (e: RemoteEntry) => [e.imagePath, e.thumbPath, e.clipPath].filter(Boolean)

async function write(store: Store, id: string, updatedAt: number, entry: RemoteEntry | null) {
  const versions = (await latestById(store, `entries/${id}/`)).get(id) ?? []
  const latest = latestOf(versions)
  if (latest && latest.updatedAt > updatedAt) {
    return json({ error: 'A newer version exists', updatedAt: latest.updatedAt }, 409)
  }
  const path = `entries/${id}/${updatedAt}-${entry ? 'e' : 'd'}.json`
  await store.writeText(path, JSON.stringify(entry ?? { id, updatedAt, deleted: true }))

  // Clean up: media the previous version used that this one no longer does, and old versions.
  const stale: string[] = versions.filter((v) => v.path !== path).map((v) => v.path)
  if (latest && !latest.deleted && latest.path !== path) {
    try {
      const prev = JSON.parse((await store.readText(latest.path)) ?? 'null') as RemoteEntry | null
      if (prev) {
        const keep = new Set(entry ? mediaOf(entry) : [])
        stale.push(...mediaOf(prev).filter((p) => !keep.has(p)))
      }
    } catch {
      /* best effort */
    }
  }
  if (stale.length) await store.del(stale).catch(() => {})
  return json({ ok: true, updatedAt })
}

export async function handleSession(req: Request): Promise<Response> {
  const configured = !!passcode()
  if (req.method === 'GET') return json({ configured, authed: isAuthed(req) })
  if (req.method === 'DELETE') return json({ ok: true }, 200, { 'set-cookie': clearedCookie(req) })
  if (req.method === 'POST') {
    if (!configured) return json({ error: 'Sync is not set up on the server yet.' }, 503)
    const body = (await req.json().catch(() => ({}))) as { passcode?: string }
    if (!passcodeMatches(body.passcode ?? '')) {
      await sleep(700)
      return json({ error: 'That passcode is not right.' }, 401)
    }
    return json({ ok: true }, 200, { 'set-cookie': sessionCookie(req) })
  }
  return json({ error: 'Method not allowed' }, 405)
}

export async function handleLibrary(req: Request, store: Store): Promise<Response> {
  if (!passcode()) return json({ error: 'Sync is not set up on the server yet.' }, 503)
  if (!isAuthed(req)) return json({ error: 'Sign in to sync.' }, 401)

  if (req.method === 'GET') {
    const byId = await latestById(store)
    const entries = Array.from(byId.values(), (vs) => {
      const v = latestOf(vs)!
      return { id: v.id, updatedAt: v.updatedAt, deleted: v.deleted }
    })
    return json({ entries })
  }

  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  if (!body) return json({ error: 'Bad request' }, 400)

  if (body.op === 'read') {
    const ids = (Array.isArray(body.ids) ? body.ids : []).filter((i): i is string => typeof i === 'string' && ID.test(i))
    if (ids.length > 50) return json({ error: 'Too many ids' }, 400)
    const out: (RemoteEntry & { urls: Record<string, string> })[] = []
    const found: RemoteEntry[] = []
    const byId = await latestById(store)
    await Promise.all(
      ids.map(async (id) => {
        const latest = latestOf(byId.get(id) ?? [])
        if (!latest || latest.deleted) return
        const text = await store.readText(latest.path)
        if (text) found.push(JSON.parse(text) as RemoteEntry)
      }),
    )
    const urls = await store.signedUrls(found.flatMap(mediaOf))
    for (const e of found) out.push({ ...e, urls: Object.fromEntries(mediaOf(e).map((p) => [p, urls[p]])) })
    return json({ entries: out })
  }

  if (body.op === 'put') {
    const entry = sanitize((body.entry ?? {}) as Record<string, unknown>)
    if (!entry) return json({ error: 'Invalid entry' }, 400)
    return write(store, entry.id, entry.updatedAt, entry)
  }

  if (body.op === 'delete') {
    const id = str(body.id, 80)
    const updatedAt = num(body.updatedAt)
    if (!ID.test(id) || !updatedAt) return json({ error: 'Invalid delete' }, 400)
    return write(store, id, updatedAt, null)
  }

  return json({ error: 'Unknown operation' }, 400)
}

export const isMediaPath = (p: string) => MEDIA.test(p)
