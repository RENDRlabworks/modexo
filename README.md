# Modexo

A personal library for UI components found online. Each entry keeps a screenshot, the source link, its code and the prompts that recreate it.

Everything lives in the browser's IndexedDB, including images and clips. There are no accounts, servers or outside services.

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

## Moving between devices

Menu, then Export library. You get one `.modexo` file holding every entry, image and clip. On the other device, Menu, then Import library.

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
| `src/styles.css` | Tokens for light and dark, all styling |

The card expand works by flying a copy of the thumbnail from the card's position to the detail media's position while the panel's clip path grows from the card's rectangle to full size. The real image or clip is revealed when it lands, and clips start playing muted and looping at that moment. Closing runs the same thing in reverse. With reduced motion turned on, both become a short fade.
