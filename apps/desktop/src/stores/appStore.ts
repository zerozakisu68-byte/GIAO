let diffRequestEpoch = 0
import { create } from 'zustand'
import type {
  ApplyDiffOptions,
  ArtifactDiffSummary,
  ArtifactSlotKey,
  CharacterKey,
  CondCatalogMap,
  DatabaseSlotMeta,
  GameNamesBundle,
  IArtifact,
  ICachedArtifact,
  ICachedCharacter,
  ICachedWeapon,
  ICharacter,
  IWeapon,
  SavedCharacterBuild,
  SavedTeamPreset,
  SnapshotMeta,
  UiLocale,
} from '@giao/go-bridge'
import { setBetaAssetManifest } from '../utils/gameDisplay'
import { localizeRuntimeError, stripIpcErrorPrefix } from '../i18n/runtimeMessages'
import type { AppInfo, SlotDamage, SlotOverviewPayload } from '../../electron/types'

export type NavTab = 'dashboard' | 'artifacts' | 'roster' | 'optimizer' | 'scanner' | 'databases'

export interface ToastMessage {
  id: number
  kind: 'info' | 'success' | 'error'
  text: string
  details?: string
  action?: ToastAction
}

export interface ToastAction {
  label: string
  run: () => void
}

interface AppStore {
  initialized: boolean
  loading: boolean
  activeTab: NavTab
  locale: UiLocale

  appInfo: AppInfo | null
  gameNames: GameNamesBundle | null
  condCatalog: CondCatalogMap | null

  optimizerEpoch: number
  activeSlotId: string
  slots: DatabaseSlotMeta[]
  snapshots: SnapshotMeta[]
  artifacts: ICachedArtifact[]
  characters: ICachedCharacter[]
  weapons: ICachedWeapon[]
  teams: SavedTeamPreset[]
  builds: SavedCharacterBuild[]
  /** Set while the active slot's inventory file is corrupt or missing (086); inventory-based pages show a recovery card instead. */
  slotDamage: SlotDamage | null
  pendingFocusCharKey: CharacterKey | null

  pendingDiff: ArtifactDiffSummary | null
  mergingDiff: boolean
  pendingDiffSource: string
  pendingExtraGood: { characters?: ICharacter[]; weapons?: IWeapon[]; teams?: SavedTeamPreset[]; builds?: SavedCharacterBuild[] } | null
  captureMergeSeq: number

  toasts: ToastMessage[]

  setActiveTab: (tab: NavTab) => void
  jumpToOptimizerChar: (charKey: CharacterKey) => void
  clearPendingFocusChar: () => void
  toggleLocale: () => void
  setLocale: (locale: UiLocale) => void
  pushToast: (kind: ToastMessage['kind'], text: string, action?: ToastAction) => void
  dismissToast: (id: number) => void

  bootstrap: () => Promise<void>
  applyOverview: (overview: SlotOverviewPayload) => void

  createSlot: (name: string) => Promise<void>
  renameSlot: (slotId: string, name: string) => Promise<void>
  deleteSlot: (slotId: string) => Promise<void>
  switchSlot: (slotId: string) => Promise<void>
  createSnapshot: (reason: string) => Promise<void>
  restoreSnapshot: (snapshotId: string) => Promise<void>

  upsertArtifact: (artifact: IArtifact, existingId?: string) => Promise<void>
  deleteArtifacts: (ids: string[]) => Promise<void>
  batchUpdateArtifacts: (
    ids: string[],
    patch: { lock?: boolean; astralMark?: boolean; location?: string }
  ) => Promise<void>
  applyBuildToCharacter: (
    charKey: CharacterKey,
    artifactIds: Record<ArtifactSlotKey, string>,
    weaponId?: string,
    expectedSlotId?: string
  ) => Promise<void>
  saveTeamPreset: (
    preset: Omit<SavedTeamPreset, 'id' | 'updatedAt'> & { id?: string },
    options?: { silent?: boolean; slotId?: string }
  ) => Promise<SavedTeamPreset[]>
  deleteTeamPreset: (teamId: string, options?: { onRestored?: (preset: SavedTeamPreset) => void }) => Promise<void>
  saveCharacterBuild: (
    build: Omit<SavedCharacterBuild, 'id' | 'updatedAt'> & { id?: string }
  ) => Promise<SavedCharacterBuild[]>
  deleteCharacterBuild: (buildId: string) => Promise<void>
  upsertCharacter: (character: ICharacter, options?: { silent?: boolean; slotId?: string }) => Promise<void>
  upsertWeapon: (weapon: IWeapon, existingId?: string) => Promise<void>
  deleteWeapon: (id: string) => Promise<void>

