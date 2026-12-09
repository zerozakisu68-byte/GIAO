// Update package: the files that differ between this build and a published full package.
// Usage: node scripts/package-patch.mjs [--from <full package version>]
// Without --from it uses the newest release-manifests/GIAO-Portable-v*.json older than this version.
// A patch built from full package B upgrades any install from B up to (not including) this version.
import fs from 'node:fs'
import path from 'node:path'
import {
  assertRuntimeInputs,
  buildAndVerify,
  getDirSizeBytes,
  hashTree,
  manifestsDir,
  readVersion,
  releaseRoot,
  repoRoot,
  runtimeFingerprint,
  stagePortable,
  zipDirectory,
} from './portable-stage.mjs'
import { applyPatchScript, patchReadme } from './patch-templates.mjs'

const version = readVersion()

function compareVersions(a, b) {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d) return d
  }
  return 0
}

function pickBaseVersion() {
  const i = process.argv.indexOf('--from')
  if (i !== -1) return process.argv[i + 1]
  const known = fs.existsSync(manifestsDir)
    ? fs.readdirSync(manifestsDir).map((f) => /^GIAO-Portable-v([0-9.]+)\.json$/.exec(f)?.[1]).filter(Boolean)
    : []
  const older = known.filter((v) => compareVersions(v, version) < 0).sort(compareVersions)
  if (!older.length) throw new Error(`No full-package file list older than v${version} in ${manifestsDir}`)
  return older.at(-1)
}

/** The Chinese half of docs/release-notes/v<version>.md: everything above "## English", without "---" rules. */
function readChangelog() {
  const notes = path.join(repoRoot, 'docs', 'release-notes', `v${version}.md`)
  if (!fs.existsSync(notes)) throw new Error(`Write ${path.relative(repoRoot, notes)} first: it becomes 更新日志.txt.`)
  const text = fs.readFileSync(notes, 'utf-8').replace(/\r\n/g, '\n')
  const chinese = text.split(/\n## English\b/)[0]
  const out = chinese.split('\n').filter((line) => !/^-{3,}\s*$/.test(line)).join('\n').replace(/\n{3,}/g, '\n\n').trim()
  if (!out.includes('\n')) throw new Error(`${path.relative(repoRoot, notes)} has no Chinese section above "## English".`)
  return out
}

const fromVersion = pickBaseVersion()
if (!/^[0-9]+(\.[0-9]+)*$/.test(fromVersion ?? '') || compareVersions(fromVersion, version) >= 0) {
  throw new Error(`Base version must be older than v${version}, got: ${fromVersion}`)
}
const base = JSON.parse(fs.readFileSync(path.join(manifestsDir, `GIAO-Portable-v${fromVersion}.json`), 'utf-8'))
const changelog = readChangelog()

const patchName = `GIAO-Patch-v${version}`
const patchRoot = path.join(releaseRoot, patchName)
const zipPath = path.join(releaseRoot, `${patchName}.zip`)
const stageDir = path.join(releaseRoot, `.stage-v${version}`)

assertRuntimeInputs()

console.log(`[1/5] Building @giao/desktop v${version} (patch from v${fromVersion})...`)
buildAndVerify()

console.log(`[2/5] Staging the full portable layout: ${stageDir}`)
fs.mkdirSync(releaseRoot, { recursive: true })
for (const p of [stageDir, patchRoot]) fs.rmSync(p, { recursive: true, force: true })
fs.rmSync(zipPath, { force: true })
stagePortable(stageDir, version)

console.log('[3/5] Comparing with the base full package...')
const current = hashTree(stageDir)
const runtime = runtimeFingerprint()
const runtimeChanged = runtime.electronExe !== base.runtime?.electronExe || runtime.icon !== base.runtime?.icon
const files = {}
for (const [rel, hash] of Object.entries(current)) {
  if (base.files[rel] === hash) continue
  // Only the version stamp differs while the runtime and icon are the same: keep the installed GIAO.exe.
  if (rel === 'GIAO.exe' && !runtimeChanged) continue
  files[rel] = hash
}
// Stale bundles are removed only inside resources/app; everything else is left alone.
const remove = Object.keys(base.files).filter((rel) => !(rel in current) && rel.startsWith('resources/app/'))
for (const rel of Object.keys(files)) {
  const dest = path.join(patchRoot, 'patch', ...rel.split('/'))
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.copyFileSync(path.join(stageDir, ...rel.split('/')), dest)
}
const summary = Object.keys(files).reduce((acc, rel) => {
  const top = rel.split('/').slice(0, 2).join('/')
  acc[top] = (acc[top] ?? 0) + 1
  return acc
}, {})
console.log(`  ${Object.keys(files).length} changed or new files, ${remove.length} to remove:`, summary)

console.log('[4/5] Writing patch manifest, updater, 更新说明.txt and 更新日志.txt...')
fs.writeFileSync(
  path.join(patchRoot, 'patch-manifest.json'),
  JSON.stringify({ fromVersion, toVersion: version, exeUpdated: 'GIAO.exe' in files, files, remove }, null, 1) + '\n',
  'utf-8'
)
fs.writeFileSync(path.join(patchRoot, 'apply-patch.ps1'), '﻿' + applyPatchScript(), 'utf-8')
fs.writeFileSync(
  path.join(patchRoot, '双击更新GIAO.bat'),
  [
    '@echo off',
    'chcp 65001 >nul',
    'cd /d "%~dp0"',
    'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0apply-patch.ps1"',
    'if errorlevel 1 (',
    '  echo.',
    '  echo 更新未完成，请查看上方提示信息。',
    '  pause',
    ')',
    '',
  ].join('\r\n'),
  'utf-8'
)
fs.writeFileSync(path.join(patchRoot, '更新说明.txt'), '﻿' + patchReadme({ fromVersion, version, exeUpdated: 'GIAO.exe' in files }).join('\r\n'), 'utf-8')
fs.writeFileSync(path.join(patchRoot, '更新日志.txt'), '﻿' + changelog.replace(/\n/g, '\r\n') + '\r\n', 'utf-8')

console.log(`[5/5] Compressing into ${zipPath} ...`)
zipDirectory(patchRoot, zipPath, false)
fs.rmSync(stageDir, { recursive: true, force: true })

const rawMb = getDirSizeBytes(patchRoot) / (1024 * 1024)
const zipMb = fs.statSync(zipPath).size / (1024 * 1024)
console.log(`Patch v${fromVersion} -> v${version}: ${rawMb.toFixed(2)} MB | Zip archive: ${zipMb.toFixed(2)} MB -> ${zipPath}`)
