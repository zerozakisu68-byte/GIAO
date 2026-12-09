import { formatPanelNumber } from '../../utils/formatPanelNumber'
import { ConditionalTypeGroups, conditionalTypeGroup } from './ConditionalTypeGroups'
import { DurinReactionSelector } from './DurinReactionSelector'
import { ScrollReactionSelector } from './ScrollReactionSelector'
import { isDurinReactionConditional } from '@giao/go-bridge'
import { equipmentSummary } from '../../utils/equipmentSummary'
import { clampWeaponAscension } from '../../utils/weaponLevel'
import React, { useMemo, useState } from 'react'
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Play,
  SlidersHorizontal,
  Sparkles,
  Square,
  Swords,
  TrendingUp,
  RotateCw,
} from 'lucide-react'
import {
  getConditionalTeamLockReason,
  getEffectiveRosterTalents,
  type ArtifactSetKey,
  type CharacterKey,
  type CondCatalogMap,
  type CustomBonusBuffs,
  type ElementKey,
  type GameNamesBundle,
  type ICachedArtifact,
  type LiveTeamSnapshotResponse,
  type LocalizedConditionalDef,
  type ReactionMode,
  type ReactionOptionInfo,
  type UiLocale,
  type WeaponKey,
} from '@giao/go-bridge'
import { PrecisionSelect } from '../common/PrecisionSelect'
import { RollingNumber } from '../common/RollingNumber'
import { SpotlightSurface } from '../common/SpotlightSurface'
import { ELEMENT_META } from '../pickers/CharacterPickerModal'
import { BonusStatsBar } from './BonusStatsBar'
import { BuffToggleCard } from './BuffToggleCard'
import { InfusionBadge } from './InfusionBadge'
import { elementDotStyle, elementWashStyle } from '../../utils/elementAccent'
import {
  getCharName,
  getSetName,
  getWeaponName,
  safeCharIcon,
  safeWeaponIcon,
} from '../../utils/gameDisplay'

export const CHAR_LEVEL_MILESTONES: Array<{ label: string; level: number; ascension: 0 | 1 | 2 | 3 | 4 | 5 | 6 }> = [
  { label: 'Lv. 100', level: 100, ascension: 6 },
  { label: 'Lv. 95', level: 95, ascension: 6 },
  { label: 'Lv. 90', level: 90, ascension: 6 },
  { label: 'Lv. 80/90', level: 80, ascension: 6 },
  { label: 'Lv. 80/80', level: 80, ascension: 5 },
  { label: 'Lv. 70/80', level: 70, ascension: 5 },
  { label: 'Lv. 70/70', level: 70, ascension: 4 },
  { label: 'Lv. 60/70', level: 60, ascension: 4 },
  { label: 'Lv. 60/60', level: 60, ascension: 3 },
  { label: 'Lv. 50/60', level: 50, ascension: 3 },
  { label: 'Lv. 50/50', level: 50, ascension: 2 },
  { label: 'Lv. 40/50', level: 40, ascension: 2 },
  { label: 'Lv. 40/40', level: 40, ascension: 1 },
  { label: 'Lv. 20/40', level: 20, ascension: 1 },
  { label: 'Lv. 20/20', level: 20, ascension: 0 },
  { label: 'Lv. 1/20', level: 1, ascension: 0 },
]

export const WEAPON_LEVEL_MILESTONES = CHAR_LEVEL_MILESTONES.filter((m) => m.level <= 90)

const ASC_CAP = [20, 40, 50, 60, 70, 80, 90] as const

export function formatCharLevelAsc(level: number, ascension: number): string {
  if (level >= 95) return `Lv.${level}`
  const cap = ASC_CAP[Math.max(0, Math.min(6, ascension))] ?? 90
  if (level === 90 && cap === 90) return 'Lv.90'
  return `Lv.${level}/${cap}`
}

const ELE_STAT_MAP: Record<ElementKey, { key: keyof LiveTeamSnapshotResponse['stats']; chs: string; en: string }> = {
  pyro: { key: 'pyro_dmg_', chs: '火元素伤害', en: 'Pyro DMG' },
  hydro: { key: 'hydro_dmg_', chs: '水元素伤害', en: 'Hydro DMG' },
  electro: { key: 'electro_dmg_', chs: '雷元素伤害', en: 'Electro DMG' },
  cryo: { key: 'cryo_dmg_', chs: '冰元素伤害', en: 'Cryo DMG' },
  anemo: { key: 'anemo_dmg_', chs: '风元素伤害', en: 'Anemo DMG' },
  geo: { key: 'geo_dmg_', chs: '岩元素伤害', en: 'Geo DMG' },
  dendro: { key: 'dendro_dmg_', chs: '草元素伤害', en: 'Dendro DMG' },
}

interface LiveStatsPanelProps {
  mode?: 'edit' | 'summary'
  showActions?: boolean
  locale: UiLocale
  gameNames: GameNamesBundle | null
  charKey: CharacterKey
  mainElement: ElementKey
  charLevel: number
  charAscension: 0 | 1 | 2 | 3 | 4 | 5 | 6
  constellation: number
  talentAuto: number
  talentSkill: number
  talentBurst: number
  onCharLevelChange: (level: number, ascension?: 0 | 1 | 2 | 3 | 4 | 5 | 6) => void
  onConstellationChange: (v: number) => void
  onTalentAutoChange: (v: number) => void
  onTalentSkillChange: (v: number) => void
  onTalentBurstChange: (v: number) => void
  weaponKey: WeaponKey
  weaponLevel: number
  weaponAscension?: number
  refinement: number
  onWeaponLevelChange: (v: number, ascension?: number) => void
  onRefinementChange: (v: number) => void
  onOpenCharPicker: () => void
  onOpenWeaponPicker: () => void
  rosterSlots: Array<{ slotIdx: 0 | 1 | 2 | 3; charKey: CharacterKey | null }>
  onFieldSlot: 0 | 1 | 2 | 3
  onFieldSlotChange: (slotIdx: 0 | 1 | 2 | 3) => void
  onViewEquipment?: () => void
  equippedArtifacts?: readonly ICachedArtifact[]
  equippedCount: number
  targetMode: 'single' | 'multi'
  targetLabel: string
  critMode: 'avg' | 'crit' | 'nonCrit'
  liveSnapshot: LiveTeamSnapshotResponse | null
  liveLoading: boolean
  running: boolean
  onRunOptimize: () => void
  onCancelOptimize: () => void
  onCompareInvestments?: () => void
  onCompareMainStats?: () => void
  onCompareWeapons?: () => void
  onCompareSetSwaps?: () => void
  onInspectStat?: (statKey: keyof LiveTeamSnapshotResponse['stats']) => void
  compareStats?: LiveTeamSnapshotResponse['stats'] | null
  reaction?: ReactionMode
  availableReactions?: ReactionOptionInfo[]
  onReactionChange?: (r: ReactionMode) => void
  activeInfusion?: ElementKey | 'physical'
  onOpenBuffModal?: () => void
  activeBuffCount?: number
  focusedSlot?: 0 | 1 | 2 | 3
  condCatalog?: CondCatalogMap | null
  activeMainSets?: ArtifactSetKey[]
  teamElements?: ElementKey[]
  condValues?: Record<string, number | string>
  onCondChange?: (key: string, val: number | string) => void
  customBuffs?: CustomBonusBuffs
  onCustomBuffsChange?: (next: CustomBonusBuffs) => void
  showSubstatPriority?: boolean
  onToggleSubstatPriority?: () => void
  /** Multi-Opt frame id → display label in the current UI language. */
  frameLabels?: ReadonlyMap<string, string>
  /** 098 summary rail: the optimization target block (replaces the old command strip summary). */
  targetSummary?: {
    title: string
    subtitle?: string
    chips: string[]
    editing: boolean
    onEdit: () => void
  }
  /** 098: current build ÷ selected result, drawn as the teal gauge under the current reading. */
  resultRatio?: number | null
  /** 098: once a result exists the run button becomes the secondary「重新计算」. */
  hasResult?: boolean
}

