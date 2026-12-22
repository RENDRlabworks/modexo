// Builds the extension into extension/dist. Each script is bundled on its own as a classic script,
// since content scripts and the service worker here don't load as modules.
// --dev (or MODEXO_EXT_DEV=1) also runs the bridge on localhost, for working on the app locally.
// --test (or MODEXO_EXT_TEST=1) adds access to every site and hooks for automated tests, which can't press the toolbar button.
import { build } from 'vite'
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = dirname(fileURLToPath(import.meta.url))
const out = join(root, 'dist')
const entries = ['background', 'capture/main', 'bridge', 'offscreen', 'options', 'blocked']
const flag = (name, env) => process.argv.includes(`--${name}`) || process.env[env] === '1'
const dev = flag('dev', 'MODEXO_EXT_DEV')
const test = flag('test', 'MODEXO_EXT_TEST')

await rm(out, { recursive: true, force: true })
await mkdir(out, { recursive: true })

for (const entry of entries) {
  const name = entry === 'capture/main' ? 'capture' : entry
  await build({
    configFile: false,
    logLevel: 'warn',
    root,
    define: { __TEST__: JSON.stringify(test) },
    build: {
      outDir: out,
      emptyOutDir: false,
      minify: false,
      target: 'chrome116',
      lib: { entry: join(root, 'src', `${entry}.ts`), formats: ['iife'], name: `modexo_${name}`, fileName: () => `${name}.js` },
    },
  })
}

for (const f of ['options.html', 'blocked.html', 'pages.css', 'offscreen.html']) await cp(join(root, 'src', f), join(out, f))
await cp(join(root, 'public'), out, { recursive: true })

const manifest = JSON.parse(await readFile(join(root, 'manifest.json'), 'utf8'))
if (dev) manifest.content_scripts[0].matches.push('http://localhost/*', 'http://127.0.0.1/*')
if (test) manifest.host_permissions = ['<all_urls>']
await writeFile(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2))
console.log(`Built the extension in ${out}${dev ? ' (with localhost)' : ''}`)
