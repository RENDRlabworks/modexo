export const MAX_CLIP_SECONDS = 20

export interface ImageInfo {
  image: Blob
  imageW: number
  imageH: number
  thumb: Blob
}

function loadImg(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('This picture could not be read.'))
    img.src = url
  })
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality))
}

/** Reads a picture and builds a downscaled, uncropped thumbnail for the grid. */
export async function readImage(file: Blob): Promise<ImageInfo> {
  if (file.type && !file.type.startsWith('image/')) {
    throw new Error('That file is not a picture.')
  }
  const url = URL.createObjectURL(file)
  try {
    const img = await loadImg(url)
    const w = img.naturalWidth
    const h = img.naturalHeight
    if (!w || !h) throw new Error('This picture has no size.')
    // Uncropped thumbnails for the grid. Cards crop to a fixed 4:3, so the short side has to be big
    // enough for a large card on a 2x screen: 960 wide or 720 tall, whichever needs more pixels.
    // Height and width are capped because the crop never shows much past the card's own shape.
    const scale = Math.min(1, Math.max(960 / w, 720 / h), 2600 / h, 2880 / w)
    const tw = Math.max(1, Math.round(w * scale))
    const th = Math.max(1, Math.round(h * scale))
    const canvas = document.createElement('canvas')
    canvas.width = tw
    canvas.height = th
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, tw, th)
    let thumb = await canvasToBlob(canvas, 'image/webp', 0.86)
    if (!thumb || thumb.type !== 'image/webp') thumb = await canvasToBlob(canvas, 'image/png')
    return { image: file, imageW: w, imageH: h, thumb: thumb ?? file }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export interface ClipInfo {
  clip: Blob
  clipW: number
  clipH: number
  clipDuration: number
}

/** Reads a clip's length. Rejects anything longer than MAX_CLIP_SECONDS. */
export function readClip(file: Blob): Promise<ClipInfo> {
  if (file.type && !file.type.startsWith('video/')) {
    return Promise.reject(new Error('Clips must be a video file, such as MP4, MOV or WebM.'))
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const video = document.createElement('video')
    video.preload = 'metadata'
    video.muted = true
    let settled = false
    const done = (fn: () => void) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      video.removeAttribute('src')
      video.load()
      URL.revokeObjectURL(url)
      fn()
    }
    const timer = setTimeout(
      () => done(() => reject(new Error('This clip could not be read. Try an MP4 or WebM file.'))),
      10000,
    )
    const check = () => {
      const d = video.duration
      if (!Number.isFinite(d) || d <= 0) return false
      // Read now: letting go of the file resets them.
      const { videoWidth: clipW, videoHeight: clipH } = video
      done(() => {
        if (d > MAX_CLIP_SECONDS + 0.05) {
          reject(
            new Error(
              `This clip is ${d.toFixed(1)} seconds long. Clips must be ${MAX_CLIP_SECONDS} seconds or shorter, so trim it and try again.`,
            ),
          )
        } else {
          resolve({ clip: file, clipW, clipH, clipDuration: d })
        }
      })
      return true
    }
    video.onloadedmetadata = () => {
      if (check()) return
      // Some recorded WebM files report an infinite duration until we seek to the end.
      video.ondurationchange = check
      video.ontimeupdate = check
      video.currentTime = 1e7
    }
    video.onerror = () =>
      done(() => reject(new Error('This clip could not be read. Try an MP4 or WebM file.')))
    video.src = url
  })
}

/** A still from a clip, as a PNG. The middle, since many clips start on an empty frame. */
export function posterFrom(clip: Blob): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(clip)
    const video = document.createElement('video')
    video.muted = true
    video.preload = 'auto'
    const fail = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Could not read a frame from this clip.'))
    }
    video.onerror = fail
    video.onloadeddata = () => {
      video.onseeked = () => {
        const c = document.createElement('canvas')
        c.width = video.videoWidth
        c.height = video.videoHeight
        c.getContext('2d')!.drawImage(video, 0, 0)
        URL.revokeObjectURL(url)
        c.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not read a frame from this clip.'))), 'image/png')
      }
      video.currentTime = Number.isFinite(video.duration) ? video.duration / 2 : 0.05
    }
    video.src = url
  })
}

