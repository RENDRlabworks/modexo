# Modexo

Save the UI components you find online and keep them in categories you name.

A saved component is a picture, a category and the link it came from. Add a clip, code, notes or tags when they are worth keeping. Saving works the same on every site: you choose the part of the page to keep, and Modexo never tries to work out how that site is built.

The product plan and the decisions behind it are in [docs/product-plan.md](docs/product-plan.md).

Each device keeps a full copy of the library in the browser (IndexedDB), so it is fast and works offline. It can also live in a folder on your computer, or sync to other devices through a private Vercel Blob store behind a passcode.

## Run it

```bash
npm install
npm run dev            # http://localhost:5173
npm run dev -- --host  # also reachable from a phone on the same network
npm run build          # static site in dist/, host it anywhere
```

## Using it

- **Add**: press Add component, or paste or drop a picture, a clip, a link or code anywhere in the app. One of those is enough. Modexo suggests a name and a category from the link and the file names, and you see both before you save. A component saved without a picture gets one drawn from its code or its link. Add while a category or project is open and it goes in there.
- **Categories**: every component has one, or none yet. Common ones such as Buttons, Cards and Heroes are offered to begin with, and any name you type makes a new one. To move a component, press the category under its card, or drag the card onto a category in the sidebar. Rename or delete a category from its menu. Renaming one to a name you already use joins the two, and deleting one keeps its components and leaves them without a category. Moving, joining and deleting can be undone from the message that follows.
- **Uncategorized**: shows in the sidebar while there is something to file.
- **Search**: looks through the names, categories, tags, notes, links and code of the whole library. Every word has to appear somewhere, and the best matches come first. `#tag` looks at tags only.
- **Open a component**: the picture or clip, its category, notes, code files, tags and projects. Copy for AI copies all of it as one Markdown document. Copy code and Copy picture copy just that. Download for AI, in the menu, saves a zip folder with a README, the picture, the clip and the code files.
- **Projects**: group what a piece of work uses. A component can be in several, with a note in each ("used on the pricing page"). Copy for AI and Download for AI work on a whole project too, and Export project saves it as a `.modexo` file. Deleting a project never deletes its components.
- **Clips** can be 20 seconds long at most. Longer files are turned down with a message.
- **Phone**: tabs at the bottom for the library, categories, search and add, with the categories in a row above the grid.
- **Keys**: `/` or Cmd/Ctrl+K to search, Cmd/Ctrl+\\ to fold the sidebar, Cmd/Ctrl+Enter to save a form.
- **Look**: dark by default. Settings, then Theme, switches to light or follows the system.

## Browser extension

The extension in `extension/` saves from any page in Chrome, Arc, Edge or Brave.

**Install it**: run `npm run build:extension`, open `chrome://extensions`, turn on Developer mode, choose Load unpacked and pick `extension/dist`. For working on the app locally, `npm run dev:extension` builds one that also talks to `localhost`.

**Save something**: press the toolbar button or Alt+Shift+S, then click the component or drag around it. Name it, choose a category, save.

- Arrow up and down make the choice bigger or smaller. Enter takes the whole view.
- **Clip** records the part you choose instead of taking a picture, for things that move. Recording starts after three seconds and stops at Stop or after 20 seconds.
- The save panel also takes code, notes and a project. Code that was selected on the page is filled in already. HTML and CSS keeps the markup and styles of the part you clicked.
- With Modexo open, a save shows up there right away. Otherwise it waits in the extension, and the number on the toolbar button counts what is waiting.
- The panel offers your own categories and projects once Modexo has been open with the extension installed.
- Modexo is at `https://modexo.dev` unless you change it in the extension's settings. For your own copy, the extension asks for access to that one address.
- The extension looks at a page only when you press its button there (`activeTab`), records only that tab (`tabCapture`), and sends saves nowhere but to Modexo.

## Library folder

The main way to keep a library safe and on more than one computer. In Settings, choose **Keep library in a folder** and pick a folder, ideally inside Dropbox, iCloud Drive or Google Drive so their apps carry it to your other computers. Choose the same folder on another computer and the two libraries merge. Works in Chrome, Edge, Arc and Brave on a computer; phones use backup files or sync.

```
Modexo/
  modexo.json                    marks the folder as a Modexo library
  README.md                      says what is in here
  components/
    glow-button-3f9a2c1b/        one folder per component, the same as Download for AI
      entry.json                 what Modexo reads back
      README.md, screenshot.png, thumb.webp, clip.webm, files/...
  projects/launch-site-8d01e7aa.json
  deleted/<id>.json              deletes, so other computers remove them too
```

How it behaves:

- The library also stays in the browser, so Modexo works offline. Every change is saved to the folder as you make it, and changes from other computers are picked up when you open the app, return to the tab and once a minute.
- Newer edits win, the same as sync. Each component and project is its own file, so two computers saving at once never write the same file.
- If the folder you pick already has other files in it, Modexo makes a `Modexo` folder inside it.
- After a browser restart, Chrome may ask again for access. The sidebar shows it; one click carries on.
- **Stop using this folder** leaves both the folder and the library in the browser as they are.
- The folder and sync can both be on. Changes from one are passed to the other.
- Because each component folder has a README, its picture and its code, AI coding tools can read the library straight from disk.

## Sync

The way to have the library on a phone: a private Vercel Blob store behind a passcode.

