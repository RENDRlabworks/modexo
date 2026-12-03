import { useMemo, useState, type KeyboardEvent } from 'react'
import { XIcon } from './Icons'

export function normalizeTag(t: string) {
  return t.trim().replace(/^#+/, '').replace(/\s+/g, ' ').toLowerCase()
}

interface Props {
  id?: string
  value: string[]
  onChange: (tags: string[]) => void
  suggestions: string[]
  placeholder?: string
  /** Suggestions to show while the field is empty and focused. */
  showAllWhenEmpty?: boolean
}

export function TagInput({ id, value, onChange, suggestions, placeholder = 'pricing, navbar, motion', showAllWhenEmpty }: Props) {
  const [text, setText] = useState('')
  const [focused, setFocused] = useState(false)

  const commit = (raw: string) => {
    const parts = raw.split(',').map(normalizeTag).filter(Boolean)
    if (!parts.length) return
    const next = [...value]
    for (const p of parts) if (!next.includes(p)) next.push(p)
    onChange(next)
    setText('')
  }

  const matches = useMemo(() => {
    const q = normalizeTag(text)
    if (!q) return showAllWhenEmpty ? suggestions.filter((s) => !value.includes(s)).slice(0, 12) : []
    return suggestions.filter((s) => !value.includes(s) && s.includes(q) && s !== q).slice(0, 8)
  }, [text, suggestions, value])

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',' || (e.key === 'Tab' && text.trim())) {
      if (text.trim()) {
        e.preventDefault()
        commit(text)
      } else if (e.key === ',') e.preventDefault()
    } else if (e.key === 'Backspace' && !text && value.length) {
      onChange(value.slice(0, -1))
    }
  }

  return (
    <div className="tag-input-wrap">
      <div className="tag-input input">
        {value.map((t) => (
          <span key={t} className="tag-token">
            {t}
            <button type="button" aria-label={`Remove tag ${t}`} onClick={() => onChange(value.filter((v) => v !== t))}>
              <XIcon size={12} />
            </button>
          </span>
        ))}
        <input
          id={id}
          value={text}
          onChange={(e) => {
            const v = e.target.value
            if (v.includes(',')) commit(v)
            else setText(v)
          }}
          onKeyDown={onKeyDown}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false)
            commit(text)
          }}
          placeholder={value.length ? '' : placeholder}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
        />
      </div>
      {focused && matches.length > 0 && (
        <div className="tag-suggest" role="listbox" aria-label="Existing tags">
          {matches.map((m) => (
            <button
              key={m}
              type="button"
              className="chip chip-sm"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => commit(m)}
            >
              {m}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
