import { MAX_CLIP_SECONDS, send, type PageMeta, type Rect } from '../shared'
import { view } from './page'
import { clear, el, onEscape, place, show, takeFocus } from './ui'

export interface Clip {
  /** Where the recorder left it, in the extension's inbox. */
  id: string
  /** A still from its start. */
  image: string
  seconds: number
}

/** Hands the recording in progress its result: the clip, or why there is none. */
let settle: ((r: Clip | Error) => void) | null = null

/** The recorder is done, whoever stopped it. False when this page didn't start it. */
export function clipDone(r: Clip | Error) {
  if (!settle) return false
  settle(r)
  return true
}

/**
 * Records part of the view. A countdown leaves time to get a hover or a scroll ready, then it records until Stop,
 * Escape, the toolbar button or the time limit. The controls sit outside the part being recorded, so they don't end
 * up in it. Resolves to null when it is called off.
 */
export function recordClip(rect: Rect, meta: PageMeta): { clip: Promise<Clip | null>; cancel: () => void } {
  const { w, h } = view()
  const whole = rect.w >= w - 4 && rect.h >= h - 4
  const frame = el('div', { class: 'frame', hidden: whole })
  place(frame, rect)
  const time = el('span', { class: 'time', role: 'status' })
  const stopButton = el('button', { class: 'btn sm stop', textContent: 'Stop', hidden: true, onclick: () => stop(false) })
  const controls = el(
    'div',
    { class: 'controls' },
    el('span', { class: 'dot rec' }),
    time,
    stopButton,
    el('button', { class: 'btn sm bare', textContent: 'Cancel', onclick: () => stop(true) }),
  )
  // Under the part being recorded, or above it, or in a corner when it fills the view.
  const left = `${Math.min(Math.max(8, rect.x), w - 260)}px`
  if (rect.y + rect.h + 60 < h) Object.assign(controls.style, { left, top: `${rect.y + rect.h + 12}px` })
  else if (rect.y > 60) Object.assign(controls.style, { left, top: `${rect.y - 54}px` })
  else Object.assign(controls.style, { right: '16px', bottom: '16px' })

  let started = false
  let calledOff = false
  let stopping = false
  let ticking = 0

  function stop(cancel: boolean) {
    // Before it runs there is nothing to keep, so stopping calls it off.
    if (!started) {
      calledOff = true
      end?.()
      return
    }
    stopping = true
    time.textContent = cancel ? 'Cancelling' : 'Saving'
    stopButton.disabled = true
    void send({ type: 'clip-stop', cancel }).catch((err: Error) => settle?.(err))
  }
  let end: (() => void) | null = null

  const run = async (): Promise<Clip | null> => {
    show(frame, controls)
    takeFocus()
    const offEscape = onEscape(() => stop(!started))
    try {
      for (let n = 3; n > 0 && !calledOff; n--) {
        time.textContent = `Recording in ${n}${whole ? '. Esc stops it' : ''}`
        await new Promise<void>((resolve) => {
          end = resolve
          setTimeout(resolve, 1000)
        })
      }
      if (calledOff) return null
      time.textContent = 'Starting'
      if (whole) controls.style.visibility = 'hidden'
      const done = new Promise<Clip | Error>((resolve) => (settle = resolve))
      await send({ type: 'clip-start', rect, viewport: { w, h }, ratio: window.devicePixelRatio, meta })
      started = true
      if (calledOff) stop(true)
      stopButton.hidden = calledOff
      const t0 = Date.now()
      const tick = () => {
        if (!stopping) time.textContent = `${Math.floor((Date.now() - t0) / 1000)} of ${MAX_CLIP_SECONDS} s`
      }
      tick()
      ticking = window.setInterval(tick, 250)
      const result = await done
      if (!(result instanceof Error)) return result
      // No message means it was called off.
      if (result.message) throw result
      return null
    } finally {
      settle = null
      clearInterval(ticking)
      offEscape()
      clear(frame, controls)
    }
  }
  return { clip: run(), cancel: () => stop(true) }
}
