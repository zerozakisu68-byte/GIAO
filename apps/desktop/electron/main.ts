import { InvestmentJob } from './investmentJob'
import { ExtremePanelJob } from './extremePanelJob'
import { randomUUID } from 'node:crypto'
import { CaptureSidecar } from './captureSidecar'
import { parseCaptureBundle, computeFilteredCaptureDiff, computeCaptureDiff, applyCaptureMerge, withCaptureRecords, type CaptureBundle } from './captureImport'
import { DiffOriginGuard, guardInventoryMutation, diffDomainsForImport, inventoryDomainsForChannel, type DiffOrigin } from './diffOriginGuard'
import { acquireSingleInstance } from './singleInstance'
import { createDiagnosticLogger } from './crashDiagnostics'
import { buildDiagnosticEntries, createZip, diagnosticFileName, listCrashDumps, readTail } from './diagnosticsBundle'
import { LiveEvaluationManager } from './liveEvaluationManager'
import { Worker as CompareWorker } from 'node:worker_threads'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, crashReporter, clipboard, dialog, globalShortcut, ipcMain, net, protocol, screen, shell } from 'electron'
import {
  allArtifactSlotKeys,
  applyArtifactDiff,
  charKeyToLocCharKey,
  compareArtifactSetSwaps,
  computeArtifactDiff,
  DatabaseRegistry,
  evaluateFullDamageSheet,
  evaluateLiveTeamSnapshot,
  extractGiaoGoodExtension,
  getCondCatalog,
  getGameNames,
  getRegisteredBetaAssetsDir,
  getRegisteredBetaPack,
  inspectFormulaDebug,
  isBetaArtifactSetKey,
  isBetaCharacterKey,
  isBetaWeaponKey,
  listCharacterFormulas,
  listSheetConditionals,
  mergeIncomingWeapons,
  normalizeUiLocale,
  registerBetaPack,
  validateIncomingGOOD,
  type ApplyDiffOptions,
  type ArtifactDiffItem,
  type ArtifactDiffSummary,
  type ArtifactSlotKey,
  type BetaPackPlugin,
  type CharacterKey,
  type FullDamageSheetRequest,
  type IArtifact,
  type ICachedArtifact,
  type ICachedCharacter,
  type ICachedWeapon,
  type ICharacter,
  type IWeapon,
  type InspectFormulaRequest,
  type LiveTeamSnapshotRequest,
  type OptimizeArtifactsRequest,
  type SavedCharacterBuild,
  type SavedTeamPreset,
  type SetSwapCompareRequest,
  type MainStatCompareRequest,
  type ExtremePanelRequest,
  type WeaponCompareRequest,
  type InvestmentRequest,
  type InvestmentResponse,
} from '@giao/go-bridge'
import { OptimizerJobManager } from './optimizerJobManager'
import { loadBetaPackFromDirectory } from './betaLoader'
import { localizeHudProgressMessage, ScannerHudController } from './scannerHud'
import { ScannerSidecarManager } from './scannerSidecar'
import { extractNativeHwnd } from './scannerTransport'
import type { ParsedGoodWithDiff, ScannerEvent, ScannerStartConfig, SlotOverviewPayload } from './types'

const diagnosticDirectory = path.join(app.getPath('userData'), 'diagnostics')
const diagnostic = createDiagnosticLogger(diagnosticDirectory)
process.on('uncaughtExceptionMonitor', error => diagnostic('main_uncaught_exception', { message: error.message, stack: error.stack }))
process.on('unhandledRejection', reason => diagnostic('main_unhandled_rejection', { message: String(reason), stack: reason instanceof Error ? reason.stack : undefined }))

let mainWindow: BrowserWindow | null = null
let currentLocale: 'chs' | 'en' = 'chs'
let registry: DatabaseRegistry
const diffOrigins = new DiffOriginGuard(() => registry.getActiveSlotId())
// While the active slot's inventory file is unreadable or missing, nothing may write to it or snapshot it:
// a write would replace the damaged file, and every auto-snapshot would push an older good one out of the 50 kept.
const DAMAGED_SLOT_MESSAGE = '当前存档的库存文件无法读取，为保护数据已暂停修改、扫描与导入；请先在「存档与快照」中恢复快照。'
/**
 * Windows caption-button overlay. Colour = the header as rendered (its 78% charcoal over the canvas),
 * so the buttons sit on the same surface; height = the 48px header times the UI zoom.
 */
function titleBarOverlayFor(zoom: number) {
  const z = Number.isFinite(zoom) ? Math.min(2, Math.max(0.5, zoom)) : 1
  return { color: '#0d1013', symbolColor: '#9aa7b3', height: Math.round(48 * z) }
}

function assertActiveSlotReadable(): void {
  if (registry.inspectSlotFile(registry.getActiveSlotId()).kind !== 'ok') throw new Error(DAMAGED_SLOT_MESSAGE)
}
function registerInventoryWrite(channel: string, listener: Parameters<typeof ipcMain.handle>[1]) {
  ipcMain.handle(channel, guardInventoryMutation(diffOrigins, (...args) => {
    assertActiveSlotReadable()
    // Validate hidden Beta metadata too, before any live-inventory write starts.
    if (channel !== 'db:clearBeta') registry.getSlotBetaOverlay()
    return listener(...args)
  }, inventoryDomainsForChannel(channel)))
}
let scanOrigin: DiffOrigin | null = null
function assertNoActiveScan() { if (capture?.running) throw new Error('请先停止抓包导入再切换存档'); if (scanOrigin) throw new Error('扫描尚未结束，请先停止并等待结果返回后再切换或回滚存档。') }
let capture: CaptureSidecar
let pendingCapture: {id:string;bundle:CaptureBundle;original:CaptureBundle;origin:ReturnType<DiffOriginGuard["capture"]>} | null = null
let sidecar: ScannerSidecarManager
let hudController: ScannerHudController
let optJobManager: OptimizerJobManager | null = null
let liveScanActive = false
let activeScanMode = 'auto_scroll'
let lastHudCount = 0
let loadedBetaPackPath: string | null = null

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'giao-beta',
    privileges: { standard: true, secure: true, supportFetchAPI: true, bypassCSP: true },
  },
])

/** Built-in content, built next to main.cjs by build-electron (no longer an external `beta` folder). */
function resolveBetaDir(): string {
  return path.join(__dirname, 'content')
}

let betaWarning: string | undefined
function loadExternalBetaPack(): void {
  const betaDir = resolveBetaDir()
  const loaded = loadBetaPackFromDirectory(betaDir)
  betaWarning = loaded.warning
  loadedBetaPackPath = loaded.packPath
  registerBetaPack(loaded.plugin, loaded.plugin ? path.join(betaDir, 'assets') : undefined)
}

/** Moves built-in content data that GO now officially supports into each slot's main database. */
function handOverOfficialContent(slotIds: readonly string[]): void {
  const manifest = getRegisteredBetaPack()?.manifest
  const activeKeys = manifest
    ? { characters: new Set(manifest.characters), weapons: new Set(manifest.weapons), artifactSets: new Set(manifest.artifactSets) }
    : null
  for (const slotId of slotIds) {
    try {
      const moved = registry.handOverOfficialContent(slotId, activeKeys)
      if (moved) diagnostic('content_handover', { slotId, ...moved })
    } catch (error) {
      diagnostic('content_handover_failed', { slotId, message: String(error) })
    }
  }
}