const urls = new WeakMap<Blob, string>()

/** One stable object URL per Blob instance. */
export function blobUrl(blob: Blob): string {
  let u = urls.get(blob)
  if (!u) {
    u = URL.createObjectURL(blob)
    urls.set(blob, u)
  }
  return u
}

/** Pictures taller than this (height over width) scroll inside the detail view instead of shrinking. */
export const MAX_RATIO = 2.2

/** The one shape every card has (height over width, 4:3). Pictures near it are cropped to fill. */
export const CARD_RATIO = 3 / 4

/** The most of a picture that a card crops away. Past this it shows the picture whole. */
const MAX_CROP = 0.2
/** Pictures narrower than this would only turn to mush if they were blown up to fill a card. */
const SMALL = 240

/** Whether a card shows this picture whole, with room around it, so a navigation bar doesn't lose its ends. */
export function showsWhole(w: number, h: number) {
  const ratio = h / w
  const kept = Math.min(ratio / CARD_RATIO, CARD_RATIO / ratio)
  return w < SMALL || (kept < 1 - MAX_CROP && ratio < MAX_RATIO)
}

const backdrops = new WeakMap<Blob, string>()

/** The most common color among some pixels. Near colors count as one, and the first of them stands for the rest. */
function commonColor(data: Uint8ClampedArray, pixels: number[]) {
  const seen = new Map<number, { color: string; count: number }>()
  for (const i of pixels) {
    const [r, g, b, a] = data.subarray(i * 4, i * 4 + 4)
    const key = a < 128 ? -1 : ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)
    const same = seen.get(key)
    if (same) same.count++
    else seen.set(key, { color: key < 0 ? 'transparent' : `rgb(${r} ${g} ${b})`, count: 1 })
  }
  return [...seen.values()].reduce((a, b) => (b.count > a.count ? b : a)).color
}

/**
 * What a card puts around a picture it shows whole: the colors along the picture's own edges, so it looks like more
 * of the same page. Empty until it has been read from the loaded picture once.
 */
export function backdrop(thumb: Blob, img?: HTMLImageElement): string {
  const known = backdrops.get(thumb)
  if (known !== undefined || !img) return known ?? ''
  const n = 32
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = n
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(img, 0, 0, n, n)
  const { data } = ctx.getImageData(0, 0, n, n)
  const side = (from: number, step: number) => Array.from({ length: n }, (_, i) => from + i * step)
  const [top, bottom, left, right] = [side(0, 1), side(n * (n - 1), 1), side(0, n), side(n - 1, n)]
  // A small picture has room on every side, a wide one above and below, a tall one left and right.
  const wide = img.naturalHeight / img.naturalWidth < CARD_RATIO
  const around = [...top, ...bottom, ...left, ...right]
  const [a, b] = img.naturalWidth < SMALL ? [around, around] : wide ? [top, bottom] : [left, right]
  const css = `linear-gradient(to ${wide ? 'bottom' : 'right'}, ${commonColor(data, a)} 50%, ${commonColor(data, b)} 50%)`
  backdrops.set(thumb, css)
  return css
}

/** Pictures taller than the card crop from the top so the start of the component stays visible. */
export function thumbPosition(w: number, h: number) {
  return h / w > CARD_RATIO ? '50% 0%' : '50% 50%'
}

export function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/** What to call a component on screen: its name, else the site it came from. */
export const titleOf = (e: { name: string; sourceUrl: string }) => e.name || domainOf(e.sourceUrl) || 'Untitled'

/** Accepts "example.com/foo" as well as full URLs. Returns '' when invalid. */
export function normalizeUrl(raw: string): string {
  const s = raw.trim()
  if (!s) return ''
  const withProto = /^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`
  try {
    const u = new URL(withProto)
    if (!/^https?:$/.test(u.protocol)) return ''
    if (!u.hostname.includes('.') && u.hostname !== 'localhost') return ''
    return u.toString()
  } catch {
    return ''
  }
}

export function formatSeconds(s: number) {
  return `${s.toFixed(s < 10 ? 1 : 0)}s`
}
