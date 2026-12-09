import { TeamBuffFilter } from './TeamBuffFilter'
import { BuffConditionSection, groupCharacterBuffs } from './BuffConditionSection'
import { ConditionalTypeGroups, conditionalTypeGroup } from './ConditionalTypeGroups'
import { limitConditionalDef } from '@giao/go-bridge'
import { hasStellarFieldProvider, resolveStellarField } from '@giao/go-bridge'
import { DurinReactionSelector } from './DurinReactionSelector'
import { ScrollReactionSelector } from './ScrollReactionSelector'
import { isDurinReactionConditional } from '@giao/go-bridge'
import { equipmentSummary } from '../../utils/equipmentSummary'
import React, { useMemo, useState } from 'react'
import {
  ChevronDown,
  ChevronUp,
  Database,
  Eye,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Users,
  X,
} from 'lucide-react'
import {
  getConditionalTeamLockReason,
  getEffectiveRosterTalents,
  isMoonsignCharacter,
  charKeyToLocCharKey,
  isTeamInfusionConditional,
  type ArtifactSetKey,
  type BuffImpactPreview,
  type CharacterKey,
  type CondCatalogMap,
  type CustomBonusBuffs,
  type ElementKey,
  type GameNamesBundle,
  type LiveTeammateStats,
  type LocalizedConditionalDef,
  type TeammateStatOverrides,
  type UiLocale,
  type WeaponKey,
} from '@giao/go-bridge'
import { ELEMENT_META } from '../pickers/CharacterPickerModal'
import { ArtifactSetFilterModal } from '../pickers/ArtifactSetFilterModal'
import { PrecisionSelect } from '../common/PrecisionSelect'
import { SpotlightSurface } from '../common/SpotlightSurface'
import { elementDotStyle, elementWashStyle } from '../../utils/elementAccent'
import { useAppStore } from '../../stores/appStore'
import {
  getCharName,
  getSetName,
  getWeaponName,
  safeArtifactIcon,
  safeCharIcon,
  safeWeaponIcon,
} from '../../utils/gameDisplay'
import { BuffToggleCard } from './BuffToggleCard'
import { ElementCondGroupCard, groupElementConditionals } from './ElementCondGroupCard'
import { clampWeaponAscension } from '../../utils/weaponLevel'
import { CHAR_LEVEL_MILESTONES, formatCharLevelAsc, WEAPON_LEVEL_MILESTONES } from './LiveStatsPanel'

function getCondLockReason(
  def: LocalizedConditionalDef,
  member: { ascension: number; constellation: number },
  locale: UiLocale
): string | undefined {
  if (def.minAscension !== undefined && member.ascension < def.minAscension) {
    if (def.minAscension <= 1) {
      return locale === 'chs' ? '需突破1 (Lv.20/40+)' : 'Asc 1 (20/40+)'
    }
    return locale === 'chs' ? '需突破4 (Lv.60/70+)' : 'Asc 4 (60/70+)'
  }
  if (def.minConstellation !== undefined && member.constellation < def.minConstellation) {
    return locale === 'chs' ? `需 ${def.minConstellation} 命` : `Requires C${def.minConstellation}`
  }
  return undefined
}

export interface TeamMemberState {
  charKey: CharacterKey
  level: number
  ascension: 0 | 1 | 2 | 3 | 4 | 5 | 6
  constellation: number
  talentAuto: number
  talentSkill: number
  talentBurst: number
  weaponKey: WeaponKey
  weaponLevel: number
  weaponAscension?: number
  refinement: number
  set4: ArtifactSetKey | ''
  setMode?: 'equipped' | 'manual'
  useDbEquipment: boolean
  statOverrides?: TeammateStatOverrides
}

export const SUPPORT_SET4_5STAR: ArtifactSetKey[] = [
  'NoblesseOblige',
  'ViridescentVenerer',
  'TenacityOfTheMillelith',
  'ScrollOfTheHeroOfCinderCity',
  'DeepwoodMemories',
  'SilkenMoonsSerenade',
  'NightOfTheSkysUnveiling',
  'ArchaicPetra',
  'SongOfDaysPast',
  'MaidenBeloved',
]

export const SUPPORT_SET4_4STAR: ArtifactSetKey[] = [
  'Instructor',
  'TheExile',
]

function getCatalogConds(
  catalog: CondCatalogMap | null,
  sheet: string,
  options: boolean | { teamBuffOnly?: boolean; includeStatScaling?: boolean } = false
): LocalizedConditionalDef[] {
  if (!catalog || !sheet) return []
  const map = catalog[sheet]
  if (!map) return []
  const list = Object.values(map).filter(d=>!(d.kind==='art'&&d.name.startsWith('override')))
  const opts = typeof options === 'boolean' ? { teamBuffOnly: options } : options
  if (opts.teamBuffOnly) {
    return list.filter((c) => c.teamBuff || (opts.includeStatScaling && c.affectsTeammateStats))
  }
  return list
}

const PASSIVE_RESONANCE_INFO: Record<ElementKey, { chsTitle: string; enTitle: string; chsDesc: string; enDesc: string }> = {
  pyro: { chsTitle: '双火 · 热诚之火', enTitle: 'Fervent Flames', chsDesc: '全队攻击力 +25%（已自动生效）', enDesc: 'Team ATK +25% (Active)' },
  hydro: { chsTitle: '双水 · 愈疗之水', enTitle: 'Soothing Water', chsDesc: '全队生命值上限 +25%（已自动生效）', enDesc: 'Team Max HP +25% (Active)' },
  anemo: { chsTitle: '双风 · 迅捷之风', enTitle: 'Impetuous Winds', chsDesc: '体力消耗 -15%，移速 +10%，冷却 -5%', enDesc: 'Stamina -15%, SPD +10%, CD -5%' },
  electro: { chsTitle: '双雷 · 强能之雷', enTitle: 'High Voltage', chsDesc: '超导/超载/感电/激化产生雷微粒', enDesc: 'Electro reactions generate particles' },
  cryo: { chsTitle: '双冰 · 粉碎之冰', enTitle: 'Shattering Ice', chsDesc: '攻击冰附着/冻结敌人暴击率 +15%（见下方开关）', enDesc: 'CRIT Rate +15% vs Cryo/Frozen' },
  geo: { chsTitle: '双岩 · 坚定之岩', enTitle: 'Enduring Rock', chsDesc: '护盾强效 +15%，护盾庇护下增伤 +15%（见下方开关）', enDesc: 'Shield +15%, DMG +15% while shielded' },
  dendro: { chsTitle: '双草 · 蔓生之草', enTitle: 'Sprawling Greenery', chsDesc: '基础精通 +50（自动），触发反应最高再 +50（见下方开关）', enDesc: 'Base EM +50, +30/+20 on reactions' },
}

