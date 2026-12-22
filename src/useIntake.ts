import { useEffect, useRef, useState } from 'react'
import { draftFromFiles, draftFromPaste, type Draft } from './intake'

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))
const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files')

/**
 * Pasting or dropping a picture, clip, link or code anywhere on the page. `ready` says whether the page itself is
 * showing: an open form or component takes its own. Returns whether files are being dragged over the page.
 */
export function useIntake(ready: () => boolean, onDraft: (d: Draft) => void) {
  const [dragging, setDragging] = useState(false)
  const on = useRef({ ready, onDraft })
  on.current = { ready, onDraft }

  useEffect(() => {
    let depth = 0
    const paste = (e: ClipboardEvent) => {
      if (!e.clipboardData || isTyping(e.target) || !on.current.ready()) return
      const draft = draftFromPaste(e.clipboardData)
      if (!draft) return
      e.preventDefault()
      on.current.onDraft(draft)
    }
    const enter = (e: DragEvent) => {
      if (!hasFiles(e) || !on.current.ready()) return
      depth++
      setDragging(true)
    }
    const leave = () => {
      depth = Math.max(0, depth - 1)
      if (!depth) setDragging(false)
    }
    // Without this the browser would open a dropped file in place of the app.
    const over = (e: DragEvent) => hasFiles(e) && e.preventDefault()
    const drop = async (e: DragEvent) => {
      depth = 0
      setDragging(false)
      if (!hasFiles(e)) return
      e.preventDefault()
      if (!on.current.ready()) return
      const draft = await draftFromFiles(Array.from(e.dataTransfer!.files))
      if (draft) on.current.onDraft(draft)
    }
    window.addEventListener('paste', paste)
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragleave', leave)
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('paste', paste)
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('dragover', over)
      window.removeEventListener('drop', drop)
    }
  }, [])

  return dragging
}
