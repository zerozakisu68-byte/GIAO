import { contextBridge, ipcRenderer } from 'electron'
import type { Progress } from '@giao/go-bridge'
import type { GiaoApi, ScannerEvent } from './types'

window.addEventListener('error', event => ipcRenderer.send('app:rendererError', { message: event.message, stack: event.error?.stack }))
window.addEventListener('unhandledrejection', event => ipcRenderer.send('app:rendererError', { message: String(event.reason), stack: event.reason?.stack }))

const api: GiaoApi = {
  captureStatus:()=>ipcRenderer.invoke('capture:status'),
  startCapture:()=>ipcRenderer.invoke('capture:start'),
  filterCapture:(id,minLevel)=>ipcRenderer.invoke('capture:filter',id,minLevel),
  stopCapture:()=>ipcRenderer.invoke('capture:stop'),
  onCaptureProgress:cb=>{
    const listener=(_event:Electron.IpcRendererEvent,value:Parameters<typeof cb>[0])=>cb(value)
    ipcRenderer.on('capture:progress',listener)
    return ()=>ipcRenderer.removeListener('capture:progress',listener)
  },
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  setLocale: (locale) => ipcRenderer.send('app:setLocale', locale),
  setTitleBarZoom: (zoom) => ipcRenderer.send('app:setTitleBarZoom', zoom),
  getGameNames: () => ipcRenderer.invoke('app:gameNames'),
  getCondCatalog: () => ipcRenderer.invoke('opt:getCondCatalog'),

  getCurrentState: () => ipcRenderer.invoke('db:getState'),
  createSlot: (name) => ipcRenderer.invoke('db:createSlot', name),
  renameSlot: (slotId, name) => ipcRenderer.invoke('db:renameSlot', slotId, name),
  deleteSlot: (slotId) => ipcRenderer.invoke('db:deleteSlot', slotId),
  switchSlot: (slotId) => ipcRenderer.invoke('db:switchSlot', slotId),

  createSnapshot: (reason) => ipcRenderer.invoke('db:createSnapshot', reason),
  restoreSnapshot: (snapshotId) => ipcRenderer.invoke('db:restoreSnapshot', snapshotId),
  showSlotFile: () => ipcRenderer.invoke('app:showSlotFile'),
  exportDiagnostics: (rendererState) => ipcRenderer.invoke('diagnostics:export', rendererState),

  listTeams: () => ipcRenderer.invoke('teams:list'),
  saveTeam: (preset, expectedSlotId) => ipcRenderer.invoke('teams:save', preset, expectedSlotId),
  clearBetaData: (expectedSlotId) => ipcRenderer.invoke('db:clearBeta', expectedSlotId),
  deleteTeam: (teamId) => ipcRenderer.invoke('teams:delete', teamId),

  listBuilds: () => ipcRenderer.invoke('builds:list'),
  saveBuild: (build) => ipcRenderer.invoke('builds:save', build),
  deleteBuild: (buildId) => ipcRenderer.invoke('builds:delete', buildId),

  upsertArtifact: (artifact, existingId, expectedSlotId) =>
    ipcRenderer.invoke('art:upsert', artifact, existingId, expectedSlotId),
  deleteArtifacts: (ids, expectedSlotId) => ipcRenderer.invoke('art:delete', ids, expectedSlotId),
  batchUpdateArtifacts: (ids, patch, expectedSlotId) => ipcRenderer.invoke('art:batchUpdate', ids, patch, expectedSlotId),
  applyBuildToCharacter: (charKey, artifactIds, weaponId, expectedSlotId) =>
    ipcRenderer.invoke('art:applyBuild', charKey, artifactIds, weaponId, expectedSlotId),

  upsertCharacter: (character, expectedSlotId) => ipcRenderer.invoke('char:upsert', character, expectedSlotId),
  upsertWeapon: (weapon, existingId, expectedSlotId) => ipcRenderer.invoke('wep:upsert', weapon, existingId, expectedSlotId),
  deleteWeapon: (id, expectedSlotId) => ipcRenderer.invoke('wep:delete', id, expectedSlotId),

  pickAndParseGOODFile: () => ipcRenderer.invoke('good:pickFile'),
  parseGOODText: (rawJson) => ipcRenderer.invoke('good:parseText', rawJson),
  computeDiffForArtifacts: (artifacts, scanMetaByIndex) =>
    ipcRenderer.invoke('good:computeDiff', artifacts, scanMetaByIndex),
  applyDiffMerge: (diff, options, extraGood) =>
    ipcRenderer.invoke('good:applyDiff', diff, options, extraGood),
  importGOODToNewSlot: () => ipcRenderer.invoke('good:importNewSlot'),
  exportGOODToFile: () => ipcRenderer.invoke('good:exportFile'),
  copyGOODToClipboard: () => ipcRenderer.invoke('good:copyClipboard'),

  listCharacterFormulas: (charKey) => ipcRenderer.invoke('opt:listFormulas', charKey),
  listSheetConditionals: (sheets) => ipcRenderer.invoke('opt:listConditionals', sheets),
  evaluateLiveTeam: (request) => ipcRenderer.invoke('opt:evaluateLive', request),
  evaluateFullDamageSheet: (request) => ipcRenderer.invoke('opt:evaluateFullDamageSheet', request),
  inspectFormula: (request) => ipcRenderer.invoke('opt:inspectFormula', request),
  compareInvestments: request => ipcRenderer.invoke('opt:investment', request),
  cancelInvestmentComparison: () => ipcRenderer.invoke('opt:investmentCancel'),
  onInvestmentProgress: cb => {
    const listener = (_ev: Electron.IpcRendererEvent, response: Parameters<typeof cb>[0]) => cb(response)
    ipcRenderer.on('opt:investmentProgress', listener)
    return () => ipcRenderer.removeListener('opt:investmentProgress', listener)
  },
  simulateExtremePanel: request => ipcRenderer.invoke('opt:simulateExtremePanel', request),
  cancelExtremePanel: () => ipcRenderer.invoke('opt:cancelExtremePanel'),
  onExtremePanelProgress: cb => {
    const listener = (_event: unknown, progress: import('@giao/go-bridge').ExtremePanelProgress) => cb(progress)
    ipcRenderer.on('opt:extremePanelProgress', listener)
    return () => { ipcRenderer.removeListener('opt:extremePanelProgress', listener) }
  },
  compareMainStats: request => ipcRenderer.invoke('opt:compareMainStats',request),
  cancelMainStatComparison: () => ipcRenderer.invoke('opt:cancelMainStats'),
  onMainStatProgress: cb => {
    const listener=(_ev:Electron.IpcRendererEvent,progress:{done:number;total:number})=>cb(progress)
    ipcRenderer.on('opt:mainStatsProgress',listener)
    return ()=>ipcRenderer.removeListener('opt:mainStatsProgress',listener)
  },
  compareWeapons: (request) => ipcRenderer.invoke('opt:compareWeapons', request),
  compareSetSwaps: (request) => ipcRenderer.invoke('opt:compareSetSwaps', request),
  runOptimization: (request) => ipcRenderer.invoke('opt:run', request),
  cancelOptimization: () => ipcRenderer.invoke('opt:cancel'),
  onOptimizerProgress: (cb) => {
    const listener = (_ev: Electron.IpcRendererEvent, progress: Progress) => cb(progress)
    ipcRenderer.on('opt:progress', listener)
    return () => ipcRenderer.removeListener('opt:progress', listener)
  },

  scannerStatus: () => ipcRenderer.invoke('scanner:status'),
  scannerListWindows: () => ipcRenderer.invoke('scanner:listWindows'),
  scannerPreviewCalibration: (hwnd, language, requireForeground = true) =>
    ipcRenderer.invoke('scanner:previewCalibration', hwnd, language, requireForeground),
  scannerStart: (config) => ipcRenderer.invoke('scanner:start', config),
  scannerPickAndScanVideo: (language, seekFps, options) =>
    ipcRenderer.invoke('scanner:pickAndScanVideo', language, seekFps, options),
  scannerStop: () => ipcRenderer.invoke('scanner:stop'),
  scannerScanImageFiles: (language) => ipcRenderer.invoke('scanner:scanImageFiles', language),
  onScannerEvent: (cb) => {
    const listener = (_ev: Electron.IpcRendererEvent, event: ScannerEvent) => cb(event)
    ipcRenderer.on('scanner:event', listener)
    return () => ipcRenderer.removeListener('scanner:event', listener)
  },
}

contextBridge.exposeInMainWorld('giao', api)
