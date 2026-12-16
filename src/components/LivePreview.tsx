import { useEffect, useRef, useState } from 'react'
import type { CodeFile } from '../types'
import { LiveError, buildLive } from '../live'
import type { Control } from '../props'

export type LiveStatus = 'loading' | 'ready' | 'error'

const TIMEOUT_MS = 20_000

/** Whether the app shows dark, so a live component starts in the same theme. */
export const isDark = () => {
  const t = document.documentElement.dataset.theme
  return t === 'light' ? false : t === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : true
}

/**
 * The entry's code running in a sandboxed iframe laid over the screenshot. It stays invisible
 * until the component has rendered, so the screenshot shows meanwhile and when it can't run.
 */
export function LivePreview({
  files,
  source,
  title,
  visible,
  values,
  replay,
  onStatus,
  onControls,
  onEscape,
}: {
  files: CodeFile[]
  /** The page it was saved from, whose library's registry can fill in files it imports but doesn't include. */
  source: string
  title: string
  visible: boolean
  /** Playground values that differ from the component's own, by prop name. */
  values: Record<string, unknown>
  /** Changes to start the component over, for ones that only read their props when they start. */
  replay: number
  onStatus: (status: LiveStatus, message?: string) => void
  onControls: (controls: Control[], component: string) => void
  onEscape: () => void
}) {
  const frameRef = useRef<HTMLIFrameElement>(null)
  const [doc, setDoc] = useState('')
  const [ready, setReady] = useState(false)
  const report = useRef(onStatus)
  report.current = onStatus
  const escape = useRef(onEscape)
  escape.current = onEscape
  const controls = useRef(onControls)
  controls.current = onControls

  useEffect(() => {
    let live = true
    setReady(false)
    setDoc('')
    report.current('loading')
    buildLive(files, isDark(), source).then(
      (built) => {
        if (!live) return
        setDoc(built.html)
        controls.current(built.controls, built.component)
      },
      (err) => live && report.current('error', err instanceof LiveError ? err.message : `It couldn't be put together: ${(err as Error).message}`),
    )
    return () => {
      live = false
    }
  }, [files, source])

  useEffect(() => {
    if (!doc) return
    let done = false
    const timer = setTimeout(() => {
      done = true
      report.current('error', "It didn't finish loading. Its packages may be unreachable offline.")
    }, TIMEOUT_MS)
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frameRef.current?.contentWindow || !e.data || typeof e.data !== 'object') return
      const { modexoLive, message } = e.data as { modexoLive?: string; message?: string }
      if (modexoLive === 'escape') return escape.current()
      if (done) return
      if (modexoLive === 'ready') {
        done = true
        clearTimeout(timer)
        setReady(true)
        report.current('ready')
      } else if (modexoLive === 'error') {
        done = true
        clearTimeout(timer)
        report.current('error', message || 'The component crashed.')
      }
    }
    window.addEventListener('message', onMessage)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('message', onMessage)
    }
  }, [doc])

  // Hand the playground's values to the component once it runs, and whenever they change.
  useEffect(() => {
    if (ready) frameRef.current?.contentWindow?.postMessage({ modexoProps: values, modexoKey: replay }, '*')
  }, [ready, values, replay])

  if (!doc) return null
  return (
    <iframe
      ref={frameRef}
      className={`live-frame${ready && visible ? ' is-on' : ''}`}
      title={`Live preview of ${title}`}
      // Scripts only: no same-origin, so the saved code can't read the library.
      sandbox="allow-scripts"
      srcDoc={doc}
      tabIndex={ready && visible ? 0 : -1}
      aria-hidden={!(ready && visible)}
    />
  )
}
