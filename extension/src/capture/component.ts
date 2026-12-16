import { send, type CaptureInput, type CodeFile } from '../shared'
import { cleanInstall, packagesOf } from './codeblocks'
import { sortBlocks, withRegistry } from './code'
import { pickElement, shootElement } from './element'
import { findPreview } from './preview'
import { openCodeTab } from './tabs'
import { copiedCode } from './copy'
import { closeToast, guessName, screenshot, toast } from './ui'

/**
 * Save component: one click from a docs page to the library. Keeps every code block and the
 * install command, adds the library's registry files, takes the demo on the page as the
 * thumbnail, and saves it to be added straight to the library, with no review.
 */
export async function saveComponent() {
  toast('Saving component…', { busy: true, stay: true })
  try {
    // The thumbnail first, while the demo is showing.
    const target = findPreview(sortBlocks().code.map((b) => b.el))
    const shot = target ? await shootElement(target) : { image: await screenshot(), reference: null }
    // Then the code, opening the Code tab when the code only appears there.
    const opened = await openCodeTab(target, () => sortBlocks().code.length)
    const { code, installs } = sortBlocks()
    let files: CodeFile[] = code.map((b) => ({ name: b.name, lang: b.lang, content: b.text }))
    let installTexts = installs.map((b) => b.text)
    // No code to read on the page: take what the site's own Copy buttons give.
    if (!files.length) {
      const copied = await copiedCode(opened?.panel ?? null)
      files = copied.files
      installTexts = [...installTexts, ...copied.installs]
    }
    await opened?.back()
    const installText = installTexts[0] ?? ''
    const cmd = installText ? cleanInstall(installText) : ''
    const merged = await withRegistry(files, cmd)
    const name = guessName()
    const capture: CaptureInput = {
      kind: merged.files.length ? 'code' : 'element',
      url: location.href,
      title: document.title,
      name,
      image: shot.image,
      clip: '',
      files: merged.files,
      installCommand: cmd,
      dependencies: [...new Set([...(installText ? packagesOf(installText) : []), ...merged.dependencies])],
      reference: shot.reference,
      auto: true,
    }
    const { id, project } = await send<{ id: string; project?: string }>({ type: 'save', capture })
    const n = merged.files.length
    const parts = [n ? `${n} ${n === 1 ? 'file' : 'files'}` : 'No code found, picture only', target ? '' : 'thumbnail is the whole view']
    toast(`${name || 'Component'} saved to ${project || 'your library'}`, {
      sub: parts.filter(Boolean).join(', '),
      actions: [
        { label: 'Change thumbnail', run: () => retake(id) },
        { label: 'Open', run: () => send({ type: 'open-app' }).catch((e) => toast(e.message, { error: true })) },
      ],
    })
  } catch (err) {
    closeToast()
    throw err
  }
}

/** Picks a different thumbnail for a component saved a moment ago. */
async function retake(id: string) {
  const target = await pickElement({ hint: '<b>Click the component</b> to use as the thumbnail', skip: 'Use whole view' })
  if (!target) return
  try {
    const shot = target === 'skip' ? { image: await screenshot(), reference: null } : await shootElement(target)
    const capture: CaptureInput = {
      kind: 'element',
      url: location.href,
      title: document.title,
      name: '',
      image: shot.image,
      clip: '',
      files: [],
      installCommand: '',
      dependencies: [],
      reference: shot.reference,
    }
    await send({ type: 'retake', id, capture })
    toast('Thumbnail changed')
  } catch (err) {
    toast((err as Error).message, { error: true })
  }
}
