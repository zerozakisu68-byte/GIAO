import type {
  MainStatCompareRequest,
  ExtremePanelRequest, ExtremePanelResponse, ExtremePanelProgress,
  MainStatCompareResponse,
  InvestmentRequest,
  InvestmentResponse,
  ApplyDiffOptions,
  ApplyDiffResult,
  ArtifactDiffItem,
  ArtifactDiffSummary,
  ArtifactSlotKey,
  BetaPackManifest,
  CharacterKey,
  CondCatalogMap,
  DatabaseSlotMeta,
  FormulaTargetOption,
  FullDamageSheetRequest,
  FullDamageSheetResponse,
  GameNamesBundle,
  GiaoGoodExtension,
  IArtifact,
  ICachedArtifact,
  ICachedCharacter,
  ICachedWeapon,
  ICharacter,
  IGOOD,
  IWeapon,
  InspectFormulaRequest,
  InspectFormulaResponse,
  LiveTeamSnapshotRequest,
  LiveTeamSnapshotResponse,
  OptimizeArtifactsRequest,
  OptimizeArtifactsResponse,
  Progress,
  SavedCharacterBuild,
  SavedTeamPreset,
  WeaponCompareRequest,
  WeaponCompareResponse,
  SetSwapCompareRequest,
  SetSwapCompareResponse,
  SheetConditionalDef,
  SnapshotMeta,
  UiLocale,
} from '@giao/go-bridge'

export interface AppInfo {
  betaWarning?: string
  appVersion: string
  goVersion: string
  dataDir: string
  defaultLocale: UiLocale
  platform: string
  cpuCount?: number
  betaPack?: {
    packVersion: string
    gameBetaVersion: string
    assets: BetaPackManifest['assets']
  }
}

export interface SlotOverviewPayload {
  warnings?: string[]
  activeSlotId: string
  slots: DatabaseSlotMeta[]
  snapshots: SnapshotMeta[]
  artifacts: ICachedArtifact[]
  characters: ICachedCharacter[]
  weapons: ICachedWeapon[]
  teams: SavedTeamPreset[]
  builds: SavedCharacterBuild[]
  /** Present only while the active slot's inventory file is corrupt or missing; inventory lists are then empty. */
  slotDamage?: SlotDamage
}

export interface SlotDamage {
  kind: 'corrupt' | 'missing'
  filePath: string
  message?: string
}

export interface ParsedGoodWithDiff {
  sourceName: string
  filePath?: string
  good: IGOOD
  diff: ArtifactDiffSummary
  giao?: GiaoGoodExtension
}

export interface ImportedGoodNewSlotPayload {
  slot: DatabaseSlotMeta
  artifactCount: number
  characterCount: number
  weaponCount: number
  teamCount: number
  buildCount: number
  state: SlotOverviewPayload
}

export interface ScannerWindowInfo {
  hwnd: number
  title: string
  width: number
  height: number
  left: number
  top: number
  dpiScale: number
  isGenshin: boolean
  isElevated?: boolean
}

export interface ScannerCalibrationResult {
  width: number
  height: number
  detectedLanguage: 'chs' | 'en'
  previewBase64: string
  roiBoxes: Record<string, [number, number, number, number]>
  isBlank?: boolean
  foregroundOk?: boolean
  foregroundTitle?: string
  captureMethod?: string
  errorMessage?: string
  rawOcrLines?: string[]
  parsedPreview?: (IArtifact & { confidence?: number; warnings?: string[] }) | null
}

export interface ScannerStartConfig {
  hwnd: number
  mode: 'auto_scroll' | 'manual_watch'
  language: 'auto' | 'chs' | 'en'
  maxArtifacts?: number
  scrollDelayMs?: number
  minRarity?: number
  minLevel?: number
  stopOnFilter?: boolean
  idleTimeoutSec?: number
}

export interface ScannerDiagnostics {
  mode?: string
  pages: number
  cellsPlanned: number
  cellsClicked: number
  anchorProbes: number
  cardsChanged: number
  skippedUnchanged: number
  ocrEmpty: number
  dupDropped: number
  filteredOut: number
  parsedKept: number
  anchorModes?: Record<string, number>
  stopReason?: string
  elapsedSec?: number
}

