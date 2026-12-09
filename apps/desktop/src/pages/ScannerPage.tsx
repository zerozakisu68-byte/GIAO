import { CaptureImportPanel } from '../components/scanner/CaptureImportPanel'
import { ImportSteps } from '../components/common/ImportSteps'
import React, { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardPaste,
  Eye,
  FileUp,
  Film,
  ImagePlus,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react'
import {
  allArtifactSetKeys,
  allSubstatKeys,
  artSlotMainKeys,
  type ArtifactDiffKind,
  type ArtifactSetKey,
  type IArtifact,
  type MainStatKey,
  type SubstatKey,
} from '@giao/go-bridge'
import type {
  ScannerCalibrationResult,
  ScannerDiagnostics,
  ScannerStatusInfo,
  ScannerWindowInfo,
} from '../../electron/types'
import { getUiStrings } from '../i18n/uiStrings'
import {
  localizeCaptureSourceName,
  localizeRuntimeError,
  localizeScannerProgress,
  localizeScannerStopReason,
  localizeScannerWarning,
} from '../i18n/runtimeMessages'
import { useAppStore } from '../stores/appStore'
import {
  formatStatValue,
  getCharName,
  getSetName,
  getSlotName,
  getStatName,
  safeArtifactIcon,
} from '../utils/gameDisplay'
import { ArtifactSetFilterModal } from '../components/pickers/ArtifactSetFilterModal'
import { cleanIpcError } from '../utils/cleanIpcError'
import { PrecisionSelect } from '../components/common/PrecisionSelect'
import { SlidingSegment } from '../components/common/SlidingSegment'
import { SpotlightSurface } from '../components/common/SpotlightSurface'

type DiffTab = 'all' | ArtifactDiffKind

export function ScannerPage() {
  const {
    locale,
    gameNames,
    artifacts: dbArtifacts,
    pendingDiff,
    pendingDiffSource,
    setPendingDiff,
    pickGoodFileForDiff,
    parseGoodTextForDiff,
    commitPendingDiff,
    mergingDiff,
    pushToast,
  } = useAppStore()
  const t = getUiStrings(locale)

  const [status, setStatus] = useState<ScannerStatusInfo | null>(null)
  const [statusError, setStatusError] = useState('')
  const [windows, setWindows] = useState<ScannerWindowInfo[]>([])
  const [selectedHwnd, setSelectedHwnd] = useState<number>(0)
  const [importMode,setImportMode]=useState<'ocr'|'capture'>('ocr')
  const [scanMode, setScanMode] = useState<'auto_scroll' | 'manual_watch'>('auto_scroll')
  const [scanLang, setScanLang] = useState<'auto' | 'chs' | 'en'>('auto')
  const [calibration, setCalibration] = useState<ScannerCalibrationResult | null>(null)
  const [calibrationContext, setCalibrationContext] = useState<{ hwnd: number; lang: string } | null>(null)
  const [scanning, setScanning] = useState(false)
  const [scanProgressMsg, setScanProgressMsg] = useState('')
  const [scannedCount, setScannedCount] = useState(0)
  const [videoPercent, setVideoPercent] = useState<number | null>(null)
  const [lastDiagnostics, setLastDiagnostics] = useState<ScannerDiagnostics | null>(null)
  const [videoFps, setVideoFps] = useState<number>(18)
  const [minRarity, setMinRarity] = useState<number>(1)
  const [minLevel, setMinLevel] = useState<number>(0)
  const [maxArtifacts, setMaxArtifacts] = useState<number>(2500)
  const [stopOnFilter, setStopOnFilter] = useState<boolean>(true)
  const [windowListError, setWindowListError] = useState<string | null>(null)

  // GOOD paste modal
  const [showPasteBox, setShowPasteBox] = useState(false)
  const [pasteText, setPasteText] = useState('')

  // Diff merge selection state
  const [stageView, setStageView] = useState<'scan' | 'diff'>(() => (pendingDiff ? 'diff' : 'scan'))
  const [diagExpanded, setDiagExpanded] = useState(false)
  const [diffTab, setDiffTab] = useState<DiffTab>('all')
  const [excludedDiffIds, setExcludedDiffIds] = useState<Set<string>>(new Set())
  const [deleteMissingIds, setDeleteMissingIds] = useState<Set<string>>(new Set())
  const [overridesByDiffId, setOverridesByDiffId] = useState<Record<string, IArtifact>>({})
  const [upgradeBindingsByDiffId, setUpgradeBindingsByDiffId] = useState<Record<string, string>>({})
  const [editingDiffId, setEditingDiffId] = useState<string | null>(null)
  const [diffSetPickerDiffId, setDiffSetPickerDiffId] = useState<string | null>(null)
  const [diffShowAll, setDiffShowAll] = useState(false)
  const DIFF_ROW_CAP = 200

  const mergePending = async () => {
    try {
      await commitPendingDiff({ excludedDiffIds: [...excludedDiffIds], deleteMissingIds: [...deleteMissingIds], overridesByDiffId, upgradeBindingsByDiffId })
      // The pendingDiff effect clears edits only after a successful merge.
    } catch (error) {
      pushToast('error', cleanIpcError(error))
    }
  }

  useEffect(() => {
    setStageView(pendingDiff ? 'diff' : 'scan')
    setDiffTab('all')
    setExcludedDiffIds(new Set())
    setDeleteMissingIds(new Set())
    setOverridesByDiffId({})
    setUpgradeBindingsByDiffId({})
    setEditingDiffId(null)
    setDiffSetPickerDiffId(null)
    setDiffShowAll(false)
  }, [pendingDiff])

  useEffect(() => {
    setDiffShowAll(false)
  }, [diffTab])

  const refreshScanner = async () => {
    setStatusError('')
    try {
      const st = await window.giao.scannerStatus()
      setStatus(st)
      setScanning(st.running)
      try {
        const wins = await window.giao.scannerListWindows()
        setWindowListError(null)
        setWindows(wins)
        const genshin = wins.find((w) => w.isGenshin) ?? wins[0]
        if (genshin) setSelectedHwnd(genshin.hwnd)
      } catch (winErr) {
        const msg = cleanIpcError(winErr)
        setWindowListError(msg)
        setWindows([])
      }
    } catch (err) {
      setStatus(null)
      setStatusError(cleanIpcError(err))
      pushToast('error', cleanIpcError(err))
    }
  }

  useEffect(() => {
    void refreshScanner()
    return window.giao.onScannerEvent((ev) => {
      if (ev.type === 'started') {
        setScanning(true)
        setScannedCount(0)
        setLastDiagnostics(null)
        setVideoPercent(ev.mode === 'video_file' ? 0 : null)
        setScanProgressMsg(locale === 'chs' ? '扫描已启动...' : 'Scan started...')
      } else if (ev.type === 'progress') {
        setScannedCount(ev.scannedCount)
        if (ev.videoPercent !== undefined) setVideoPercent(ev.videoPercent)
        setScanProgressMsg(ev.message)
      } else if (ev.type === 'completed') {
        if (ev.diff.sourceSlotId && ev.diff.sourceSlotId !== useAppStore.getState().activeSlotId) return
        setScanning(false)
        setVideoPercent(null)
        setLastDiagnostics(ev.diagnostics ?? null)
        const stopText = localizeScannerStopReason(ev.stopReason, ev.stopLabel, locale)
        const reasonTag = stopText ? `${stopText} · ` : ''
        setScanProgressMsg(
          locale === 'chs'
            ? `${reasonTag}共识别 ${ev.artifacts.length} 件圣遗物（耗时 ${ev.elapsedSec.toFixed(1)}s）`
            : `${reasonTag}Completed: ${ev.artifacts.length} artifacts (${ev.elapsedSec.toFixed(1)}s)`
        )
        if (ev.interrupted && stopText) {
          pushToast(
            'info',
            locale === 'chs'
              ? `${stopText}（已保留 ${ev.artifacts.length} 件圣遗物进入下方 Diff 预览）`
              : `${stopText} (${ev.artifacts.length} artifacts preserved)`
          )
        }
        setPendingDiff(ev.diff, `Windows Native OCR (${ev.artifacts.length})`, null)
        setExcludedDiffIds(new Set())
        setDeleteMissingIds(new Set())
      } else if (ev.type === 'stopped') {
        setScanning(false)
        setVideoPercent(null)
        setScanProgressMsg(locale === 'chs' ? '扫描已紧急停止' : 'Scan stopped')
      } else if (ev.type === 'error') {
        setScanning(false)
        setVideoPercent(null)
        setScanProgressMsg(ev.message)
        pushToast('error', ev.message)
      }
    })
  }, [locale])

  const handleCalibrate = async () => {
    if (!selectedHwnd) {
      pushToast('error', t.scanner.noGenshinWindow)
      return
    }
    try {
      const res = await window.giao.scannerPreviewCalibration(selectedHwnd, scanLang, true)
      setCalibration(res)
      setCalibrationContext({hwnd:selectedHwnd,lang:scanLang})
      if (res.foregroundOk === false || res.errorMessage) {
        pushToast(
          'error',
          res.errorMessage
            ? localizeRuntimeError(res.errorMessage, locale)
            : (locale === 'chs' ? '未能将《原神》窗口置顶' : 'Failed to bring the Genshin Impact window to the foreground')
        )
      } else if (res.isBlank) {
        pushToast(
          'error',
          locale === 'chs'
            ? '截屏返回了黑屏/空白帧：请确认《原神》未最小化且使用“窗口化 / 无边框窗口”模式'
            : 'Captured blank frame: ensure Genshin is not minimized and runs in Windowed/Borderless mode.'
        )
      } else {
        pushToast(
          'success',
          locale === 'chs'
            ? `前台校准成功 (${res.width}×${res.height} · ${res.detectedLanguage} · 读出 ${res.rawOcrLines?.length ?? 0} 行文本)`
            : `Calibration captured (${res.width}x${res.height}, detected: ${res.detectedLanguage})`
        )
      }
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err))
    }
  }

  const handleScanVideo = async () => {
    try {
      const res = await window.giao.scannerPickAndScanVideo(scanLang, videoFps, {
        minRarity,
        minLevel,
      })
      if (!res) return
      if (res.started) {
        setScanning(true)
        setVideoPercent(0)
        setScanProgressMsg(
          locale === 'chs'
            ? `正在并行解析录屏视频: ${res.filePath}`
            : `Scanning video: ${res.filePath}`
        )
      }
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err))
    }
  }

  const handleStartScan = async () => {
    if (!status?.available) return
    if (!selectedHwnd) {
      pushToast('error', t.scanner.noGenshinWindow)
      return
    }
    try {
      await window.giao.scannerStart({
        hwnd: selectedHwnd,
        mode: scanMode,
        language: scanLang,
        maxArtifacts: Math.max(100, Math.min(3000, maxArtifacts || 2500)),
        minRarity,
        minLevel,
        stopOnFilter,
        idleTimeoutSec: 25,
      })
      setScanning(true)
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err))
    }
  }

  const handleStopScan = async () => {
    await window.giao.scannerStop()
    setScanning(false)
  }

  const handleScanImageFiles = async () => {
    try {
      const res = await window.giao.scannerScanImageFiles(scanLang)
      if (!res) return
      setPendingDiff(res.diff, `Local Screenshot OCR (${res.artifacts.length})`, null)
      setExcludedDiffIds(new Set())
      setDeleteMissingIds(new Set())
      pushToast(
        'success',
        locale === 'chs'
          ? `离线截图识别完成：解析 ${res.artifacts.length} 件圣遗物`
          : `Scanned ${res.artifacts.length} artifacts from screenshots`
      )
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err))
    }
  }

  const filteredDiffItems = useMemo(() => {
    if (!pendingDiff) return []
    if (diffTab === 'all') return pendingDiff.items
    return pendingDiff.items.filter((x) => x.kind === diffTab)
  }, [pendingDiff, diffTab])

  const cardBg = 'bg-giao-card border-giao-hairline text-giao-text'
  const inputBg = 'bg-giao-input border-giao-hairline-strong text-giao-text'
  const secondaryBtn =
    'px-3 h-9 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-giao-text-secondary hover:text-giao-text text-xs font-medium flex items-center gap-1.5 whitespace-nowrap giao-press cursor-pointer disabled:opacity-45'

  const kindBadge = (kind: ArtifactDiffKind) => {
    switch (kind) {
      case 'added':
        return 'bg-giao-positive/16 text-giao-positive border-giao-positive/30'
      case 'upgraded':
        return 'bg-giao-silver/10 text-giao-silver border-giao-silver/30'
      case 'state_changed':
        return 'bg-giao-accent/16 text-giao-accent border-giao-accent/30'
      case 'missing':
        return 'bg-giao-negative/16 text-giao-negative border-giao-negative/30'
      default:
        return 'bg-giao-input text-giao-text-muted border-giao-hairline-strong'
    }
  }

  const kindLabel = (kind: ArtifactDiffKind) => {
    switch (kind) {
      case 'added':
        return t.scanner.tabAdded
      case 'upgraded':
        return t.scanner.tabUpgraded
      case 'state_changed':
        return t.scanner.tabState
      case 'missing':
        return t.scanner.tabMissing
      default:
        return t.scanner.tabUnchanged
    }
  }

  const selectedWindow=windows.find(w=>w.hwnd===selectedHwnd)
  const calibrationReady=!!selectedWindow&&!!calibration&&!calibration.isBlank&&calibration.foregroundOk!==false&&!calibration.errorMessage&&calibrationContext?.hwnd===selectedHwnd&&calibrationContext.lang===scanLang
  const scanStep=pendingDiff?3:scanning?2:calibrationReady?2:selectedWindow?1:0
  const scanNext=locale==='chs'?(scanning?'正在读取圣遗物，可随时停止并保留结果':calibrationReady?'校准成功，可以开始扫描':selectedWindow?`已选中「${selectedWindow.title}」，下一步校准识别区域`:'先选择原神窗口，再校准识别区域'):
    (scanning?'Reading artifacts. You can stop and keep results':calibrationReady?'Calibration succeeded. Ready to scan':selectedWindow?`Selected “${selectedWindow.title}”. Calibrate the capture region next`:'Select a Genshin window, then calibrate the capture region')

  return (
    <div className="h-full overflow-y-auto bg-giao-canvas flex flex-col">
      {/* Stage Switch Banner when pendingDiff exists */}
      {pendingDiff && stageView === 'scan' && (
        <div className="px-6 py-2.5 border-b border-giao-primary/40 bg-giao-primary/10 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
          <div className="flex items-center gap-2 text-giao-primary font-medium">
            <Sparkles className="w-4 h-4 text-giao-primary shrink-0" />
            <span>
              {locale === 'chs'
                ? `已扫描到变更（新增 ${pendingDiff.addedCount} · 升级 ${pendingDiff.upgradedCount} · 状态变更 ${pendingDiff.stateChangedCount}），点击右侧进入核对合并视图！`
                : `Pending scan changes (Added ${pendingDiff.addedCount}, Upgraded ${pendingDiff.upgradedCount}, State ${pendingDiff.stateChangedCount}) — switch to Review & Merge!`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setStageView('diff')}
            className="amg-primary-btn h-8 px-3 rounded-lg cursor-pointer"
          >
            {locale === 'chs' ? '进入核对合并视图 →' : 'Open Review & Merge →'}
          </button>
        </div>
      )}

      {/* Full-Bleed Architectural Header */}
      {stageView === 'scan' && (
        <header className="px-6 py-4 border-b border-giao-hairline bg-giao-panel/45 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h1 className="text-base font-medium flex items-center gap-2 text-giao-text tracking-[-0.015em]">
              <Camera className="w-4 h-4 text-giao-primary shrink-0" />
              {locale === 'chs' ? '扫描与数据导入' : 'Scanner & Data Import'}
            </h1>
            <p className="text-xs text-giao-text-muted mt-0.5">
              {locale === 'chs'
                ? 'Windows 原生 OCR 扫描 · 录屏多线程识别 · 抓包同步 · GOOD JSON 增量合并'
                : 'Windows RapidOCR · Multi-threaded Video Scan · Packet Import · GOOD Incremental Diff'}
            </p>
          </div>
          <SlidingSegment
            role="group"
            ariaLabel={locale === 'chs' ? '导入方式' : 'Import mode'}
            tone="teal"
            size="sm"
            value={importMode}
            onChange={setImportMode}
            items={[
              { id: 'ocr', label: locale === 'chs' ? '屏幕扫描 / 文件导入' : 'Screen scan / file' },
              { id: 'capture', label: locale === 'chs' ? '抓包导入' : 'Packet import' },
            ]}
          />
        </header>
      )}

      {stageView === 'scan' && importMode === 'capture' && (
        <div className="flex-1 px-6 py-5">
          <div className="max-w-5xl">
            <CaptureImportPanel />
          </div>
        </div>
      )}

      {/* Stage 1 & 2: Full-Bleed Split Native Windows Scanner + GOOD File Import */}
      {stageView === 'scan' && importMode === 'ocr' && (
        <div className="flex-1 grid grid-cols-1 xl:grid-cols-12 divide-y xl:divide-y-0 xl:divide-x divide-giao-hairline">
          {/* Native Python OCR Scanner (Left 8 cols) */}
          <div className="xl:col-span-8 px-6 py-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-giao-hairline">
              <h2 className="text-sm font-medium text-giao-text">{t.scanner.nativeSection}</h2>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 text-giao-text-secondary">
                  <span className={`w-1.5 h-1.5 rounded-full ${status?.isAdmin ? 'bg-giao-positive' : 'bg-giao-warning'}`} />
                  {status?.isAdmin
                    ? locale === 'chs'
                      ? '管理员权限已就绪'
                      : 'Admin Ready'
                    : locale === 'chs'
                      ? '普通权限（需要时仅提权扫描器）'
                      : 'Standard User'}
                </span>
                <span className="text-giao-hairline-strong">·</span>
                <span className="inline-flex items-center gap-1.5 text-giao-text-secondary">
                  <span className={`w-1.5 h-1.5 rounded-full ${status?.available ? 'bg-giao-positive' : 'bg-giao-negative'}`} />
                  {status?.available
                    ? (locale === 'chs' ? '扫描器已就绪' : 'Python RapidOCR Ready')
                    : (locale === 'chs' ? (status || statusError ? '扫描器不可用' : '正在检查扫描器…') : (status || statusError ? 'Scanner Unavailable' : 'Checking scanner…'))}
                </span>
                <button
                  type="button"
                  onClick={() => void refreshScanner()}
                  className="h-7 px-2.5 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-giao-text-secondary hover:text-giao-text flex items-center gap-1 giao-press cursor-pointer ml-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  {t.scanner.refreshWindows}
                </button>
              </div>
            </div>

            <ImportSteps labels={locale==='chs'?['选择游戏窗口','校准识别区域','读取圣遗物','核对合并']:['Select game window','Calibrate region','Read artifacts','Review and merge']} active={scanStep} label={locale==='chs'?'屏幕扫描步骤':'Screen scan steps'}/>
            <SpotlightSurface tone="teal" className="giao-import-current giao-scan-current"><Camera className="w-4 h-4 text-giao-primary shrink-0" aria-hidden="true"/><div className="min-w-0"><h3>{scanNext}</h3><p>{locale==='chs'?'支持F9 / Esc急停并保留已扫结果；所有扫描条件仍在下方设置。':'F9 / Esc stops scanning and keeps results. Configure scan conditions below.'}</p></div></SpotlightSurface>

            {/* Admin Warning when Auto-Scroll selected under non-admin */}
            {scanMode === 'auto_scroll' && !status?.isAdmin && (
              <div className="px-3.5 py-2 rounded-lg bg-giao-warning/8 border border-giao-warning/25 text-xs text-giao-warning flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-giao-warning shrink-0 mt-0.5" />
                <span className="leading-relaxed">
                  {locale === 'chs'
                    ? '如游戏以管理员权限运行，校准或开始扫描时会请求仅提升扫描器权限，主窗口保持普通权限。也可使用免权限的录屏视频扫描或手动翻页抓帧。'
                    : 'If the game runs elevated, calibration or scanning requests elevation for the scanner only. The main window stays at normal privilege. Video and Manual Watch remain available.'}
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="md:col-span-2">
                <label className="block text-xs text-giao-text-muted mb-1">
                  {t.scanner.selectWindow}
                </label>
                <PrecisionSelect
                  variant="toolbar"
                  wrapperClassName="w-full"
                  value={selectedHwnd}
                  onChange={(e) => setSelectedHwnd(Number(e.target.value))}
                  className="h-9 text-xs"
                >
                  {windows.length === 0 ? (
                    <option value={0}>{t.scanner.noGenshinWindow}</option>
                  ) : (
                    windows.map((w) => (
                      <option key={w.hwnd} value={w.hwnd}>
                        {w.isGenshin ? '★ ' : ''}
                        {localizeRuntimeError(w.title, locale)} ({w.width}×{w.height} · DPI {Math.round(w.dpiScale * 100)}%)
                      </option>
                    ))
                  )}
                </PrecisionSelect>
              </div>
              <div>
                <label className="block text-xs text-giao-text-muted mb-1">
                  {t.scanner.language}
                </label>
                <PrecisionSelect
                  variant="toolbar"
                  wrapperClassName="w-full"
                  value={scanLang}
                  onChange={(e) => setScanLang(e.target.value as 'auto' | 'chs' | 'en')}
                  className="h-9 text-xs"
                >
                  <option value="auto">{t.scanner.langAuto}</option>
                  <option value="chs">{t.scanner.langChs}</option>
                  <option value="en">{t.scanner.langEn}</option>
                </PrecisionSelect>
              </div>
            </div>

            {/* Scan Mode Toggle (Continuous hairline strip) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-giao-hairline rounded-lg border border-giao-hairline bg-giao-input overflow-hidden text-xs">
              <button
                type="button"
                onClick={() => setScanMode('auto_scroll')}
                className={`px-3.5 py-2.5 text-left flex items-center gap-2 transition-colors duration-150 cursor-pointer ${
                  scanMode === 'auto_scroll'
                    ? 'bg-giao-primary/12 text-giao-text font-medium'
                    : 'text-giao-text-secondary hover:bg-giao-card-hover hover:text-giao-text'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${scanMode === 'auto_scroll' ? 'bg-giao-primary' : 'bg-giao-hairline-strong'}`} />
                <span>{t.scanner.modeAuto}</span>
              </button>
              <button
                type="button"
                onClick={() => setScanMode('manual_watch')}
                className={`px-3.5 py-2.5 text-left flex items-center gap-2 transition-colors duration-150 cursor-pointer ${
                  scanMode === 'manual_watch'
                    ? 'bg-giao-primary/12 text-giao-text font-medium'
                    : 'text-giao-text-secondary hover:bg-giao-card-hover hover:text-giao-text'
                }`}
              >
                <ShieldCheck className={`w-3.5 h-3.5 shrink-0 ${scanMode === 'manual_watch' ? 'text-giao-primary' : 'text-giao-positive'}`} />
                <span>{t.scanner.modeManual}</span>
              </button>
            </div>

            {/* Early-Stop Filters */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-xs text-giao-text-muted mb-1">
                  {locale === 'chs' ? '最低星级过滤（遇低星提前收工）' : 'Min Rarity (Early Stop)'}
                </label>
                <PrecisionSelect
                  variant="toolbar"
                  wrapperClassName="w-full"
                  accent={minRarity > 1}
                  value={minRarity}
                  onChange={(e) => setMinRarity(Number(e.target.value))}
                  className="h-9 text-xs"
                >
                  <option value={1}>{locale === 'chs' ? '全部星级（从头扫到尾）' : 'All Rarities'}</option>
                  <option value={5}>{locale === 'chs' ? '仅扫 5★（遇 4★ 自动提前收工）' : '5★ Only (Auto-Stop)'}</option>
                  <option value={4}>{locale === 'chs' ? '4★ 及以上（遇 3★ 自动提前收工）' : '4★+ Only (Auto-Stop)'}</option>
                </PrecisionSelect>
              </div>
              <div>
                <label className="block text-xs text-giao-text-muted mb-1">
                  {locale === 'chs' ? '最低强化等级过滤' : 'Min Level Filter'}
                </label>
                <PrecisionSelect
                  variant="toolbar"
                  wrapperClassName="w-full"
                  accent={minLevel > 0}
                  value={minLevel}
                  onChange={(e) => setMinLevel(Number(e.target.value))}
                  className="h-9 text-xs"
                >
                  <option value={0}>{locale === 'chs' ? '全部等级 (+0 ~ +20)' : 'All Levels (+0~+20)'}</option>
                  <option value={4}>{locale === 'chs' ? '+4 及以上' : '+4 and above'}</option>
                  <option value={12}>{locale === 'chs' ? '+12 及以上' : '+12 and above'}</option>
                  <option value={16}>{locale === 'chs' ? '+16 及以上' : '+16 and above'}</option>
                  <option value={20}>{locale === 'chs' ? '仅扫 +20 满级' : '+20 Only'}</option>
                </PrecisionSelect>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs items-center">
              <div>
                <label className="block text-xs text-giao-text-muted mb-1">
                  {locale === 'chs' ? '最大识别个数上限（防溢出）' : 'Max Artifacts Cap'}
                </label>
                <input
                  type="number"
                  min={100}
                  max={3000}
                  step={100}
                  value={maxArtifacts}
                  onChange={(e) => setMaxArtifacts(Math.max(100, Math.min(3000, Number(e.target.value) || 2500)))}
                  className={`w-full h-9 px-2.5 rounded-lg border giao-num outline-none focus:border-giao-primary ${inputBg}`}
                />
              </div>
              <label className="flex items-center gap-2 sm:pt-4 cursor-pointer text-giao-text-secondary">
                <input
                  type="checkbox"
                  checked={stopOnFilter}
                  onChange={(e) => setStopOnFilter(e.target.checked)}
                  className="accent-giao-primary"
                />
                <span>
                  {locale === 'chs'
                    ? '遇低于设定星级/等级自动停机（含手动模式 · 静止 25s 也自动停）'
                    : 'Auto-stop when below filter (incl. manual mode · 25s idle stop)'}
                </span>
              </label>
            </div>

            {windowListError && (
              <div className="px-3 py-2 rounded-lg bg-giao-negative/10 border border-giao-negative/30 text-xs text-giao-negative">
                {locale === 'chs'
                  ? `窗口枚举失败：${windowListError}（请点击状态旁的「刷新窗口」重试）`
                  : `Window enumeration failed: ${localizeRuntimeError(windowListError, locale)}`}
              </div>
            )}

            {!status?.available && <p role="status" className="text-xs text-giao-text-muted">{statusError ? localizeRuntimeError(statusError, locale) : (locale === 'chs' ? (status ? '扫描器未就绪，请检查安装后点击「刷新窗口」；仍可导入 GOOD 文件或文本。' : '正在检查扫描环境，请稍候。') : (status ? 'Scanner is not ready. Check the installation and refresh; GOOD file and text imports remain available.' : 'Checking the scanner environment…'))}</p>}

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-giao-hairline">
              {!scanning ? (
                <button
                  type="button"
                  disabled={!status?.available}
                  onClick={() => void handleStartScan()}
                  className={`h-9 px-4 rounded-lg text-xs flex items-center gap-1.5 ${status?.available ? 'amg-primary-btn cursor-pointer' : 'border border-giao-hairline-strong bg-giao-input font-medium text-giao-text-muted cursor-not-allowed'}`}
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  {t.scanner.startScan}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleStopScan()}
                  className="h-9 px-4 rounded-lg bg-giao-negative hover:bg-giao-negative-hover text-white text-xs font-medium flex items-center gap-1.5 giao-press cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  {t.scanner.stopScan}
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleCalibrate()}
                className={secondaryBtn}
              >
                <Eye className="w-3.5 h-3.5 text-giao-accent" />
                {t.scanner.previewCalibration}
              </button>
              <button
                type="button"
                disabled={scanning}
                onClick={() => void handleScanVideo()}
                className={secondaryBtn}
              >
                <Film className="w-3.5 h-3.5 text-giao-silver" />
                {locale === 'chs' ? '导入录屏视频扫描 (Artiscan模式)' : 'Scan Video Recording (MP4/MKV)'}
              </button>
              <PrecisionSelect
                variant="toolbar"
                title={locale === 'chs' ? '视频每秒采样帧数' : 'Video Sample FPS'}
                value={videoFps}
                onChange={(e) => setVideoFps(Number(e.target.value))}
                className="h-9 text-xs giao-num"
              >
                <option value={8}>8 fps</option>
                <option value={12}>12 fps</option>
                <option value={18}>{locale === 'chs' ? '18 fps (推荐-手柄高速)' : '18 fps (Fast)'}</option>
                <option value={24}>24 fps</option>
              </PrecisionSelect>
              <button
                type="button"
                disabled={scanning}
                onClick={() => void handleScanImageFiles()}
                className={secondaryBtn}
              >
                <ImagePlus className="w-3.5 h-3.5 text-giao-positive" />
                {t.scanner.scanImages}
              </button>
            </div>

            {scanProgressMsg && (
              <div className="px-3.5 py-2.5 rounded-lg bg-giao-panel border border-giao-hairline text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-giao-text truncate">{localizeScannerProgress(scanProgressMsg, locale, gameNames)}</span>
                  <span className="giao-num text-giao-primary shrink-0">
                    {videoPercent !== null ? `${videoPercent.toFixed(0)}% · ` : ''}
                    {scannedCount}
                  </span>
                </div>
                {videoPercent !== null && (
                  <div className="h-1.5 rounded-full bg-giao-input overflow-hidden">
                    <div
                      className="h-full w-full origin-left bg-giao-primary transition-transform duration-150 ease-linear"
                      style={{ transform: `scaleX(${Math.max(0, Math.min(1, videoPercent / 100))})` }}
                    />
                  </div>
                )}
                {lastDiagnostics && !scanning && (
                  <div className="pt-1 border-t border-giao-hairline">
                    <button
                      type="button"
                      onClick={() => setDiagExpanded((v) => !v)}
                      className="text-xs font-medium text-giao-text-muted hover:text-giao-text cursor-pointer"
                    >
                      {diagExpanded
                        ? locale === 'chs' ? '收起扫描诊断详情 ▲' : 'Hide Diagnostics ▲'
                        : locale === 'chs' ? '查看扫描诊断详情 ▼' : 'Show Diagnostics ▼'}
                    </button>
                    {diagExpanded && (
                      <div
                        className={`mt-1 text-xs giao-num flex flex-wrap gap-x-2 gap-y-0.5 ${
                          lastDiagnostics.skippedUnchanged > 0 ||
                          lastDiagnostics.ocrEmpty > 0 ||
                          lastDiagnostics.dupDropped > 0
                            ? 'text-giao-warning'
                            : 'text-giao-text-muted'
                        }`}
                      >
                        <span>
                          {locale === 'chs'
                            ? `诊断：翻页 ${lastDiagnostics.pages} 次 · 点击 ${lastDiagnostics.cellsClicked} 格 · 切卡 ${lastDiagnostics.cardsChanged} · 留存 ${lastDiagnostics.parsedKept} · 未变跳过 ${lastDiagnostics.skippedUnchanged} · OCR空 ${lastDiagnostics.ocrEmpty} · 去重 ${lastDiagnostics.dupDropped}`
                            : `Diag: pages=${lastDiagnostics.pages} · clicked=${lastDiagnostics.cellsClicked} · changed=${lastDiagnostics.cardsChanged} · kept=${lastDiagnostics.parsedKept} · unchanged=${lastDiagnostics.skippedUnchanged} · ocrEmpty=${lastDiagnostics.ocrEmpty} · dup=${lastDiagnostics.dupDropped}`}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Quiet Consolidated Safety & Controller Notes (Hairline-separated, de-boxed) */}
            <div className="pt-3 border-t border-giao-hairline text-xs text-giao-text-muted space-y-2 leading-relaxed">
              <div className="flex items-start gap-2">
                <ShieldCheck className="w-3.5 h-3.5 text-giao-accent shrink-0 mt-0.5" />
                <span>
                  {locale === 'chs'
                    ? 'v2 安全前置机制：点击「校准预览」或「开始扫描」后，GIAO 会自动最小化让出屏幕并置顶《原神》，仅在确认原神处于最前时才截屏/点击（置顶失败直接中止，绝不乱点）。扫描时右上角弹出不抢焦点迷你状态条，支持【F9 / Esc 全局热键 + 晃动鼠标 + 切窗 + 停止按钮】毫秒急停并保留已扫结果。'
                    : 'v2 Foreground Guard: GIAO minimizes itself before focusing Genshin and refuses to click unless Genshin is verified in foreground. Instant stop via global F9/Esc, moving mouse, Alt+Tab, or corner HUD Stop button.'}
                </span>
              </div>
              <div className="flex items-start gap-2">
                <Film className="w-3.5 h-3.5 text-giao-positive shrink-0 mt-0.5" />
                <span>
                  {locale === 'chs'
                    ? '手柄极速配合：切换到「手动翻页实时抓帧」支持 33Hz 异步无阻塞抓帧，手柄按住方向键连翻也不漏；或用 OBS/Win+G 录屏后用「18fps 多线程视频扫描」几秒解析全包（100% 免管理员权限）。'
                    : 'Controller Fast Mode: Manual Watch runs at 33Hz async OCR for rapid D-pad browsing, or record a clip and run 18fps multi-threaded video scan (zero admin required).'}
                </span>
              </div>
            </div>

            {calibration && (
              <div className="p-3.5 rounded-xl border border-giao-hairline bg-giao-panel/75 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className={calibration.foregroundOk === false ? 'text-giao-negative font-semibold' : 'text-giao-accent font-medium'}>
                      {calibration.foregroundOk === false
                        ? locale === 'chs'
                          ? '前台校验未通过'
                          : 'Foreground Check Failed'
                        : `ROI Calibration (${calibration.width}×${calibration.height} · ${calibration.detectedLanguage} · ${calibration.captureMethod ?? 'mss'})`}
                    </span>
                    {calibration.foregroundTitle && (
                      <span className="px-1.5 py-0.5 rounded bg-giao-input text-xs text-giao-text-secondary">
                        {locale === 'chs' ? '前台窗口' : 'Foreground'}: {calibration.foregroundTitle}
                      </span>
                    )}
                  </div>
                  <button
                    onClick={() => setCalibration(null)}
                    className="text-giao-text-muted hover:text-white cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                {calibration.errorMessage && (
                  <div className="p-2.5 rounded-lg bg-giao-negative/15 border border-giao-negative/40 text-xs text-giao-negative">
                    {localizeRuntimeError(calibration.errorMessage, locale)}
                  </div>
                )}

                {calibration.previewBase64 && (
                  <div className="grid grid-cols-1 lg:grid-cols-5 gap-3">
                    <img
                      src={`data:image/png;base64,${calibration.previewBase64}`}
                      alt="ROI calibration"
                      className="lg:col-span-3 max-h-72 w-full object-contain rounded-lg border border-giao-hairline bg-black"
                    />
                    <div className="lg:col-span-2 rounded-lg border border-giao-hairline bg-giao-input/70 p-2.5 space-y-2 text-xs overflow-y-auto max-h-72">
                      <div className="font-semibold text-giao-primary">
                        {locale === 'chs' ? '当前卡片即时解析诊断' : 'Live Card Parse Diagnostics'}
                      </div>
                      {calibration.parsedPreview ? (
                        <div className="space-y-1 text-giao-text-secondary">
                          <div>
                            <span className="text-giao-text-muted">{locale === 'chs' ? '套装：' : 'Set: '}</span>
                            <span className="font-medium text-giao-positive">
                              {getSetName(gameNames, calibration.parsedPreview.setKey, locale)}
                            </span>{' '}
                            ({getSlotName(gameNames, calibration.parsedPreview.slotKey, locale)} +{calibration.parsedPreview.level})
                          </div>
                          <div>
                            <span className="text-giao-text-muted">{locale === 'chs' ? '主词条：' : 'Main: '}</span>
                            {getStatName(gameNames, calibration.parsedPreview.mainStatKey, locale)} · {calibration.parsedPreview.rarity}★
                            {calibration.parsedPreview.lock ? ' 🔒' : ''}
                            {calibration.parsedPreview.astralMark ? ' ⭐' : ''}
                          </div>
                          <div className="space-y-0.5 pt-1">
                            {calibration.parsedPreview.substats.map((s, idx) => (
                              <div key={idx} className="flex justify-between giao-num text-xs">
                                <span className="text-giao-text-muted">{getStatName(gameNames, s.key, locale)}</span>
                                <span className="text-giao-text">+{formatStatValue(s.key, s.value)}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div className="text-giao-text-muted">
                          {locale === 'chs' ? '未解析出圣遗物卡片' : 'No artifact card parsed'}
                        </div>
                      )}
                      <div className="pt-2 border-t border-giao-hairline space-y-1">
                        <div className="text-xs font-medium text-giao-text-muted">
                          {locale === 'chs'
                            ? `右侧区域原始 OCR 文本 (${calibration.rawOcrLines?.length ?? 0} 行)`
                            : `Raw OCR Lines (${calibration.rawOcrLines?.length ?? 0})`}
                        </div>
                        <div className="giao-num text-xs text-giao-text-secondary space-y-0.5">
                          {(calibration.rawOcrLines ?? []).length === 0 ? (
                            <span className="text-giao-negative">
                              {locale === 'chs' ? '未检测到文字（请确认打开了圣遗物背包）' : 'No text detected'}
                            </span>
                          ) : (
                            calibration.rawOcrLines!.map((line, i) => (
                              <div key={i} className="truncate">{line}</div>
                            ))
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* GOOD v3 Direct Import Column (Right 4 cols, edge-to-edge divided) */}
          <div className="xl:col-span-4 px-6 py-5 space-y-4 bg-giao-panel/25">
            <div className="space-y-1.5">
              <h2 className="text-sm font-medium text-giao-text">{t.scanner.goodSection}</h2>
              <p className="text-xs text-giao-text-muted leading-relaxed">
                {locale === 'chs'
                  ? '支持导入 Artiscan / Inventory Kamera / AdeptiScanner / 原版 GO 导出的 GOOD v1/v2/v3 JSON，并先进入下方 Diff 增量合并预览，绝不盲目覆盖。'
                  : 'Import GOOD v1/v2/v3 JSON from any scanner or Genshin Optimizer and review every change safely in the Diff panel.'}
              </p>
            </div>
            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => void pickGoodFileForDiff()}
                className={`w-full justify-center ${secondaryBtn}`}
              >
                <FileUp className="w-3.5 h-3.5 text-giao-accent shrink-0" />
                {t.scanner.pickGoodFile}
              </button>
              <button
                type="button"
                onClick={() => setShowPasteBox((v) => !v)}
                className="w-full h-9 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-giao-text-secondary hover:text-giao-text text-xs font-medium flex items-center justify-center gap-2 giao-press cursor-pointer"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                {t.scanner.pasteGoodBtn}
              </button>
            </div>

            {showPasteBox && (
              <div className="space-y-2 pt-2 border-t border-giao-hairline">
                <textarea
                  rows={5}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder='{"format": "GOOD", "version": 3, "artifacts": [...]}'
                  className={`w-full p-2.5 rounded-lg border text-xs font-mono outline-none focus:border-giao-primary ${inputBg}`}
                />
                <button
                  type="button"
                  onClick={() => {
                    void parseGoodTextForDiff(pasteText)
                    setShowPasteBox(false)
                  }}
                  className="amg-primary-btn w-full h-8 rounded-lg text-xs cursor-pointer"
                >
                  {locale === 'chs' ? '解析并生成 Diff 预览' : 'Parse & Preview Diff'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Stage 3: Full-Height Diff Merge Review Workbench */}
      {pendingDiff && stageView === 'diff' && (
        <div id="scanner-diff-panel" className="flex-1 flex flex-col">
          <div className="px-6 py-4 border-b border-giao-hairline bg-giao-panel/45 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setStageView('scan')}
                className="h-8 px-3 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-giao-text-secondary hover:text-giao-text text-xs font-medium giao-press cursor-pointer"
              >
                {locale === 'chs' ? '← 返回扫描 / 导入' : '← Back to Scan'}
              </button>
              <div>
                <h2 className="text-sm font-medium text-giao-text">{t.scanner.diffTitle}</h2>
                <div className="text-xs text-giao-text-muted mt-0.5 giao-num">
                  {localizeCaptureSourceName(pendingDiffSource, locale)} ·{' '}
                  {pendingDiff.captureSessionId && (
                    <span>
                      {locale === 'chs'
                        ? `角色 ${useAppStore.getState().pendingExtraGood?.characters?.length ?? 0} · 武器 ${useAppStore.getState().pendingExtraGood?.weapons?.length ?? 0} · `
                        : `Characters ${useAppStore.getState().pendingExtraGood?.characters?.length ?? 0} · Weapons ${useAppStore.getState().pendingExtraGood?.weapons?.length ?? 0} · `}
                    </span>
                  )}
                  {locale === 'chs'
                    ? `现有 ${pendingDiff.totalExisting} 件 → 扫描/导入 ${pendingDiff.totalIncoming} 件`
                    : `Existing ${pendingDiff.totalExisting} → Incoming ${pendingDiff.totalIncoming}`}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={mergingDiff}
                onClick={() => setPendingDiff(null)}
                className="h-8 px-3 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-giao-text-secondary hover:text-giao-text text-xs font-medium giao-press cursor-pointer flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {t.scanner.clearDiff}
              </button>
              <button
                type="button"
                disabled={mergingDiff}
                onClick={() => void mergePending()}
                className="amg-primary-btn h-8 px-3.5 rounded-lg text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {mergingDiff ? (locale === 'chs' ? '正在合并…' : 'Merging…') : t.scanner.mergeBtn}
              </button>
            </div>
          </div>

          {/* Diff Category Underline Tabs */}
          <div className="px-6 border-b border-giao-hairline flex flex-wrap gap-5 text-xs bg-giao-panel/25">
            {(
              [
                ['all', t.scanner.tabAll, pendingDiff.items.length],
                ['added', t.scanner.tabAdded, pendingDiff.addedCount],
                ['upgraded', t.scanner.tabUpgraded, pendingDiff.upgradedCount],
                ['state_changed', t.scanner.tabState, pendingDiff.stateChangedCount],
                ['missing', t.scanner.tabMissing, pendingDiff.missingCount],
                ['unchanged', t.scanner.tabUnchanged, pendingDiff.unchangedCount],
              ] as const
            ).map(([tabId, label, count]) => (
              <button
                key={tabId}
                type="button"
                onClick={() => setDiffTab(tabId)}
                className={`py-2.5 border-b-2 font-medium transition-colors duration-150 cursor-pointer ${
                  diffTab === tabId
                    ? 'border-giao-primary text-giao-text'
                    : 'border-transparent text-giao-text-muted hover:text-giao-text-secondary'
                }`}
              >
                {label} <span className="giao-num ml-1 opacity-75">({count})</span>
              </button>
            ))}
          </div>

          <div className="flex-1 px-6 py-4 space-y-3">
            {pendingDiff.missingCount > 0 && (
              <div className="px-3.5 py-2 rounded-lg bg-giao-accent/10 border border-giao-accent/25 text-xs text-giao-accent flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-giao-accent shrink-0" />
                <span>{t.scanner.missingSafeNote}</span>
              </div>
            )}

            {/* Diff Item Rows (Hairline-divided precision list inside flat surface) */}
            <div className="amg-surface rounded-xl border border-giao-hairline divide-y divide-giao-hairline overflow-hidden">
              {(diffShowAll ? filteredDiffItems : filteredDiffItems.slice(0, DIFF_ROW_CAP)).map((item) => {
                const art = overridesByDiffId[item.diffId] ?? item.incoming ?? item.existing
                if (!art) return null
                const isMissing = item.kind === 'missing'
                const isChecked = isMissing
                  ? Boolean(item.existingId && deleteMissingIds.has(item.existingId))
                  : !excludedDiffIds.has(item.diffId)
                const hasWarnings = (item.scanMeta?.warnings?.length ?? 0) > 0
                const isEditingThis = editingDiffId === item.diffId

                const patchOverride = (patch: Partial<IArtifact>) => {
                  setOverridesByDiffId((prev) => ({
                    ...prev,
                    [item.diffId]: { ...art, ...patch },
                  }))
                }

                return (
                  <div
                    key={item.diffId}
                    className="px-4 py-3 hover:bg-giao-card-hover/55 transition-colors duration-150 space-y-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {item.kind !== 'unchanged' && (
                          <input
                            type="checkbox"
                            checked={isChecked}
                            className="accent-giao-primary"
                            onChange={(e) => {
                              if (isMissing && item.existingId) {
                                setDeleteMissingIds((prev) => {
                                  const next = new Set(prev)
                                  if (e.target.checked) next.add(item.existingId!)
                                  else next.delete(item.existingId!)
                                  return next
                                })
                              } else {
                                setExcludedDiffIds((prev) => {
                                  const next = new Set(prev)
                                  if (e.target.checked) next.delete(item.diffId)
                                  else next.add(item.diffId)
                                  return next
                                })
                              }
                            }}
                          />
                        )}
                        {item.scanMeta?.thumbnailBase64 ? (
                          <img
                            src={`data:image/png;base64,${item.scanMeta.thumbnailBase64}`}
                            alt="scan crop"
                            className="w-11 h-11 rounded-lg object-cover border border-giao-hairline-strong shrink-0"
                          />
                        ) : (
                          <img
                            src={safeArtifactIcon(art.setKey, art.slotKey)}
                            alt={art.setKey}
                            className="w-10 h-10 rounded-lg object-contain bg-giao-input border border-giao-hairline p-0.5 shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`text-xs font-medium px-1.5 py-0.5 rounded border ${kindBadge(
                                item.kind
                              )}`}
                            >
                              {kindLabel(item.kind)}
                            </span>
                            <span className="font-medium text-giao-text">
                              {getSetName(gameNames, art.setKey, locale)} ·{' '}
                              {getSlotName(gameNames, art.slotKey, locale)}
                            </span>
                            <span className="giao-num font-medium text-giao-silver">
                              {item.kind === 'upgraded' && item.existing
                                ? `+${item.existing.level} → +${art.level}`
                                : `+${art.level}`}
                            </span>
                            <span className="text-giao-text-secondary">
                              {getStatName(gameNames, art.mainStatKey, locale)}
                            </span>
                            {art.location && (
                              <span className="text-xs text-giao-accent">
                                @{getCharName(gameNames, art.location, locale)}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1.5 text-xs">
                            {art.substats
                              .filter((s) => s.key)
                              .map((s, idx) => (
                                <span
                                  key={`${s.key}-${idx}`}
                                  className="inline-flex items-baseline gap-1.5 giao-num"
                                >
                                  <span className="text-giao-text-muted">{getStatName(gameNames, s.key, locale)}</span>
                                  <span className="text-giao-silver font-medium">+{formatStatValue(s.key, s.value)}</span>
                                </span>
                              ))}
                          </div>
                          {hasWarnings && (
                            <div className="mt-1.5 flex items-center gap-1 text-xs text-giao-warning">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {item.scanMeta!.warnings!
                                  .map((w) => localizeScannerWarning(w, locale, gameNames))
                                  .join(locale === 'chs' ? '；' : '; ')}
                              </span>
                            </div>
                          )}
                          {item.ambiguousUpgrade && item.upgradeCandidates && item.upgradeCandidates.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                              <span className="px-2 py-0.5 rounded bg-giao-warning/15 border border-giao-warning/40 text-giao-warning font-medium">
                                {locale === 'chs' ? '强化匹配待确认' : 'Ambiguous Upgrade'}
                              </span>
                              <PrecisionSelect
                                variant="well"
                                value={upgradeBindingsByDiffId[item.diffId] ?? ''}
                                onChange={(e) => {
                                  const val = e.target.value
                                  setUpgradeBindingsByDiffId((prev) => {
                                    const next = { ...prev }
                                    if (val) next[item.diffId] = val
                                    else delete next[item.diffId]
                                    return next
                                  })
                                }}
                                className="h-7 text-xs"
                              >
                                <option value="">
                                  {locale === 'chs' ? '作为新圣遗物入库（不覆盖旧件）' : 'Add as new artifact (safe)'}
                                </option>
                                {item.upgradeCandidates.map((cand) => (
                                  <option key={cand.existingId} value={cand.existingId}>
                                    {locale === 'chs'
                                      ? `覆盖旧件：+${cand.existing.level} (${cand.existing.substats.filter((s) => s.key).map((s) => `${getStatName(gameNames, s.key, locale)}+${formatStatValue(s.key, s.value)}`).join(' / ')})`
                                      : `Upgrade existing +${cand.existing.level} (${cand.existingId})`}
                                  </option>
                                ))}
                              </PrecisionSelect>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {item.scanMeta?.confidence !== undefined && (
                          <span className="giao-num text-xs text-giao-text-muted">
                            {t.scanner.confidence}: {(item.scanMeta.confidence * 100).toFixed(0)}%
                          </span>
                        )}
                        {item.incoming && (
                          <button
                            type="button"
                            onClick={() =>
                              setEditingDiffId(isEditingThis ? null : item.diffId)
                            }
                            className="h-7 px-2.5 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-giao-text-secondary hover:text-giao-text text-xs font-medium transition-colors duration-150 cursor-pointer"
                          >
                            {isEditingThis
                              ? locale === 'chs'
                                ? '收起修正'
                                : 'Done'
                              : locale === 'chs'
                                ? '微调'
                                : 'Edit'}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Inline OCR Quick-Fix Editor */}
                    {isEditingThis && (
                      <div className="pt-2.5 border-t border-giao-hairline grid grid-cols-1 md:grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => setDiffSetPickerDiffId(item.diffId)}
                          className={`px-2.5 h-8 rounded-lg border flex items-center gap-2 text-left cursor-pointer hover:border-giao-primary transition-colors ${inputBg}`}
                        >
                          <img
                            src={safeArtifactIcon(art.setKey, art.slotKey)}
                            alt={art.setKey}
                            className="w-5 h-5 rounded object-contain bg-giao-canvas shrink-0"
                          />
                          <span className="truncate flex-1">{getSetName(gameNames, art.setKey, locale)}</span>
                          <span className="text-xs text-giao-primary shrink-0">
                            {locale === 'chs' ? '更换' : 'Set'}
                          </span>
                        </button>
                        <PrecisionSelect
                          variant="well"
                          wrapperClassName="w-full"
                          value={art.mainStatKey}
                          onChange={(e) =>
                            patchOverride({ mainStatKey: e.target.value as MainStatKey })
                          }
                          className="h-8 text-xs"
                        >
                          {artSlotMainKeys[art.slotKey].map((mk) => (
                            <option key={mk} value={mk}>
                              {getStatName(gameNames, mk, locale)}
                            </option>
                          ))}
                        </PrecisionSelect>
                        <input
                          type="number"
                          min={0}
                          max={20}
                          value={art.level}
                          onMouseDown={(e) => {
                            if (document.activeElement !== e.currentTarget) {
                              e.currentTarget.dataset.selectOnMouseUp = '1'
                            }
                          }}
                          onFocus={(e) => e.currentTarget.select()}
                          onMouseUp={(e) => {
                            if (e.currentTarget.dataset.selectOnMouseUp === '1') {
                              delete e.currentTarget.dataset.selectOnMouseUp
                              e.preventDefault()
                              e.currentTarget.select()
                            }
                          }}
                          onChange={(e) =>
                            patchOverride({
                              level: Math.max(0, Math.min(20, Number(e.target.value))),
                            })
                          }
                          className={`px-2.5 h-8 rounded-lg border giao-num ${inputBg}`}
                        />
                        <div className="md:col-span-3 grid grid-cols-2 md:grid-cols-4 gap-2">
                          {[0, 1, 2, 3].map((idx) => {
                            const sub = art.substats[idx] ?? { key: '', value: 0 }
                            return (
                              <div key={idx} className="studio-inspector-strip flex items-center">
                                <PrecisionSelect
                                  variant="cell"
                                  value={sub.key}
                                  onChange={(e) => {
                                    const nextSubs = [...art.substats]
                                    while (nextSubs.length <= idx) nextSubs.push({ key: '', value: 0 })
                                    nextSubs[idx] = {
                                      ...nextSubs[idx]!,
                                      key: e.target.value as SubstatKey | '',
                                    }
                                    patchOverride({ substats: nextSubs })
                                  }}
                                  className="flex-1 min-w-0 h-8 text-xs"
                                >
                                  <option value="">--</option>
                                  {allSubstatKeys
                                    .filter((k) => k !== art.mainStatKey)
                                    .map((k) => (
                                      <option key={k} value={k}>
                                        {getStatName(gameNames, k, locale)}
                                      </option>
                                    ))}
                                </PrecisionSelect>
                                <input
                                  type="number"
                                  step="0.1"
                                  value={sub.value}
                                  onMouseDown={(e) => {
                                    if (document.activeElement !== e.currentTarget) {
                                      e.currentTarget.dataset.selectOnMouseUp = '1'
                                    }
                                  }}
                                  onFocus={(e) => e.currentTarget.select()}
                                  onMouseUp={(e) => {
                                    if (e.currentTarget.dataset.selectOnMouseUp === '1') {
                                      delete e.currentTarget.dataset.selectOnMouseUp
                                      e.preventDefault()
                                      e.currentTarget.select()
                                    }
                                  }}
                                  onChange={(e) => {
                                    const nextSubs = [...art.substats]
                                    while (nextSubs.length <= idx) nextSubs.push({ key: '', value: 0 })
                                    nextSubs[idx] = {
                                      ...nextSubs[idx]!,
                                      value: Number(e.target.value),
                                    }
                                    patchOverride({ substats: nextSubs })
                                  }}
                                  className="w-16 px-2 h-8 bg-transparent text-right text-giao-text giao-num text-xs outline-none"
                                />
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
            {!diffShowAll && filteredDiffItems.length > DIFF_ROW_CAP && (
              <div className="px-3.5 py-2.5 rounded-xl border border-giao-warning/35 bg-giao-warning/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-giao-warning">
                  {locale === 'chs'
                    ? `仅显示前 ${DIFF_ROW_CAP} / ${filteredDiffItems.length} 条，合并仍按全部勾选状态执行`
                    : `Showing first ${DIFF_ROW_CAP} of ${filteredDiffItems.length}. Merge still uses every selected row.`}
                </span>
                <button
                  type="button"
                  onClick={() => setDiffShowAll(true)}
                  className="h-7 px-2.5 rounded-lg border border-giao-warning/50 bg-giao-warning/15 hover:bg-giao-warning/25 text-giao-warning font-medium cursor-pointer"
                >
                  {locale === 'chs' ? '显示全部' : 'Show all'}
                </button>
              </div>
            )}
          </div>
          <div className="sticky bottom-0 px-6 py-3 border-t border-giao-hairline bg-giao-panel/90 flex items-center justify-between gap-3 shrink-0">
            <span className="text-xs text-giao-text-muted giao-num">
              {locale === 'chs'
                ? `待入库：新增 ${pendingDiff.addedCount} · 升级 ${pendingDiff.upgradedCount} · 变更 ${pendingDiff.stateChangedCount}`
                : `Ready: +${pendingDiff.addedCount} · ↑${pendingDiff.upgradedCount} · Δ${pendingDiff.stateChangedCount}`}
            </span>
            <button
              type="button"
              disabled={mergingDiff}
              onClick={() => void mergePending()}
              className="amg-primary-btn h-8 px-3.5 rounded-lg text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {mergingDiff ? (locale === 'chs' ? '正在合并…' : 'Merging…') : t.scanner.mergeBtn}
            </button>
          </div>
        </div>
      )}

      {diffSetPickerDiffId && pendingDiff && (() => {
        const targetItem = pendingDiff.items.find((x) => x.diffId === diffSetPickerDiffId)
        const baseIncoming = targetItem?.incoming
        const currentArt = baseIncoming ? { ...baseIncoming, ...(overridesByDiffId[diffSetPickerDiffId] ?? {}) } : undefined
        return (
          <ArtifactSetFilterModal
            open
            locale={locale}
            gameNames={gameNames}
            artifacts={dbArtifacts}
            mode="single"
            selectedSets={[]}
            onChange={() => {}}
            selectedSingle={currentArt?.setKey ?? ''}
            onSelectSingle={(sk) => {
              if (!sk || !currentArt) return
              setOverridesByDiffId((prev) => ({
                ...prev,
                [diffSetPickerDiffId]: { ...currentArt, setKey: sk },
              }))
            }}
            title={locale === 'chs' ? '修正扫描圣遗物套装' : 'Fix Scanned Artifact Set'}
            onClose={() => setDiffSetPickerDiffId(null)}
          />
        )
      })()}
    </div>
  )
}
