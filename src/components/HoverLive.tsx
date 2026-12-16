import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Entry } from '../types'
import { buildLive } from '../live'
import { isDark } from './LivePreview'

/** The stage a card's component runs on, scaled down to the card. Its shape matches the card's. */
const STAGE_W = 480
const STAGE_H = 360
const KEEP = 24

// Built pages, by entry, version and theme, so hovering a card again starts at once.
// Failures stay cached too: a component that can't run isn't rebuilt on every hover.
const built = new Map<string, Promise<string>>()

function pageFor(entry: Entry, dark: boolean): Promise<string> {
  const key = `${entry.id}:${entry.updatedAt}:${dark ? 'd' : 'l'}`
  let page = built.get(key)
  if (!page) {
    page = buildLive(entry.files, dark, entry.sourceUrl).then((live) => live.html)
    page.catch(() => {})
    built.set(key, page)
    if (built.size > KEEP) built.delete(built.keys().next().value!)
  }
  return page
}

/**
 * The card's component running live over its screenshot while the card is hovered. It shows
 * once the component has rendered, so the screenshot stays meanwhile and when it can't run.
 * Clicks pass through to the card.
 */
export function HoverLive({ entry }: { entry: Entry }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<HTMLIFrameElement>(null)
  const [doc, setDoc] = useState('')
  const [ready, setReady] = useState(false)
  const [scale, setScale] = useState(0)

  useLayoutEffect(() => {
    const box = boxRef.current
    if (box) setScale(box.clientWidth / STAGE_W)
  }, [])

  useEffect(() => {
    let live = true
    pageFor(entry, isDark()).then(
      (html) => live && setDoc(html),
      () => {},
    )
    return () => {
      live = false
    }
  }, [entry])

  useEffect(() => {
    if (!doc) return
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frameRef.current?.contentWindow || !e.data || typeof e.data !== 'object') return
      if ((e.data as { modexoLive?: string }).modexoLive === 'ready') setReady(true)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [doc])

  return (
    <div ref={boxRef} className={`card-live${ready ? ' is-ready' : ''}`} aria-hidden="true">
      {doc && scale > 0 && (
        <iframe
          ref={frameRef}
          title=""
          // Scripts only: no same-origin, so the saved code can't read the library.
          sandbox="allow-scripts"
          srcDoc={doc}
          tabIndex={-1}
          style={{ width: STAGE_W, height: STAGE_H, transform: `scale(${scale})` }}
        />
      )}
    </div>
  )
}
