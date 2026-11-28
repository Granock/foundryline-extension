import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { zipSync } from 'fflate'

const root = fileURLToPath(new URL('../', import.meta.url))
const read = path => readFile(new URL(path, new URL('../', import.meta.url)))
const { version } = JSON.parse(await read('package.json'))

async function bundle(path, options = {}) {
  const { outputFiles } = await build({
    absWorkingDir: root,
    entryPoints: [path],
    bundle: true,
    format: 'iife',
    target: ['chrome106', 'firefox153'],
    write: false,
    ...options,
  })
  return outputFiles[0].contents
}

const files = {
  'popup.html': await read('src/popup.html'),
  'popup.css': await read('src/popup.css'),
  'popup.js': await bundle('src/popup.js'),
  // executeScript reports the final expression as the injection result.
  'read-spviewer.js': await bundle('src/read-spviewer.js', {
    format: 'cjs',
    banner: { js: '(() => { const module = { exports: {} };' },
    footer: { js: 'return module.exports.readFromSpviewer(); })();' },
  }),
  LICENSE: await read('LICENSE'),
  'LICENSE-lz-string': await read('node_modules/lz-string/LICENSE'),
}

const manifest = {
  manifest_version: 3,
  name: 'Foundryline Loadouts',
  description: 'Bring selected local SPViewer loadouts into Foundryline for review.',
  version,
  action: { default_title: 'Foundryline Loadouts', default_popup: 'popup.html' },
  permissions: ['activeTab', 'scripting', 'storage'],
}

for (const [browser, settings] of Object.entries({
  chrome: { minimum_chrome_version: '106' },
  firefox: {
    browser_specific_settings: {
      gecko: {
        id: 'loadouts@foundryline.anvilgrove.de',
        strict_min_version: '153.0',
        data_collection_permissions: { required: ['none'] },
      },
    },
  },
})) {
  const output = new URL(`../dist/${browser}/`, import.meta.url)
  await mkdir(output, { recursive: true })
  const packageFiles = {
    ...files,
    'manifest.json': Buffer.from(JSON.stringify({ ...manifest, ...settings }, null, 2) + '\n'),
  }
  await Promise.all(Object.entries(packageFiles).map(([name, content]) => writeFile(new URL(name, output), content)))
  await writeFile(
    new URL(`../dist/foundryline-extension-${version}-${browser}.zip`, import.meta.url),
    zipSync(packageFiles, { mtime: new Date(1980, 0, 1) }),
  )
}
