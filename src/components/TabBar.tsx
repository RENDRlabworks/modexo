import { FolderIcon, GridIcon, PlusIcon, SearchIcon } from './Icons'

export type Tab = 'library' | 'projects' | 'search'

interface Props {
  active: Tab
  onLibrary: () => void
  onProjects: () => void
  onSearch: () => void
  onAdd: () => void
}

export function TabBar({ active, onLibrary, onProjects, onSearch, onAdd }: Props) {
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
      {item('projects', 'Projects', FolderIcon, onProjects)}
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
