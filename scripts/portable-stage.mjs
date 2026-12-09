// Shared by package-portable.mjs (full package) and package-patch.mjs (update package): both stage the
// complete portable folder the same way, so a patch is exactly the files that differ from a full package.
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { brandExe } from './brand-exe.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const repoRoot = path.resolve(__dirname, '..')
export const desktopDir = path.join(repoRoot, 'apps', 'desktop')
export const releaseRoot = path.join(repoRoot, 'release')
/** Tracked in git: one file list per published full package, the baseline for later update packages. */
export const manifestsDir = path.join(repoRoot, 'release-manifests')
const electronDistDir = path.join(repoRoot, 'node_modules', 'electron', 'dist')
const scannerDistDir = path.join(repoRoot, 'scanner', 'build_dist', 'giao-scanner')
const captureDistDir = path.join(repoRoot, 'capture', 'dist')
const iconPath = path.join(desktopDir, 'public', 'app-icon.ico')

export function readVersion() {
  const desktopPkg = JSON.parse(fs.readFileSync(path.join(desktopDir, 'package.json'), 'utf-8'))
  return String(desktopPkg.version || '0.1.0')
}

export function assertRuntimeInputs() {
  if (!fs.existsSync(path.join(electronDistDir, 'electron.exe'))) {
    throw new Error(`Electron runtime not found: ${electronDistDir}`)
  }
  if (!fs.existsSync(path.join(scannerDistDir, 'giao-scanner.exe'))) {
    throw new Error(
      `Packaged scanner executable not found: ${path.join(scannerDistDir, 'giao-scanner.exe')}\nRun PyInstaller first.`
    )
  }
  for (const required of ['giao-capture.exe', 'protocol/manifest.json', 'protocol/keys.json', 'protocol/game_data.gz']) {
    if (!fs.existsSync(path.join(captureDistDir, required))) {
      throw new Error(`Missing capture runtime: ${path.join(captureDistDir, required)}\nRun scripts/build-capture.ps1 first.`)
    }
  }
}

/** Calculation contracts, release build of the desktop app, then checks against the built bundles. */
export function buildAndVerify() {
  execFileSync('cmd.exe', ['/c', 'npm.cmd', 'run', 'verify:calculation'], { cwd: repoRoot, stdio: 'inherit' })
  execFileSync('cmd.exe', ['/c', 'npm.cmd', '--prefix', desktopDir, 'run', 'build'], {
    cwd: repoRoot,
    stdio: 'inherit',
    env: {
      ...process.env,
      GIAO_RELEASE: '1',
      PATH: `C:\\Program Files\\nodejs;${process.env.PATH ?? ''}`,
    },
  })

  execFileSync(process.execPath, [path.join(repoRoot, 'scripts', 'verify-built-calculations.mjs')], { cwd: repoRoot, stdio: 'inherit' })
}

