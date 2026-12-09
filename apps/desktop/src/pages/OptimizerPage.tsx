import { SolverStatusPanel } from '../components/optimizer/SolverStatusPanel'
import { ResultBuildSummary, ResultGainBar, ResultSetsRow } from '../components/optimizer/ResultBuildSummary'
import { ResultStatsStrip } from '../components/optimizer/ResultStatsStrip'
import { ResultAlternativesList } from '../components/optimizer/ResultAlternativesList'
import { summarizeOptimizerConstraints } from '../components/optimizer/OptimizerConstraintsPanel'
import { ResultBuildArtifactCard } from '../components/optimizer/ResultBuildArtifactCard'
import { clampWeaponAscension } from '../utils/weaponLevel'
import { CompareToolsMenu, CompareToolItem } from '../components/optimizer/CompareToolsMenu'
import { FeedbackButton } from '../components/common/FeedbackButton'
import { SlidingSegment } from '../components/common/SlidingSegment'
import { elementDotStyle, elementWashStyle } from '../utils/elementAccent'
import { buildFrameLabelMap } from '../utils/frameLabel'
import {MainStatCompareModal} from '../components/optimizer/MainStatCompareModal'
import { clampConditionalValue, limitConditionalDef } from '@giao/go-bridge'
import { hasStellarFieldProvider } from '@giao/go-bridge'
import { InvestmentModal } from '../components/optimizer/InvestmentModal'
import { ArtifactConditionsModal } from '../components/optimizer/ArtifactConditionsModal'
import { BuffPreviewVisibility } from '../components/optimizer/BuffPreviewVisibility'
import { normalizeTravelerKey, getMagicTeamStatus, MAGIC_QUALIFICATION_CONDITIONS, REVELATION_QUALIFICATION_CONDITIONS } from '@giao/go-bridge'
import { WeaponCompareModal } from '../components/optimizer/WeaponCompareModal'
import { ResultArtifactModal } from '../components/optimizer/ResultArtifactModal'
import { PageToolbar } from '../components/common/PageToolbar'
import { ToolbarMenu, ToolbarMenuHeading, ToolbarMenuItem, ToolbarMenuSeparator } from '../components/common/ToolbarMenu'
import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import {
  ArrowLeftRight,
  Bookmark,
  BookmarkPlus,
  ChartNoAxesColumn,
  CheckCircle2,
  FileText,
  FolderOpen,
  Plus,
  Save,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Trash2,
  TrendingUp,
  Users,
  X,
} from 'lucide-react'
import {
  allArtifactSlotKeys,
  allWeaponKeys,
  charKeyToLocCharKey,
  formulaDisplayElement,
  getAvailableReactionOptions,
  getSheetLocalizedConditionals as getBuiltinSheetConditionals,
  isConditionalTeamUnlocked,
  isConditionalUnlocked,
  isMoonsignCharacter,
  MELEE_WEAPON_TYPES,
  resolveArtifactSetPrefs,
  resolveCharacterDefaults,
  type ArtifactSetKey,
  type CharacterKey,
  type ConditionalInput,
  type ConditionalProbe,
  type CustomBonusBuffs,
  type CustomConstraintInput,
  type ElementKey,
  type FormulaTargetOption,
  type FullDamageSheetResponse,
  type ICachedArtifact,
  type ICharacter,
  type ICachedWeapon,
  type InspectFormulaResponse,
  type LiveTeammateStats,
  type LiveTeamSnapshotResponse,
  type LocalizedConditionalDef,
  type MainStatKey,
  type MultiOptFrame,
  type OptimizeArtifactsResponse,
  type OptimizeArtifactsRequest,
  type PandoStatFilter,
  type Progress,
  type ReactionMode,
  type SetSwapCompareRequest,
  type ReactionOptionInfo,
  type SavedCharacterBuild,
  type SavedMemberOptConfig,
  type SavedMultiOptFrame,
  type SavedTeamPreset,
  type Tag,
  type TeammateInput,
  type WeaponKey,
  type WeaponTypeKey,
} from '@giao/go-bridge'
import { EquipmentDetailsModal } from '../components/optimizer/EquipmentDetailsModal'
import { ArtifactSetPickerModal } from '../components/pickers/ArtifactSetPickerModal'
import {
  CharacterPickerModal,
  ELEMENT_META,
} from '../components/pickers/CharacterPickerModal'
import {
  formatFormulaDisplayName,
  FormulaPickerModal,
} from '../components/pickers/FormulaPickerModal'
import { WeaponPickerModal } from '../components/pickers/WeaponPickerModal'
import { TeamPickerModal } from '../components/pickers/TeamPickerModal'
import {
  BuffTriggerModal,
  type BuffModalResonanceItem,
  type BuffModalTeammateGroup,
} from '../components/pickers/BuffTriggerModal'
import { formatCharLevelAsc, LiveStatsPanel } from '../components/optimizer/LiveStatsPanel'
import { FullDamageSheetPanel } from '../components/optimizer/FullDamageSheetPanel'
import { FormulaDebugModal } from '../components/optimizer/FormulaDebugModal'
import type { FormulaExplainContext } from '../utils/formulaExplain'
import { MultiOptEditor } from '../components/optimizer/MultiOptEditor'
import { OptimizerConstraintsPanel } from '../components/optimizer/OptimizerConstraintsPanel'
import { SetSwapCompareModal } from '../components/optimizer/SetSwapCompareModal'
import { compareSourceCaption, CURRENT_BUILD_SOURCE, type CompareSource } from '../components/optimizer/CompareSource'
import {
  TeamBuffStudio,
  type TeamMemberState,
  type TeammateDisplaySlot,
} from '../components/optimizer/TeamBuffStudio'
import { getUiStrings } from '../i18n/uiStrings'
import { useAppStore } from '../stores/appStore'
import {
  getCharName,
  safeCharIcon,
} from '../utils/gameDisplay'
import { getSpecialReactionDisplayMeta } from '../utils/specialReactionMeta'

type SlotIndex = 0 | 1 | 2 | 3
const ALL_SLOTS: SlotIndex[] = [0, 1, 2, 3]

interface CustomConstraintRow {
  id: string
  formulaId: string
  label: string
  isPercentStat: boolean
  isMax: boolean
  valueStr: string
}

interface MemberOptConfig {
  targetMode: 'single' | 'multi'
  selectedFormulaId: string
  reaction: ReactionMode
  multiOptFrames: SavedMultiOptFrame[]
  setFilter2: ArtifactSetKey[]
  setFilter4: ArtifactSetKey[]
  allowRainbow: boolean
  allow2pc: boolean
  allow4pc: boolean
  allowRainbow3: boolean
  allowRainbow5: boolean
  sandsMains: MainStatKey[]
  gobletMains: MainStatKey[]
  circletMains: MainStatKey[]
  minER: string
  minCR: string
  minEM: string
  customConstraints?: CustomConstraintRow[]
}

const DEFAULT_OPT_CONFIG: MemberOptConfig = {
  targetMode: 'single',
  selectedFormulaId: '',
  reaction: 'none',
  multiOptFrames: [],
  setFilter2: [],
  setFilter4: [],
  allowRainbow: false,
  allow2pc: true,
  allow4pc: true,
  allowRainbow3: false,
  allowRainbow5: false,
  sandsMains: [],
  gobletMains: [],
  circletMains: [],
  minER: '',
  minCR: '',
  minEM: '',
}

const PLACEHOLDER_1STAR_WEAPONS = new Set<WeaponKey>([
  'DullBlade',
  'WasterGreatsword',
  'BeginnersProtector',
  'ApprenticesNotes',
  'HuntersBow',
])

const LAST_TEAM_STORAGE_KEY = 'giao_last_team_id'
let optimizerInventoryEpochSeq = 0
// The inventory epoch must survive a remount (leaving the page and coming back), or cached results could never match again.
let lastInventoryEpoch: { artifacts: unknown; weapons: unknown; epoch: number } | null = null
function inventoryEpochFor(artifacts: unknown, weapons: unknown): number {
  if (lastInventoryEpoch && lastInventoryEpoch.artifacts === artifacts && lastInventoryEpoch.weapons === weapons) return lastInventoryEpoch.epoch
  lastInventoryEpoch = { artifacts, weapons, epoch: ++optimizerInventoryEpochSeq }
  return lastInventoryEpoch.epoch
}

type OptimizerStep = 'buffs' | 'target' | 'results' | 'sheet'
/**
 * Last solve, kept in memory only so leaving the optimizer page and coming back does not throw it away.
 * It is restored only when the context key (slot, team, inventory, solver settings) still matches exactly,
 * so a restored result is always one the page would have kept had it stayed mounted.
 */
export let optimizerResultsCache: {
  contextKey: string
  resultsByChar: Record<string, unknown>
  resultMetaByChar: Record<string, unknown>
  progress: unknown
  activeTab: OptimizerStep
} | null = null
export function clearOptimizerResultsCache() {
  optimizerResultsCache = null
}

function defaultWeaponForType(
  weaponType: WeaponTypeKey,
  gameNames: ReturnType<typeof useAppStore.getState>['gameNames']
): WeaponKey {
  const keys = Array.from(
    new Set([
      ...allWeaponKeys,
      ...((Object.keys(gameNames?.weapons ?? {}) as WeaponKey[]) ?? []),
    ])
  )
  const match = keys.find((wk) => {
    const meta = gameNames?.weapons[wk]
    return meta?.weaponType === weaponType && meta?.rarity === 5
  })
  return (
    match ??
    keys.find((wk) => gameNames?.weapons[wk]?.weaponType === weaponType) ??
    'EngulfingLightning'
  )
}

function defaultAscensionForLevel(level: number): 0 | 1 | 2 | 3 | 4 | 5 | 6 {
  if (level > 80) return 6
  if (level > 70) return 5
  if (level > 60) return 4
  if (level > 50) return 3
  if (level > 40) return 2
  if (level > 20) return 1
  return 0
}

function clampAscension(val: number | undefined, fallbackLevel: number): 0 | 1 | 2 | 3 | 4 | 5 | 6 {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return Math.max(0, Math.min(6, Math.round(val))) as 0 | 1 | 2 | 3 | 4 | 5 | 6
  }
  return defaultAscensionForLevel(fallbackLevel)
}

function migrateCondKeysToSlotFormat(
  raw: Record<string, number | string> | undefined
): Record<string, number | string> {
  const out: Record<string, number | string> = {}
  if (!raw) return out
  for (const [k, v] of Object.entries(raw)) {
    const parts = k.split(':')
    if (parts.length < 3) continue
    const [src, sheet, ...rest] = parts
    const name = rest.join(':')
    if (src === '0' || src === '1' || src === '2' || src === '3') {
      out[`slot${src}:${sheet}:${name}`] = v
    } else {
      out[k] = v
    }
  }
  return out
}

/** LiveEvaluationManager rejects superseded lanes; Electron wraps that as IPC invoke errors. */
function isSupersededEvaluationError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return message.includes('计算已被新设置替代') || message.includes('实时计算已关闭')
}

const INITIAL_RAIDEN: TeamMemberState = {
  charKey: 'RaidenShogun',
  level: 90,
  ascension: 6,
  constellation: 0,
  talentAuto: 9,
  talentSkill: 9,
  talentBurst: 9,
  weaponKey: 'EngulfingLightning',
  weaponLevel: 90,
  weaponAscension: 6,
  refinement: 1,
  set4: '',
  useDbEquipment: true,
}

