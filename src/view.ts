/** What the library is showing: everything, what has no category yet, one category, or one project. */
export type View = { kind: 'all' } | { kind: 'none' } | { kind: 'category'; name: string } | { kind: 'project'; id: string }

export const ALL: View = { kind: 'all' }

export const viewKey = (v: View) => (v.kind === 'category' ? `category:${v.name}` : v.kind === 'project' ? `project:${v.id}` : v.kind)
