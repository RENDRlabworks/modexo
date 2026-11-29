import { get } from '@vercel/blob'
import { isAuthed } from './_lib/auth.js'
import { isMediaPath } from './_lib/library.js'

/** Fallback for reading media when a signed link cannot be fetched directly. */
export async function GET(request: Request) {
  if (!isAuthed(request)) return new Response('Sign in to sync.', { status: 401 })
  const path = new URL(request.url).searchParams.get('path') ?? ''
  if (!isMediaPath(path)) return new Response('Bad path', { status: 400 })
  const r = await get(path, { access: 'private' })
  if (!r || r.statusCode !== 200) return new Response('Not found', { status: 404 })
  return new Response(r.stream, {
    headers: { 'content-type': r.blob.contentType, 'cache-control': 'private, max-age=3600' },
  })
}