export function LiveStatsPanel({
  mode = 'edit',
  showActions = true,
  locale,
  gameNames,
  charKey,
  mainElement,
  charLevel,
  charAscension,
  constellation,
  talentAuto,
  talentSkill,
  talentBurst,
  onCharLevelChange,
  onConstellationChange,
  onTalentAutoChange,
  onTalentSkillChange,
  onTalentBurstChange,
  weaponKey,
  weaponLevel,
  weaponAscension,
  refinement,
  onWeaponLevelChange,
  onRefinementChange,
  onOpenCharPicker,
  onOpenWeaponPicker,
  rosterSlots,
  onFieldSlot,
  onFieldSlotChange,
  equippedCount,
  onViewEquipment,
  equippedArtifacts = [],
  targetMode,
  targetLabel,
  critMode,
  liveSnapshot,
  liveLoading,
  running,
  onRunOptimize,
  onCancelOptimize,
  onCompareSetSwaps,
  onCompareMainStats,
  onCompareWeapons,
  onCompareInvestments,
  onInspectStat,
  compareStats,
  reaction,
  availableReactions,
  onReactionChange,
  activeInfusion,
  onOpenBuffModal,
  focusedSlot = 0,
  condCatalog = null,
  activeMainSets = [],
  teamElements = [],
  condValues = {},
  onCondChange,
  customBuffs,
  onCustomBuffsChange,
  showSubstatPriority = true,
  onToggleSubstatPriority,
  frameLabels,
  targetSummary,
  resultRatio,
  hasResult = false,
}: LiveStatsPanelProps) {
  const [substatExpanded, setSubstatExpanded] = useState(false)
  const [selfBuffsExpanded, setSelfBuffsExpanded] = useState(true)

  const matrixToolBtn =
    'px-2 h-8 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 truncate'

  const selfBuffItems = useMemo<Array<{ def: LocalizedConditionalDef; badge?: string }>>(() => {
    if (!condCatalog) return []
    const items: Array<{ def: LocalizedConditionalDef; badge?: string }> = []
    for (const def of Object.values(condCatalog[charKey] ?? {})) {
      items.push({ def })
    }
    const wName = getWeaponName(gameNames, weaponKey, locale)
    for (const def of Object.values(condCatalog[weaponKey] ?? {})) {
      items.push({ def, badge: wName })
    }
    for (const sk of activeMainSets) {
      const sName = getSetName(gameNames, sk, locale)
      for (const def of Object.values(condCatalog[sk] ?? {})) {
        if (!def.name.startsWith('override')) items.push({ def, badge: sName })
      }
    }
    return items
  }, [condCatalog, charKey, weaponKey, activeMainSets, gameNames, locale])

  const activeSelfBuffCount = useMemo(() => {
    let cnt = 0
    for (const { def } of selfBuffItems) {
      const v = condValues[`slot${focusedSlot}:${def.sheet}:${def.name}`]
      if (v !== undefined && v !== 0 && v !== '' && v !== '0') cnt++
    }
    return cnt
  }, [selfBuffItems, condValues, focusedSlot])

  const getSelfCondLockReason = (def: LocalizedConditionalDef): string | undefined => {
    const teamLock = getConditionalTeamLockReason(def.sheet, def.name, teamElements, locale)
    if (teamLock) return teamLock
    if (def.minAscension !== undefined && charAscension < def.minAscension) {
      return locale === 'chs' ? `需突破 ${def.minAscension}` : `Req A${def.minAscension}`
    }
    if (def.minConstellation !== undefined && constellation < def.minConstellation) {
      return locale === 'chs' ? `需 ${def.minConstellation} 命` : `Req C${def.minConstellation}`
    }
    return undefined
  }

  const eleMeta = ELEMENT_META[mainElement]
  const eleDmgMeta = ELE_STAT_MAP[mainElement]
  const stats = liveSnapshot?.stats

  const uncappedCrPct = stats ? (stats.uncappedCritRate_ ?? stats.critRate_) * 100 : null
  const clampedCrPct = uncappedCrPct !== null ? Math.max(0, Math.min(100, uncappedCrPct)) : 0
  const crOvercap = uncappedCrPct !== null && uncappedCrPct > 100.05

  const statRows: Array<{
    statKey: keyof NonNullable<typeof stats>
    label: string
    value: string
    numVal: number
    isPct?: boolean
    accent?: boolean
  }> = stats
    ? [
        { statKey: 'hp', label: locale === 'chs' ? '生命值上限' : 'Max HP', value: Math.round(stats.hp).toLocaleString(), numVal: stats.hp },
        { statKey: 'atk', label: locale === 'chs' ? '攻击力' : 'ATK', value: formatPanelNumber(stats.atk, 1), numVal: stats.atk, accent: true },
        { statKey: 'def', label: locale === 'chs' ? '防御力' : 'DEF', value: formatPanelNumber(stats.def, 1), numVal: stats.def },
        {
          statKey: 'eleMas',
          label: locale === 'chs' ? '元素精通' : 'EM',
          value:
            Math.abs(stats.eleMas - Math.round(stats.eleMas)) >= 0.05
              ? stats.eleMas.toFixed(2)
              : Math.round(stats.eleMas).toLocaleString(),
          numVal: stats.eleMas,
        },
        {
          statKey: 'critRate_',
          label: locale === 'chs' ? '暴击率' : 'CRIT Rate',
          value: `${((stats.uncappedCritRate_ ?? stats.critRate_) * 100).toFixed(1)}%`,
          numVal: stats.uncappedCritRate_ ?? stats.critRate_,
          isPct: true,
          accent: true,
        },
        {
          statKey: 'critDMG_',
          label: locale === 'chs' ? '暴击伤害' : 'CRIT DMG',
          value: `${(stats.critDMG_ * 100).toFixed(1)}%`,
          numVal: stats.critDMG_,
          isPct: true,
          accent: true,
        },
        {
          statKey: 'enerRech_',
          label: locale === 'chs' ? '元素充能效率' : 'Energy Recharge',
          value: `${(stats.enerRech_ * 100).toFixed(1)}%`,
          numVal: stats.enerRech_,
          isPct: true,
        },
        {
          statKey: eleDmgMeta.key,
          label: eleDmgMeta[locale],
          value: `${((stats[eleDmgMeta.key] ?? 0) * 100).toFixed(1)}%`,
          numVal: stats[eleDmgMeta.key] ?? 0,
          isPct: true,
          accent: true,
        },
        ...(Object.entries(ELE_STAT_MAP) as Array<[ElementKey, { key: keyof typeof stats; chs: string; en: string }]>)
          .filter(([ele, meta]) => ele !== mainElement && (stats[meta.key] ?? 0) > 0.001)
          .map(([, meta]) => ({
            statKey: meta.key,
            label: meta[locale],
            value: `${((stats[meta.key] ?? 0) * 100).toFixed(1)}%`,
            numVal: stats[meta.key] ?? 0,
            isPct: true,
            accent: false,
          })),
        ...((stats.all_dmg_ ?? 0) > 0.0005
          ? [
              {
                statKey: 'all_dmg_' as const,
                label: locale === 'chs' ? '全伤害加成' : 'All DMG Bonus',
                value: `${((stats.all_dmg_ ?? 0) * 100).toFixed(1)}%`,
                numVal: stats.all_dmg_ ?? 0,
                isPct: true,
                accent: true,
              },
            ]
          : []),
        ...(stats.physical_dmg_ > 0.001
          ? [{ statKey: 'physical_dmg_' as const, label: locale === 'chs' ? '物理伤害' : 'Physical DMG', value: `${(stats.physical_dmg_ * 100).toFixed(1)}%`, numVal: stats.physical_dmg_, isPct: true }]
          : []),
        ...(stats.heal_ > 0.001
          ? [{ statKey: 'heal_' as const, label: locale === 'chs' ? '治疗加成' : 'Healing Bonus', value: `${(stats.heal_ * 100).toFixed(1)}%`, numVal: stats.heal_, isPct: true }]
          : []),
      ]
    : []

  const milestoneValue = `${charLevel}:${charAscension}`
  const clampedWepAsc = clampWeaponAscension(
    weaponLevel,
    weaponAscension,
    (gameNames?.weapons[weaponKey]?.rarity ?? 5) <= 2 ? 4 : 6,
  )

  return (
    <div className="live-stats-panel" data-mode={mode}>
      {/* Continuous Apple-Pro Inspector Rail: unified charcoal column separated only by 1px hairlines */}
      <div className="live-stats-rail">
        {mode === 'summary' && (
          <div
            style={elementWashStyle(mainElement)}
            className="live-character-summary studio-element-wash px-3.5 py-3 flex items-center gap-2.5"
          >
            <img
              src={safeCharIcon(charKey)}
              alt=""
              className="w-10 h-10 rounded-lg bg-giao-input border border-giao-hairline-strong shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-medium text-sm text-giao-text truncate">
                  {getCharName(gameNames, charKey, locale)}
                </span>
                <span className="inline-flex items-center gap-1 text-xs text-giao-text-secondary shrink-0">
                  <span
                    aria-hidden="true"
                    style={elementDotStyle(mainElement)}
                    className="w-1.5 h-1.5 rounded-full"
                  />
                  {eleMeta[locale]}
                </span>
              </div>
              <div className="text-xs giao-num text-giao-text-muted mt-0.5">
                {formatCharLevelAsc(charLevel, charAscension)} · C{constellation} · {equippedCount}/5
              </div>
            </div>
          </div>
        )}

        {mode === 'summary' && targetSummary && (
          <section className="live-target-summary" aria-label={locale === 'chs' ? '优化目标' : 'Optimization target'}>
            <div className="live-section-cap">
              <span>{locale === 'chs' ? '优化目标' : 'Target'}</span>
              <button
                type="button"
                onClick={targetSummary.onEdit}
                aria-expanded={targetSummary.editing}
                className="giao-teal-outline live-target-edit giao-press cursor-pointer"
              >
                {targetSummary.editing ? (locale === 'chs' ? '收起' : 'Done') : locale === 'chs' ? '修改' : 'Edit'}
              </button>
            </div>
            <div className="live-target-title">{targetSummary.title}</div>
            {targetSummary.subtitle && <div className="live-target-subtitle">{targetSummary.subtitle}</div>}
            {targetSummary.chips.length > 0 && (
              <div className="live-target-chips">
                {targetSummary.chips.map((chip) => (
                  <span key={chip}>{chip}</span>
                ))}
              </div>
            )}
          </section>
        )}
        {/* Full character/gear editor (exclusive to Step 1) */}
        {mode === 'edit' && (
          <div className="live-character-editor">
            {/* Character Header with Elemental Metallic Refraction */}
            <div
              style={elementWashStyle(mainElement)}
              className="studio-element-wash p-3.5 space-y-2.5"
            >
              <button
                type="button"
                onClick={onOpenCharPicker}
                className="w-full flex items-center gap-3 text-left group cursor-pointer"
              >
                <div className="relative shrink-0">
                  <img
                    src={safeCharIcon(charKey)}
                    alt={charKey}
                    className="w-11 h-11 rounded-xl object-cover bg-giao-input border border-giao-hairline-strong group-hover:border-giao-primary transition-colors"
                  />
                  <span
                    aria-hidden="true"
                    style={elementDotStyle(mainElement)}
                    className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border border-giao-panel"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[15px] font-medium text-giao-text truncate">
                      {getCharName(gameNames, charKey, locale)}
                    </span>
                    <span className="text-xs text-giao-text-secondary shrink-0">
                      {eleMeta[locale]}
                    </span>
                  </div>
                  <div className="text-xs text-giao-text-muted mt-0.5 flex items-center gap-1.5 giao-num">
                    <span>
                      {formatCharLevelAsc(charLevel, charAscension)} · C{constellation}
                    </span>
                    <span>·</span>
                    <span>
                      {locale === 'chs' ? `已穿 ${equippedCount}/5` : `${equippedCount}/5`}
                    </span>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-giao-text-muted group-hover:text-giao-primary shrink-0 transition-colors" />
              </button>

              {/* Machined Strip 1: Level/Asc + Constellation */}
              <div className="studio-inspector-strip">
                <PrecisionSelect
                  variant="cell"
                  wrapperClassName="flex-[3]"
                  aria-label={locale === 'chs' ? '角色等级突破档位' : 'Character Level Milestone'}
                  value={milestoneValue}
                  onChange={(e) => {
                    const [lvStr, ascStr] = e.target.value.split(':')
                    if (lvStr && ascStr) {
                      onCharLevelChange(Number(lvStr), Number(ascStr) as 0 | 1 | 2 | 3 | 4 | 5 | 6)
                    }
                  }}
                >
                  {!CHAR_LEVEL_MILESTONES.some((m) => `${m.level}:${m.ascension}` === milestoneValue) && (
                    <option value={milestoneValue}>{formatCharLevelAsc(charLevel, charAscension)}</option>
                  )}
                  {CHAR_LEVEL_MILESTONES.map((m) => (
                    <option key={m.label} value={`${m.level}:${m.ascension}`}>
                      {m.label}
                    </option>
                  ))}
                </PrecisionSelect>
                <PrecisionSelect
                  variant="cell"
                  wrapperClassName="flex-[2]"
                  aria-label={locale === 'chs' ? '角色命座' : 'Character Constellation'}
                  value={constellation}
                  onChange={(e) => onConstellationChange(Number(e.target.value))}
                >
                  {[0, 1, 2, 3, 4, 5, 6].map((c) => (
                    <option key={c} value={c}>
                      C{c}
                    </option>
                  ))}
                </PrecisionSelect>
              </div>

              {/* Machined Strip 2: Talents A / E / Q */}
              {(() => {
                const fallbackEff = getEffectiveRosterTalents(
                  charKey,
                  constellation,
                  { auto: talentAuto, skill: talentSkill, burst: talentBurst },
                  gameNames,
                )
                return (
                  <div className="studio-inspector-strip">
                    {(
                      [
                        ['auto', 'A', locale === 'chs' ? '普攻 A' : 'NA', talentAuto, liveSnapshot?.effectiveTalents?.auto ?? fallbackEff.auto, onTalentAutoChange],
                        ['skill', 'E', locale === 'chs' ? '战技 E' : 'Skill', talentSkill, liveSnapshot?.effectiveTalents?.skill ?? fallbackEff.skill, onTalentSkillChange],
                        ['burst', 'Q', locale === 'chs' ? '爆发 Q' : 'Burst', talentBurst, liveSnapshot?.effectiveTalents?.burst ?? fallbackEff.burst, onTalentBurstChange],
                      ] as const
                    ).map(([tKey, shortCode, label, baseVal, effVal, onChg]) => {
                      const bonus = Math.max(0, effVal - baseVal)
                      return (
                        <PrecisionSelect
                          key={tKey}
                          variant="cell"
                          accent={bonus > 0}
                          prefix={bonus > 0 ? <span className="text-giao-accent font-medium">{shortCode}</span> : shortCode}
                          wrapperClassName="flex-1"
                          aria-label={label}
                          title={
                            bonus > 0
                              ? locale === 'chs'
                                ? `基础 Lv.${baseVal} + 命座/队友加成 +${bonus} = 生效 Lv.${effVal}`
                                : `Base ${baseVal} + Bonus ${bonus} = Effective ${effVal}`
                              : label
                          }
                          value={baseVal}
                          onChange={(e) => onChg(Math.max(1, Math.min(10, Number(e.target.value) || 9)))}
                        >
                          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((lv) => (
                            <option key={lv} value={lv}>
                              {lv + bonus}
                            </option>
                          ))}
                        </PrecisionSelect>
                      )
                    })}
                  </div>
                )
              })()}

              {/* Quiet Inline Passive Unlock Indicators (no heavy pills) */}
              <div className="flex items-center gap-3.5 text-xs pt-0.5">
                <span
                  className={`inline-flex items-center gap-1.5 ${
                    charAscension >= 1 ? 'text-giao-text-secondary' : 'text-giao-text-muted'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`w-1.5 h-1.5 rounded-full ${
                      charAscension >= 1 ? 'bg-giao-positive' : 'bg-giao-hairline-strong'
                    }`}
                  />
                  {charAscension >= 1
                    ? locale === 'chs'
                      ? '固有天赋1 ✓'
                      : 'A1 Unlocked'
                    : locale === 'chs'
                      ? '固有天赋1 锁定 (需20破)'
                      : 'A1 Locked'}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 ${
                    charAscension >= 4 ? 'text-giao-text-secondary' : 'text-giao-text-muted'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`w-1.5 h-1.5 rounded-full ${
                      charAscension >= 4 ? 'bg-giao-positive' : 'bg-giao-hairline-strong'
                    }`}
                  />
                  {charAscension >= 4
                    ? locale === 'chs'
                      ? '固有天赋2 ✓'
                      : 'A4 Unlocked'
                    : locale === 'chs'
                      ? '固有天赋2 锁定 (需60破)'
                      : 'A4 Locked'}
                </span>
              </div>
            </div>

            {/* Weapon Strip, Artifact Equipment Link & On-Field Segmented Rail */}
            <div className="px-3.5 py-3 border-t border-giao-hairline space-y-2.5">
              {/* Unified Machined Weapon Strip */}
              <div className="studio-inspector-strip">
                <button
                  type="button"
                  onClick={onOpenWeaponPicker}
                  className="flex-1 min-w-0 px-2 py-1.5 flex items-center gap-1.5 text-left cursor-pointer hover:bg-giao-card-hover/60 transition-colors"
                >
                  <img
                    src={safeWeaponIcon(weaponKey)}
                    alt={weaponKey}
                    className="w-5 h-5 rounded object-cover bg-giao-panel border border-giao-hairline shrink-0"
                  />
                  <span className="text-xs font-medium text-giao-text truncate flex-1" title={getWeaponName(gameNames, weaponKey, locale)}>
                    {getWeaponName(gameNames, weaponKey, locale)}
                  </span>
                </button>
                <PrecisionSelect
                  variant="cell"
                  wrapperClassName="w-[68px] shrink-0"
                  value={`${weaponLevel}:${clampedWepAsc}`}
                  title={locale === 'chs' ? '武器等级' : 'Weapon Level'}
                  onChange={(e) =>
                    onWeaponLevelChange(Number(e.target.value.split(':')[0]), Number(e.target.value.split(':')[1]))
                  }
                >
                  {!WEAPON_LEVEL_MILESTONES.some(
                    (m) => m.level === weaponLevel && m.ascension === clampedWepAsc,
                  ) && (
                    <option value={`${weaponLevel}:${clampedWepAsc}`}>
                      Lv.{weaponLevel}
                    </option>
                  )}
                  {WEAPON_LEVEL_MILESTONES.filter(
                    (m) => (gameNames?.weapons[weaponKey]?.rarity ?? 5) > 2 || (m.ascension <= 4 && m.level <= 70),
                  ).map((m) => (
                    <option key={`${m.level}:${m.ascension}`} value={`${m.level}:${m.ascension}`}>
                      {m.label.replace('Lv. ', 'Lv.')}
                    </option>
                  ))}
                </PrecisionSelect>
                <PrecisionSelect
                  variant="cell"
                  wrapperClassName="w-[46px] shrink-0"
                  value={refinement}
                  title={locale === 'chs' ? '精炼阶数' : 'Refinement'}
                  onChange={(e) => onRefinementChange(Number(e.target.value))}
                >
                  {[1, 2, 3, 4, 5].map((r) => (
                    <option key={r} value={r}>
                      R{r}
                    </option>
                  ))}
                </PrecisionSelect>
              </div>

              {onViewEquipment && (
                <button
                  type="button"
                  onClick={onViewEquipment}
                  className="group w-full text-left px-2 py-1.5 -mx-2 rounded-lg hover:bg-giao-card-hover/70 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <span className="block text-xs font-medium text-giao-accent">
                      {locale === 'chs' ? '查看圣遗物' : 'View artifacts'}
                    </span>
                    <span className="block mt-0.5 text-xs text-giao-text-muted line-clamp-2">
                      {equipmentSummary(equippedArtifacts, gameNames, locale)}
                    </span>
                  </div>
                  <ChevronRight className="w-3.5 h-3.5 text-giao-text-muted group-hover:text-giao-accent shrink-0 transition-colors" />
                </button>
              )}

              {/* Recessed 4-Slot On-Field Character Strip */}
              <div className="space-y-1">
                <div className="text-[11px] font-medium text-giao-text-muted">
                  {locale === 'chs' ? '当前场上角色' : 'On-Field Character'}
                </div>
                <div className="studio-inspector-strip grid grid-cols-4">
                  {rosterSlots.map((slot) => {
                    const active = onFieldSlot === slot.slotIdx
                    return (
                      <button
                        key={slot.slotIdx}
                        type="button"
                        disabled={!slot.charKey}
                        onClick={() => onFieldSlotChange(slot.slotIdx)}
                        className={`px-1 h-7 text-xs truncate cursor-pointer transition-colors disabled:opacity-30 disabled:cursor-not-allowed ${
                          active
                            ? 'bg-giao-primary/16 text-giao-primary font-medium'
                            : 'text-giao-text-muted hover:text-giao-text hover:bg-giao-card-hover/55'
                        }`}
                      >
                        {slot.charKey ? getCharName(gameNames, slot.charKey, locale) : `#${slot.slotIdx + 1}`}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Recessed AMG Damage Telemetry Screen (MUST precede .live-final-stats in DOM) */}
        <SpotlightSurface
          tone="teal"
          className="live-damage-card space-y-2.5 overflow-hidden"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-giao-text-secondary min-w-0">
              <span className="truncate">
                {mode === 'summary' && targetSummary
                  ? locale === 'chs'
                    ? '当前配装'
                    : 'Current build'
                  : targetMode === 'multi'
                    ? locale === 'chs'
                      ? '实时多段循环总伤 (Multi-Opt)'
                      : 'Live Rotation Total (Multi-Opt)'
                    : targetLabel}
              </span>
            </div>
            {liveLoading && (
              <span role="status" className="giao-loading-hint text-xs text-giao-text-muted shrink-0">
                {locale === 'chs' ? '伤害更新中…' : 'Updating damage…'}
              </span>
            )}
          </div>

          <div className="live-damage-value flex items-baseline justify-between gap-2">
            <div className="text-[36px] font-medium giao-num tracking-tight text-giao-text">
              <RollingNumber
                value={liveSnapshot ? liveSnapshot.targetValue : null}
                fallback="—"
              />
            </div>
            {activeInfusion && activeInfusion !== 'physical' && (
              <InfusionBadge
                element={activeInfusion}
                locale={locale}
                label={
                  locale === 'chs'
                    ? `${ELEMENT_META[activeInfusion]?.chs ?? activeInfusion}附魔`
                    : `${ELEMENT_META[activeInfusion]?.en ?? activeInfusion}`
                }
                className="shrink-0"
              />
            )}
          </div>

          {/* 098: current ÷ selected result gauge (summary rail with a result) */}
          {mode === 'summary' && resultRatio != null && (
            <div
              className="live-result-gauge"
              role="img"
              aria-label={
                locale === 'chs'
                  ? `当前配装为选中方案的 ${(resultRatio * 100).toFixed(1)}%`
                  : `Current build is ${(resultRatio * 100).toFixed(1)}% of the selected result`
              }
            >
              <div className="giao-teal-bar" style={{ width: `${Math.max(0, Math.min(100, resultRatio * 100))}%` }} />
            </div>
          )}
          {/* Sleek 3px CRIT Rate Proportion Telemetry Micro-Bar */}
          {!(mode === 'summary' && resultRatio != null) && uncappedCrPct !== null && (
            <div
              className="space-y-1"
              title={
                locale === 'chs'
                  ? `暴击率比例条：${uncappedCrPct.toFixed(1)}%${crOvercap ? '（已溢出 100%）' : ''}`
                  : `CRIT Rate gauge: ${uncappedCrPct.toFixed(1)}%${crOvercap ? ' (Overcapped)' : ''}`
              }
            >
              <div className="h-[3px] w-full rounded-full bg-giao-panel overflow-hidden">
                <div
                  className={`h-full rounded-full ${crOvercap ? 'bg-giao-warning' : 'bg-giao-primary'}`}
                  style={{ width: `${clampedCrPct}%` }}
                />
              </div>
            </div>
          )}

          {/* Dynamic Reaction Quick-Toggle */}
          {mode === 'edit' && targetMode === 'single' && availableReactions && availableReactions.length > 1 && onReactionChange && (
            <div className="flex flex-wrap gap-1">
              {availableReactions.map((opt) => (
                <button
                  key={opt.mode}
                  type="button"
                  onClick={() => onReactionChange(opt.mode)}
                  className={`px-2 py-0.5 rounded-md border text-xs font-medium cursor-pointer transition-colors ${
                    reaction === opt.mode
                      ? 'amg-selected-chip'
                      : 'bg-giao-panel/80 border-giao-hairline text-giao-text-muted hover:text-giao-text hover:border-giao-hairline-strong'
                  }`}
                >
                  {opt.mode === 'none'
                    ? locale === 'chs'
                      ? '直伤'
                      : 'Direct'
                    : locale === 'chs'
                      ? opt.labelChs.split(' ')[0]
                      : opt.labelEn}
                </button>
              ))}
            </div>
          )}

          {liveSnapshot && (
            <div className="live-crit-values grid grid-cols-3 divide-x divide-giao-hairline border-t border-giao-hairline text-xs">
              <div
                data-active-crit={critMode === 'avg' ? 'true' : 'false'}
                className={`text-center ${
                  critMode === 'avg' ? 'text-giao-primary font-medium' : 'text-giao-text-muted'
                }`}
              >
                <div>{locale === 'chs' ? '期望' : 'Avg'}</div>
                <div className="giao-num font-medium text-xs text-giao-text mt-0.5">
                  {Math.round(liveSnapshot.targetAvg).toLocaleString()}
                </div>
              </div>
              <div
                data-active-crit={critMode === 'crit' ? 'true' : 'false'}
                className={`text-center ${
                  critMode === 'crit' ? 'text-giao-primary font-medium' : 'text-giao-text-muted'
                }`}
              >
                <div>{locale === 'chs' ? '暴击' : 'Crit'}</div>
                <div className="giao-num font-medium text-xs text-giao-text mt-0.5">
                  {Math.round(liveSnapshot.targetCrit).toLocaleString()}
                </div>
              </div>
              <div
                data-active-crit={critMode === 'nonCrit' ? 'true' : 'false'}
                className={`text-center ${
                  critMode === 'nonCrit' ? 'text-giao-primary font-medium' : 'text-giao-text-muted'
                }`}
              >
                <div>{locale === 'chs' ? '未暴击' : 'Non-Crit'}</div>
                <div className="giao-num font-medium text-xs text-giao-text mt-0.5">
                  {Math.round(liveSnapshot.targetNonCrit).toLocaleString()}
                </div>
              </div>
            </div>
          )}

          {targetMode === 'multi' && liveSnapshot && liveSnapshot.frameBreakdown.length > 0 && (
            <div className="pt-2 border-t border-giao-hairline space-y-1.5">
              {liveSnapshot.frameBreakdown.map((fb) => (
                <div key={fb.id} className="space-y-0.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-giao-text-secondary truncate">
                      {fb.multiplier}× {frameLabels?.get(fb.id) ?? fb.label}
                    </span>
                    <span className="giao-num text-giao-silver shrink-0">
                      {Math.round(fb.totalHit).toLocaleString()} ({fb.sharePercent.toFixed(0)}%)
                    </span>
                  </div>
                  <div className="h-1 rounded-full bg-giao-panel overflow-hidden">
                    <div
                      className="h-full bg-giao-primary/80 rounded-full"
                      style={{ width: `${Math.min(100, fb.sharePercent)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Primary Optimize Action CTA + Unified 2×2 Hairline Comparison Matrix */}
          {showActions && (
            <div className="live-panel-actions pt-1.5 space-y-2">
              {!running && hasResult ? (
                <button
                  type="button"
                  onClick={onRunOptimize}
                  title={locale === 'chs' ? `为 ${getCharName(gameNames, charKey, locale)} 重新计算（Ctrl+Enter）` : 'Recalculate (Ctrl+Enter)'}
                  className="giao-teal-outline live-rerun w-full h-9 rounded-lg text-[13px] flex items-center justify-center gap-2 giao-press cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  {locale === 'chs' ? '重新计算' : 'Recalculate'}
                  <kbd className="live-rerun-kbd">Ctrl Enter</kbd>
                </button>
              ) : !running ? (
                <button
                  type="button"
                  onClick={onRunOptimize}
                  className="amg-primary-btn w-full h-9 rounded-lg text-xs flex items-center justify-center gap-2 giao-press cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  {locale === 'chs'
                    ? `为 ${getCharName(gameNames, charKey, locale)} 优化圣遗物`
                    : `Optimize ${getCharName(gameNames, charKey, locale)}`}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onCancelOptimize}
                  className="w-full h-9 rounded-lg bg-giao-negative hover:bg-giao-negative/90 text-white font-medium text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  {locale === 'chs' ? '停止计算' : 'Cancel Optimization'}
                </button>
              )}
              {(onCompareInvestments || onCompareMainStats || onCompareWeapons || (onCompareSetSwaps && equippedCount > 0)) && (
                <div className="studio-hairline-matrix">
                  {onCompareInvestments && (
                    <button
                      type="button"
                      disabled={running}
                      onClick={onCompareInvestments}
                      title={locale === 'chs' ? '命座 / 金数收益' : 'Constellation & Budget Compare'}
                      className={`${matrixToolBtn} text-giao-text`}
                    >
                      <TrendingUp className="w-3 h-3 text-giao-primary shrink-0" />
                      <span className="truncate">{locale === 'chs' ? '命座 / 金数' : 'Investment'}</span>
                    </button>
                  )}
                  {onCompareMainStats && (
                    <button
                      type="button"
                      onClick={onCompareMainStats}
                      title={locale === 'chs' ? '主词条搭配对比 / 极限面板模拟' : 'Main stat combinations / Extreme panel'}
                      className={matrixToolBtn}
                    >
                      <SlidersHorizontal className="w-3 h-3 shrink-0" />
                      <span className="truncate">{locale === 'chs' ? '主词条·极限' : 'Main / Extreme'}</span>
                    </button>
                  )}
                  {onCompareWeapons && (
                    <button
                      type="button"
                      onClick={onCompareWeapons}
                      title={locale === 'chs' ? '武器对比' : 'Compare weapons'}
                      className={matrixToolBtn}
                    >
                      <Swords className="w-3 h-3 shrink-0" />
                      <span className="truncate">{locale === 'chs' ? '武器对比' : 'Weapons'}</span>
                    </button>
                  )}
                  {onCompareSetSwaps && equippedCount > 0 && (
                    <button
                      type="button"
                      onClick={onCompareSetSwaps}
                      title={locale === 'chs' ? '同词条换套对比（1:2 配平）' : 'Compare Set Swaps (1:2 Crit)'}
                      className={matrixToolBtn}
                    >
                      <ArrowLeftRight className="w-3 h-3 shrink-0" />
                      <span className="truncate">{locale === 'chs' ? '换套对比' : 'Set Swaps'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </SpotlightSurface>

        {/* Real-Time Final Character Stats Panel */}
        <div className="live-final-stats space-y-2">
          <div className="flex items-center justify-between">
            <div className="text-xs font-medium flex items-center gap-1.5 text-giao-text">
              <span>{locale === 'chs' ? '实时生效面板（含全部队伍 Buff）' : 'Live Final Stats (With Buffs)'}</span>
            </div>
          </div>
          {!liveSnapshot && (
            <p className="text-xs text-giao-text-muted leading-relaxed">
              {liveLoading
                ? locale === 'chs'
                  ? '正在计算实时生效面板…'
                  : 'Calculating live final stats…'
                : locale === 'chs'
                  ? '暂无实时面板快照；调整装备或点击上方「优化圣遗物」后显示。'
                  : 'No live stats snapshot yet. Equip artifacts or click Optimize above to compute.'}
            </p>
          )}
          <div className="live-stats-grid divide-y divide-giao-hairline text-xs">
            {statRows.map((row) => {
              const baseVal = compareStats
                ? row.statKey === 'critRate_'
                  ? compareStats.uncappedCritRate_ ?? compareStats.critRate_
                  : compareStats[row.statKey]
                : undefined
              const diff = baseVal !== undefined ? row.numVal - baseVal : 0
              const hasDiff = baseVal !== undefined && Math.abs(diff) >= (row.isPct ? 0.001 : 0.5)
              return (
                <div
                  key={row.label}
                  data-stat={row.statKey}
                  role={onInspectStat ? 'button' : undefined}
                  tabIndex={onInspectStat ? 0 : undefined}
                  onKeyDown={
                    onInspectStat
                      ? (e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            onInspectStat(row.statKey)
                          }
                        }
                      : undefined
                  }
                  onClick={() => onInspectStat?.(row.statKey)}
                  title={
                    onInspectStat
                      ? locale === 'chs'
                        ? '点击查看属性计算来源'
                        : 'Click to inspect stat formula'
                      : undefined
                  }
                  className={`live-stats-cell py-1.5 flex items-center justify-between gap-2 ${
                    onInspectStat ? 'cursor-pointer hover:bg-giao-card-hover/70 rounded px-1 -mx-1 transition-colors' : ''
                  }`}
                >
                  <span className="text-giao-text-muted">{row.label}</span>
                  <div className="flex items-center gap-1.5">
                    {hasDiff && (
                      <span
                        className={`text-xs giao-num font-medium ${
                          diff > 0 ? 'text-giao-positive' : 'text-giao-negative'
                        }`}
                      >
                        {diff > 0 ? '+' : ''}
                        {row.isPct ? `${(diff * 100).toFixed(1)}%` : Math.round(diff).toLocaleString()}
                      </span>
                    )}
                    <span
                      className={`giao-num font-medium ${
                        row.accent ? 'text-giao-text' : 'text-giao-text-secondary'
                      }`}
                    >
                      {row.value}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Integrated Main Character Self Buffs Module (Seamless inside Rail) */}
        {mode === 'edit' && (onCondChange || onOpenBuffModal) && (
          <div className="p-3.5 space-y-2 bg-giao-panel">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setSelfBuffsExpanded((v) => !v)}
                className="flex items-center gap-1.5 text-xs font-medium text-giao-text cursor-pointer min-w-0"
              >
                <Sparkles className="w-3.5 h-3.5 text-giao-silver shrink-0" />
                <span className="whitespace-nowrap">
                  {locale === 'chs' ? '自身 Buff' : 'Self Buffs'}
                </span>
                <span className="rounded-md bg-giao-primary/14 border border-giao-primary/35 px-1.5 py-0.5 text-[11px] leading-none giao-num font-medium text-giao-primary shrink-0">
                  {activeSelfBuffCount}/{selfBuffItems.length}
                </span>
                {selfBuffsExpanded ? (
                  <ChevronUp className="w-3.5 h-3.5 text-giao-text-muted shrink-0" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-giao-text-muted shrink-0" />
                )}
              </button>
              {onOpenBuffModal && (
                <button
                  type="button"
                  onClick={onOpenBuffModal}
                  aria-label={locale === 'chs' ? '打开完整天赋与 Buff 触发窗口' : 'Open full Talents & Buff Triggers'}
                  title={locale === 'chs' ? '打开完整天赋与 Buff 触发窗口' : 'Open full Talents & Buff Triggers'}
                  className="px-2 h-6 rounded-md border border-giao-hairline bg-giao-input hover:bg-giao-card-hover hover:border-giao-primary/50 text-xs font-medium text-giao-accent flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  <span>{locale === 'chs' ? '全部 Buff' : 'All Buffs'}</span>
                </button>
              )}
            </div>

            {selfBuffsExpanded && onCondChange && (
              selfBuffItems.length === 0 ? (
                <div className="text-xs text-giao-text-muted py-0.5">
                  {locale === 'chs'
                    ? '当前角色/武器/套装无可开关的自身条件 Buff。'
                    : 'No toggleable self buffs for current character/gear.'}
                </div>
              ) : (
                <div className="space-y-1.5 pr-0.5">
                  {activeMainSets.includes('ScrollOfTheHeroOfCinderCity') && (
                    <ScrollReactionSelector
                      locale={locale}
                      ownerElement={gameNames?.characters[charKey]?.element ?? ''}
                      getValue={(name) => condValues[`slot${focusedSlot}:ScrollOfTheHeroOfCinderCity:${name}`]}
                      onChange={(name, v) => onCondChange(`slot${focusedSlot}:ScrollOfTheHeroOfCinderCity:${name}`, v)}
                    />
                  )}
                  <ConditionalTypeGroups
                    defs={selfBuffItems.map((i) => i.def)}
                    getImpact={(name) => liveSnapshot?.buffImpacts[`slot${focusedSlot}:${charKey}:${name}`]}
                    locale={locale}
                    constellation={constellation}
                    ascension={charAscension}
                    getValue={(name) => condValues[`slot${focusedSlot}:${charKey}:${name}`]}
                    onChange={(name, v) => onCondChange(`slot${focusedSlot}:${charKey}:${name}`, v)}
                  />
                  {selfBuffItems.map(({ def, badge }) => {
                    if (def.sheet === 'ScrollOfTheHeroOfCinderCity') return null
                    if (conditionalTypeGroup(def)) return null
                    if (def.sheet === 'Durin' && isDurinReactionConditional(def.name)) {
                      return def.name === 'a1WhiteAnemo' ? (
                        <DurinReactionSelector
                          key="durin-reactions"
                          locale={locale}
                          constellation={constellation}
                          getValue={(name) => condValues[`slot${focusedSlot}:Durin:${name}`]}
                          onChange={(name, v) => onCondChange(`slot${focusedSlot}:Durin:${name}`, v)}
                        />
                      ) : null
                    }
                    const k = `slot${focusedSlot}:${def.sheet}:${def.name}`
                    return (
                      <BuffToggleCard
                        key={k}
                        def={def}
                        weaponRefinement={refinement}
                        value={condValues[k]}
                        onChange={(v) => onCondChange(k, v)}
                        impact={liveSnapshot?.buffImpacts?.[k]}
                        locale={locale}

                        compact
                        sourceBadge={badge}
                        lockedReason={getSelfCondLockReason(def)}
                      />
                    )
                  })}
                </div>
              )
            )}
          </div>
        )}

        {/* Substat Priority (+1 Avg 5* Roll Marginal Gain) */}
        <div className="live-substat-priority p-3.5 space-y-2 bg-giao-panel">
          <button
            type="button"
            onClick={() => onToggleSubstatPriority?.()}
            className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
          >
            <div className="text-xs font-medium flex items-center gap-1.5 text-giao-silver">
              <TrendingUp className="w-3.5 h-3.5 text-giao-primary shrink-0" />
              <span>{locale === 'chs' ? '词条优先度（+1 平均词条提升）' : 'Substat Priority (+1 Roll Gain)'}</span>
            </div>
            <span className="text-giao-text-muted">
              {showSubstatPriority ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </span>
          </button>

          {showSubstatPriority && liveSnapshot?.substatPriority && liveSnapshot.substatPriority.length > 0 && (
            <div className="space-y-1.5 pt-1">
              {(() => {
                const items = liveSnapshot.substatPriority
                const visible = substatExpanded ? items : items.slice(0, 6)
                const maxPct = Math.max(0.01, ...items.map((x) => x.targetDeltaPct))
                const SUBSTAT_LABEL: Record<string, { chs: string; en: string; pct: boolean }> = {
                  critRate_: { chs: '暴击率', en: 'CRIT Rate', pct: true },
                  critDMG_: { chs: '暴击伤害', en: 'CRIT DMG', pct: true },
                  atk_: { chs: '攻击力 %', en: 'ATK %', pct: true },
                  hp_: { chs: '生命值 %', en: 'HP %', pct: true },
                  def_: { chs: '防御力 %', en: 'DEF %', pct: true },
                  eleMas: { chs: '元素精通', en: 'EM', pct: false },
                  enerRech_: { chs: '元素充能 %', en: 'ER %', pct: true },
                  atk: { chs: '攻击力', en: 'Flat ATK', pct: false },
                  hp: { chs: '生命值', en: 'Flat HP', pct: false },
                  def: { chs: '防御力', en: 'Flat DEF', pct: false },
                }
                return (
                  <>
                    {visible.map((item, idx) => {
                      const meta = SUBSTAT_LABEL[item.stat] ?? { chs: item.stat, en: item.stat, pct: false }
                      const barW = Math.max(0, Math.min(100, (item.targetDeltaPct / maxPct) * 100))
                      const rollStr = meta.pct ? `+${item.rollValue.toFixed(1)}%` : `+${Math.round(item.rollValue)}`
                      return (
                        <div key={item.stat} className="space-y-0.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-giao-text-secondary truncate">
                              <span className="text-giao-text-muted giao-num mr-1">#{idx + 1}</span>
                              {meta[locale]} <span className="text-xs text-giao-text-muted giao-num">({rollStr})</span>
                            </span>
                            <span
                              className={`giao-num font-medium shrink-0 ${
                                item.targetDeltaPct >= 0.01 ? 'text-giao-positive' : 'text-giao-text-muted'
                              }`}
                            >
                              {item.targetDeltaPct >= 0.005 ? `+${item.targetDeltaPct.toFixed(2)}%` : '0.00%'}
                            </span>
                          </div>
                          <div className="h-1 rounded-full bg-giao-input overflow-hidden">
                            <div
                              className="h-full giao-teal-bar rounded-full"
                              style={{ width: `${barW}%` }}
                            />
                          </div>
                        </div>
                      )
                    })}
                    {items.length > 6 && (
                      <button
                        type="button"
                        onClick={() => setSubstatExpanded((v: boolean) => !v)}
                        className="w-full pt-1 text-center text-xs text-giao-text-muted hover:text-giao-accent cursor-pointer"
                      >
                        {substatExpanded
                          ? locale === 'chs'
                            ? '收起其余词条'
                            : 'Show Less'
                          : locale === 'chs'
                            ? `展开全部 ${items.length} 个词条`
                            : `Show All ${items.length}`}
                      </button>
                    )}
                  </>
                )
              })()}
            </div>
          )}
        </div>
      </div>

      {/* Custom Bonus Stats Bar (kept cleanly accessible below the unified rail in edit mode) */}
      {mode === 'edit' && onCustomBuffsChange && (
        <div className="mt-2.5">
          <BonusStatsBar
            locale={locale}

            customBuffs={customBuffs ?? {}}
            onChange={onCustomBuffsChange}
            compact
          />
        </div>
      )}
    </div>
  )
}
