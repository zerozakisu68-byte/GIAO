import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { createGoAliases } from '../../../packages/go-bridge/goAliases.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const appRoot = path.resolve(__dirname, '..')
const repoRoot = path.resolve(appRoot, '..', '..')
const outDir = path.join(appRoot, 'dist-electron')
const isRelease = process.env.GIAO_RELEASE === '1'

fs.mkdirSync(outDir, { recursive: true })
if (isRelease) {
  for (const entry of fs.readdirSync(outDir)) {
    if (entry.endsWith('.map')) {
      fs.rmSync(path.join(outDir, entry), { force: true })
    }
  }
}

const aliases = {
  '@giao/go-bridge': path.resolve(repoRoot, 'packages/go-bridge/src/index.ts'),
  ...createGoAliases(repoRoot),
}

const commonOptions = {
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  sourcemap: !isRelease,
  alias: aliases,
  external: ['electron'],
  define: isRelease
    ? {}
    : {
        'process.env.GIAO_REPO_ROOT': JSON.stringify(repoRoot),
      },
}

await Promise.all([
  build({ ...commonOptions, entryPoints: [path.join(appRoot, 'electron/investmentProcess.ts')], outfile: path.join(outDir, 'investmentProcess.cjs') }),
  build({ ...commonOptions, entryPoints: [path.join(appRoot, 'electron/investmentSearchWorker.ts')], outfile: path.join(outDir, 'investmentSearchWorker.cjs') }),
  build({ ...commonOptions, entryPoints: [path.join(appRoot, 'electron/investmentShardWorker.ts')], outfile: path.join(outDir, 'investmentShardWorker.cjs') }),
  build({ ...commonOptions, entryPoints: [path.join(appRoot, 'electron/extremePanelProcess.ts')], outfile: path.join(outDir, 'extremePanelProcess.cjs') }),
  build({
    ...commonOptions,
    entryPoints: [path.join(appRoot, 'electron/evaluationProcess.ts')],
    outfile: path.join(outDir, 'evaluationProcess.cjs'),
  }),
  build({
    ...commonOptions,
    entryPoints: [path.join(appRoot, 'electron/main.ts')],
    outfile: path.join(outDir, 'main.cjs'),
  }),
  build({
    ...commonOptions,
    entryPoints: [path.join(appRoot, 'electron/preload.ts')],
    outfile: path.join(outDir, 'preload.cjs'),
  }),
  build({
    ...commonOptions,
    entryPoints: [path.join(appRoot, 'electron/optimizerWorker.ts')],
    outfile: path.join(outDir, 'optimizerWorker.cjs'),
  }),
  build({
    ...commonOptions,
    entryPoints: [path.join(appRoot, 'electron/optimizerSearchWorker.ts')],
    outfile: path.join(outDir, 'optimizerSearchWorker.cjs'),
  }),
])

// Built-in content (characters, weapons and sets the GO data does not have yet), shipped inside the
// app: every process loads dist-electron/content/pack.cjs; icons are served from content/assets.
const contentDir = path.join(outDir, 'content')
fs.rmSync(contentDir, { recursive: true, force: true })
fs.mkdirSync(contentDir, { recursive: true })
await build({
  entryPoints: [path.join(repoRoot, 'beta-src', 'index.ts')],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  outfile: path.join(contentDir, 'pack.cjs'),
})
const contentModule = createRequire(import.meta.url)(path.join(contentDir, 'pack.cjs'))
const contentPlugin = contentModule?.default?.default ?? contentModule?.default ?? contentModule
fs.writeFileSync(path.join(contentDir, 'manifest.json'), JSON.stringify(contentPlugin.manifest, null, 2) + '\n', 'utf-8')
fs.cpSync(path.join(repoRoot, 'beta', 'assets'), path.join(contentDir, 'assets'), { recursive: true })

console.log('Built Electron main, preload, worker bundles and built-in content -> dist-electron/')
