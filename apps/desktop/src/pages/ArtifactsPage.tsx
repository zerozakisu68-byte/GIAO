import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  CheckSquare,
  Flame,
  Info,
  Grid2x2,
  Layers,
  Lock,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RotateCcw,
  Search,
  Star,
  Table2,
  Trash2,
  Unlock,
  X,
} from 'lucide-react'
import {
  allArtifactRarityKeys,
  allArtifactSetKeys,
  allArtifactSlotKeys,
  allMainStatKeys,
  allSubstatKeys,
  artSlotMainKeys,
  charKeyToLocCharKey,
  evaluateArtifactRV,
  type ArtifactRarity,
  type ArtifactSetKey,
  type ArtifactSlotKey,
  type CharacterKey,
  type IArtifact,
  type ICachedArtifact,
  type MainStatKey,
  type SubstatKey,
} from '@giao/go-bridge'
import { getUiStrings } from '../i18n/uiStrings'
import { useAppStore } from '../stores/appStore'
import { useEscapeClose } from '../utils/useEscapeClose'
import { ArtifactRollPips } from '../components/common/ArtifactRollPips'
import {
  RV_PRESETS,
  hasRvCeiling,
  matchRvPreset,
  remainingUpgrades,
  rvCeilingTitle,
  rvDefinitionTitle,
  substatRollTitle,
} from '../utils/artifactRv'
import { PrecisionSelect } from '../components/common/PrecisionSelect'
import { SlidingSegment } from '../components/common/SlidingSegment'
import {
  formatStatValue,
  getCharName,
  getSetName,
  getSlotName,
  getStatName,
  safeArtifactIcon,
  safeCharIcon,
} from '../utils/gameDisplay'
import { ArtifactSetFilterModal } from '../components/pickers/ArtifactSetFilterModal'
import { CharacterPickerModal } from '../components/pickers/CharacterPickerModal'
import { DupArtifactsModal } from '../components/artifacts/DupArtifactsModal'

type SortKey = 'cvDesc' | 'currentRV' | 'maxRV' | 'levelDesc' | 'levelAsc'
type StatusFilter = 'all' | 'locked' | 'unlocked' | 'marked' | 'equipped' | 'unequipped'

export function calcArtifactSubstatCV(art: Pick<IArtifact, 'substats'>): number {
  let cv = 0
  for (const sub of art.substats) {
    if (sub.key === 'critRate_') cv += (Number(sub.value) || 0) * 2
    else if (sub.key === 'critDMG_') cv += Number(sub.value) || 0
  }
  return Math.round(cv * 10) / 10
}

const DEFAULT_RV_SUBSTATS: SubstatKey[] = [
  'critRate_',
  'critDMG_',
  'atk_',
  'enerRech_',
  'eleMas',
]

function createBlankArtifact(): IArtifact {
  return {
    setKey: 'EmblemOfSeveredFate',
    slotKey: 'flower',
    rarity: 5,
    level: 20,
    mainStatKey: 'hp',
    location: '',
    lock: false,
    astralMark: false,
    elixirCrafted: false,
    substats: [
      { key: 'critRate_', value: 7.0 },
      { key: 'critDMG_', value: 14.0 },
      { key: 'enerRech_', value: 11.0 },
      { key: 'atk_', value: 5.3 },
    ],
  }
}

