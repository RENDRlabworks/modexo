import * as inbox from './inbox-db'
import { MAX_CLIP_SECONDS, type PageMeta, type Reply, type ToBackground, type ToOffscreen } from './shared'

/**
 * Records part of a tab. The tab's video track goes through a frame processor that crops each frame to the chosen
 * part, and MediaRecorder encodes the cropped track as WebM. The finished clip and a still from its first frame wait
 * in the inbox as a draft until the page has a name for it.
 */

// Insertable streams are in Chrome but not yet in TypeScript's DOM types.
declare class MediaStreamTrackProcessor {
  constructor(init: { track: MediaStreamTrack })
  readable: ReadableStream<VideoFrame>
}
declare class MediaStreamTrackGenerator extends MediaStreamTrack {
  constructor(init: { kind: 'video' })
  writable: WritableStream<VideoFrame>
}

/** The recording under way. */
let session: { stop: (cancel: boolean) => void } | null = null

/** Widest clip, in pixels. */
const MAX_W = 1920
/** The most pixels to take from a tab, along its longer side. */
const MAX_TAB = 3840
/** A page that stands still sends no new frames. The last one is repeated this often, so the clip keeps its length. */
const HOLD = 200
/** How long the first frame may take to arrive. */
const PATIENCE = 5000

const even = (n: number) => Math.max(2, Math.floor(n / 2) * 2)
const tell = (msg: ToBackground) => chrome.runtime.sendMessage(msg).catch(() => {})

type Order = Extract<ToOffscreen, { type: 'record' }>

/** Starts recording. Resolves once the first frame is in. */
async function record({ streamId, tabId, rect, viewport, ratio, meta }: Order) {
  // The page's own size in screen pixels. Asked for anything else, Chrome scales it and adds bars.
  const fine = Math.min(ratio, MAX_TAB / Math.max(viewport.w, viewport.h))
  const w = even(viewport.w * fine)
  const h = even(viewport.h * fine)
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      mandatory: {
        chromeMediaSource: 'tab',
        chromeMediaSourceId: streamId,
        minWidth: w,
        maxWidth: w,
        minHeight: h,
        maxHeight: h,
        maxFrameRate: 30,
      },
    },
  } as unknown as MediaStreamConstraints)
  const reader = new MediaStreamTrackProcessor({ track: stream.getVideoTracks()[0] }).readable.getReader()
  const cropped = new MediaStreamTrackGenerator({ kind: 'video' })
  const writer = cropped.writable.getWriter()

  let canvas: OffscreenCanvas | null = null
  let ctx: OffscreenCanvasRenderingContext2D | null = null
  let poster: Promise<Blob | null> | null = null
  let over = false
  /** When the last frame went out, and its time in the clip in microseconds. */
  let at = 0
  let time = 0

  const put = async (timestamp: number) => {
    time = Math.max(Math.round(timestamp), time + 1)
    at = performance.now()
    const frame = new VideoFrame(canvas!, { timestamp: time })
    await writer.write(frame).catch(() => frame.close())
  }
  const hold = () => put(time + (performance.now() - at) * 1000)

  // Each frame is cropped by drawing it on a canvas. (A VideoFrame's visibleRect would be cheaper, but encoders can
  // turn those into black frames.) The chosen part is in CSS pixels, and the page sits in the middle of the frame.
  const crop = (frame: VideoFrame) => {
    const { displayWidth: fw, displayHeight: fh } = frame
    const k = Math.min(fw / viewport.w, fh / viewport.h)
    const x = Math.min(Math.round((fw - viewport.w * k) / 2 + rect.x * k), fw - 2)
    const y = Math.min(Math.round((fh - viewport.h * k) / 2 + rect.y * k), fh - 2)
    const w = Math.max(2, Math.min(Math.round(rect.w * k), fw - x))
    const h = Math.max(2, Math.min(Math.round(rect.h * k), fh - y))
    if (!canvas) {
      const scale = Math.min(1, MAX_W / w)
      canvas = new OffscreenCanvas(even(w * scale), even(h * scale))
      ctx = canvas.getContext('2d', { alpha: false })!
    }
    ctx!.drawImage(frame, x, y, w, h, 0, 0, canvas.width, canvas.height)
  }

  const first = new Promise<void>((resolve, reject) => {
    const late = setTimeout(() => reject(new Error('No picture came from this tab.')), PATIENCE)
    const pump = async () => {
      for (;;) {
        const { value: frame, done } = await reader.read()
        if (done || !frame) return
        if (over) return frame.close()
        const { timestamp } = frame
        crop(frame)
        frame.close()
        await put(timestamp)
        if (poster) continue
        clearTimeout(late)
        poster = still(canvas!)
        resolve()
      }
    }
    pump().catch(reject)
  })

  const types = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
  const recorder = new MediaRecorder(new MediaStream([cropped]), {
    mimeType: types.find((t) => MediaRecorder.isTypeSupported(t)),
    videoBitsPerSecond: 8_000_000,
  })
  const chunks: Blob[] = []
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data)
  recorder.start(1000)

  const letGo = () => {
    over = true
    session = null
    stream.getTracks().forEach((t) => t.stop())
  }
  // Stopped before there is anything to keep.
  let early = false
  session = { stop: () => (early = true) }
  try {
    await first
  } catch (err) {
    letGo()
    recorder.stop()
    throw err
  }
  const startedAt = Date.now()
  const holding = setInterval(() => performance.now() - at > HOLD && void hold(), HOLD / 2)

  const stop = async (cancel: boolean) => {
    if (over) return
    clearInterval(holding)
    clearTimeout(limit)
    const seconds = (Date.now() - startedAt) / 1000
    // The last thing on screen, up to the moment it was stopped.
    if (!cancel) await hold()
    const ended = new Promise((resolve) => (recorder.onstop = resolve))
    letGo()
    recorder.stop()
    await ended
    if (cancel) return tell({ type: 'clip-failed', tabId, error: '' })
    try {
      await keep({ meta, clip: new Blob(chunks, { type: 'video/webm' }), poster: await poster, tabId, seconds })
    } catch (err) {
      tell({ type: 'clip-failed', tabId, error: (err as Error).message })
    }
  }
  const limit = setTimeout(() => void stop(false), MAX_CLIP_SECONDS * 1000)
  session.stop = (cancel) => void stop(cancel)
  if (early) void stop(true)
}

