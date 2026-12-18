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
- **Projects**: create one with New project, then add components from their detail view. A component can be in several projects and gets a note in each ("used on the pricing page"). Adding a component while a project is open puts it in that project. Deleting a project never deletes its components. A project's Export button saves just that project and its components as a `.modexo` file. Copy for AI copies the whole project as one Markdown document: the project, its notes, the list of components with what each is used for, then every component in order. A toast gives a rough token count and warns when it is large. Download for AI saves the same thing as a zip folder an AI coding tool can read: a README at the top, then one folder per component with its own README, screenshot, clip and code files.
- **Laptop shortcuts**: paste or drop a screenshot anywhere to start an entry, paste a link to start one with the link filled in, press `/` to search, and Cmd/Ctrl+Enter to save a form.
- **Clips** must be 20 seconds or shorter. Longer files are rejected with a message; there is no trimming.
- **Search**: the field above the grid searches everything: name, tags, source, type, tech, dependencies, code files, prompts and the saved reference. Best matches come first, and when a word was found somewhere the card doesn't show (a line of code, a prompt), the card says where and shows the line. Opening that card lands on the file or prompt with the match highlighted. Narrow a search with `type:hero`, `tech:gsap`, `#tag` (or `tag:`), `from:site`, `code:word`, `prompt:word`, `license:mit` and `has:clip` (also `code`, `prompts`, `reference`, `install`, `type`). Quote a phrase with `"..."` and leave a word out with `-word`, so `-has:type` lists components with no type yet. Focus the empty field to see these tips.
- **Filters**: on a laptop the sidebar's Type, Tech and Tags rows each open their list of filters; on a phone they are behind the Filters button. Picking several types widens the grid, picking several tech or tags narrows it. The slider above the grid sets the card size.
- **Sidebar**: press `F` to find a filter or project by name (arrow keys and Enter pick one). Cmd/Ctrl+\\ collapses the sidebar to an icon rail; hover an icon for its name. The block at the bottom shows whether this device syncs.
- **Commands**: Cmd/Ctrl+K opens the command palette to jump to a component or project, filter by type, add, sync, export or import.
- **Detail**: tap a card. On a laptop the screenshot sits on the left and the tabs (code, prompts, details, reference) on the right; on a phone they stack. Copy for AI copies the whole entry as one Markdown document: facts, prompts, install command, code and reference. Opened from a project, it includes what the component is used for there. Copy screenshot puts the screenshot on the clipboard as a PNG, to paste next to the text. Download for AI saves a zip folder with a README that links the screenshot, clip and code files beside it. On a phone it opens the share sheet. Very tall full page captures scroll inside the preview.
- **Look**: dark by default. Menu, then Theme, switches to light or follows the system.

## Auto-fill

- **Rules, always on**: while you add or edit an entry, Modexo fills empty fields from what it can read. The name comes from a code file name (`glow-button.tsx` becomes "Glow button") or the link's last part (`/components/background-beams`). The type comes from words in the name, file names, link and tags. Tech comes from imports and code (Motion, GSAP, Three.js, Tailwind classes, shadcn, GLSL and more), dependencies from the packages the code imports, and the license from an MIT or other open source header. Fields filled this way say Auto and keep updating until you edit them.
- **Fill in missing details**: in the menu or the command palette, runs the same rules over the whole library and fills only fields that are empty.
- **AI fill, with your own key**: Fill with AI, under the source link, asks a model for the name, type, tech and a prompt that recreates the component, from the screenshot, link, code and reference. It fills empty fields, adds tech, and adds the prompt alongside any you have. The first time, it asks for a key. Anthropic is the default (Claude Opus 5.5 unless you name another model); any OpenAI-compatible endpoint works too, including OpenRouter and a local Ollama or LM Studio with a model that reads images. A local server has to allow requests from the app's address.
- **Privacy**: the key is kept in this browser only, never synced or exported. Requests go straight from the browser to the provider you chose and are billed to your key. Change or remove the key under AI fill settings.

## Browser extension

The extension in `extension/` captures from any page in Chrome, Arc, Edge or Brave and hands each capture to the app.

