import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..')
const betaOutDir = path.join(repoRoot, 'beta')
const assetsDir = path.join(betaOutDir, 'assets')
const skipDownload = process.argv.includes('--skip-download')

const ASSET_URLS = [
  { filename: 'UI_AvatarIcon_Danica.webp', url: 'https://api.lunaris.moe/data/assets/avataricon/UI_AvatarIcon_Danica.webp' },
  { filename: 'UI_AvatarIcon_Anastasya.webp', url: 'https://api.lunaris.moe/data/assets/avataricon/UI_AvatarIcon_Anastasya.webp' },
  { filename: 'UI_EquipIcon_Claymore_Anchor_Awaken.webp', url: 'https://api.lunaris.moe/data/assets/weaponicon/UI_EquipIcon_Claymore_Anchor_Awaken.webp' },
  { filename: 'UI_EquipIcon_Bow_Ullr_Awaken.webp', url: 'https://api.lunaris.moe/data/assets/weaponicon/UI_EquipIcon_Bow_Ullr_Awaken.webp' },
  { filename: 'UI_EquipIcon_Claymore_NatlanEventVennessa_Awaken.webp', url: 'https://api.lunaris.moe/data/assets/weaponicon/UI_EquipIcon_Claymore_NatlanEventVennessa_Awaken.webp' },
  { filename: 'UI_RelicIcon_15049_4.webp', url: 'https://api.lunaris.moe/data/assets/artifacts/UI_RelicIcon_15049_4.webp' },
  { filename: 'UI_RelicIcon_15049_2.webp', url: 'https://api.lunaris.moe/data/assets/artifacts/UI_RelicIcon_15049_2.webp' },
  { filename: 'UI_RelicIcon_15049_5.webp', url: 'https://api.lunaris.moe/data/assets/artifacts/UI_RelicIcon_15049_5.webp' },
  { filename: 'UI_RelicIcon_15049_1.webp', url: 'https://api.lunaris.moe/data/assets/artifacts/UI_RelicIcon_15049_1.webp' },
  { filename: 'UI_RelicIcon_15049_3.webp', url: 'https://api.lunaris.moe/data/assets/artifacts/UI_RelicIcon_15049_3.webp' },
  { filename: 'UI_RelicIcon_15050_4.webp', url: 'https://api.lunaris.moe/data/assets/artifacts/UI_RelicIcon_15050_4.webp' },
  { filename: 'UI_RelicIcon_15050_2.webp', url: 'https://api.lunaris.moe/data/assets/artifacts/UI_RelicIcon_15050_2.webp' },
  { filename: 'UI_RelicIcon_15050_5.webp', url: 'https://api.lunaris.moe/data/assets/artifacts/UI_RelicIcon_15050_5.webp' },
  { filename: 'UI_RelicIcon_15050_1.webp', url: 'https://api.lunaris.moe/data/assets/artifacts/UI_RelicIcon_15050_1.webp' },
  { filename: 'UI_RelicIcon_15050_3.webp', url: 'https://api.lunaris.moe/data/assets/artifacts/UI_RelicIcon_15050_3.webp' },
]

fs.mkdirSync(assetsDir, { recursive: true })

console.log('[1/3] Bundling beta-src/index.ts -> beta/pack.cjs ...')
await build({
  entryPoints: [path.join(repoRoot, 'beta-src', 'index.ts')],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  outfile: path.join(betaOutDir, 'pack.cjs'),
})

console.log('[2/3] Writing beta/manifest.json ...')
const loaded = await import(`file://${path.join(betaOutDir, 'pack.cjs').replace(/\\/g, '/')}`)
const plugin = loaded.default?.default ?? loaded.default ?? loaded
fs.writeFileSync(
  path.join(betaOutDir, 'manifest.json'),
  JSON.stringify(plugin.manifest, null, 2) + '\n',
  'utf-8'
)

if (!skipDownload) {
  console.log('[3/3] Downloading built-in content icons from lunaris.moe -> beta/assets/ ...')
  for (const item of ASSET_URLS) {
    const dest = path.join(assetsDir, item.filename)
    if (fs.existsSync(dest) && fs.statSync(dest).size > 0) {
      continue
    }
    const res = await fetch(item.url)
    if (!res.ok) {
      throw new Error(`Failed to download ${item.url}: HTTP ${res.status}`)
    }
    const buf = Buffer.from(await res.arrayBuffer())
    fs.writeFileSync(dest, buf)
  }
} else {
  console.log('[3/3] Skipping icon download (--skip-download).')
}

console.log(`Done! Content pack (used by tests; the app ships it via build-electron) ready at ${betaOutDir}`)