  setPendingDiff: (
    diff: ArtifactDiffSummary | null,
    source?: string,
    extraGood?: { characters?: ICharacter[]; weapons?: IWeapon[]; teams?: SavedTeamPreset[]; builds?: SavedCharacterBuild[] } | null
  ) => void
  pickGoodFileForDiff: () => Promise<void>
  parseGoodTextForDiff: (rawJson: string) => Promise<void>
  commitPendingDiff: (options: ApplyDiffOptions) => Promise<void>
  importGoodToNewSlot: () => Promise<void>
  exportGoodFile: () => Promise<void>
  copyGoodClipboard: (options?: { quietSuccess?: boolean }) => Promise<void>
  exportDiagnostics: () => Promise<void>
}

let toastSeq = 0
/** Error toasts the user saw this session (newest last), for the diagnostic bundle. */
const recentErrors: { time: string; text: string; details?: string }[] = []

/** Renderer-side context for a bug report: where the user is, UI prefs, recent errors; no inventory. */
export function collectRendererDiagnostics(state: Pick<AppStore, 'activeTab' | 'locale' | 'activeSlotId' | 'artifacts' | 'characters' | 'weapons' | 'teams' | 'builds' | 'pendingDiff' | 'slotDamage' | 'appInfo'>) {
  const storage: Record<string, unknown> = {}
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key || !key.startsWith('giao')) continue
      const raw = localStorage.getItem(key) ?? ''
      try { storage[key] = JSON.parse(raw) } catch { storage[key] = raw }
    }
  } catch { /* storage unavailable */ }
  return {
    activeTab: state.activeTab,
    locale: state.locale,
    activeSlotId: state.activeSlotId,
    counts: {
      artifacts: state.artifacts.length,
      characters: state.characters.length,
      weapons: state.weapons.length,
      teams: state.teams.length,
      builds: state.builds.length,
    },
    pendingDiff: state.pendingDiff ? { totalExisting: state.pendingDiff.totalExisting, totalIncoming: state.pendingDiff.totalIncoming, addedCount: state.pendingDiff.addedCount } : null,
    slotDamage: state.slotDamage,
    betaWarning: state.appInfo?.betaWarning ?? null,
    viewport: { width: window.innerWidth, height: window.innerHeight, devicePixelRatio: window.devicePixelRatio },
    recentErrors: [...recentErrors],
    localStorage: storage,
  }
}
// Toasts that offer an action (undo) stay up a little longer so there is time to reach the button.
export const UNDO_TOAST_MS = 6500
let characterWriteSeq = 0
const LOCALE_STORAGE_KEY = 'giao.locale.v1'

function readSavedLocale(): UiLocale | null {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(LOCALE_STORAGE_KEY) : null
    return raw === 'chs' || raw === 'en' ? raw : null
  } catch {
    return null
  }
}

function persistLocale(locale: UiLocale): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LOCALE_STORAGE_KEY, locale)
    }
  } catch {
    // Ignore restricted storage contexts
  }
}

function syncLocaleSideEffects(locale: UiLocale): void {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = locale === 'chs' ? 'zh-CN' : 'en'
    document.title =
      locale === 'chs'
        ? 'GIAO — 原神圣遗物桌面优化器'
        : 'GIAO — Genshin Artifact Desktop Optimizer'
  }
  try {
    window.giao?.setLocale?.(locale)
  } catch {
    // Ignore in headless/unit-test environments without preload
  }
}

// An undo from a toast must restore into the save slot the item was deleted from.
function undoStillApplies(slotId: string, isChs: boolean): boolean {
  const store = useAppStore.getState()
  if (store.activeSlotId === slotId) return true
  store.pushToast('info', isChs ? '已切换存档，无法撤销上一次删除' : 'Switched save slot; the last delete can no longer be undone')
  return false
}