export interface TeammateDisplaySlot {
  slotIdx: 0 | 1 | 2 | 3
  displayNumber: 1 | 2 | 3
  member: TeamMemberState | null
  dbArtCount: number
  dbSet4?: ArtifactSetKey | ''
  liveStats?: LiveTeammateStats
}

interface TeamBuffStudioProps {
  locale: UiLocale
  gameNames: GameNamesBundle | null
  condCatalog: CondCatalogMap | null
  focusedSlot: 0 | 1 | 2 | 3
  focusedMember: TeamMemberState
  teamElements?: ElementKey[]
  activeMainSets: ArtifactSetKey[]
  teammateSlots: TeammateDisplaySlot[]
  condValues: Record<string, number | string>
  buffImpacts: Record<string, BuffImpactPreview>
  customBuffs: CustomBonusBuffs
  onCondChange: (condKey: string, val: number | string) => void
  onCustomBuffChange: (next: CustomBonusBuffs) => void
  onFocusSlot: (slotIdx: 0 | 1 | 2 | 3) => void
  onPickSlotChar: (slotIdx: 0 | 1 | 2 | 3) => void
  onRemoveSlot: (slotIdx: 0 | 1 | 2 | 3) => void
  onUpdateSlot: (slotIdx: 0 | 1 | 2 | 3, patch: Partial<TeamMemberState>) => void
  onPickSlotWeapon: (slotIdx: 0 | 1 | 2 | 3) => void
  onViewEquipment?: (slotIdx: 0 | 1 | 2 | 3) => void
  onSyncSlotFromDb: (slotIdx: 0 | 1 | 2 | 3) => void
  onFieldSlot?: 0 | 1 | 2 | 3
  onSetOnField?: (slotIdx: 0 | 1 | 2 | 3) => void
  onOpenBuffModal?: () => void
  activeBuffCount?: number
}

