# Modexo product plan

Decisions for taking Modexo from a personal tool to a free product anyone can use. First made on 2026-12-03, narrowed on 2026-12-22. Each lists what was chosen and why. Treat these as settled; reopen one on purpose, not by drift.

## Goal

A simple product that does one thing: save components and put them in categories. Then launch it publicly, for free.

## What changed on 2026-12-22

Modexo had grown live previews, a Customize tab, code collected from each site, filters by type and tech, AI fill, a review inbox and a command palette. All of that is gone.

- **Why:** every site keeps its code, its preview and its install steps in a different place. Anything built on finding them works on some sites and breaks on the rest, and it can't be kept working for all of them. What people need is the same everywhere: keep this, and find it again.
- **The test for anything new:** does it help save a component, put it in a category or find it again, and does it work the same on every site? If not, it stays out.
- **Dropped for good:** live previews, per-site adapters, reading code out of pages, and AI fill with its API key.
- **Nothing saved is lost:** types became categories, prompts became notes, and install commands and references became code files. The stored form is the same as before.

## Audience

- **First:** AI-first builders (people using Claude Code, Cursor, v0 and similar) who want what they find in one place, ready to hand to those tools.
- **Broader:** any designer or developer saving visual things that have code behind them.
- **Why:** this audience is growing and already lives in AI tools, and a saved component can carry its code and notes there with Copy for AI.

## Business model and distribution

- Free, no revenue for now.
- Open source under MIT.
- **Why:** a free tool that runs on your browsing earns trust by being inspectable, and open source spreads well with this audience.

## Form factor

- An installable web app (PWA) that holds the library.
- A browser extension for saving from pages, Chrome family first (Chrome, Arc, Edge, Brave).
- The web app is the single source of truth. The extension hands each save to the app, or keeps it until the app is open.
- The phone web app is for browsing at launch.
- **Later:** Android share sheet (v1.1), Safari, an iPhone app, an extension side panel.
- **Why:** one codebase, no app store, and the extension is where saving gets fast.

## Data and storage

- Local-first. The library lives on the device. No hosted user data.
- **Main sync option:** keep the library in a folder (File System Access in Chrome on desktop), placed inside Dropbox, iCloud Drive or Google Drive so their desktop apps do the syncing. The MCP server can read the same folder.
- **Advanced sync option:** the existing private Vercel Blob store with a passcode, kept for phone access.
- **Data-loss guards:** request persistent storage on first save, show storage used and last backup date in the menu, and after 25 components with no folder, sync or backup remind once, then monthly while still unprotected.
- No telemetry at launch. Judge by Chrome Web Store installs, GitHub stars and issues.
- **Why:** costs nothing as usage grows, privacy is a selling point, and losing a library once loses a user for good.

## Saving

- One way, the same on every site: press the button, click the component or drag around it, name it, choose a category.
- What is kept is what every page has: a picture or a clip of the chosen part, and the link. Modexo does not look for code, demos or install steps.
- Code and notes are optional and come from the person: pasted, or selected on the page before pressing the button. The HTML and CSS of the clicked part can be kept on request.
- **Clips:** the extension records the chosen part of the tab, 20 seconds at most. Dropping in a video file works too.
- **By hand in the app:** a picture, a clip, a link or code is enough, pasted or dropped anywhere. Without a picture, Modexo draws one from the code or the link.
- **Suggestions:** a name and a category from the page's title and headings, the link and file names. Always on, no AI, and both show before anything is saved.
- No review step and no duplicate warning. Saving something twice keeps both.
- **Why:** a save that takes seconds and never surprises is worth more than one that sometimes fills in ten fields.

## Categories

- A component has one category, named by the person. 25 common ones are offered to begin with, the most used of the person's own first.
- Typed names join a category that already goes by them ("button" goes in Buttons).
- Flat, no nesting.
- Components without one are listed under Uncategorized, so saving in a hurry is fine.
- Deleting a category keeps its components.
- **Why free names now:** the fixed list was there because AI fill came up with "bg", "background" and "backdrop" as three separate filters. People choose from their own list, which doesn't have that problem.

## Projects

- Named **Projects** in the UI, not folders, so "folder" stays free for the storage setting.
- They stay next to categories. A category says what a component is, a project says where it is used.
- A component has one category but can be in many projects. Projects are flat too.
- Deleting a project never deletes components. Deleting a component removes it from its projects.
- A project has a name, an optional link and notes. Each component gets an optional note within each project ("used on the pricing page").
- **v1:** save straight into a project from the extension (remembering the last one used), copy a whole project for AI in one bundle, export a project as a `.modexo` file.
- **v1.1:** MCP scoped to a project.
- **Why not fold them into categories:** one category can't say both what something is and where it is used, and the notes in each project would be lost.

## Licensing and paid code

- Keep only what the signed-in user can already see on the page. Never get around a paywall.
- Every component keeps a link to where it came from, shown when it is open.
- Never name paid libraries in marketing. Build no feature that shares saved code with other people.
- **Why:** keeps the extension safe from takedowns and store complaints.

## What a component holds

- Picture, optional clip, link, name, category
- Notes, tags and any number of code files, all optional

Entries from every earlier version open as they are.

## Getting components into AI tools

- **v1:** "Copy for AI" copies one Markdown bundle: notes, all code files, the link and a picture reference. "Download for AI" saves the same as a folder. Both work for a single component and a whole project.
- **v1.1:** an MCP server so Claude Code, Cursor and others can search the library directly.

## Finding

- Categories are the way around.
- Search covers names, categories, tags, notes, links and code.
- Free tags stay for vibe and anything else. No filters.

## Design

- Dark by default, gallery-style, the content as the hero, quiet chrome, neon lime as the signature accent. Light mode stays.
- **Desktop:** a sidebar with All components, Uncategorized, Categories and Projects. Cards can be dragged onto any of them.
- **Phone:** a bottom tab bar (Library, Categories, Search, Add).
- **Grid:** even 4:3 cards, clips playing on hover, a size slider.
- **Detail:** the picture on the left, and on the right one column with the category, Copy for AI, notes, code, tags and projects. No tabs.
- **Why:** the audience judges tools by taste, and screenshots of the app are the marketing.

## First run

An empty library says how to start in one line. No setup steps and no sample components. The backup reminder brings up the library folder once there is something to lose.

## Build order

Done: data model and projects, redesign, data-loss guards, extension, Copy for AI, library folder, and on 2026-12-22 the simpler Modexo described here.

Left before launch: landing page, privacy policy (required by the Chrome Web Store), store listing.

- **v1.1:** MCP server, Android share sheet.
- **Later:** Safari, iPhone app, extension side panel, a hosted tier.

## Launch

- Domain: **modexo.dev**, with **getmodexo.com** pointing to it. modexo.com belongs to an unrelated shower hardware company. Do a quick trademark search before launch.
- Launch on X first with a demo clip: components from a few different sites, each saved and filed in seconds. The component library authors have big audiences on X.
- Post a Show HN when the MCP server ships.
