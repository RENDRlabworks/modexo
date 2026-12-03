# Modexo

A personal library for UI components found online. Each entry keeps a screenshot, the source link, its code files, dependencies and the prompts that recreate it. Projects group the components used in a particular piece of work.

The product plan and the decisions behind it are in [docs/product-plan.md](docs/product-plan.md).

Each device keeps a full copy of the library in IndexedDB, so it is fast and works offline. When deployed on Vercel, the library also syncs across every device you sign in on, through a private Vercel Blob store guarded by a single passcode.

## Run it

```bash
npm install
npm run dev            # http://localhost:5173
npm run dev -- --host  # also reachable from a phone on the same network
npm run build          # static site in dist/, host it anywhere
```

## Using it

- **Add**: tap Add, pick a screenshot, paste the source link, save. Everything else is optional and can be added later from Edit: name, tags, type, tech, license, code files, dependencies, install command, prompts, a clip, and reference HTML and CSS from a live site.
- **Projects**: create one with New project, then add components from their detail view. A component can be in several projects and gets a note in each ("used on the pricing page"). Adding a component while a project is open puts it in that project. Deleting a project never deletes its components. A project's Export button saves just that project and its components as a `.modexo` file.
- **Laptop shortcuts**: paste or drop a screenshot anywhere to start an entry, paste a link to start one with the link filled in, press `/` to search, and Cmd/Ctrl+Enter to save a form.
- **Clips** must be 20 seconds or shorter. Longer files are rejected with a message; there is no trimming.
- **Search**: the field above the grid searches everything: name, tags, source, type, tech, dependencies, code files, prompts and the saved reference. Best matches come first, and when a word was found somewhere the card doesn't show (a line of code, a prompt), the card says where and shows the line. Opening that card lands on the file or prompt with the match highlighted. Narrow a search with `type:hero`, `tech:gsap`, `#tag` (or `tag:`), `from:site`, `code:word`, `prompt:word`, `license:mit` and `has:clip` (also `code`, `prompts`, `reference`, `install`, `type`). Quote a phrase with `"..."` and leave a word out with `-word`, so `-has:type` lists components with no type yet. Focus the empty field to see these tips.
- **Filters**: on a laptop the sidebar's Type, Tech and Tags rows each open their list of filters; on a phone they are behind the Filters button. Picking several types widens the grid, picking several tech or tags narrows it. The slider above the grid sets the card size.
- **Sidebar**: press `F` to find a filter or project by name (arrow keys and Enter pick one). Cmd/Ctrl+\\ collapses the sidebar to an icon rail; hover an icon for its name. The block at the bottom shows whether this device syncs.
- **Commands**: Cmd/Ctrl+K opens the command palette to jump to a component or project, filter by type, add, sync, export or import.
- **Detail**: tap a card. On a laptop the screenshot sits on the left and the tabs (code, prompts, details, reference) on the right; on a phone they stack. Copy for AI copies the whole entry as one Markdown document: facts, prompts, install command, code and reference. Very tall full page captures scroll inside the preview.
- **Look**: dark by default. Menu, then Theme, switches to light or follows the system.

## Sync

Setup on Vercel, once:

1. Connect a **private** Blob store to the project (this adds `BLOB_READ_WRITE_TOKEN`).
2. Add an environment variable `MODEXO_PASSCODE` with a long passcode of your choosing, then redeploy.

On each device, tap the cloud button in the header and enter the passcode. Anything already on the device merges into the synced library.

How it behaves:

- Saving, editing or deleting pushes the change right away. Opening the app, returning to the tab, coming back online and a one minute timer pull changes from other devices.
- When the same entry or project changed in two places, the newer edit wins. Deletes sync too.
- Screenshots and clips upload straight from the browser to Blob and download through short-lived signed links. Nothing is publicly reachable.
- Media that an entry stops using (a replaced screenshot, a deleted entry) is removed from the store.
- Changing `MODEXO_PASSCODE` signs every device out.

