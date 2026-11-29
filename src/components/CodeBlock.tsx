import { useMemo } from 'react'
import { highlight, languageLabel } from '../highlight'
import { CopyButton } from './CopyButton'

export function CodeBlock({ code, lang, onCopyError }: { code: string; lang: string; onCopyError?: () => void }) {
  const result = useMemo(() => highlight(code, lang), [code, lang])
  const lines = useMemo(() => code.split('\n').length, [code])
  return (
    <div className="code-block">
      <div className="code-head">
        <span className="code-meta">
          {result.lang ? languageLabel(result.lang) : 'Code'}
          <span className="dot" aria-hidden="true">
            ·
          </span>
          {lines} {lines === 1 ? 'line' : 'lines'}
        </span>
        <CopyButton text={code} label="Copy code" onError={onCopyError} />
      </div>
      <pre className="code-pre">
        <code className="hljs" dangerouslySetInnerHTML={{ __html: result.html }} />
      </pre>
    </div>
  )
}
