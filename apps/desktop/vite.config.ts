import path from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { createGoAliases } from '../../packages/go-bridge/goAliases.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..', '..')

function stripUnusedGenshinAssetsPlugin(): Plugin {
  const unusedPngPattern =
    /^(UI_NameCardPic_|UI_Talent_|Skill_|UI_AvatarIcon_Side_|UI_Gacha_AvatarImg)/i
  return {
    name: 'strip-unused-genshin-assets',
    enforce: 'pre',
    load(id) {
      if (process.env.GIAO_KEEP_ALL_ASSETS === '1') return null
      const cleanId = id.split('?', 1)[0]
      if (!cleanId.toLowerCase().endsWith('.png')) return null
      const baseName = path.basename(cleanId)
      if (unusedPngPattern.test(baseName)) {
        return 'export default ""'
      }
      return null
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), stripUnusedGenshinAssetsPlugin()],
  resolve: {
    alias: {
      '@giao/go-bridge': path.resolve(repoRoot, 'packages/go-bridge/src/browser.ts'),
      ...createGoAliases(repoRoot),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    fs: {
      allow: [repoRoot],
    },
  },
  build: {
    manifest: true,
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
  },
})
