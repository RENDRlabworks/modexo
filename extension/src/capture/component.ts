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
    // Code editors only draw the lines on screen: have them hand over the whole file.
    await send({ type: 'read-editors' }).catch(() => null)
    const { code, installs } = sortBlocks()
    let files: CodeFile[] = code.map((b) => ({ name: b.name, lang: b.lang, content: b.text }))
    let installTexts = installs.map((b) => b.text)
    // The site's own Copy buttons give whole files, where the page can show code cut short. They
    // stand in for the code tab's blocks, and, when nothing could be read, a page-wide "Copy for
    // AI" button is tried too.
    const panel = opened?.panel ?? null
    const copied = await copiedCode(panel, !files.length)
    if (copied.files.length) {
      files = [...code.filter((b) => !panel?.contains(b.el)).map((b) => ({ name: b.name, lang: b.lang, content: b.text })), ...copied.files]
      // A name the page showed for the same file is kept.
      for (const f of files) if (!f.name) f.name = code.find((b) => b.name && panel?.contains(b.el) && sameStart(b.text, f.content))?.name ?? ''
    }
    installTexts = [...installTexts, ...copied.installs]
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

/** Whether two copies of a file start the same way, for matching a cut-short copy to a whole one. */
const sameStart = (a: string, b: string) => {
  const head = (t: string) => t.replace(/\s+/g, '').slice(0, 200)
  return head(a).length > 20 && head(a) === head(b)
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
