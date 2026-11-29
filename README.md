# Modexo

A personal library for UI components found online. Each entry keeps a screenshot, the source link, its code and the prompts that recreate it.

Each device keeps a full copy of the library in IndexedDB, so it is fast and works offline. When deployed on Vercel, the library also syncs across every device you sign in on, through a private Vercel Blob store guarded by a single passcode.

## Run it

```bash
npm install
npm run dev            # http://localhost:5173
npm run dev -- --host  # also reachable from a phone on the same network
npm run build          # static site in dist/, host it anywhere
```

## Using it

- **Add**: tap Add, pick a screenshot, paste the source link, save. Name, tags, code, prompts and a clip are optional and can be added later from Edit.
- **Laptop shortcuts**: paste or drop a screenshot anywhere to start an entry, paste a link to start one with the link filled in, press `/` to search, and Cmd/Ctrl+Enter to save a form.
- **Clips** must be 20 seconds or shorter. Longer files are rejected with a message; there is no trimming.
- **Find**: tag chips filter the grid (several chips narrow it further). Search matches name, tags and source domain.
- **Detail**: tap a card. Code has a copy button, and so does every prompt. Tap a tag in the detail view to filter by it.

## Sync

Setup on Vercel, once:

1. Connect a **private** Blob store to the project (this adds `BLOB_READ_WRITE_TOKEN`).
2. Add an environment variable `MODEXO_PASSCODE` with a long passcode of your choosing, then redeploy.

On each device, tap the cloud button in the header and enter the passcode. Anything already on the device merges into the synced library.

How it behaves:

- Saving, editing or deleting pushes the change right away. Opening the app, returning to the tab, coming back online and a one minute timer pull changes from other devices.
- When the same entry changed in two places, the newer edit wins. Deletes sync too.
- Screenshots and clips upload straight from the browser to Blob and download through short-lived signed links. Nothing is publicly reachable.
- Media that an entry stops using (a replaced screenshot, a deleted entry) is removed from the store.
- Changing `MODEXO_PASSCODE` signs every device out.

Locally, `npm run dev` runs the same API against files in `.modexo-dev/` (passcode `modexo-dev` unless `MODEXO_PASSCODE` is set), so sync can be tried without Vercel.

## Backup files

Menu, then Export library. You get one `.modexo` file holding every entry, image and clip. Import library merges a file back in. Useful as a backup or for a device that is not signed in to sync.

Import merges by entry: new entries are added, an entry edited more recently replaces the older copy, and nothing is ever deleted. Deletions do not travel, so delete on both devices if needed. On phones that support it, Export opens the share sheet so the file can go straight to AirDrop, Files or similar.

### File format

`MODEXO` + `0x00` + version byte, a little endian uint32 header length, a UTF-8 JSON header describing entries, then the raw image and clip bytes. The header stores byte offsets so export and import never hold the whole library in memory.

## Code map

| Path | What it does |
| --- | --- |
| `src/App.tsx` | State, filtering, paste and drop, export and import |
| `src/components/Detail.tsx` | Detail view and the card expand animation |
| `src/components/EntryForm.tsx` | Add and edit sheet |
| `src/db.ts` | IndexedDB wrapper |
| `src/archive.ts` | `.modexo` export, import and merge |
| `src/media.ts` | Thumbnails, clip length check, URL helpers |
| `src/sync.ts` | Sync engine: compares local and remote, uploads, downloads |
| `api/` | Vercel functions: passcode session, library index and writes, upload tokens, media fallback |
| `dev/devApi.ts` | Local stand-in for `api/` used by `npm run dev` |
| `src/styles.css` | Tokens for light and dark, all styling |

The card expand works by flying a copy of the thumbnail from the card's position to the detail media's position while the panel's clip path grows from the card's rectangle to full size. The real image or clip is revealed when it lands, and clips start playing muted and looping at that moment. Closing runs the same thing in reverse. With reduced motion turned on, both become a short fade.
