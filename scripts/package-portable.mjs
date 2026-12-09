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
  runtimeFingerprint,
  stagePortable,
  zipDirectory,
} from './portable-stage.mjs'

const version = readVersion()
const bundleName = `GIAO-Portable-v${version}`
const targetDir = path.join(releaseRoot, bundleName)
const zipPath = path.join(releaseRoot, `${bundleName}.zip`)
const manifestPath = path.join(manifestsDir, `${bundleName}.json`)

assertRuntimeInputs()

console.log(`[1/5] Building slim release bundle for @giao/desktop v${version}...`)
buildAndVerify()

console.log(`[2/5] Staging clean portable folder: ${targetDir}`)
fs.mkdirSync(releaseRoot, { recursive: true })
fs.rmSync(targetDir, { recursive: true, force: true })
fs.rmSync(zipPath, { force: true })
stagePortable(targetDir, version)

console.log(`[3/5] Recording file list for later update packages: ${manifestPath}`)
fs.mkdirSync(manifestsDir, { recursive: true })
fs.writeFileSync(
  manifestPath,
  JSON.stringify({ version, runtime: runtimeFingerprint(), files: hashTree(targetDir) }, null, 1) + '\n',
  'utf-8'
)

console.log(`[4/5] Compressing into ${zipPath} ...`)
zipDirectory(targetDir, zipPath, true)

console.log('[5/5] Done.')
const rawMb = getDirSizeBytes(targetDir) / (1024 * 1024)
const zipMb = fs.statSync(zipPath).size / (1024 * 1024)
console.log(`Portable dir: ${rawMb.toFixed(2)} MB | Zip archive: ${zipMb.toFixed(2)} MB -> ${zipPath}`)
console.log(`Commit ${path.relative(path.dirname(manifestsDir), manifestPath)} with this release: update packages are built against it.`)
