import { looksLikeCode } from '../../../src/guess'
import { getPlaces, send, type Details, type ToTab } from '../shared'
import { clipDone, recordClip } from './clip'
import { savePanel, type Form, type Shot } from './panel'
import { frameOf, pick, type Choice, type Mode } from './pick'
import { suggest } from './suggest'
import { quiet, screenshot, sweep, toast } from './ui'

/**
 * Saving something from a page, the same way on every site: choose a part of it, take a picture or a clip of that,
 * then name it and put it in a category. Injected when the toolbar button is first pressed on a page.
 */

declare global {
  interface Window {
    __modexoCapture?: boolean
  }
}

/** What pressing the button again does while a save is under way: call the step off, or go back to the panel. */
let again: (() => void) | null = null

async function take({ mode, element, rect }: Choice): Promise<Shot | null> {
  const part = element ? await frameOf(element) : rect
  const page = { url: location.href, title: document.title }
  if (mode === 'picture') {
    return { ...page, kind: element ? 'element' : 'area', image: await screenshot(part), element, clip: null }
  }
  const { name } = suggest(element, [])
  const recording = recordClip(part, { ...page, name })
  again = recording.cancel
  const clip = await recording.clip
  return clip && { ...page, kind: 'clip', image: clip.image, element, clip }
}

const drop = (shot: Shot | null) => shot?.clip && send({ type: 'inbox-remove', id: shot.clip.id }).catch(() => {})

async function saveFromPage() {
  quiet()
  const selected = String(getSelection() ?? '')
  const places = await getPlaces()
  const form: Form = { name: null, category: null, notes: '', code: '', reference: null, project: places.lastProject }
  // Code that is selected on the page comes along.
  if (looksLikeCode(selected)) {
    form.code = selected.trim()
    getSelection()?.removeAllRanges()
  }

  let mode: Mode = 'picture'
  let shot: Shot | null = null
  for (;;) {
    const picking = pick(mode)
    again = picking.cancel
    const choice = await picking.choice
    const next = choice && (await take(choice))
    if (choice) mode = choice.mode
    if (next) {
      void drop(shot)
      shot = next
      form.reference = null
    }
    // Changing one's mind about a first try ends it. About a second one, the first is still there.
    if (!shot) return
    const { url, title, kind, image, clip } = shot
    let category = ''
    let open = false
    const panel = savePanel(shot, form, places, async (details: Details) => {
      category = details.category ?? ''
      open = clip
        ? await send<boolean>({ type: 'clip-save', id: clip.id, details })
        : await send<boolean>({ type: 'save', capture: { ...details, kind, url, title, image } })
    })
    again = panel.again
    const outcome = await panel.outcome
    if (outcome === 'retake') continue
    if (outcome === 'closed') return void drop(shot)
    toast(category ? `Saved to ${category}` : 'Saved', {
      sub: open ? undefined : 'It goes into your library when you open Modexo',
      action: { label: 'Open Modexo', run: () => send({ type: 'open-app' }).catch((e: Error) => toast(e.message, { error: true })) },
    })
    return
  }
}

function press() {
  if (again) return again()
  again = () => {}
  saveFromPage()
    .catch((err: Error) => toast(err.message, { error: true }))
    .finally(() => (again = null))
}

if (!window.__modexoCapture) {
  window.__modexoCapture = true
  sweep()
  chrome.runtime.onMessage.addListener((msg: ToTab, _sender, reply) => {
    if (msg.type === 'start') {
      press()
      reply(true)
    } else if (msg.type === 'clip-saved') reply(clipDone(msg))
    else if (msg.type === 'clip-failed') reply(clipDone(new Error(msg.error)))
    return false
  })
}