Locally, `npm run dev` runs the same API against files in `.modexo-dev/` (passcode `modexo-dev` unless `MODEXO_PASSCODE` is set), so sync can be tried without Vercel.

## Backup files

Menu, then Export library. You get one `.modexo` file holding every entry, image, clip and project. Import library merges a file back in. Useful as a backup or for a device that is not signed in to sync.

The library lives in browser storage, which a browser can clear when space runs low (and Safari can clear after weeks without a visit). Modexo asks the browser to keep it on the first save, and Settings shows how much space it takes and when you last backed up. Once a library passes 25 entries without sync or a backup from the last month, a banner suggests one, then at most once a month while that stays true. Only a whole-library export counts as a backup, not a project export.

Closing the add, edit or project form with unsaved changes asks before discarding them.

Import merges by entry and by project: new ones are added, one edited more recently replaces the older copy, and nothing is ever deleted. Deletions do not travel, so delete on both devices if needed. On phones that support it, Export opens the share sheet so the file can go straight to AirDrop, Files or similar.

### File format

`MODEXO` + `0x00` + version byte, a little endian uint32 header length, a UTF-8 JSON header describing entries and projects, then the raw image and clip bytes. The header stores byte offsets so export and import never hold the whole library in memory.

Version 2 adds projects and the multi-file entry fields. Version 1 files still import: their single code snippet becomes the entry's first file. Entries stored on a device or in sync in the old shape are upgraded the same way when read, without counting as an edit.

## Code map

| Path | What it does |
| --- | --- |
| `src/App.tsx` | State, filtering, commands, paste and drop, export and import |
| `src/search.ts` | Search: query syntax, ranking and where each match was found |
| `src/components/SearchTips.tsx` | Tips under the empty search field |
| `src/components/Marked.tsx` | Text with search matches marked |
| `src/components/Sidebar.tsx` | Laptop sidebar: find field, library, projects, filter levels, icon rail and tooltips |
| `src/components/FilterGroups.tsx` | Filter types and the phone sheet's Type, Tech and Tags groups |
| `src/components/TabBar.tsx` | Phone tab bar |
| `src/components/Masonry.tsx` | Masonry grid laid out from known image sizes |
| `src/components/Card.tsx` | Grid card with hover clip playback |
| `src/components/CommandPalette.tsx` | Cmd/Ctrl+K palette |
| `src/components/Detail.tsx` | Split detail view and the card expand animation |
| `src/components/EntryForm.tsx` | Add and edit sheet |
| `src/components/ProjectHeader.tsx` | The open project's header |
| `src/components/ProjectForm.tsx` | New and edit project sheet |
| `src/bundle.ts` | Builds the Copy for AI Markdown for an entry |
| `src/protection.ts` | Persistent storage request, last backup record and the backup nudge rules |
| `src/components/BackupNudge.tsx` | The backup banner above the grid |
| `src/types.ts` | Entry, project and tombstone shapes |
| `src/taxonomy.ts` | Component types, licenses and tech suggestions |
| `src/model.ts` | Upgrades older entries and checks projects read from storage, sync and files |
| `src/db.ts` | IndexedDB wrapper (entries, projects, tombstones) |
| `src/archive.ts` | `.modexo` export, import and merge |
| `src/media.ts` | Thumbnails, clip length check, URL helpers |
| `src/sync.ts` | Sync engine: compares local and remote, uploads, downloads |
| `api/` | Vercel functions: passcode session, library index and writes, upload tokens, media fallback |
| `dev/devApi.ts` | Local stand-in for `api/` used by `npm run dev` |
| `src/styles.css` | Tokens for light and dark, all styling |

The card expand works by flying a copy of the thumbnail from the card's position to the detail media's position while the panel's clip path grows from the card's rectangle to full size. The real image or clip is revealed when it lands, and clips start playing muted and looping at that moment. Closing runs the same thing in reverse. With reduced motion turned on, both become a short fade.
