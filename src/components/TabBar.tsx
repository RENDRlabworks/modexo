import { FolderIcon, GridIcon, PlusIcon, SearchIcon } from './Icons'

export type Tab = 'library' | 'categories' | 'search'

interface Props {
  active: Tab
  onLibrary: () => void
  onCategories: () => void
  onSearch: () => void
  onAdd: () => void
}

/** The phone's way around: the bottom of the screen, in reach of a thumb. */
export function TabBar({ active, onLibrary, onCategories, onSearch, onAdd }: Props) {
  const item = (tab: Tab, label: string, Icon: typeof GridIcon, onClick: () => void) => (
    <button
      type="button"
      className={`tab${active === tab ? ' is-on' : ''}`}
      aria-current={active === tab ? 'page' : undefined}
      onClick={onClick}
    >
      <Icon size={20} />
      <span>{label}</span>
    </button>
  )
  return (
    <nav className="tabbar" aria-label="Sections">
      {item('library', 'Library', GridIcon, onLibrary)}
      {item('categories', 'Categories', FolderIcon, onCategories)}
      {item('search', 'Search', SearchIcon, onSearch)}
      <button type="button" className="tab tab-add" onClick={onAdd}>
        <span className="tab-add-icon">
          <PlusIcon size={18} />
        </span>
        <span>Add</span>
      </button>
    </nav>
  )
}
