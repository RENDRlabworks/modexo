import { useState, type ReactNode } from 'react'
import { CATEGORY_MAX } from '../categories'
import { domainOf } from '../media'
import { KebabMenu, type MenuItem } from './Dropdown'
import { ExternalIcon, PencilIcon } from './Icons'

interface Props {
  title: string
  count: number
  /** Lets the title be renamed in place. */
  onRename?: (name: string) => void
  menuLabel?: string
  menu?: MenuItem[]
  /** A project's link and notes. */
  link?: string
  notes?: string
  /** Buttons and controls at the far end. */
  children?: ReactNode
}

/** The top of the grid: which view this is, how much is in it, and what can be done with it. */
export function ViewHead({ title, count, onRename, menuLabel, menu = [], link, notes, children }: Props) {
  const [naming, setNaming] = useState(false)
  const items = onRename ? [{ label: 'Rename', icon: <PencilIcon />, run: () => setNaming(true) }, ...menu] : menu
  return (
    <header className="toolbar">
      <div className="toolbar-title">
        {naming ? (
          <input
            className="title-input"
            aria-label="Category name"
            defaultValue={title}
            maxLength={CATEGORY_MAX}
            autoFocus
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="done"
            onFocus={(e) => e.currentTarget.select()}
            onKeyDown={(e) => {
              if (e.key !== 'Escape' && e.key !== 'Enter') return
              e.preventDefault()
              if (e.key === 'Escape') e.currentTarget.value = title
              e.currentTarget.blur()
            }}
            onBlur={(e) => {
              setNaming(false)
              const name = e.currentTarget.value.trim()
              if (name && name !== title) onRename!(name)
            }}
          />
        ) : (
          <>
            <h1>{title}</h1>
            <span className="result-count">{count}</span>
            {items.length > 0 && <KebabMenu label={menuLabel!} items={items} />}
          </>
        )}
      </div>
      {children}
      {(link || notes) && (
        <div className="toolbar-about">
          {link && (
            <a className="toolbar-link" href={link} target="_blank" rel="noopener noreferrer">
              <ExternalIcon /> {domainOf(link)}
            </a>
          )}
          {notes && <p>{notes}</p>}
        </div>
      )}
    </header>
  )
}