function requireActiveSlot(expectedSlotId?: string): string {
  const slotId = registry.getActiveSlotId()
  if (expectedSlotId && expectedSlotId !== slotId) throw new Error('存档已切换，请重新计算或保存当前存档的内容。')
  return slotId
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function getDataDir(): string {
  if (process.env.GIAO_DATA_DIR) {
    return path.resolve(process.env.GIAO_DATA_DIR)
  }
  return path.join(app.getPath('userData'), 'giao-data')
}

function getRepoRoot(): string {
  return process.env.GIAO_REPO_ROOT ?? path.resolve(__dirname, '..', '..', '..')
}

// A slot whose inventory file is missing opens as an empty database, and a corrupt one fails with a raw JSON error.
// Neither may turn into a GOOD export: an empty file would look like a real (empty) backup.
function exportActiveGOODSafely(): ReturnType<typeof registry.exportGOOD> {
  const slotId = registry.getActiveSlotId()
  const meta = registry.listSlots().find((s) => s.id === slotId)
  if (meta && (meta.artifactCount > 0 || meta.characterCount > 0) && !fs.existsSync(registry.slotFilePath(slotId))) {
    throw new Error('存档的库存文件不见了，为避免导出一份空存档已停止导出；可在「存档与快照」中恢复快照后再导出。')
  }
  try {
    return registry.exportGOOD(slotId)
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error('存档的库存文件已损坏，无法导出。')
    throw error
  }
}

function buildSlotOverview(): SlotOverviewPayload {
  const activeSlotId = registry.getActiveSlotId()
  const warnings: string[] = []
  const fileStatus = registry.inspectSlotFile(activeSlotId)
  if (fileStatus.kind !== 'ok') {
    // Read-only overview: no shared-default adoption, no Beta overlay, no openSlot. The app still starts,
    // lists every slot and snapshot, and can switch away or restore.
    diagnostic('slot_inventory_damaged', { slotId: activeSlotId, kind: fileStatus.kind, message: fileStatus.message })
    let teams: SavedTeamPreset[] = []
    try { teams = registry.listTeams(activeSlotId) } catch(error) { warnings.push(String(error)) }
    let builds: SavedCharacterBuild[] = []
    try { builds = registry.listBuilds(activeSlotId) } catch(error) { warnings.push(String(error)) }
    return {
      activeSlotId,
      slots: registry.listSlots(),
      snapshots: registry.listSnapshots(activeSlotId),
      artifacts: [],
      characters: [],
      weapons: [],
      warnings: [...new Set(warnings)],
      teams,
      builds,
      slotDamage: { kind: fileStatus.kind, filePath: fileStatus.filePath, ...(fileStatus.message ? { message: fileStatus.message } : {}) },
    }
  }
  try { registry.adoptSharedCharacterDefaults(activeSlotId, new Set(Object.keys(getGameNames().characters))) } catch(error) { warnings.push(String(error)) }
  let storedTeams: SavedTeamPreset[] = []
  try { storedTeams = registry.listTeams(activeSlotId) } catch(error) { warnings.push(String(error)) }
  let storedBuilds: SavedCharacterBuild[] = []
  try { storedBuilds = registry.listBuilds(activeSlotId) } catch(error) { warnings.push(String(error)) }
  const { db, storage } = registry.openSlot(activeSlotId)
  const betaPack = getRegisteredBetaPack()
  let betaOv: ReturnType<DatabaseRegistry['getSlotBetaOverlay']> | null = null
  try { if (betaPack) betaOv = registry.getSlotBetaOverlay(activeSlotId) } catch(error) { warnings.push(String(error)) }
  const artifacts = withCaptureRecords(db.arts.values, storage, (error) => {
    diagnostic('capture_metadata_corrupt', { slotId: activeSlotId, message: String(error) })
  }).map((a) => {
    const betaLoc = betaOv?.liveArtLocations[a.id]
    return betaLoc ? { ...a, location: betaLoc as IArtifact['location'] } : a
  })
  if (betaOv?.artifacts.length) {
    artifacts.push(...betaOv.artifacts)
  }
  const characters = [...db.chars.values, ...(betaOv?.characters ?? [])]
  const weapons = [...db.weapons.values, ...(betaOv?.weapons ?? [])]
  return {
    activeSlotId,
    slots: registry.listSlots(),
    snapshots: registry.listSnapshots(activeSlotId),
    artifacts,
    characters,
    weapons,
    warnings: [...new Set(warnings)],
    teams: storedTeams.filter((t) => {
      const names = getGameNames()
      return [t, ...(t.teammates ?? []), ...(t.rosterSlots ?? [])].every((m) => !m || (names.characters[m.charKey] && names.weapons[m.weaponKey]))
    }),
    builds: storedBuilds.filter((b) => getGameNames().characters[b.charKey] && getGameNames().weapons[b.weaponKey]),
  }
}

async function minimizeMainWindowForGame(): Promise<boolean> {
  if (!mainWindow || mainWindow.isDestroyed()) return false
  if (mainWindow.isMinimized()) return false
  mainWindow.minimize()
  await delay(280)
  return true
}

function sendScannerEvent(event: ScannerEvent | Record<string, unknown>) {
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isDestroyed()) mainWindow.webContents.send('scanner:event',event)
}

function restoreMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return
  if (mainWindow.isMinimized()) {
    mainWindow.restore()
  }
  mainWindow.show()
  mainWindow.focus()
}

function unregisterScanEmergencyShortcuts(): void {
  try {
    globalShortcut.unregister('F9')
    globalShortcut.unregister('Escape')
  } catch {
    // ignore if app not ready
  }
}

async function triggerEmergencyStop(reason: string): Promise<void> {
  if (liveScanActive) {
    hudController.update({
      mode: activeScanMode,
      scannedCount: lastHudCount,
      message:
        currentLocale === 'chs'
          ? '正在安全急停并保留已识别圣遗物...'
          : 'Stopping safely and keeping scanned artifacts...',
      stopping: true,
      locale: currentLocale,
    })
  }
  unregisterScanEmergencyShortcuts()
  await sidecar.stopScan(reason)
  liveScanActive = false
  hudController.hide()
  restoreMainWindow()
}

function registerScanEmergencyShortcuts(): void {
  unregisterScanEmergencyShortcuts()
  try {
    globalShortcut.register('F9', () => {
      void triggerEmergencyStop('hotkey_f9')
    })
  } catch {
    // Fallback: Python 15ms watchdog still catches VK_F9
  }
  try {
    globalShortcut.register('Escape', () => {
      void triggerEmergencyStop('hotkey_esc')
    })
  } catch {
    // Fallback: Python 15ms watchdog still catches VK_ESCAPE
  }
}

function resolveAppIconPath(): string | undefined {
  const candidates = [
    path.join(__dirname, '..', 'dist', 'app-icon.ico'),
    path.join(__dirname, '..', 'public', 'app-icon.ico'),
    path.join(__dirname, '..', 'dist', 'app-icon.png'),
    path.join(__dirname, '..', 'public', 'app-icon.png'),
  ]
  for (const p of candidates) {
    if (fs.existsSync(p)) return p
  }
  return undefined
}

function getWindowTitle(locale: 'chs' | 'en'): string {
  return locale === 'chs' ? 'GIAO — 原神圣遗物桌面优化器' : 'GIAO — Genshin Artifact Desktop Optimizer'
}

function createWindow(): void {
  currentLocale = normalizeUiLocale(app.getLocale())
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1120,
    minHeight: 720,
    backgroundColor: '#0b0f19',
    title: getWindowTitle(currentLocale),
    icon: resolveAppIconPath(),
    autoHideMenuBar: true,
    // 098: one toolbar row — the page toolbar is the title bar; Windows draws only the caption buttons.
    ...(process.platform === 'win32'
      ? { titleBarStyle: 'hidden' as const, titleBarOverlay: titleBarOverlayFor(1) }
      : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })

  const devUrl = process.env.VITE_DEV_SERVER_URL
  if (devUrl) {
    void mainWindow.loadURL(devUrl)
  } else {
    void mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  }

  mainWindow.webContents.on('render-process-gone', (_event, details) => diagnostic('renderer_exited', { ...details }))
  mainWindow.webContents.on('unresponsive', () => diagnostic('renderer_unresponsive'))
  mainWindow.webContents.on('did-fail-load', (_event, code, description) => diagnostic('renderer_load_failed', { code, description }))
  mainWindow.on('closed', () => {
    diagnostic('window_closed')
    mainWindow = null
  })
}

