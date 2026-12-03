import { MAX_CLIP_SECONDS, send, type CaptureInput } from '../shared'
import { recordClip } from './clip'
import { el, guessName, onEscape, savedToast, screenshot, toast, ui, type Rect } from './ui'

const MAX_BYTES = 60 * 1024 * 1024

function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error)
    r.readAsDataURL(b)
  })
}

const sourceOf = (v: HTMLVideoElement) => v.currentSrc || v.src || v.querySelector('source')?.src || ''

/** The video file itself, fetched by the page first and by the extension if the page can't. */
async function fetchVideo(src: string): Promise<string> {
  try {
    const res = await fetch(src)
    if (!res.ok) throw new Error(String(res.status))
    const blob = await res.blob()
    if (blob.size > MAX_BYTES) throw new Error('too large')
    return await blobToDataUrl(blob.type.startsWith('video/') ? blob : new Blob([blob], { type: 'video/mp4' }))
  } catch {
    if (src.startsWith('blob:')) throw new Error('This video streams in pieces, so there is no file to save.')
    return send<string>({ type: 'fetch-video', url: src })
  }
}

const visibleRect = (v: Element): Rect => {
  const r = v.getBoundingClientRect()
  const x = Math.max(0, r.left)
  const y = Math.max(0, r.top)
  return { x, y, w: Math.min(window.innerWidth, r.right) - x, h: Math.min(window.innerHeight, r.bottom) - y }
}

/** Lists the videos on the page. Each can be saved as a file when the site allows it, or recorded. */
export function pickVideo(): Promise<void> {
  return new Promise((resolve) => {
    const videos = Array.from(document.querySelectorAll('video')).filter((v) => v.getClientRects().length)
    const body = el('div', { class: 'panel-body' })
    const closeBtn = el('button', { class: 'btn icon', ariaLabel: 'Close', textContent: '✕' })
    const outline = el('div', { class: 'outline' })
    outline.hidden = true
    const panel = el(
      'div',
      { class: 'panel', role: 'dialog', ariaLabel: 'Save a video' },
      el('div', { class: 'panel-head' }, el('h2', { textContent: 'Save a video to Modexo' }), closeBtn),
      el('div', {
        class: 'panel-sub',
        textContent: `Saves the video file when the site allows it, up to ${MAX_CLIP_SECONDS} seconds. Otherwise record the part you want.`,
      }),
      body,
    )
    const finish = () => {
      offEsc()
      panel.remove()
      outline.remove()
      resolve()
    }
    closeBtn.onclick = finish
    const offEsc = onEscape(finish)

    if (!videos.length) body.append(el('p', { class: 'empty', textContent: 'No videos on this page. Start playing one and try again, or record a clip.' }))

    videos.forEach((v, i) => {
      const src = sourceOf(v)
      const d = v.duration
      const long = Number.isFinite(d) && d > MAX_CLIP_SECONDS + 0.05
      const stream = !src || src.startsWith('blob:')
      const meta = [
        `${v.videoWidth || Math.round(v.clientWidth)} × ${v.videoHeight || Math.round(v.clientHeight)}`,
        Number.isFinite(d) ? `${d.toFixed(1)}s` : 'live',
        stream ? 'streamed' : new URL(src, location.href).hostname,
      ].join(' · ')
      const msg = el('div', { class: 'msg' })
      const save = el('button', { class: 'btn accent', textContent: 'Save video' })
      const rec = el('button', { class: 'btn', textContent: 'Record it' })
      if (long) {
        save.disabled = true
        msg.textContent = `Longer than ${MAX_CLIP_SECONDS} seconds. Record the part you want.`
      }
      const item = el(
        'div',
        { class: 'item' },
        el(
          'div',
          { class: 'item-main' },
          el('div', { class: 'item-row' }, el('strong', { textContent: `Video ${i + 1}` }), el('span', { class: 'video-meta', textContent: meta })),
          el('div', { class: 'item-row' }, save, rec),
          msg,
        ),
      )
      item.onmouseenter = () => {
        const r = v.getBoundingClientRect()
        outline.hidden = false
        Object.assign(outline.style, { left: `${r.left - 3}px`, top: `${r.top - 3}px`, width: `${r.width + 6}px`, height: `${r.height + 6}px` })
      }
      item.onmouseleave = () => (outline.hidden = true)
      save.onclick = async () => {
        save.disabled = true
        save.textContent = 'Saving'
        msg.textContent = ''
        try {
          const clip = await fetchVideo(src)
          v.scrollIntoView({ block: 'nearest' })
          panel.hidden = true
          outline.hidden = true
          const image = await screenshot(visibleRect(v))
          const capture: CaptureInput = {
            kind: 'video',
            url: location.href,
            title: document.title,
            name: guessName(),
            image,
            clip,
            files: [],
            installCommand: '',
            dependencies: [],
            reference: null,
          }
          const { id } = await send<{ id: string }>({ type: 'save', capture })
          finish()
          savedToast(id, 'Video')
        } catch (err) {
          panel.hidden = false
          save.disabled = false
          save.textContent = 'Save video'
          const text = (err as Error).message
          msg.textContent = /CORS|Failed to fetch|NetworkError|answered/.test(text)
            ? "This site doesn't allow saving its video file. Record it instead."
            : text
        }
      }
      rec.onclick = () => {
        finish()
        v.scrollIntoView({ block: 'nearest' })
        recordClip(visibleRect(v)).catch((e) => toast((e as Error).message, { error: true }))
      }
      body.append(item)
    })
    ui().append(outline, panel)
  })
}