export const useAppStore = create<AppStore>((set, get) => ({
  initialized: false,
  loading: false,
  activeTab: 'dashboard',
  locale: readSavedLocale() ?? 'chs',

  appInfo: null,
  gameNames: null,
  condCatalog: null,

  optimizerEpoch: 0,
  activeSlotId: 'default',
  slots: [],
  snapshots: [],
  artifacts: [],
  characters: [],
  weapons: [],
  teams: [],
  builds: [],
  slotDamage: null,
  pendingFocusCharKey: null,

  pendingDiff: null,
  mergingDiff: false,
  pendingDiffSource: '',
  pendingExtraGood: null,
  captureMergeSeq: 0,

  toasts: [],

  setActiveTab: (tab) => set({ activeTab: tab }),
  jumpToOptimizerChar: (charKey) => set({ pendingFocusCharKey: charKey, activeTab: 'optimizer' }),
  clearPendingFocusChar: () => set({ pendingFocusCharKey: null }),

  toggleLocale: () => {
    const next: UiLocale = get().locale === 'chs' ? 'en' : 'chs'
    persistLocale(next)
    syncLocaleSideEffects(next)
    set({ locale: next })
  },

  setLocale: (locale) => {
    persistLocale(locale)
    syncLocaleSideEffects(locale)
    set({ locale })
  },

  pushToast: (kind, text, action) => {
    const id = ++toastSeq
    const isChs = get().locale === 'chs'
    // IPC failures arrive as "Error invoking remote method '…': Error: …"; only the message itself is for the user.
    if (kind === 'error') text = stripIpcErrorPrefix(text)
    let displayText = kind === 'error' && !isChs ? localizeRuntimeError(text, 'en') : text
    const details = kind === 'error' && isChs && /[A-Za-z]{4,}/.test(displayText) && !/[\u4e00-\u9fff]/.test(displayText) ? displayText : undefined
    if (isChs && details) {
      displayText = /timeout|timed out/i.test(details) ? '操作超时，请重试；扫描时请检查游戏窗口是否可正常识别。' : /snapshot|gzip|json/i.test(details) ? '存档或快照读取失败，请检查文件是否完整。' : /worker|optimizer/i.test(details) ? '优化计算失败，请检查角色、武器与目标设置后重试。' : /scanner|python/i.test(details) ? '扫描器运行失败，请检查扫描环境后重试。' : '操作失败，请查看诊断详情。'
    }
    if (kind === 'error') {
      recentErrors.push({ time: new Date().toISOString(), text, ...(details ? { details } : {}) })
      if (recentErrors.length > 30) recentErrors.shift()
    }
    set((s) => ({ toasts: [...s.toasts.slice(-4), { id, kind, text: displayText, details, action }] }))
    setTimeout(() => {
      get().dismissToast(id)
    }, action ? UNDO_TOAST_MS : 4500)
  },

  dismissToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  applyOverview: (overview) => {
    set({
      activeSlotId: overview.activeSlotId,
      slots: overview.slots,
      snapshots: overview.snapshots,
      artifacts: overview.artifacts,
      characters: overview.characters,
      weapons: overview.weapons,
      teams: overview.teams ?? [],
      builds: overview.builds ?? [],
      slotDamage: overview.slotDamage ?? null,
    })
    for (const warning of overview.warnings ?? []) {
      const localized = get().locale === 'chs' ? warning : localizeRuntimeError(warning, 'en')
      if (!get().toasts.some(t => t.text === localized)) get().pushToast('error', localized)
    }
  },

  bootstrap: async () => {
    if (get().initialized) return
    set({ loading: true })
    try {
      const [appInfo, gameNames, condCatalog, overview] = await Promise.all([
        window.giao.getAppInfo(),
        window.giao.getGameNames(),
        window.giao.getCondCatalog(),
        window.giao.getCurrentState(),
      ])
      setBetaAssetManifest(appInfo.betaPack?.assets ?? null)
      const resolvedLocale = readSavedLocale() ?? appInfo.defaultLocale
      syncLocaleSideEffects(resolvedLocale)
      set({
        initialized: true,
        loading: false,
        appInfo,
        gameNames,
        condCatalog,
        locale: resolvedLocale,
      })
      get().applyOverview(overview)
    } catch (err) {
      set({ loading: false })
      get().pushToast('error', err instanceof Error ? err.message : String(err))
    }
  },

  createSlot: async (name) => {
    const overview = await window.giao.createSlot(name)
    get().applyOverview(overview)
    get().pushToast('success', get().locale === 'chs' ? `已新建并切换存档「${name}」` : `Created slot "${name}"`)
  },

  renameSlot: async (slotId, name) => {
    const overview = await window.giao.renameSlot(slotId, name)
    get().applyOverview(overview)
  },

  deleteSlot: async (slotId) => {
    try {
      const overview = await window.giao.deleteSlot(slotId)
      get().applyOverview(overview)
      get().pushToast('info', get().locale === 'chs' ? '已删除存档槽位' : 'Deleted slot')
    } catch (err) {
      get().pushToast('error', err instanceof Error ? err.message : String(err))
    }
  },

  switchSlot: async (slotId) => {
    const overview = await window.giao.switchSlot(slotId)
    get().applyOverview(overview)
    set({ pendingDiff: null, pendingExtraGood: null })
  },

  createSnapshot: async (reason) => {
    const { snapshots } = await window.giao.createSnapshot(reason)
    set({ snapshots })
    get().pushToast('success', get().locale === 'chs' ? '已创建安全快照' : 'Safety snapshot created')
  },

  restoreSnapshot: async (snapshotId) => {
    const { state, betaRestored, safetySnapshot, preservedDamagedFile } = await window.giao.restoreSnapshot(snapshotId)
    get().applyOverview(state)
    set((s) => ({
      optimizerEpoch: s.optimizerEpoch + 1,
      pendingDiff: null,
      pendingExtraGood: null,
      captureMergeSeq: s.captureMergeSeq + 1,
    }))
    const isChs = get().locale === 'chs'
    if (!safetySnapshot) {
      // Restored over a damaged slot: there was nothing readable to back up, but a corrupt file was kept aside.
      const count = state.artifacts.length
      const kept = preservedDamagedFile ? preservedDamagedFile.split(/[\\/]/).pop() : ''
      get().pushToast(
        'success',
        isChs
          ? `已从快照恢复（${count} 件圣遗物）${kept ? `；损坏文件已另存为 ${kept}` : ''}`
          : `Restored from snapshot (${count} artifacts)${kept ? `; the damaged file was kept as ${kept}` : ''}`
      )
      return
    }
    get().pushToast(
      'success',
      isChs
        ? (betaRestored === false ? '已回滚旧版快照；该快照不含新增角色/武器/圣遗物的数据，现有这部分数据已保留。' : '已回滚完整快照，并保留了回滚前安全备份。')
        : 'Snapshot restored (pre-rollback backup saved)'
    )
  },

  upsertArtifact: async (artifact, existingId) => {
    const slotId = get().activeSlotId, epoch = diffRequestEpoch
    const { state } = await window.giao.upsertArtifact(artifact, existingId, slotId)
    if (epoch !== diffRequestEpoch || get().activeSlotId !== slotId || state.activeSlotId !== slotId) return
    get().applyOverview(state)
    get().pushToast('success', get().locale === 'chs' ? '圣遗物已保存' : 'Artifact saved')
  },

  deleteArtifacts: async (ids) => {
    const slotId = get().activeSlotId, epoch = diffRequestEpoch
    const state = await window.giao.deleteArtifacts(ids, slotId)
    if (epoch !== diffRequestEpoch || get().activeSlotId !== slotId || state.activeSlotId !== slotId) return
    get().applyOverview(state)
    get().pushToast('info', get().locale === 'chs' ? `已删除 ${ids.length} 件圣遗物（已自动快照）` : `Deleted ${ids.length} artifacts`)
  },

  batchUpdateArtifacts: async (ids, patch) => {
    const slotId = get().activeSlotId, epoch = diffRequestEpoch
    const state = await window.giao.batchUpdateArtifacts(ids, patch, slotId)
    if (epoch !== diffRequestEpoch || get().activeSlotId !== slotId || state.activeSlotId !== slotId) return
    get().applyOverview(state)
  },

  applyBuildToCharacter: async (charKey, artifactIds, weaponId, expectedSlotId) => {
    const slotId = expectedSlotId ?? get().activeSlotId
    if (get().activeSlotId !== slotId) return
    const { state } = await window.giao.applyBuildToCharacter(charKey, artifactIds, weaponId, slotId)
    if (get().activeSlotId !== slotId) return
    get().applyOverview(state)
    get().pushToast(
      'success',
      get().locale === 'chs' ? '已装备至角色库，并同步当前队伍（已创建安全快照）' : 'Equipped in character library and synced to current team (safety snapshot created)'
    )
  },

  saveTeamPreset: async (preset, options) => {
    const slotId = options?.slotId ?? get().activeSlotId
    if (slotId !== get().activeSlotId) return []
    const teams = await window.giao.saveTeam(preset, slotId)
    if (get().activeSlotId !== slotId) return teams
    set({ teams })
    if (!options?.silent) {
      get().pushToast(
        'success',
        get().locale === 'chs' ? `已保存队伍方案「${preset.name}」` : `Saved team "${preset.name}"`
      )
    }
    return teams
  },

  deleteTeamPreset: async (teamId, options) => {
    const slotId = get().activeSlotId
    const deleted = get().teams.find((t) => t.id === teamId)
    const teams = await window.giao.deleteTeam(teamId)
    set({ teams })
    const isChs = get().locale === 'chs'
    const undo = deleted && {
      label: isChs ? '撤销' : 'Undo',
      run: () => {
        if (!undoStillApplies(slotId, isChs)) return
        // saveTeam keeps the preset's id, so the restored team is the same object as before.
        get().saveTeamPreset(deleted, { slotId, silent: true }).then(() => {
          if (get().activeSlotId !== slotId) return
          options?.onRestored?.(deleted)
          get().pushToast('success', isChs ? `已恢复队伍方案「${deleted.name}」` : `Restored team "${deleted.name}"`)
        }, (err) => get().pushToast('error', String(err instanceof Error ? err.message : err)))
      },
    }
    get().pushToast('info', isChs ? '已删除队伍方案' : 'Deleted team preset', undo || undefined)
  },

  saveCharacterBuild: async (build) => {
    const builds = await window.giao.saveBuild(build)
    set({ builds })
    get().pushToast(
      'success',
      get().locale === 'chs' ? `已保存配装方案「${build.name}」` : `Saved build "${build.name}"`
    )
    return builds
  },

  deleteCharacterBuild: async (buildId) => {
    const slotId = get().activeSlotId
    const deleted = get().builds.find((b) => b.id === buildId)
    const builds = await window.giao.deleteBuild(buildId)
    set({ builds })
    const isChs = get().locale === 'chs'
    const undo = deleted && {
      label: isChs ? '撤销' : 'Undo',
      run: () => {
        // Builds live in a save slot and saveBuild writes to the active one, so never undo into another slot.
        if (!undoStillApplies(slotId, isChs)) return
        // saveBuild keeps the build's id.
        window.giao.saveBuild(deleted).then((restored) => {
          if (get().activeSlotId !== slotId) return
          set({ builds: restored })
          get().pushToast('success', isChs ? `已恢复配装方案「${deleted.name}」` : `Restored build "${deleted.name}"`)
        }, (err) => get().pushToast('error', String(err instanceof Error ? err.message : err)))
      },
    }
    get().pushToast('info', isChs ? '已删除配装方案' : 'Deleted build', undo || undefined)
  },

  upsertCharacter: async (character, options) => {
    const slotId=options?.slotId ?? get().activeSlotId
    if(slotId!==get().activeSlotId) return
    const seq=++characterWriteSeq
    const existing=get().characters.find(c=>c.key===character.key)
    const cached={equippedArtifacts:{flower:'',plume:'',sands:'',goblet:'',circlet:''},equippedWeapon:'',...existing,...character}
    set(s=>({characters:[...s.characters.filter(c=>c.key!==character.key),cached]}))
    try {
      const state=await window.giao.upsertCharacter(character,slotId)
      if(seq!==characterWriteSeq || get().activeSlotId!==slotId || state.activeSlotId!==slotId) return
      get().applyOverview(state)
      if(!options?.silent) get().pushToast('success', get().locale==='chs'?'角色信息已更新':'Character updated')
    } catch(error) {
      if(seq===characterWriteSeq && get().activeSlotId===slotId) {
        const state=await window.giao.getCurrentState()
        if(get().activeSlotId===slotId && state.activeSlotId===slotId) get().applyOverview(state)
      }
      throw error
    }
  },

  upsertWeapon: async (weapon, existingId) => {
    const slotId = get().activeSlotId, epoch = diffRequestEpoch
    const state = await window.giao.upsertWeapon(weapon, existingId, slotId)
    if (epoch !== diffRequestEpoch || get().activeSlotId !== slotId || state.activeSlotId !== slotId) return
    get().applyOverview(state)
    get().pushToast('success', get().locale === 'chs' ? '武器信息已保存' : 'Weapon saved')
  },

  deleteWeapon: async (id) => {
    const slotId = get().activeSlotId, epoch = diffRequestEpoch
    const state = await window.giao.deleteWeapon(id, slotId)
    if (epoch !== diffRequestEpoch || get().activeSlotId !== slotId || state.activeSlotId !== slotId) return
    get().applyOverview(state)
    get().pushToast('info', get().locale === 'chs' ? '已删除武器' : 'Deleted weapon')
  },

  setPendingDiff: (diff, source = '', extraGood = null) =>
    set({ pendingDiff: diff, pendingDiffSource: source, pendingExtraGood: extraGood }),

  pickGoodFileForDiff: async () => {
    const slotId = get().activeSlotId, epoch = diffRequestEpoch
    try {
      const parsed = await window.giao.pickAndParseGOODFile()
      if (!parsed || slotId !== get().activeSlotId || epoch !== diffRequestEpoch) return
      set({
        pendingDiff: parsed.diff,
        pendingDiffSource: parsed.filePath ?? parsed.sourceName,
        pendingExtraGood: {
          characters: parsed.good.characters,
          weapons: parsed.good.weapons,
          teams: parsed.giao?.teams,
          builds: parsed.giao?.builds,
        },
        activeTab: 'scanner',
      })
      get().pushToast(
        'info',
        get().locale === 'chs'
          ? `已解析 ${parsed.diff.totalIncoming} 件圣遗物，请在 Diff 面板确认后合并`
          : `Parsed ${parsed.diff.totalIncoming} artifacts. Review diff before merging.`
      )
    } catch (err) {
      get().pushToast('error', err instanceof Error ? err.message : String(err))
    }
  },

  parseGoodTextForDiff: async (rawJson) => {
    const slotId = get().activeSlotId, epoch = diffRequestEpoch
    try {
      const parsed = await window.giao.parseGOODText(rawJson)
      if (slotId !== get().activeSlotId || epoch !== diffRequestEpoch) return
      set({
        pendingDiff: parsed.diff,
        pendingDiffSource: parsed.sourceName,
        pendingExtraGood: {
          characters: parsed.good.characters,
          weapons: parsed.good.weapons,
          teams: parsed.giao?.teams,
          builds: parsed.giao?.builds,
        },
      })
    } catch (err) {
      get().pushToast('error', err instanceof Error ? err.message : String(err))
    }
  },

  commitPendingDiff: async (options) => {
    if (get().mergingDiff) return
    const diff = get().pendingDiff
    if (!diff) return
    if (diff.sourceSlotId && diff.sourceSlotId !== get().activeSlotId) {
      throw new Error(
        get().locale === 'chs'
          ? '结果属于其他存档，请重新核对后再合并。'
          : 'This diff belongs to another database slot. Review again before merging.'
      )
    }
    const slotId = get().activeSlotId, epoch = diffRequestEpoch
    const extraGood = get().pendingExtraGood ?? undefined
    set({ mergingDiff: true })
    try {
      const { result, state } = await window.giao.applyDiffMerge(diff, options, extraGood)
      if (slotId !== get().activeSlotId || epoch !== diffRequestEpoch) return
      get().applyOverview(state)
      if (get().pendingDiff === diff) set((s) => ({
        pendingDiff: null,
        pendingDiffSource: '',
        pendingExtraGood: null,
        captureMergeSeq: diff.captureSessionId ? s.captureMergeSeq + 1 : s.captureMergeSeq,
      }))
      get().pushToast(
        'success',
        get().locale === 'chs'
          ? `合并完成：新增 ${result.added}、升级 ${result.upgraded}、状态变更 ${result.stateChanged}、删除 ${result.deleted}（已自动快照）`
          : `Merged: +${result.added} added, ${result.upgraded} upgraded, ${result.stateChanged} updated, ${result.deleted} deleted`
      )
      if (result.invalidBindings && result.invalidBindings.length > 0) {
        get().pushToast(
          'error',
          get().locale === 'chs'
            ? `已跳过 ${result.invalidBindings.length} 条无效或重复的强化绑定（未覆盖、未新增）`
            : `Skipped ${result.invalidBindings.length} invalid or duplicate upgrade binding(s)`
        )
      }
    } finally { set({ mergingDiff: false }) }
  },

  importGoodToNewSlot: async () => {
    try {
      const res = await window.giao.importGOODToNewSlot()
      if (!res) return
      get().applyOverview(res.state)
      set((s) => ({
        pendingDiff: null,
        pendingDiffSource: '',
        pendingExtraGood: null,
        optimizerEpoch: s.optimizerEpoch + 1,
      }))
      get().pushToast(
        'success',
        get().locale === 'chs'
          ? `已新建存档「${res.slot.name}」：导入 ${res.artifactCount} 件圣遗物、${res.weaponCount} 把武器、${res.teamCount} 支队伍`
          : `Created slot "${res.slot.name}": imported ${res.artifactCount} artifacts, ${res.weaponCount} weapons, ${res.teamCount} teams`
      )
    } catch (err) {
      get().pushToast('error', err instanceof Error ? err.message : String(err))
    }
  },

  exportGoodFile: async () => {
    let res: Awaited<ReturnType<typeof window.giao.exportGOODToFile>>
    try {
      res = await window.giao.exportGOODToFile()
    } catch (error) {
      const isChs = get().locale === 'chs'
      const message = localizeRuntimeError(stripIpcErrorPrefix(error instanceof Error ? error.message : String(error)), get().locale)
      get().pushToast('error', isChs ? `导出 GOOD 文件失败：${message}` : `GOOD export failed: ${message}`)
      return
    }
    if (!res) return
    const extraChs = [
      res.weaponCount ? `${res.weaponCount} 把武器` : '',
      res.teamCount ? `${res.teamCount} 支队伍` : '',
    ].filter(Boolean).join('、')
    const extraEn = [
      res.weaponCount ? `${res.weaponCount} weapons` : '',
      res.teamCount ? `${res.teamCount} teams` : '',
    ].filter(Boolean).join(', ')
    get().pushToast(
      'success',
      get().locale === 'chs'
        ? `已导出 ${res.artifactCount} 件圣遗物${extraChs ? `（含 ${extraChs}）` : ''}至 GOOD v3 文件`
        : `Exported ${res.artifactCount} artifacts${extraEn ? ` (${extraEn})` : ''} to GOOD v3 file`
    )
  },

  exportDiagnostics: async () => {
    const isChs = get().locale === 'chs'
    try {
      const res = await window.giao.exportDiagnostics(collectRendererDiagnostics(get()))
      if (!res) return
      const name = res.filePath.split(/[\/]/).pop() ?? res.filePath
      get().pushToast(
        'success',
        isChs
          ? `已导出诊断包 ${name}${res.includedSave ? '（含当前存档）' : ''}，反馈时请连同截图和问题描述一起附上`
          : `Saved ${name}${res.includedSave ? ' (with the active save)' : ''}. Attach it to your report with screenshots and a description.`
      )
    } catch (error) {
      const message = localizeRuntimeError(stripIpcErrorPrefix(error instanceof Error ? error.message : String(error)), get().locale)
      get().pushToast('error', isChs ? `导出诊断包失败：${message}` : `Diagnostic export failed: ${message}`)
    }
  },

  copyGoodClipboard: async (options) => {
    const res = await window.giao.copyGOODToClipboard()
    if (options?.quietSuccess) return
    const extraChs = [
      res.weaponCount ? `${res.weaponCount} 把武器` : '',
      res.teamCount ? `${res.teamCount} 支队伍` : '',
    ].filter(Boolean).join('、')
    const extraEn = [
      res.weaponCount ? `${res.weaponCount} weapons` : '',
      res.teamCount ? `${res.teamCount} teams` : '',
    ].filter(Boolean).join(', ')
    get().pushToast(
      'success',
      get().locale === 'chs'
        ? `已复制 GOOD v3（${res.artifactCount} 件圣遗物${extraChs ? `、${extraChs}` : ''}）到剪贴板`
        : `Copied GOOD v3 (${res.artifactCount} artifacts${extraEn ? `, ${extraEn}` : ''}) to clipboard`
    )
  },
}))

// An A → B → A switch still invalidates pending replies from the first visit to A.
useAppStore.subscribe((state, previous) => {
  if (state.activeSlotId !== previous.activeSlotId || state.optimizerEpoch !== previous.optimizerEpoch) {
    diffRequestEpoch++
    characterWriteSeq++
  }
})
