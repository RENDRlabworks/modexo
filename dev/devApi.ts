/**
 * Local stand-in for the Vercel functions in /api, used by `npm run dev`.
 * Shares the real handlers and swaps Vercel Blob for files under .modexo-dev/.
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import { isAuthed } from '../api/_lib/auth.ts'
import { handleLibrary, handleSession, isMediaPath, type Store } from '../api/_lib/library.ts'

const ROOT = path.resolve('.modexo-dev/blob')
const file = (p: string) => {
  const full = path.resolve(ROOT, p)
  if (!full.startsWith(ROOT + path.sep)) throw new Error('Bad path')
  return full
}

async function walk(dir: string): Promise<string[]> {
  const out: string[] = []
  for (const d of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const full = path.join(dir, d.name)
    if (d.isDirectory()) out.push(...(await walk(full)))
    else if (!d.name.endsWith('.type')) out.push(path.relative(ROOT, full).split(path.sep).join('/'))
  }
  return out
}

const fsStore: Store = {
  async list(prefix) {
    return (await walk(ROOT)).filter((p) => p.startsWith(prefix))
  },
  async readText(p) {
    return fs.readFile(file(p), 'utf8').catch(() => null)
  },
  async writeText(p, text) {
    await fs.mkdir(path.dirname(file(p)), { recursive: true })
    await fs.writeFile(file(p), text)
  },
  async del(paths) {
    await Promise.all(paths.flatMap((p) => [fs.rm(file(p), { force: true }), fs.rm(file(p) + '.type', { force: true })]))
  },
  async signedUrls(paths) {
    return Object.fromEntries(paths.map((p) => [p, `/api/dev-blob?path=${encodeURIComponent(p)}`]))
  },
}

async function toRequest(req: IncomingMessage): Promise<Request> {
  const chunks: Buffer[] = []
  for await (const c of req) chunks.push(c as Buffer)
  const method = req.method ?? 'GET'
  const headers = new Headers()
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v)
  return new Request(`http://${req.headers.host}${req.url}`, {
    method,
    headers,
    body: method === 'GET' || method === 'HEAD' ? undefined : Buffer.concat(chunks),
  })
}

async function send(res: ServerResponse, r: Response) {
  res.statusCode = r.status
  r.headers.forEach((v, k) => k !== 'set-cookie' && res.setHeader(k, v))
  const cookies = r.headers.getSetCookie()
  if (cookies.length) res.setHeader('set-cookie', cookies)
  res.end(Buffer.from(await r.arrayBuffer()))
}

async function devBlob(req: Request): Promise<Response> {
  if (!isAuthed(req)) return new Response('Sign in to sync.', { status: 401 })
  const url = new URL(req.url)
  const p = url.searchParams.get('path') ?? ''
  if (req.method === 'PUT') {
    const rand = Math.random().toString(36).slice(2, 12)
    const target = p.replace(/(\.[a-z0-9]+)?$/i, (ext) => `-${rand}${ext}`)
    if (!isMediaPath(target)) return new Response('Bad path', { status: 400 })
    await fs.mkdir(path.dirname(file(target)), { recursive: true })
    await fs.writeFile(file(target), Buffer.from(await req.arrayBuffer()))
    await fs.writeFile(file(target) + '.type', req.headers.get('content-type') ?? '')
    return Response.json({ pathname: target })
  }
  if (!isMediaPath(p)) return new Response('Bad path', { status: 400 })
  const data = await fs.readFile(file(p)).catch(() => null)
  if (!data) return new Response('Not found', { status: 404 })
  const type = await fs.readFile(file(p) + '.type', 'utf8').catch(() => '')
  return new Response(data, { headers: { 'content-type': type || 'application/octet-stream' } })
}

export function devApi(): Plugin {
  return {
    name: 'modexo-dev-api',
    apply: 'serve',
    configureServer(server) {
      process.env.MODEXO_PASSCODE ??= 'modexo-dev'
      server.middlewares.use(async (req, res, next) => {
        const pathname = (req.url ?? '').split('?')[0]
        const route =
          pathname === '/api/session'
            ? handleSession
            : pathname === '/api/library'
              ? (r: Request) => handleLibrary(r, fsStore)
              : pathname === '/api/dev-blob' || pathname === '/api/media'
                ? devBlob
                : null
        if (!route) return next()
        try {
          await send(res, await route(await toRequest(req)))
        } catch (err) {
          res.statusCode = 500
          res.end(String(err))
        }
      })
    },
  }
}
