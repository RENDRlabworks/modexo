import { send, type CodeFile } from '../shared'
import { FILE_RE, isInstall } from './codeblocks'

/**
 * Some docs sites draw their code in a way that can't be read off the page, or only hand it over
 * through their Copy buttons. This presses those buttons with the page's clipboard calls caught
 * (the background script hooks them in the page itself), so what they copy is kept and the
 * clipboard is left alone.
 */

const label = (e: Element) =>
  [e.getAttribute('aria-label'), e.getAttribute('title'), e.textContent].map((s) => (s ?? '').replace(/\s+/g, ' ').trim()).find(Boolean) ?? ''
const shown = (e: Element) => e.getClientRects().length > 0

function press(b: HTMLElement) {
  const o = { bubbles: true, cancelable: true, button: 0, view: window }
  b.dispatchEvent(new PointerEvent('pointerdown', { ...o, pointerType: 'mouse', isPrimary: true }))
  b.dispatchEvent(new MouseEvent('mousedown', o))
  b.dispatchEvent(new PointerEvent('pointerup', { ...o, pointerType: 'mouse', isPrimary: true }))
  b.dispatchEvent(new MouseEvent('mouseup', o))
  b.click()
}

const buttons = (scope: ParentNode, re: RegExp) =>
  Array.from(scope.querySelectorAll<HTMLElement>('button, [role="button"]')).filter((b) => shown(b) && re.test(label(b)) && !/link|url|share|prompt/i.test(label(b)))

/** Presses each button and returns what each one copied. */
async function pressAndCatch(list: HTMLElement[]): Promise<string[]> {
  if (!list.length) return []
  await send({ type: 'copy-watch' })
  for (const b of list.slice(0, 8)) {
    press(b)
    await new Promise((r) => setTimeout(r, 350))
  }
  // Some copy handlers fetch the code first.
  await new Promise((r) => setTimeout(r, 400))
  const copied = await send<string[]>({ type: 'copy-read' }).catch(() => [] as string[])
  return copied.map((t) => t.replace(/\r\n/g, '\n')).filter((t) => t.trim().length > 1)
}

/** Files in copied text: each fenced block (named from its fence or the line above), or the whole text. */
export function filesFromCopy(text: string): { files: CodeFile[]; installs: string[] } {
  const files: CodeFile[] = []
  const installs: string[] = []
  const take = (content: string, info = '', before = '') => {
    const body = content.replace(/^\n+|\s+$/g, '')
    if (!body) return
    if (isInstall(body)) return installs.push(body)
    const words = `${info} ${before}`.split(/[\s"'`=:#*()[\]]+/)
    const name = words.find((w) => FILE_RE.test(w)) ?? ''
    const lang = /^[\w+-]+/.exec(info.trim())?.[0]?.toLowerCase() ?? ''
    files.push({ name, lang, content: body })
  }
  const fence = /(?:^|\n)([^\n]*)\n?```([^\n]*)\n([\s\S]*?)\n```/g
  let m: RegExpExecArray | null
  let any = false
  while ((m = fence.exec(text))) {
    any = true
    take(m[3], m[2], m[1])
  }
  if (!any && /\n/.test(text) && /\b(import|export|function|const|return)\b|<\w/.test(text)) take(text)
  else if (!any && isInstall(text)) installs.push(text.trim())
  return { files, installs }
}

/**
 * The code a page's Copy buttons give: the ones in the code panel, then, with `pageWide` and when
 * those give nothing, a "Copy for AI" or "Copy code" button anywhere on the page.
 */
export async function copiedCode(panel: ParentNode | null, pageWide: boolean): Promise<{ files: CodeFile[]; installs: string[] }> {
  const out = { files: [] as CodeFile[], installs: [] as string[] }
  const add = (texts: string[]) => {
    for (const t of texts) {
      const r = filesFromCopy(t)
      for (const f of r.files) if (!out.files.some((x) => x.content === f.content)) out.files.push(f)
      out.installs.push(...r.installs)
    }
  }
  if (panel) add(await pressAndCatch(buttons(panel, /^copy(\s+(code|file|source))?$/i)))
  if (!out.files.length && pageWide) add(await pressAndCatch(buttons(document, /^copy (for ai|code|source|component)$/i).slice(0, 1)))
  return out
}
