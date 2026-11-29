import { createHmac, timingSafeEqual } from 'node:crypto'

const COOKIE = 'modexo_session'
const YEAR = 60 * 60 * 24 * 365

export function passcode(): string {
  return (process.env.MODEXO_PASSCODE ?? '').trim()
}

function sign(secret: string) {
  return createHmac('sha256', secret).update('modexo-session-v1').digest('base64url')
}

function same(a: string, b: string) {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

function readCookie(header: string | null, name: string) {
  for (const part of (header ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=')
    if (k === name) return v.join('=')
  }
  return ''
}

export function isAuthed(req: Request) {
  const p = passcode()
  if (!p) return false
  const c = readCookie(req.headers.get('cookie'), COOKIE)
  return !!c && same(c, sign(p))
}

/** Compares signatures so the comparison is constant time whatever the input length. */
export function passcodeMatches(input: string) {
  const p = passcode()
  return !!p && typeof input === 'string' && same(sign(input.trim()), sign(p))
}

const secureFlag = (req: Request) => (new URL(req.url).protocol === 'https:' ? '; Secure' : '')

export function sessionCookie(req: Request) {
  return `${COOKIE}=${sign(passcode())}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${YEAR}${secureFlag(req)}`
}

export function clearedCookie(req: Request) {
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag(req)}`
}