export function OptimizerPage() {
  const {
    appInfo,
    activeSlotId,
    locale,
    gameNames,
    condCatalog,
    artifacts,
    characters,
    weapons,
    teams,
    builds,
    pendingFocusCharKey,
    clearPendingFocusChar,
    applyBuildToCharacter: applyBuildToStore,
    upsertCharacter,
    saveTeamPreset,
    deleteTeamPreset,
    saveCharacterBuild,
    deleteCharacterBuild,
    pushToast,
  } = useAppStore()
  const getSheetLocalizedConditionals = (sheet: string, options?: Parameters<typeof getBuiltinSheetConditionals>[1]) =>
    getBuiltinSheetConditionals(sheet, { ...options, catalog: condCatalog ?? undefined }).map(def => {
      const owner = members.find(m => m?.charKey === sheet)
      return limitConditionalDef(def, owner ? {key:owner.charKey,constellation:owner.constellation,ascension:owner.ascension} : undefined)
    })

  const t = getUiStrings(locale)

  // Active saved team preset tracking
  const [activeTeamId, setActiveTeamId] = useState<string>('')
  const [teamNameDraft, setTeamNameDraft] = useState<string>('')

  // Unified 4-Member Roster (click ANY member to inspect their full live panel & optimize their artifacts!)
  const [members, setMembers] = useState<
    [TeamMemberState | null, TeamMemberState | null, TeamMemberState | null, TeamMemberState | null]
  >([INITIAL_RAIDEN, null, null, null])
  const membersRef = useRef(members)
  membersRef.current = members
  const [equipmentSlot, setEquipmentSlot] = useState<SlotIndex | null>(null)
  const [focusedSlot, setFocusedSlot] = useState<SlotIndex>(0)
  const [onFieldSlot, setOnFieldSlot] = useState<SlotIndex>(0)

  // Per-character remembered optimization config (target, Multi-Opt, 2pc/4pc sets, mainstats, floors)
  const [memberOptConfigs, setMemberOptConfigs] = useState<Partial<Record<CharacterKey, MemberOptConfig>>>({})

  // Formulas for the currently focused character (tracks which charKey they belong to so switches never use stale tags)
  const [formulasState, setFormulasState] = useState<{
    charKey: CharacterKey | ''
    list: FormulaTargetOption[]
  }>({ charKey: '', list: [] })

  // Team-wide solver & enemy settings
  const [critMode, setCritMode] = useState<'avg' | 'crit' | 'nonCrit'>('avg')
  const [enemyLevel, setEnemyLevel] = useState(100)
  const [enemyRes, setEnemyRes] = useState(10)
  const [enemyDefRed_, setEnemyDefRed_] = useState(0)
  const [enemyDefIgn_, setEnemyDefIgn_] = useState(0)
  const [minLevel, setMinLevel] = useState(16)
  const [minLevelDraft, setMinLevelDraft] = useState('16')
  const [excludeTeammates, setExcludeTeammates] = useState(true)
  const [excludeLocked, setExcludeLocked] = useState(false)
  const [excludeOthers, setExcludeOthers] = useState(false)
  const [excludeArtifactIds, setExcludeArtifactIds] = useState<string[]>([])
  const [excludedListOpen, setExcludedListOpen] = useState(false)
  const [resultArtifactId, setResultArtifactId] = useState<string | null>(null)
  const [excludeCharKeys, setExcludeCharKeys] = useState<CharacterKey[]>([])
  const [excludeCharPickerOpen, setExcludeCharPickerOpen] = useState(false)
  const [compareBuildId, setCompareBuildId] = useState<string>('')
  const [compareSheet, setCompareSheet] = useState<FullDamageSheetResponse | null>(null)
  const [buildNameDraft, setBuildNameDraft] = useState('')
  const [savingBuildOpen, setSavingBuildOpen] = useState(false)
  const [debugModal, setDebugModal] = useState<{
    open: boolean
    loading: boolean
    error: string | null
    data: InspectFormulaResponse | null
    context: FormulaExplainContext | null
  }>({ open: false, loading: false, error: null, data: null, context: null })
  const [topN, setTopN] = useState(5)
  const [solverThreads, setSolverThreads] = useState<string>(() => {
    try {
      return localStorage.getItem('giao_solver_threads') || 'auto'
    } catch {
      return 'auto'
    }
  })
  const [constraintPickerOpen, setConstraintPickerOpen] = useState(false)
  // Comparison tools: the toolbar's 分析 menu starts from the current gear, the results page's 对比工具 from result #N.
  const [investment, setInvestment] = useState<{open:boolean;artifacts:ICachedArtifact[];source:CompareSource}>({open:false,artifacts:[],source:CURRENT_BUILD_SOURCE})
  const investmentOpen = investment.open
  const [mainStatCompare,setMainStatCompare]=useState<{open:boolean;artifacts:ICachedArtifact[];source:CompareSource}>({open:false,artifacts:[],source:CURRENT_BUILD_SOURCE})
  const [weaponCompare, setWeaponCompare] = useState<{open:boolean;artifacts:ICachedArtifact[];source:CompareSource}>({open:false,artifacts:[],source:CURRENT_BUILD_SOURCE})
  const [setSwapModal, setSetSwapModal] = useState<{
    open: boolean
    title: string
    artifacts: ICachedArtifact[]
    source: CompareSource
  }>({ open: false, title: '', artifacts: [], source: CURRENT_BUILD_SOURCE })
  const [autoSaveStatus, setAutoSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle')
  const hasAutoLoadedTeamRef = useRef(false)
  const suppressAutoSaveRef = useRef(false)
  const syncBaselineOnNextRenderRef = useRef(false)
  const lastSavedPayloadRef = useRef('')
  const activeTeamIdRef = useRef('')
  const pendingAutoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const hasDirtyDraftRef = useRef(false)
  const latestSaveContextRef = useRef<{
    payload: Omit<SavedTeamPreset, 'id' | 'updatedAt'>
    serialized: string
    slotId: string
    hasAnyMember: boolean
    hasName: boolean
  } | null>(null)

  const createClientTeamId = () =>
    `team_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
  const setTrackedActiveTeamId = (id: string) => {
    activeTeamIdRef.current = id
    setActiveTeamId(id)
  }
  const clearPendingAutoSave = () => {
    if (pendingAutoSaveTimerRef.current !== null) {
      clearTimeout(pendingAutoSaveTimerRef.current)
      pendingAutoSaveTimerRef.current = null
    }
  }

  // Conditionals (keyed stably by `slot0:..`, `slot1:..`, `slot2:..`, `slot3:..`, `all:..`) & Custom Buffs
  const [condValues, setCondValues] = useState<Record<string, number | string>>({})
  const condValuesRef = useRef(condValues)
  condValuesRef.current = condValues
  const [customBuffs, setCustomBuffs] = useState<CustomBonusBuffs>({})

  // Right workbench tab: 'buffs' | 'target' | 'results' | 'sheet'
  const [activeTab, setActiveTab] = useState<OptimizerStep>('buffs')
  const [constraintsExpanded, setConstraintsExpanded] = useState(true)

  // Full Damage Sheet (live equipped + ranked build expandable sheets)
  const [fullSheet, setFullSheet] = useState<FullDamageSheetResponse | null>(null)
  const [fullSheetLoading, setFullSheetLoading] = useState(false)
  const fullSheetSeq = useRef(0)
  const [expandedBuildRank, setExpandedBuildRank] = useState<number | null>(null)
  const [buildSheetsByKey, setBuildSheetsByKey] = useState<Record<string, FullDamageSheetResponse>>({})
  const [loadingBuildSheetKey, setLoadingBuildSheetKey] = useState<string | null>(null)

  // Modals
  const [charPickerSlot, setCharPickerSlot] = useState<SlotIndex | null>(null)
  const [wepPickerSlot, setWepPickerSlot] = useState<SlotIndex | null>(null)
  const [formulaPickerTarget, setFormulaPickerTarget] = useState<'single' | 'NEW' | string | null>(null)
  const [setPickerOpen, setSetPickerOpen] = useState(false)
  const [teamPickerOpen, setTeamPickerOpen] = useState(false)
  const [artifactConditionsOpen,setArtifactConditionsOpen]=useState(false)
  const [artifactConditionResultSets,setArtifactConditionResultSets]=useState<string[]|null>(null)
  const [buffModalOpen, setBuffModalOpen] = useState(false)
  const [visibleBuffIds,setVisibleBuffIds]=useState<Set<string>>(new Set())
  const visibleBuffCounts=useRef(new Map<string,number>())
  const onBuffVisibility=useCallback((id:string,visible:boolean)=>{
    const counts=visibleBuffCounts.current,before=counts.get(id)??0,after=Math.max(0,before+(visible?1:-1));counts.set(id,after)
    if((before>0)===(after>0))return
    setVisibleBuffIds(prev=>{const next=new Set(prev);if(after)next.add(id);else next.delete(id);return next})
  },[])
  const previewReqSeq=useRef(0)


  // Live evaluation snapshot & per-slot teammate stats
  const [liveSnapshot, setLiveSnapshot] = useState<LiveTeamSnapshotResponse | null>(null)
  const [liveMateStatsBySlot, setLiveMateStatsBySlot] = useState<Partial<Record<SlotIndex, LiveTeammateStats>>>({})
  const [liveLoading, setLiveLoading] = useState(false)
  const [showSubstatPriority, setShowSubstatPriority] = useState(true)
  const liveReqSeq = useRef(0)

  // Solver state (remember results per character so switching tabs back & forth keeps builds visible!)
  const [running, setRunning] = useState(false)
  // 081 motion: these flags only exist for a few hundred ms after a real event, so step switches never replay them.
  const [reveal, setReveal] = useState<{ charKey: string; seq: number } | null>(null)
  const revealSeqRef = useRef(0)
  useEffect(() => {
    if (!reveal) return
    const timer = setTimeout(() => setReveal(null), 700)
    return () => clearTimeout(timer)
  }, [reveal])
  const [conditionsEntering, setConditionsEntering] = useState(false)
  useEffect(() => {
    if (!conditionsEntering) return
    const timer = setTimeout(() => setConditionsEntering(false), 260)
    return () => clearTimeout(timer)
  }, [conditionsEntering])
  const [progress, setProgress] = useState<Progress | null>(null)
  const [resultsByChar, setResultsByChar] = useState<Partial<Record<CharacterKey, OptimizeArtifactsResponse>>>({})
  const [resultMetaByChar, setResultMetaByChar] = useState<
    Partial<
      Record<
        CharacterKey,
        {
          reaction: ReactionMode
          targetFormulaId: string
          targetMode: 'single' | 'multi'
          critMode: 'avg' | 'crit' | 'nonCrit'
          framesKey: string
        }
      >
    >
  >({})

  const hasAnyMember = useMemo(() => members.some((m) => m !== null), [members])

  // Resolve guaranteed active focused slot & member
  const effectiveFocusedSlot: SlotIndex = useMemo(() => {
    if (members[focusedSlot]) return focusedSlot
    const firstIdx = ALL_SLOTS.find((idx) => members[idx] !== null)
    return firstIdx ?? 0
  }, [members, focusedSlot])

  const focusedMember: TeamMemberState = members[effectiveFocusedSlot] ?? INITIAL_RAIDEN
  const charKey = focusedMember.charKey
  const storedCurOpt = memberOptConfigs[charKey] ?? DEFAULT_OPT_CONFIG
  const curOpt: MemberOptConfig = useMemo(() => ({...storedCurOpt,...resolveArtifactSetPrefs(storedCurOpt)}),[storedCurOpt])
  const result = resultsByChar[charKey] ?? null
  // 098: the hero shows one build at a time; a new solve always lands on #1.
  const [selectedRank, setSelectedRank] = useState(1)
  useEffect(() => {
    setSelectedRank(1)
  }, [result])
  const selectedBuild = result?.builds.find((b) => b.rank === selectedRank) ?? result?.builds[0] ?? null

  const updateCurOpt = (patch: Partial<MemberOptConfig>) => {
    setMemberOptConfigs(prev => {
      const next = {...(prev[charKey] ?? DEFAULT_OPT_CONFIG),...patch}
      if(patch.allow4pc === false) next.setFilter4 = []
      if(patch.allow2pc === false) next.setFilter2 = []
      return {...prev,[charKey]:{...next,...resolveArtifactSetPrefs(next)}}
    })
  }

  const profileFromMember = (m: TeamMemberState): ICharacter => ({
    key:m.charKey,level:m.level,ascension:m.ascension,constellation:m.constellation,
    talent:{auto:m.talentAuto,skill:m.talentSkill,burst:m.talentBurst},
  })
  const weaponAscensionFor = (m:{weaponKey:string;weaponLevel:number;weaponAscension?:number;charKey?:string}) => {
    const db=weapons.find(w=>w.key===m.weaponKey&&w.level===m.weaponLevel&&(!m.charKey||w.location===charKeyToLocCharKey(m.charKey as CharacterKey)))
    return clampWeaponAscension(m.weaponLevel,m.weaponAscension??db?.ascension??defaultAscensionForLevel(m.weaponLevel),(gameNames?.weapons[m.weaponKey as WeaponKey]?.rarity??5)<=2?4:6)
  }
  const updateSlotMember = (slotIdx: SlotIndex, patch: Partial<TeamMemberState>) => {
    const cur=membersRef.current[slotIdx]
    if(!cur) return
    const updated={...cur,...patch}
    const maxLevel=(gameNames?.weapons[updated.weaponKey]?.rarity??5)<=2?70:90
    updated.weaponLevel=Math.min(maxLevel,Math.max(1,updated.weaponLevel))
    updated.weaponAscension=clampWeaponAscension(updated.weaponLevel,patch.weaponAscension??(patch.weaponKey&&patch.weaponKey!==cur.weaponKey?defaultAscensionForLevel(updated.weaponLevel):weaponAscensionFor(cur)),maxLevel===70?4:6)
    const next=[...membersRef.current] as typeof members
    next[slotIdx]=updated
    membersRef.current=next
    setMembers(next)
    if(['level','ascension','constellation','talentAuto','talentSkill','talentBurst'].some(k=>k in patch)) {
      void upsertCharacter(profileFromMember(updated),{silent:true,slotId:activeSlotId}).catch(error=>pushToast('error',String(error)))
    }
  }
  // Only explicit edits save a profile. Loading a team must never write stale values back.
  useEffect(()=>{
    setMembers(prev=>{
      let changed=false
      const next=prev.map(m=>{
        if(!m)return m
        const p=characters.find(c=>c.key===m.charKey)
        if(!p)return m
        const updated={...m,level:p.level,ascension:p.ascension,constellation:p.constellation,talentAuto:p.talent.auto,talentSkill:p.talent.skill,talentBurst:p.talent.burst}
        if(JSON.stringify(updated)===JSON.stringify(m))return m
        changed=true
        return updated
      }) as typeof prev
      if (changed && !activeTeamIdRef.current && !hasDirtyDraftRef.current) {
        syncBaselineOnNextRenderRef.current = true
      }
      return changed?next:prev
    })
  },[characters])
  const applyBuildToCharacter = async (...[key,ids,weaponId,slotId=activeSlotId]: Parameters<typeof applyBuildToStore>): Promise<boolean> => {
    try {
      await applyBuildToStore(key,ids,weaponId,slotId)
      if(useAppStore.getState().activeSlotId!==slotId)return false
      setMembers(prev=>prev.map(m=>m?.charKey===key?{...m,set4:'',setMode:'equipped',useDbEquipment:true,statOverrides:undefined}:m) as typeof prev)
      return true
    } catch(error) { pushToast('error',String(error)); return false }
  }

  useEffect(() => {
    let corrected = false
    const next = Object.fromEntries(Object.entries(condValues).map(([key,value]) => {
      const [src,sheet,...parts] = key.split(':')
      const index = /^slot[0-3]$/.test(src ?? '') ? Number(src!.slice(4)) : -1
      const member = index >= 0 ? members[index] : undefined
      if (!member || !sheet) return [key,value]
      const bounded = clampConditionalValue(sheet,parts.join(':'),value,{key:member.charKey,constellation:member.constellation,ascension:member.ascension})
      if (bounded !== value) corrected = true
      return [key,bounded]
    }))
    if (corrected) {
      setCondValues(next)
      pushToast(
        'info',
        locale === 'chs'
          ? '部分 Buff 层数超过当前命座或突破上限，已自动调整至可用上限。'
          : 'Some buff stacks exceeded the current constellation or ascension cap and were clamped.'
      )
    }
  }, [members, condValues, pushToast, locale])

  const mainCharMeta = gameNames?.characters[charKey]
  const mainElement: ElementKey = mainCharMeta?.element ?? 'electro'
  useEffect(()=>setLiveSnapshot(null),[activeTeamId,activeSlotId,charKey])
  useEffect(()=>setArtifactConditionsOpen(false),[activeTeamId,activeSlotId,effectiveFocusedSlot])
  const mainWeaponType: WeaponTypeKey = mainCharMeta?.weaponType ?? 'polearm'

  const mainCharLoc = charKeyToLocCharKey(charKey)
  const mainEquippedArtifacts = useMemo(
    () => artifacts.filter((a) => a.location === mainCharLoc),
    [artifacts, mainCharLoc]
  )

  // Active sets on focused character (equipped 2+/4pc sets + selected 4pc/2pc filter sets)
  const activeMainSets = useMemo(() => {
    const counts = new Map<ArtifactSetKey, number>()
    for (const a of mainEquippedArtifacts) {
      counts.set(a.setKey, (counts.get(a.setKey) ?? 0) + 1)
    }
    const sets: ArtifactSetKey[] = []
    for (const [sk, cnt] of counts.entries()) {
      if (cnt >= 2) sets.push(sk)
    }
    for (const sk of curOpt.setFilter4) {
      if (!sets.includes(sk)) sets.push(sk)
    }
    for (const sk of curOpt.allow2pc ? curOpt.setFilter2 : []) {
      if (!sets.includes(sk)) sets.push(sk)
    }
    return sets
  }, [mainEquippedArtifacts, curOpt.setFilter4, curOpt.setFilter2, curOpt.allow2pc])

  // Drafts belong to a save slot, keyed by character, and persist across teams, tabs, and restarts.
  type CharacterDraftEntry = { member: TeamMemberState; conditions: Record<string, number | string> }
  const CHAR_MEMORY_STORAGE_KEY = 'giao_char_buff_memory_v1'
  const readStoredCharacterDrafts = (slotId: string): Map<string, CharacterDraftEntry> => {
    const map = new Map<string, CharacterDraftEntry>()
    try {
      const raw = localStorage.getItem(`${CHAR_MEMORY_STORAGE_KEY}:${slotId}`)
      if (!raw) return map
      const parsed = JSON.parse(raw) as Record<string, CharacterDraftEntry> | null
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          if (v && v.member && v.conditions && typeof v.conditions === 'object') {
            map.set(k, v)
          }
        }
      }
    } catch {
      // Ignore storage errors
    }
    return map
  }
  const writeStoredCharacterDrafts = (slotId: string, map: Map<string, CharacterDraftEntry>) => {
    try {
      localStorage.setItem(`${CHAR_MEMORY_STORAGE_KEY}:${slotId}`, JSON.stringify(Object.fromEntries(map)))
    } catch {
      // Ignore storage errors
    }
  }
  const characterDrafts = useRef<{ slotId: string | null; values: Map<string, CharacterDraftEntry> }>({
    slotId: activeSlotId,
    values: readStoredCharacterDrafts(activeSlotId),
  })
  const draftsForSlot = (slotId = activeSlotId) => {
    if (characterDrafts.current.slotId !== slotId) {
      characterDrafts.current = { slotId, values: readStoredCharacterDrafts(slotId) }
    }
    return characterDrafts.current.values
  }
  const extractSlotConditions = (
    sourceConds: Record<string, number | string> | undefined,
    prefix: string,
    charKey: string,
    weaponKey: string,
    extraSet?: string
  ): Record<string, number | string> => {
    if (!sourceConds) return {}
    const artSets = gameNames?.artifactSets
    return Object.fromEntries(
      Object.entries(sourceConds)
        .filter(([key]) => {
          if (!key.startsWith(prefix)) return false
          const rest = key.slice(prefix.length)
          const sheet = rest.split(':')[0] ?? ''
          if (sheet === charKey || sheet === weaponKey) return true
          if (extraSet && sheet === extraSet) return true
          return Boolean(artSets && sheet in artSets)
        })
        .map(([key, value]) => [key.slice(prefix.length), value])
    )
  }
  const rememberMember = (
    slot: SlotIndex,
    slotId = activeSlotId,
    condMap: Record<string, number | string> = condValuesRef.current,
    persist = true
  ) => {
    const member = membersRef.current[slot]
    if (!member) return
    const prefix = `slot${slot}:`
    const conditions = extractSlotConditions(condMap, prefix, member.charKey, member.weaponKey, member.set4)
    const map = draftsForSlot(slotId)
    map.set(member.charKey, { member: { ...member }, conditions })
    if (persist) writeStoredCharacterDrafts(slotId, map)
  }
  const rememberAllCurrentMembers = (slotId = activeSlotId) => {
    const map = draftsForSlot(slotId)
    let changed = false
    for (const slot of ALL_SLOTS) {
      const member = membersRef.current[slot]
      if (!member) continue
      const conditions = extractSlotConditions(
        condValuesRef.current,
        `slot${slot}:`,
        member.charKey,
        member.weaponKey,
        member.set4
      )
      map.set(member.charKey, { member: { ...member }, conditions })
      changed = true
    }
    if (changed) writeStoredCharacterDrafts(slotId, map)
  }
  const findSavedCharacterDraft = (nextKey: CharacterKey): CharacterDraftEntry | undefined => {
    const cached = draftsForSlot().get(nextKey)
    if (cached) return cached
    const orderedTeams = [...teams].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
    for (const preset of orderedTeams) {
      const migratedConds = migrateCondKeysToSlotFormat(preset.condValues)
      if (Array.isArray(preset.rosterSlots) && preset.rosterSlots.length === 4) {
        const hitIdx = preset.rosterSlots.findIndex((m) => m && normalizeTravelerKey(m.charKey) === nextKey)
        if (hitIdx >= 0) {
          const m = preset.rosterSlots[hitIdx]!
          const lv = Math.max(1, Math.min(100, m.level))
          const member: TeamMemberState = {
            charKey: nextKey,
            level: lv,
            ascension: clampAscension(m.ascension, lv),
            constellation: m.constellation,
            talentAuto: m.talentAuto ?? 6,
            talentSkill: m.talentSkill ?? 9,
            talentBurst: m.talentBurst,
            weaponKey: m.weaponKey as WeaponKey,
            weaponLevel: m.weaponLevel ?? 90,
            weaponAscension: weaponAscensionFor({weaponKey:m.weaponKey,weaponLevel:m.weaponLevel??90,weaponAscension:m.weaponAscension,charKey:m.charKey}),
            refinement: m.refinement,
            set4: (m.set4 || '') as ArtifactSetKey | '',
            setMode: m.setMode ?? 'equipped',
            useDbEquipment: m.useDbEquipment ?? true,
            statOverrides: m.statOverrides,
          }
          const conditions = extractSlotConditions(migratedConds, `slot${hitIdx}:`, nextKey, member.weaponKey, member.set4)
          return { member, conditions }
        }
      } else if (normalizeTravelerKey(preset.charKey) === nextKey) {
        const lv = Math.max(1, Math.min(100, preset.charLevel))
        const member: TeamMemberState = {
          charKey: nextKey,
          level: lv,
          ascension: clampAscension(preset.charAscension, lv),
          constellation: preset.constellation,
          talentAuto: preset.talentAuto ?? 9,
          talentSkill: preset.talentSkill ?? 9,
          talentBurst: preset.talentBurst ?? 9,
          weaponKey: preset.weaponKey as WeaponKey,
          weaponLevel: preset.weaponLevel ?? 90,
          weaponAscension: weaponAscensionFor({weaponKey:preset.weaponKey,weaponLevel:preset.weaponLevel??90,weaponAscension:preset.weaponAscension,charKey:preset.charKey}),
          refinement: preset.refinement ?? 1,
          set4: '',
          setMode: 'equipped',
          useDbEquipment: true,
        }
        const conditions = extractSlotConditions(migratedConds, 'slot0:', nextKey, member.weaponKey)
        return { member, conditions }
      }
    }
    return undefined
  }

  // Helper: hydrate member state from local GOOD database
  const buildMemberFromDb = (nextKey: CharacterKey): TeamMemberState => {
    const wt = gameNames?.characters[nextKey]?.weaponType ?? 'sword'
    const dbChar = resolveCharacterDefaults(nextKey, useAppStore.getState().characters, teams)
    const loc = charKeyToLocCharKey(nextKey)
    const dbWep = weapons.find((w) => w.location === loc)
    const dbArts = artifacts.filter((a) => a.location === loc)

    const level = Math.max(1, Math.min(100, dbChar?.level ?? 90))
    const weaponKey = (dbWep?.key as WeaponKey | undefined) ?? defaultWeaponForType(wt, gameNames)
    const maxWeaponLevel = (gameNames?.weapons[weaponKey]?.rarity ?? 5) <= 2 ? 70 : 90
    return {
      charKey: nextKey,
      level,
      ascension: clampAscension(dbChar?.ascension, level),
      constellation: dbChar?.constellation ?? 0,
      talentAuto: Math.min(10, Math.max(1, dbChar?.talent.auto ?? 9)),
      talentSkill: Math.min(10, Math.max(1, dbChar?.talent.skill ?? 9)),
      talentBurst: Math.min(10, Math.max(1, dbChar?.talent.burst ?? 9)),
      weaponKey,
      weaponLevel: Math.min(maxWeaponLevel, Math.max(1, dbWep?.level ?? maxWeaponLevel)),
      weaponAscension: clampWeaponAscension(dbWep?.level??maxWeaponLevel,dbWep?.ascension,maxWeaponLevel===70?4:6),
      refinement: dbWep?.refinement ?? 1,
      set4: '',
      setMode: 'equipped',
      useDbEquipment: dbArts.length > 0 || Boolean(dbChar) || Boolean(dbWep),
    }
  }

  const handleSelectSlotChar = (slotIdx: SlotIndex, nextKey: CharacterKey) => {
    rememberAllCurrentMembers()
    const saved = findSavedCharacterDraft(nextKey)
    const clearedSlots = new Set<SlotIndex>([slotIdx])
    for (const idx of ALL_SLOTS) {
      if (idx !== slotIdx && members[idx] && charKeyToLocCharKey(members[idx]!.charKey) === charKeyToLocCharKey(nextKey)) {
        clearedSlots.add(idx)
      }
    }
    const fresh = buildMemberFromDb(nextKey)
    const old = saved?.member
    const nextMember: TeamMemberState = old
      ? {
          ...fresh,
          level: old.level,
          ascension: old.ascension,
          constellation: old.constellation,
          talentAuto: old.talentAuto,
          talentSkill: old.talentSkill,
          talentBurst: old.talentBurst,
          weaponKey: old.weaponKey,
          weaponLevel: old.weaponLevel,
          weaponAscension: weaponAscensionFor(old),
          refinement: old.refinement,
          set4: old.set4 ?? fresh.set4,
          setMode: old.setMode ?? fresh.setMode,
          statOverrides: old.statOverrides,
        }
      : fresh
    setCondValues((prev) => {
      const next = { ...prev }
      for (const k of Object.keys(next)) {
        for (const cs of clearedSlots) {
          if (k.startsWith(`slot${cs}:`)) {
            delete next[k]
          }
        }
      }
      if (saved) {
        const artSets = gameNames?.artifactSets
        for (const [key, value] of Object.entries(saved.conditions)) {
          const sheet = key.split(':')[0] ?? ''
          if (
            sheet === nextMember.charKey ||
            sheet === nextMember.weaponKey ||
            (nextMember.setMode === 'manual' && nextMember.set4 && sheet === nextMember.set4) ||
            (artSets && sheet in artSets && nextMember.setMode !== 'manual')
          ) {
            next[`slot${slotIdx}:${key}`] = value
          }
        }
      }
      return next
    })
    setMembers((prev) => {
      const next = [...prev] as [
        TeamMemberState | null,
        TeamMemberState | null,
        TeamMemberState | null,
        TeamMemberState | null,
      ]
      // Prevent duplicate character in another slot
      for (const idx of ALL_SLOTS) {
        if (idx !== slotIdx && next[idx]?.charKey === nextKey) {
          next[idx] = null
        }
      }
      next[slotIdx] = nextMember
      return next
    })
  }

  const handleRemoveSlot = (slotIdx: SlotIndex) => {
    const occupied = ALL_SLOTS.filter((i) => members[i] !== null)
    if (occupied.length <= 1) {
      pushToast('info', locale === 'chs' ? '队伍至少保留 1 名角色' : 'Keep at least 1 character in the team')
      return
    }
    rememberMember(slotIdx)
    const nextOccupied = occupied.filter((i) => i !== slotIdx)
    setCondValues((prev) => {
      const next = { ...prev }
      for (const k of Object.keys(next)) {
        if (k.startsWith(`slot${slotIdx}:`)) {
          delete next[k]
        }
      }
      return next
    })
    setMembers((prev) => {
      const next = [...prev] as [
        TeamMemberState | null,
        TeamMemberState | null,
        TeamMemberState | null,
        TeamMemberState | null,
      ]
      next[slotIdx] = null
      return next
    })
    if (effectiveFocusedSlot === slotIdx && nextOccupied.length > 0) {
      setFocusedSlot(nextOccupied[0]!)
    }
    if (onFieldSlot === slotIdx && nextOccupied.length > 0) {
      setOnFieldSlot(nextOccupied[0]!)
    }
  }

  const handleSyncSlotFromDb = (slotIdx: SlotIndex) => {
    const existing = members[slotIdx]
    if (!existing) return
    setMembers((prev) => {
      const next = [...prev] as [
        TeamMemberState | null,
        TeamMemberState | null,
        TeamMemberState | null,
        TeamMemberState | null,
      ]
      next[slotIdx] = buildMemberFromDb(existing.charKey)
      return next
    })
    pushToast(
      'info',
      locale === 'chs'
        ? `已从本地库同步 ${getCharName(gameNames, existing.charKey, locale)} 的装备与面板`
        : `Resynced ${getCharName(gameNames, existing.charKey, locale)} from local DB`
    )
  }

  // Load character formulas whenever focused charKey changes
  useEffect(() => {
    let cancelled = false
    window.giao
      .listCharacterFormulas(charKey)
      .then((list) => {
        if (cancelled) return
        setFormulasState({ charKey, list })
        setMemberOptConfigs((prev) => {
          const existing = prev[charKey] ?? DEFAULT_OPT_CONFIG
          if (existing.selectedFormulaId && list.some((f) => f.id === existing.selectedFormulaId)) {
            return prev
          }
          const preferred =
            list.find((f) => f.category === 'character' && f.sheet !== 'reaction' && getSpecialReactionDisplayMeta(f.specialReaction, focusedMember.constellation) !== null) ??
            list.find((f) => f.group === 'burst' && f.dim === 'dmg') ??
            list.find((f) => f.group === 'skill' && f.dim === 'dmg') ??
            list.find((f) => f.category === 'character' && f.dim === 'dmg') ??
            list[0]
          if (!activeTeamIdRef.current && !hasDirtyDraftRef.current && !existing.selectedFormulaId) {
            syncBaselineOnNextRenderRef.current = true
          }
          return {
            ...prev,
            [charKey]: {
              ...existing,
              selectedFormulaId: preferred?.id ?? '',
            },
          }
        })
      })
      .catch((error) => {
        if (cancelled) return
        pushToast(
          'error',
          locale === 'chs'
            ? `公式列表加载失败：${error instanceof Error ? error.message : String(error)}`
            : `Failed to load formulas: ${error instanceof Error ? error.message : String(error)}`
        )
      })
    return () => {
      cancelled = true
    }
  }, [charKey, locale, pushToast])

  // Subscribe to optimizer solver progress
  useEffect(() => {
    return window.giao.onOptimizerProgress((p) => {
      if (!ownedRunRef.current) return
      setProgress(p)
    })
  }, [])

  const formulas = formulasState.charKey === charKey ? formulasState.list : []

  const selectedFormula = useMemo(
    () => formulas.find((f) => f.id === curOpt.selectedFormulaId) ?? formulas[0] ?? null,
    [formulas, curOpt.selectedFormulaId]
  )

  const formulaById = useMemo(() => {
    const map = new Map<string, FormulaTargetOption>()
    for (const f of formulas) map.set(f.id, f)
    return map
  }, [formulas])

  // Resolve Multi-Opt frames into Pando MultiOptFrame[]
  const resolvedMultiOptFrames = useMemo<MultiOptFrame[]>(() => {
    if (curOpt.targetMode !== 'multi') return []
    const out: MultiOptFrame[] = []
    for (const f of curOpt.multiOptFrames) {
      const opt = formulaById.get(f.formulaId)
      if (!opt) continue
      out.push({
        id: f.id,
        label: f.label || formatFormulaDisplayName(opt, gameNames, locale),
        tag: opt.tag,
        multiplier: f.multiplier,
        reaction: f.reaction,
      })
    }
    return out
  }, [curOpt.targetMode, curOpt.multiOptFrames, formulaById, gameNames, locale])

  // Display-only labels: saved frame labels follow the UI language without
  // touching the engine payload above (which would re-run evaluations).
  const frameDisplayLabels = useMemo(
    () => buildFrameLabelMap(curOpt.multiOptFrames, formulas, gameNames, locale),
    [curOpt.multiOptFrames, formulas, gameNames, locale]
  )

  // Ordered non-focused slots for TeamBuffStudio (always 3 slots!)
  const otherSlots = useMemo<SlotIndex[]>(
    () => ALL_SLOTS.filter((idx) => idx !== effectiveFocusedSlot),
    [effectiveFocusedSlot]
  )

  const teamElements = useMemo<ElementKey[]>(() => {
    return ALL_SLOTS.map((idx) => members[idx])
      .filter((m): m is TeamMemberState => Boolean(m))
      .map((m) => gameNames?.characters[m.charKey]?.element)
      .filter((e): e is ElementKey => Boolean(e))
  }, [members, gameNames])

  const activeResonances = useMemo(() => {
    const active = new Set<ElementKey>()
    // In-game elemental resonance only applies with a full party of 4.
    if (teamElements.length < 4) return active
    const counts = new Map<ElementKey, number>()
    for (const ele of teamElements) {
      counts.set(ele, (counts.get(ele) ?? 0) + 1)
    }
    for (const [ele, cnt] of counts.entries()) {
      if (cnt >= 2) active.add(ele)
    }
    return active
  }, [teamElements])

  const teammateDbSet4BySlot = useMemo<Partial<Record<SlotIndex, ArtifactSetKey | ''>>>(() => {
    const map: Partial<Record<SlotIndex, ArtifactSetKey | ''>> = {}
    for (const slotIdx of otherSlots) {
      const m = members[slotIdx]
      if (!m) continue
      const loc = charKeyToLocCharKey(m.charKey)
      const setCountMap = new Map<ArtifactSetKey, number>()
      for (const a of artifacts) {
        if (a.location !== loc) continue
        setCountMap.set(a.setKey, (setCountMap.get(a.setKey) ?? 0) + 1)
      }
      let dbSet4: ArtifactSetKey | '' = ''
      for (const [sk, cnt] of setCountMap.entries()) {
        if (cnt >= 4) {
          dbSet4 = sk
          break
        }
      }
      map[slotIdx] = dbSet4
    }
    return map
  }, [otherSlots, members, artifacts])

  const magicStatus=getMagicTeamStatus(members.filter((m):m is TeamMemberState=>Boolean(m)).map(m=>{
    const slot=members.indexOf(m),name=MAGIC_QUALIFICATION_CONDITIONS[m.charKey]
    return {charKey:m.charKey,qualificationValue:name?condValues[`slot${slot}:${m.charKey}:${name}`]:undefined}
  }))

  const teammateDisplaySlots = useMemo<TeammateDisplaySlot[]>(() => {
    return otherSlots.map((slotIdx, i) => {
      const m = members[slotIdx]
      const mateArts = m
        ? artifacts.filter((a) => a.location === charKeyToLocCharKey(m.charKey))
        : []
      return {
        slotIdx,
        displayNumber: (i + 1) as 1 | 2 | 3,
        member: m,
        dbArtCount: mateArts.length,
        dbSet4: teammateDbSet4BySlot[slotIdx] ?? '',
        liveStats: liveMateStatsBySlot[slotIdx],
      }
    })
  }, [otherSlots, members, artifacts, teammateDbSet4BySlot, liveMateStatsBySlot])

  // Translate unified 4-member roster (`slot0..slot3`) -> Pando relative indices (`'0'..'3'`)
  const buildPayloadContext = useMemo(() => {
    const mainCharacter = {
      key: focusedMember.charKey,
      level: focusedMember.level,
      ascension: focusedMember.ascension,
      constellation: focusedMember.constellation,
      talent: {
        auto: Math.min(10, Math.max(1, focusedMember.talentAuto)),
        skill: Math.min(10, Math.max(1, focusedMember.talentSkill)),
        burst: Math.min(10, Math.max(1, focusedMember.talentBurst)),
      },
    }

    const mainWeapon: ICachedWeapon = {
      id: `opt_wep_${focusedMember.weaponKey}`,
      key: focusedMember.weaponKey,
      level: focusedMember.weaponLevel,
      ascension: weaponAscensionFor(focusedMember),
      refinement: focusedMember.refinement as 1 | 2 | 3 | 4 | 5,
      location: charKeyToLocCharKey(focusedMember.charKey),
      lock: false,
    }

    const slotToPando = new Map<SlotIndex, '0' | '1' | '2' | '3'>()
    const pandoToSlot = new Map<'1' | '2' | '3', SlotIndex>()
    slotToPando.set(effectiveFocusedSlot, '0')

    const teammateInputs: TeammateInput[] = []
    for (const slotIdx of otherSlots) {
      const m = members[slotIdx]
      if (!m) continue
      const pandoIdx = String(teammateInputs.length + 1) as '1' | '2' | '3'
      slotToPando.set(slotIdx, pandoIdx)
      pandoToSlot.set(pandoIdx, slotIdx)
      const loc = charKeyToLocCharKey(m.charKey)
      const dbArts = m.useDbEquipment ? artifacts.filter((a) => a.location === loc) : []
      teammateInputs.push({
        character: {
          key: m.charKey,
          level: m.level,
          ascension: m.ascension,
          constellation: m.constellation,
          talent: {
            auto: Math.min(10, Math.max(1, m.talentAuto)),
            skill: Math.min(10, Math.max(1, m.talentSkill)),
            burst: Math.min(10, Math.max(1, m.talentBurst)),
          },
        },
        weapon: {
          key: m.weaponKey,
          level: m.weaponLevel,
          ascension: weaponAscensionFor(m),
          refinement: m.refinement as 1 | 2 | 3 | 4 | 5,
          location: loc,
          lock: false,
        },
        set4: m.setMode === 'manual' ? m.set4 || undefined : undefined,
        artifacts: dbArts,
        statOverrides: m.statOverrides,
      })
    }

    const translateSrc = (rawSrc: string): '0' | '1' | '2' | '3' | 'all' | null => {
      if (rawSrc === 'all') return 'all'
      if (rawSrc.startsWith('slot')) {
        const idx = Number(rawSrc.slice(4)) as SlotIndex
        return slotToPando.get(idx) ?? null
      }
      if (rawSrc === '0' || rawSrc === '1' || rawSrc === '2' || rawSrc === '3') {
        return slotToPando.get(Number(rawSrc) as SlotIndex) ?? null
      }
      return null
    }

    const resolveSlotIdx = (rawSrc: string): SlotIndex | null => {
      if (rawSrc.startsWith('slot')) {
        const idx = Number(rawSrc.slice(4))
        return idx >= 0 && idx <= 3 ? (idx as SlotIndex) : null
      }
      if (rawSrc === '0' || rawSrc === '1' || rawSrc === '2' || rawSrc === '3') {
        return Number(rawSrc) as SlotIndex
      }
      return null
    }

    const moonsignCount = ALL_SLOTS.reduce<number>(
      (acc, idx) => acc + (members[idx] && isMoonsignCharacter(members[idx]!.charKey) ? 1 : 0),
      0
    )

    // Whitelist valid (rawSrc, sheet) pairs so stale condValues from replaced/removed slots or inactive resonances never leak
    const allowedSheetsByRawSrc = new Map<string, Set<string>>()
    const focusedSrc = `slot${effectiveFocusedSlot}`
    allowedSheetsByRawSrc.set(
      focusedSrc,
      new Set([focusedMember.charKey, focusedMember.weaponKey, ...activeMainSets, ...Object.keys(gameNames?.artifactSets??{})])
    )
    for (const slotIdx of otherSlots) {
      const m = members[slotIdx]
      if (!m) continue
      const effectiveSet4 = (m.setMode === 'manual' ? m.set4 : '') || (m.useDbEquipment ? (teammateDbSet4BySlot[slotIdx] ?? '') : '')
      const mateSet = new Set<string>([m.charKey, m.weaponKey])
      if (effectiveSet4) mateSet.add(effectiveSet4)
      if (moonsignCount >= 2 && !isMoonsignCharacter(m.charKey)) mateSet.add('moonsign')
      allowedSheetsByRawSrc.set(`slot${slotIdx}`, mateSet)
    }
    const allAllowedSheets = new Set<string>()
    if (hasStellarFieldProvider(members.flatMap(m => m ? [m.charKey] : []))) allAllowedSheets.add('reaction')
    if (activeResonances.has('cryo') || activeResonances.has('geo')) {
      allAllowedSheets.add('static')
    }
    if (activeResonances.has('dendro')) {
      allAllowedSheets.add('reso')
    }
    allowedSheetsByRawSrc.set('all', allAllowedSheets)

    const isAllowedResonanceCond = (sheet: string, name: string): boolean => {
      if (sheet === 'reaction') return ['polestarActive', 'polestarStacks'].includes(name) && hasStellarFieldProvider(members.flatMap(m => m ? [m.charKey] : []))
      if (sheet === 'static') {
        if (name === 'enemyFrozen') return activeResonances.has('cryo')
        if (name === 'hasShield') return activeResonances.has('geo')
        return activeResonances.has('cryo') || activeResonances.has('geo')
      }
      if (sheet === 'reso') {
        return activeResonances.has('dendro')
      }
      return true
    }

    const activeConditionals: ConditionalInput[] = []
    for (const [k, v] of Object.entries(condValues)) {
      if (v === 0 || v === '' || v === '0') continue
      const parts = k.split(':')
      if (parts.length < 3) continue
      const [rawSrc, sheet, ...rest] = parts
      const name = rest.join(':')
      const mappedSrc = translateSrc(rawSrc!)
      if (!mappedSrc || !sheet || !name) continue
      const allowedSet = allowedSheetsByRawSrc.get(rawSrc!)
      if (!allowedSet || !allowedSet.has(sheet)) continue
      if (rawSrc === 'all' && !isAllowedResonanceCond(sheet, name)) continue
      if (!isConditionalTeamUnlocked(sheet, name, teamElements)) continue
      // Skip locked character conditionals whose ascension/constellation threshold is not met
      const srcSlotIdx = resolveSlotIdx(rawSrc!)
      if (srcSlotIdx !== null) {
        const owner = members[srcSlotIdx]
        const def = condCatalog?.[sheet]?.[name]
        if (owner && def && !isConditionalUnlocked(def, owner.ascension, owner.constellation)) {
          continue
        }
        // For teammate slots, enforce teamBuff || affectsTeammateStats
        if (srcSlotIdx !== effectiveFocusedSlot && def && sheet !== 'moonsign') {
          if (!def.teamBuff && !def.affectsTeammateStats && MAGIC_QUALIFICATION_CONDITIONS[sheet]!==name && REVELATION_QUALIFICATION_CONDITIONS[sheet]!==name) continue
        }
      }
      const owner = srcSlotIdx === null ? undefined : members[srcSlotIdx]
      const value = owner ? clampConditionalValue(sheet, name, v, { key: owner.charKey, constellation: owner.constellation, ascension: owner.ascension }) : v
      activeConditionals.push({ src: mappedSrc, sheet, name, value })
    }

    const probes: ConditionalProbe[] = []
    const pushProbes = (
      rawSrc: string,
      sheet: string,
      teamBuffOnly: boolean,
      ownerMember?: TeamMemberState,
      includeStatScaling = false
    ) => {
      if (!condCatalog || !sheet) return
      const mappedSrc = translateSrc(rawSrc)
      if (!mappedSrc) return
      const map = condCatalog[sheet]
      if (!map) return
      for (const def of Object.values(map)) {
        if (teamBuffOnly && !def.teamBuff && !(includeStatScaling && def.affectsTeammateStats)) continue
        if (ownerMember && !isConditionalUnlocked(def, ownerMember.ascension, ownerMember.constellation)) {
          continue
        }
        const previewVal =
          def.type === 'bool'
            ? 1
            : def.type === 'num'
              ? Math.min(def.max ?? 1, def.name === 'burstFanfare' ? 300 : (def.max ?? 1))
              : (def.list?.[0] ?? 1)
        probes.push({
          key: `${rawSrc}:${def.sheet}:${def.name}`,
          src: mappedSrc,
          sheet: def.sheet,
          name: def.name,
          previewValue: previewVal,
        })
      }
    }

    pushProbes(focusedSrc, focusedMember.charKey, false, focusedMember)
    pushProbes(focusedSrc, focusedMember.weaponKey, false)
    for (const sk of activeMainSets) pushProbes(focusedSrc, sk, false)
    if (activeResonances.has('cryo') || activeResonances.has('geo')) pushProbes('all', 'static', false)
    if (activeResonances.has('dendro')) pushProbes('all', 'reso', false)

    for (const slotIdx of otherSlots) {
      const m = members[slotIdx]
      if (!m) continue
      const rawSrc = `slot${slotIdx}`
      const effectiveSet4 = (m.setMode === 'manual' ? m.set4 : '') || (m.useDbEquipment ? (teammateDbSet4BySlot[slotIdx] ?? '') : '')
      pushProbes(rawSrc, m.charKey, true, m, true)
      pushProbes(rawSrc, m.weaponKey, true, undefined, true)
      if (effectiveSet4) pushProbes(rawSrc, effectiveSet4, true, undefined, true)
      if (moonsignCount >= 2 && !isMoonsignCharacter(m.charKey)) {
        pushProbes(rawSrc, 'moonsign', true)
      }
    }

    const mappedActiveMember: '0' | '1' | '2' | '3' = slotToPando.get(onFieldSlot) ?? '0'

    return {
      mainCharacter,
      mainWeapon,
      teammateInputs,
      pandoToSlot,
      activeConditionals,
      probes,
      mappedActiveMember,
      allowedSheetsByRawSrc,
      isAllowedResonanceCond,
      enemy: {
        level: enemyLevel,
        resistance: enemyRes / 100,
        defRed_: enemyDefRed_ > 0 ? enemyDefRed_ / 100 : undefined,
        defIgn_: enemyDefIgn_ > 0 ? enemyDefIgn_ / 100 : undefined,
      },
    }
  }, [
    focusedMember,
    effectiveFocusedSlot,
    otherSlots,
    members,
    artifacts,
    teammateDbSet4BySlot,
    teamElements,
    activeResonances,
    condValues,
    condCatalog,
    activeMainSets,
    onFieldSlot,
    enemyLevel,
    enemyRes,
    enemyDefRed_,
    enemyDefIgn_,
  ])

  const previousPreviewConditions=useRef<ConditionalInput[]>([])
  const liveBusyRef=useRef(false)
  // One primary request supplies changed Buff effects AND the live panel.
  useEffect(() => {
    if (!hasAnyMember) {
      setLiveSnapshot(null)
      setLiveMateStatsBySlot({})
      setLiveLoading(false)
      return
    }
    if (!selectedFormula && resolvedMultiOptFrames.length === 0) return
    const seq = ++liveReqSeq.current
    liveBusyRef.current=true
    previewReqSeq.current++
    setLiveLoading(true)
    const timer = setTimeout(async () => {
      const targetTag = selectedFormula?.tag ?? resolvedMultiOptFrames[0]!.tag
      // Publish trigger effects first, then evaluate the damage/panel request.
      const probeRequest={evaluationLane:'base' as const,character:buildPayloadContext.mainCharacter,weapon:buildPayloadContext.mainWeapon,
        artifacts:mainEquippedArtifacts,targetTag,reaction:curOpt.targetMode==='single'?curOpt.reaction:'none' as const,
        frames:resolvedMultiOptFrames.length?resolvedMultiOptFrames:undefined,activeMember:buildPayloadContext.mappedActiveMember,
        teammates:buildPayloadContext.teammateInputs,conditionals:buildPayloadContext.activeConditionals,
        customBuffs,enemy:buildPayloadContext.enemy,critMode,includeSubstatPriority:showSubstatPriority};
      const current=JSON.stringify(buildPayloadContext.activeConditionals);
      const changed=buildPayloadContext.activeConditionals.filter(c=>!previousPreviewConditions.current.some(old=>old.src===c.src&&old.sheet===c.sheet&&old.name===c.name&&old.value===c.value));
      const removed=previousPreviewConditions.current.filter(c=>!buildPayloadContext.activeConditionals.some(now=>now.src===c.src&&now.sheet===c.sheet&&now.name===c.name));
      const touched=[...changed,...removed];
      const probes=touched.length
        ? buildPayloadContext.probes.filter(p=>touched.some(c=>c.src===p.src&&c.sheet===p.sheet&&c.name===p.name))
        : []
      try {
        const snap=await window.giao.evaluateLiveTeam({...probeRequest,probeConditionals:probes.length?probes:undefined});
        if(seq!==liveReqSeq.current)return;
        previousPreviewConditions.current=JSON.parse(current);
        if(probes.length){
          setLiveSnapshot(prev=>prev?{...prev,buffImpacts:{...prev.buffImpacts,...snap.buffImpacts}}:snap);
          // Paint the changed effect first, then publish the same response's panel.
          await new Promise<void>(resolve=>setTimeout(resolve,0));
          if(seq!==liveReqSeq.current)return;
        }
          const bySlot: Partial<Record<SlotIndex, LiveTeammateStats>> = {}
          for (const ts of snap.teammateStats) {
            const actualSlot = buildPayloadContext.pandoToSlot.get(ts.member)
            if (actualSlot !== undefined) {
              bySlot[actualSlot] = ts
            }
          }
          setLiveMateStatsBySlot(bySlot)
          setLiveSnapshot(prev=>({...snap,buffImpacts:{...prev?.buffImpacts,...snap.buffImpacts}}))
          liveBusyRef.current=false
          setLiveLoading(false)
        }catch(error){
          if (seq !== liveReqSeq.current) return
          liveBusyRef.current=false
          setLiveLoading(false)
          if (isSupersededEvaluationError(error)) return
          pushToast(
            'error',
            locale === 'chs'
              ? `实时预览失败：${error instanceof Error ? error.message : String(error)}`
              : `Live preview failed: ${error instanceof Error ? error.message : String(error)}`
          )
        }
    }, 60)
    return () => {clearTimeout(timer);if(liveReqSeq.current===seq){liveReqSeq.current++;liveBusyRef.current=false}}
  }, [
    hasAnyMember,
    selectedFormula,
    resolvedMultiOptFrames,
    mainEquippedArtifacts,
    buildPayloadContext,
    curOpt.targetMode,
    curOpt.reaction,
    customBuffs,
    critMode,
    showSubstatPriority,
  ])

  // Numeric card previews are lower priority than the live panel, and only requested for visible cards.
  useEffect(()=>{
    const seq=++previewReqSeq.current
    if(liveLoading||!hasAnyMember||(!selectedFormula&&!resolvedMultiOptFrames.length))return
    const probes=buildPayloadContext.probes.filter(p=>visibleBuffIds.has(`${p.sheet}:${p.name}`))
    if(!probes.length)return
    const timer=setTimeout(()=>{
      if(seq!==previewReqSeq.current||liveBusyRef.current)return
      // Short batches keep an obsolete visibility preview from occupying the
      // warm process for a whole screen of cards after the next user action.
      void (async()=>{
        for(let offset=0;offset<probes.length;offset+=4){
          if(seq!==previewReqSeq.current||liveBusyRef.current)return
          const snap=await window.giao.evaluateLiveTeam({evaluationLane:'preview',character:buildPayloadContext.mainCharacter,weapon:buildPayloadContext.mainWeapon,
            artifacts:mainEquippedArtifacts,targetTag:selectedFormula?.tag??resolvedMultiOptFrames[0]!.tag,
            reaction:curOpt.targetMode==='single'?curOpt.reaction:'none',frames:resolvedMultiOptFrames.length?resolvedMultiOptFrames:undefined,
            activeMember:buildPayloadContext.mappedActiveMember,teammates:buildPayloadContext.teammateInputs,
            conditionals:buildPayloadContext.activeConditionals,probeConditionals:probes.slice(offset,offset+4),customBuffs,enemy:buildPayloadContext.enemy,critMode,
          })
          if(seq!==previewReqSeq.current)return
          setLiveSnapshot(prev=>prev?{...prev,buffImpacts:{...prev.buffImpacts,...snap.buffImpacts}}:prev)
          await new Promise<void>(resolve=>setTimeout(resolve,0))
        }
      })().catch((error)=>{
        if (isSupersededEvaluationError(error)) return
        pushToast(
          'error',
          locale === 'chs'
            ? `Buff 预览失败：${error instanceof Error ? error.message : String(error)}`
            : `Buff preview failed: ${error instanceof Error ? error.message : String(error)}`
        )
      })
    },180)
    return()=>{clearTimeout(timer);previewReqSeq.current++}
  },[
    visibleBuffIds,
    liveLoading,
    hasAnyMember,
    selectedFormula,
    resolvedMultiOptFrames,
    mainEquippedArtifacts,
    buildPayloadContext,
    curOpt.targetMode,
    curOpt.reaction,
    customBuffs,
    critMode,
  ])

  // Real-time GO-style Full Damage Sheet evaluation when 'sheet' tab is open
  useEffect(() => {
    if (activeTab !== 'sheet') return
    if (!hasAnyMember) {
      setFullSheet(null)
      setFullSheetLoading(false)
      return
    }
    if (!selectedFormula && resolvedMultiOptFrames.length === 0) return
    const seq = ++fullSheetSeq.current
    setFullSheetLoading(true)
    const timer = setTimeout(() => {
      const targetTag = selectedFormula?.tag ?? resolvedMultiOptFrames[0]!.tag
      window.giao
        .evaluateFullDamageSheet({
          character: buildPayloadContext.mainCharacter,
          weapon: buildPayloadContext.mainWeapon,
          artifacts: mainEquippedArtifacts,
          targetTag,
          reaction: curOpt.targetMode === 'single' ? curOpt.reaction : 'none',
          frames: resolvedMultiOptFrames.length > 0 ? resolvedMultiOptFrames : undefined,
          activeMember: buildPayloadContext.mappedActiveMember,
          teammates: buildPayloadContext.teammateInputs,
          conditionals: buildPayloadContext.activeConditionals,
          customBuffs,
          enemy: buildPayloadContext.enemy,
          critMode,
        })
        .then((res) => {
          if (seq !== fullSheetSeq.current) return
          setFullSheet(res)
          setFullSheetLoading(false)
        })
        .catch((error) => {
          if (seq === fullSheetSeq.current) setFullSheetLoading(false)
          if (isSupersededEvaluationError(error)) return
          pushToast(
            'error',
            locale === 'chs'
              ? `完整伤害面板演算失败：${error instanceof Error ? error.message : String(error)}`
              : `Full damage sheet failed: ${error instanceof Error ? error.message : String(error)}`
          )
        })
    }, 60)
    return () => {
      clearTimeout(timer)
      if (fullSheetSeq.current === seq) fullSheetSeq.current++
    }
  }, [
    activeTab,
    hasAnyMember,
    selectedFormula,
    resolvedMultiOptFrames,
    mainEquippedArtifacts,
    buildPayloadContext,
    curOpt.targetMode,
    curOpt.reaction,
    customBuffs,
    critMode,
    locale,
    pushToast,
  ])

  // Dynamic reaction options based on character element, skill element, and active team infusions
  const singleAvailableReactions: ReactionOptionInfo[] = useMemo(() => {
    if (!hasAnyMember) return getAvailableReactionOptions({})
    return getAvailableReactionOptions({
      charElement: mainElement,
      weaponType: mainWeaponType,
      targetElement: selectedFormula?.element,
      activeInfusion: liveSnapshot?.activeInfusion,
      activeMember: buildPayloadContext.mappedActiveMember,
      teammates: buildPayloadContext.teammateInputs,
      conditionals: buildPayloadContext.activeConditionals,
    })
  }, [
    hasAnyMember,
    mainElement,
    mainWeaponType,
    selectedFormula?.element,
    liveSnapshot?.activeInfusion,
    buildPayloadContext.mappedActiveMember,
    buildPayloadContext.teammateInputs,
    buildPayloadContext.activeConditionals,
  ])

  const getFrameReactions = (formulaId: string): ReactionOptionInfo[] => {
    if (!hasAnyMember) return getAvailableReactionOptions({})
    const f = formulas.find((item) => item.id === formulaId)
    return getAvailableReactionOptions({
      charElement: mainElement,
      weaponType: mainWeaponType,
      targetElement: f?.element,
      activeInfusion: liveSnapshot?.activeInfusion,
      activeMember: buildPayloadContext.mappedActiveMember,
      teammates: buildPayloadContext.teammateInputs,
      conditionals: buildPayloadContext.activeConditionals,
    })
  }

  // Auto-reset invalid reaction when character/skill/infusion changes (both single & Multi-Opt)
  useEffect(() => {
    if (!hasAnyMember) return
    let changed = false
    const patch: Partial<MemberOptConfig> = {}
    if (curOpt.reaction !== 'none' && !singleAvailableReactions.some((r) => r.mode === curOpt.reaction)) {
      patch.reaction = 'none'
      changed = true
    }
    if (curOpt.multiOptFrames.length > 0) {
      let framesChanged = false
      const nextFrames = curOpt.multiOptFrames.map((fr) => {
        if (fr.reaction === 'none') return fr
        const allowed = getFrameReactions(fr.formulaId)
        if (!allowed.some((r) => r.mode === fr.reaction)) {
          framesChanged = true
          return { ...fr, reaction: 'none' as ReactionMode }
        }
        return fr
      })
      if (framesChanged) {
        patch.multiOptFrames = nextFrames
        changed = true
      }
    }
    if (changed) updateCurOpt(patch)
  }, [hasAnyMember, curOpt.reaction, curOpt.multiOptFrames, singleAvailableReactions, liveSnapshot?.activeInfusion])

  // Clear cached build sheets when team/weapon/buffs/reaction/critMode/enemy change
  useEffect(() => {
    setBuildSheetsByKey((prev) => (Object.keys(prev).length > 0 ? {} : prev))
  }, [buildPayloadContext, critMode, customBuffs, curOpt.reaction, curOpt.selectedFormulaId, curOpt.targetMode])

  const artById = useMemo(() => {
    const map = new Map<string, (typeof artifacts)[number]>()
    for (const a of artifacts) map.set(a.id, a)
    return map
  }, [artifacts])

  // Auto-refetch expanded result FullDamageSheet if cache was invalidated while open
  useEffect(() => {
    if (expandedBuildRank === null || !result) return
    const b = result.builds.find((x) => x.rank === expandedBuildRank)
    if (!b) return
    const chosenBuildArts = allArtifactSlotKeys
      .map((slot) => artById.get(b.artifactIds[slot]))
      .filter((a): a is ICachedArtifact => Boolean(a))
    const buildSheetCacheKey = `${charKey}:${b.rank}:${curOpt.reaction}:${critMode}:${curOpt.targetMode === 'multi' ? JSON.stringify(curOpt.multiOptFrames) : ''}:${JSON.stringify(b.artifactIds)}`
    if (buildSheetsByKey[buildSheetCacheKey] || loadingBuildSheetKey === buildSheetCacheKey) return
    const targetTag = selectedFormula?.tag ?? resolvedMultiOptFrames[0]?.tag
    if (!targetTag) return

    let cancelled = false
    setLoadingBuildSheetKey(buildSheetCacheKey)
    void window.giao
      .evaluateFullDamageSheet({
        character: buildPayloadContext.mainCharacter,
        weapon: buildPayloadContext.mainWeapon,
        artifacts: chosenBuildArts,
        targetTag,
        reaction: curOpt.targetMode === 'single' ? curOpt.reaction : 'none',
        frames: resolvedMultiOptFrames.length > 0 ? resolvedMultiOptFrames : undefined,
        activeMember: buildPayloadContext.mappedActiveMember,
        teammates: buildPayloadContext.teammateInputs,
        conditionals: buildPayloadContext.activeConditionals,
        customBuffs,
        enemy: buildPayloadContext.enemy,
        critMode,
      })
      .then((res) => {
        if (!cancelled) {
          setBuildSheetsByKey((prev) => ({ ...prev, [buildSheetCacheKey]: res }))
        }
      })
      .catch((error) => {
        if (cancelled || isSupersededEvaluationError(error)) return
        pushToast(
          'error',
          locale === 'chs'
            ? `配装伤害面板演算失败：${error instanceof Error ? error.message : String(error)}`
            : `Build sheet failed: ${error instanceof Error ? error.message : String(error)}`
        )
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingBuildSheetKey((cur) => (cur === buildSheetCacheKey ? null : cur))
        }
      })
    return () => {
      cancelled = true
    }
  }, [
    expandedBuildRank,
    result,
    buildSheetsByKey,
    loadingBuildSheetKey,
    buildPayloadContext,
    critMode,
    customBuffs,
    curOpt.reaction,
    curOpt.targetMode,
    curOpt.multiOptFrames,
    selectedFormula,
    resolvedMultiOptFrames,
    charKey,
    artById,
    locale,
    pushToast,
  ])

  const charSavedBuilds = useMemo<SavedCharacterBuild[]>(
    () => builds.filter((b) => normalizeTravelerKey(b.charKey) === normalizeTravelerKey(charKey)),
    [builds, charKey]
  )

  const equippedRosterCharKeys = useMemo<CharacterKey[]>(() => {
    const locs = new Set<string>()
    for (const a of artifacts) {
      if (a.location) locs.add(a.location)
    }
    return Array.from(locs) as CharacterKey[]
  }, [artifacts])

  // Consume jump-to-optimizer solo-simulation request from RosterPage
  useEffect(() => {
    if (!pendingFocusCharKey) return
    clearPendingAutoSave()
    hasDirtyDraftRef.current = false
    hasAutoLoadedTeamRef.current = true
    suppressAutoSaveRef.current = false
    syncBaselineOnNextRenderRef.current = true
    const soloMember = buildMemberFromDb(pendingFocusCharKey)
    const charLabel = getCharName(gameNames, pendingFocusCharKey, locale)
    const baseSoloName = locale === 'chs' ? `${charLabel} · 单人` : `${charLabel} · Solo`
    const existingNames = new Set(teams.map((tm) => tm.name.trim()))
    let soloTeamName = baseSoloName
    if (existingNames.has(soloTeamName)) {
      let n = 2
      while (existingNames.has(`${baseSoloName} ${n}`)) n++
      soloTeamName = `${baseSoloName} ${n}`
    }

    const soloId = createClientTeamId()
    setMembers([soloMember, null, null, null])
    setFocusedSlot(0)
    setOnFieldSlot(0)
    setTrackedActiveTeamId(soloId)
    setTeamNameDraft(soloTeamName)
    setCondValues({})
    setExcludeArtifactIds([])
    setExcludeCharKeys([])
    setResultArtifactId(null)
    setCustomBuffs({})
    setResultsByChar({})
    setResultMetaByChar({})
    setProgress(null)
    setExpandedBuildRank(null)
    setBuildSheetsByKey({})
    setCompareBuildId('')
    setCompareSheet(null)
    setLiveSnapshot(null)
    setFullSheet(null)
    setMemberOptConfigs((prev) => ({
      ...prev,
      [pendingFocusCharKey]: { ...DEFAULT_OPT_CONFIG },
    }))
    lastSavedPayloadRef.current = ''
    try {
      localStorage.setItem(`${LAST_TEAM_STORAGE_KEY}:${activeSlotId}`, soloId)
    } catch {
      // ignore
    }
    clearPendingFocusChar()

    const serializeMember = (m: TeamMemberState): SavedTeamPreset['teammates'][number] => ({
      charKey: m.charKey,
      level: m.level,
      ascension: m.ascension,
      constellation: m.constellation,
      talentAuto: m.talentAuto,
      talentSkill: m.talentSkill,
      talentBurst: m.talentBurst,
      weaponKey: m.weaponKey,
      weaponLevel: m.weaponLevel,
      weaponAscension: weaponAscensionFor(m),
      refinement: m.refinement,
      set4: m.set4 || '',
      setMode: m.setMode ?? 'equipped',
      useDbEquipment: m.useDbEquipment,
      statOverrides: m.statOverrides,
    })

    const soloPayload = {
      id: soloId,
      name: soloTeamName,
      charKey: soloMember.charKey,
      charLevel: soloMember.level,
      charAscension: soloMember.ascension,
      constellation: soloMember.constellation,
      talentAuto: soloMember.talentAuto,
      talentSkill: soloMember.talentSkill,
      talentBurst: soloMember.talentBurst,
      weaponKey: soloMember.weaponKey,
      weaponLevel: soloMember.weaponLevel,
      weaponAscension: weaponAscensionFor(soloMember),
      refinement: soloMember.refinement,
      slot0Set4: soloMember.set4 || undefined,
      slot0SetMode: soloMember.setMode ?? 'equipped',
      slot0UseDbEquipment: soloMember.useDbEquipment,
      slot0StatOverrides: soloMember.statOverrides,
      rosterSlots: [serializeMember(soloMember), null, null, null] as Array<
        SavedTeamPreset['teammates'][number]
      >,
      activeMember: '0' as const,
      focusedSlot: 0 as const,
      teammates: [null, null, null],
      targetMode: 'single' as const,
      selectedFormulaId: '',
      reaction: 'none' as const,
      multiOptFrames: [],
      critMode,
      enemyLevel,
      enemyRes,
      enemyDefRed_,
      enemyDefIgn_,
      excludeTeammates,
      excludeOthers,
      excludeLocked,
      excludeArtifactIds: [],
      excludeCharKeys: [],
      memberOptConfigs: {},
      condValues: {},
      customBuffs: {},
    }

    setAutoSaveStatus('saving')
    void saveTeamPreset(soloPayload, { silent: true, slotId: activeSlotId })
      .then(() => {
        if (activeTeamIdRef.current === soloId && !hasDirtyDraftRef.current) {
          setAutoSaveStatus('saved')
        }
      })
      .catch(() => {
        if (activeTeamIdRef.current === soloId) {
          setAutoSaveStatus('idle')
        }
      })
  }, [pendingFocusCharKey])

  useEffect(() => { setInvestment(prev=>({...prev,open:false}));setMainStatCompare(prev=>({...prev,open:false}));setResultArtifactId(null);setWeaponCompare(prev=>({...prev,open:false})) }, [activeTeamId, activeSlotId, charKey])

  // Reset compare baseline when focused character changes
  useEffect(() => {
    setCompareBuildId('')
    setCompareSheet(null)
  }, [charKey])

  // Evaluate Compare Baseline FullDamageSheet when a saved build is selected
  useEffect(() => {
    if (!compareBuildId || !hasAnyMember) {
      setCompareSheet(null)
      return
    }
    const targetBuild = builds.find((b) => b.id === compareBuildId && normalizeTravelerKey(b.charKey) === normalizeTravelerKey(charKey))
    const targetTag = selectedFormula?.tag ?? resolvedMultiOptFrames[0]?.tag
    if (!targetBuild || !targetTag) {
      setCompareSheet(null)
      return
    }
    const chosenArts = allArtifactSlotKeys
      .map((slot) => artById.get(targetBuild.artifactIds[slot]))
      .filter((a): a is ICachedArtifact => Boolean(a))
    let cancelled = false
    void window.giao
      .evaluateFullDamageSheet({
        character: buildPayloadContext.mainCharacter,
        weapon: {
          key: targetBuild.weaponKey as WeaponKey,
          level: targetBuild.weaponLevel,
          ascension: weaponAscensionFor(targetBuild),
          refinement: targetBuild.refinement as 1 | 2 | 3 | 4 | 5,
          location: charKeyToLocCharKey(charKey),
          lock: false,
        },
        artifacts: chosenArts,
        targetTag,
        reaction: curOpt.targetMode === 'single' ? curOpt.reaction : 'none',
        frames: resolvedMultiOptFrames.length > 0 ? resolvedMultiOptFrames : undefined,
        activeMember: buildPayloadContext.mappedActiveMember,
        teammates: buildPayloadContext.teammateInputs,
        conditionals: buildPayloadContext.activeConditionals,
        customBuffs,
        enemy: buildPayloadContext.enemy,
        critMode,
      })
      .then((res) => {
        if (!cancelled) setCompareSheet(res)
      })
      .catch(() => {
        if (!cancelled) setCompareSheet(null)
      })
    return () => {
      cancelled = true
    }
  }, [
    compareBuildId,
    builds,
    charKey,
    hasAnyMember,
    artById,
    buildPayloadContext,
    critMode,
    customBuffs,
    curOpt.reaction,
    curOpt.targetMode,
    selectedFormula,
    resolvedMultiOptFrames,
  ])

  const handleSaveCurrentBuild = async (name: string) => {
    const artifactIds = {} as Record<typeof allArtifactSlotKeys[number], string>
    for (const slot of allArtifactSlotKeys) {
      const found = mainEquippedArtifacts.find((a) => a.slotKey === slot)
      artifactIds[slot] = found?.id ?? ''
    }
    await saveCharacterBuild({
      name,
      charKey,
      weaponKey: focusedMember.weaponKey,
      weaponLevel: focusedMember.weaponLevel,
      weaponAscension: weaponAscensionFor(focusedMember),
      refinement: focusedMember.refinement,
      artifactIds,
      fallbackStats: liveSnapshot?.stats
        ? {
            atk: liveSnapshot.stats.atk,
            hp: liveSnapshot.stats.hp,
            def: liveSnapshot.stats.def,
            eleMas: liveSnapshot.stats.eleMas,
            enerRech_: liveSnapshot.stats.enerRech_,
            critRate_: liveSnapshot.stats.uncappedCritRate_ ?? liveSnapshot.stats.critRate_,
            critDMG_: liveSnapshot.stats.critDMG_,
          }
        : undefined,
    })
  }

  const handleInspectFormula = async (opts: {
    targetTag?: Tag
    statKey?: keyof LiveTeamSnapshotResponse['stats']
    artifacts?: ICachedArtifact[]
  }) => {
    if (!hasAnyMember) return
    const inspectedArtifacts = opts.artifacts ?? mainEquippedArtifacts
    const explainContext: FormulaExplainContext = {
      charKey: buildPayloadContext.mainCharacter.key,
      weaponKey: buildPayloadContext.mainWeapon.key,
      artifacts: inspectedArtifacts,
      teamElements,
      teammates: buildPayloadContext.teammateInputs.map((tm) => ({
        charKey: tm.character.key,
        weaponKey: tm.weapon.key,
      })),
      customBuffs,
    }
    setDebugModal({ open: true, loading: true, error: null, data: null, context: explainContext })
    try {
      const res = await window.giao.inspectFormula({
        character: buildPayloadContext.mainCharacter,
        weapon: buildPayloadContext.mainWeapon,
        artifacts: inspectedArtifacts,
        targetTag: opts.targetTag,
        statKey: opts.statKey,
        reaction: curOpt.targetMode === 'single' ? curOpt.reaction : 'none',
        activeMember: buildPayloadContext.mappedActiveMember,
        teammates: buildPayloadContext.teammateInputs,
        conditionals: buildPayloadContext.activeConditionals,
        customBuffs,
        enemy: buildPayloadContext.enemy,
        critMode,
        locale,
      })
      setDebugModal({ open: true, loading: false, error: null, data: res, context: explainContext })
    } catch (err) {
      setDebugModal({
        open: true,
        loading: false,
        error: err instanceof Error ? err.message : String(err),
        data: null,
        context: explainContext,
      })
    }
  }

  const activeTargetIds = useMemo(() => {
    if (curOpt.targetMode === 'multi' && curOpt.multiOptFrames.length > 0) {
      return new Set(curOpt.multiOptFrames.map((f) => f.formulaId))
    }
    return selectedFormula ? new Set([selectedFormula.id]) : new Set<string>()
  }, [curOpt.targetMode, curOpt.multiOptFrames, selectedFormula])

  const getNextDefaultTeamName = (existingTeams: readonly SavedTeamPreset[], loc: 'chs' | 'en') => {
    const used = new Set<number>()
    for (const tm of existingTeams) {
      const m = tm.name.trim().match(/^(?:队伍|Team)\s*(\d+)$/i)
      if (m) used.add(Number(m[1]))
    }
    let n = 1
    while (used.has(n)) n++
    return loc === 'chs' ? `队伍 ${n}` : `Team ${n}`
  }

  const flushAutoSave = () => {
    clearPendingAutoSave()
    if (!hasDirtyDraftRef.current || suppressAutoSaveRef.current) return
    const ctx = latestSaveContextRef.current
    if (!ctx) return
    if (!activeTeamIdRef.current && !ctx.hasAnyMember && !ctx.hasName) {
      hasDirtyDraftRef.current = false
      return
    }
    if (useAppStore.getState().activeSlotId !== ctx.slotId) {
      hasDirtyDraftRef.current = false
      return
    }
    const targetId = activeTeamIdRef.current || createClientTeamId()
    activeTeamIdRef.current = targetId
    hasAutoLoadedTeamRef.current = true
    lastSavedPayloadRef.current = ctx.serialized
    hasDirtyDraftRef.current = false
    try {
      localStorage.setItem(`${LAST_TEAM_STORAGE_KEY}:${ctx.slotId}`, targetId)
    } catch {
      // ignore
    }
    void useAppStore
      .getState()
      .saveTeamPreset({ ...ctx.payload, id: targetId }, { silent: true, slotId: ctx.slotId })
      .then(() => {
        if (activeTeamIdRef.current === targetId && !hasDirtyDraftRef.current) {
          setAutoSaveStatus('saved')
        }
      })
      .catch(() => {
        if (activeTeamIdRef.current === targetId) {
          setAutoSaveStatus('idle')
        }
      })
  }

  const handleCreateBlankTeam = () => {
    rememberAllCurrentMembers()
    flushAutoSave()
    hasDirtyDraftRef.current = false
    hasAutoLoadedTeamRef.current = true
    suppressAutoSaveRef.current = false
    syncBaselineOnNextRenderRef.current = true
    const newId = createClientTeamId()
    const newName = getNextDefaultTeamName(teams, locale)
    setTrackedActiveTeamId(newId)
    setTeamNameDraft(newName)
    setMembers([null, null, null, null])
    setFocusedSlot(0)
    setOnFieldSlot(0)
    setCondValues({})
    setExcludeArtifactIds([])
    setExcludeCharKeys([])
    setResultArtifactId(null)
    setCustomBuffs({})
    setLiveSnapshot(null)
    setFullSheet(null)
    setExpandedBuildRank(null)
    setBuildSheetsByKey({})
    lastSavedPayloadRef.current = ''
    try {
      localStorage.setItem(`${LAST_TEAM_STORAGE_KEY}:${activeSlotId}`, newId)
    } catch {
      // ignore
    }

    const blankPayload = {
      id: newId,
      name: newName,
      charKey: 'RaidenShogun',
      charLevel: 90,
      charAscension: 6,
      constellation: 0,
      talentAuto: 9,
      talentSkill: 9,
      talentBurst: 9,
      weaponKey: 'EngulfingLightning',
      weaponLevel: 90,
      weaponAscension: 6,
      refinement: 1,
      rosterSlots: [null, null, null, null] as Array<SavedTeamPreset['teammates'][number]>,
      activeMember: '0' as const,
      focusedSlot: 0 as const,
      teammates: [null, null, null],
      targetMode: 'single' as const,
      selectedFormulaId: '',
      reaction: 'none' as const,
      multiOptFrames: [],
      critMode,
      enemyLevel,
      enemyRes,
      enemyDefRed_,
      enemyDefIgn_,
      excludeTeammates,
      excludeOthers,
      excludeLocked,
      excludeArtifactIds: [],
      excludeCharKeys: [],
      memberOptConfigs: {},
      condValues: {},
      customBuffs: {},
    }
    setAutoSaveStatus('saving')
    void saveTeamPreset(blankPayload, { silent: true, slotId: activeSlotId })
      .then(() => {
        if (activeTeamIdRef.current === newId && !hasDirtyDraftRef.current) {
          setAutoSaveStatus('saved')
        }
      })
      .catch(() => {
        if (activeTeamIdRef.current === newId) {
          setAutoSaveStatus('idle')
        }
      })
  }

  const pageMountedRef = useRef(true)
  useEffect(() => {
    pageMountedRef.current = true
    return () => { pageMountedRef.current = false }
  }, [])
  // Undoing a delete of the team on screen puts it back on screen — unless another team was opened or the draft was edited since.
  const reopenRestoredTeam = (preset: SavedTeamPreset) => {
    // The toast outlives the page: after leaving the optimizer the restored team is simply back in the list.
    if (!pageMountedRef.current || activeTeamIdRef.current || hasDirtyDraftRef.current) return
    handleLoadTeam(preset, { silent: true })
  }

  // Team Preset Load / Save / Auto-Save
  const handleLoadTeam = (preset: SavedTeamPreset, options?: { silent?: boolean }) => {
    if (preset.id !== activeTeamIdRef.current) {
      rememberAllCurrentMembers()
      flushAutoSave()
    }
    clearPendingAutoSave()
    hasDirtyDraftRef.current = false
    hasAutoLoadedTeamRef.current = true
    suppressAutoSaveRef.current = false
    syncBaselineOnNextRenderRef.current = true
    setTrackedActiveTeamId(preset.id)
    setTeamNameDraft(preset.name)
    try {
      localStorage.setItem(`${LAST_TEAM_STORAGE_KEY}:${activeSlotId}`, preset.id)
    } catch {
      // Ignore storage errors
    }

    const toMemberState = (
      m: SavedTeamPreset['teammates'][number] | undefined | null
    ): TeamMemberState | null => {
      if (!m) return null
      const lv = Math.max(1, Math.min(100, m.level))
      return {
        charKey: normalizeTravelerKey(m.charKey) as CharacterKey,
        level: lv,
        ascension: clampAscension(m.ascension, lv),
        constellation: m.constellation,
        talentAuto: m.talentAuto ?? 6,
        talentSkill: m.talentSkill ?? 9,
        talentBurst: m.talentBurst,
        weaponKey: m.weaponKey as WeaponKey,
        weaponLevel: m.weaponLevel ?? 90,
        weaponAscension: weaponAscensionFor({weaponKey:m.weaponKey,weaponLevel:m.weaponLevel??90,weaponAscension:m.weaponAscension,charKey:m.charKey}),
        refinement: m.refinement,
        set4: (m.set4 || '') as ArtifactSetKey | '',
        setMode: m.setMode ?? (m.set4 && !artifacts.some(a=>a.location===charKeyToLocCharKey(m.charKey as CharacterKey)) ? 'manual' : 'equipped'),
        useDbEquipment: m.useDbEquipment ?? true,
        statOverrides: m.statOverrides,
      }
    }

    let nextMembers: [
      TeamMemberState | null,
      TeamMemberState | null,
      TeamMemberState | null,
      TeamMemberState | null,
    ]
    if (Array.isArray(preset.rosterSlots) && preset.rosterSlots.length === 4) {
      nextMembers = [
        toMemberState(preset.rosterSlots[0]),
        toMemberState(preset.rosterSlots[1]),
        toMemberState(preset.rosterSlots[2]),
        toMemberState(preset.rosterSlots[3]),
      ]
    } else {
      const slot0Level = Math.max(1, Math.min(100, preset.charLevel))
      const slot0: TeamMemberState = {
        charKey: normalizeTravelerKey(preset.charKey) as CharacterKey,
        level: slot0Level,
        ascension: clampAscension(preset.charAscension, slot0Level),
        constellation: preset.constellation,
        talentAuto: preset.talentAuto,
        talentSkill: preset.talentSkill,
        talentBurst: preset.talentBurst,
        weaponKey: preset.weaponKey as WeaponKey,
        weaponLevel: preset.weaponLevel,
        weaponAscension: weaponAscensionFor({weaponKey:preset.weaponKey,weaponLevel:preset.weaponLevel??90,weaponAscension:preset.weaponAscension,charKey:preset.charKey}),
        refinement: preset.refinement,
        set4: (preset.slot0Set4 || '') as ArtifactSetKey | '',
        setMode: preset.slot0SetMode ?? (preset.slot0Set4 && !artifacts.some(a=>a.location===charKeyToLocCharKey(preset.charKey as CharacterKey)) ? 'manual' : 'equipped'),
        useDbEquipment: preset.slot0UseDbEquipment ?? true,
        statOverrides: preset.slot0StatOverrides,
      }
      const loadedMates = [0, 1, 2].map((i) => toMemberState(preset.teammates[i]))
      nextMembers = [slot0, loadedMates[0] ?? null, loadedMates[1] ?? null, loadedMates[2] ?? null]
    }

    nextMembers=nextMembers.map(m=>{
      if(!m)return m
      const p=resolveCharacterDefaults(m.charKey,useAppStore.getState().characters,teams)
      return p?{...m,level:p.level,ascension:p.ascension,constellation:p.constellation,talentAuto:p.talent.auto,talentSkill:p.talent.skill,talentBurst:p.talent.burst}:m
    }) as typeof nextMembers
    const occupied = new Set<string>()
    nextMembers = nextMembers.map(m => {
      if (!m) return null
      const loc = charKeyToLocCharKey(m.charKey)
      if (occupied.has(loc)) return null
      occupied.add(loc)
      return m
    }) as typeof nextMembers
    setMembers(nextMembers)
    const firstValid = ALL_SLOTS.find((i) => nextMembers[i] !== null) ?? 0
    const nextFocused: SlotIndex =
      preset.focusedSlot !== undefined && nextMembers[preset.focusedSlot]
        ? preset.focusedSlot
        : firstValid
    setFocusedSlot(nextFocused)

    const rawOnField = Number(preset.activeMember) as SlotIndex
    setOnFieldSlot(nextMembers[rawOnField] ? rawOnField : nextFocused)

    const targetChar = nextMembers[nextFocused]?.charKey
    setMemberOptConfigs(() => {
      const nextMap: Partial<Record<CharacterKey, MemberOptConfig>> = {}
      if (preset.memberOptConfigs) {
        for (const [ck, cfg] of Object.entries(preset.memberOptConfigs)) {
          const prefs = resolveArtifactSetPrefs({
            setFilter2: (cfg.setFilter2 ?? []) as ArtifactSetKey[],
            setFilter4: (cfg.setFilter4 ?? []) as ArtifactSetKey[],
            allow2pc: cfg.allow2pc,
            allow4pc: cfg.allow4pc,
            allowRainbow3: cfg.allowRainbow3,
            allowRainbow5: cfg.allowRainbow5,
            allowRainbow: cfg.allowRainbow,
          })
          nextMap[normalizeTravelerKey(ck) as CharacterKey] = {
            targetMode: cfg.targetMode,
            selectedFormulaId: cfg.selectedFormulaId?.split(':').map(normalizeTravelerKey).join(':'),
            reaction: cfg.reaction,
            multiOptFrames: (cfg.multiOptFrames ?? []).map(f=>({...f,formulaId:f.formulaId.split(':').map(normalizeTravelerKey).join(':')})),
            setFilter4: prefs.setFilter4,
            setFilter2: prefs.setFilter2,
            allowRainbow: cfg.allowRainbow ?? false,
            allow2pc: prefs.allow2pc,
            allow4pc: prefs.allow4pc,
            allowRainbow3: prefs.allowRainbow3,
            allowRainbow5: prefs.allowRainbow5,
            sandsMains: (cfg.sandsMains ?? []) as MainStatKey[],
            gobletMains: (cfg.gobletMains ?? []) as MainStatKey[],
            circletMains: (cfg.circletMains ?? []) as MainStatKey[],
            minER: cfg.minER ?? '',
            minCR: cfg.minCR ?? '',
            minEM: cfg.minEM ?? '',
            customConstraints: cfg.customConstraints ?? [],
          }
        }
      }
      if (targetChar && !preset.memberOptConfigs?.[targetChar]) {
        nextMap[targetChar] = {
          ...(nextMap[targetChar] ?? DEFAULT_OPT_CONFIG),
          targetMode: preset.targetMode,
          selectedFormulaId: preset.selectedFormulaId.split(':').map(normalizeTravelerKey).join(':'),
          reaction: preset.reaction,
          multiOptFrames: (preset.multiOptFrames ?? []).map(f=>({...f,formulaId:f.formulaId.split(':').map(normalizeTravelerKey).join(':')})),
        }
      }
      return nextMap
    })

    setCritMode(preset.critMode)
    setEnemyLevel(preset.enemyLevel)
    setEnemyRes(preset.enemyRes)
    setEnemyDefRed_(preset.enemyDefRed_ ?? 0)
    setEnemyDefIgn_(preset.enemyDefIgn_ ?? 0)
    setExcludeTeammates(preset.excludeTeammates ?? true)
    setExcludeOthers(preset.excludeOthers ?? false)
    setExcludeLocked(preset.excludeLocked ?? false)
    setExcludeCharKeys((preset.excludeCharKeys ?? []) as CharacterKey[])
    setExcludeArtifactIds(preset.excludeArtifactIds ?? [])
    setResultArtifactId(null)
    setCondValues(Object.fromEntries(Object.entries(migrateCondKeysToSlotFormat(preset.condValues)).map(([key,value])=>[key.split(':').map(part=>normalizeTravelerKey(part)).join(':'),value])))
    setCustomBuffs((preset.customBuffs as CustomBonusBuffs) ?? {})
    setAutoSaveStatus('idle')
    if (!options?.silent) {
      pushToast('info', locale === 'chs' ? `已切换至队伍「${preset.name}」` : `Loaded team "${preset.name}"`)
    }
  }

  const currentTeamPresetPayload = useMemo(() => {
    const slot0 = members[0] ?? focusedMember
    const other3: Array<TeamMemberState | null> = members[0]
      ? [members[1], members[2], members[3]]
      : ALL_SLOTS.filter((i) => i !== effectiveFocusedSlot).map((i) => members[i])

    const defaultName = getNextDefaultTeamName(teams, locale)
    const name = teamNameDraft.trim() || defaultName

    const serializeSlot = (m: TeamMemberState | null) =>
      m
        ? {
            charKey: m.charKey,
            level: m.level,
            ascension: m.ascension,
            constellation: m.constellation,
            talentAuto: m.talentAuto,
            talentSkill: m.talentSkill,
            talentBurst: m.talentBurst,
            weaponKey: m.weaponKey,
            weaponLevel: m.weaponLevel,
            weaponAscension: weaponAscensionFor(m),
            refinement: m.refinement,
            set4: m.set4,
            setMode: m.setMode ?? 'equipped',
            useDbEquipment: m.useDbEquipment,
            statOverrides: m.statOverrides,
          }
        : null

    const serializedMemberOptConfigs: Record<string, SavedMemberOptConfig> = {}
    for (const [ck, cfg] of Object.entries(memberOptConfigs)) {
      if (!cfg) continue
      serializedMemberOptConfigs[ck] = {
        targetMode: cfg.targetMode,
        selectedFormulaId: cfg.selectedFormulaId?.split(':').map(normalizeTravelerKey).join(':'),
        reaction: cfg.reaction,
        multiOptFrames: cfg.multiOptFrames,
        setFilter4: cfg.setFilter4,
        setFilter2: cfg.setFilter2,
        allowRainbow: cfg.allowRainbow,
        allow2pc: cfg.allow2pc,
        allow4pc: cfg.allow4pc,
        allowRainbow3: cfg.allowRainbow3,
        allowRainbow5: cfg.allowRainbow5,
        sandsMains: cfg.sandsMains,
        gobletMains: cfg.gobletMains,
        circletMains: cfg.circletMains,
        minER: cfg.minER,
        minCR: cfg.minCR,
        minEM: cfg.minEM,
        customConstraints: cfg.customConstraints ?? [],
      }
    }

    return {
      name,
      charKey: slot0.charKey,
      charLevel: slot0.level,
      charAscension: slot0.ascension,
      constellation: slot0.constellation,
      talentAuto: slot0.talentAuto,
      talentSkill: slot0.talentSkill,
      talentBurst: slot0.talentBurst,
      weaponKey: slot0.weaponKey,
      weaponLevel: slot0.weaponLevel,
      weaponAscension: weaponAscensionFor(slot0),
      refinement: slot0.refinement,
      slot0Set4: slot0.set4,
      slot0SetMode: slot0.setMode ?? 'equipped',
      slot0UseDbEquipment: slot0.useDbEquipment,
      slot0StatOverrides: slot0.statOverrides,
      rosterSlots: [
        serializeSlot(members[0]),
        serializeSlot(members[1]),
        serializeSlot(members[2]),
        serializeSlot(members[3]),
      ],
      activeMember: String(onFieldSlot) as '0' | '1' | '2' | '3',
      focusedSlot: effectiveFocusedSlot,
      teammates: other3.map(serializeSlot),
      targetMode: curOpt.targetMode,
      selectedFormulaId: curOpt.selectedFormulaId,
      reaction: curOpt.reaction,
      multiOptFrames: curOpt.multiOptFrames,
      critMode,
      enemyLevel,
      enemyRes,
      enemyDefRed_,
      enemyDefIgn_,
      excludeTeammates,
      excludeOthers,
      excludeLocked,
      excludeCharKeys: excludeCharKeys as string[],
      excludeArtifactIds,
      memberOptConfigs: serializedMemberOptConfigs,
      condValues,
      customBuffs: customBuffs as Record<string, number | undefined>,
    }
  }, [
    members,
    focusedMember,
    effectiveFocusedSlot,
    gameNames,
    locale,
    teamNameDraft,
    onFieldSlot,
    curOpt,
    critMode,
    enemyLevel,
    enemyRes,
    enemyDefRed_,
    enemyDefIgn_,
    excludeTeammates,
    excludeOthers,
    excludeLocked,
    excludeCharKeys,
    excludeArtifactIds,
    memberOptConfigs,
    condValues,
    customBuffs,
  ])

  // Auto-restore last opened team preset on initial load (skip if jumped from RosterPage with pendingFocusCharKey)
  useEffect(() => {
    if (hasAutoLoadedTeamRef.current || teams.length === 0) return
    hasAutoLoadedTeamRef.current = true
    if (pendingFocusCharKey) return
    let target: SavedTeamPreset | undefined
    try {
      const lastId = localStorage.getItem(`${LAST_TEAM_STORAGE_KEY}:${activeSlotId}`)
      if (lastId) target = teams.find((t) => t.id === lastId)
    } catch {
      // Ignore storage errors
    }
    const chosen = target ?? teams[0]
    if (chosen) {
      handleLoadTeam(chosen, { silent: true })
    }
  }, [teams])

  // Persist per-character member & buff trigger memory whenever active team changes
  useEffect(() => {
    if (!hasAnyMember) return
    rememberAllCurrentMembers(activeSlotId)
  }, [activeSlotId, hasAnyMember, members, condValues])

  // Auto-save edits (also auto-creates & binds a team preset when editing an unsaved team)
  useEffect(() => {
    const serialized = JSON.stringify(currentTeamPresetPayload)
    latestSaveContextRef.current = {
      payload: currentTeamPresetPayload,
      serialized,
      slotId: activeSlotId,
      hasAnyMember,
      hasName: teamNameDraft.trim().length > 0,
    }
    if (syncBaselineOnNextRenderRef.current || !lastSavedPayloadRef.current) {
      syncBaselineOnNextRenderRef.current = false
      lastSavedPayloadRef.current = serialized
      hasDirtyDraftRef.current = false
      return
    }
    if (suppressAutoSaveRef.current || serialized === lastSavedPayloadRef.current) {
      hasDirtyDraftRef.current = false
      return
    }
    if (!activeTeamIdRef.current && !hasAnyMember && !teamNameDraft.trim()) {
      return
    }

    if (!activeTeamIdRef.current) {
      const newId = createClientTeamId()
      setTrackedActiveTeamId(newId)
      hasAutoLoadedTeamRef.current = true
      if (!teamNameDraft.trim()) {
        setTeamNameDraft(currentTeamPresetPayload.name)
      }
      try {
        localStorage.setItem(`${LAST_TEAM_STORAGE_KEY}:${activeSlotId}`, newId)
      } catch {
        // ignore
      }
    }

    hasDirtyDraftRef.current = true
    setAutoSaveStatus('saving')
    clearPendingAutoSave()
    pendingAutoSaveTimerRef.current = setTimeout(() => {
      flushAutoSave()
    }, 350)
    return () => {
      clearPendingAutoSave()
    }
  }, [activeTeamId, currentTeamPresetPayload, activeSlotId, hasAnyMember, teamNameDraft])

  // Flush any pending team auto-save synchronously when leaving OptimizerPage or closing the window
  useEffect(() => {
    const onBeforeUnload = () => flushAutoSave()
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
      flushAutoSave()
    }
  }, [])

  const handleSaveTeam = async (asNew: boolean) => {
    clearPendingAutoSave()
    hasDirtyDraftRef.current = false
    hasAutoLoadedTeamRef.current = true
    const serialized = JSON.stringify(currentTeamPresetPayload)
    const targetId = asNew ? createClientTeamId() : activeTeamIdRef.current || createClientTeamId()
    const savedList = await saveTeamPreset(
      {
        ...currentTeamPresetPayload,
        id: targetId,
      },
      { slotId: activeSlotId }
    )
    const created = savedList.find((x) => x.id === targetId) ?? savedList[0]
    const finalId = created?.id ?? targetId
    lastSavedPayloadRef.current = serialized
    setTrackedActiveTeamId(finalId)
    setTeamNameDraft(created?.name ?? currentTeamPresetPayload.name)
    setAutoSaveStatus('saved')
    try {
      localStorage.setItem(`${LAST_TEAM_STORAGE_KEY}:${activeSlotId}`, finalId)
    } catch {
      // Ignore storage errors
    }
  }

  const toggleMainStat = (
    field: 'sandsMains' | 'gobletMains' | 'circletMains',
    key: MainStatKey
  ) => {
    setMemberOptConfigs((prev) => {
      const cur = prev[charKey] ?? DEFAULT_OPT_CONFIG
      const list = cur[field]
      const next = {
        ...cur,
        [field]: list.includes(key) ? list.filter((x) => x !== key) : [...list, key],
      }
      return { ...prev, [charKey]: { ...next, ...resolveArtifactSetPrefs(next) } }
    })
  }

  const hasValidSetShape = curOpt.allow4pc || curOpt.allow2pc || curOpt.allowRainbow5

  const runGenerationRef = useRef(0)
  const ownedRunRef = useRef(false)
  // Bump on inventory array identity change without stringifying full catalogs.
  const inventoryEpoch = useMemo(() => inventoryEpochFor(artifacts, weapons), [artifacts, weapons])
  // Exclude team display name so renaming does not wipe optimizer results.
  const contextKey = useMemo(() => {
    const { name: _teamName, ...combatTeam } = currentTeamPresetPayload
    return JSON.stringify([
      activeSlotId,
      combatTeam,
      artifacts.length,
      weapons.length,
      inventoryEpoch,
      minLevel,
      topN,
      solverThreads,
    ])
  }, [
    activeSlotId,
    currentTeamPresetPayload,
    artifacts.length,
    weapons.length,
    inventoryEpoch,
    minLevel,
    topN,
    solverThreads,
  ])
  const contextRef = useRef<string | null>(null)
  const restoredResultsRef = useRef(false)
  // Which context the results on screen were solved for; only those get cached.
  const resultsOwnerKeyRef = useRef<string | null>(null)
  useEffect(() => {
    if (contextRef.current === contextKey) return
    const firstRender = contextRef.current === null
    contextRef.current = contextKey
    // The team loads a moment after mount, so the matching key can arrive on a later render; restore at most once.
    const cached = optimizerResultsCache
    if (!restoredResultsRef.current && cached && cached.contextKey === contextKey) {
      restoredResultsRef.current = true
      resultsOwnerKeyRef.current = contextKey
      setResultsByChar(cached.resultsByChar as typeof resultsByChar)
      setResultMetaByChar(cached.resultMetaByChar as typeof resultMetaByChar)
      setProgress(cached.progress as typeof progress)
      setActiveTab(cached.activeTab)
      return
    }
    if (firstRender) return
    resultsOwnerKeyRef.current = null
    runGenerationRef.current++
    setResultsByChar({})
    setResultMetaByChar({})
    setBuildSheetsByKey({})
    setCompareSheet(null)
    setProgress(null)
    if (ownedRunRef.current) {
      ownedRunRef.current = false
      void window.giao.cancelOptimization()
      setRunning(false)
    }
  }, [contextKey])
  useEffect(() => {
    // Skip mid-run: progress then holds partial numbers, and a run is cancelled when the page unmounts.
    if (running || Object.keys(resultsByChar).length === 0 || resultsOwnerKeyRef.current !== contextKey) return
    restoredResultsRef.current = true
    optimizerResultsCache = { contextKey, resultsByChar, resultMetaByChar, progress, activeTab }
  }, [running, contextKey, resultsByChar, resultMetaByChar, progress, activeTab])
  useEffect(() => () => {
    runGenerationRef.current++
    if (ownedRunRef.current) void window.giao.cancelOptimization()
  }, [])

  const makeOptimizationRequest = (): OptimizeArtifactsRequest => {
      const statFilters: Array<Omit<PandoStatFilter, 'disabled'>> = []
      if (curOpt.minER && Number(curOpt.minER) > 100) {
        // Pando final.enerRech_ is bonus-only (excluding base 100%)
        statFilters.push({
          tag: { qt: 'final', q: 'enerRech_' },
          value: (Number(curOpt.minER) - 100) / 100,
          isMax: false,
        })
      }
      if (curOpt.minCR && Number(curOpt.minCR) > 0) {
        statFilters.push({ tag: { qt: 'final', q: 'critRate_' }, value: Number(curOpt.minCR) / 100, isMax: false })
      }
      if (curOpt.minEM && Number(curOpt.minEM) > 0) {
        statFilters.push({ tag: { qt: 'final', q: 'eleMas' }, value: Number(curOpt.minEM), isMax: false })
      }

      const mainStatFilters: Partial<Record<'sands' | 'goblet' | 'circlet', MainStatKey[]>> = {}
      if (curOpt.sandsMains.length > 0) mainStatFilters.sands = curOpt.sandsMains
      if (curOpt.gobletMains.length > 0) mainStatFilters.goblet = curOpt.gobletMains
      if (curOpt.circletMains.length > 0) mainStatFilters.circlet = curOpt.circletMains

      const customConstraintsPayload: CustomConstraintInput[] = []
      for (const row of curOpt.customConstraints ?? []) {
        const f = formulaById.get(row.formulaId)
        const num = Number(row.valueStr)
        if (!f || !Number.isFinite(num) || row.valueStr.trim() === '') continue
        customConstraintsPayload.push({
          id: row.id,
          tag: f.tag,
          value: row.isPercentStat ? num / 100 : num,
          isMax: row.isMax,
          label: row.label,
        })
      }

      const maxThreads =
        solverThreads === 'auto'
          ? undefined
          : Math.max(1, Number(solverThreads) || 1)

      return {
        character: buildPayloadContext.mainCharacter,
        weapon: buildPayloadContext.mainWeapon,
        allArtifacts: artifacts,
        targetTag: selectedFormula?.tag ?? resolvedMultiOptFrames[0]!.tag,
        reaction: curOpt.targetMode === 'single' ? curOpt.reaction : 'none',
        frames: resolvedMultiOptFrames.length > 0 ? resolvedMultiOptFrames : undefined,
        activeMember: buildPayloadContext.mappedActiveMember,
        teammates: buildPayloadContext.teammateInputs,
        conditionals: buildPayloadContext.activeConditionals,
        customBuffs,
        enemy: buildPayloadContext.enemy,
        critMode,
        setFilter4: curOpt.setFilter4,
        setFilter2: curOpt.setFilter2,
        allowRainbow: curOpt.allowRainbow,
        allow2pc: curOpt.allow2pc,
        allow4pc: curOpt.allow4pc,
        allowRainbow3: curOpt.allowRainbow3,
        allowRainbow5: curOpt.allowRainbow5,
        mainStatFilters,
        statFilters,
        customConstraints: customConstraintsPayload.length > 0 ? customConstraintsPayload : undefined,
        maxThreads,
        minLevel,
        minRarity: 4,
        excludeLocked,
        excludeEquippedByOthers: excludeOthers,
        excludeTeammateArtifacts: excludeTeammates,
        excludeCharKeys: excludeCharKeys.length > 0 ? excludeCharKeys : undefined,
        excludeArtifactIds,
        topN,
      }
  }

  const handleRunOptimize = async () => {
    if (!hasAnyMember) {
      pushToast('error', locale === 'chs' ? '请先添加角色再开始优化' : 'Add a character first')
      return
    }
    if (!hasValidSetShape) {
      pushToast('error', locale === 'chs' ? '请至少开启一项圣遗物套装形状（4件套 / 2件套 / 5彩虹）' : 'Enable at least one artifact set shape')
      return
    }
    if (!selectedFormula && resolvedMultiOptFrames.length === 0) {
      pushToast('error', locale === 'chs' ? '请先选择一个优化目标或添加循环技能段' : 'Select a target first')
      return
    }
    setActiveTab('results')
    const generation = ++runGenerationRef.current
    const sourceContext = contextKey
    ownedRunRef.current = true
    setRunning(true)
    setProgress(null)
    try {
      const res = await window.giao.runOptimization(makeOptimizationRequest())
      if (generation !== runGenerationRef.current || contextRef.current !== sourceContext ||
          useAppStore.getState().activeSlotId !== activeSlotId || res.cancelled) return
      resultsOwnerKeyRef.current = sourceContext
      setResultsByChar((prev) => ({ ...prev, [charKey]: res }))
      setReveal({ charKey, seq: ++revealSeqRef.current })
      setResultMetaByChar((prev) => ({
        ...prev,
        [charKey]: {
          reaction: curOpt.reaction,
          targetFormulaId: curOpt.selectedFormulaId,
          targetMode: curOpt.targetMode,
          critMode,
          framesKey: JSON.stringify(curOpt.multiOptFrames),
        },
      }))
      setProgress(res.progress)
      setExpandedBuildRank(null)
      setBuildSheetsByKey({})
      if (res.builds.length > 0) {
        setConstraintsExpanded(false)
      }
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err))
    } finally {
      if (generation === runGenerationRef.current) {
        ownedRunRef.current = false
        setRunning(false)
      }
    }
  }

  const handleCancel = async () => {
    runGenerationRef.current++
    ownedRunRef.current = false
    await window.giao.cancelOptimization()
    setRunning(false)
  }

  // A chip pops in only when exactly one build was just added for the character on screen (not on load or switch).
  const knownBuildIdsRef = useRef(new Map<string, Set<string>>())
  const [freshBuildIds, setFreshBuildIds] = useState<ReadonlySet<string>>(() => new Set())
  useEffect(() => {
    const ids = charSavedBuilds.map((b) => b.id)
    const known = knownBuildIdsRef.current.get(charKey)
    knownBuildIdsRef.current.set(charKey, new Set(ids))
    if (!known || ids.length !== known.size + 1) return
    const fresh = ids.filter((id) => !known.has(id))
    if (fresh.length !== 1) return
    setFreshBuildIds(new Set(fresh))
    const timer = setTimeout(() => setFreshBuildIds(new Set()), 400)
    return () => clearTimeout(timer)
  }, [charKey, charSavedBuilds])

  const cardBg = 'bg-giao-card border-giao-hairline'
  const inputBg =
    'bg-giao-input border-giao-hairline-strong text-giao-text outline-none focus:border-giao-primary'

  const disabledCharsForPicker: CharacterKey[] = useMemo(() => {
    if (charPickerSlot === null) return []
    const out: CharacterKey[] = []
    for (const idx of ALL_SLOTS) {
      const m = members[idx]
      if (m && idx !== charPickerSlot) {
        if (m.charKey.startsWith('Traveler')) out.push(...Object.keys(gameNames?.characters ?? {}).filter((k) => /^Traveler(Anemo|Geo|Electro|Dendro|Hydro|Pyro|Cryo)$/.test(k)) as CharacterKey[])
        else out.push(m.charKey)
      }
    }
    return out
  }, [members, charPickerSlot, gameNames])

  const charPickerTitle = useMemo(() => {
    if (charPickerSlot === null) return ''
    if (charPickerSlot === effectiveFocusedSlot) {
      return locale === 'chs' ? '更换当前角色' : 'Change Focused Character'
    }
    const dispIdx = otherSlots.indexOf(charPickerSlot) + 1
    return locale === 'chs' ? `选择队友 ${dispIdx}` : `Select Teammate ${dispIdx}`
  }, [charPickerSlot, effectiveFocusedSlot, otherSlots, locale])

  const activeWeaponTypeForPicker: WeaponTypeKey = useMemo(() => {
    if (wepPickerSlot === null) return mainWeaponType
    const m = members[wepPickerSlot]
    return gameNames?.characters[m?.charKey ?? '']?.weaponType ?? 'sword'
  }, [wepPickerSlot, mainWeaponType, members, gameNames])

  const rosterSlotsSummary = useMemo(
    () => ALL_SLOTS.map((slotIdx) => ({ slotIdx, charKey: members[slotIdx]?.charKey ?? null })),
    [members]
  )

  const activeBuffCount = useMemo(() => {
    let count = buildPayloadContext.activeConditionals.length
    for (const v of Object.values(customBuffs)) {
      if (v !== undefined && v !== 0) count++
    }
    return count
  }, [buildPayloadContext.activeConditionals, customBuffs])

  const modalBuffImpacts = useMemo(() => {
    const raw = liveSnapshot?.buffImpacts
    if (!raw) return {}
    const mapped: Record<string, (typeof raw)[string]> = {}
    for (const [k, impact] of Object.entries(raw)) {
      if (k.startsWith('all:')) {
        mapped[k] = impact
        continue
      }
      const colonIdx = k.indexOf(':')
      if (colonIdx <= 0) continue
      const prefix = k.slice(0, colonIdx)
      const rest = k.slice(colonIdx + 1)
      if (!prefix.startsWith('slot')) continue
      const slotIdx = Number(prefix.slice(4)) as SlotIndex
      if (slotIdx === effectiveFocusedSlot) {
        mapped[`0:${rest}`] = impact
      } else {
        const mateIdx = otherSlots.indexOf(slotIdx)
        if (mateIdx >= 0) {
          mapped[`${mateIdx + 1}:${rest}`] = impact
        }
      }
    }
    return mapped
  }, [liveSnapshot?.buffImpacts, effectiveFocusedSlot, otherSlots])

  const modalBuffData = useMemo(() => {
    const selfConditionals: LocalizedConditionalDef[] = getSheetLocalizedConditionals(charKey)
    const weaponConditionals: LocalizedConditionalDef[] = getSheetLocalizedConditionals(
      focusedMember.weaponKey
    )

    const setCounts = new Map<ArtifactSetKey, number>()
    for (const a of mainEquippedArtifacts) {
      setCounts.set(a.setKey, (setCounts.get(a.setKey) ?? 0) + 1)
    }
    const activeSets: Array<{ setKey: ArtifactSetKey; count: number }> = []
    for (const sk of activeMainSets) {
      activeSets.push({ setKey: sk, count: setCounts.get(sk) ?? 4 })
    }
    const setConditionalGroups = activeSets
      .map(({ setKey, count }) => ({
        setKey,
        count,
        defs: getSheetLocalizedConditionals(setKey),
      }))
      .filter((g) => g.defs.length > 0)

    const moonsignCount = ALL_SLOTS.reduce<number>(
      (acc, idx) => acc + (members[idx] && isMoonsignCharacter(members[idx]!.charKey) ? 1 : 0),
      0
    )
    const moonsignDef = condCatalog?.moonsign?.moonsignAfterSkillBurst

    const teammateBuffGroups: BuffModalTeammateGroup[] = []
    let pandoIdx = 1
    for (const slotIdx of otherSlots) {
      const m = members[slotIdx]
      if (!m) continue
      const src = String(pandoIdx) as '1' | '2' | '3'
      pandoIdx++
      const charDefs = [
        ...getSheetLocalizedConditionals(m.charKey, {
          teamBuffOnly: true,
          includeTeammateStats: true,
        }),
        ...(moonsignCount >= 2 && !isMoonsignCharacter(m.charKey) && moonsignDef ? [moonsignDef] : []),
      ]
      const weaponDefs = getSheetLocalizedConditionals(m.weaponKey, {
        teamBuffOnly: true,
        includeTeammateStats: true,
      })
      const effectiveSet4 = (m.setMode === 'manual' ? m.set4 : '') || (m.useDbEquipment ? (teammateDbSet4BySlot[slotIdx] ?? '') : '')
      const setDefs = effectiveSet4
        ? getSheetLocalizedConditionals(effectiveSet4, {
            teamBuffOnly: true,
            includeTeammateStats: true,
          })
        : []
      teammateBuffGroups.push({
        idx: slotIdx,
        src,
        charKey: m.charKey,
        ascension: m.ascension,
        constellation: m.constellation,
        weaponRefinement: m.refinement,
        weaponKey: m.weaponKey,
        set4: effectiveSet4,
        charDefs,
        weaponDefs,
        setDefs,
      })
    }

    const resonanceItems: BuffModalResonanceItem[] = []
    const resoStatic = condCatalog?.static
    if (resoStatic) {
      for (const [k, def] of Object.entries(resoStatic)) {
        if (k === 'enemyFrozen' && !activeResonances.has('cryo')) continue
        if (k === 'hasShield' && !activeResonances.has('geo')) continue
        resonanceItems.push({ id: `all:static:${k}`, src: 'all', sheet: 'static', def })
      }
    }
    const resoDendro = condCatalog?.reso
    if (resoDendro && activeResonances.has('dendro')) {
      for (const [k, def] of Object.entries(resoDendro)) {
        resonanceItems.push({ id: `all:reso:${k}`, src: 'all', sheet: 'reso', def })
      }
    }

    return {
      activeSets,
      selfConditionals,
      weaponConditionals,
      setConditionalGroups,
      teammateBuffGroups,
      resonanceItems,
    }
  }, [
    charKey,
    focusedMember.weaponKey,
    mainEquippedArtifacts,
    activeMainSets,
    otherSlots,
    members,
    teammateDbSet4BySlot,
    activeResonances,
    condCatalog,
  ])

  const resolveCondStorageKey = (
    src: '0' | '1' | '2' | '3' | 'all',
    sheet: string,
    name: string
  ): string => {
    if (src === 'all') return `all:${sheet}:${name}`
    if (src === '0') return `slot${effectiveFocusedSlot}:${sheet}:${name}`
    const actualSlot = buildPayloadContext.pandoToSlot.get(src)
    return `slot${actualSlot ?? 1}:${sheet}:${name}`
  }

  // Results tab with collapsed conditions: conditions | solve state | saved builds share one command strip.
  const commandStrip = activeTab === 'results' && !constraintsExpanded && hasAnyMember
  // 098: Ctrl+Enter runs the solve on the results step (Ctrl+R stays the window reload).
  const runOptimizeRef = useRef(handleRunOptimize)
  runOptimizeRef.current = handleRunOptimize
  useEffect(() => {
    if (activeTab !== 'results' || running || !hasAnyMember) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return
      const tag = (event.target as HTMLElement | null)?.tagName
      if (tag === 'TEXTAREA' || tag === 'SELECT') return
      event.preventDefault()
      void runOptimizeRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [activeTab, running, hasAnyMember])

  const deleteActiveTeam = () => {
    if (!activeTeamId) return
    clearPendingAutoSave()
    hasDirtyDraftRef.current = false
    syncBaselineOnNextRenderRef.current = true
    void deleteTeamPreset(activeTeamId, { onRestored: reopenRestoredTeam })
    lastSavedPayloadRef.current = ''
    setAutoSaveStatus('idle')
    setTrackedActiveTeamId('')
    setTeamNameDraft('')
  }
  const teamDisplayName =
    teamNameDraft.trim() || teams.find((tm) => tm.id === activeTeamId)?.name || getNextDefaultTeamName(teams, locale)
  const compareBuild = charSavedBuilds.find((sb) => sb.id === compareBuildId)

  // 098: one toolbar in the AppShell top bar (team · steps · saved builds · analysis).
  const optimizerToolbar = (
    <PageToolbar label={locale === 'chs' ? '配装优化工具栏' : 'Optimizer toolbar'}>
      <div className="optimizer-roster-stack" role="group" aria-label={locale === 'chs' ? '队伍成员' : 'Team members'}>
        {ALL_SLOTS.map((slotIdx) => {
          const m = members[slotIdx]
          if (!m) {
            const emptyLabel = locale === 'chs' ? `空位 ${slotIdx + 1}：选择角色` : `Slot ${slotIdx + 1}: pick a character`
            return (
              <button
                key={slotIdx}
                type="button"
                data-empty="true"
                title={emptyLabel}
                aria-label={emptyLabel}
                onClick={() => {
                  setActiveTab('buffs')
                  setCharPickerSlot(slotIdx)
                }}
              >
                <Plus className="w-3 h-3" aria-hidden="true" />
              </button>
            )
          }
          const focused = effectiveFocusedSlot === slotIdx
          const name = getCharName(gameNames, m.charKey, locale)
          return (
            <button
              key={slotIdx}
              type="button"
              data-focused={focused ? 'true' : undefined}
              aria-pressed={focused}
              title={focused ? (locale === 'chs' ? `${name} · 当前视角` : `${name} · in view`) : name}
              aria-label={name}
              onClick={() => setFocusedSlot(slotIdx)}
            >
              <img src={safeCharIcon(m.charKey)} alt="" />
            </button>
          )
        })}
      </div>

      <ToolbarMenu
        label={locale === 'chs' ? `队伍：${teamDisplayName}` : `Team: ${teamDisplayName}`}
        trigger={<span className="optimizer-team-name">{teamDisplayName}</span>}
        triggerClassName="min-w-0"
        align="left"
        width={300}
      >
        <div data-keep-open className="giao-toolbar-field">
          <label>
            <span>{locale === 'chs' ? '队伍名称' : 'Team name'}</span>
            <input
              type="text"
              aria-label={locale === 'chs' ? '队伍名称' : 'Team name'}
              value={teamNameDraft}
              onChange={(e) => setTeamNameDraft(e.target.value)}
              placeholder={getNextDefaultTeamName(teams, locale)}
            />
          </label>
        </div>
        <ToolbarMenuItem
          icon={FolderOpen}
          label={locale === 'chs' ? '切换队伍' : 'Switch team'}
          hint={<span className="giao-num">{teams.length}</span>}
          onClick={() => setTeamPickerOpen(true)}
        />
        <ToolbarMenuItem icon={Plus} label={locale === 'chs' ? '新建空队伍' : 'New empty team'} onClick={handleCreateBlankTeam} />
        <ToolbarMenuSeparator />
        <ToolbarMenuItem
          icon={Save}
          label={activeTeamId ? (locale === 'chs' ? '更新方案' : 'Update') : locale === 'chs' ? '保存方案' : 'Save'}
          onClick={() => void handleSaveTeam(false)}
        />
        {activeTeamId && (
          <ToolbarMenuItem icon={BookmarkPlus} label={locale === 'chs' ? '另存为' : 'Save As'} onClick={() => void handleSaveTeam(true)} />
        )}
        {activeTeamId && (
          <>
            <ToolbarMenuSeparator />
            <ToolbarMenuItem
              icon={Trash2}
              tone="danger"
              label={locale === 'chs' ? '删除当前队伍方案' : 'Delete preset'}
              onClick={deleteActiveTeam}
            />
          </>
        )}
      </ToolbarMenu>

      {activeTeamId && autoSaveStatus !== 'idle' && (
        <span className="optimizer-autosave" role="status">
          {autoSaveStatus === 'saving'
            ? locale === 'chs' ? '自动保存中…' : 'Saving…'
            : locale === 'chs' ? '已自动保存' : 'Auto-saved'}
        </span>
      )}

      <div className="optimizer-toolbar-spacer" />

      <SlidingSegment
        role="group"
        ariaLabel={locale === 'chs' ? '优化工作流阶段' : 'Optimizer workflow stages'}
        tone="teal"
        size="sm"
        className="optimizer-steps"
        value={activeTab}
        onChange={setActiveTab}
        items={(
          [
            { id: 'buffs', chs: '队伍', en: 'Team' },
            { id: 'target', chs: '目标', en: 'Target' },
            { id: 'results', chs: '结果', en: 'Results' },
            { id: 'sheet', chs: '伤害面板', en: 'Damage Sheet' },
          ] as const
        ).map((tab) => ({
          id: tab.id,
          label: <span>{tab[locale]}</span>,
          badge:
            tab.id === 'results' && result && result.builds.length > 0 ? (
              <span className="optimizer-step-count giao-num">{result.builds.length}</span>
            ) : undefined,
        }))}
      />

      <div className="optimizer-toolbar-spacer" />

      {hasAnyMember && (
        <ToolbarMenu
          label={locale === 'chs' ? '已存配装方案' : 'Saved builds'}
          trigger={
            <>
              <Bookmark className="w-[15px] h-[15px]" aria-hidden="true" />
              <span className="optimizer-toolbar-label">
                {compareBuild
                  ? locale === 'chs' ? `对比：${compareBuild.name}` : `vs ${compareBuild.name}`
                  : locale === 'chs' ? '方案' : 'Builds'}
              </span>
              {charSavedBuilds.length > 0 && <span className="optimizer-toolbar-count giao-num">{charSavedBuilds.length}</span>}
            </>
          }
          width={340}
        >
          <ToolbarMenuHeading>
            {locale === 'chs'
              ? `${getCharName(gameNames, charKey, locale)} · 已存配装（点选设为对比基准）`
              : `${getCharName(gameNames, charKey, locale)} · Saved builds (pick a baseline)`}
          </ToolbarMenuHeading>
          {charSavedBuilds.length === 0 ? (
            <p className="giao-toolbar-note">
              {locale === 'chs' ? '暂无（可保存当前配装作为对比基准）' : 'None yet — save the current build to compare against it.'}
            </p>
          ) : (
            charSavedBuilds.map((sb) => {
              const isCmp = compareBuildId === sb.id
              const missingCount = allArtifactSlotKeys.filter((sl) => !artById.has(sb.artifactIds[sl])).length
              return (
                <div key={sb.id} className="optimizer-saved-row optimizer-saved-chip" data-fresh={freshBuildIds.has(sb.id) ? 'true' : undefined}>
                  <ToolbarMenuItem
                    checked={isCmp}
                    title={locale === 'chs' ? '点击设为/取消红绿对比基准' : 'Click to toggle as Compare Baseline'}
                    label={`${sb.name}${missingCount > 0 ? (locale === 'chs' ? ` (缺${missingCount}件)` : ` (${missingCount} missing)`) : ''}`}
                    onClick={() => setCompareBuildId(isCmp ? '' : sb.id)}
                  />
                  <button
                    type="button"
                    className="optimizer-saved-action"
                    onClick={() => void applyBuildToCharacter(charKey, sb.artifactIds, undefined, activeSlotId)}
                    title={locale === 'chs' ? '穿戴此方案' : 'Equip'}
                  >
                    {locale === 'chs' ? '穿戴' : 'Equip'}
                  </button>
                  <button
                    type="button"
                    className="optimizer-saved-action"
                    data-tone="danger"
                    aria-label={locale === 'chs' ? `删除 ${sb.name}` : `Delete ${sb.name}`}
                    title={locale === 'chs' ? '删除' : 'Delete'}
                    onClick={() => {
                      if (compareBuildId === sb.id) setCompareBuildId('')
                      void deleteCharacterBuild(sb.id)
                    }}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )
            })
          )}
          <ToolbarMenuSeparator />
          {savingBuildOpen ? (
            <div data-keep-open className="giao-toolbar-field giao-toolbar-field-row">
              <input
                value={buildNameDraft}
                aria-label={locale === 'chs' ? '方案名' : 'Build name'}
                onChange={(e) => setBuildNameDraft(e.target.value)}
                placeholder={locale === 'chs' ? '方案名...' : 'Build name...'}
              />
              <button
                type="button"
                onClick={() => {
                  void handleSaveCurrentBuild(
                    buildNameDraft || `${getCharName(gameNames, charKey, locale)} ${locale === 'chs' ? '方案' : 'Build'}`
                  )
                  setBuildNameDraft('')
                  setSavingBuildOpen(false)
                }}
                className="giao-metal-key"
              >
                {locale === 'chs' ? '保存' : 'Save'}
              </button>
              <button
                type="button"
                aria-label={locale === 'chs' ? '取消' : 'Cancel'}
                onClick={() => setSavingBuildOpen(false)}
                className="optimizer-saved-action"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div data-keep-open>
              <ToolbarMenuItem
                icon={BookmarkPlus}
                disabled={mainEquippedArtifacts.length === 0}
                label={locale === 'chs' ? '保存当前配装…' : 'Save current build…'}
                onClick={() => {
                  setBuildNameDraft(`${getCharName(gameNames, charKey, locale)} #${charSavedBuilds.length + 1}`)
                  setSavingBuildOpen(true)
                }}
              />
            </div>
          )}
        </ToolbarMenu>
      )}

      {hasAnyMember && (
        <ToolbarMenu
          label={locale === 'chs' ? '分析' : 'Analysis'}
          trigger={
            <>
              <ChartNoAxesColumn className="w-[15px] h-[15px]" aria-hidden="true" />
              <span className="optimizer-toolbar-label">{locale === 'chs' ? '分析' : 'Analysis'}</span>
            </>
          }
          width={290}
        >
          <ToolbarMenuHeading>{compareSourceCaption(CURRENT_BUILD_SOURCE, locale)}</ToolbarMenuHeading>
          <ToolbarMenuItem
            icon={TrendingUp}
            disabled={running}
            label={locale === 'chs' ? '命座 / 金数收益' : 'Constellations / Budget'}
            onClick={() => setInvestment({ open: true, artifacts: mainEquippedArtifacts, source: CURRENT_BUILD_SOURCE })}
          />
          <ToolbarMenuItem
            icon={SlidersHorizontal}
            label={locale === 'chs' ? '主词条搭配 / 极限面板' : 'Main stats / Extreme panel'}
            onClick={() => setMainStatCompare({ open: true, artifacts: mainEquippedArtifacts, source: CURRENT_BUILD_SOURCE })}
          />
          <ToolbarMenuItem
            icon={Swords}
            label={locale === 'chs' ? '武器对比' : 'Compare weapons'}
            onClick={() => setWeaponCompare({ open: true, artifacts: mainEquippedArtifacts, source: CURRENT_BUILD_SOURCE })}
          />
          <ToolbarMenuItem
            icon={ArrowLeftRight}
            disabled={mainEquippedArtifacts.length === 0}
            label={locale === 'chs' ? '同词条换套对比' : 'Set swaps'}
            onClick={() =>
              setSetSwapModal({
                open: true,
                title:
                  locale === 'chs'
                    ? `${getCharName(gameNames, charKey, locale)} · 同词条换套对比`
                    : `${getCharName(gameNames, charKey, locale)} · Set Swap`,
                artifacts: mainEquippedArtifacts,
                source: CURRENT_BUILD_SOURCE,
              })
            }
          />
        </ToolbarMenu>
      )}
    </PageToolbar>
  )

  return (
    <BuffPreviewVisibility.Provider value={onBuffVisibility}>
    <div className="h-full flex flex-col overflow-hidden">
      {optimizerToolbar}

      {/* Team dock: only on the 队伍 step (098); elsewhere the toolbar avatars switch focus */}
      {activeTab === 'buffs' && (
      <div
        className="border-b border-giao-hairline bg-giao-sidebar shrink-0 grid grid-cols-2 xl:grid-cols-4 divide-x divide-giao-hairline"
        aria-label={locale === 'chs' ? '队伍成员切换栏' : 'Team Roster Bar'}
      >
        {ALL_SLOTS.map((slotIdx) => {
          const m = members[slotIdx]
          const isFocused = effectiveFocusedSlot === slotIdx
          const isOnField = onFieldSlot === slotIdx
          if (!m) {
            return (
              <button
                key={slotIdx}
                type="button"
                onClick={() => setCharPickerSlot(slotIdx)}
                className="h-12 px-4 bg-transparent text-giao-text-muted hover:bg-giao-card-hover/50 hover:text-giao-primary flex items-center justify-center gap-1.5 text-xs font-medium cursor-pointer transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{locale === 'chs' ? `空位 ${slotIdx + 1}` : `Slot ${slotIdx + 1}`}</span>
              </button>
            )
          }

          const ele = gameNames?.characters[m.charKey]?.element ?? 'anemo'
          const eleMeta = ELEMENT_META[ele]
          return (
            <div
              key={slotIdx}
              role="button"
              tabIndex={0}
              onClick={() => setFocusedSlot(slotIdx)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') setFocusedSlot(slotIdx)
              }}
              style={isFocused ? elementWashStyle(ele) : undefined}
              className={`group h-12 px-3.5 flex items-center gap-2.5 text-left cursor-pointer transition-colors relative overflow-hidden ${
                isFocused
                  ? 'studio-element-wash bg-giao-card/65 text-giao-text shadow-[inset_0_-2px_0_var(--giao-primary)]'
                  : 'bg-transparent hover:bg-giao-card-hover/55 text-giao-text-secondary'
              }`}
            >
              <div className="relative shrink-0">
                <img
                  src={safeCharIcon(m.charKey)}
                  alt={m.charKey}
                  className={`w-8 h-8 rounded-lg object-cover bg-giao-input border ${
                    isFocused ? 'border-giao-primary/65' : 'border-giao-hairline'
                  }`}
                />
                <span
                  aria-hidden="true"
                  style={elementDotStyle(ele)}
                  className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full border border-giao-sidebar"
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className={`text-xs font-medium truncate ${isFocused ? 'text-giao-text' : ''}`}>
                    {getCharName(gameNames, m.charKey, locale)}
                  </span>
                  <span className="text-[11px] text-giao-text-muted shrink-0">
                    {eleMeta[locale]}
                  </span>
                </div>
                <div className="text-[11px] text-giao-text-muted giao-num flex items-center gap-1.5">
                  <span>{formatCharLevelAsc(m.level, m.ascension)} · C{m.constellation}</span>
                </div>
              </div>
              <button
                type="button"
                title={locale === 'chs' ? '设为当前场上角色' : 'Set On-Field'}
                onClick={(e) => {
                  e.stopPropagation()
                  setOnFieldSlot(slotIdx)
                }}
                className={`px-2 py-0.5 rounded-md text-xs font-medium border shrink-0 cursor-pointer transition-colors ${
                  isOnField
                    ? 'bg-giao-positive/14 border-giao-positive/40 text-giao-positive'
                    : 'bg-giao-input/80 border-giao-hairline text-giao-text-muted hover:text-giao-positive hover:border-giao-positive/40'
                }`}
              >
                {isOnField
                  ? locale === 'chs' ? '场上' : 'Active'
                  : locale === 'chs' ? '上场' : 'Field'}
              </button>
              {isFocused && (
                <span className="text-[11px] text-giao-primary font-medium shrink-0">
                  {locale === 'chs' ? '视角' : 'View'}
                </span>
              )}
              <button
                type="button"
                title={locale === 'chs' ? '移除此角色' : 'Remove character'}
                aria-label={locale === 'chs' ? '移除此角色' : 'Remove character'}
                onClick={(e) => {
                  e.stopPropagation()
                  handleRemoveSlot(slotIdx)
                }}
                className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 p-1 -m-0.5 rounded bg-giao-canvas/90 hover:bg-giao-negative/22 text-giao-text-muted hover:text-giao-negative shrink-0 transition-[opacity,background-color,color] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )
        })}
      </div>
      )}

      {/* Main Split Workspace: Left Sticky Live Stats Panel + Right Tabbed Studio */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden bg-giao-canvas">
        <div
          data-mode={activeTab === 'buffs' || !hasAnyMember ? 'edit' : 'summary'}
          className="optimizer-left-col w-full lg:w-[300px] xl:w-[320px] shrink-0 min-w-0 max-h-[min(42vh,420px)] lg:max-h-none overflow-y-auto p-3 border-b lg:border-b-0 lg:border-r border-giao-hairline bg-giao-panel/75"
        >
          {!hasAnyMember ? (
            <div className={`p-5 rounded-xl border text-center space-y-3 ${cardBg}`}>
              <Users className="w-8 h-8 text-giao-silver mx-auto" />
              <div className="text-sm font-semibold text-giao-text-secondary">
                {locale === 'chs' ? '当前为空队伍' : 'Empty Team'}
              </div>
              <p className="text-xs text-giao-text-muted">
                {locale === 'chs'
                  ? '点击下方按钮或顶部空位，选择 1 号位角色开始配队与计算。'
                  : 'Select a character for Slot 1 to start configuring and optimizing.'}
              </p>
              <button
                type="button"
                onClick={() => setCharPickerSlot(0)}
                className="amg-primary-btn w-full py-2.5 rounded-xl text-xs cursor-pointer"
              >
                {locale === 'chs' ? '+ 选择角色开始配队' : '+ Pick Character'}
              </button>
            </div>
          ) : (
            <LiveStatsPanel
              mode={activeTab === 'buffs' ? 'edit' : 'summary'}
              showActions={activeTab === 'results'}
              locale={locale}

              gameNames={gameNames}
              charKey={focusedMember.charKey}
              mainElement={mainElement}
              charLevel={focusedMember.level}
              charAscension={focusedMember.ascension}
              constellation={focusedMember.constellation}
              talentAuto={focusedMember.talentAuto}
              talentSkill={focusedMember.talentSkill}
              talentBurst={focusedMember.talentBurst}
              onCharLevelChange={(lv, asc) =>
                updateSlotMember(effectiveFocusedSlot, {
                  level: lv,
                  ascension: asc ?? defaultAscensionForLevel(lv),
                })
              }
              onConstellationChange={(v) => updateSlotMember(effectiveFocusedSlot, { constellation: v })}
              onTalentAutoChange={(v) => updateSlotMember(effectiveFocusedSlot, { talentAuto: v })}
              onTalentSkillChange={(v) => updateSlotMember(effectiveFocusedSlot, { talentSkill: v })}
              onTalentBurstChange={(v) => updateSlotMember(effectiveFocusedSlot, { talentBurst: v })}
              weaponKey={focusedMember.weaponKey}
              weaponLevel={focusedMember.weaponLevel} weaponAscension={weaponAscensionFor(focusedMember)}
              refinement={focusedMember.refinement}
              onWeaponLevelChange={(v,asc) => updateSlotMember(effectiveFocusedSlot, { weaponLevel: v, weaponAscension: asc })}
              onRefinementChange={(v) => updateSlotMember(effectiveFocusedSlot, { refinement: v })}
              onOpenCharPicker={() => setCharPickerSlot(effectiveFocusedSlot)}
              onOpenWeaponPicker={() => setWepPickerSlot(effectiveFocusedSlot)}
              rosterSlots={rosterSlotsSummary}
              onFieldSlot={onFieldSlot}
              onFieldSlotChange={setOnFieldSlot}
              equippedCount={mainEquippedArtifacts.length}
              onViewEquipment={() => setEquipmentSlot(effectiveFocusedSlot)}
              equippedArtifacts={mainEquippedArtifacts}
              targetMode={curOpt.targetMode}
              targetLabel={
                selectedFormula
                  ? formatFormulaDisplayName(selectedFormula, gameNames, locale)
                  : locale === 'chs'
                    ? '目标伤害'
                    : 'Target DMG'
              }
              frameLabels={frameDisplayLabels}
              critMode={critMode}
              liveSnapshot={liveSnapshot}
              liveLoading={liveLoading}
              running={running}
              onRunOptimize={() => void handleRunOptimize()}
              onCancelOptimize={() => void handleCancel()}
              targetSummary={
                activeTab === 'results'
                  ? (() => {
                      const [crit, sets, limits, mains] = summarizeOptimizerConstraints(curOpt, critMode, locale)
                      const unlimited = limits === (locale === 'chs' ? '属性未限制' : 'Stats unlimited')
                      const name =
                        curOpt.targetMode === 'multi'
                          ? locale === 'chs'
                            ? `多目标组合 · ${curOpt.multiOptFrames.length} 项`
                            : `Multi-target · ${curOpt.multiOptFrames.length}`
                          : selectedFormula
                            ? formatFormulaDisplayName(selectedFormula, gameNames, locale)
                            : locale === 'chs'
                              ? '尚未选择目标'
                              : 'No target selected'
                      const cut = name.indexOf(' · ')
                      return {
                        title: cut > 0 ? name.slice(0, cut) : name,
                        subtitle: cut > 0 ? name.slice(cut + 3) : undefined,
                        chips: [crit, sets, mains, ...(unlimited ? [] : [limits])],
                        editing: constraintsExpanded,
                        onEdit: () => {
                          if (!constraintsExpanded) setConditionsEntering(true)
                          setConstraintsExpanded((v) => !v)
                        },
                      }
                    })()
                  : undefined
              }
              resultRatio={
                activeTab === 'results' && selectedBuild && result?.baselineValue && selectedBuild.targetValue > 0
                  ? Math.min(1, result.baselineValue / selectedBuild.targetValue)
                  : null
              }
              hasResult={Boolean(result && result.builds.length > 0)}
              onInspectStat={(statKey) => void handleInspectFormula({ statKey })}
              compareStats={compareSheet?.stats ?? null}
              reaction={curOpt.reaction}
              availableReactions={singleAvailableReactions}
              onReactionChange={(r) => updateCurOpt({ reaction: r })}
                    activeBuffCount={activeBuffCount}
              focusedSlot={effectiveFocusedSlot}
              condCatalog={condCatalog}
              activeMainSets={activeMainSets}
              teamElements={teamElements}
              condValues={condValues}
              onCondChange={(k, v) => setCondValues((prev) => ({ ...prev, [k]: v }))}
              onOpenBuffModal={() => setBuffModalOpen(true)}
              customBuffs={customBuffs}
              onCustomBuffsChange={setCustomBuffs}
              showSubstatPriority={showSubstatPriority}
              onToggleSubstatPriority={() => setShowSubstatPriority((v) => !v)}
            />
          )}
        </div>

        {/* Right Scrollable Workbench */}
        <div
          className={`optimizer-stage flex-1 min-w-0 overflow-y-auto p-4 lg:p-5 space-y-4${activeTab === 'results' && result && result.builds.length > 0 ? ' giao-hero-glow' : ''}`}
        >
          {activeTab === 'buffs' && members.some((m) => m && MAGIC_QUALIFICATION_CONDITIONS[m.charKey]) && (
            <div className={`text-xs ${magicStatus.active ? 'text-giao-positive' : 'text-giao-text-muted'}`}>
              {locale === 'chs'
                ? `魔导·秘仪：${magicStatus.active ? '已满足' : '未满足'}（${magicStatus.count} 名角色已开启资格）`
                : `Hexerei ${magicStatus.count}/2`}
            </div>
          )}
          {!hasAnyMember ? (
            <div className={`p-10 rounded-xl border border-dashed text-center space-y-3 ${cardBg}`}>
              <Sparkles className="w-10 h-10 text-giao-silver mx-auto" />
              <div className="text-base font-semibold text-giao-text">
                {locale === 'chs'
                  ? `${teamNameDraft || getNextDefaultTeamName(teams, locale)} · 空队伍待配置`
                  : `${teamNameDraft || getNextDefaultTeamName(teams, locale)} · Empty Team`}
              </div>
              <p className="text-xs text-giao-text-muted max-w-md mx-auto">
                {locale === 'chs'
                  ? '点击下方按钮选择首位角色，或点击顶部切换队伍按钮加载已有阵容。'
                  : 'Pick your first character below, or switch to an existing team from the top bar.'}
              </p>
              <button
                type="button"
                onClick={() => setCharPickerSlot(0)}
                className="amg-primary-btn px-5 py-2.5 rounded-xl text-xs cursor-pointer"
              >
                {locale === 'chs' ? '+ 选择角色开始配队' : '+ Select First Character'}
              </button>
            </div>
          ) : (
            <>

          {activeTab === 'buffs' && (
            <TeamBuffStudio
              locale={locale}

              gameNames={gameNames}
              condCatalog={condCatalog}
              focusedSlot={effectiveFocusedSlot}
              focusedMember={focusedMember}
              teamElements={teamElements}
              activeMainSets={activeMainSets}
              teammateSlots={teammateDisplaySlots}
              condValues={condValues}
              buffImpacts={liveSnapshot?.buffImpacts ?? {}}
              customBuffs={customBuffs}
              onCondChange={(k, v) => setCondValues((prev) => ({ ...prev, [k]: v }))}
              onCustomBuffChange={setCustomBuffs}
              onFocusSlot={(slotIdx) => {
                if (members[slotIdx]) setFocusedSlot(slotIdx)
              }}
              onPickSlotChar={(slotIdx) => setCharPickerSlot(slotIdx)}
              onRemoveSlot={handleRemoveSlot}
              onUpdateSlot={(slotIdx, patch) => {
                const nextPatch =
                  patch.level !== undefined && patch.ascension === undefined
                    ? { ...patch, ascension: defaultAscensionForLevel(patch.level) }
                    : patch
                updateSlotMember(slotIdx, nextPatch)
              }}
              onPickSlotWeapon={(slotIdx) => setWepPickerSlot(slotIdx)}
              onViewEquipment={setEquipmentSlot}
              onSyncSlotFromDb={handleSyncSlotFromDb}
              onFieldSlot={onFieldSlot}
              onSetOnField={setOnFieldSlot}
              onOpenBuffModal={() => setBuffModalOpen(true)}
              activeBuffCount={activeBuffCount}
            />
          )}

          {activeTab === 'target' && (
            <MultiOptEditor
              locale={locale}

              charKey={focusedMember.charKey}
              gameNames={gameNames}
              targetMode={curOpt.targetMode}
              onTargetModeChange={(m) => updateCurOpt({ targetMode: m })}
              selectedFormula={selectedFormula}
              onOpenSingleFormulaPicker={() => setFormulaPickerTarget('single')}
              reaction={curOpt.reaction}
              onReactionChange={(r) => updateCurOpt({ reaction: r })}
              availableReactions={singleAvailableReactions}
              getFrameReactions={getFrameReactions}
              critMode={critMode}
              onCritModeChange={setCritMode}
              frames={curOpt.multiOptFrames}
              breakdown={liveSnapshot?.frameBreakdown ?? []}
              formulas={formulas}
              onFramesChange={(frames) => updateCurOpt({ multiOptFrames: frames })}
              onPickFormulaForFrame={(target) => setFormulaPickerTarget(target)}
              enemyLevel={enemyLevel}
              enemyRes={enemyRes}
              enemyDefRed_={enemyDefRed_}
              enemyDefIgn_={enemyDefIgn_}
              onEnemyLevelChange={setEnemyLevel}
              onEnemyResChange={setEnemyRes}
              onEnemyDefRedChange={setEnemyDefRed_}
              onEnemyDefIgnChange={setEnemyDefIgn_}
            />
          )}

          {activeTab === 'results' && (
            <div className="space-y-4">
              {(() => {
              /* Structured 4-Group Artifact Constraints Panel */
              const constraintsPanel = (
              <OptimizerConstraintsPanel
                locale={locale}
                gameNames={gameNames}
                charKey={charKey}
                critMode={critMode}
                config={curOpt}
                expanded={constraintsExpanded}
                onToggleExpanded={() => {
                  if (!constraintsExpanded) setConditionsEntering(true)
                  setConstraintsExpanded((v) => !v)
                }}
                animateEnter={conditionsEntering}
                onUpdateConfig={updateCurOpt}
                onToggleMainStat={toggleMainStat}
                onOpenSetPicker={() => setSetPickerOpen(true)}
                onOpenSetConditions={() => {
                  setArtifactConditionResultSets(null)
                  setArtifactConditionsOpen(true)
                }}
                onOpenConstraintPicker={() => setConstraintPickerOpen(true)}
                artifacts={artifacts}
                artById={artById}
                hasValidSetShape={hasValidSetShape}
                minLevel={minLevel}
                minLevelDraft={minLevelDraft}
                onMinLevelDraftChange={(rawInput) => {
                  const raw = rawInput.replace(/[^\d]/g, '')
                  setMinLevelDraft(raw)
                  if (raw !== '') {
                    setMinLevel(Math.max(0, Math.min(20, Number(raw))))
                  }
                }}
                onMinLevelBlur={() => {
                  const clamped = minLevelDraft === '' ? 0 : Math.max(0, Math.min(20, Number(minLevelDraft)))
                  setMinLevel(clamped)
                  setMinLevelDraft(String(clamped))
                }}
                topN={topN}
                onTopNChange={setTopN}
                solverThreads={solverThreads}
                onSolverThreadsChange={(val) => {
                  setSolverThreads(val)
                  try {
                    localStorage.setItem('giao_solver_threads', val)
                  } catch {
                    // ignore
                  }
                }}
                cpuCount={appInfo?.cpuCount ?? 8}
                excludeTeammates={excludeTeammates}
                onExcludeTeammatesChange={setExcludeTeammates}
                excludeOthers={excludeOthers}
                onExcludeOthersChange={setExcludeOthers}
                excludeLocked={excludeLocked}
                onExcludeLockedChange={setExcludeLocked}
                excludeCharKeys={excludeCharKeys}
                onExcludeCharKeysChange={setExcludeCharKeys}
                excludeCharPickerOpen={excludeCharPickerOpen}
                onToggleExcludeCharPicker={() => setExcludeCharPickerOpen((v) => !v)}
                equippedRosterCharKeys={equippedRosterCharKeys}
                excludeArtifactIds={excludeArtifactIds}
                onExcludeArtifactIdsChange={setExcludeArtifactIds}
                excludedListOpen={excludedListOpen}
                onToggleExcludedList={() => setExcludedListOpen((v) => !v)}
              />
              )

              const statusPanel = (running || progress || result) ? <SolverStatusPanel running={running} progress={progress} result={result} locale={locale} onCancel={handleCancel} compact={commandStrip} justDone={reveal?.charKey === charKey} /> : null
              // 098: the collapsed summary lives in the left rail; only the open editor shows here.
              return <>{constraintsExpanded ? constraintsPanel : null}{commandStrip ? <div className="optimizer-status-line">{statusPanel}</div> : statusPanel}</>
              })()}

              {/* Ranked Top-N Build Cards */}
              {!result ? (
                <div className={`p-8 rounded-xl border text-center space-y-2 ${cardBg}`}>
                  <Sparkles className="w-7 h-7 text-giao-silver mx-auto" />
                  <div className="text-sm font-medium text-giao-text">
                    {locale === 'chs'
                      ? `配好队伍 Buff 后，点击左侧「为 ${getCharName(gameNames, charKey, locale)} 优化圣遗物」`
                      : `Click "Optimize ${getCharName(gameNames, charKey, locale)}" on the left panel to compute optimal builds`}
                  </div>
                  <div className="text-xs text-giao-text-muted">
                    {locale === 'chs'
                      ? `当前存档共有 ${artifacts.length} 件圣遗物参与求解，支持随时点击顶部队伍栏为任意队友求解。`
                      : `${artifacts.length} artifacts ready. Click any teammate in the top roster bar to optimize them too.`}
                  </div>
                </div>
              ) : result.builds.length === 0 ? (
                <div
                  role="status"
                  className="p-4 rounded-xl border border-giao-warning/40 bg-giao-warning/10 space-y-2.5 text-left"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="text-sm font-medium text-giao-warning">
                        {locale === 'chs' ? '未找到满足条件的配装' : 'No matching builds found'}
                      </div>
                      <p className="text-xs text-giao-text-secondary leading-relaxed">
                        {t.optimizer.noResults}
                      </p>
                    </div>
                    {!constraintsExpanded && (
                      <button
                        type="button"
                        onClick={() => setConstraintsExpanded(true)}
                        className={`px-2.5 h-8 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 hover:bg-giao-card-hover cursor-pointer shrink-0 ${inputBg}`}
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5 text-giao-silver" />
                        <span>{locale === 'chs' ? '调整优化条件' : 'Adjust Filters'}</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div
                  className="optimizer-results space-y-3"
                  data-reveal={reveal?.charKey === charKey ? 'true' : undefined}
                  data-stale={running ? 'true' : undefined}
                >
                  {(() => {
                    const lastMeta = resultMetaByChar[charKey]
                    const isStale =
                      lastMeta &&
                      (lastMeta.reaction !== curOpt.reaction ||
                        lastMeta.targetFormulaId !== curOpt.selectedFormulaId ||
                        lastMeta.targetMode !== curOpt.targetMode ||
                        lastMeta.critMode !== critMode ||
                        lastMeta.framesKey !== JSON.stringify(curOpt.multiOptFrames))
                    if (!isStale) return null
                    return (
                      <div className="p-3 rounded-xl border border-giao-warning/45 bg-giao-warning/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-giao-warning font-medium">
                          {locale === 'chs'
                            ? '当前反应/目标/暴击口径已变更，下方结果尚未按新配置重新求解。'
                            : 'Reaction, target, or crit mode changed since the last optimization run.'}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleRunOptimize()}
                          className="amg-primary-btn px-3 py-1 rounded-lg cursor-pointer"
                        >
                          {locale === 'chs' ? '按当前反应/配置重新求解' : 'Re-optimize Now'}
                        </button>
                      </div>
                    )
                  })()}
                  {(() => {
                    const b = selectedBuild ?? result.builds[0]!
                    const resultSource: CompareSource = { kind: 'result', rank: b.rank }
                    const chosenBuildArts = allArtifactSlotKeys
                      .map((slot) => artById.get(b.artifactIds[slot]))
                      .filter((a): a is ICachedArtifact => Boolean(a))
                    const buildSheetCacheKey = `${charKey}:${b.rank}:${curOpt.reaction}:${critMode}:${curOpt.targetMode === 'multi' ? JSON.stringify(curOpt.multiOptFrames) : ''}:${JSON.stringify(b.artifactIds)}`
                    const isSheetOpen = expandedBuildRank === b.rank
                    const cachedBuildSheet = buildSheetsByKey[buildSheetCacheKey]
                    const isLoadingThisBuild = loadingBuildSheetKey === buildSheetCacheKey
                    const toggleSheet = () => {
                              if (isSheetOpen) {
                                setExpandedBuildRank(null)
                                return
                              }
                              setExpandedBuildRank(b.rank)
                              if (!cachedBuildSheet && (selectedFormula || resolvedMultiOptFrames.length > 0)) {
                                setLoadingBuildSheetKey(buildSheetCacheKey)
                                const targetTag = selectedFormula?.tag ?? resolvedMultiOptFrames[0]!.tag
                                void window.giao
                                  .evaluateFullDamageSheet({
                                    character: buildPayloadContext.mainCharacter,
                                    weapon: buildPayloadContext.mainWeapon,
                                    artifacts: chosenBuildArts,
                                    targetTag,
                                    reaction: curOpt.targetMode === 'single' ? curOpt.reaction : 'none',
                                    frames: resolvedMultiOptFrames.length > 0 ? resolvedMultiOptFrames : undefined,
                                    activeMember: buildPayloadContext.mappedActiveMember,
                                    teammates: buildPayloadContext.teammateInputs,
                                    conditionals: buildPayloadContext.activeConditionals,
                                    customBuffs,
                                    enemy: buildPayloadContext.enemy,
                                    critMode,
                                  })
                                  .then((res) => {
                                    setBuildSheetsByKey((prev) => ({ ...prev, [buildSheetCacheKey]: res }))
                                  })
                                  .finally(() => {
                                    setLoadingBuildSheetKey((cur) => (cur === buildSheetCacheKey ? null : cur))
                                  })
                              }
                            }
                    const saveAsBuild = () =>
                      void saveCharacterBuild({
                                name: `${getCharName(gameNames, charKey, locale)} #${b.rank}`,
                                charKey,
                                weaponKey: focusedMember.weaponKey,
                                weaponLevel: focusedMember.weaponLevel,
                                weaponAscension: weaponAscensionFor(focusedMember),
                                refinement: focusedMember.refinement,
                                artifactIds: b.artifactIds,
                                fallbackStats: {
                                  atk: b.stats.atk,
                                  hp: b.stats.hp,
                                  def: b.stats.def,
                                  eleMas: b.stats.eleMas,
                                  enerRech_: b.stats.enerRech_,
                                  critRate_: b.stats.uncappedCritRate_ ?? b.stats.critRate_,
                                  critDMG_: b.stats.critDMG_,
                                },
                              })

                    const applyLabels = (short: boolean) =>
                      locale === 'chs'
                        ? short
                          ? { idle: '应用', pending: '应用中…', success: '已应用', error: '重试' }
                          : { idle: t.optimizer.applyBuild, pending: '正在应用…', success: '已应用此配装', error: '重试应用配装' }
                        : short
                          ? { idle: 'Apply', pending: 'Applying…', success: 'Applied', error: 'Retry' }
                          : { idle: t.optimizer.applyBuild, pending: 'Equipping…', success: 'Build applied', error: 'Retry apply' }
                    const sheetToggle = (
                      <button type="button" onClick={toggleSheet} className="result-hero-tool" aria-expanded={isSheetOpen}>
                        <FileText className="w-3.5 h-3.5" />
                        {isSheetOpen
                          ? locale === 'chs' ? '收起伤害面板' : 'Hide Sheet'
                          : locale === 'chs' ? '完整伤害面板' : 'Damage Sheet'}
                      </button>
                    )
                    const compareTools = (
                      <CompareToolsMenu label={locale === 'chs' ? '对比工具' : 'Compare tools'} caption={compareSourceCaption(resultSource, locale)}>
                        <CompareToolItem kind="sets" label={locale === 'chs' ? '同词条换套' : 'Set Swap'} description={locale === 'chs' ? '相同副词条，对比套装' : 'Compare sets with equal substats'}
                          onClick={() =>
                            setSetSwapModal({
                              open: true,
                              title:
                                locale === 'chs'
                                  ? `${getCharName(gameNames, charKey, locale)} · 同词条换套对比`
                                  : `${getCharName(gameNames, charKey, locale)} · Set Swap`,
                              artifacts: chosenBuildArts,
                              source: resultSource,
                            })
                          }
                        />
                        <CompareToolItem kind="investment" disabled={running} label={locale==='chs'?'命座 / 金数收益':'Constellations / Budget'} description={locale==='chs'?'比较命座与抽取投入':'Compare constellations and pull budgets'} onClick={()=>setInvestment({open:true,artifacts:chosenBuildArts,source:resultSource})} />
                        <CompareToolItem kind="mainStats" label={locale==='chs'?'主词条 / 极限面板':'Main stats / Extreme panel'} description={locale==='chs'?'对比沙杯头与理论上限':'Compare main stats and theoretical limits'} onClick={()=>setMainStatCompare({open:true,artifacts:chosenBuildArts,source:resultSource})} />
                        <CompareToolItem kind="weapon" label={locale==='chs'?'武器对比':'Compare weapons'} description={locale==='chs'?'比较武器与触发条件':'Compare weapons and their conditions'} onClick={()=>setWeaponCompare({open:true,artifacts:chosenBuildArts,source:resultSource})} />
                      </CompareToolsMenu>
                    )
                    return (
                      <>
                        <section
                          className="result-build result-hero @container"
                          data-rank={b.rank}
                          aria-label={locale === 'chs' ? `方案 #${b.rank}` : `Result #${b.rank}`}
                        >
                          <ResultBuildSummary
                            rank={b.rank}
                            value={b.targetValue}
                            deltaPercent={b.deltaPercent}
                            baselineValue={result.baselineValue}
                            bestValue={result.builds[0]?.targetValue ?? b.targetValue}
                            compareValue={compareSheet?.targetValue}
                            compareLabel={compareBuild ? (locale === 'chs' ? `相比「${compareBuild.name}」` : `vs ${compareBuild.name}`) : undefined}
                            locale={locale}
                            actions={
                              <>
                                <button type="button" onClick={saveAsBuild} className="giao-metal-key result-hero-save giao-press cursor-pointer">
                                  <BookmarkPlus className="w-4 h-4" />
                                  {locale === 'chs' ? '存为方案' : 'Save'}
                                </button>
                                <FeedbackButton
                                  action={() => applyBuildToCharacter(charKey, b.artifactIds, undefined, activeSlotId)}
                                  resetKey={`${activeSlotId}:${charKey}:${Object.values(b.artifactIds).join('|')}`}
                                  labels={applyLabels(false)}
                                  icon={<CheckCircle2 className="w-4 h-4" />}
                                  className="amg-primary-btn result-build-apply giao-press cursor-pointer"
                                />
                              </>
                            }
                          />
                          <ResultGainBar value={b.targetValue} baselineValue={result.baselineValue} locale={locale} />
                          <ResultSetsRow setCounts={b.setCounts} gameNames={gameNames} locale={locale} />
                          <ResultStatsStrip
                            stats={b.stats}
                            base={compareSheet?.stats ?? liveSnapshot?.stats ?? null}
                            baseLabel={compareBuild ? (locale === 'chs' ? `对比：${compareBuild.name}` : `vs ${compareBuild.name}`) : undefined}
                            mainElement={mainElement}
                            locale={locale}
                          />
                          <div className="result-build-artifacts giao-target-plate">
                            {allArtifactSlotKeys.map((slot) => {
                              const art = artById.get(b.artifactIds[slot])
                              return art ? <ResultBuildArtifactCard key={slot} artifact={art} charKey={charKey} gameNames={gameNames} locale={locale} onClick={() => setResultArtifactId(art.id)} /> : null
                            })}
                          </div>
                          {isSheetOpen && (
                            <div className="result-hero-sheet">
                          <FullDamageSheetPanel
                            locale={locale}

                            gameNames={gameNames}
                            charKey={charKey}
                            mainElement={mainElement}
                            constellation={focusedMember.constellation}
                            weaponKey={focusedMember.weaponKey}
                            weaponLevel={focusedMember.weaponLevel}
                            refinement={focusedMember.refinement}
                            equippedArtifacts={chosenBuildArts}
                            sheet={cachedBuildSheet ?? null}
                            loading={isLoadingThisBuild}
                            critMode={critMode}
                            activeTargetIds={activeTargetIds}
                            badgeTitle={
                              locale === 'chs'
                                ? `求解方案 #${b.rank} · 完整伤害面板`
                                : `Build #${b.rank} · Full Damage Sheet`
                            }
                            onApplyBuild={() => applyBuildToCharacter(charKey, b.artifactIds, undefined, activeSlotId)}
                            applyContextKey={`${activeSlotId}:${charKey}:${Object.values(b.artifactIds).join('|')}`}
                            onInspectFormula={(tag) =>
                              void handleInspectFormula({ targetTag: tag, artifacts: chosenBuildArts })
                            }
                            compareSheet={compareSheet}
                          />
                            </div>
                          )}
                        </section>
                        <ResultAlternativesList
                          builds={result.builds}
                          selectedRank={b.rank}
                          onSelect={(rank) => {
                            setSelectedRank(rank)
                            setExpandedBuildRank(null)
                          }}
                          artById={artById}
                          gameNames={gameNames}
                          locale={locale}
                          tools={<>{compareTools}{sheetToggle}</>}
                          renderApply={(alt) => (
                            <FeedbackButton
                              action={() => applyBuildToCharacter(charKey, alt.artifactIds, undefined, activeSlotId)}
                              resetKey={`${activeSlotId}:${charKey}:${Object.values(alt.artifactIds).join('|')}`}
                              labels={applyLabels(true)}
                              icon={<CheckCircle2 className="w-3.5 h-3.5" />}
                              className="result-alt-apply-btn giao-press cursor-pointer"
                            />
                          )}
                        />
                      </>
                    )
                  })()}
                </div>
              )}
            </div>
          )}

          {activeTab === 'sheet' && (
            <FullDamageSheetPanel
              locale={locale}

              gameNames={gameNames}
              charKey={charKey}
              mainElement={mainElement}
              constellation={focusedMember.constellation}
              weaponKey={focusedMember.weaponKey}
              weaponLevel={focusedMember.weaponLevel}
              refinement={focusedMember.refinement}
              equippedArtifacts={mainEquippedArtifacts}
              sheet={fullSheet}
              loading={fullSheetLoading}
              critMode={critMode}
              activeTargetIds={activeTargetIds}
              reaction={curOpt.reaction}
              availableReactions={singleAvailableReactions}
              onReactionChange={(r) => updateCurOpt({ reaction: r })}
              badgeTitle={
                locale === 'chs'
                  ? `${getCharName(gameNames, charKey, locale)} · 当前已装备配装完整伤害`
                  : `${getCharName(gameNames, charKey, locale)} · Equipped Full Damage Sheet`
              }
              onSelectTargetFormula={(fid) => {
                updateCurOpt({ targetMode: 'single', selectedFormulaId: fid })
              }}
              onInspectFormula={(tag) => void handleInspectFormula({ targetTag: tag })}
              compareSheet={compareSheet}
            />
          )}
            </>
          )}
        </div>
      </div>

      {/* Visual GO-Style Artifact Set Picker Modal (5★ on top, 4★ below, thumbnails, inline 4pc conditionals) */}
      <ArtifactSetPickerModal
        open={setPickerOpen}
        locale={locale}

        gameNames={gameNames}
        condCatalog={condCatalog}
        focusedSlot={effectiveFocusedSlot}
        focusedElement={gameNames?.characters[charKey]?.element ?? ''}
        artifacts={artifacts}
        setFilter2={curOpt.setFilter2}
        setFilter4={curOpt.setFilter4}
        allow2pc={curOpt.allow2pc}
        allow4pc={curOpt.allow4pc}
        allowRainbow3={curOpt.allowRainbow3}
        allowRainbow5={curOpt.allowRainbow5}
        condValues={condValues}
        buffImpacts={liveSnapshot?.buffImpacts ?? {}}
        onSetFilter2Change={(next) => updateCurOpt({ setFilter2: next })}
        onSetFilter4Change={(next) => updateCurOpt({ setFilter4: next })}
        onAllow2pcChange={(next) => updateCurOpt({ allow2pc: next })}
        onAllow4pcChange={(next) => updateCurOpt({ allow4pc: next })}
        onAllowRainbow3Change={(next) => updateCurOpt({ allowRainbow3: next })}
        onAllowRainbow5Change={(next) => updateCurOpt({ allowRainbow5: next })}
        onCondChange={(k, v) => setCondValues((prev) => ({ ...prev, [k]: v }))}
        onClose={() => setSetPickerOpen(false)}
      />

      {/* Visual Character Picker Modal */}
      <ResultArtifactModal open={resultArtifactId!==null} artifact={artById.get(resultArtifactId??'')??null}
        locale={locale} gameNames={gameNames} focusedCharKey={charKey}
        excluded={resultArtifactId!==null && excludeArtifactIds.includes(resultArtifactId)} excludeCharKeys={excludeCharKeys}
        excludeOthers={excludeOthers} excludeTeammates={excludeTeammates} excludeLocked={excludeLocked}
        teammateKeys={members.filter((m):m is TeamMemberState=>!!m).map(m=>m.charKey)}
        onInclude={(include)=>{if(!resultArtifactId)return;setExcludeArtifactIds(prev=>include?prev.filter(id=>id!==resultArtifactId):[...new Set([...prev,resultArtifactId])])}}
        onAllowOwner={(owner,allow)=>setExcludeCharKeys(prev=>allow?prev.filter(key=>charKeyToLocCharKey(key)!==owner):[...new Set([...prev,owner as CharacterKey])])}
        onClose={()=>setResultArtifactId(null)} onRun={()=>{setResultArtifactId(null);void handleRunOptimize()}} />
      <EquipmentDetailsModal open={equipmentSlot !== null} locale={locale} gameNames={gameNames}
        charKey={equipmentSlot !== null ? members[equipmentSlot]?.charKey ?? '' : ''}
        artifacts={equipmentSlot !== null && members[equipmentSlot] ? artifacts.filter(a=>a.location===charKeyToLocCharKey(members[equipmentSlot]!.charKey)) : []}
        allArtifacts={artifacts}
        onReplace={async(slot,id)=>{
          const owner=equipmentSlot===null?undefined:members[equipmentSlot]
          if(!owner||!activeSlotId)throw new Error(locale==='chs'?'角色或存档已变化，请重新打开圣遗物。':'Character or slot changed. Reopen artifact details.')
          const current=useAppStore.getState()
          if(current.activeSlotId!==activeSlotId)throw new Error(locale==='chs'?'当前存档已变化，请重新打开圣遗物。':'Active slot changed. Reopen artifact details.')
          const next=current.artifacts.find(a=>a.id===id&&a.slotKey===slot)
          if(!next)throw new Error(locale==='chs'?'圣遗物已变化，请重新选择。':'Artifact changed. Please select again.')
          const loc=charKeyToLocCharKey(owner.charKey)
          const ids=Object.fromEntries(allArtifactSlotKeys.map(s=>[s,s===slot?id:current.artifacts.find(a=>a.location===loc&&a.slotKey===s)?.id??''])) as Record<typeof allArtifactSlotKeys[number],string>
          await applyBuildToStore(owner.charKey,ids,undefined,activeSlotId)
          if(useAppStore.getState().activeSlotId!==activeSlotId)return
          setMembers(prev=>prev.map(m=>m?.charKey===owner.charKey?{...m,set4:'',setMode:'equipped',useDbEquipment:true,statOverrides:undefined}:m) as typeof prev)
        }}
        onClose={()=>setEquipmentSlot(null)} />
      <CharacterPickerModal
        open={charPickerSlot !== null}
        title={charPickerTitle}
        locale={locale}
        gameNames={gameNames}
        selectedKey={charPickerSlot !== null ? (members[charPickerSlot]?.charKey ?? '') : ''}
        disabledKeys={disabledCharsForPicker}
        allowClear={
          charPickerSlot !== null &&
          Boolean(members[charPickerSlot]) &&
          ALL_SLOTS.filter((i) => members[i] !== null).length > 1
        }
        onSelect={(ck) => {
          if (charPickerSlot !== null) {
            handleSelectSlotChar(charPickerSlot, ck)
          }
        }}
        onClear={() => {
          if (charPickerSlot !== null) {
            handleRemoveSlot(charPickerSlot)
          }
        }}
        onClose={() => setCharPickerSlot(null)}
      />

      {/* Visual Weapon Picker Modal */}
      <WeaponPickerModal
        condCatalog={condCatalog}
        getConditions={key => Object.entries(condValues).flatMap(([storedKey,value]) => {
          const prefix = `slot${wepPickerSlot}:${key}:`
          return storedKey.startsWith(prefix) ? [{src:'0' as const,sheet:key,name:storedKey.slice(prefix.length),value}] : []
        })}
        refinement={wepPickerSlot!==null?members[wepPickerSlot]?.refinement:1}
        open={wepPickerSlot !== null}
        locale={locale}
        gameNames={gameNames}
        weaponType={activeWeaponTypeForPicker}
        selectedKey={
          wepPickerSlot !== null
            ? (members[wepPickerSlot]?.weaponKey ?? focusedMember.weaponKey)
            : focusedMember.weaponKey
        }
        onSelect={(wk, selectedConditions) => {
          if (wepPickerSlot !== null) {
            const prevWep = members[wepPickerSlot]?.weaponKey
            const prevRarity = prevWep ? (gameNames?.weapons[prevWep]?.rarity ?? 5) : 5
            const nextRarity = gameNames?.weapons[wk]?.rarity ?? 5
            const maxLevel = nextRarity <= 2 ? 70 : 90
            const curLevel = members[wepPickerSlot]?.weaponLevel ?? maxLevel
            const resetToMax =
              Boolean(prevWep) &&
              prevWep !== wk &&
              (PLACEHOLDER_1STAR_WEAPONS.has(prevWep!) || prevRarity <= 2) &&
              nextRarity > 2
            const weaponLevel = resetToMax ? maxLevel : Math.min(maxLevel, curLevel)
            updateSlotMember(wepPickerSlot, { weaponKey: wk, weaponLevel })
            const prefix = `slot${wepPickerSlot}:${wk}:`
            setCondValues(prev => ({ ...Object.fromEntries(Object.entries(prev).filter(([key]) => !key.startsWith(prefix))), ...Object.fromEntries((selectedConditions ?? []).map(c => [`${prefix}${c.name}`,c.value])) }))
          }
        }}
        onClose={() => setWepPickerSlot(null)}
      />

      {/* Visual Formula Picker Modal (Single Target OR Multi-Opt Frame Picker) */}
      <FormulaPickerModal
        constellation={focusedMember.constellation}
        activeInfusion={liveSnapshot?.activeInfusion}
        open={formulaPickerTarget !== null}
        locale={locale}
        gameNames={gameNames}
        characterLabel={getCharName(gameNames, charKey, locale)}
        formulas={formulas}
        selectedId={
          formulaPickerTarget === 'single'
            ? curOpt.selectedFormulaId
            : (curOpt.multiOptFrames.find((f) => f.id === formulaPickerTarget)?.formulaId ?? '')
        }
        onSelect={(f) => {
          if (formulaPickerTarget === 'single') {
            updateCurOpt({ selectedFormulaId: f.id })
          } else if (formulaPickerTarget === 'NEW') {
            updateCurOpt({
              multiOptFrames: [
                ...curOpt.multiOptFrames,
                {
                  id: `fr_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                  formulaId: f.id,
                  label: formatFormulaDisplayName(f, gameNames, locale),
                  multiplier: 1,
                  reaction: getFrameReactions(f.id).some((r) => r.mode === curOpt.reaction)
                    ? curOpt.reaction
                    : 'none',
                },
              ],
            })
          } else if (formulaPickerTarget) {
            updateCurOpt({
              multiOptFrames: curOpt.multiOptFrames.map((item) =>
                item.id === formulaPickerTarget
                  ? {
                      ...item,
                      formulaId: f.id,
                      label: formatFormulaDisplayName(f, gameNames, locale),
                      reaction: getFrameReactions(f.id).some((r) => r.mode === item.reaction)
                        ? item.reaction
                        : 'none',
                    }
                  : item
              ),
            })
          }
        }}
        onClose={() => setFormulaPickerTarget(null)}
      />

      {/* Custom Constraint Target Picker Modal */}
      <FormulaPickerModal
        constellation={focusedMember.constellation}
        activeInfusion={liveSnapshot?.activeInfusion}
        open={constraintPickerOpen}
        locale={locale}
        gameNames={gameNames}
        characterLabel={getCharName(gameNames, charKey, locale)}
        formulas={formulas}
        selectedId=""
        onSelect={(f) => {
          const isPercentStat =
            f.category === 'stat' &&
            (gameNames?.statKeys[f.name]?.isPercent ??
              (f.name.endsWith('_') && !['eleMas', 'hp', 'atk', 'def'].includes(f.name)))
          updateCurOpt({
            customConstraints: [
              ...(curOpt.customConstraints ?? []),
              {
                id: `cc_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                formulaId: f.id,
                label: formatFormulaDisplayName(f, gameNames, locale),
                valueStr: '',
                isMax: false,
                isPercentStat,
              },
            ],
          })
          setConstraintPickerOpen(false)
        }}
        onClose={() => setConstraintPickerOpen(false)}
      />

      {gameNames && (
        <TeamPickerModal
          isOpen={teamPickerOpen}
          teams={teams}
          activeTeamId={activeTeamId}
          gameNames={gameNames}
          locale={locale}
          onSelectTeam={(teamId) => {
            const found = teams.find((tm) => tm.id === teamId)
            if (found) handleLoadTeam(found)
          }}
          onDeleteTeam={(teamId) => {
            void deleteTeamPreset(teamId, { onRestored: reopenRestoredTeam })
            if (teamId === activeTeamId) {
              clearPendingAutoSave()
              hasDirtyDraftRef.current = false
              syncBaselineOnNextRenderRef.current = true
              lastSavedPayloadRef.current = ''
              setAutoSaveStatus('idle')
              setTrackedActiveTeamId('')
              setTeamNameDraft('')
            }
          }}
          onCreateBlankTeam={handleCreateBlankTeam}
          onClose={() => setTeamPickerOpen(false)}
        />
      )}

      {gameNames && hasAnyMember && (
        <BuffTriggerModal
          isOpen={buffModalOpen}
          locale={locale}
          gameNames={gameNames}
          focusedChar={charKey}
          focusedAscension={focusedMember.ascension}
          focusedConstellation={focusedMember.constellation}
          focusedWeapon={focusedMember.weaponKey}
          focusedWeaponRefinement={focusedMember.refinement}
          teamElements={teamElements}
          activeSets={modalBuffData.activeSets}
          selfConditionals={modalBuffData.selfConditionals}
          weaponConditionals={modalBuffData.weaponConditionals}
          setConditionalGroups={modalBuffData.setConditionalGroups}
          teammateBuffGroups={modalBuffData.teammateBuffGroups}
          resonanceItems={modalBuffData.resonanceItems}
          customBuffs={customBuffs}
          onUpdateCustomBuffs={(patch) => setCustomBuffs((prev) => ({ ...prev, ...patch }))}
          onSetCustomBuffs={setCustomBuffs}
          onResetAllBuffs={() => {
            setCondValues({})
            setCustomBuffs({})
          }}
          getCondValue={(src, sheet, name) => condValues[resolveCondStorageKey(src, sheet, name)]}
          setCondValue={(src, sheet, name, val) => {
            const key = resolveCondStorageKey(src, sheet, name)
            setCondValues((prev) => {
              const next = { ...prev }
              if (val === undefined) delete next[key]
              else next[key] = val
              return next
            })
          }}
          buffImpacts={modalBuffImpacts}
          liveSnapshot={liveSnapshot}
          reaction={curOpt.reaction}
          availableReactions={singleAvailableReactions}
          onChangeReaction={(r) => updateCurOpt({ reaction: r })}
          onClose={() => setBuffModalOpen(false)}
        />
      )}

      <ArtifactConditionsModal open={artifactConditionsOpen} locale={locale} gameNames={gameNames} catalog={condCatalog}
        setKeys={artifactConditionResultSets??(curOpt.setFilter4.length||curOpt.setFilter2.length?[...activeMainSets]:Object.keys(gameNames?.artifactSets??{}))}
        prefix={`slot${effectiveFocusedSlot}`} ownerElement={mainElement} values={condValues}
        onChange={(key,v)=>setCondValues(prev=>({...prev,[key]:v}))} onClose={()=>setArtifactConditionsOpen(false)}/>
      <InvestmentModal open={investmentOpen} locale={locale} gameNames={gameNames} condCatalog={condCatalog} characters={characters} inventory={weapons} source={investment.source} onClose={()=>setInvestment(prev=>({...prev,open:false}))}
        targetElements={(() => {
          const focusedMeta = gameNames?.characters[focusedMember.charKey]
          const isMelee = focusedMeta ? MELEE_WEAPON_TYPES.has(focusedMeta.weaponType) : false
          const resolveOptEle = (opt?: FormulaTargetOption): ElementKey | 'physical' | null => {
            if (!opt || opt.category !== 'character') return null
            const displayed = formulaDisplayElement(opt, liveSnapshot?.activeInfusion) as
              | ElementKey
              | 'physical'
              | undefined
            if (
              displayed === 'physical' &&
              isMelee &&
              liveSnapshot?.activeInfusion &&
              liveSnapshot.activeInfusion !== 'physical' &&
              ['normal', 'charged', 'plunging'].includes(opt.group)
            ) {
              return liveSnapshot.activeInfusion
            }
            if (displayed) return displayed
            if (opt.dim === 'dmg' && ['normal', 'charged', 'plunging'].includes(opt.group)) {
              return focusedMeta?.weaponType === 'catalyst' ? focusedMeta.element : 'physical'
            }
            return null
          }
          if (curOpt.targetMode === 'multi' && curOpt.multiOptFrames.length > 0) {
            const seen = new Set<ElementKey | 'physical'>()
            for (const f of curOpt.multiOptFrames) {
              const ele = resolveOptEle(formulaById.get(f.formulaId))
              if (ele) seen.add(ele)
            }
            return Array.from(seen)
          }
          const singleEle = resolveOptEle(selectedFormula)
          return singleEle ? [singleEle] : []
        })()}
        base={investmentOpen && hasAnyMember && (selectedFormula || resolvedMultiOptFrames.length) ? {
          live: {character:buildPayloadContext.mainCharacter,weapon:buildPayloadContext.mainWeapon,artifacts:investment.artifacts,
            targetTag:selectedFormula?.tag??resolvedMultiOptFrames[0]!.tag,reaction:curOpt.targetMode==='single'?curOpt.reaction:'none',
            frames:resolvedMultiOptFrames.length?resolvedMultiOptFrames:undefined,activeMember:buildPayloadContext.mappedActiveMember,
            teammates:buildPayloadContext.teammateInputs,conditionals:buildPayloadContext.activeConditionals,customBuffs,enemy:buildPayloadContext.enemy,critMode},
          optimization:makeOptimizationRequest(),
        }:null}/>
      <MainStatCompareModal open={mainStatCompare.open} locale={locale} gameNames={gameNames} source={mainStatCompare.source}
        extremeBase={mainStatCompare.open && hasAnyMember && (selectedFormula || resolvedMultiOptFrames.length) ? {
          live: {character:buildPayloadContext.mainCharacter,weapon:buildPayloadContext.mainWeapon,artifacts:mainStatCompare.artifacts,
            targetTag:selectedFormula?.tag??resolvedMultiOptFrames[0]!.tag,reaction:curOpt.targetMode==='single'?curOpt.reaction:'none',
            frames:resolvedMultiOptFrames.length?resolvedMultiOptFrames:undefined,activeMember:buildPayloadContext.mappedActiveMember,
            teammates:buildPayloadContext.teammateInputs,conditionals:buildPayloadContext.activeConditionals,customBuffs,enemy:buildPayloadContext.enemy,critMode},
          optimization:{...makeOptimizationRequest(),allArtifacts:[]},setScope:'equipped',
        }:null}
        base={hasAnyMember&&(selectedFormula||resolvedMultiOptFrames.length)?{
          character:buildPayloadContext.mainCharacter,weapon:buildPayloadContext.mainWeapon,artifacts:mainStatCompare.artifacts,
          targetTag:selectedFormula?.tag??resolvedMultiOptFrames[0]!.tag,reaction:curOpt.targetMode==='single'?curOpt.reaction:'none',
          frames:resolvedMultiOptFrames.length?resolvedMultiOptFrames:undefined,activeMember:buildPayloadContext.mappedActiveMember,
          teammates:buildPayloadContext.teammateInputs,conditionals:buildPayloadContext.activeConditionals,customBuffs,enemy:buildPayloadContext.enemy,critMode,minimumER:Number(curOpt.minER)||0,
        }:null} onClose={()=>setMainStatCompare(prev=>({...prev,open:false}))}/>
      <WeaponCompareModal open={weaponCompare.open} locale={locale} gameNames={gameNames} condCatalog={condCatalog} source={weaponCompare.source}
        baseRequest={hasAnyMember&&(selectedFormula||resolvedMultiOptFrames.length)?{
          character:buildPayloadContext.mainCharacter,weapon:buildPayloadContext.mainWeapon,artifacts:weaponCompare.artifacts,
          targetTag:selectedFormula?.tag??resolvedMultiOptFrames[0]!.tag,reaction:curOpt.targetMode==='single'?curOpt.reaction:'none',
          frames:resolvedMultiOptFrames.length?resolvedMultiOptFrames:undefined,activeMember:buildPayloadContext.mappedActiveMember,
          teammates:buildPayloadContext.teammateInputs,conditionals:buildPayloadContext.activeConditionals,customBuffs,enemy:buildPayloadContext.enemy,critMode,minimumER:Number(curOpt.minER)||0,
        }:null}
        onClose={()=>setWeaponCompare(prev=>({...prev,open:false}))}
        onUse={entry=>{
          updateSlotMember(effectiveFocusedSlot,{weaponKey:entry.weapon.key,weaponLevel:entry.weapon.level,weaponAscension:entry.weapon.ascension,refinement:entry.weapon.refinement})
          setCondValues(prev=>{const next={...prev};for(const key of Object.keys(next)){const [src,sheet]=key.split(':');if(src===`slot${effectiveFocusedSlot}`&&gameNames?.weapons[sheet??''])delete next[key]}
            for(const c of entry.conditionals)next[`slot${effectiveFocusedSlot}:${c.sheet}:${c.name}`]=c.value;return next})
          setWeaponCompare(prev=>({...prev,open:false}))
        }} />
      <SetSwapCompareModal
        open={setSwapModal.open}
        locale={locale}
        source={setSwapModal.source}

        gameNames={gameNames}
        title={setSwapModal.title}
        baseRequest={
          hasAnyMember && (selectedFormula || resolvedMultiOptFrames.length > 0)
            ? {
                character: buildPayloadContext.mainCharacter,
                weapon: buildPayloadContext.mainWeapon,
                artifacts: setSwapModal.artifacts,
                targetTag: selectedFormula?.tag ?? resolvedMultiOptFrames[0]!.tag,
                reaction: curOpt.targetMode === 'single' ? curOpt.reaction : 'none',
                frames: resolvedMultiOptFrames.length > 0 ? resolvedMultiOptFrames : undefined,
                activeMember: buildPayloadContext.mappedActiveMember,
                teammates: buildPayloadContext.teammateInputs,
                conditionals: buildPayloadContext.activeConditionals,
                customBuffs,
                enemy: buildPayloadContext.enemy,
                critMode,
              }
            : null
        }
        onClose={() => setSetSwapModal((prev) => ({ ...prev, open: false }))}
      />

      <FormulaDebugModal
        open={debugModal.open}
        locale={locale}

        gameNames={gameNames}
        context={debugModal.context}
        loading={debugModal.loading}
        error={debugModal.error}
        data={debugModal.data}
        onClose={() => setDebugModal((prev) => ({ ...prev, open: false }))}
      />
    </div>
    </BuffPreviewVisibility.Provider>
  )
}