function registerIpcHandlers(): void {
  ipcMain.on('app:rendererError', (_event, details: { message?: string; stack?: string }) => {
    diagnostic('renderer_error', { message: String(details?.message ?? '').slice(0, 2000), stack: String(details?.stack ?? '').slice(0, 10000) })
  })
  // The caption buttons follow the UI zoom so they stay as tall as the (CSS-zoomed) header.
  ipcMain.on('app:setTitleBarZoom', (_event, zoom: unknown) => {
    if (process.platform !== 'win32' || !mainWindow || mainWindow.isDestroyed()) return
    mainWindow.setTitleBarOverlay(titleBarOverlayFor(Number(zoom)))
  })
  ipcMain.on('app:setLocale', (_event, locale: unknown) => {
    currentLocale = locale === 'en' ? 'en' : 'chs'
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setTitle(getWindowTitle(currentLocale))
    }
  })
  function clearCharacterWeapons(
    slotId: string,
    db: ReturnType<typeof registry.openSlot>['db'],
    locKey: string,
    excludeWeaponId?: string
  ): void {
    if (!locKey) return
    for (const oldWep of db.weapons.values) {
      if (oldWep.id !== excludeWeaponId && oldWep.location === locKey) {
        db.weapons.set(oldWep.id, { ...oldWep, location: '' })
      }
    }
    const ov = registry.getSlotBetaOverlay(slotId)
    let ovChanged = false
    ov.weapons = ov.weapons.map((w) => {
      if (w.id !== excludeWeaponId && w.location === locKey) {
        ovChanged = true
        return { ...w, location: '' as ICachedWeapon['location'] }
      }
      return w
    })
    if (ovChanged) registry.saveSlotBetaOverlay(slotId, ov)
  }

  ipcMain.handle('app:info', () => {
    const betaPack = getRegisteredBetaPack()
    return {
      appVersion: app.getVersion(),
      betaWarning,
      goVersion: getGameNames().goVersion,
      dataDir: registry.rootDir,
      defaultLocale: normalizeUiLocale(app.getLocale()),
      platform: process.platform,
      cpuCount: Math.max(1, os.cpus().length),
      ...(betaPack
        ? {
            betaPack: {
              packVersion: betaPack.manifest.packVersion,
              gameBetaVersion: betaPack.manifest.gameBetaVersion,
              assets: betaPack.manifest.assets,
            },
          }
        : {}),
    }
  })

  ipcMain.handle('app:gameNames', () => getGameNames())
  ipcMain.handle('opt:getCondCatalog', () => getCondCatalog())

  ipcMain.handle('db:getState', () => buildSlotOverview())

  ipcMain.handle('db:createSlot', (_ev, name: string) => {
    assertNoActiveScan()
    diffOrigins.invalidate()
    const slot = registry.createSlot(name)
    optJobManager?.cancelCurrent('slot_created')
    registry.setActiveSlotId(slot.id)
    return buildSlotOverview()
  })

  ipcMain.handle('db:renameSlot', (_ev, slotId: string, name: string) => {
    registry.renameSlot(slotId, name)
    return buildSlotOverview()
  })

  ipcMain.handle('db:deleteSlot', (_ev, slotId: string) => {
    assertNoActiveScan()
    diffOrigins.invalidate()
    optJobManager?.cancelCurrent('slot_deleted')
    registry.deleteSlot(slotId)
    return buildSlotOverview()
  })

  ipcMain.handle('db:switchSlot', (_ev, slotId: string) => {
    assertNoActiveScan()
    diffOrigins.invalidate()
    optJobManager?.cancelCurrent('slot_switched')
    registry.setActiveSlotId(slotId)
    return buildSlotOverview()
  })

  ipcMain.handle('db:createSnapshot', (_ev, reason: string) => {
    assertActiveSlotReadable()
    const slotId = registry.getActiveSlotId()
    const snapshot = registry.createSnapshot(slotId, reason || 'manual')
    return { snapshot, snapshots: registry.listSnapshots(slotId) }
  })

  ipcMain.handle('db:restoreSnapshot', (_ev, snapshotId: string) => {
    assertNoActiveScan()
    diffOrigins.invalidate()
    optJobManager?.cancelCurrent('snapshot_restored')
    const slotId = registry.getActiveSlotId()
    const { safetySnapshot, betaRestored, preservedDamagedFile } = registry.restoreSnapshot(slotId, snapshotId)
    handOverOfficialContent([slotId])
    return { safetySnapshot, betaRestored, ...(preservedDamagedFile ? { preservedDamagedFile } : {}), state: buildSlotOverview() }
  })

  ipcMain.handle('app:showSlotFile', () => {
    const status = registry.inspectSlotFile(registry.getActiveSlotId())
    // A missing file has nothing to select, so open its folder instead.
    if (fs.existsSync(status.filePath)) shell.showItemInFolder(status.filePath)
    else void shell.openPath(path.dirname(status.filePath))
  })

  ipcMain.handle('diagnostics:export', async (_ev, rendererState: unknown) => {
    const chs = currentLocale === 'chs'
    const generatedAt = new Date()
    // Capture first: the native dialogs below do not cover the page, but the user may move the window.
    let screenshot: Buffer | null = null
    try { screenshot = mainWindow ? (await mainWindow.webContents.capturePage()).toPNG() : null } catch (error) { diagnostic('diagnostics_screenshot_failed', { message: String(error) }) }
    const confirm = await dialog.showMessageBox(mainWindow ?? undefined!, {
      type: 'info',
      title: chs ? '导出诊断包' : 'Export diagnostic bundle',
      message: chs ? '导出一个 zip，反馈 bug 时附上它' : 'Export a zip to attach to your bug report',
      detail: chs
        ? '包含：版本与系统信息、运行日志、最近一次扫描统计、当前界面设置与角色 Buff 记忆、GIAO 窗口截图。\nWindows 用户名、用户目录路径、抓包账号标识与 UID 字段会被移除，不含游戏截图。'
        : 'Includes: versions and system info, runtime logs, last scan statistics, UI settings and per-character buff memory, a screenshot of the GIAO window.\nYour Windows user name, home-folder paths, capture account key and UID fields are removed. No game screenshots.',
      checkboxLabel: chs ? '附带当前存档（圣遗物、角色、武器、队伍配置；复现伤害或优化问题需要）' : 'Include the active save (artifacts, characters, weapons, teams; needed to reproduce damage or optimizer issues)',
      checkboxChecked: true,
      buttons: chs ? ['导出…', '取消'] : ['Export…', 'Cancel'],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
    })
    if (confirm.response !== 0) return null
    const res = await dialog.showSaveDialog(mainWindow ?? undefined!, {
      title: chs ? '保存诊断包' : 'Save diagnostic bundle',
      defaultPath: path.join(app.getPath('desktop'), diagnosticFileName(app.getVersion(), generatedAt)),
      filters: [{ name: 'ZIP', extensions: ['zip'] }],
    })
    if (res.canceled || !res.filePath) return null

    let save: { good: unknown } | { error: string } | null = null
    if (confirm.checkboxChecked) {
      try { save = { good: exportActiveGOODSafely() } } catch (error) { save = { error: error instanceof Error ? error.message : String(error) } }
    }
    const activeSlotId = registry.getActiveSlotId()
    const betaPack = getRegisteredBetaPack()
    const scanDiagFile = [
      path.join(process.resourcesPath ?? '', 'scanner', 'last_scan_diag.json'),
      path.join(getRepoRoot(), 'scanner', 'last_scan_diag.json'),
    ].find((f) => fs.existsSync(f))
    const win = mainWindow
    const entries = buildDiagnosticEntries({
      generatedAt,
      system: {
        appVersion: app.getVersion(),
        isPackaged: app.isPackaged,
        goVersion: getGameNames().goVersion,
        betaPack: betaPack ? { packVersion: betaPack.manifest.packVersion, gameBetaVersion: betaPack.manifest.gameBetaVersion } : null,
        betaWarning: betaWarning ?? null,
        electron: process.versions.electron,
        chrome: process.versions.chrome,
        node: process.versions.node,
        os: { platform: process.platform, release: os.release(), version: os.version(), arch: os.arch() },
        cpu: { model: os.cpus()[0]?.model ?? 'unknown', count: os.cpus().length },
        memoryGB: Math.round((os.totalmem() / 1024 ** 3) * 10) / 10,
        systemLocale: app.getLocale(),
        uiLocale: currentLocale,
        scannerPreElevated: process.env.GIAO_SCANNER_ELEVATED === '1',
        displays: screen.getAllDisplays().map((d) => ({ bounds: d.bounds, workArea: d.workArea, scaleFactor: d.scaleFactor, rotation: d.rotation, primary: d.id === screen.getPrimaryDisplay().id })),
        window: win ? { bounds: win.getBounds(), maximized: win.isMaximized(), zoomFactor: win.webContents.getZoomFactor() } : null,
        dataDir: registry.rootDir,
        activeSlotId,
        slots: registry.listSlots().map((s) => ({ id: s.id, artifactCount: s.artifactCount, characterCount: s.characterCount, active: s.id === activeSlotId })),
        activeSlotFile: registry.inspectSlotFile(activeSlotId).kind,
        uptimeSec: Math.round(process.uptime()),
      },
      renderer: rendererState,
      logs: [
        { name: 'runtime.log', text: readTail(path.join(diagnosticDirectory, 'runtime.log'), 2 * 1024 * 1024) },
        { name: 'runtime.previous.log', text: readTail(path.join(diagnosticDirectory, 'runtime.previous.log'), 1024 * 1024) },
      ],
      crashDumps: listCrashDumps(path.join(diagnosticDirectory, 'crash-dumps')),
      scanDiag: scanDiagFile ? readTail(scanDiagFile, 4 * 1024 * 1024) : null,
      save,
      screenshot,
      redaction: { homeDir: os.homedir(), userName: os.userInfo().username },
    })
    const zip = createZip(entries)
    fs.writeFileSync(res.filePath, zip)
    diagnostic('diagnostics_exported', { bytes: zip.length, includedSave: Boolean(save && 'good' in save) })
    shell.showItemInFolder(res.filePath)
    return { filePath: res.filePath, bytes: zip.length, includedSave: Boolean(save && 'good' in save) }
  })

  registerInventoryWrite('db:clearBeta', (_ev, expectedSlotId: string) => {
    const slotId = requireActiveSlot(expectedSlotId)
    registry.createSnapshot(slotId, 'pre_clear_beta')
    registry.cleanupBetaResidueIfNoPack(null, slotId)
    return buildSlotOverview()
  })

  ipcMain.handle('teams:list', () => buildSlotOverview().teams)
  ipcMain.handle(
    'teams:save',
    (_ev, preset: Omit<SavedTeamPreset, 'id' | 'updatedAt'> & { id?: string }, expectedSlotId?: string) =>
      { registry.saveTeam(preset, requireActiveSlot(expectedSlotId)); return buildSlotOverview().teams }
  )
  ipcMain.handle('teams:delete', (_ev, teamId: string) => { registry.deleteTeam(teamId); return buildSlotOverview().teams })

  ipcMain.handle('builds:list', () => buildSlotOverview().builds)
  ipcMain.handle(
    'builds:save',
    (_ev, build: Omit<SavedCharacterBuild, 'id' | 'updatedAt'> & { id?: string }) =>
      { registry.saveBuild(build); return buildSlotOverview().builds }
  )
  ipcMain.handle('builds:delete', (_ev, buildId: string) => { registry.deleteBuild(buildId); return buildSlotOverview().builds })

  registerInventoryWrite('art:upsert', (_ev, artifact: IArtifact, existingId?: string, expectedSlotId?: string) => {
    const { slotId, db, storage } = registry.openSlot(requireActiveSlot(expectedSlotId))
    if (isBetaArtifactSetKey(artifact.setKey) || existingId?.startsWith('beta_art_')) {
      const id =
        existingId && existingId.startsWith('beta_art_')
          ? existingId
          : `beta_art_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
      registry.upsertBetaArtifact(slotId, { ...artifact, id } as unknown as ICachedArtifact)
      return { id, state: buildSlotOverview() }
    }
    const loc = artifact.location ?? ''
    const isBetaLoc = Boolean(loc && isBetaCharacterKey(loc))
    const sanitized: IArtifact = isBetaLoc ? { ...artifact, location: '' } : artifact
    let id = existingId
    if (id && db.arts.get(id)) {
      db.arts.set(id, sanitized)
    } else {
      id = db.arts.new(sanitized)
    }
    registry.saveSlot(slotId, db, storage)
    if (id) {
      registry.setLiveArtBetaLocation(slotId, id, isBetaLoc ? loc : '')
    }
    return { id, state: buildSlotOverview() }
  })

  registerInventoryWrite('art:delete', (_ev, ids: string[], expectedSlotId?: string) => {
    const { slotId, db, storage } = registry.openSlot(requireActiveSlot(expectedSlotId))
    if (ids.length > 0) {
      registry.createSnapshot(slotId, `pre_delete_${ids.length}`)
      let changedLive = false
      for (const id of ids) {
        if (id.startsWith('beta_art_')) {
          registry.deleteBetaArtifact(slotId, id)
        } else {
          db.arts.remove(id)
          registry.setLiveArtBetaLocation(slotId, id, '')
          changedLive = true
        }
      }
      if (changedLive) registry.saveSlot(slotId, db, storage)
    }
    return buildSlotOverview()
  })

  registerInventoryWrite(
    'art:batchUpdate',
    (_ev, ids: string[], patch: { lock?: boolean; astralMark?: boolean; location?: string }, expectedSlotId?: string) => {
      const { slotId, db, storage } = registry.openSlot(requireActiveSlot(expectedSlotId))
      const betaOv = registry.getSlotBetaOverlay(slotId)
      let changedLive = false
      for (const id of ids) {
        if (id.startsWith('beta_art_')) {
          const existingBeta = betaOv.artifacts.find((a) => a.id === id)
          if (existingBeta) {
            registry.upsertBetaArtifact(slotId, {
              ...existingBeta,
              ...(patch.lock !== undefined ? { lock: patch.lock } : {}),
              ...(patch.astralMark !== undefined ? { astralMark: patch.astralMark } : {}),
              ...(patch.location !== undefined ? { location: patch.location as IArtifact['location'] } : {}),
            })
          }
          continue
        }
        const existing = db.arts.get(id)
        if (!existing) continue
        const isBetaLoc = patch.location !== undefined && isBetaCharacterKey(patch.location)
        db.arts.set(id, {
          ...existing,
          ...(patch.lock !== undefined ? { lock: patch.lock } : {}),
          ...(patch.astralMark !== undefined ? { astralMark: patch.astralMark } : {}),
          ...(patch.location !== undefined && !isBetaLoc ? { location: patch.location as IArtifact['location'] } : {}),
          ...(isBetaLoc ? { location: '' } : {}),
        })
        if (patch.location !== undefined) {
          registry.setLiveArtBetaLocation(slotId, id, isBetaLoc ? patch.location! : '')
        }
        changedLive = true
      }
      if (changedLive) registry.saveSlot(slotId, db, storage)
      return buildSlotOverview()
    }
  )

  registerInventoryWrite(
    'art:applyBuild',
    (
      _ev,
      charKey: CharacterKey,
      artifactIds: Record<ArtifactSlotKey, string>,
      weaponId?: string,
      expectedSlotId?: string
    ) => {
      const slotId = requireActiveSlot(expectedSlotId)
      const available = buildSlotOverview().artifacts
      for (const slot of allArtifactSlotKeys) {
        const id = artifactIds[slot]
        if (id && !available.some((a) => a.id === id && a.slotKey === slot)) throw new Error('配装引用的圣遗物已变化，请重新计算。')
      }
      const snapshot = registry.createSnapshot(slotId, `pre_equip_${charKey}`)
      const { db, storage } = registry.openSlot(slotId)
      const isBetaChar = isBetaCharacterKey(charKey)
      const locKey = (isBetaChar ? charKey : charKeyToLocCharKey(charKey)) as IArtifact['location']

      if (isBetaChar) {
        const ov = registry.getSlotBetaOverlay(slotId)
        if (!ov.characters.some((c) => c.key === charKey)) {
          registry.upsertBetaCharacter(slotId, {
            key: charKey,
            level: 90,
            ascension: 6,
            constellation: 0,
            talent: { auto: 9, skill: 9, burst: 9 },
          } as unknown as ICachedCharacter)
        }
      } else if (!db.chars.get(charKey)) {
        db.chars.set(charKey, {
          key: charKey,
          level: 90,
          ascension: 6,
          constellation: 0,
          talent: { auto: 9, skill: 9, burst: 9 },
        })
      }

      const ov = registry.getSlotBetaOverlay(slotId)
      for (const slotKey of allArtifactSlotKeys) {
        const artId = artifactIds[slotKey]
        if (!artId) continue

        // Clear any previously equipped artifact of the same slotKey on locKey (both live & beta)
        for (const oldLive of db.arts.values) {
          if (oldLive.slotKey !== slotKey || oldLive.id === artId) continue
          if (oldLive.location === locKey) {
            db.arts.set(oldLive.id, { ...oldLive, location: '' })
          }
          if (ov.liveArtLocations[oldLive.id] === locKey) {
            registry.setLiveArtBetaLocation(slotId, oldLive.id, '')
          }
        }
        for (const oldBeta of ov.artifacts) {
          if (oldBeta.slotKey !== slotKey || oldBeta.id === artId) continue
          if (oldBeta.location === locKey) {
            registry.upsertBetaArtifact(slotId, { ...oldBeta, location: '' })
          }
        }

        if (artId.startsWith('beta_art_')) {
          const betaArt = ov.artifacts.find((a) => a.id === artId)
          if (betaArt) registry.upsertBetaArtifact(slotId, { ...betaArt, location: locKey })
          continue
        }
        const existing = db.arts.get(artId)
        if (!existing) continue
        if (isBetaChar) {
          db.arts.set(artId, { ...existing, location: '' })
          registry.setLiveArtBetaLocation(slotId, artId, locKey)
        } else {
          db.arts.set(artId, { ...existing, location: locKey })
          registry.setLiveArtBetaLocation(slotId, artId, '')
        }
      }

      if (weaponId) {
        clearCharacterWeapons(slotId, db, locKey, weaponId)
        if (weaponId.startsWith('beta_wep_')) {
          const betaWep = ov.weapons.find((w) => w.id === weaponId)
          if (betaWep) registry.upsertBetaWeapon(slotId, { ...betaWep, location: locKey })
        } else {
          const wep = db.weapons.get(weaponId)
          if (wep) {
            db.weapons.set(weaponId, { ...wep, location: isBetaChar ? '' : locKey })
          }
        }
      }

      registry.saveSlot(slotId, db, storage)
      registry.syncCharacterTeams(slotId, charKey, { equipped: true })
      return { snapshot, state: buildSlotOverview() }
    }
  )

  registerInventoryWrite('char:upsert', (_ev, character: ICharacter, expectedSlotId?: string) => {
    const { slotId, db, storage } = registry.openSlot(requireActiveSlot(expectedSlotId))
    if (isBetaCharacterKey(character.key)) {
      registry.upsertBetaCharacter(slotId, character as unknown as ICachedCharacter)
      registry.syncCharacterTeams(slotId, character.key, { profile: character })
      return buildSlotOverview()
    }
    db.chars.set(character.key, character)
    registry.saveSlot(slotId, db, storage)
    registry.syncCharacterTeams(slotId, character.key, { profile: character })
    return buildSlotOverview()
  })

  registerInventoryWrite('wep:upsert', (_ev, weapon: IWeapon, existingId?: string, expectedSlotId?: string) => {
    const { slotId, db, storage } = registry.openSlot(requireActiveSlot(expectedSlotId))
    if (isBetaWeaponKey(weapon.key) || existingId?.startsWith('beta_wep_')) {
      const id =
        existingId && existingId.startsWith('beta_wep_')
          ? existingId
          : `beta_wep_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
      if (weapon.location) {
        clearCharacterWeapons(slotId, db, weapon.location, id)
        registry.saveSlot(slotId, db, storage)
      }
      registry.upsertBetaWeapon(slotId, { ...weapon, id } as unknown as ICachedWeapon)
      return buildSlotOverview()
    }
    let savedId = existingId
    if (existingId && db.weapons.get(existingId)) {
      db.weapons.set(existingId, weapon)
    } else {
      savedId = db.weapons.new(weapon)
    }
    if (weapon.location) {
      clearCharacterWeapons(slotId, db, weapon.location, savedId)
    }
    registry.saveSlot(slotId, db, storage)
    return buildSlotOverview()
  })

  registerInventoryWrite('wep:delete', (_ev, id: string, expectedSlotId?: string) => {
    const { slotId, db, storage } = registry.openSlot(requireActiveSlot(expectedSlotId))
    if (id.startsWith('beta_wep_')) {
      const ov = registry.getSlotBetaOverlay(slotId)
      ov.weapons = ov.weapons.filter((w) => w.id !== id)
      registry.saveSlotBetaOverlay(slotId, ov)
      return buildSlotOverview()
    }
    if (db.weapons.get(id)) {
      db.weapons.remove(id)
      registry.saveSlot(slotId, db, storage)
    }
    return buildSlotOverview()
  })

  function parseGoodAndComputeDiff(rawJson: string, filePath?: string, origin = diffOrigins.capture()): ParsedGoodWithDiff {
    diffOrigins.assert(origin)
    assertActiveSlotReadable()
    let parsed: unknown
    try {
      parsed = JSON.parse(rawJson)
    } catch (e) {
      throw new Error(`JSON 解析失败: ${e instanceof Error ? e.message : String(e)}`)
    }
    const validation = validateIncomingGOOD(parsed)
    if (!validation.valid || !validation.data) {
      const detail = validation.errors.slice(0, 3).map((e) => `${e.path}: ${e.message}`).join('; ')
      throw new Error(`不是合法的 GOOD 格式文件: ${detail}`)
    }
    const { db } = registry.openSlot()
    const diff = diffOrigins.bind(computeArtifactDiff(db.arts.values, validation.data.artifacts ?? []), origin, diffDomainsForImport(validation.data))
    diff.incomingArtifactIds = ((parsed as { artifacts?: Array<{ id?: unknown }> }).artifacts ?? []).map(a => typeof a.id === 'string' ? a.id : null)
    const giao = extractGiaoGoodExtension(parsed)
    return {
      sourceName: validation.data.source || 'GOOD JSON',
      filePath,
      good: validation.data,
      diff,
      ...(giao ? { giao } : {}),
    }
  }

  function formatCaptureSourceName(bundle: CaptureBundle, minLevel?: number): string {
    const parts = [`抓包导入 · 账号 ${bundle.accountKey.slice(0, 10)}`]
    if (minLevel && minLevel > 0) parts.push(`最低 +${minLevel}`)
    if (bundle.ignoredCharacterKeys?.length) {
      parts.push(`已忽略展示角色 ${bundle.ignoredCharacterKeys.join('、')}`)
    }
    return parts.join(' · ')
  }

  ipcMain.handle('capture:status',()=>({available:capture.available(),running:capture.running}))
  ipcMain.handle('capture:stop',()=>capture.stop())
  ipcMain.handle('capture:start',async()=>{
    assertNoActiveScan()
    assertActiveSlotReadable()
    const origin=diffOrigins.capture(['artifacts', 'characters', 'weapons'])
    pendingCapture=null
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.show()
      mainWindow.focus()
    }
    const raw=await capture.run(event=>mainWindow?.webContents.send('capture:progress',event))
    diffOrigins.assert(origin)
    let bundle:CaptureBundle
    try { bundle=parseCaptureBundle(raw) }
    catch(error){diagnostic('capture_parse_failed',{message:String(error)});throw error}
    const {db,storage}=registry.openSlot()
    const diff=diffOrigins.bind(computeCaptureDiff(db.arts.values,storage,bundle),origin)
    const id=randomUUID();diff.captureSessionId=id
    pendingCapture={id,bundle,original:bundle,origin}
    return {sourceName:formatCaptureSourceName(bundle),good:bundle.good,diff}
  })

  ipcMain.handle('capture:filter',(_event,id:string,minLevel:number)=>{
    const pending=pendingCapture;
    if(!pending || pending.id!==id)throw new Error('抓包预览已过期，请重新采集');
    diffOrigins.assert(pending.origin);
    assertActiveSlotReadable();
    const {db,storage}=registry.openSlot();
    const filtered=computeFilteredCaptureDiff(db.arts.values,storage,pending.original,minLevel);
    const bundle=filtered.bundle;
    const diff=diffOrigins.bind(filtered.diff,pending.origin);
    const nextId=randomUUID();diff.captureSessionId=nextId;
    pendingCapture={...pending,id:nextId,bundle};
    return {sourceName:formatCaptureSourceName(bundle,minLevel),good:bundle.good,diff};
  })

  ipcMain.handle('good:pickFile'  , async () => {
    const origin = diffOrigins.capture()
    const res = await dialog.showOpenDialog(mainWindow ?? undefined!, {
      title: currentLocale === 'chs' ? '选择 GOOD v1/v2/v3 圣遗物 JSON 文件' : 'Select GOOD v1/v2/v3 Artifact JSON File',
      properties: ['openFile'],
      filters: [{ name: 'GOOD JSON', extensions: ['json'] }],
    })
    if (res.canceled || res.filePaths.length === 0) return null
    const filePath = res.filePaths[0]!
    const raw = fs.readFileSync(filePath, 'utf-8')
    return parseGoodAndComputeDiff(raw, filePath, origin)
  })

  ipcMain.handle('good:parseText', (_ev, rawJson: string) => parseGoodAndComputeDiff(rawJson))

  ipcMain.handle(
    'good:computeDiff',
    (
      _ev,
      artifacts: IArtifact[],
      scanMetaByIndex?: Record<number, ArtifactDiffItem['scanMeta']>
    ) => {
      assertActiveSlotReadable()
      const { db } = registry.openSlot()
      return diffOrigins.bind(computeArtifactDiff(db.arts.values, artifacts, scanMetaByIndex), diffOrigins.capture())
    }
  )

  ipcMain.handle(
    'good:applyDiff',
    (
      _ev,
      diff: ArtifactDiffSummary,
      options: ApplyDiffOptions,
      extraGood?: { characters?: ICharacter[]; weapons?: IWeapon[]; teams?: SavedTeamPreset[]; builds?: SavedCharacterBuild[] }
    ) => {
      const domains = diff.captureSessionId ? ['artifacts', 'characters', 'weapons'] as const : diffDomainsForImport(extraGood ?? {})
      diffOrigins.assert(diff, domains)
      assertActiveSlotReadable()
      const slotId = registry.getActiveSlotId()
      const snapshot = registry.createSnapshot(slotId, 'pre_diff_merge')
      const { db, storage } = registry.openSlot(slotId)
      const captured=diff.captureSessionId?pendingCapture:null
      if(diff.captureSessionId&&captured?.id!==diff.captureSessionId)throw new Error('抓包预览已过期，请重新采集')
      diffOrigins.consume(diff, domains)
      const importedIds = new Map<string, string>()
      const result = captured
        ? applyCaptureMerge(db,storage,diff,options,captured.bundle)
        : applyArtifactDiff(db, diff, options, (index, id) => {
          const sourceId = diff.incomingArtifactIds?.[index]
          if (sourceId) importedIds.set(sourceId, id)
        })

      if (!captured && extraGood?.characters?.length) {
        for (const ch of extraGood.characters) {
          db.chars.set(ch.key, ch)
        }
      }
      if (!captured && extraGood?.weapons?.length) {
        mergeIncomingWeapons(db, extraGood.weapons)
      }

      registry.saveSlot(slotId, db, storage)
      if (!captured && extraGood?.teams?.length) {
        const existingTeamIds = new Set(registry.listTeams(slotId).map((t) => t.id))
        for (const team of extraGood.teams) {
          if (!existingTeamIds.has(team.id)) {
            registry.saveTeam(team, slotId)
          }
        }
      }
      if (!captured && extraGood?.builds?.length) {
        const existingBuildIds = new Set(registry.listBuilds(slotId).map((b) => b.id))
        for (const build of extraGood.builds) {
          if (!existingBuildIds.has(build.id)) {
            registry.saveBuild({ ...build, artifactIds: Object.fromEntries(Object.entries(build.artifactIds ?? {}).map(
              ([slot, id]) => [slot, importedIds.get(id) ?? '']
            )) as SavedCharacterBuild['artifactIds'] }, slotId)
          }
        }
      }
      if(captured){
        for(const character of captured.bundle.good.characters??[])registry.syncCharacterTeams(slotId,character.key,{profile:character,equipped:true})
        pendingCapture=null
      }
      return { snapshot, result, state: buildSlotOverview() }
    }
  )

  ipcMain.handle('good:importNewSlot', async () => {
    assertNoActiveScan()
    const res = await dialog.showOpenDialog(mainWindow ?? undefined!, {
      title: currentLocale === 'chs' ? '选择 GOOD v3 JSON 文件导入为独立新存档' : 'Select GOOD v3 JSON File to Import as New Slot',
      properties: ['openFile'],
      filters: [{ name: 'GOOD JSON', extensions: ['json'] }],
    })
    if (res.canceled || res.filePaths.length === 0) return null
    const filePath = res.filePaths[0]!
    let parsed: unknown
    try {
      parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'))
    } catch (e) {
      throw new Error(`JSON 解析失败: ${e instanceof Error ? e.message : String(e)}`)
    }
    const baseName = path.basename(filePath, path.extname(filePath))
    const imported = registry.importGOODIntoNewSlot(parsed, baseName)
    handOverOfficialContent([imported.slot.id])
    pendingCapture = null
    diffOrigins.invalidate()
    return {
      ...imported,
      state: buildSlotOverview(),
    }
  })

  ipcMain.handle('good:exportFile', async () => {
    const good = exportActiveGOODSafely()
    const res = await dialog.showSaveDialog(mainWindow ?? undefined!, {
      title: currentLocale === 'chs' ? '导出 GOOD v3 JSON' : 'Export GOOD v3 JSON',
      defaultPath: `GIAO_GOOD_v3_${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'GOOD JSON', extensions: ['json'] }],
    })
    if (res.canceled || !res.filePath) return null
    fs.writeFileSync(res.filePath, JSON.stringify(good, null, 2), 'utf-8')
    return {
      filePath: res.filePath,
      artifactCount: good.artifacts?.length ?? 0,
      weaponCount: good.weapons?.length ?? 0,
      teamCount: good.giao?.teams?.length ?? 0,
    }
  })

  ipcMain.handle('good:copyClipboard', () => {
    const good = exportActiveGOODSafely()
    const text = JSON.stringify(good)
    clipboard.writeText(text)
    return {
      bytes: Buffer.byteLength(text, 'utf-8'),
      artifactCount: good.artifacts?.length ?? 0,
      weaponCount: good.weapons?.length ?? 0,
      teamCount: good.giao?.teams?.length ?? 0,
    }
  })

  ipcMain.handle('opt:listFormulas', (_ev, charKey: CharacterKey) =>
    listCharacterFormulas(charKey)
  )

  ipcMain.handle('opt:listConditionals', (_ev, sheets: string[]) =>
    listSheetConditionals(sheets)
  )

  const liveEvaluator=new LiveEvaluationManager(path.join(__dirname,'evaluationProcess.cjs'),()=>loadedBetaPackPath,diagnostic)
  app.once('before-quit',()=>liveEvaluator.dispose())
  ipcMain.handle('opt:evaluateLive', (_ev, request: LiveTeamSnapshotRequest) => {
    const lane=request.evaluationLane??(request.probeConditionals?.length?'preview':'base')
    if(lane==='base')liveEvaluator.cancel('preview')
    return liveEvaluator.run(lane,'live',request)
  })

  ipcMain.handle('opt:evaluateFullDamageSheet', (_ev, request: FullDamageSheetRequest) =>
    liveEvaluator.run('sheet','sheet',request)
  )

  ipcMain.handle('opt:inspectFormula', (_ev, request: InspectFormulaRequest) =>
    inspectFormulaDebug(request)
  )

  const investmentJob = new InvestmentJob(path.join(__dirname, 'investmentProcess.cjs'), () => loadedBetaPackPath)
  app.once('before-quit', () => investmentJob.dispose())
  ipcMain.handle('opt:investmentCancel', () => investmentJob.cancel())
  ipcMain.handle('opt:investment', async (ev, request: InvestmentRequest) => {
    const cancel = () => investmentJob.cancel()
    ev.sender.once('destroyed', cancel)
    let completed = 0
    try {
      return await investmentJob.run(request, response => {
        completed = response.completed ?? response.rows.length
        if (!ev.sender.isDestroyed()) ev.sender.send('opt:investmentProgress', response)
      })
    } catch (error) {
      diagnostic('investment_failed', { budget: request.budget, completed, message: error instanceof Error ? error.message : String(error) })
      throw error
    } finally { ev.sender.removeListener('destroyed', cancel) }
  })

  const extremePanelJob = new ExtremePanelJob(path.join(__dirname, 'extremePanelProcess.cjs'), () => loadedBetaPackPath)
  app.once('before-quit', () => extremePanelJob.dispose())
  ipcMain.handle('opt:cancelExtremePanel', () => extremePanelJob.cancel())
  ipcMain.handle('opt:simulateExtremePanel', async (ev, request: ExtremePanelRequest) => {
    const cancel = () => extremePanelJob.cancel()
    ev.sender.once('destroyed', cancel)
    try {
      return await extremePanelJob.run(request, progress => {
        if (!ev.sender.isDestroyed()) ev.sender.send('opt:extremePanelProgress', progress)
      })
    } finally { ev.sender.removeListener('destroyed', cancel) }
  })

  let stopMainStats:(()=>void)|null=null
  ipcMain.handle('opt:cancelMainStats',()=>{stopMainStats?.()})
  ipcMain.handle('opt:compareMainStats',(ev,request:MainStatCompareRequest)=>{
    stopMainStats?.()
    return new Promise((resolve,reject)=>{
      const cancelSab=new SharedArrayBuffer(4)
      const worker=new CompareWorker(path.join(__dirname,'optimizerWorker.cjs'),{workerData:{mode:'mainStats',request,betaPackPath:loadedBetaPackPath,cancelSab},resourceLimits:{maxOldGenerationSizeMb:512}})
      let settled=false
      const finish=(error?:Error,response?:unknown)=>{
        if(settled)return
        settled=true;clearTimeout(timer);void worker.terminate()
        ev.sender.removeListener('destroyed',cancel)
        if(stopMainStats===cancel)stopMainStats=null
        error?reject(error):resolve(response)
      }
      const cancel=()=>{Atomics.store(new Int32Array(cancelSab),0,1);finish(new Error('主词条对比已取消'))}
      const timer=setTimeout(()=>finish(new Error('主词条配平超时，已停止本次计算')),180000)
      stopMainStats=cancel
      ev.sender.once('destroyed',cancel)
      worker.on('message',msg=>{
        if(settled)return
        if(msg.type==='mainStats_progress'){if(!ev.sender.isDestroyed())ev.sender.send('opt:mainStatsProgress',{done:msg.done,total:msg.total});return}
        if(msg.type==='mainStats_done')finish(undefined,msg.response)
        else finish(new Error(msg.message??'主词条配平失败'))
      })
      worker.once('error',error=>finish(error))
      worker.once('exit',()=>{if(!settled)finish(new Error('主词条配平线程已结束'))})
    })
  })

  let stopWeaponCompare: (()=>void) | null = null
  ipcMain.handle('opt:compareWeapons', (_ev, request:WeaponCompareRequest) => {
    stopWeaponCompare?.()
    return new Promise((resolve,reject)=>{
      const worker=new CompareWorker(path.join(__dirname,'optimizerWorker.cjs'),{workerData:{mode:'compareWeapons',request,betaPackPath:loadedBetaPackPath}})
      let settled=false
      const finish=(error?:Error,response?:unknown)=>{
        if(settled)return
        settled=true;clearTimeout(timer);void worker.terminate()
        if(stopWeaponCompare===cancel)stopWeaponCompare=null
        error?reject(error):resolve(response)
      }
      const cancel=()=>finish(new Error('已取消上一轮武器对比'))
      const timer=setTimeout(()=>finish(new Error('武器对比超时，请减少候选数量')),90000)
      stopWeaponCompare=cancel
      worker.once('message',msg=>msg.type==='weapons_done'?finish(undefined,msg.response):finish(new Error(msg.message??'武器对比失败')))
      worker.once('error',error=>finish(error))
      worker.once('exit',()=>{if(!settled)finish(new Error('武器对比线程已结束'))})
    })
  })

  ipcMain.handle('opt:compareSetSwaps', (_ev, request: SetSwapCompareRequest) =>
    compareArtifactSetSwaps(request)
  )

  optJobManager = new OptimizerJobManager({
    reuseEngineWorker: true,
    workerPath: path.join(__dirname, 'optimizerWorker.cjs'),
    searchWorkerPath: path.join(__dirname, 'optimizerSearchWorker.cjs'),
    getBetaPackPath: () => loadedBetaPackPath,
    onProgress: (progress) => {
      mainWindow?.webContents.send('opt:progress', progress)
    },
  })

  app.once('before-quit', () => optJobManager?.dispose())
  ipcMain.handle('opt:run', (_ev, request: OptimizeArtifactsRequest) =>
    optJobManager!.run(request)
  )

  ipcMain.handle('opt:cancel', () => {
    optJobManager?.cancelCurrent('user_cancel')
  })

  // Scanner Sidecar IPC
  ipcMain.handle('scanner:status', async () => {
    const base = sidecar.getStatus(false)
    if (!base.available) return base
    const priv = await sidecar.checkPrivileges()
    return sidecar.getStatus(priv.isAdmin)
  })

  ipcMain.handle('scanner:listWindows', () => sidecar.listWindows())

  const ensureScannerAccess = async (hwnd: number) => {
    const selected = (await sidecar.listWindows()).find(w => w.hwnd === hwnd)
    if (selected?.isElevated && !(await sidecar.checkPrivileges()).isAdmin) {
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized()) mainWindow.restore()
        mainWindow.show()
        mainWindow.focus()
      }
      await sidecar.ensureElevatedReady()
    }
  }

  ipcMain.handle(
    'scanner:previewCalibration',
    async (_ev, hwnd: number, language: 'auto' | 'chs' | 'en', requireForeground = true) => {
      if (requireForeground) await ensureScannerAccess(hwnd)
      const minimized = requireForeground ? await minimizeMainWindowForGame() : false
      try {
        return await sidecar.previewCalibration(hwnd, language, requireForeground)
      } finally {
        if (minimized) {
          restoreMainWindow()
        }
      }
    }
  )

  ipcMain.handle('scanner:start', async (_ev, config: ScannerStartConfig) => {
    if (capture?.running) throw new Error('请先停止抓包导入再开始扫描'); if (scanOrigin) throw new Error('已有扫描任务正在运行或收尾，请稍候。')
    assertActiveSlotReadable()
    scanOrigin = diffOrigins.capture()
    try { await ensureScannerAccess(config.hwnd) } catch(error) { scanOrigin=null;throw error }
    let minimized = false
    try { minimized = await minimizeMainWindowForGame() } catch(error) { scanOrigin=null;throw error }
    activeScanMode = config.mode
    lastHudCount = 0
    liveScanActive = true
    registerScanEmergencyShortcuts()
    hudController.show(
      {
        mode: config.mode,
        scannedCount: 0,
        message:
          currentLocale === 'chs'
            ? '正在将《原神》置顶并启动扫描...'
            : 'Focusing Genshin Impact and starting scan...',
        locale: currentLocale,
      },
      () => {
        void triggerEmergencyStop('user_stop')
      }
    )
    try {
      const res = await sidecar.startScan(config)
      if (!res.started) {
        scanOrigin = null
        liveScanActive = false
        unregisterScanEmergencyShortcuts()
        hudController.hide()
        if (minimized) restoreMainWindow()
      }
      return res
    } catch (err) {
      scanOrigin = null
      liveScanActive = false
      unregisterScanEmergencyShortcuts()
      hudController.hide()
      if (minimized) restoreMainWindow()
      throw err
    }
  })

  ipcMain.handle(
    'scanner:pickAndScanVideo',
    async (
      _ev,
      language: 'auto' | 'chs' | 'en' = 'auto',
      seekFps = 18,
      options?: { minRarity?: number; minLevel?: number }
    ) => {
      const origin = diffOrigins.capture()
      const res = await dialog.showOpenDialog(mainWindow ?? undefined!, {
        title:
          currentLocale === 'chs'
            ? '选择原神圣遗物录屏视频（支持 MP4 / MKV / MOV，中英文均支持）'
            : 'Select Genshin Artifact Video Recording (MP4 / MKV / MOV · CHS & EN)',
        properties: ['openFile'],
        filters: [{ name: 'Video Files', extensions: ['mp4', 'mkv', 'mov', 'avi', 'webm'] }],
      })
      if (res.canceled || res.filePaths.length === 0) return null
      const filePath = res.filePaths[0]!
      diffOrigins.assert(origin)
      if (capture?.running) throw new Error('请先停止抓包导入再开始扫描'); if (scanOrigin) throw new Error('已有扫描任务正在运行或收尾，请稍候。')
      scanOrigin = origin
      let started: {started:boolean}
      try { started = await sidecar.startVideoScan(
        filePath,
        language,
        seekFps,
        options?.minRarity ?? 1,
        options?.minLevel ?? 0
      ) } catch(error) { scanOrigin = null; throw error }
      if (!started.started) scanOrigin = null
      return { ...started, filePath }
    }
  )

  ipcMain.handle('scanner:stop', async () => {
    await triggerEmergencyStop('user_stop')
    return { stopped: true }
  })

  ipcMain.handle('scanner:scanImageFiles', async (_ev, language: 'auto' | 'chs' | 'en' = 'auto') => {
    assertActiveSlotReadable()
    const origin = diffOrigins.capture()
    const res = await dialog.showOpenDialog(mainWindow ?? undefined!, {
      title:
        currentLocale === 'chs'
          ? '选择原神圣遗物截图（支持多选，中文或英文界面）'
          : 'Select Genshin Artifact Screenshots (Multi-select · CHS & EN)',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'bmp', 'webp'] }],
    })
    if (res.canceled || res.filePaths.length === 0) return null
    const scanned = await sidecar.scanImages(res.filePaths, language)
    const { db } = registry.openSlot()
    const diff = diffOrigins.bind(computeArtifactDiff(db.arts.values, scanned.artifacts, scanned.scanMetaByIndex), origin)
    return {
      artifacts: scanned.artifacts,
      scanMetaByIndex: scanned.scanMetaByIndex,
      diff,
    }
  })

  sidecar.on('scanner-event', (rawEvent: Record<string, unknown>) => {
    try {
    const evType = String(rawEvent.type ?? '')
    if (evType === 'progress' && liveScanActive) {
      const count = Number(rawEvent.scannedCount ?? 0)
      lastHudCount = count
      const lastArt = rawEvent.lastArtifact as IArtifact | undefined
      const lastMeta = rawEvent.lastMeta as ArtifactDiffItem['scanMeta'] | undefined
      const names = getGameNames()
      const artTitle = lastArt
        ? `${names.artifactSets[lastArt.setKey]?.[currentLocale] ?? lastArt.setKey} +${lastArt.level}`
        : undefined
      hudController.update({
        mode: activeScanMode,
        scannedCount: count,
        message: localizeHudProgressMessage(String(rawEvent.message ?? ''), currentLocale),
        artifactTitle: artTitle,
        thumbnailBase64: lastMeta?.thumbnailBase64,
        locale: currentLocale,
      })
    }

    if (evType === 'completed') {
      if (liveScanActive) {
        liveScanActive = false
        unregisterScanEmergencyShortcuts()
        hudController.hide()
        restoreMainWindow()
      }
      const artifacts = (rawEvent.artifacts as IArtifact[]) ?? []
      const scanMetaByIndex =
        (rawEvent.scanMetaByIndex as Record<number, ArtifactDiffItem['scanMeta']>) ?? {}
      const { db } = registry.openSlot()
      const origin = scanOrigin
      scanOrigin = null
      if (!origin) return
      let diff: ArtifactDiffSummary
      try { diff = diffOrigins.bind(computeArtifactDiff(db.arts.values, artifacts, scanMetaByIndex), origin) } catch(error) { sendScannerEvent({type:'error',message:String(error)}); return }
      const enriched: ScannerEvent = {
        type: 'completed',
        artifacts,
        scanMetaByIndex,
        diff,
        elapsedSec: Number(rawEvent.elapsedSec ?? 0),
        stopReason: rawEvent.stopReason ? String(rawEvent.stopReason) : undefined,
        stopLabel: rawEvent.stopLabel ? String(rawEvent.stopLabel) : undefined,
        interrupted: Boolean(rawEvent.interrupted),
        diagnostics: rawEvent.diagnostics as ScannerEvent extends { type: 'completed' }
          ? ScannerEvent['diagnostics']
          : undefined,
      }
      sendScannerEvent(enriched)
    } else if (evType === 'stopped' || evType === 'error') {
      scanOrigin = null
      if (liveScanActive) {
        liveScanActive = false
        unregisterScanEmergencyShortcuts()
        hudController.hide()
        restoreMainWindow()
      }
      sendScannerEvent(rawEvent as ScannerEvent)
    } else {
      sendScannerEvent(rawEvent as ScannerEvent)
    }
    } catch(error) {
      scanOrigin=null;liveScanActive=false;unregisterScanEmergencyShortcuts();hudController.hide();restoreMainWindow()
      diagnostic('scanner_result_failed',{message:String(error)})
      sendScannerEvent({type:'error',message:`扫描结果处理失败：${String(error)}`})
    }
  })
}

const primaryInstance = acquireSingleInstance(app,restoreMainWindow)

app.whenReady().then(() => {
  if (!primaryInstance) return
  diagnostic('app_start', { version: app.getVersion(), pid: process.pid })
  try {
    const dumps = path.join(diagnosticDirectory, 'crash-dumps')
    fs.mkdirSync(dumps, { recursive: true })
    app.setPath('crashDumps', dumps)
    crashReporter.start({ uploadToServer: false })
  } catch (error) { diagnostic('crash_reporter_start_failed', { message: String(error) }) }
  app.on('child-process-gone', (_event, details) => diagnostic('electron_child_exited', { ...details }))
  const dataDir = getDataDir()
  registry = new DatabaseRegistry(dataDir)
  loadExternalBetaPack()
  handOverOfficialContent(registry.listSlots().map((s) => s.id))
  protocol.handle('giao-beta', (request) => {
    const assetsDir = getRegisteredBetaAssetsDir()
    if (!assetsDir) return new Response('Not Found', { status: 404 })
    try {
      const parsed = new URL(request.url)
      const baseRoot = path.resolve(assetsDir)
      const relParts: string[] = []
      if (parsed.hostname && parsed.hostname !== 'assets') {
        relParts.push(parsed.hostname)
      }
      const cleanPath = decodeURIComponent(parsed.pathname).replace(/^\/+/, '')
      if (cleanPath) relParts.push(cleanPath)
      const rel = relParts.join('/')
      if (!rel) return new Response('Bad Request', { status: 400 })
      const target = path.resolve(baseRoot, rel)
      if (!target.startsWith(baseRoot + path.sep)) {
        return new Response('Forbidden', { status: 403 })
      }
      if (!fs.existsSync(target)) return new Response('Not Found', { status: 404 })
      return net.fetch(pathToFileURL(target).href)
    } catch {
      return new Response('Bad Request', { status: 400 })
    }
  })
  try {
    if (app.isPackaged || path.basename(process.execPath).toLowerCase() === 'giao.exe') {
      fs.writeFileSync(path.join(dataDir, 'last-install-dir.txt'), path.dirname(process.execPath), 'utf-8')
    }
  } catch {
    // ignore non-fatal install-dir hint write errors
  }
  const getMainWindowHwnd = (): number | undefined => {
    if (!mainWindow || mainWindow.isDestroyed()) return undefined
    try {
      return extractNativeHwnd(mainWindow.getNativeWindowHandle())
    } catch {
      return undefined
    }
  }
  capture = new CaptureSidecar(getRepoRoot(), process.resourcesPath, getMainWindowHwnd)
  sidecar = new ScannerSidecarManager(getRepoRoot(), process.resourcesPath, getMainWindowHwnd)
  hudController = new ScannerHudController()
  registerIpcHandlers()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('will-quit', () => {
  capture?.stop()
  unregisterScanEmergencyShortcuts()
  hudController?.hide()
  optJobManager?.cancelCurrent('app_will_quit')
})

app.on('window-all-closed', () => {
  capture?.stop()
  unregisterScanEmergencyShortcuts()
  hudController?.hide()
  sidecar?.dispose()
  optJobManager?.cancelCurrent('window_all_closed')
  if (process.platform !== 'darwin') app.quit()
})