/** The frame on a canvas as a picture. From a copy, since Chrome may take a second over it and more frames follow. */
function still(canvas: OffscreenCanvas): Promise<Blob | null> {
  const copy = new OffscreenCanvas(canvas.width, canvas.height)
  copy.getContext('2d', { alpha: false })!.drawImage(canvas, 0, 0)
  return copy.convertToBlob({ type: 'image/png' }).catch(() => null)
}

interface Recorded {
  meta: PageMeta
  clip: Blob
  poster: Blob | null
  tabId: number
  seconds: number
}

async function keep({ meta, clip, poster, tabId, seconds }: Recorded) {
  if (!clip.size) throw new Error('Nothing was recorded. Try again.')
  const id = crypto.randomUUID()
  await inbox.put({
    ...meta,
    id,
    createdAt: Date.now(),
    kind: 'clip',
    image: poster,
    clip,
    notes: '',
    files: [],
    reference: null,
    project: null,
    draft: true,
  })
  await tell({ type: 'clip-done', tabId, id, seconds })
}

chrome.runtime.onMessage.addListener((msg: ToOffscreen, _sender, sendResponse) => {
  if (msg?.target !== 'offscreen') return false
  if (msg.type === 'record') {
    if (session) {
      sendResponse({ ok: false, error: 'A clip is already recording.' } satisfies Reply)
      return false
    }
    record(msg).then(
      () => sendResponse({ ok: true } satisfies Reply),
      (err: Error) => sendResponse({ ok: false, error: `The recording could not start. ${err.message}` } satisfies Reply),
    )
    return true
  }
  session?.stop(!!msg.cancel)
  sendResponse({ ok: true } satisfies Reply)
  return false
})