- **Install it**: run `npm run build:extension`, open `chrome://extensions`, turn on Developer mode, choose Load unpacked and pick `extension/dist`. For working on the app locally, `npm run dev:extension` builds one that also talks to `localhost`.
- **Save component** (Alt+Shift+S): the one-click way. On a component's docs page, click Save component at the top of the toolbar menu and Modexo does the rest: it keeps every code block and the install command (opening the page's Code tab when the code only appears there, then going back to Preview; it reads code editors' whole files, not just the lines on screen, and where the code tab has Copy buttons it keeps what they copy, which is the whole file, leaving your clipboard alone), adds the full files from the library's registry when it publishes one (React Bits included, matching the language variant the page shows), finds the live demo on the page and screenshots it for the thumbnail, and adds the component straight to the library (and the Save to project) with the name, type, tech and dependencies filled in. There is no review step. If the thumbnail is off, Change thumbnail on the toast lets you click the right part of the page. Saving the same page again updates the component already there, replacing its picture and its code; when that replaces code, Undo on the toast puts the component back as it was. With Modexo closed, the component waits in the extension and is added the next time Modexo opens.
- **Capture by hand**: under Save component, or with a shortcut:
  - **Screenshot an area** (Alt+Shift+D): drag over part of the page. Enter takes the whole view.
  - **Pick an element** (Alt+Shift+E): hover and click. Arrow up and down widen or narrow the pick. Component previews shown in an iframe work too: on the same site the picker reaches the element inside, otherwise it picks the whole preview. Saves a screenshot plus the element's HTML and the computed CSS that styles it, keyframes included, as a reference.
  - **Pick code blocks**: lists every code block on the page, including ones hidden behind tabs, with file names and languages read from the page. Untick what you don't need, then click the component for the thumbnail. The capture waits in the inbox for review. Repeated npm, pnpm and yarn install tabs collapse into one install command, and its packages become the dependencies.
  - **Record a clip**: drag over part of the page, and recording starts after a three second countdown. It stops at Stop, Esc, the toolbar button, or 20 seconds.
  - **Save a video**: saves the video file from a post when the site allows it and it is 20 seconds or shorter. Otherwise Record it records the video's area instead.
- **Save to a project**: once the app has been opened with the extension installed, the toolbar menu has a **Save to** list of your projects. Captures go to the project picked there until you change it, and the choice is remembered. The inbox shows each capture's project, and saving it from the add form puts it in that project too (or, when Add to existing is used, adds that entry to the project). Pick Library to save to the library alone. The list updates whenever projects change in the app.
- **Inbox**: captures wait in the extension, and the toolbar badge counts them. In the app, the Inbox button opens the list. Review opens the add form filled in from the capture; the capture leaves the inbox only once it is saved or discarded. Review on the toast after a capture, or the Open Modexo to review setting, jumps straight to that form.
- **Duplicates**: when a new entry has the same page or the same code as one in the library, the add form says so. Add to existing adds the capture's code, clip, reference and dependencies to that entry; Save anyway keeps it separate. This applies to anything added, not only captures.
- **Where the app lives**: the extension talks to `https://modexo.dev` by default. If you run your own copy, set its address in the extension's settings, and the extension asks for access to that one site.
- **Permissions**: the extension only touches a page when you start a capture there (`activeTab`), records only the tab you started from (`tabCapture`), and sends captures nowhere but the Modexo app.

## Library folder

The main way to keep a library safe and on more than one computer. In Settings, choose **Keep library in a folder** and pick a folder, ideally inside Dropbox, iCloud Drive or Google Drive so their apps carry it to your other computers. Choose the same folder on another computer and the two libraries merge. Works in Chrome, Edge, Arc and Brave on a computer; phones use backup files or the passcode sync below.

```
Modexo/
  modexo.json                    marks the folder as a Modexo library
  components/
    glow-button-3f9a2c1b/        one folder per component, the same as Download for AI
      entry.json                 what Modexo reads back
      README.md, screenshot.png, thumb.webp, clip.webm, files/..., reference/...
  projects/launch-site-8d01e7aa.json
  deleted/<id>.json              deletes, so other computers remove them too
```

How it behaves:

