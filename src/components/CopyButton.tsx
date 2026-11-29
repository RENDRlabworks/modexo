import { useEffect, useRef, useState } from 'react'
import { copyText } from '../clipboard'
import { CheckIcon, CopyIcon } from './Icons'

interface Props {
  text: string
  label?: string
  /** Accessible name when only the icon is visible */
  ariaLabel?: string
  iconOnly?: boolean
  onError?: () => void
}

export function CopyButton({ text, label = 'Copy', ariaLabel, iconOnly, onError }: Props) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<number>(0)
  useEffect(() => () => clearTimeout(timer.current), [])

  const onClick = async () => {
    const ok = await copyText(text)
    if (!ok) {
      onError?.()
      return
    }
    setCopied(true)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setCopied(false), 1600)
  }

  return (
    <button
      type="button"
      className={`btn btn-sm copy-btn${copied ? ' is-copied' : ''}${iconOnly ? ' btn-icon' : ''}`}
      onClick={onClick}
      aria-label={iconOnly ? (copied ? 'Copied' : ariaLabel ?? label) : undefined}
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
      {!iconOnly && <span>{copied ? 'Copied' : label}</span>}
      <span className="sr-only" aria-live="polite">
        {copied ? 'Copied to clipboard' : ''}
      </span>
    </button>
  )
}
