import { useMemo } from 'react'
import { highlight, languageLabel } from '../highlight'
import { CopyButton } from './CopyButton'

interface Props {
  code: string
  lang: string
  /** File name shown in the header in place of the language. */
  name?: string
  copyLabel?: string
  onCopyError?: () => void
}

export function CodeBlock({ code, lang, name, copyLabel = 'Copy code', onCopyError }: Props) {
  const result = useMemo(() => highlight(code, lang), [code, lang])
  const lines = useMemo(() => code.split('\n').length, [code])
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
        <code className="hljs" dangerouslySetInnerHTML={{ __html: result.html }} />
      </pre>
    </div>
  )
}
