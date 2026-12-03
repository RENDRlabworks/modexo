import { useEffect, useMemo, useRef } from 'react'
import { highlight, languageLabel } from '../highlight'
import { CopyButton } from './CopyButton'

interface Props {
  code: string
  lang: string
  /** File name shown in the header in place of the language. */
  name?: string
  copyLabel?: string
  onCopyError?: () => void
  /** Search text to highlight; the first match scrolls into view. */
  mark?: string
}

/** One highlight shared by every code block, styled by ::highlight(modexo-search). */
let shared: Highlight | null = null
function searchHighlight() {
  if (typeof CSS === 'undefined' || !('highlights' in CSS) || typeof Highlight === 'undefined') return null
  if (!shared) {
    shared = new Highlight()
    CSS.highlights.set('modexo-search', shared)
  }
  return shared
}

/** Ranges covering every case-insensitive match of `term` in the element's text, across token spans. */
function rangesFor(root: Element, term: string): Range[] {
  const nodes: Text[] = []
  const starts: number[] = []
  let text = ''
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    nodes.push(n as Text)
    starts.push(text.length)
    text += n.nodeValue ?? ''
  }
  const lower = text.toLowerCase()
  // Finds the text node holding character `at`; `end` picks the earlier node at a boundary.
  const locate = (at: number, end: boolean) => {
    let i = nodes.length - 1
    while (i > 0 && (end ? starts[i] >= at : starts[i] > at)) i--
    return { node: nodes[i], offset: at - starts[i] }
  }
  const out: Range[] = []
  for (let at = lower.indexOf(term); at !== -1 && out.length < 200; at = lower.indexOf(term, at + term.length)) {
    const a = locate(at, false)
    const b = locate(at + term.length, true)
    const r = document.createRange()
    r.setStart(a.node, a.offset)
    r.setEnd(b.node, b.offset)
    out.push(r)
  }
  return out
}

export function CodeBlock({ code, lang, name, copyLabel = 'Copy code', onCopyError, mark }: Props) {
  const result = useMemo(() => highlight(code, lang), [code, lang])
  const lines = useMemo(() => code.split('\n').length, [code])
  const codeRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const el = codeRef.current
    const hl = searchHighlight()
    if (!el || !mark) return
    const ranges = rangesFor(el, mark.toLowerCase())
    if (!ranges.length) return
    if (hl) for (const r of ranges) hl.add(r)
    // Bring the first match into view inside the code box, without moving the page.
    const pre = el.parentElement
    const first = ranges[0].getBoundingClientRect()
    if (pre) {
      const box = pre.getBoundingClientRect()
      pre.scrollTop += first.top - box.top - box.height / 3
      pre.scrollLeft += Math.max(0, first.right - box.right + 24)
    }
    return () => {
      if (hl) for (const r of ranges) hl.delete(r)
    }
  }, [mark, result])
  return (
    <div className="code-block">
      <div className="code-head">
        <span className="code-meta">
          {name ? <span className="code-name">{name}</span> : result.lang ? languageLabel(result.lang) : 'Code'}
          <span className="dot" aria-hidden="true">
            ·
          </span>
          {lines} {lines === 1 ? 'line' : 'lines'}
        </span>
        <CopyButton text={code} label={copyLabel} onError={onCopyError} />
      </div>
      <pre className="code-pre">
        <code ref={codeRef} className="hljs" dangerouslySetInnerHTML={{ __html: result.html }} />
      </pre>
    </div>
  )
}
