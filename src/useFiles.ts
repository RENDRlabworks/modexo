import type { Entry, Project } from './types'
import { downloadBlob, exportLibrary } from './archive'
import { entryZip, estimateTokens, formatTokens, projectBundle, projectZip, slugify, type ProjectPart } from './bundle'
import { copyText } from './clipboard'
import type { Say } from './components/Toast'
import { recordBackup } from './protection'
import type { Library } from './useLibrary'

export const componentCount = (n: number) => `${n} ${n === 1 ? 'component' : 'components'}`

/** Hands a file to the share sheet on phones, or downloads it. Resolves false when the person cancels. */
async function saveFile(file: File, title: string) {
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title })
      return true
    } catch (err) {
      if ((err as Error).name === 'AbortError') return false
    }
  }
  downloadBlob(file, file.name)
  return true
}

/** What goes in and out of the library as files and copied text. */
export function useFiles(lib: Library, say: Say, onBackup: () => void) {
  /** A project's components in project order, with their notes. */
  const partsOf = (p: Project): ProjectPart[] => {
    const byId = new Map((lib.entries ?? []).map((e) => [e.id, e]))
    return p.items.flatMap((i) => {
      const entry = byId.get(i.entryId)
      return entry ? [{ entry, note: i.note }] : []
    })
  }

  return {
    /** Exports the whole library, or one project with only its components. */
    exportFile: async (project?: Project) => {
      const list = project ? partsOf(project).map((x) => x.entry) : (lib.entries ?? [])
      if (!list.length) return
      const blob = exportLibrary(list, project ? [project] : lib.projects)
      const date = new Date().toISOString().slice(0, 10)
      const name = project ? `modexo-${slugify(project.name, 'project')}-${date}.modexo` : `modexo-${date}.modexo`
      const file = new File([blob], name, { type: 'application/octet-stream' })
      if (!(await saveFile(file, project ? `Modexo project: ${project.name}` : 'Modexo library'))) return
      // Only the whole library counts as a backup.
      if (!project) {
        recordBackup(list.length)
        onBackup()
      }
      say(`Exported ${componentCount(list.length)}`)
    },

    importFile: async (file: File) => {
      try {
        const r = await lib.importFile(file)
        const parts = [
          r.added && `${r.added} new`,
          r.updated && `${r.updated} updated`,
          r.skipped && `${r.skipped} already up to date`,
          r.projects && `${r.projects} ${r.projects === 1 ? 'project' : 'projects'}`,
        ].filter(Boolean)
        say(parts.length ? `Imported: ${parts.join(', ')}` : 'That library file is empty.')
      } catch (err) {
        say((err as Error).message || 'That file could not be imported.', { tone: 'error' })
      }
    },

    copyProject: async (p: Project) => {
      const parts = partsOf(p)
      if (!parts.length) return
      const text = projectBundle(p, parts)
      if (!(await copyText(text))) {
        say('Copy failed. Try Download for AI instead.', { tone: 'error' })
        return
      }
      const tokens = estimateTokens(text)
      say(
        tokens > 100_000
          ? `Copied ${componentCount(parts.length)}, about ${formatTokens(tokens)} tokens. That is a lot for one chat. Download for AI keeps it in files.`
          : `Copied ${componentCount(parts.length)} for AI, about ${formatTokens(tokens)} tokens`,
      )
    },

    downloadForAi: async (what: { entry: Entry } | { project: Project }) => {
      try {
        const { blob, name } =
          'entry' in what ? await entryZip(what.entry) : await projectZip(what.project, partsOf(what.project))
        const file = new File([blob], name, { type: 'application/zip' })
        if (await saveFile(file, name)) say('Saved a folder for AI, with a README, pictures and code')
      } catch (err) {
        say(`Could not build the folder. ${(err as Error).message}`, { tone: 'error' })
      }
    },
  }
}