export function ArtifactsPage() {
  const {
    locale,
    activeSlotId,
    gameNames,
    artifacts,
    setActiveTab,
    upsertArtifact,
    deleteArtifacts,
    batchUpdateArtifacts,
  } = useAppStore()
  const t = getUiStrings(locale)

  // Filters
  const [search, setSearch] = useState('')
  const [slotFilter, setSlotFilter] = useState<ArtifactSlotKey | 'all'>('all')
  const [setFilter, setSetFilter] = useState<ArtifactSetKey[]>([])
  const [setPickerOpen, setSetPickerOpen] = useState(false)
  const [editorSetPickerOpen, setEditorSetPickerOpen] = useState(false)
  const [editorCharPickerOpen, setEditorCharPickerOpen] = useState(false)
  const [mainStatFilter, setMainStatFilter] = useState<string>('all')
  const [minRarity, setMinRarity] = useState<number>(3)
  const [minLevel, setMinLevel] = useState<number>(0)
  const [maxLevel, setMaxLevel] = useState<number>(20)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [rvSubstats, setRvSubstats] = useState<SubstatKey[]>(DEFAULT_RV_SUBSTATS)
  const [sortBy, setSortBy] = useState<SortKey>('cvDesc')
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid')

  // Batch selection
  const [selectMode, setSelectMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false)
  const [confirmSingleDelete, setConfirmSingleDelete] = useState(false)
  const [dupModalOpen, setDupModalOpen] = useState(false)
  const [visibleCount, setVisibleCount] = useState(120)
  const loadMoreRef = useRef<HTMLDivElement | null>(null)
  const scrollContainerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    setVisibleCount(120)
  }, [search, slotFilter, setFilter, mainStatFilter, minRarity, minLevel, maxLevel, statusFilter, sortBy])

  // Inspector / Editor drawer
  const [editingId, setEditingId] = useState<string | 'NEW' | null>(null)
  const [draft, setDraft] = useState<IArtifact>(createBlankArtifact)
  useEffect(() => {
    setEditingId(null)
    setSelectedIds(new Set())
    setSelectMode(false)
    setConfirmBatchDelete(false)
    setConfirmSingleDelete(false)
    setEditorSetPickerOpen(false)
    setEditorCharPickerOpen(false)
    setDupModalOpen(false)
  }, [activeSlotId])

  useEffect(() => {
    if (!selectMode || selectedIds.size === 0) setConfirmBatchDelete(false)
  }, [selectMode, selectedIds])

  useEffect(() => {
    setConfirmSingleDelete(false)
  }, [editingId])

  const toggleRvSubstat = (key: SubstatKey) => {
    setRvSubstats((prev) =>
      prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]
    )
  }

  const applyFodderPreset = () => {
    setStatusFilter('unlocked')
    setMinLevel(0)
    setMaxLevel(8)
    setRvSubstats(['critRate_', 'critDMG_', 'atk_', 'hp_', 'eleMas', 'enerRech_'])
    setSortBy('maxRV')
  }

  const resetFilters = () => {
    setSearch('')
    setSlotFilter('all')
    setSetFilter([])
    setMainStatFilter('all')
    setMinRarity(3)
    setMinLevel(0)
    setMaxLevel(20)
    setStatusFilter('all')
    setRvSubstats(DEFAULT_RV_SUBSTATS)
    setSortBy('cvDesc')
  }

  const evaluatedList = useMemo(() => {
    const q = search.trim().toLowerCase()
    const items = artifacts
      .filter((art) => {
        if (slotFilter !== 'all' && art.slotKey !== slotFilter) return false
        if (setFilter.length > 0 && !setFilter.includes(art.setKey)) return false
        if (mainStatFilter !== 'all' && art.mainStatKey !== mainStatFilter) return false
        if (art.rarity < minRarity) return false
        if (art.level < minLevel || art.level > maxLevel) return false
        if (statusFilter === 'locked' && !art.lock) return false
        if (statusFilter === 'unlocked' && art.lock) return false
        if (statusFilter === 'marked' && !art.astralMark) return false
        if (statusFilter === 'equipped' && !art.location) return false
        if (statusFilter === 'unequipped' && art.location) return false
        if (q) {
          const setChs = getSetName(gameNames, art.setKey, 'chs').toLowerCase()
          const setEn = getSetName(gameNames, art.setKey, 'en').toLowerCase()
          const charChs = getCharName(gameNames, art.location, 'chs').toLowerCase()
          const charEn = getCharName(gameNames, art.location, 'en').toLowerCase()
          if (
            !setChs.includes(q) &&
            !setEn.includes(q) &&
            !charChs.includes(q) &&
            !charEn.includes(q)
          ) {
            return false
          }
        }
        return true
      })
      .map((art) => ({
        art,
        cv: calcArtifactSubstatCV(art),
        rv: evaluateArtifactRV(art, rvSubstats),
      }))

    items.sort((a, b) => {
      switch (sortBy) {
        case 'cvDesc':
          return b.cv - a.cv || b.rv.currentRV - a.rv.currentRV || b.art.level - a.art.level
        case 'currentRV':
          return b.rv.currentRV - a.rv.currentRV || b.art.level - a.art.level
        case 'maxRV':
          return b.rv.maxRV - a.rv.maxRV
        case 'levelDesc':
          return b.art.level - a.art.level || b.rv.currentRV - a.rv.currentRV
        case 'levelAsc':
          return a.art.level - b.art.level || a.rv.maxRV - b.rv.maxRV
      }
    })
    return items
  }, [
    artifacts,
    search,
    slotFilter,
    setFilter,
    mainStatFilter,
    minRarity,
    minLevel,
    maxLevel,
    statusFilter,
    rvSubstats,
    sortBy,
    gameNames,
  ])

  useEffect(() => {
    const el = loadMoreRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleCount((prev) => prev + 120)
        }
      },
      { root: scrollContainerRef.current, rootMargin: '200px' }
    )
    obs.observe(el)
    return () => obs.disconnect()
  }, [viewMode, evaluatedList.length, visibleCount])

  const openNewEditor = () => {
    setDraft(createBlankArtifact())
    setEditingId('NEW')
  }

  const openEditDrawer = (art: ICachedArtifact) => {
    setDraft({
      setKey: art.setKey,
      slotKey: art.slotKey,
      rarity: art.rarity,
      level: art.level,
      mainStatKey: art.mainStatKey,
      location: art.location,
      lock: art.lock,
      astralMark: art.astralMark ?? false,
      elixirCrafted: art.elixirCrafted ?? false,
      substats: [0, 1, 2, 3].map((i) => ({
        key: art.substats[i]?.key ?? '',
        value: art.substats[i]?.value ?? 0,
      })),
    })
    setEditingId(art.id)
  }

  const draftRV = useMemo(() => evaluateArtifactRV(draft, rvSubstats), [draft, rvSubstats])
  const draftCV = useMemo(() => calcArtifactSubstatCV(draft), [draft])

  const handleSaveDraft = async () => {
    const cleaned: IArtifact = {
      ...draft,
      substats: draft.substats.filter((s) => s.key && s.key !== draft.mainStatKey),
    }
    await upsertArtifact(cleaned, editingId && editingId !== 'NEW' ? editingId : undefined)
    setEditingId(null)
  }

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const panelBg = 'bg-giao-panel border-giao-hairline'
  const sidebarBg = 'bg-giao-sidebar border-giao-hairline'
  const inputBg =
    'bg-giao-input border-giao-hairline-strong text-giao-text outline-none focus:border-giao-primary'
  const secondaryBtn =
    'px-2.5 h-8 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-giao-text-secondary hover:text-giao-text text-xs font-medium flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer'

  const raritySurface = (rarity: number) => {
    if (rarity === 5) return 'studio-card-rarity-5 hover:border-[rgb(232_190_96/0.40)] hover:bg-giao-card-hover/85'
    if (rarity === 4) return 'studio-card-rarity-4 hover:border-giao-rarity-4/40 hover:bg-giao-card-hover/85'
    return 'studio-card-rarity-3 hover:border-giao-hairline-strong hover:bg-giao-card-hover/85'
  }

  const rarityStarColor = (rarity: number) => {
    if (rarity === 5) return 'text-giao-rarity-5'
    if (rarity === 4) return 'text-giao-rarity-4'
    return 'text-giao-accent'
  }

  const shortSubstatName = (key: string) => {
    const chsMap: Record<string, string> = {
      critRate_: '暴击',
      critDMG_: '暴伤',
      atk_: '攻击%',
      atk: '攻击',
      hp_: '生命%',
      hp: '生命',
      def_: '防御%',
      def: '防御',
      enerRech_: '充能',
      eleMas: '精通',
    }
    const enMap: Record<string, string> = {
      critRate_: 'CR',
      critDMG_: 'CD',
      atk_: 'ATK%',
      atk: 'ATK',
      hp_: 'HP%',
      hp: 'HP',
      def_: 'DEF%',
      def: 'DEF',
      enerRech_: 'ER',
      eleMas: 'EM',
    }
    const map = locale === 'chs' ? chsMap : enMap
    return map[key] ?? getStatName(gameNames, key, locale)
  }

  const shortSlotName = (slot: ArtifactSlotKey) => {
    if (locale === 'chs') return getSlotName(gameNames, slot, locale)
    const enShort: Record<ArtifactSlotKey, string> = {
      flower: 'Flower',
      plume: 'Plume',
      sands: 'Sands',
      goblet: 'Goblet',
      circlet: 'Circlet',
    }
    return enShort[slot]
  }

  const shortMainStatName = (key: string) => {
    const full = getStatName(gameNames, key, locale)
    if (locale === 'chs') {
      return full.replace(/元素伤害加成$/, '伤').replace(/物理伤害加成$/, '物伤')
    }
    const enShort: Record<string, string> = {
      enerRech_: 'ER',
      eleMas: 'EM',
      critRate_: 'CR',
      critDMG_: 'CD',
      heal_: 'Heal',
      physical_dmg_: 'Phys',
    }
    return enShort[key] ?? full.replace(/ DMG Bonus$/, '')
  }

  const statusFilterLabel = (status: StatusFilter) => {
    switch (status) {
      case 'locked':
        return t.artifacts.lockedOnly
      case 'unlocked':
        return t.artifacts.unlockedOnly
      case 'marked':
        return t.artifacts.markedOnly
      case 'equipped':
        return t.artifacts.equippedOnly
      case 'unequipped':
        return t.artifacts.unequippedOnly
      default:
        return t.artifacts.allStatus
    }
  }

  useEscapeClose(Boolean(editingId), () => setEditingId(null))

  const pageRootRef = useRef<HTMLDivElement>(null)
  const [containerWidth, setContainerWidth] = useState<number>(1280)
  const [filterRailPreference, setFilterRailOpen] = useState<boolean | null>(null)

  useEffect(() => {
    const el = pageRootRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width
      if (typeof w === 'number' && w > 0) setContainerWidth(w)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const isNarrowLayout = containerWidth < 1180
  const filterRailOpen = filterRailPreference ?? !isNarrowLayout
  useEscapeClose(filterRailOpen && isNarrowLayout && !editingId, () => setFilterRailOpen(false))

  return (
    <div ref={pageRootRef} className="h-full flex overflow-hidden relative">
      {/* Left Filter Rail (Collapsible) */}
      {filterRailOpen && isNarrowLayout && <button type="button" aria-label={locale === 'chs' ? '关闭筛选遮罩' : 'Close filter overlay'} className="absolute inset-0 z-20 bg-giao-canvas/60" onClick={() => setFilterRailOpen(false)}/>}
      {filterRailOpen && (
      <aside data-artifact-filters className={`${isNarrowLayout ? 'absolute inset-y-0 left-0 z-30 shadow-xl' : ''} w-72 shrink-0 border-r p-3.5 overflow-y-auto space-y-3.5 ${sidebarBg}`}>
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-giao-text-secondary">
            {locale === 'chs' ? '筛选条件' : 'Filters'}
          </span>
          <button
            type="button"
            onClick={() => setFilterRailOpen(false)}
            aria-label={locale === 'chs' ? '收起筛选栏' : 'Collapse filters'}
            title={locale === 'chs' ? '收起筛选栏' : 'Collapse filters'}
            className="p-1 rounded-lg text-giao-text-muted hover:text-giao-text hover:bg-giao-card-hover transition-colors cursor-pointer"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        </div>
        {/* Search */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-giao-text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.artifacts.searchPlaceholder}
            className={`w-full pl-8 pr-3 h-8 text-xs rounded-lg border ${inputBg}`}
          />
        </div>

        {/* Quick Presets */}
        <div className="flex gap-2">
          <button
            type="button"
            onClick={applyFodderPreset}
            className="flex-1 px-2.5 h-8 rounded-lg text-xs font-medium bg-giao-input text-giao-accent border border-giao-hairline-strong hover:bg-giao-card-hover flex items-center justify-center gap-1.5 transition-colors duration-150 cursor-pointer"
          >
            <Flame className="w-3.5 h-3.5" />
            {t.artifacts.fodderPreset}
          </button>
          <button
            type="button"
            onClick={resetFilters}
            className={secondaryBtn}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {t.artifacts.resetFilters}
          </button>
        </div>

        {/* Slot Matrix (Unified recessed 3×2 hairline grid — eliminates 6 separate boxed borders) */}
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-giao-text-muted">
            {t.artifacts.slotFilter}
          </label>
          <div className="grid grid-cols-3 gap-px bg-giao-hairline border border-giao-hairline rounded-lg overflow-hidden">
            <button
              type="button"
              onClick={() => setSlotFilter('all')}
              className={`px-2 h-7 text-xs font-medium transition-colors cursor-pointer ${
                slotFilter === 'all'
                  ? 'bg-giao-primary/18 text-giao-primary font-medium'
                  : 'bg-giao-input text-giao-text-secondary hover:bg-giao-card-hover hover:text-giao-text'
              }`}
            >
              {t.artifacts.allSlots}
            </button>
            {allArtifactSlotKeys.map((slot) => (
              <button
                key={slot}
                type="button"
                onClick={() => setSlotFilter(slot)}
                className={`px-2 h-7 text-xs font-medium truncate transition-colors cursor-pointer ${
                  slotFilter === slot
                    ? 'bg-giao-primary/18 text-giao-primary font-medium'
                    : 'bg-giao-input text-giao-text-secondary hover:bg-giao-card-hover hover:text-giao-text'
                }`}
              >
                {shortSlotName(slot)}
              </button>
            ))}
          </div>
        </div>

        {/* Visual Set Filter Trigger */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-giao-text-muted">
              {t.artifacts.setFilter}
            </label>
            {setFilter.length > 0 && (
              <button
                type="button"
                onClick={() => setSetFilter([])}
                className="text-xs text-giao-primary hover:underline cursor-pointer"
              >
                {locale === 'chs' ? '清空' : 'Clear'}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSetPickerOpen(true)}
            className={`w-full px-2.5 h-8 rounded-lg border text-xs flex items-center justify-between gap-2 cursor-pointer hover:bg-giao-card-hover transition-colors ${inputBg}`}
          >
            <span className="flex items-center gap-1.5 truncate">
              <Layers className="w-3.5 h-3.5 text-giao-primary shrink-0" />
              <span className="truncate">
                {setFilter.length === 0
                  ? t.artifacts.allSets
                  : locale === 'chs'
                    ? `已选 ${setFilter.length} 套圣遗物`
                    : `${setFilter.length} sets selected`}
              </span>
            </span>
            <span className="text-xs text-giao-primary font-medium shrink-0">
              {locale === 'chs' ? '选择套装' : 'Browse'}
            </span>
          </button>
          {setFilter.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {setFilter.map((sk) => (
                <span
                  key={sk}
                  className="inline-flex items-center gap-1 pl-1 pr-1.5 py-0.5 rounded-lg amg-selected-chip border text-xs max-w-full"
                >
                  <img
                    src={safeArtifactIcon(sk, 'flower')}
                    alt={sk}
                    className="w-4 h-4 rounded object-contain shrink-0"
                  />
                  <span className="truncate max-w-[140px]">{getSetName(gameNames, sk, locale)}</span>
                  <button
                    type="button"
                    onClick={() => setSetFilter((prev) => prev.filter((x) => x !== sk))}
                    className="text-giao-primary/80 hover:text-giao-text cursor-pointer shrink-0"
                    title={locale === 'chs' ? '移除此套装' : 'Remove set'}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Main Stat & Status (Machined PrecisionSelect controls) */}
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <label className="text-xs font-medium text-giao-text-muted">
              {t.artifacts.mainStatFilter}
            </label>
            <PrecisionSelect
              variant="toolbar"
              accent={mainStatFilter !== 'all'}
              wrapperClassName="w-full"
              aria-label={t.artifacts.mainStatFilter}
              value={mainStatFilter}
              onChange={(e) => setMainStatFilter(e.target.value)}
            >
              <option value="all">{t.artifacts.allMainStats}</option>
              {allMainStatKeys.map((ms) => (
                <option key={ms} value={ms}>
                  {getStatName(gameNames, ms, locale)}
                </option>
              ))}
            </PrecisionSelect>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-giao-text-muted">
              {t.artifacts.statusFilter}
            </label>
            <PrecisionSelect
              variant="toolbar"
              accent={statusFilter !== 'all'}
              wrapperClassName="w-full"
              aria-label={t.artifacts.statusFilter}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            >
              <option value="all">{t.artifacts.allStatus}</option>
              <option value="locked">{t.artifacts.lockedOnly}</option>
              <option value="unlocked">{t.artifacts.unlockedOnly}</option>
              <option value="marked">{t.artifacts.markedOnly}</option>
              <option value="equipped">{t.artifacts.equippedOnly}</option>
              <option value="unequipped">{t.artifacts.unequippedOnly}</option>
            </PrecisionSelect>
          </div>
        </div>

        {/* Level & Rarity */}
        <div className="grid grid-cols-3 gap-2">
          <div className="space-y-1">
            <label className="text-xs font-medium text-giao-text-muted">
              {locale === 'chs' ? '最低星级' : 'Min ★'}
            </label>
            <PrecisionSelect
              variant="toolbar"
              accent={minRarity !== 3}
              wrapperClassName="w-full"
              aria-label={locale === 'chs' ? '最低星级' : 'Min ★'}
              value={minRarity}
              onChange={(e) => setMinRarity(Number(e.target.value))}
            >
              {[5, 4, 3].map((r) => (
                <option key={r} value={r}>
                  {r}★+
                </option>
              ))}
            </PrecisionSelect>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-giao-text-muted">
              {locale === 'chs' ? '最低等级' : 'Min Lv'}
            </label>
            <input
              type="number"
              min={0}
              max={20}
              value={minLevel}
              onChange={(e) => setMinLevel(Number(e.target.value))}
              className="w-full px-2 h-8 rounded-lg border border-giao-hairline bg-giao-input/90 hover:border-giao-hairline-strong focus:border-giao-primary/70 text-giao-text outline-none text-xs giao-num"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-giao-text-muted">
              {locale === 'chs' ? '最高等级' : 'Max Lv'}
            </label>
            <input
              type="number"
              min={0}
              max={20}
              value={maxLevel}
              onChange={(e) => setMaxLevel(Number(e.target.value))}
              className="w-full px-2 h-8 rounded-lg border border-giao-hairline bg-giao-input/90 hover:border-giao-hairline-strong focus:border-giao-primary/70 text-giao-text outline-none text-xs giao-num"
            />
          </div>
        </div>

        {/* Useful Substats for RV (Borderless ghost tags until selected) */}
        <div className="space-y-3 pt-3 border-t border-giao-hairline">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-giao-text-muted">
              {locale === 'chs' ? 'RV 词条预设' : 'RV Presets'}
            </label>
            <div className="flex flex-wrap gap-1">
              {RV_PRESETS.map((preset) => {
                const isMatch =
                  rvSubstats.length === preset.keys.length &&
                  preset.keys.every((k) => rvSubstats.includes(k as SubstatKey))
                return (
                  <button
                    key={preset.chs}
                    type="button"
                    onClick={() => setRvSubstats([...preset.keys] as SubstatKey[])}
                    className={`px-2 py-1 rounded-md text-xs border transition-colors cursor-pointer ${
                      isMatch
                        ? 'amg-selected-chip font-medium'
                        : 'border-transparent bg-transparent text-giao-text-muted hover:text-giao-text hover:bg-giao-card-hover/70'
                    }`}
                  >
                    {preset[locale]}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-giao-text-muted">
              {t.artifacts.rvSubstats}
            </label>
            <div className="flex flex-wrap gap-1">
              {allSubstatKeys.map((sub) => {
                const active = rvSubstats.includes(sub)
                return (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => toggleRvSubstat(sub)}
                    className={`px-2 py-1 rounded-md text-xs border transition-colors cursor-pointer ${
                      active
                        ? 'bg-giao-primary/14 border-giao-primary/45 text-giao-primary font-medium'
                        : 'border-transparent bg-transparent text-giao-text-muted hover:text-giao-text hover:bg-giao-card-hover/70'
                    }`}
                  >
                    {getStatName(gameNames, sub, locale)}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      </aside>
      )}

      {/* Center Inventory Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-giao-canvas">
        {/* Toolbar */}
        <div
          className={`px-4 py-2 border-b flex flex-wrap items-center justify-between gap-2 ${panelBg}`}
        >
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {!filterRailOpen && (
              <button
                type="button"
                onClick={() => setFilterRailOpen(true)}
                className={secondaryBtn}
              >
                <PanelLeftOpen className="w-3.5 h-3.5 text-giao-primary" />
                <span>{locale === 'chs' ? '展开筛选' : 'Filters'}</span>
              </button>
            )}
            {!filterRailOpen && (slotFilter !== 'all' || setFilter.length > 0 || statusFilter !== 'all' || search.trim()) && (
              <span className="px-2 py-0.5 rounded-md amg-selected-chip border text-xs">
                {[
                  slotFilter !== 'all' ? getSlotName(gameNames, slotFilter, locale) : '',
                  setFilter.length > 0 ? `${setFilter.length} ${locale === 'chs' ? '套' : 'sets'}` : '',
                  statusFilter !== 'all' ? statusFilterLabel(statusFilter) : '',
                  search.trim() ? `"${search.trim()}"` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            )}
            <span className="text-giao-text-muted">
              {t.artifacts.showing}{' '}
              <strong className="text-giao-primary giao-num">
                {Math.min(visibleCount, evaluatedList.length)} / {evaluatedList.length}
              </strong>{' '}
              {t.artifacts.ofTotal} {artifacts.length} {t.artifacts.unitPiece}
            </span>
            <PrecisionSelect
              variant="toolbar"
              aria-label={locale === 'chs' ? '排序方式' : 'Sort by'}
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
            >
              <option value="cvDesc">{t.artifacts.sortCV}</option>
              <option value="currentRV">{t.artifacts.sortCurrentRV}</option>
              <option value="maxRV">{t.artifacts.sortMaxRV}</option>
              <option value="levelDesc">{t.artifacts.sortLevelDesc}</option>
              <option value="levelAsc">{t.artifacts.sortLevelAsc}</option>
            </PrecisionSelect>
          </div>

          <div className="flex items-center gap-2">
            {selectMode && selectedIds.size > 0 && (
              <div className="flex items-center gap-1.5 mr-1 px-2 h-8 rounded-lg bg-giao-card border border-giao-hairline-strong text-xs">
                <span className="text-giao-primary font-medium giao-num">
                  {t.artifacts.selectedCount} {selectedIds.size}
                </span>
                <button
                  type="button"
                  onClick={() => void batchUpdateArtifacts([...selectedIds], { lock: true })}
                  className="px-2 h-6 rounded-md bg-giao-input hover:bg-giao-card-hover text-giao-text-secondary hover:text-giao-text cursor-pointer flex items-center gap-1 transition-colors"
                >
                  <Lock className="w-3 h-3" />
                  {t.artifacts.batchLock}
                </button>
                <button
                  type="button"
                  onClick={() => void batchUpdateArtifacts([...selectedIds], { lock: false })}
                  className="px-2 h-6 rounded-md bg-giao-input hover:bg-giao-card-hover text-giao-text-secondary hover:text-giao-text cursor-pointer flex items-center gap-1 transition-colors"
                >
                  <Unlock className="w-3 h-3" />
                  {t.artifacts.batchUnlock}
                </button>
                {!confirmBatchDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmBatchDelete(true)}
                    className="px-2 h-6 rounded-md bg-giao-negative/15 hover:bg-giao-negative/25 border border-giao-negative/35 text-giao-negative cursor-pointer flex items-center gap-1 transition-colors"
                  >
                    <Trash2 className="w-3 h-3" />
                    {t.artifacts.batchDelete}
                  </button>
                ) : (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        void deleteArtifacts([...selectedIds])
                        setSelectedIds(new Set())
                        setConfirmBatchDelete(false)
                      }}
                      className="px-2 h-6 rounded-md bg-giao-negative hover:bg-giao-negative-hover text-white font-medium cursor-pointer flex items-center gap-1 transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                      {locale === 'chs' ? `确认删除 ${selectedIds.size} 件` : `Confirm (${selectedIds.size})`}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmBatchDelete(false)}
                      className="px-2 h-6 rounded-md bg-giao-input hover:bg-giao-card-hover text-giao-text-secondary border border-giao-hairline-strong cursor-pointer transition-colors"
                    >
                      {locale === 'chs' ? '取消' : 'Cancel'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {selectMode && (
              <button
                type="button"
                onClick={() => {
                  if (selectedIds.size === evaluatedList.length && evaluatedList.length > 0) {
                    setSelectedIds(new Set())
                  } else {
                    setSelectedIds(new Set(evaluatedList.map((x) => x.art.id)))
                  }
                }}
                className={secondaryBtn}
              >
                {selectedIds.size === evaluatedList.length && evaluatedList.length > 0
                  ? locale === 'chs'
                    ? '取消全选'
                    : 'Clear All'
                  : locale === 'chs'
                    ? `全选筛选 (${evaluatedList.length})`
                    : `Select All (${evaluatedList.length})`}
              </button>
            )}

            <button
              type="button"
              onClick={() => setDupModalOpen(true)}
              className={secondaryBtn}
            >
              <AlertTriangle className="w-3.5 h-3.5 text-giao-silver" />
              {locale === 'chs' ? '重复/强化体检' : 'Dup Check'}
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectMode((v) => !v)
                setSelectedIds(new Set())
              }}
              className={`px-2.5 h-8 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors duration-150 cursor-pointer ${
                selectMode
                  ? 'amg-selected-chip'
                  : 'border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-giao-text-secondary hover:text-giao-text'
              }`}
            >
              <CheckSquare className="w-3.5 h-3.5" />
              {t.artifacts.batchSelect}
            </button>

            <SlidingSegment
              role="group"
              ariaLabel={locale === 'chs' ? '视图切换' : 'View mode'}
              tone="chrome"
              size="sm"
              value={viewMode}
              onChange={setViewMode}
              items={[
                {
                  id: 'grid',
                  label: (
                    <>
                      <Grid2x2 className="w-3.5 h-3.5" />
                      <span>{t.artifacts.gridView}</span>
                    </>
                  ),
                },
                {
                  id: 'table',
                  label: (
                    <>
                      <Table2 className="w-3.5 h-3.5" />
                      <span>{t.artifacts.tableView}</span>
                    </>
                  ),
                },
              ]}
            />

            <button
              type="button"
              onClick={openNewEditor}
              className="amg-primary-btn px-3 h-8 rounded-lg text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {t.artifacts.addArtifact}
            </button>
          </div>
        </div>

        {/* Artifact Grid, Table, or Concise Empty State */}
        {evaluatedList.length === 0 ? (
        <div className="flex-1 flex items-center justify-center p-8">
          <div className="max-w-md w-full rounded-xl border border-giao-hairline bg-giao-card p-6 text-center space-y-3">
            <p className="text-xs text-giao-text-secondary leading-relaxed">
              {artifacts.length === 0
                ? locale === 'chs'
                  ? '当前存档还没有圣遗物，可前往「扫描与合并」导入背包或手动录入。'
                  : 'No artifacts in this slot yet. Import via Scanner or add one manually.'
                : locale === 'chs'
                  ? '当前筛选条件下没有匹配的圣遗物。'
                  : 'No artifacts match the current filters.'}
            </p>
            <div className="flex items-center justify-center gap-2">
              {artifacts.length === 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => setActiveTab('scanner')}
                    className="amg-primary-btn h-8 px-3.5 rounded-lg text-xs cursor-pointer"
                  >
                    {locale === 'chs' ? '前往扫描 / 导入' : 'Go to Scanner / Import'}
                  </button>
                  <button
                    type="button"
                    onClick={openNewEditor}
                    className={secondaryBtn}
                  >
                    {t.artifacts.addArtifact}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={resetFilters}
                  className={secondaryBtn}
                >
                  {locale === 'chs' ? '重置筛选' : 'Reset Filters'}
                </button>
              )}
            </div>
          </div>
        </div>
        ) : viewMode === 'grid' ? (
        <div ref={scrollContainerRef} className="flex-1 overflow-y-auto p-4">
          {/* What the roll pips' two colours and their count mean */}
          <div className="artifact-rv-legend" aria-label={locale === 'chs' ? '词条图例' : 'Roll legend'}>
            <span>
              <ArtifactRollPips rolls={3} useful title="" />
              {locale === 'chs' ? '计入 RV：' : 'Counts toward RV: '}
              <strong>
                {rvSubstats.length === 0
                  ? locale === 'chs' ? '未选有效词条' : 'none selected'
                  : matchRvPreset(rvSubstats)?.[locale] ??
                    rvSubstats.map((k) => getStatName(gameNames, k, locale)).join(locale === 'chs' ? '、' : ', ')}
              </strong>
            </span>
            <span>
              <ArtifactRollPips rolls={2} title="" />
              {locale === 'chs' ? '不计入 RV' : 'Not counted'}
            </span>
            <span>{locale === 'chs' ? '格数 = 该词条的词条数（初始 1 + 强化次数）' : 'Bars = rolls on that substat (1 initial + upgrades)'}</span>
            <span className="artifact-rv-legend-help" tabIndex={0} title={rvDefinitionTitle(locale)}>
              <Info className="w-3.5 h-3.5" aria-hidden="true" />
              {locale === 'chs' ? 'RV 怎么算' : 'How RV works'}
            </span>
          </div>
          <div
            className="grid gap-3"
            style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}
          >
              {evaluatedList.slice(0, visibleCount).map(({ art, cv, rv }) => {
                const icon = safeArtifactIcon(art.setKey, art.slotKey)
                const charIcon = safeCharIcon(art.location)
                const isSelected = selectedIds.has(art.id)
                return (
                  <div
                    key={art.id}
                    data-artifact-card="true"
                    onClick={() =>
                      selectMode ? toggleSelect(art.id) : openEditDrawer(art)
                    }
                    className={`giao-artifact-plate overflow-hidden flex flex-col cursor-pointer transition-colors duration-[var(--dur-hover)] ${
                      isSelected
                        ? 'ring-2 ring-giao-primary border border-giao-primary'
                        : raritySurface(art.rarity)
                    }`}
                  >
                    <div className="p-4 flex-1 flex flex-col">
                    {/* Header */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {icon && (
                          <img
                            src={icon}
                            alt={art.setKey}
                            className="giao-set-medallion w-11 h-11 p-1 object-contain shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-giao-text truncate">
                            {getSetName(gameNames, art.setKey, locale)}
                          </div>
                          <div className="text-xs text-giao-text-muted flex items-center gap-1.5 mt-0.5">
                            <span>{getSlotName(gameNames, art.slotKey, locale)}</span>
                            <span className="giao-num text-giao-silver font-medium">
                              +{art.level}
                            </span>
                            <span className={`text-[11px] tracking-tight ${rarityStarColor(art.rarity)}`}>
                              {'★'.repeat(art.rarity)}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {art.astralMark && (
                          <Star className="w-3.5 h-3.5 text-giao-rarity-5 fill-giao-rarity-5" />
                        )}
                        {art.lock && <Lock className="w-3.5 h-3.5 text-giao-negative/85" />}
                        {charIcon && (
                          <img
                            src={charIcon}
                            alt={art.location}
                            title={getCharName(gameNames, art.location, locale)}
                            className="w-6 h-6 rounded-full border border-giao-hairline-strong bg-giao-input"
                          />
                        )}
                      </div>
                    </div>

                    {/* Main Stat (Hairline-separated band, elevated typographic value) */}
                    <div className="mt-3 pt-3 pb-2.5 flex items-baseline justify-between gap-2">
                      <span className="text-xs text-giao-text-secondary truncate">
                        {getStatName(gameNames, art.mainStatKey, locale)}
                      </span>
                      <span className="giao-num text-2xl leading-none font-medium tracking-[-0.03em] text-giao-text shrink-0">
                        {formatStatValue(art.mainStatKey, rv.mainStatVal)}
                      </span>
                    </div>

                    {/* Substats with Zero-Animation Precision Roll Pips */}
                    <div className="mt-2.5 space-y-1.5 text-xs">
                      {rv.substatBreakdown
                        .filter((s) => s.key)
                        .map((sub, i) => {
                          const useful = rvSubstats.includes(sub.key as SubstatKey)
                          return (
                            <div
                              key={`${sub.key}_${i}`}
                              className={`flex items-center justify-between gap-2 ${
                                useful ? 'text-giao-text' : 'text-giao-text-muted/85'
                              }`}
                            >
                              <span className="flex items-center gap-1.5 min-w-0">
                                <span className="truncate">{getStatName(gameNames, sub.key, locale)}</span>
                                {sub.rolls.length > 0 && (
                                  <ArtifactRollPips
                                    rolls={sub.rolls.length}
                                    useful={useful}
                                    title={substatRollTitle(getStatName(gameNames, sub.key, locale), sub.rolls.length, useful, locale)}
                                  />
                                )}
                              </span>
                              <span className={`giao-num shrink-0 ${useful ? 'font-medium text-giao-text' : 'font-normal'}`}>
                                +{formatStatValue(sub.key, sub.value)}
                              </span>
                            </div>
                          )
                        })}
                    </div>

                    {/* RV & CV Bar (0-900% scale: solid currentRV + translucent maxRV potential) */}
                    <div className="mt-auto pt-3">
                      <div className="pt-2 border-t border-giao-hairline space-y-1.5">
                      <div className="flex items-center justify-between gap-1.5 text-xs giao-num">
                        <span className="text-giao-text font-medium whitespace-nowrap" title={rvDefinitionTitle(locale)}>
                          {hasRvCeiling(rv, art.level, art.rarity) ? t.artifacts.currentRV : 'RV'} {rv.currentRV.toFixed(0)}%
                        </span>
                        <span
                          title={
                            locale === 'chs'
                              ? '副词条双暴分 CV = 2×暴击率 + 暴击伤害（不含主词条）'
                              : 'Substat CRIT Value = 2×CR + CD (substats only)'
                          }
                          className={`whitespace-nowrap ${
                            cv >= 40
                              ? 'text-giao-cv-elite font-medium'
                              : cv > 0
                                ? 'text-giao-silver font-medium'
                                : 'text-giao-text-muted'
                          }`}
                        >
                          CV {cv.toFixed(1)}
                        </span>
                        {hasRvCeiling(rv, art.level, art.rarity) && (
                          <span
                            className="text-giao-text-muted whitespace-nowrap"
                            title={rvCeilingTitle(remainingUpgrades(art.level, art.rarity), locale)}
                          >
                            {t.artifacts.maxRV} {rv.maxRV.toFixed(0)}%
                          </span>
                        )}
                      </div>
                      <div
                        className="relative h-1.5 rounded-full bg-giao-input overflow-hidden border border-giao-hairline/70"
                        title={
                          locale === 'chs'
                            ? `RV 进度条按 900% 理论满值刻度：当前 ${rv.currentRV.toFixed(0)}%${hasRvCeiling(rv, art.level, art.rarity) ? ` / 满级上限 ${rv.maxRV.toFixed(0)}%` : ''}`
                            : `Scale 0–900% theoretical max RV: current ${rv.currentRV.toFixed(0)}%${hasRvCeiling(rv, art.level, art.rarity) ? ` / ceiling ${rv.maxRV.toFixed(0)}%` : ''}`
                        }
                      >
                        <div
                          aria-hidden="true"
                          className="absolute inset-y-0 left-1/2 w-px bg-giao-silver/35 pointer-events-none"
                        />
                        <div
                          className="absolute inset-y-0 left-0 rounded-full bg-giao-silver/20"
                          style={{ width: `${Math.min(100, (rv.maxRV / 900) * 100)}%` }}
                        />
                        <div
                          className="relative h-full giao-silver-fill rounded-full"
                          style={{ width: `${Math.min(100, (rv.currentRV / 900) * 100)}%` }}
                        />
                      </div>
                      </div>
                    </div>
                    </div>
                  </div>
                )
              })}
          </div>
          {visibleCount < evaluatedList.length && (
            <div ref={loadMoreRef} className="py-4 flex items-center justify-center gap-3 text-xs text-giao-text-muted">
              <span>
                {locale === 'chs'
                  ? `已显示 ${visibleCount} / ${evaluatedList.length} 件，向下滚动自动加载...`
                  : `Showing ${visibleCount} / ${evaluatedList.length}, scroll for more...`}
              </span>
              <button
                type="button"
                onClick={() => setVisibleCount(evaluatedList.length)}
                className={secondaryBtn}
              >
                {locale === 'chs'
                  ? `显示全部 (${evaluatedList.length})`
                  : `Show All (${evaluatedList.length})`}
              </button>
            </div>
          )}
        </div>
        ) : (
        <div className="flex-1 min-h-0 flex flex-col">
          <div ref={scrollContainerRef} className="flex-1 min-h-0 overflow-auto bg-giao-canvas">
            <table className="giao-artifacts-table w-full text-xs text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-giao-panel border-b border-giao-hairline text-giao-text-muted text-xs">
                  <tr>
                    <th className="py-2 px-2.5 font-medium whitespace-nowrap">
                      {locale === 'chs' ? '套装 / 部位' : 'Set / Slot'}
                    </th>
                    <th className="py-2 px-1.5 font-medium whitespace-nowrap">
                      {locale === 'chs' ? '等级' : 'Lv'}
                    </th>
                    <th className="py-2 px-1.5 font-medium whitespace-nowrap">
                      {locale === 'chs' ? '主词条' : 'Main Stat'}
                    </th>
                    <th className="py-2 px-1.5 font-medium whitespace-nowrap">
                      {locale === 'chs' ? '副词条 1' : 'Sub 1'}
                    </th>
                    <th className="py-2 px-1.5 font-medium whitespace-nowrap">
                      {locale === 'chs' ? '副词条 2' : 'Sub 2'}
                    </th>
                    <th className="py-2 px-1.5 font-medium whitespace-nowrap">
                      {locale === 'chs' ? '副词条 3' : 'Sub 3'}
                    </th>
                    <th className="py-2 px-1.5 font-medium whitespace-nowrap">
                      {locale === 'chs' ? '副词条 4' : 'Sub 4'}
                    </th>
                    <th
                      className="py-2 px-1.5 text-right font-medium whitespace-nowrap"
                      title={
                        locale === 'chs'
                          ? '副词条双暴分 = 2×暴击率 + 暴击伤害'
                          : 'Substat CRIT Value = 2×CR + CD'
                      }
                    >
                      CV
                    </th>
                    <th className="py-2 px-1.5 text-right font-medium whitespace-nowrap" title={rvDefinitionTitle(locale)}>
                      {locale === 'chs' ? '当前 RV' : 'Cur RV'}
                    </th>
                    <th
                      className="py-2 px-1.5 text-right font-medium whitespace-nowrap"
                      title={
                        locale === 'chs'
                          ? '还没强化满时的乐观上限：假设剩余强化全部命中有效词条并取最大值。已满级显示「—」。'
                          : 'Best case before the artifact is maxed: every remaining upgrade lands on a useful substat at its highest roll. Maxed artifacts show “—”.'
                      }
                    >
                      {t.artifacts.maxRV}
                    </th>
                    <th className="py-2 px-2 font-medium whitespace-nowrap">
                      {locale === 'chs' ? '装备者' : 'Holder'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-giao-hairline">
                  {evaluatedList.slice(0, visibleCount).map(({ art, cv, rv }) => {
                    const isSelected = selectedIds.has(art.id)
                    const icon = safeArtifactIcon(art.setKey, art.slotKey)
                    const charIcon = safeCharIcon(art.location)
                    const activeSubs = art.substats.filter((s) => s.key)
                    return (
                    <tr
                      key={art.id}
                      onClick={() => (selectMode ? toggleSelect(art.id) : openEditDrawer(art))}
                      className={`cursor-pointer transition-colors duration-100 ${
                        isSelected
                          ? 'bg-giao-primary/12 hover:bg-giao-primary/18'
                          : 'hover:bg-giao-card-hover'
                      }`}
                    >
                      <td
                        className="py-1.5 px-2 font-medium whitespace-nowrap"
                        title={`${getSetName(gameNames, art.setKey, locale)} · ${getSlotName(gameNames, art.slotKey, locale)}`}
                      >
                        <div className="flex items-center gap-1.5">
                          {selectMode && (
                            <span className="giao-num text-giao-primary">
                              {isSelected ? '[✓]' : '[ ]'}
                            </span>
                          )}
                          {icon && (
                            <img
                              src={icon}
                              alt={art.setKey}
                              className="w-4 h-4 rounded bg-giao-input object-contain shrink-0"
                            />
                          )}
                          <span className="text-giao-text max-w-[132px] truncate">
                            {getSetName(gameNames, art.setKey, locale)}
                          </span>
                          <span className="text-giao-text-muted shrink-0">
                            · {shortSlotName(art.slotKey)}
                          </span>
                          {art.astralMark && (
                            <Star className="w-3 h-3 text-giao-rarity-5 fill-giao-rarity-5 shrink-0" />
                          )}
                          {art.lock && <Lock className="w-3 h-3 text-giao-negative/85 shrink-0" />}
                        </div>
                      </td>
                      <td className={`py-1.5 px-1.5 giao-num whitespace-nowrap font-medium ${rarityStarColor(art.rarity)}`}>
                        +{art.level}
                      </td>
                      <td
                        className="py-1.5 px-1.5 whitespace-nowrap text-xs"
                        title={`${getStatName(gameNames, art.mainStatKey, locale)} ${formatStatValue(art.mainStatKey, rv.mainStatVal)}`}
                      >
                        <span className="text-giao-text-secondary">
                          {shortMainStatName(art.mainStatKey)}
                        </span>{' '}
                        <span className="giao-num font-medium text-giao-text">
                          {formatStatValue(art.mainStatKey, rv.mainStatVal)}
                        </span>
                      </td>
                      {[0, 1, 2, 3].map((slotIdx) => {
                        const sub = activeSubs[slotIdx]
                        if (!sub || !sub.key) {
                          return (
                            <td
                              key={slotIdx}
                              className="py-1.5 px-1.5 giao-num text-xs text-giao-text-muted/45 whitespace-nowrap"
                            >
                              —
                            </td>
                          )
                        }
                        const useful = rvSubstats.includes(sub.key as SubstatKey)
                        const fullLabel = `${getStatName(gameNames, sub.key, locale)} +${formatStatValue(sub.key, sub.value)}`
                        return (
                          <td
                            key={slotIdx}
                            title={fullLabel}
                            className={`py-1.5 px-1.5 text-xs whitespace-nowrap ${
                              useful ? 'text-giao-text' : 'text-giao-text-muted'
                            }`}
                          >
                            {shortSubstatName(sub.key)}{' '}
                            <span className="giao-num">+{formatStatValue(sub.key, sub.value)}</span>
                          </td>
                        )
                      })}
                      <td
                        className={`py-1.5 px-1.5 text-right giao-num whitespace-nowrap ${
                          cv > 0 ? 'font-medium text-giao-silver' : 'text-giao-text-muted/45'
                        }`}
                      >
                        {cv > 0 ? cv.toFixed(1) : '—'}
                      </td>
                      <td className="py-1.5 px-1.5 text-right giao-num font-medium text-giao-primary whitespace-nowrap">
                        {rv.currentRV.toFixed(0)}%
                      </td>
                      {hasRvCeiling(rv, art.level, art.rarity) ? (
                        <td
                          className="py-1.5 px-1.5 text-right giao-num text-giao-text-muted whitespace-nowrap"
                          title={rvCeilingTitle(remainingUpgrades(art.level, art.rarity), locale)}
                        >
                          {rv.maxRV.toFixed(0)}%
                        </td>
                      ) : (
                        <td
                          className="py-1.5 px-1.5 text-right giao-num text-giao-text-muted/45 whitespace-nowrap"
                          title={locale === 'chs' ? '已满级，RV 不会再变' : 'Maxed: RV will not change'}
                        >
                          —
                        </td>
                      )}
                      <td className="py-1.5 px-2.5 whitespace-nowrap text-xs">
                        {art.location ? (
                          <div className="flex items-center gap-1.5 text-giao-text">
                            {charIcon && (
                              <img
                                src={charIcon}
                                alt={art.location}
                                className="w-4 h-4 rounded-full bg-giao-input shrink-0"
                              />
                            )}
                            <span>{getCharName(gameNames, art.location, locale)}</span>
                          </div>
                        ) : (
                          <span className="text-giao-text-muted">{t.artifacts.inInventory}</span>
                        )}
                      </td>
                    </tr>
                    )
                  })}
                </tbody>
              </table>
              {visibleCount < evaluatedList.length && (
                <div ref={loadMoreRef} className="py-3.5 border-t border-giao-hairline flex items-center justify-center gap-3 text-xs text-giao-text-muted">
                  <span>
                    {locale === 'chs'
                      ? `已显示 ${visibleCount} / ${evaluatedList.length} 件，向下滚动自动加载...`
                      : `Showing ${visibleCount} / ${evaluatedList.length}, scroll for more...`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setVisibleCount(evaluatedList.length)}
                    className={secondaryBtn}
                  >
                    {locale === 'chs'
                      ? `显示全部 (${evaluatedList.length})`
                      : `Show All (${evaluatedList.length})`}
                  </button>
                </div>
              )}
          </div>
        </div>
        )}
      </div>

      {/* Right Inspector / Editor (Docked on wide containers, Overlay Drawer when containerWidth < 1180) */}
      {editingId && isNarrowLayout && (
        <div
          className="absolute inset-0 z-30 bg-giao-canvas/60 backdrop-blur-[1px]"
          onClick={() => setEditingId(null)}
        />
      )}
      {editingId && (
        <aside
          className={`${
            isNarrowLayout
              ? 'absolute inset-y-0 right-0 z-40 w-96 max-w-[92vw] shadow-2xl'
              : 'w-96 shrink-0'
          } border-l p-4 overflow-y-auto space-y-4 ${panelBg}`}
        >
          <div className="flex items-center justify-between border-b border-giao-hairline pb-3">
            <h3 className="text-sm font-medium text-giao-text">
              {editingId === 'NEW' ? t.artifacts.editorNewTitle : t.artifacts.editorEditTitle}
            </h3>
            <button
              type="button"
              onClick={() => setEditingId(null)}
              aria-label={locale === 'chs' ? '关闭' : 'Close'}
              className="p-1 rounded-lg text-giao-text-muted hover:text-giao-text hover:bg-giao-card-hover transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block text-xs font-medium text-giao-text-muted mb-1">
                {t.artifacts.setFilter}
              </label>
              <button
                type="button"
                onClick={() => setEditorSetPickerOpen(true)}
                className={`w-full px-2.5 py-2 rounded-lg border flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-giao-card-hover transition-colors ${inputBg}`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={safeArtifactIcon(draft.setKey, draft.slotKey)}
                    alt={draft.setKey}
                    className="w-8 h-8 rounded-lg object-contain bg-giao-card border border-giao-hairline shrink-0"
                  />
                  <span className="font-medium truncate">
                    {getSetName(gameNames, draft.setKey, locale)}
                  </span>
                </div>
                <span className="text-xs text-giao-primary shrink-0 font-medium">
                  {locale === 'chs' ? '更换套装' : 'Change'}
                </span>
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-giao-text-muted mb-1">
                {t.artifacts.slotFilter}
              </label>
              <div className="grid grid-cols-5 gap-1.5">
                {allArtifactSlotKeys.map((sl) => {
                  const active = draft.slotKey === sl
                  return (
                    <button
                      key={sl}
                      type="button"
                      onClick={() => {
                        const allowed = artSlotMainKeys[sl]
                        const nextMain = allowed.includes(draft.mainStatKey as never)
                          ? draft.mainStatKey
                          : allowed[0]!
                        setDraft({ ...draft, slotKey: sl, mainStatKey: nextMain })
                      }}
                      className={`p-1.5 rounded-lg border flex flex-col items-center gap-1 cursor-pointer transition-colors ${
                        active
                          ? 'amg-selected-chip font-medium'
                          : 'bg-giao-input border-giao-hairline-strong text-giao-text-secondary hover:bg-giao-card-hover'
                      }`}
                    >
                      <img
                        src={safeArtifactIcon(draft.setKey, sl)}
                        alt={sl}
                        className="w-6 h-6 rounded object-contain"
                      />
                      <span className="text-xs truncate w-full text-center">
                        {locale === 'chs' ? ({ flower: '花', plume: '羽', sands: '沙', goblet: '杯', circlet: '头' } as const)[sl] : shortSlotName(sl)}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-giao-text-muted mb-1">
                  {locale === 'chs' ? '星级' : 'Rarity'}
                </label>
                <div className="flex gap-1">
                  {allArtifactRarityKeys
                    .slice()
                    .reverse()
                    .slice(0, 3)
                    .map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            rarity: r as ArtifactRarity,
                            level: Math.min(draft.level, r * 4),
                          })
                        }
                        className={`flex-1 h-8 rounded-lg border font-medium giao-num transition-colors cursor-pointer ${
                          draft.rarity === r
                            ? 'amg-selected-chip'
                            : 'bg-giao-input border-giao-hairline-strong text-giao-text-secondary hover:bg-giao-card-hover'
                        }`}
                      >
                        {r}★
                      </button>
                    ))}
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-giao-text-muted mb-1">
                  {locale === 'chs' ? `等级 (0~${draft.rarity * 4})` : `Lv (0~${draft.rarity * 4})`}
                </label>
                <div className="flex gap-1">
                  <input
                    type="number"
                    min={0}
                    max={draft.rarity * 4}
                    value={draft.level}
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
                      setDraft({
                        ...draft,
                        level: Math.max(0, Math.min(draft.rarity * 4, Number(e.target.value))),
                      })
                    }
                    className={`w-14 px-2 h-8 rounded-lg border giao-num text-center ${inputBg}`}
                  />
                  {[0, 16, 20]
                    .filter((lv) => lv <= draft.rarity * 4)
                    .map((lv) => (
                      <button
                        key={lv}
                        type="button"
                        onClick={() => setDraft({ ...draft, level: lv })}
                        className={`px-2 h-8 rounded-lg border giao-num transition-colors cursor-pointer ${
                          draft.level === lv
                            ? 'amg-selected-chip font-medium'
                            : 'bg-giao-input border-giao-hairline-strong text-giao-text-secondary hover:bg-giao-card-hover'
                        }`}
                      >
                        +{lv}
                      </button>
                    ))}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-giao-text-muted mb-1">
                {t.artifacts.mainStatFilter} ({formatStatValue(draft.mainStatKey, draftRV.mainStatVal)})
              </label>
              <select
                value={draft.mainStatKey}
                onChange={(e) =>
                  setDraft({ ...draft, mainStatKey: e.target.value as MainStatKey })
                }
                className={`w-full px-2.5 h-8 rounded-lg border ${inputBg}`}
              >
                {artSlotMainKeys[draft.slotKey].map((mk) => (
                  <option key={mk} value={mk}>
                    {getStatName(gameNames, mk, locale)}
                  </option>
                ))}
              </select>
            </div>

            {/* Substats Editor */}
            <div className="space-y-2">
              <label className="block text-xs font-medium text-giao-text-muted">
                {t.artifacts.substats}
              </label>
              {[0, 1, 2, 3].map((idx) => {
                const sub = draft.substats[idx] ?? { key: '', value: 0 }
                return (
                  <div key={idx} className="flex gap-2">
                    <select
                      value={sub.key}
                      onChange={(e) => {
                        const nextSubs = [...draft.substats]
                        while (nextSubs.length <= idx) nextSubs.push({ key: '', value: 0 })
                        nextSubs[idx] = { ...nextSubs[idx]!, key: e.target.value as SubstatKey | '' }
                        setDraft({ ...draft, substats: nextSubs })
                      }}
                      className={`flex-1 px-2 h-8 rounded-lg border ${inputBg}`}
                    >
                      <option value="">--</option>
                      {allSubstatKeys
                        .filter((k) => k !== draft.mainStatKey)
                        .map((sk) => (
                          <option key={sk} value={sk}>
                            {getStatName(gameNames, sk, locale)}
                          </option>
                        ))}
                    </select>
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
                        const nextSubs = [...draft.substats]
                        while (nextSubs.length <= idx) nextSubs.push({ key: '', value: 0 })
                        nextSubs[idx] = { ...nextSubs[idx]!, value: Number(e.target.value) }
                        setDraft({ ...draft, substats: nextSubs })
                      }}
                      className={`w-24 px-2 h-8 rounded-lg border giao-num ${inputBg}`}
                    />
                  </div>
                )
              })}
            </div>

            {/* Equipped By (Location) */}
            <div>
              <label className="block text-xs font-medium text-giao-text-muted mb-1">
                {locale === 'chs' ? '穿戴角色' : 'Equipped By'}
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditorCharPickerOpen(true)}
                  className={`flex-1 px-2.5 h-9 rounded-lg border flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-giao-card-hover transition-colors ${inputBg}`}
                >
                  {draft.location ? (
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src={safeCharIcon(draft.location)}
                        alt={draft.location}
                        className="w-6 h-6 rounded-full bg-giao-card shrink-0"
                      />
                      <span className="font-medium truncate">
                        {getCharName(gameNames, draft.location, locale)}
                      </span>
                    </div>
                  ) : (
                    <span className="text-giao-text-muted">
                      {locale === 'chs' ? '未穿戴（点击选择角色）' : 'Unequipped (Click to assign)'}
                    </span>
                  )}
                  <span className="text-xs text-giao-primary shrink-0 font-medium">
                    {locale === 'chs' ? '选择角色' : 'Assign'}
                  </span>
                </button>
                {draft.location && (
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, location: '' })}
                    className={secondaryBtn}
                  >
                    {locale === 'chs' ? '卸下' : 'Clear'}
                  </button>
                )}
              </div>
            </div>

            {/* Flags */}
            <div className="flex flex-wrap gap-3 pt-1 text-giao-text-secondary">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.lock}
                  onChange={(e) => setDraft({ ...draft, lock: e.target.checked })}
                />
                <span>{t.artifacts.lock}</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(draft.astralMark)}
                  onChange={(e) => setDraft({ ...draft, astralMark: e.target.checked })}
                />
                <span>{t.artifacts.astralMark}</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(draft.elixirCrafted)}
                  onChange={(e) => setDraft({ ...draft, elixirCrafted: e.target.checked })}
                />
                <span>{t.artifacts.elixirCrafted}</span>
              </label>
            </div>

            {/* Live CV & RV Summary */}
            <div className="px-3 py-2.5 rounded-xl bg-giao-input border border-giao-hairline-strong flex items-center justify-between gap-2 giao-num text-xs">
              <span className="text-giao-silver font-medium">
                CV {draftCV.toFixed(1)}
              </span>
              <span className="text-giao-primary font-medium" title={rvDefinitionTitle(locale)}>
                {hasRvCeiling(draftRV, draft.level, draft.rarity) ? t.artifacts.currentRV : 'RV'} {draftRV.currentRV.toFixed(0)}%
              </span>
              {hasRvCeiling(draftRV, draft.level, draft.rarity) ? (
                <span
                  className="text-giao-text-secondary"
                  title={rvCeilingTitle(remainingUpgrades(draft.level, draft.rarity), locale)}
                >
                  {t.artifacts.maxRV} {draftRV.maxRV.toFixed(0)}%
                </span>
              ) : (
                <span className="text-giao-text-muted">{locale === 'chs' ? '已满级' : 'Maxed'}</span>
              )}
            </div>

            {/* Actions */}
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => void handleSaveDraft()}
                className="amg-primary-btn flex-1 h-9 rounded-lg cursor-pointer"
              >
                {t.artifacts.save}
              </button>
              {editingId !== 'NEW' && (
                !confirmSingleDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmSingleDelete(true)}
                    aria-label={locale === 'chs' ? '删除圣遗物' : 'Delete artifact'}
                    className="px-3 h-9 rounded-lg bg-giao-negative/15 hover:bg-giao-negative/28 text-giao-negative border border-giao-negative/35 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        void deleteArtifacts([editingId])
                        setConfirmSingleDelete(false)
                        setEditingId(null)
                      }}
                      className="px-3 h-9 rounded-lg bg-giao-negative hover:bg-giao-negative-hover text-white font-medium transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {locale === 'chs' ? '确认删除' : 'Confirm'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmSingleDelete(false)}
                      className="px-2.5 h-9 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-giao-text-secondary transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {locale === 'chs' ? '取消' : 'Cancel'}
                    </button>
                  </div>
                )
              )}
            </div>
          </div>
        </aside>
      )}

      <ArtifactSetFilterModal
        open={setPickerOpen}
        locale={locale}
        gameNames={gameNames}
        artifacts={artifacts}
        selectedSets={setFilter}
        onChange={setSetFilter}
        onClose={() => setSetPickerOpen(false)}
      />

      <ArtifactSetFilterModal
        open={editorSetPickerOpen}
        locale={locale}
        gameNames={gameNames}
        artifacts={artifacts}
        mode="single"
        selectedSets={[]}
        onChange={() => {}}
        selectedSingle={draft.setKey}
        onSelectSingle={(sk) => {
          if (sk) setDraft({ ...draft, setKey: sk })
        }}
        title={locale === 'chs' ? '选择圣遗物套装（手动添加 / 编辑）' : 'Select Artifact Set'}
        onClose={() => setEditorSetPickerOpen(false)}
      />

      <CharacterPickerModal
        open={editorCharPickerOpen}
        title={locale === 'chs' ? '选择穿戴角色' : 'Assign Equipped Character'}
        locale={locale}
        gameNames={gameNames}
        selectedKey={(draft.location === 'Traveler' ? 'TravelerAnemo' : draft.location || '') as CharacterKey | ''}
        allowClear
        onSelect={(ck) => setDraft({ ...draft, location: charKeyToLocCharKey(ck) })}
        onClear={() => setDraft({ ...draft, location: '' })}
        onClose={() => setEditorCharPickerOpen(false)}
      />

      <DupArtifactsModal
        open={dupModalOpen}
        locale={locale}
        gameNames={gameNames}
        artifacts={artifacts}
        onDeleteIds={async (ids) => {
          await deleteArtifacts(ids)
          if (editingId && editingId !== 'NEW' && ids.includes(editingId)) {
            setEditingId(null)
          }
          setSelectedIds((prev) => {
            const next = new Set(prev)
            for (const id of ids) next.delete(id)
            return next
          })
        }}
        onClose={() => setDupModalOpen(false)}
      />
    </div>
  )
}