Setup on Vercel, once:

1. Connect a **private** Blob store to the project (this adds `BLOB_READ_WRITE_TOKEN`).
2. Add an environment variable `MODEXO_PASSCODE` with a long passcode of your choosing, then redeploy.

On each device, press the cloud button (at the bottom of the sidebar, or in the header on a phone) and enter the passcode. Anything already on the device merges into the synced library.

How it behaves:

- Saving, editing or deleting pushes the change right away. Opening the app, returning to the tab, coming back online and a one minute timer pull changes from other devices.
- When the same component or project changed in two places, the newer edit wins. Deletes sync too.
- Pictures and clips upload straight from the browser to Blob and download through short-lived signed links. Nothing is publicly reachable.
- Media that a component stops using (a replaced picture, a deleted component) is removed from the store.
- Changing `MODEXO_PASSCODE` signs every device out.

Locally, `npm run dev` runs the same API against files in `.modexo-dev/` (passcode `modexo-dev` unless `MODEXO_PASSCODE` is set), so sync can be tried without Vercel.

## Backup files

Settings, then Export library, gives you one `.modexo` file with every component, picture, clip and project. Import library adds a file back in: new ones are added, one edited more recently replaces the older copy, and nothing is ever deleted. On phones that support it, exporting opens the share sheet, so the file can go straight to AirDrop, Files or similar.

A browser can clear its storage when space runs low, and Safari can clear it after weeks without a visit. Modexo asks the browser to keep it, and Settings shows how much space the library takes and when you last backed up. From 25 components on, a library with no folder, no sync and no backup from the last month gets a reminder, at most once a month.

### File format

`MODEXO` + `0x00` + version byte, a little endian uint32 header length, a UTF-8 JSON header describing components and projects, then the raw image and clip bytes. The header stores byte offsets, so export and import never hold the whole library in memory.

## Libraries from earlier versions

Everything opens as it was, and reading it never counts as an edit. The stored form has not changed: a category is kept in the field that used to hold the type, and notes in the one that held prompts. Install commands, dependencies and saved page HTML and CSS show up as code files. Tech and license are no longer shown but stay with the component.

## Code map

| Path | What it does |
| --- | --- |
| `src/App.tsx` | What is on screen: the view, search, sheets, keys |
| `src/useLibrary.ts` | The library and everything that changes it, with undo |
| `src/categories.ts` | The starter categories, tidying typed names, finding one in a list |
| `src/guess.ts` | Suggests a name and a category from a link, file names and code. Shared with the extension |
| `src/search.ts` | Search and ranking |
| `src/types.ts`, `src/model.ts` | The shapes used in the app, and reading and writing the stored form |
| `src/db.ts` | IndexedDB wrapper |
| `src/intake.ts`, `src/useIntake.ts` | Pasting and dropping pictures, clips, links and code |
| `src/tile.ts` | The picture for a component saved without one |
| `src/media.ts` | Thumbnails, clip checks and how a picture sits in a card |
| `src/extension.ts`, `src/useExtension.ts` | Takes what was saved with the browser extension |
| `src/folder.ts` | Library folder |
| `src/sync.ts` | Sync engine |
| `src/archive.ts`, `src/useFiles.ts` | `.modexo` files, exporting and importing |
| `src/bundle.ts`, `src/zip.ts` | Copy for AI and Download for AI |
| `src/protection.ts` | Persistent storage and when to remind about a backup |
| `src/prefs.ts` | Theme, card size and the folded sidebar |
| `src/components/Sidebar.tsx`, `Places.tsx` | The laptop sidebar, and the list of categories and projects it shares with the phone |
| `src/components/TabBar.tsx`, `CategoryStrip.tsx` | The phone's tab bar and row of categories |
| `src/components/ViewHead.tsx`, `Grid.tsx`, `Card.tsx` | The library: its header, the grid and a card |
| `src/components/Detail.tsx` | An open component, and how it grows out of its card |
| `src/components/EntryForm.tsx`, `ProjectForm.tsx` | Adding and editing |
| `src/components/Picker.tsx` | The list for choosing a category or a project |
| `src/components/Menu.tsx`, `FolderSheet.tsx`, `SignIn.tsx` | Settings, the library folder and signing in to sync |
| `src/styles.css` | Tokens for light and dark, all styling |
| `api/` | Vercel functions: passcode session, library index and writes, upload tokens, media fallback |
| `dev/devApi.ts` | Local stand-in for `api/` used by `npm run dev` |
| `extension/src/background.ts` | Takes pictures of the tab, keeps saves, hands them to the app |
| `extension/src/capture/` | What runs in the page: choosing a part, the save panel, the recording controls |
| `extension/src/capture/reference.ts` | Copies an element's HTML and the CSS that differs from browser defaults |
| `extension/src/offscreen.ts` | Records part of a tab as WebM |
| `extension/src/bridge.ts` | Runs on Modexo's own pages and relays between the app and the extension |
| `extension/src/inbox-db.ts` | Saves waiting for Modexo, in IndexedDB |
| `extension/src/options.ts`, `blocked.ts` | The settings page, and the note on pages Chrome keeps extensions out of |

Opening a card flies a copy of its thumbnail to where the big picture will be, while the panel grows out of the card. The real picture or clip takes over when it lands, and clips start playing at that moment. Closing runs the same thing in reverse. With reduced motion turned on, both become a short fade.
