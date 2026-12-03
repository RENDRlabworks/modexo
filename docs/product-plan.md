# Modexo product plan

Decisions made on 2026-12-03 for taking Modexo from a personal tool to a free product anyone can use. Each decision lists what was chosen and why. Treat these as settled; reopen one on purpose, not by drift.

## Goal

Make Modexo work for most use cases and the common edge cases, then launch it publicly as a free product.

## Audience

- **First:** AI-first builders (people using Claude Code, Cursor, v0 and similar) who want a reference plus the code and prompt that recreate it.
- **Broader:** any designer or developer saving visual things that have code behind them.
- **Why:** the prompts and code fields are what set Modexo apart from inspiration tools like Mobbin or Eagle, and this audience is growing and already lives in AI tools.

## Business model and distribution

- Free, no revenue for now.
- Open source under MIT.
- **Why:** a free tool that runs on your browsing and holds your API key earns trust by being inspectable, and open source spreads well with this audience.

## Form factor

- An installable web app (PWA) that holds the library.
- A browser extension for capture, Chrome family first (Chrome, Arc, Edge, Brave).
- The web app is the single source of truth. The extension captures into a small inbox and hands off to the app.
- The phone web app is for browsing at launch.
- **Later:** Android share sheet (v1.1), Safari, an iPhone app, an extension side panel.
- **Why:** one codebase, no app store, and the extension is where capture gets fast.

## Data and storage

- Local-first. The library lives on the device. No hosted user data.
- **Main sync option:** keep the library in a folder (File System Access in Chrome on desktop), placed inside Dropbox, iCloud Drive or Google Drive so their desktop apps do the syncing. The MCP server can read the same folder.
- **Advanced sync option:** the existing private Vercel Blob store with a passcode, kept for phone access.
- **Data-loss guards:** request persistent storage on first save, show storage used and last backup date in the menu, and after 25 entries with no sync or backup nudge once, then monthly while still unprotected.
- No telemetry at launch. Judge by Chrome Web Store installs, GitHub stars and issues.
- **Why:** costs nothing as usage grows, privacy is a selling point, and losing a library once loses a user for good.

## Capture

- **Sources, by importance:** component library docs sites, live websites, social posts with images and video.
- **Component libraries:** generic capture first (the extension finds every code block on the page and the user ticks which to keep), then per-site adapters for the 3 to 5 most used libraries (v1.1).
- **Live sites:** screenshot or clip, the URL, an AI-written recreate prompt, plus the selected element's HTML and computed CSS saved as a reference. No full component extraction.
- **Clips:** the extension records a cropped region of the tab (max 20 seconds), grabs the video file behind social posts when the site allows it, and manual file drop still works.
- **Duplicates:** when the source URL or code matches an existing entry, warn and offer "Add to existing" or "Save anyway".

## Auto-fill

- Rule-based tagging is always on and free (for example, tech detected from imports, source name from the domain).
- AI fill (name, component type, tech, recreate prompt) uses the user's own API key, stored locally.
- Providers: Anthropic, plus anything OpenAI-compatible (covers OpenAI, OpenRouter and local models like Ollama).

## Licensing and paid code

- Capture only what the signed-in user can already see on the page. Never get around a paywall.
- Every entry stores a license (MIT, other open source, paid, unknown) and its source, shown in the detail view.
- Never name paid libraries in marketing or adapters. Build no feature that shares captured code with other people.
- **Why:** keeps the extension safe from takedowns and store complaints.

## Data model v2

Each entry holds:

- Screenshot, optional clip, source link, name, tags
- **Multiple named code files** (for example `component.tsx`, `utils.ts`, CSS)
- **Dependencies** and an **install command**
- **License**
- **Component type** from a fixed list
- **Tech** (detected or entered: Motion, GSAP, Three.js, Tailwind, shadcn, CSS only, and so on)
- **Reference** HTML and CSS for live-site captures
- Prompts

Existing entries migrate automatically: the old single code field becomes the first file.

### Component types

A fixed list, editable later in settings: background, text effect, button, card, hero, navigation, footer, pricing, form and input, modal, carousel, cursor, loader, scroll effect, page transition, 3D and WebGL, gallery, testimonial, dock and menu, tooltip, badge, chart, layout section, icon animation, other.

**Why fixed:** free-form AI types end up as "bg", "background" and "backdrop" as three separate filters.

## Projects

- Named **Projects** in the UI, not folders, so "folder" stays free for the storage setting.
- An entry can be in many projects. Projects are flat (no nesting).
- Deleting a project never deletes entries. Deleting an entry removes it from its projects.
- A project has a name, an optional link and notes. Each entry gets an optional note within each project ("used on the pricing page").
- **v1:** save straight into a project from the extension (remembering the last one used), copy a whole project for AI in one bundle, export a project as a `.modexo` file.
- **v1.1:** MCP scoped to a project.
- Tags stay alongside projects for searching.

## Getting entries into AI tools

- **v1:** "Copy for AI" copies one markdown bundle: prompt, all code files, dependencies, source link and a screenshot reference. Works for a single entry and a whole project.
- **v1.1:** an MCP server so Claude Code, Cursor and others can search the library directly.

## Finding

- Component type and tech are the main filters, filled in automatically.
- Full-text search covers name, tags, source, code files and prompts.
- Free tags stay for vibe and anything else.

## Design

- A new identity: dark by default, gallery-style, the content as the hero, quiet chrome, neon lime as the signature accent. Light mode stays.
- **Desktop:** a sidebar with Library, Projects, then Type, Tech and Tags as collapsible filter groups.
- **Phone:** a bottom tab bar (Library, Projects, Search, Add).
- **Grid:** masonry with uncropped thumbnails, clips playing on hover, a size slider.
- **Detail:** split view on desktop, media on the left, tabs on the right for info, code files, prompts and reference, with Copy for AI pinned at the top.
- Labeled header actions and a command palette (Cmd+K) for search, jumping to a project, and add.
- **Why:** the audience judges tools by taste, and screenshots of the app are the marketing.

## First run

A short, skippable setup checklist: install the extension, pick a storage folder, add an API key (optional). No sample entries.

## Build order

1. Data model v2 and Projects
2. Redesign (folds in the sidebar finding experience)
3. Data-loss guards
4. Finding (type and tech filters, full-text search)
5. Extension (capture, code-block picker, clip recording, social video grab, inbox handoff, duplicate warning)
6. Auto-fill (rules, then your own AI key)
7. Copy for AI (entry and project)
8. Folder storage
9. Landing page, privacy policy (required by the Chrome Web Store), store listing

Then launch.

- **v1.1:** MCP server, site adapters for the top libraries, Android share sheet.
- **Later:** Safari, iPhone app, extension side panel, a hosted tier.

## Launch

- Domain: **modexo.dev**, with **getmodexo.com** pointing to it. modexo.com belongs to an unrelated shower hardware company. Do a quick trademark search before launch.
- Launch on X first with a demo clip of one-click capture into Copy for AI. The component library authors have big audiences on X.
- Post a Show HN when the MCP server ships.
