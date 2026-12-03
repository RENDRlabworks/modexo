import { send, type CaptureInput, type Mode, type ToTab } from '../shared'
import { clipEnded, recordClip } from './clip'
import { pickCode } from './code'
import { pickElement } from './element'
import { extractReference } from './reference'
import { selectRegion } from './region'
import { guessName, savedToast, screenshot, toast, type Rect } from './ui'
import { pickVideo } from './video'

/**
 * Injected into a tab when a capture starts. Runs once per page; later starts reuse it.
 */

declare global {
  interface Window {
    __modexoCapture?: boolean
  }
}

let busy = false

async function area() {
  const rect = await selectRegion('<b>Drag over the part to capture</b>')
  if (!rect) return
  await save({ kind: 'area', name: guessName(), image: await screenshot(rect) }, 'Screenshot')
}

async function element() {
  const target = await pickElement()
  if (!target) return
  // Bring the element fully into view when it fits, so the screenshot shows all of it.
  const r0 = target.getBoundingClientRect()
  if (r0.height <= window.innerHeight && (r0.top < 0 || r0.bottom > window.innerHeight)) {
    target.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
    await new Promise((res) => setTimeout(res, 120))
  }
  // A little room around the element keeps glows and shadows in the shot.
  const PAD = 16
  const r = target.getBoundingClientRect()
  const x = Math.max(0, r.left - PAD)
  const y = Math.max(0, r.top - PAD)
  const rect: Rect = { x, y, w: Math.min(window.innerWidth, r.right + PAD) - x, h: Math.min(window.innerHeight, r.bottom + PAD) - y }
  const image = await screenshot(rect)
  const reference = extractReference(target)
  await save({ kind: 'element', name: guessName(target), image, reference }, 'Element')
}

async function save(part: Partial<CaptureInput> & Pick<CaptureInput, 'kind'>, what: string) {
  const capture: CaptureInput = {
    url: location.href,
    title: document.title,
    name: '',
    image: '',
    clip: '',
    files: [],
    installCommand: '',
    dependencies: [],
    reference: null,
    ...part,
  }
  const { id, project } = await send<{ id: string; project?: string }>({ type: 'save', capture })
  savedToast(id, what, project)
}

const MODES: Record<Mode, () => Promise<void>> = {
  area,
  element,
  code: pickCode,
  video: pickVideo,
  clip: () => recordClip(),
}

async function run(mode: Mode) {
  if (busy) return
  busy = true
  try {
    await MODES[mode]()
  } catch (err) {
    toast((err as Error).message, { error: true })
  } finally {
    busy = false
  }
}

if (!window.__modexoCapture) {
  window.__modexoCapture = true
  chrome.runtime.onMessage.addListener((msg: ToTab, _sender, sendResponse) => {
    if (msg.type === 'mode') run(msg.mode)
    else if (msg.type === 'clip-saved') {
      clipEnded()
      savedToast(msg.id, 'Clip', msg.project)
    } else if (msg.type === 'clip-failed') {
      clipEnded()
      if (msg.error) toast(msg.error, { error: true })
    }
    sendResponse({ ok: true })
    return false
  })
}
