import * as inbox from './inbox-db'
import { MAX_CLIP_SECONDS, makeThumb, newId, type PageMeta, type Reply, type Rect, type ToBackground, type ToOffscreen } from './shared'

/**
 * Records part of a tab. The tab's video track goes through a frame processor that crops each
 * frame to the chosen region, and MediaRecorder encodes the cropped track as WebM. The finished
 * clip and a still from its first frame go straight into the inbox.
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

interface Session {
  tabId: number
  meta: PageMeta
  stream: MediaStream
  recorder: MediaRecorder
  chunks: Blob[]
  poster: Blob | null
  cancelled: boolean
  timer: number
  startedAt: number
}

let session: Session | null = null

const evenFloor = (n: number) => Math.max(2, Math.floor(n / 2) * 2)
/** Widest clip, in pixels. */
const MAX_W = 1920

const tell = (msg: ToBackground) => chrome.runtime.sendMessage(msg).catch(() => {})

async function record(streamId: string, tabId: number, rect: Rect, viewport: { w: number; h: number }, meta: PageMeta) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId, maxWidth: 3840, maxHeight: 2160, maxFrameRate: 30 },
    },
  } as unknown as MediaStreamConstraints)
  recordStream(stream, tabId, rect, viewport, meta)
}

function recordStream(stream: MediaStream, tabId: number, rect: Rect, viewport: { w: number; h: number }, meta: PageMeta) {
  const track = stream.getVideoTracks()[0]
  const processor = new MediaStreamTrackProcessor({ track })
  const generator = new MediaStreamTrackGenerator({ kind: 'video' })
  const writer = generator.writable.getWriter()
  const reader = processor.readable.getReader()

  const s: Session = {
    tabId,
    meta,
    stream,
    recorder: null as unknown as MediaRecorder,
    chunks: [],
    poster: null,
    cancelled: false,
    timer: 0,
    startedAt: 0,
  }
  session = s

  // Crop every frame to the region by drawing it onto a canvas. (A VideoFrame visibleRect crop
  // would be cheaper, but encoders can turn it into black frames.) Frames arrive in device
  // pixels; the region is in CSS pixels. Very wide regions are scaled down to MAX_W.
  let canvas: OffscreenCanvas | null = null
  let ctx: OffscreenCanvasRenderingContext2D | null = null
  const pump = async () => {
    for (;;) {
      const { value: frame, done } = await reader.read()
      if (done || !frame) break
      if (session !== s) {
        frame.close()
        break
      }
      const W = frame.displayWidth
      const H = frame.displayHeight
      const sx = W / viewport.w
      const sy = H / viewport.h
      const x = Math.min(Math.round(rect.x * sx), W - 2)
      const y = Math.min(Math.round(rect.y * sy), H - 2)
      const w = Math.max(2, Math.min(Math.round(rect.w * sx), W - x))
      const h = Math.max(2, Math.min(Math.round(rect.h * sy), H - y))
      if (!canvas) {
        const scale = Math.min(1, MAX_W / w)
        // Encoders want even sizes.
        canvas = new OffscreenCanvas(evenFloor(w * scale), evenFloor(h * scale))
        ctx = canvas.getContext('2d', { alpha: false })!
      }
      ctx!.drawImage(frame, x, y, w, h, 0, 0, canvas.width, canvas.height)
      const out = new VideoFrame(canvas, { timestamp: frame.timestamp })
      frame.close()
      if (!s.poster) {
        s.poster = new Blob() // placeholder so only the first frame makes a poster
        s.poster = await canvas.convertToBlob({ type: 'image/png' }).catch(() => null)
      }
      try {
        await writer.write(out)
      } catch {
        out.close()
        break
      }
    }
  }
  pump()

  const types = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
  const mimeType = types.find((t) => MediaRecorder.isTypeSupported(t)) ?? ''
  const recorder = new MediaRecorder(new MediaStream([generator]), { mimeType, videoBitsPerSecond: 8_000_000 })
  s.recorder = recorder
  recorder.ondataavailable = (e) => {
    if (e.data.size) s.chunks.push(e.data)
  }
  recorder.onstop = () => finish(s)
  recorder.start(1000)
  s.startedAt = Date.now()
  s.timer = self.setTimeout(() => stop(false), MAX_CLIP_SECONDS * 1000)
}

function stop(cancel: boolean) {
  const s = session
  if (!s) return
  s.cancelled = cancel
  clearTimeout(s.timer)
  if (s.recorder.state !== 'inactive') s.recorder.stop()
  else finish(s)
}

async function finish(s: Session) {
  if (session === s) session = null
  s.stream.getTracks().forEach((t) => t.stop())
  if (s.cancelled) {
    tell({ type: 'clip-failed', tabId: s.tabId, error: '' })
    return
  }
  try {
    const clip = new Blob(s.chunks, { type: 'video/webm' })
    if (!clip.size) throw new Error('Nothing was recorded.')
    const image = s.poster && s.poster.size ? s.poster : null
    const id = newId()
    await inbox.put({
      id,
      createdAt: Date.now(),
      kind: 'clip',
      url: s.meta.url,
      title: s.meta.title,
      name: s.meta.name,
      image,
      clip,
      files: [],
      installCommand: '',
      dependencies: [],
      reference: null,
      thumb: image ? await makeThumb(image) : '',
    })
    tell({ type: 'clip-done', tabId: s.tabId, id, count: await inbox.count() })
  } catch (err) {
    tell({ type: 'clip-failed', tabId: s.tabId, error: (err as Error).message })
  }
}

declare const __TEST__: boolean
// Test builds let a test page feed in its own stream, since automation can't start a tab capture.
if (__TEST__) Object.assign(self, { __modexoTest: { recordStream, stop } })

chrome.runtime.onMessage.addListener((msg: ToOffscreen, _sender, sendResponse) => {
  if (msg?.target !== 'offscreen') return false
  if (msg.type === 'record') {
    if (session) {
      sendResponse({ ok: false, error: 'A clip is already recording.' } satisfies Reply)
      return false
    }
    record(msg.streamId, msg.tabId, msg.rect, msg.viewport, msg.meta).then(
      () => sendResponse({ ok: true } satisfies Reply),
      (err) => sendResponse({ ok: false, error: `Recording could not start: ${(err as Error).message}` } satisfies Reply),
    )
    return true
  }
  if (msg.type === 'stop') {
    stop(!!msg.cancel)
    sendResponse({ ok: true } satisfies Reply)
  }
  return false
})
