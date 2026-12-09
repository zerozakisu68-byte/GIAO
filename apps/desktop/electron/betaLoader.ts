import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import type { BetaPackPlugin } from '@giao/go-bridge'

/** Read/load only. Missing or broken built-in content never owns or deletes user data. */
export function loadBetaPackFromDirectory(betaDir: string): {
  plugin: BetaPackPlugin | null; packPath: string | null; warning?: string
} {
  const manifestPath = path.join(betaDir, 'manifest.json')
  const packPath = path.join(betaDir, 'pack.cjs')
  if (!fs.existsSync(manifestPath) || !fs.existsSync(packPath)) {
    return { plugin: null, packPath: null, warning: '内置角色数据缺失，已有数据已保留。请重新解压或更新 GIAO 后再使用这些角色。' }
  }
  try {
    const req = createRequire(manifestPath)
    const mod = req(packPath)
    const plugin = mod?.default?.default ?? mod?.default ?? mod
    if (!plugin?.manifest || typeof plugin.buildTargetNode !== 'function') throw new Error('扩展接口不完整')
    return { plugin, packPath }
  } catch (error) {
    return { plugin: null, packPath: null, warning: `内置角色数据加载失败，已有数据已保留。${error instanceof Error ? error.message : String(error)}` }
  }
}