export function stagePortable(targetDir, version) {
  // Copy Electron runtime & trim unused locales/default_app
  fs.cpSync(electronDistDir, targetDir, { recursive: true })
  fs.renameSync(path.join(targetDir, 'electron.exe'), path.join(targetDir, 'GIAO.exe'))
  // Show GIAO (not Electron) in Explorer, the taskbar and Task Manager.
  brandExe(path.join(targetDir, 'GIAO.exe'), path.join(desktopDir, 'public', 'app-icon.ico'), version)
  fs.rmSync(path.join(targetDir, 'resources', 'default_app.asar'), { force: true })
  // Chromium leaves debug.log in the runtime folder whenever electron.exe has run there.
  fs.rmSync(path.join(targetDir, 'debug.log'), { force: true })

  const keepLocales = new Set(['zh-CN.pak', 'zh-TW.pak', 'en-US.pak', 'en-GB.pak'])
  const localesDir = path.join(targetDir, 'locales')
  if (fs.existsSync(localesDir)) {
    for (const entry of fs.readdirSync(localesDir)) {
      if (!keepLocales.has(entry)) {
        fs.rmSync(path.join(localesDir, entry), { force: true })
      }
    }
  }

  console.log('  copying renderer, main/worker bundles, scanner and capture runtime...')
  const appDir = path.join(targetDir, 'resources', 'app')
  const appElectronDir = path.join(appDir, 'dist-electron')
  fs.mkdirSync(appElectronDir, { recursive: true })
  fs.cpSync(path.join(desktopDir, 'dist'), path.join(appDir, 'dist'), { recursive: true })

  for (const entry of fs.readdirSync(path.join(desktopDir, 'dist-electron'))) {
    if (entry.endsWith('.cjs')) {
      fs.copyFileSync(
        path.join(desktopDir, 'dist-electron', entry),
        path.join(appElectronDir, entry)
      )
    }
  }
  // Built-in content (former Beta pack): pack.cjs + manifest.json + icons.
  const builtinContent = path.join(desktopDir, 'dist-electron', 'content')
  if (!fs.existsSync(path.join(builtinContent, 'pack.cjs'))) {
    throw new Error('Built-in content missing in dist-electron/content; run the desktop build first.')
  }
  fs.cpSync(builtinContent, path.join(appElectronDir, 'content'), { recursive: true })

  fs.writeFileSync(
    path.join(appDir, 'package.json'),
    JSON.stringify(
      {
        name: '@giao/desktop',
        version,
        private: true,
        main: 'dist-electron/main.cjs',
      },
      null,
      2
    ) + '\n',
    'utf-8'
  )

  fs.cpSync(scannerDistDir, path.join(targetDir, 'resources', 'scanner'), { recursive: true })
  fs.cpSync(captureDistDir, path.join(targetDir, 'resources', 'capture'), { recursive: true })

  fs.copyFileSync(path.join(repoRoot, 'LICENSE'), path.join(targetDir, 'LICENSE.txt'))
  fs.copyFileSync(path.join(repoRoot, 'THIRD_PARTY_NOTICES.md'), path.join(targetDir, 'THIRD_PARTY_NOTICES.md'))
  fs.mkdirSync(path.join(targetDir, 'licenses'), { recursive: true })
  // Electron's own LICENSE would sit next to GIAO's LICENSE.txt and read as ours.
  fs.renameSync(path.join(targetDir, 'LICENSE'), path.join(targetDir, 'licenses', 'electron-MIT.txt'))
  fs.copyFileSync(
    path.join(repoRoot, 'vendor', 'genshin-optimizer', 'LICENSE'),
    path.join(targetDir, 'licenses', 'genshin-optimizer-MIT.txt')
  )

  console.log('  writing launchers, 使用说明.txt and README_EN.txt...')
  fs.writeFileSync(
    path.join(targetDir, '启动GIAO.bat'),
    '@echo off\r\nstart "" "%~dp0GIAO.exe"\r\n',
    'utf-8'
  )

  fs.writeFileSync(
    path.join(targetDir, '启动GIAO(管理员-自动扫描).bat'),
    '@echo off\r\ncd /d "%~dp0"\r\nset "GIAO_SCANNER_ELEVATED=1"\r\nstart "" "%~dp0GIAO.exe"\r\n',
    'utf-8'
  )

  const readmeLines = [
    `GIAO 原神圣遗物桌面优化器（绿色免安装版 v${version}）使用说明`,
    '================================================================',
    '',
    '一、解压与启动方式（必看）',
    '1. 请先将整个压缩包【完整解压】到普通文件夹（例如 D:\\GIAO-Portable\\）。',
    '   - 不要直接在压缩包预览窗口中双击运行；',
    '   - 不要解压到 C:\\Program Files 等系统受保护目录。',
    '2. 直接运行【GIAO.exe】（或双击【启动GIAO.bat】）即可，自动扫描也用这个入口。',
    '   - 开始自动扫描时如果需要，会弹出一次管理员授权（只有扫描器提权，主窗口保持普通权限）。',
    '   - 【启动GIAO(管理员-自动扫描).bat】为可选：启动时就预先为扫描器提权，扫描前不再弹授权。',
    '',
    '二、自动扫描使用要点',
    '1. 请将原神设为【16:9 窗口模式】（推荐 1920×1080 或 1600×900 窗口），',
    '   打开游戏「背包 -> 圣遗物」页面，确保圣遗物列表与右侧详情卡片完整可见。',
    '2. 回到 GIAO「扫描与合并」页面，选择目标游戏窗口后点击开始自动扫描；',
    '   扫描期间请勿移动鼠标，如需随时中止，按【F9】或【ESC】即可安全急停并保留已扫描结果。',
    '3. 若不想开启自动扫描，也可直接用以下方式导入数据：',
    '   - 「扫描与合并」-> 抓包导入（先退出游戏再点击开始并授权，就绪后从启动器启动游戏，可同步角色/武器/圣遗物）；',
    '   - 「扫描与合并」-> 截图识别 / 导入录屏视频扫描；',
    '   - 「圣遗物库」-> 导入标准 GOOD v3 JSON（兼容 Yas / 天目 / Genshin Optimizer）。',
    '',
    '三、配装优化与完整伤害面板',
    '1. 「配装优化」支持单角色/多段循环（Multi-Opt）、队伍 Buff 联动、元素附魔反应动态识别。',
    '2. 点击顶部「+」可新建空队伍；点击队伍名称可打开 4 头像队伍选择器切换历史配队。',
    '3. 「天赋与 Buff 触发」按钮可打开独立配置窗口，支持搜索、筛选与实时伤害预览。',
    '',
    '四、存档位置与问题反馈',
    '- 本地存档与快照默认保存在：%APPDATA%\\@giao\\desktop\\giao-data',
    '  （重新解压覆盖新版程序不会丢失已有圣遗物与配队数据）。',
    '- 遇到问题请在 GitHub Issues 提交，写清复现步骤并附完整截图/录屏；',
    '  同时点左侧栏底部的「导出诊断包」，把生成的 zip 一起附上（已去掉用户名与账号标识）。',
    '',
  ]
  fs.writeFileSync(
    path.join(targetDir, '使用说明.txt'),
    '\uFEFF' + readmeLines.join('\r\n'),
    'utf-8'
  )

  const readmeEnLines = [
    `GIAO — Genshin Artifact Desktop Optimizer (Portable v${version}) Quick Start`,
    '======================================================================',
    '',
    '1. Extract & Launch (Important)',
    '   - Extract the entire ZIP archive to a regular folder (e.g. D:\\GIAO-Portable\\).',
    '   - Do NOT launch directly inside a ZIP preview window.',
    '   - Do NOT extract into protected folders such as C:\\Program Files.',
    '   - Run GIAO.exe (or 启动GIAO.bat). Auto-scroll scanning works from here too:',
    '     when needed it asks for administrator rights once, for the scanner helper only.',
    '   - Optional: 启动GIAO(管理员-自动扫描).bat elevates the scanner at startup instead.',
    '',
    '2. Switching to English UI',
    '   - GIAO auto-detects your Windows language on first launch.',
    '   - Click the language button at the top right (it shows the current language) to',
    '     switch between English and Simplified Chinese. Your choice is saved.',
    '',
    '3. Importing Your Inventory',
    '   - GOOD v1/v2/v3 JSON: Dashboard or Scanner & Diff -> Open/Paste GOOD JSON',
    '     (compatible with Genshin Optimizer, Yas, Inventory Kamera, Artiscan, etc.).',
    '   - Native Visual OCR Scanner (CHS & EN, zero memory reading / zero injection):',
    '     Set Genshin Impact to 16:9 Windowed mode (1920x1080 or 1600x900 recommended),',
    '     open Bag -> Artifacts, select the game window in Scanner & Diff, and press Start Scan.',
    '     Press F9 or ESC anytime to stop safely and keep all scanned artifacts.',
    '     You can also scan local screenshots (PNG/JPG) or recorded videos (MP4/MKV).',
    '   - Packet Import: Close Genshin completely, click Start capture in Scanner & Diff ->',
    '     Packet import, approve elevation, then launch Genshin from its launcher to sync',
    '     characters, constellations, talents, weapons, artifacts, and loadouts.',
    '',
    '4. Optimizer, Investment & Breakdown',
    '   - Supports single-skill and Multi-Opt rotation targets, team buffs, and infusions.',
    '   - Use the Investment modal to compare Constellations, exact 5★ Cost Budgets, and',
    '     Teammate Swaps without modifying your saved teams or roster.',
    '',
    '5. Save Data Location & Diagnostics',
    '   - Local database slots and gzipped safety snapshots are stored in:',
    '     %APPDATA%\\@giao\\desktop\\giao-data',
    '     (Extracting a newer portable version will NOT erase your existing data.)',
    '   - Bug reports: open a GitHub Issue with steps and screenshots, and attach the zip from',
    '     Diagnostics at the bottom of the left sidebar (user name and account IDs removed).',
    '',
  ]
  fs.writeFileSync(
    path.join(targetDir, 'README_EN.txt'),
    readmeEnLines.join('\r\n'),
    'utf-8'
  )
}

