// Brands a renamed electron.exe as GIAO: replaces the embedded icon and the version strings that Explorer,
// the taskbar and Task Manager show ("Electron" / GitHub, Inc.). Usage: node scripts/brand-exe.mjs <exe> <ico> <version>
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

// resedit / pe-library come with electron-builder (a desktop devDependency); pure JS, no download needed.
const require = createRequire(import.meta.url)
const ResEdit = require('resedit')
const PELibrary = require('pe-library')

export function brandExe(exePath, icoPath, version) {
  const exe = PELibrary.NtExecutable.from(fs.readFileSync(exePath), { ignoreCert: true })
  const res = PELibrary.NtExecutableResource.from(exe)

  const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath))
  const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries)
  const target = groups[0] ?? { id: 1, lang: 1033 }
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, target.id, target.lang, iconFile.icons.map((i) => i.data))

  const [info] = ResEdit.Resource.VersionInfo.fromEntries(res.entries)
  if (info) {
    const parts = String(version).split('.').map((n) => Number.parseInt(n, 10) || 0)
    while (parts.length < 4) parts.push(0)
    info.setFileVersion(...parts.slice(0, 4))
    info.setProductVersion(...parts.slice(0, 4))
    for (const lang of info.getAllLanguagesForStringValues()) {
      info.removeStringValue(lang, 'SquirrelAwareVersion')
      info.setStringValues(lang, {
        CompanyName: 'GIAO',
        FileDescription: 'GIAO',
        FileVersion: String(version),
        InternalName: 'GIAO',
        LegalCopyright: '',
        OriginalFilename: 'GIAO.exe',
        ProductName: 'GIAO',
        ProductVersion: String(version),
      })
    }
    info.outputToResourceEntries(res.entries)
  }

  res.outputResource(exe)
  fs.writeFileSync(exePath, Buffer.from(exe.generate()))
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [exePath, icoPath, version] = process.argv.slice(2)
  if (!exePath || !icoPath || !version) {
    console.error('Usage: node scripts/brand-exe.mjs <exe> <ico> <version>')
    process.exit(1)
  }
  brandExe(exePath, icoPath, version)
  console.log(`Branded ${exePath} (icon + version ${version})`)
}