export function TeamBuffStudio({
  locale,
  gameNames,
  condCatalog: rawCondCatalog,
  focusedSlot,
  focusedMember,
  teamElements = [],
  activeMainSets,
  teammateSlots,
  condValues,
  buffImpacts,
  customBuffs,
  onCondChange,
  onCustomBuffChange,
  onFocusSlot,
  onPickSlotChar,
  onRemoveSlot,
  onUpdateSlot,
  onPickSlotWeapon,
  onSyncSlotFromDb,
  onViewEquipment,
  onFieldSlot,
  onSetOnField,
  onOpenBuffModal,
  activeBuffCount = 0,
}: TeamBuffStudioProps) {
  const condCatalog = useMemo(() => {
    if (!rawCondCatalog) return null
    const limited = { ...rawCondCatalog }
    for (const member of [focusedMember, ...teammateSlots.flatMap(s => s.member ? [s.member] : [])]) {
      const owner = { key: member.charKey, constellation: member.constellation, ascension: member.ascension }
      limited[member.charKey] = Object.fromEntries(Object.entries(rawCondCatalog[member.charKey] ?? {}).map(([k,def]) => [k,limitConditionalDef(def,owner)]))
    }
    return limited
  }, [rawCondCatalog, focusedMember, teammateSlots])
  const [expandedOverrides, setExpandedOverrides] = useState<Record<number, boolean>>({})
  const [teammateSetPickerSlot, setTeammateSetPickerSlot] = useState<0 | 1 | 2 | 3 | null>(null)
  const dbArtifacts = useAppStore((s) => s.artifacts)

  const cardBg = 'bg-giao-card border-giao-hairline'
  const inputBg =
    'bg-giao-input border-giao-hairline-strong text-giao-text outline-none focus:border-giao-primary'

  const charKey = focusedMember.charKey
  const weaponKey = focusedMember.weaponKey

  const partySize = 1 + teammateSlots.filter((s) => Boolean(s.member)).length
  const resonancePartyReady = partySize >= 4

  const activeResonances = useMemo(() => {
    if (!resonancePartyReady) return [] as ElementKey[]
    const counts: Partial<Record<ElementKey, number>> = {}
    const allChars = [
      charKey,
      ...teammateSlots
        .map((s) => s.member?.charKey)
        .filter((ck): ck is CharacterKey => Boolean(ck)),
    ]
    for (const ck of allChars) {
      const ele = gameNames?.characters[ck]?.element
      if (ele) counts[ele] = (counts[ele] ?? 0) + 1
    }
    return (Object.entries(counts) as Array<[ElementKey, number]>)
      .filter(([, count]) => count >= 2)
      .map(([ele]) => ele)
  }, [charKey, teammateSlots, gameNames, resonancePartyReady])

  const resonanceToggleDefs = useMemo(() => {
    if (!resonancePartyReady) return [] as Array<{ def: LocalizedConditionalDef; key: string }>
    const defs: Array<{ def: LocalizedConditionalDef; key: string }> = []
    if (activeResonances.includes('cryo')) {
      const d = condCatalog?.static?.enemyFrozen
      if (d) defs.push({ def: d, key: 'all:static:enemyFrozen' })
    }
    if (activeResonances.includes('geo')) {
      const d = condCatalog?.static?.hasShield
      if (d) defs.push({ def: d, key: 'all:static:hasShield' })
    }
    if (activeResonances.includes('dendro')) {
      const d1 = condCatalog?.reso?.nearbyDendro1
      const d2 = condCatalog?.reso?.nearbyDendro2
      if (d1) defs.push({ def: d1, key: 'all:reso:nearbyDendro1' })
      if (d2) defs.push({ def: d2, key: 'all:reso:nearbyDendro2' })
    }
    return defs
  }, [activeResonances, condCatalog, resonancePartyReady])

  const moonsignCount = useMemo(() => {
    let cnt = isMoonsignCharacter(charKey) ? 1 : 0
    for (const s of teammateSlots) {
      if (s.member && isMoonsignCharacter(s.member.charKey)) cnt += 1
    }
    return cnt
  }, [charKey, teammateSlots])

  const moonsignAscendantDef = condCatalog?.moonsign?.moonsignAfterSkillBurst

  const mainCharConds = useMemo(() => getCatalogConds(condCatalog, charKey, false), [condCatalog, charKey])
  const mainWepConds = useMemo(() => getCatalogConds(condCatalog, weaponKey, false), [condCatalog, weaponKey])
  const mainSetConds = useMemo(
    () =>
      activeMainSets.flatMap((setKey) =>
        getCatalogConds(condCatalog, setKey, false).map((def) => ({
          def,
          setName: getSetName(gameNames, setKey, locale),
        }))
      ),
    [condCatalog, activeMainSets, gameNames, locale]
  )

  const fieldMembers = [
    { key: charKey, ascension: focusedMember.ascension },
    ...teammateSlots.flatMap((s) => (s.member ? [{ key: s.member.charKey, ascension: s.member.ascension }] : [])),
  ]
  const showStellarField = hasStellarFieldProvider(fieldMembers)
  const stellarField = resolveStellarField(
    fieldMembers,
    ['polestarActive', 'polestarStacks'].map((name) => ({ src: 'all', sheet: 'reaction', name, value: condValues[`all:reaction:${name}`] ?? 0 }))
  )

  const hasCustomBuffs = Object.values(customBuffs).some((v) => v !== undefined && v !== 0)

  return (
    <div className="team-buff-studio space-y-4">
      {/* 1. Elemental Resonance Band (Slim borderless telemetry header) */}
      <div className="px-4 py-3 rounded-xl border border-giao-hairline bg-giao-panel/75 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-medium text-giao-text flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-giao-silver" />
            <span>{locale === 'chs' ? '队伍元素共鸣（按 4 人配队自动识别）' : 'Elemental Resonance (Auto-Detected)'}</span>
          </div>
          {!resonancePartyReady ? (
            <span className="text-xs text-giao-text-muted">
              {locale === 'chs'
                ? `共鸣需满 4 人队伍（当前 ${partySize}/4，开关已锁定）`
                : `Resonance needs a full party of 4 (now ${partySize}/4; toggles locked)`}
            </span>
          ) : activeResonances.length === 0 ? (
            <span className="text-xs text-giao-text-muted">
              {locale === 'chs'
                ? '当前队伍尚未触发同元素双人共鸣（添加同元素队友后自动生效）'
                : 'No dual-element resonance active yet'}
            </span>
          ) : null}
        </div>

        {!resonancePartyReady && (
          <div className="rounded-lg border border-giao-hairline bg-giao-input/70 px-3 py-2 text-xs text-giao-text-muted">
            {locale === 'chs'
              ? '未满四人时元素共鸣不生效；补齐队友后才会显示共鸣效果与相关条件开关。'
              : 'Elemental Resonance is inactive below 4 members. Fill the party to unlock resonance effects and their condition toggles.'}
          </div>
        )}

        {activeResonances.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-0.5">
            {activeResonances.map((ele) => {
              const info = PASSIVE_RESONANCE_INFO[ele]
              return (
                <div
                  key={ele}
                  className="inline-flex items-center gap-2 text-xs"
                >
                  <span
                    aria-hidden="true"
                    style={elementDotStyle(ele)}
                    className="w-2 h-2 rounded-full shrink-0"
                  />
                  <span className="font-medium text-giao-text">
                    {locale === 'chs' ? info.chsTitle : info.enTitle}
                  </span>
                  <span className="text-giao-text-secondary">
                    {locale === 'chs' ? info.chsDesc : info.enDesc}
                  </span>
                </div>
              )
            })}
          </div>
        )}

        {showStellarField && <section aria-label={locale === 'chs' ? '星辉领域' : 'Polestar Field'} className="rounded-lg border border-giao-hairline-strong bg-giao-silver/4 p-3 space-y-2">
          <div className="flex flex-wrap items-center gap-3 text-sm"><label><input type="checkbox" checked={stellarField.active} onChange={e => onCondChange('all:reaction:polestarActive',e.target.checked ? 1 : 0)} /> {locale === 'chs' ? '处于星辉领域' : 'Inside Polestar Field'}</label>
            <label className="inline-flex items-center gap-1.5 text-xs">{locale === 'chs' ? '领域层数' : 'Stacks'}<PrecisionSelect variant="well" wrapperClassName="w-16" aria-label={locale === 'chs' ? '星辉领域层数' : 'Polestar Field stacks'} disabled={!stellarField.active} value={stellarField.stacks} onChange={e => onCondChange('all:reaction:polestarStacks',Number(e.target.value))}>{Array.from({length:13},(_,n) => <option key={n} value={n}>{n}</option>)}</PrecisionSelect></label>
          </div>
          {stellarField.active && (
            <div className="text-sm text-giao-positive">
              {locale === 'chs'
                ? `当前生效（仅场上角色）：星超导倍率 +${(stellarField.multiplier * 100).toFixed(0)}% · 冰伤 +${(stellarField.elementalBonus * 100).toFixed(0)}% · 雷伤 +${(stellarField.elementalBonus * 100).toFixed(0)}%`
                : `Active character: Stellar-Conduct Mult +${(stellarField.multiplier * 100).toFixed(0)}% · Cryo DMG +${(stellarField.elementalBonus * 100).toFixed(0)}% · Electro DMG +${(stellarField.elementalBonus * 100).toFixed(0)}%`}
              {stellarField.bonusStacks > 0 && (
                <span className="ml-2 text-xs text-giao-text-muted">
                  {stellarField.effectiveStacks > stellarField.stacks
                    ? (locale === 'chs'
                        ? `（含安娜丝塔夏 A4 +1 → 有效 ${stellarField.effectiveStacks}/12 层）`
                        : ` (Anastasya A4 +1 → ${stellarField.effectiveStacks}/12 stacks)`)
                    : (locale === 'chs'
                        ? '（含安娜丝塔夏 A4 +1，已达 12 层上限）'
                        : ' (Anastasya A4 +1, capped at 12)')}
                </span>
              )}
            </div>
          )}
        </section>}

        {resonanceToggleDefs.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
            {resonanceToggleDefs.map(({ def, key }) => (
              <BuffToggleCard
                key={key}
                def={def}
                value={condValues[key]}
                onChange={(v) => onCondChange(key, v)}
                impact={buffImpacts[key]}
                locale={locale}

                compact
              />
            ))}
          </div>
        )}
      </div>

      {/* Teammate columns follow the actual workbench width. */}
      <div className="@container space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold flex items-center gap-2">
            <Users className="w-4 h-4 text-giao-silver" />
            <span>
              {locale === 'chs'
                ? `其余 3 名队友`
                : 'Other 3 Teammates (Click "Inspect / Optimize" to switch focus)'}
            </span>
          </div>
          <span className="text-xs text-giao-text-muted">
            {locale === 'chs'
              ? '点击「看面板/优化」切换优化对象 · 装备与角色库同步'
              : 'Strict teamBuff filtering · Lv.100 & DB sync supported'}
          </span>
        </div>

        <div className="grid grid-cols-1 @min-[560px]:grid-cols-2 @min-[820px]:grid-cols-3 gap-2.5">
          {teammateSlots.map(({ slotIdx, displayNumber, member: mate, dbArtCount, dbSet4, liveStats: liveMate }) => {
            if (!mate) {
              return (
                <button
                  key={slotIdx}
                  type="button"
                  onClick={() => onPickSlotChar(slotIdx)}
                  className="min-h-[180px] p-5 rounded-xl border border-dashed flex flex-col items-center justify-center gap-2 transition-colors cursor-pointer border-giao-hairline-strong hover:border-giao-primary/60 bg-giao-panel/40 text-giao-text-muted hover:text-giao-primary"
                >
                  <div className="w-10 h-10 rounded-xl bg-giao-card border border-giao-hairline-strong flex items-center justify-center">
                    <Plus className="w-5 h-5 text-giao-silver" />
                  </div>
                  <div className="text-xs font-semibold">
                    {locale === 'chs' ? `添加队友 ${displayNumber}` : `Add Teammate ${displayNumber}`}
                  </div>
                  <div className="text-xs opacity-75 text-center">
                    {locale === 'chs'
                      ? '例如班尼特、万叶、芙宁娜、哥伦比娅、伊涅芙、砂糖...'
                      : 'e.g. Bennett, Kazuha, Furina, Columbina, Ineffa...'}
                  </div>
                </button>
              )
            }

            const mateMeta = gameNames?.characters[mate.charKey]
            const eleMeta = ELEMENT_META[mateMeta?.element ?? 'anemo']
            const isOvOpen = Boolean(expandedOverrides[slotIdx])
            const hasOv = Boolean(
              mate.statOverrides && Object.values(mate.statOverrides).some((v) => v !== undefined)
            )

            const charTeamConds = getCatalogConds(condCatalog, mate.charKey, {
              teamBuffOnly: true,
              includeStatScaling: true,
            })
            const wepTeamConds = getCatalogConds(condCatalog, mate.weaponKey, {
              teamBuffOnly: true,
              includeStatScaling: true,
            })
            const summaryTalents = liveMate?.effectiveTalents ?? getEffectiveRosterTalents(mate.charKey, mate.constellation, { auto: mate.talentAuto, skill: mate.talentSkill, burst: mate.talentBurst }, gameNames)
            const effectiveSet4 = (mate.setMode === 'manual' ? mate.set4 : '') || (mate.useDbEquipment ? (dbSet4 ?? '') : '')
            const setTeamConds = effectiveSet4
              ? getCatalogConds(condCatalog, effectiveSet4, {
                  teamBuffOnly: true,
                  includeStatScaling: true,
                })
              : []

            return (
              <div
                key={slotIdx}
                className="team-member-card rounded-xl border border-giao-hairline bg-giao-panel flex flex-col"
              >
                <SpotlightSurface
                  tone="silver"
                  style={elementWashStyle(mateMeta?.element)}
                  className="team-member-identity studio-element-wash-top"
                >
                  <button
                    type="button"
                    onClick={() => onPickSlotChar(slotIdx)}
                    className="w-full flex items-center gap-2.5 min-w-0 text-left group cursor-pointer"
                  >
                    <div className="relative shrink-0">
                      <img
                        src={safeCharIcon(mate.charKey)}
                        alt={mate.charKey}
                        className="w-11 h-11 rounded-xl object-cover bg-giao-input border border-giao-hairline-strong group-hover:border-giao-primary transition-colors"
                      />
                      <span
                        aria-hidden="true"
                        style={elementDotStyle(mateMeta?.element)}
                        className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border border-giao-panel"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-sm font-medium text-giao-text truncate">
                          {getCharName(gameNames, mate.charKey, locale)}
                        </span>
                        <span className="text-xs text-giao-text-secondary shrink-0 whitespace-nowrap">
                          {eleMeta[locale]}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <span
                          className={`text-xs whitespace-nowrap ${
                            mate.useDbEquipment && dbArtCount > 0
                              ? 'text-giao-positive'
                              : 'text-giao-text-muted'
                          }`}
                        >
                          {mate.useDbEquipment && dbArtCount > 0
                            ? locale === 'chs'
                              ? `已联动库 (${dbArtCount}件)`
                              : `DB Synced (${dbArtCount})`
                            : locale === 'chs'
                              ? '快捷面板模板'
                              : 'Quick Template'}
                        </span>
                        <span className="team-member-level giao-num">Lv.{mate.level} · C{mate.constellation}</span>
                      </div>
                    </div>
                  </button>
                </SpotlightSurface>

                {/* Compressed Quiet Teammate Action Bar & Folded Config */}
                <div className="team-member-config border-b border-giao-hairline space-y-2">
                  <div className="flex flex-wrap items-center gap-1">
                    {onSetOnField && (
                      <button
                        type="button"
                        title={locale === 'chs' ? '将该队友设为当前场上角色' : 'Set as On-Field'}
                        onClick={() => onSetOnField(slotIdx)}
                        className={`px-2 h-7 rounded-md border text-xs font-medium cursor-pointer whitespace-nowrap transition-colors ${
                          onFieldSlot === slotIdx
                            ? 'bg-giao-positive/14 border-giao-positive/40 text-giao-positive'
                            : 'bg-transparent border-giao-hairline text-giao-text-muted hover:border-giao-positive/40 hover:text-giao-positive'
                        }`}
                      >
                        {onFieldSlot === slotIdx
                          ? locale === 'chs' ? '场上' : 'On-Field'
                          : locale === 'chs' ? '上场' : 'Field'}
                      </button>
                    )}
                    <button
                      type="button"
                      title={locale === 'chs' ? '切换查看此队友完整面板并为其优化圣遗物' : 'Inspect & optimize this teammate'}
                      onClick={() => onFocusSlot(slotIdx)}
                      className="px-2 h-7 rounded-md bg-transparent hover:bg-giao-card-hover border border-giao-hairline text-giao-text-secondary hover:text-giao-text text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5 text-giao-text-muted shrink-0" />
                      <span>{locale === 'chs' ? '看面板/优化' : 'Optimize'}</span>
                    </button>
                    <button
                      type="button"
                      title={locale === 'chs' ? '从本地 GOOD 库重新同步该队友' : 'Resync from DB'}
                      onClick={() => onSyncSlotFromDb(slotIdx)}
                      className="w-7 h-7 rounded-md bg-transparent hover:bg-giao-card-hover text-giao-text-muted hover:text-giao-positive inline-flex items-center justify-center cursor-pointer ml-auto transition-colors"
                    >
                      <Database className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title={locale === 'chs' ? '移除队友' : 'Remove'}
                      onClick={() => onRemoveSlot(slotIdx)}
                      className="w-7 h-7 rounded-md bg-transparent hover:bg-giao-negative/16 text-giao-text-muted hover:text-giao-negative inline-flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <details key={`${slotIdx}:${mate.charKey}`} data-teammate-config className="team-member-details group/config">
                    <summary className="flex items-center justify-between gap-2 cursor-pointer list-none rounded-lg py-1 text-xs text-giao-text-secondary hover:text-giao-text">
                      <span className="min-w-0 space-y-1">
                        <span className="team-member-talents block giao-num">A/E/Q {summaryTalents.auto}/{summaryTalents.skill}/{summaryTalents.burst}</span>
                        <span className="block truncate" title={`${getWeaponName(gameNames, mate.weaponKey, locale)} · ${effectiveSet4 ? getSetName(gameNames, effectiveSet4, locale) : (locale === 'chs' ? '按当前装备' : 'Current gear')}`}>{getWeaponName(gameNames, mate.weaponKey, locale)} · Lv.{mate.weaponLevel} · R{mate.refinement}{effectiveSet4 ? ` · 4×${getSetName(gameNames, effectiveSet4, locale)}` : ''}</span>
                      </span>
                      <span className="shrink-0 text-xs text-giao-accent">{locale === 'chs' ? '调整角色配置' : 'Adjust character'}</span>
                    </summary>
                    <div className="space-y-2 pt-2.5 mt-1 border-t border-giao-hairline">
                      {/* Machined Level/Asc + Constellation Strip */}
                      <div className="studio-inspector-strip">
                        <PrecisionSelect
                          variant="cell"
                          wrapperClassName="flex-[3]"
                          aria-label={locale === 'chs' ? '等级/突破' : 'Level'}
                          value={`${mate.level}:${mate.ascension}`}
                          onChange={(e) => {
                            const [lvStr, ascStr] = e.target.value.split(':')
                            if (lvStr && ascStr) {
                              onUpdateSlot(slotIdx, {
                                level: Number(lvStr),
                                ascension: Number(ascStr) as 0 | 1 | 2 | 3 | 4 | 5 | 6,
                              })
                            }
                          }}
                        >
                          {!CHAR_LEVEL_MILESTONES.some(
                            (m) => m.level === mate.level && m.ascension === mate.ascension
                          ) && (
                            <option value={`${mate.level}:${mate.ascension}`}>
                              {formatCharLevelAsc(mate.level, mate.ascension)}
                            </option>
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
                          aria-label={locale === 'chs' ? '命座' : 'Const'}
                          value={mate.constellation}
                          onChange={(e) =>
                            onUpdateSlot(slotIdx, { constellation: Number(e.target.value) })
                          }
                        >
                          {[0, 1, 2, 3, 4, 5, 6].map((c) => (
                            <option key={c} value={c}>C{c}</option>
                          ))}
                        </PrecisionSelect>
                      </div>

                      {/* Machined Talents A / E / Q Strip */}
                      <div className="studio-inspector-strip">
                        {(() => {
                          const fallbackEff = getEffectiveRosterTalents(
                            mate.charKey,
                            mate.constellation,
                            { auto: mate.talentAuto, skill: mate.talentSkill, burst: mate.talentBurst },
                            gameNames
                          )
                          return (
                          [
                            [
                              'A',
                              mate.talentAuto,
                              liveMate?.effectiveTalents?.auto ?? fallbackEff.auto,
                              (v: number) => onUpdateSlot(slotIdx, { talentAuto: v }),
                            ],
                            [
                              'E',
                              mate.talentSkill,
                              liveMate?.effectiveTalents?.skill ?? fallbackEff.skill,
                              (v: number) => onUpdateSlot(slotIdx, { talentSkill: v }),
                            ],
                            [
                              'Q',
                              mate.talentBurst,
                              liveMate?.effectiveTalents?.burst ?? fallbackEff.burst,
                              (v: number) => onUpdateSlot(slotIdx, { talentBurst: v }),
                            ],
                          ] as const
                          )
                        })().map(([tLabel, baseVal, effVal, onChg]) => {
                          const bonus = Math.max(0, effVal - baseVal)
                          return (
                            <PrecisionSelect
                              key={tLabel}
                              variant="cell"
                              accent={bonus > 0}
                              prefix={bonus > 0 ? <span className="text-giao-accent font-medium">{tLabel}</span> : tLabel}
                              wrapperClassName="flex-1"
                              aria-label={`${getCharName(gameNames, mate.charKey, locale)} ${tLabel}`}
                              title={
                                bonus > 0
                                  ? locale === 'chs'
                                    ? `基础 Lv.${baseVal} + 命座/队友加成 +${bonus} = 生效 Lv.${effVal}`
                                    : `Base ${baseVal} + Bonus ${bonus} = Effective ${effVal}`
                                  : undefined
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

                      {/* Machined Teammate Weapon Strip */}
                      <div className="space-y-1.5">
                        <div className="studio-inspector-strip">
                          <button
                            type="button"
                            onClick={() => onPickSlotWeapon(slotIdx)}
                            className="flex-1 min-w-0 px-2 py-1 flex items-center gap-1.5 text-left text-xs cursor-pointer hover:bg-giao-card-hover/60 transition-colors"
                          >
                            <img
                              src={safeWeaponIcon(mate.weaponKey)}
                              alt={mate.weaponKey}
                              className="w-5 h-5 rounded object-cover bg-giao-panel shrink-0"
                            />
                            <span className="truncate font-medium text-giao-text">
                              {getWeaponName(gameNames, mate.weaponKey, locale)}
                            </span>
                          </button>
                          <PrecisionSelect
                            variant="cell"
                            wrapperClassName="w-[66px] shrink-0"
                            value={`${mate.weaponLevel}:${clampWeaponAscension(mate.weaponLevel,mate.weaponAscension,(gameNames?.weapons[mate.weaponKey]?.rarity??5)<=2?4:6)}`}
                            onChange={(e) =>
                              onUpdateSlot(slotIdx, { weaponLevel: Number(e.target.value.split(':')[0]), weaponAscension: Number(e.target.value.split(':')[1]) })
                            }
                            title={locale === 'chs' ? '队友武器等级' : 'Teammate weapon level'}
                          >
                            {!WEAPON_LEVEL_MILESTONES.some((m) => m.level === mate.weaponLevel && m.ascension === clampWeaponAscension(mate.weaponLevel,mate.weaponAscension,(gameNames?.weapons[mate.weaponKey]?.rarity??5)<=2?4:6)) && (
                              <option value={`${mate.weaponLevel}:${clampWeaponAscension(mate.weaponLevel,mate.weaponAscension,(gameNames?.weapons[mate.weaponKey]?.rarity??5)<=2?4:6)}`}>Lv.{mate.weaponLevel}</option>
                            )}
                            {WEAPON_LEVEL_MILESTONES.filter(m=>(gameNames?.weapons[mate.weaponKey]?.rarity??5)>2||m.ascension<=4&&m.level<=70).map((m) => (
                              <option key={`${m.level}:${m.ascension}`} value={`${m.level}:${m.ascension}`}>
                                {m.label.replace('Lv. ', 'Lv.')}
                              </option>
                            ))}
                          </PrecisionSelect>
                          <PrecisionSelect
                            variant="cell"
                            wrapperClassName="w-[46px] shrink-0"
                            value={mate.refinement}
                            onChange={(e) =>
                              onUpdateSlot(slotIdx, { refinement: Number(e.target.value) })
                            }
                          >
                            {[1, 2, 3, 4, 5].map((r) => (
                              <option key={r} value={r}>R{r}</option>
                            ))}
                          </PrecisionSelect>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setTeammateSetPickerSlot(slotIdx)}
                            className={`flex-1 min-w-0 px-2 py-1.5 rounded-lg border text-xs flex items-center gap-1.5 text-left cursor-pointer hover:border-giao-primary/60 transition-colors ${inputBg}`}
                          >
                            {mate.setMode === 'manual' && mate.set4 ? (
                              <>
                                <img
                                  src={safeArtifactIcon(mate.set4, 'flower')}
                                  alt={mate.set4}
                                  className="w-4 h-4 rounded object-contain bg-giao-canvas shrink-0"
                                />
                                <span className="truncate font-medium text-giao-positive">
                                  {locale === 'chs' ? '手动模拟：' : 'Simulated: '}4× {getSetName(gameNames, mate.set4, locale)}
                                </span>
                              </>
                            ) : (
                              <span className="truncate text-giao-text-muted">
                                {equipmentSummary(dbArtifacts.filter(a=>a.location===charKeyToLocCharKey(mate.charKey)),gameNames,locale)}
                              </span>
                            )}
                          </button>
                          {mate.setMode === 'manual' && mate.set4 && (
                            <button
                              type="button"
                              onClick={() => onUpdateSlot(slotIdx, { set4: '', setMode: 'equipped', useDbEquipment: true })}
                              title={locale === 'chs' ? '恢复默认（读库内圣遗物）' : 'Reset to DB'}
                              className="p-1.5 rounded-lg border border-giao-hairline bg-giao-panel hover:bg-giao-input text-giao-text-muted hover:text-giao-text cursor-pointer shrink-0"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </details>

                  {onViewEquipment && (
                    <button
                      type="button"
                      onClick={() => onViewEquipment(slotIdx)}
                      className="w-full rounded-md py-1.5 px-2 -mx-2 text-left text-xs text-giao-accent hover:bg-giao-card-hover/70 transition-colors cursor-pointer"
                    >
                      {locale === 'chs' ? '查看圣遗物' : 'View artifacts'}
                    </button>
                  )}
                </div>

                {/* Quiet Teammate Stat Override Bar */}
                <div className="px-3.5 py-2 border-b border-giao-hairline bg-giao-canvas/30 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-giao-text-muted">
                      {hasOv
                        ? locale === 'chs'
                          ? '已自定义覆盖队友属性'
                          : 'Custom stat overrides active'
                        : locale === 'chs'
                          ? '按当前装备自动计算'
                          : 'Auto-calculated from gear'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedOverrides((prev) => ({ ...prev, [slotIdx]: !prev[slotIdx] }))
                      }
                      className={`px-1.5 py-0.5 rounded text-xs font-medium flex items-center gap-0.5 shrink-0 cursor-pointer transition-colors ${
                        hasOv
                          ? 'amg-selected-chip border'
                          : 'text-giao-text-muted hover:text-giao-text hover:bg-giao-card-hover'
                      }`}
                    >
                      {locale === 'chs' ? '微调面板' : 'Tune'}
                      {isOvOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    </button>
                  </div>

                  {isOvOpen && (
                    <div className="pt-1 space-y-1.5">
                      <div className="grid grid-cols-3 gap-1.5 text-xs">
                        {(
                          [
                            ['baseAtk', locale === 'chs' ? '基础攻击' : 'Base ATK', liveMate ? Math.round(liveMate.baseAtk) : ''],
                            ['eleMas', locale === 'chs' ? '元素精通' : 'EM', liveMate ? Math.round(liveMate.eleMas) : ''],
                            ['hp', locale === 'chs' ? '生命上限' : 'Max HP', liveMate ? Math.round(liveMate.hp) : ''],
                            ['atk', locale === 'chs' ? '总攻击力' : 'Total ATK', liveMate ? Math.round(liveMate.atk) : ''],
                            ['def', locale === 'chs' ? '防御力' : 'DEF', liveMate ? Math.round(liveMate.def) : ''],
                            ['enerRech_', locale === 'chs' ? '充能 %' : 'ER %', liveMate ? Math.round(liveMate.enerRech_ * 100) : ''],
                          ] as const
                        ).map(([k, lbl, ph]) => (
                          <label key={k} className="space-y-0.5">
                            <span className="text-giao-text-muted">{lbl}</span>
                            <input
                              type="number"
                              placeholder={String(ph)}
                              value={mate.statOverrides?.[k] ?? ''}
                              onChange={(e) => {
                                const raw = e.target.value.trim()
                                const nextOv: TeammateStatOverrides = { ...(mate.statOverrides ?? {}) }
                                if (raw === '') {
                                  delete nextOv[k]
                                } else {
                                  const num = Number(raw)
                                  if (Number.isFinite(num)) nextOv[k] = num
                                }
                                onUpdateSlot(slotIdx, { statOverrides: nextOv })
                              }}
                              className={`w-full px-1.5 py-1 rounded border giao-num ${inputBg}`}
                            />
                          </label>
                        ))}
                      </div>
                      {hasOv && (
                        <button
                          type="button"
                          onClick={() => onUpdateSlot(slotIdx, { statOverrides: undefined })}
                          className="text-xs text-giao-accent hover:text-giao-primary flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          {locale === 'chs' ? '清除覆盖，恢复默认计算值' : 'Reset overrides'}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Teammate STRICT teamBuff Toggles (keyed by stable slotIdx! Auto-gated by ascension/constellation) */}
                <TeamBuffFilter identityKey={`${slotIdx}:${mate.charKey}:${mate.weaponKey}:${effectiveSet4}`} locale={locale}>
                  {charTeamConds.length === 0 &&
                  wepTeamConds.length === 0 &&
                  setTeamConds.length === 0 &&
                  !(moonsignCount >= 2 && !isMoonsignCharacter(mate.charKey) && moonsignAscendantDef) ? (
                    <div className="p-3 rounded-xl bg-giao-panel/40 border border-giao-hairline/70 text-xs text-giao-text-muted leading-relaxed">
                      {locale === 'chs'
                        ? '该队友当前无需要手动勾选的团队 Buff（元素共鸣或常驻被动已自动生效；为其选择宗室/风套/千岩/绘卷 4 件套或讨龙/终末等辅助武器后将在此显示）。'
                        : 'No toggleable team buffs for this teammate (resonances/passives apply automatically; equip a support 4pc set or weapon to show more).'}
                    </div>
                  ) : (
                    <>
                      {groupCharacterBuffs(charTeamConds, locale).map(group => <BuffConditionSection key={group.key} title={group.title}>
                      <ConditionalTypeGroups defs={group.defs} getImpact={name=>buffImpacts[`slot${slotIdx}:${mate.charKey}:${name}`]} locale={locale} constellation={mate.constellation} ascension={mate.ascension} getValue={name=>condValues[`slot${slotIdx}:${mate.charKey}:${name}`]} onChange={(name,v)=>onCondChange(`slot${slotIdx}:${mate.charKey}:${name}`,v)}/>
                      {group.defs.filter(d=>!conditionalTypeGroup(d)).map((def) => {
                        if(def.sheet==='Durin'&&isDurinReactionConditional(def.name))return def.name==='a1WhiteAnemo'?<DurinReactionSelector key="durin-reactions" locale={locale} constellation={mate.constellation} getValue={name=>condValues[`slot${slotIdx}:Durin:${name}`]} onChange={(name,v)=>onCondChange(`slot${slotIdx}:Durin:${name}`,v)}/>:null
                        const k = `slot${slotIdx}:${def.sheet}:${def.name}`
                        return (
                          <BuffToggleCard
                            key={k}
                            def={def}
                            weaponRefinement={mate.refinement}
                            value={condValues[k]}
                            onChange={(v) => onCondChange(k, v)}
                            impact={buffImpacts[k]}
                            locale={locale}

                            compact
                            sourceBadge={
                              isTeamInfusionConditional(def.sheet, def.name)
                                ? locale === 'chs'
                                  ? '附魔 · 解锁反应'
                                  : 'Infusion'
                                : !def.teamBuff && def.affectsTeammateStats
                                  ? locale === 'chs'
                                    ? '自身转化面板'
                                    : 'Stat Scaling'
                                  : undefined
                            }
                            lockedReason={
                              getConditionalTeamLockReason(def.sheet, def.name, teamElements, locale) ??
                              getCondLockReason(def, mate, locale)
                            }
                          />
                        )
                      })}
                      </BuffConditionSection>)}
                      {moonsignCount >= 2 && !isMoonsignCharacter(mate.charKey) && moonsignAscendantDef && (
                        <BuffToggleCard
                          key={`slot${slotIdx}:moonsign:moonsignAfterSkillBurst`}
                          def={moonsignAscendantDef}
                          value={condValues[`slot${slotIdx}:moonsign:moonsignAfterSkillBurst`]}
                          onChange={(v) =>
                            onCondChange(`slot${slotIdx}:moonsign:moonsignAfterSkillBurst`, v)
                          }
                          impact={buffImpacts[`slot${slotIdx}:moonsign:moonsignAfterSkillBurst`]}
                          locale={locale}

                          compact
                          sourceBadge={locale === 'chs' ? '满辉' : 'Moonsign'}
                        />
                      )}
                      {wepTeamConds.length > 0 && <BuffConditionSection title={locale === 'chs' ? '武器' : 'Weapon'}>
                      {wepTeamConds.map((def) => {
                        const k = `slot${slotIdx}:${def.sheet}:${def.name}`
                        const wName = getWeaponName(gameNames, mate.weaponKey, locale)
                        return (
                          <BuffToggleCard
                            key={k}
                            def={def}
                            weaponRefinement={mate.refinement}
                            value={condValues[k]}
                            onChange={(v) => onCondChange(k, v)}
                            impact={buffImpacts[k]}
                            locale={locale}

                            compact
                            sourceBadge={
                              !def.teamBuff && def.affectsTeammateStats
                                ? locale === 'chs'
                                  ? `${wName} · 转化面板`
                                  : `${wName} · Stat`
                                : wName
                            }
                          />
                        )
                      })}
                      </BuffConditionSection>}
                      {(() => {
                        const sName = effectiveSet4 ? getSetName(gameNames, effectiveSet4, locale) : undefined
                        const { groups, ungrouped } = groupElementConditionals(setTeamConds.filter(d=>d.sheet!=='ScrollOfTheHeroOfCinderCity'))
                        return setTeamConds.length > 0 ? (
                          <BuffConditionSection title={locale === 'chs' ? '圣遗物' : 'Artifacts'}>
                            {effectiveSet4==='ScrollOfTheHeroOfCinderCity'&&<ScrollReactionSelector locale={locale} ownerElement={mateMeta?.element??''} getValue={name=>condValues[`slot${slotIdx}:ScrollOfTheHeroOfCinderCity:${name}`]} onChange={(name,v)=>onCondChange(`slot${slotIdx}:ScrollOfTheHeroOfCinderCity:${name}`,v)}/>}
                            {groups.map((grp) => (
                              <ElementCondGroupCard
                                key={`slot${slotIdx}:${grp.id}`}
                                group={grp}
                                locale={locale}

                                sourceBadge={sName}
                                getValue={(sheet, name) => condValues[`slot${slotIdx}:${sheet}:${name}`]}
                                onChange={(sheet, name, val) => onCondChange(`slot${slotIdx}:${sheet}:${name}`, val ?? 0)}
                              />
                            ))}
                            {ungrouped.map((def) => {
                              const k = `slot${slotIdx}:${def.sheet}:${def.name}`
                              return (
                                <BuffToggleCard
                                  key={k}
                                  def={def}
                            weaponRefinement={mate.refinement}
                                  value={condValues[k]}
                                  onChange={(v) => onCondChange(k, v)}
                                  impact={buffImpacts[k]}
                                  locale={locale}

                                  compact
                                  sourceBadge={
                                    sName && !def.teamBuff && def.affectsTeammateStats
                                      ? locale === 'chs'
                                        ? `${sName} · 转化面板`
                                        : `${sName} · Stat`
                                      : sName
                                  }
                                />
                              )
                            })}
                          </BuffConditionSection>
                        ) : null
                      })()}
                    </>
                  )}
                </TeamBuffFilter>
              </div>
            )
          })}
        </div>
      </div>

      {teammateSetPickerSlot !== null && (
        <ArtifactSetFilterModal
          open
          locale={locale}

          gameNames={gameNames}
          artifacts={dbArtifacts}
          mode="single"
          selectedSets={[]}
          onChange={() => {}}
          selectedSingle={
            teammateSlots.find((s) => s.slotIdx === teammateSetPickerSlot)?.member?.set4 ?? ''
          }
          onSelectSingle={(sk) => onUpdateSlot(teammateSetPickerSlot, { set4: sk, setMode: sk ? 'manual' : 'equipped', useDbEquipment:true })}
          allowClearSingle
          clearSingleLabel={locale === 'chs' ? '恢复默认（读库内圣遗物）' : 'Default (Use DB)'}
          recommendedSets={[...SUPPORT_SET4_5STAR, ...SUPPORT_SET4_4STAR]}
          title={locale === 'chs' ? '选择队友辅助 4 件套（5★ 置顶 · 缩略图）' : 'Select Teammate 4pc Support Set'}
          onClose={() => setTeammateSetPickerSlot(null)}
        />
      )}
    </div>
  )
}