export type ScannerEvent =
  | { type: 'started'; mode: string; hwnd: number }
  | {
      type: 'progress'
      scannedCount: number
      warningCount: number
      videoPercent?: number
      message: string
      lastArtifact?: IArtifact
      lastMeta?: ArtifactDiffItem['scanMeta']
    }
  | {
      type: 'completed'
      artifacts: IArtifact[]
      scanMetaByIndex: Record<number, ArtifactDiffItem['scanMeta']>
      diff: ArtifactDiffSummary
      elapsedSec: number
      stopReason?: string
      stopLabel?: string
      interrupted?: boolean
      diagnostics?: ScannerDiagnostics
    }
  | { type: 'stopped'; scannedCount: number; stopReason?: string }
  | { type: 'error'; message: string }

export interface ScannerStatusInfo {
  available: boolean
  pythonPath: string | null
  running: boolean
  mode: string | null
  isAdmin: boolean
}

export interface CaptureProgress {type:'progress'; message:string; characters:boolean; items:boolean}
export interface GiaoApi {
  captureStatus(): Promise<{available:boolean;running:boolean}>
  startCapture(): Promise<ParsedGoodWithDiff>
  filterCapture(id:string,minLevel:number): Promise<ParsedGoodWithDiff>
  stopCapture(): Promise<void>
  onCaptureProgress(cb:(progress:CaptureProgress)=>void):()=>void
  getAppInfo(): Promise<AppInfo>
  setLocale?(locale: UiLocale): void
  /** Windows only: resize the caption-button overlay to match the UI zoom. */
  setTitleBarZoom?(zoom: number): void
  getGameNames(): Promise<GameNamesBundle>
  getCondCatalog(): Promise<CondCatalogMap>

  getCurrentState(): Promise<SlotOverviewPayload>
  createSlot(name: string): Promise<SlotOverviewPayload>
  renameSlot(slotId: string, name: string): Promise<SlotOverviewPayload>
  deleteSlot(slotId: string): Promise<SlotOverviewPayload>
  switchSlot(slotId: string): Promise<SlotOverviewPayload>

  createSnapshot(reason: string): Promise<{ snapshot: SnapshotMeta; snapshots: SnapshotMeta[] }>
  restoreSnapshot(snapshotId: string): Promise<{ safetySnapshot: SnapshotMeta | null; state: SlotOverviewPayload; betaRestored?: boolean; preservedDamagedFile?: string }>
  showSlotFile(): Promise<void>
  /** Asks the user (native dialogs), then writes a redacted bug-report zip; null when cancelled. */
  exportDiagnostics(rendererState: unknown): Promise<{ filePath: string; bytes: number; includedSave: boolean } | null>

  clearBetaData(expectedSlotId: string): Promise<SlotOverviewPayload>

  listTeams(): Promise<SavedTeamPreset[]>
  saveTeam(preset: Omit<SavedTeamPreset, 'id' | 'updatedAt'> & { id?: string }, expectedSlotId?: string): Promise<SavedTeamPreset[]>
  deleteTeam(teamId: string): Promise<SavedTeamPreset[]>

  listBuilds(): Promise<SavedCharacterBuild[]>
  saveBuild(build: Omit<SavedCharacterBuild, 'id' | 'updatedAt'> & { id?: string }): Promise<SavedCharacterBuild[]>
  deleteBuild(buildId: string): Promise<SavedCharacterBuild[]>

  upsertArtifact(artifact: IArtifact, existingId?: string, expectedSlotId?: string): Promise<{ id: string; state: SlotOverviewPayload }>
  deleteArtifacts(ids: string[], expectedSlotId?: string): Promise<SlotOverviewPayload>
  batchUpdateArtifacts(
    ids: string[],
    patch: { lock?: boolean; astralMark?: boolean; location?: string },
    expectedSlotId?: string
  ): Promise<SlotOverviewPayload>
  applyBuildToCharacter(
    charKey: CharacterKey,
    artifactIds: Record<ArtifactSlotKey, string>,
    weaponId?: string,
    expectedSlotId?: string
  ): Promise<{ snapshot: SnapshotMeta; state: SlotOverviewPayload }>

