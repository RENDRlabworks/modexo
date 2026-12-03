import { MAX_CLIP_SECONDS, send } from '../shared'
import { selectRegion } from './region'
import { el, guessName, onEscape, pageMeta, toast, ui, type Rect } from './ui'

let active: { stop: (cancel: boolean) => void; cleanup: () => void } | null = null

/** Stops the recording in this tab, if there is one. */
export const stopClip = (cancel = false) => active?.stop(cancel)

/**
 * Records a region of the tab. A short countdown gives time to set up a hover or scroll, then
 * the extension records until Stop, Escape, or the time limit. Controls sit outside the region
 * so they don't end up in the clip.
 */
export async function recordClip(preset?: Rect): Promise<void> {
  if (active) return
  const rect = preset ?? (await selectRegion('<b>Drag over the part to record</b>'))
  if (!rect) return
  const r = {
    x: Math.max(0, rect.x),
    y: Math.max(0, rect.y),
    w: Math.min(rect.w, window.innerWidth - Math.max(0, rect.x)),
    h: Math.min(rect.h, window.innerHeight - Math.max(0, rect.y)),
  }
  const whole = r.w >= window.innerWidth - 4 && r.h >= window.innerHeight - 4
  const frame = el('div', { class: 'frame' })
  Object.assign(frame.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` })
  const dot = el('span', { class: 'dot rec' })
  const time = el('span', { textContent: '3' })
  const stopBtn = el('button', { class: 'btn danger', textContent: 'Stop' })
  const cancelBtn = el('button', { class: 'btn', textContent: 'Cancel' })
  const controls = el('div', { class: 'controls' }, dot, time, stopBtn, cancelBtn)
  // Below the region, or above it, or (for the whole view) out of the way in a corner.
  const below = r.y + r.h + 56 < window.innerHeight
  const above = r.y > 56
  Object.assign(controls.style, below
    ? { left: `${Math.max(8, r.x)}px`, top: `${r.y + r.h + 12}px` }
    : above
      ? { left: `${Math.max(8, r.x)}px`, top: `${r.y - 50}px` }
      : { right: '16px', bottom: '16px' })
  const layer = ui()
  if (!whole) layer.append(frame)
  layer.append(controls)

  let started = false
  let ended = false
  let tick = 0
  const cleanup = () => {
    ended = true
    active = null
    clearInterval(tick)
    offEsc()
    frame.remove()
    controls.remove()
  }
  const stop = (cancel: boolean) => {
    if (ended) return
    if (!started) {
      cleanup()
      return
    }
    stopBtn.disabled = true
    time.textContent = cancel ? 'Cancelling' : 'Saving'
    send({ type: 'clip-stop', cancel }).catch(() => {})
    if (cancel) cleanup()
  }
  active = { stop, cleanup }
  stopBtn.onclick = () => stop(false)
  cancelBtn.onclick = () => stop(true)
  const offEsc = onEscape(() => stop(!started))

  // Countdown, then hide the controls if they would sit inside the recording.
  for (let n = 3; n > 0 && !ended; n--) {
    time.textContent = whole ? `Recording in ${n}. Esc or the Modexo icon stops it` : `Recording in ${n}`
    await new Promise((res) => setTimeout(res, 1000))
  }
  if (ended) return
  if (whole) controls.style.visibility = 'hidden'
  try {
    await send({ type: 'clip-start', rect: r, viewport: { w: window.innerWidth, h: window.innerHeight }, meta: pageMeta(guessName()) })
  } catch (err) {
    cleanup()
    toast((err as Error).message, { error: true })
    return
  }
  started = true
  const t0 = Date.now()
  const show = () => {
    const s = (Date.now() - t0) / 1000
    time.textContent = `${s.toFixed(0)}s of ${MAX_CLIP_SECONDS}s`
  }
  show()
  tick = window.setInterval(show, 250)
}

/** Called when the recorder finishes, whoever stopped it: Stop, Escape, the popup or the time limit. */
export function clipEnded() {
  active?.cleanup()
}