- The library also stays in the browser, so Modexo works offline. Every change is saved to the folder as you make it, and changes from other computers are picked up when you open the app, return to the tab and once a minute.
- Newer edits win, the same as sync. Each component and project is its own file, so two computers saving at once never write the same file.
- If the folder you pick already has other files in it, Modexo makes a `Modexo` folder inside it.
- After a browser restart, Chrome may ask again for access. The sidebar shows **Allow access to keep saving**; one click carries on.
- **Stop using this folder** leaves both the folder and the library in the browser as they are.
- The folder and the passcode sync can both be on. Changes from one are passed to the other.
- Because each component folder has a README, its screenshot and its code, AI coding tools can read the library straight from disk.

## Sync

The advanced option, for phones: a private Vercel Blob store behind a passcode.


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

The library lives in browser storage, which a browser can clear when space runs low (and Safari can clear after weeks without a visit). Modexo asks the browser to keep it on the first save, and Settings shows how much space it takes and when you last backed up. Once a library passes 25 entries without a library folder, sync or a backup from the last month, a banner suggests one (a library folder first, where the browser can use one), then at most once a month while that stays true. Only a whole-library export counts as a backup, not a project export.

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
| `src/components/EntryForm.tsx` | Add and edit sheet, auto-fill and AI fill, duplicate warning, adding a capture to an existing entry |
| `src/autofill.ts` | Rules that fill name, type, tech, dependencies and license from code, links and names |
| `src/ai.ts` | AI fill with the person's own key: Anthropic or an OpenAI-compatible endpoint |
| `src/components/AiSettings.tsx` | AI fill settings, as a sheet and inline in the add form |
| `src/draft.ts` | Unsaved entry drafts, duplicate detection and merging captured parts into an entry |
| `src/extension.ts` | Talks to the browser extension through its bridge script |
| `src/components/InboxSheet.tsx` | Captures from the extension waiting to be added |
| `src/components/ProjectHeader.tsx` | The open project's header |
| `src/components/ProjectForm.tsx` | New and edit project sheet |
| `src/bundle.ts` | Copy for AI: Markdown for an entry or a project, Download for AI folders, screenshot to clipboard |
| `src/zip.ts` | Small zip writer for Download for AI |
| `src/protection.ts` | Persistent storage request, last backup record and the backup nudge rules |
| `src/components/BackupNudge.tsx` | The backup banner above the grid |
| `src/types.ts` | Entry, project and tombstone shapes |
| `src/taxonomy.ts` | Component types, licenses and tech suggestions |
| `src/model.ts` | Upgrades older entries and checks projects read from storage, sync and files |
| `src/db.ts` | IndexedDB wrapper (entries, projects, tombstones) |
| `src/archive.ts` | `.modexo` export, import and merge |
| `src/media.ts` | Thumbnails, clip length check, URL helpers |
| `src/sync.ts` | Sync engine: compares local and remote, uploads, downloads |
| `src/folder.ts` | Library folder: picks the folder, writes and reads each component and project, remembers access |
| `src/components/FolderSheet.tsx` | Choosing, checking and letting go of the library folder |
| `api/` | Vercel functions: passcode session, library index and writes, upload tokens, media fallback |
| `dev/devApi.ts` | Local stand-in for `api/` used by `npm run dev` |
| `src/styles.css` | Tokens for light and dark, all styling |
| `extension/src/background.ts` | Extension service worker: starts captures, takes screenshots, keeps the inbox, opens the app |
| `extension/src/capture/` | In-page capture UI: area, element picker, code block picker, video list, clip controls |
| `extension/src/capture/reference.ts` | Copies an element's HTML and the computed CSS that differs from browser defaults |
| `extension/src/capture/codeblocks.ts` | Finds code blocks and reads their language, file name and install commands |
| `extension/src/offscreen.ts` | Records a cropped region of the tab as WebM |
| `extension/src/bridge.ts` | Runs on the app's pages and relays between the app and the extension |
| `extension/src/inbox-db.ts` | The extension's inbox in IndexedDB |
| `extension/src/popup.ts`, `options.ts` | Toolbar menu and settings page |

The card expand works by flying a copy of the thumbnail from the card's position to the detail media's position while the panel's clip path grows from the card's rectangle to full size. The real image or clip is revealed when it lands, and clips start playing muted and looping at that moment. Closing runs the same thing in reverse. With reduced motion turned on, both become a short fade.