  upsertCharacter(character: ICharacter, expectedSlotId?: string): Promise<SlotOverviewPayload>
  upsertWeapon(weapon: IWeapon, existingId?: string, expectedSlotId?: string): Promise<SlotOverviewPayload>
  deleteWeapon(id: string, expectedSlotId?: string): Promise<SlotOverviewPayload>

  pickAndParseGOODFile(): Promise<ParsedGoodWithDiff | null>
  parseGOODText(rawJson: string): Promise<ParsedGoodWithDiff>
  computeDiffForArtifacts(
    artifacts: IArtifact[],
    scanMetaByIndex?: Record<number, ArtifactDiffItem['scanMeta']>
  ): Promise<ArtifactDiffSummary>
  applyDiffMerge(
    diff: ArtifactDiffSummary,
    options: ApplyDiffOptions,
    extraGood?: { characters?: ICharacter[]; weapons?: IWeapon[]; teams?: SavedTeamPreset[]; builds?: SavedCharacterBuild[] }
  ): Promise<{ snapshot: SnapshotMeta; result: ApplyDiffResult; state: SlotOverviewPayload }>
  importGOODToNewSlot(): Promise<ImportedGoodNewSlotPayload | null>
  exportGOODToFile(): Promise<{ filePath: string; artifactCount: number; weaponCount?: number; teamCount?: number } | null>
  copyGOODToClipboard(): Promise<{ bytes: number; artifactCount: number; weaponCount?: number; teamCount?: number }>

  listCharacterFormulas(charKey: CharacterKey): Promise<FormulaTargetOption[]>
  listSheetConditionals(sheets: string[]): Promise<SheetConditionalDef[]>
  evaluateLiveTeam(request: LiveTeamSnapshotRequest): Promise<LiveTeamSnapshotResponse>
  evaluateFullDamageSheet(request: FullDamageSheetRequest): Promise<FullDamageSheetResponse>
  inspectFormula(request: InspectFormulaRequest): Promise<InspectFormulaResponse>
  compareInvestments(request: InvestmentRequest): Promise<InvestmentResponse>
  cancelInvestmentComparison(): Promise<void>
  onInvestmentProgress(cb: (response: InvestmentResponse) => void): () => void
  simulateExtremePanel(request: ExtremePanelRequest): Promise<ExtremePanelResponse>
  cancelExtremePanel(): Promise<void>
  onExtremePanelProgress(cb: (progress: ExtremePanelProgress) => void): () => void
  compareMainStats(request: MainStatCompareRequest): Promise<MainStatCompareResponse>
  cancelMainStatComparison(): Promise<void>
  onMainStatProgress(cb: (progress: {done:number;total:number})=>void): ()=>void
  compareWeapons(request: WeaponCompareRequest): Promise<WeaponCompareResponse>
  compareSetSwaps(request: SetSwapCompareRequest): Promise<SetSwapCompareResponse>
  runOptimization(request: OptimizeArtifactsRequest): Promise<OptimizeArtifactsResponse>
  cancelOptimization(): Promise<void>
  onOptimizerProgress(cb: (progress: Progress) => void): () => void

  scannerStatus(): Promise<ScannerStatusInfo>
  scannerListWindows(): Promise<ScannerWindowInfo[]>
  scannerPreviewCalibration(
    hwnd: number,
    language: 'auto' | 'chs' | 'en',
    requireForeground?: boolean
  ): Promise<ScannerCalibrationResult>
  scannerStart(config: ScannerStartConfig): Promise<{ started: boolean }>
  scannerPickAndScanVideo(
    language?: 'auto' | 'chs' | 'en',
    seekFps?: number,
    options?: { minRarity?: number; minLevel?: number }
  ): Promise<{ started: boolean; filePath?: string } | null>
  scannerStop(): Promise<{ stopped: boolean }>
  scannerScanImageFiles(
    language?: 'auto' | 'chs' | 'en'
  ): Promise<{
    artifacts: IArtifact[]
    scanMetaByIndex: Record<number, ArtifactDiffItem['scanMeta']>
    diff: ArtifactDiffSummary
  } | null>
  onScannerEvent(cb: (event: ScannerEvent) => void): () => void
}
