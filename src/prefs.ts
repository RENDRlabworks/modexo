/** What this browser remembers about how the app looks. */

export type Theme = 'system' | 'light' | 'dark'

const read = (key: string) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
const write = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    /* storage blocked: the choice lasts until the page closes */
  }
}

const THEME_COLORS = { light: '#fafafa', dark: '#09090b' }

/** Dark is the default. Light and system are choices. */
export function readTheme(): Theme {
  const t = read('modexo:theme')
  return t === 'light' || t === 'system' ? t : 'dark'
}

export function applyTheme(t: Theme) {
  document.documentElement.dataset.theme = t
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
    const scheme = m.media.includes('light') ? 'light' : 'dark'
    m.content = THEME_COLORS[t === 'system' ? scheme : t]
  })
  write('modexo:theme', t === 'dark' ? null : t)
}

/** Card widths for the size slider, in CSS pixels. */
export const SIZE_MIN = 180
export const SIZE_MAX = 440
export const SIZE_STEP = 20

export function readSize() {
  const n = Number(read('modexo:cardSize'))
  return n >= SIZE_MIN && n <= SIZE_MAX ? n : 260
}
export const saveSize = (n: number) => write('modexo:cardSize', String(n))

export const readRail = () => read('modexo:rail') === '1'
export const saveRail = (on: boolean) => write('modexo:rail', on ? '1' : null)

/** Earlier versions kept an API key here for filling in details with AI. Nothing uses it now, so it goes. */
export const forgetOldKeys = () => write('modexo:ai', null)