export function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
}

/** Every file under dir as a POSIX relative path -> SHA-256. */
export function hashTree(dir) {
  const out = {}
  const walk = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.isFile()) out[path.relative(dir, full).split(path.sep).join('/')] = sha256File(full)
    }
  }
  walk(dir)
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
}

/**
 * GIAO.exe is electron.exe with GIAO's icon and version stamped in, so its bytes change with every version
 * number. What decides whether it really needs shipping is the Electron runtime and the icon underneath.
 */
export function runtimeFingerprint() {
  return { electronExe: sha256File(path.join(electronDistDir, 'electron.exe')), icon: sha256File(iconPath) }
}

export function getDirSizeBytes(dirPath) {
  let total = 0
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name)
    if (entry.isDirectory()) total += getDirSizeBytes(full)
    else if (entry.isFile()) total += fs.statSync(full).size
  }
  return total
}

export function zipDirectory(sourceDir, zipPath, includeBaseDirectory) {
  const psScript = [
    'Add-Type -AssemblyName System.IO.Compression.FileSystem',
    `[System.IO.Compression.ZipFile]::CreateFromDirectory('${sourceDir.replace(/'/g, "''")}', '${zipPath.replace(/'/g, "''")}', [System.IO.Compression.CompressionLevel]::Optimal, ${includeBaseDirectory ? '$true' : '$false'})`,
  ].join('; ')
  execFileSync('powershell.exe', ['-NoProfile', '-Command', psScript], { cwd: repoRoot, stdio: 'inherit' })
}
