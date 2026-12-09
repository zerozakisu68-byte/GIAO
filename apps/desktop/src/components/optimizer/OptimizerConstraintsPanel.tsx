import React from 'react'
import {
  Check,
  ChevronDown,
  ChevronUp,
  Layers,
  Plus,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import {
  allArtifactSlotKeys,
  charKeyToLocCharKey,
  type ArtifactSetKey,
  type CharacterKey,
  type GameNamesBundle,
  type ICachedArtifact,
  type MainStatKey,
  type UiLocale,
} from '@giao/go-bridge'
import { getUiStrings } from '../../i18n/uiStrings'
import { PrecisionSelect } from '../common/PrecisionSelect'
import {
  getCharName,
  getSetName,
  getShortSlotName,
  getSlotName,
  getStatName,
  safeArtifactIcon,
} from '../../utils/gameDisplay'

export const MAIN_STAT_SLOT_ORDER: Record<'sands' | 'goblet' | 'circlet', readonly MainStatKey[]> = {
  sands: ['hp_', 'def_', 'atk_', 'eleMas', 'enerRech_'],
  goblet: [
    'hp_',
    'def_',
    'atk_',
    'eleMas',
    'pyro_dmg_',
    'hydro_dmg_',
    'electro_dmg_',
    'cryo_dmg_',
    'anemo_dmg_',
    'geo_dmg_',
    'dendro_dmg_',
    'physical_dmg_',
  ],
  circlet: ['hp_', 'def_', 'atk_', 'eleMas', 'critRate_', 'critDMG_', 'heal_'],
}

export const MAIN_STAT_SHORT_LABEL: Record<string, { chs: string; en: string }> = {
  hp_: { chs: '生', en: 'HP%' },
  def_: { chs: '防', en: 'DEF%' },
  atk_: { chs: '攻', en: 'ATK%' },
  eleMas: { chs: '精', en: 'EM' },
  enerRech_: { chs: '充', en: 'ER%' },
  pyro_dmg_: { chs: '火', en: 'Pyro' },
  hydro_dmg_: { chs: '水', en: 'Hydro' },
  electro_dmg_: { chs: '雷', en: 'Electro' },
  cryo_dmg_: { chs: '冰', en: 'Cryo' },
  anemo_dmg_: { chs: '风', en: 'Anemo' },
  geo_dmg_: { chs: '岩', en: 'Geo' },
  dendro_dmg_: { chs: '草', en: 'Dendro' },
  physical_dmg_: { chs: '物', en: 'Phys' },
  critRate_: { chs: '暴击', en: 'CR' },
  critDMG_: { chs: '爆伤', en: 'CD' },
  heal_: { chs: '治', en: 'Heal' },
}

const ELEMENT_MAIN_STAT_STYLE: Partial<Record<MainStatKey, { idle: string; active: string }>> = {
  pyro_dmg_: {
    idle: 'bg-giao-pyro/8 border-giao-pyro/30 text-giao-pyro-soft hover:bg-giao-pyro/15 hover:border-giao-pyro/55',
    active: 'bg-giao-pyro/22 border-giao-pyro text-giao-text ring-1 ring-giao-pyro/40 font-medium',
  },
  hydro_dmg_: {
    idle: 'bg-giao-hydro/8 border-giao-hydro/30 text-giao-hydro-soft hover:bg-giao-hydro/15 hover:border-giao-hydro/55',
    active: 'bg-giao-hydro/22 border-giao-hydro text-giao-text ring-1 ring-giao-hydro/40 font-medium',
  },
  electro_dmg_: {
    idle: 'bg-giao-electro/8 border-giao-electro/30 text-giao-electro-soft hover:bg-giao-electro/15 hover:border-giao-electro/55',
    active: 'bg-giao-electro/22 border-giao-electro text-giao-text ring-1 ring-giao-electro/40 font-medium',
  },
  cryo_dmg_: {
    idle: 'bg-giao-cryo/8 border-giao-cryo/30 text-giao-cryo-soft hover:bg-giao-cryo/15 hover:border-giao-cryo/55',
    active: 'bg-giao-cryo/22 border-giao-cryo text-giao-text ring-1 ring-giao-cryo/40 font-medium',
  },
  anemo_dmg_: {
    idle: 'bg-giao-anemo/8 border-giao-anemo/30 text-giao-anemo-soft hover:bg-giao-anemo/15 hover:border-giao-anemo/55',
    active: 'bg-giao-anemo/22 border-giao-anemo text-giao-text ring-1 ring-giao-anemo/40 font-medium',
  },
  geo_dmg_: {
    idle: 'bg-giao-geo/8 border-giao-geo/30 text-giao-geo-soft hover:bg-giao-geo/15 hover:border-giao-geo/55',
    active: 'bg-giao-geo/22 border-giao-geo text-giao-text ring-1 ring-giao-geo/40 font-medium',
  },
  dendro_dmg_: {
    idle: 'bg-giao-dendro/8 border-giao-dendro/30 text-giao-dendro-soft hover:bg-giao-dendro/15 hover:border-giao-dendro/55',
    active: 'bg-giao-dendro/22 border-giao-dendro text-giao-text ring-1 ring-giao-dendro/40 font-medium',
  },
}

const NEUTRAL_MAIN_STAT_STYLE = {
  idle: 'bg-giao-input border-giao-hairline-strong text-giao-text-secondary hover:bg-giao-card-hover hover:text-giao-text',
  active: 'amg-selected-chip ring-1 ring-giao-primary/35 font-medium',
}

export interface OptimizerCustomConstraintRow {
  id: string
  formulaId: string
  label: string
  isPercentStat: boolean
  isMax: boolean
  valueStr: string
}

export interface OptimizerConstraintsConfig {
  setFilter4: ArtifactSetKey[]
  setFilter2: ArtifactSetKey[]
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
  customConstraints?: OptimizerCustomConstraintRow[]
}

export interface OptimizerConstraintsPanelProps {
  locale: UiLocale
  gameNames: GameNamesBundle | null
  charKey: CharacterKey
  critMode: 'avg' | 'crit' | 'nonCrit'
  config: OptimizerConstraintsConfig
  expanded: boolean
  /** True only right after the user opens the filters, so the body settles in once (081 motion). */
  animateEnter?: boolean
  onToggleExpanded: () => void
  onUpdateConfig: (patch: Partial<OptimizerConstraintsConfig>) => void
  onToggleMainStat: (field: 'sandsMains' | 'gobletMains' | 'circletMains', stat: MainStatKey) => void
  onOpenSetPicker: () => void
  onOpenSetConditions: () => void
  onOpenConstraintPicker: () => void
  artifacts: readonly ICachedArtifact[]
  artById: ReadonlyMap<string, ICachedArtifact>
  hasValidSetShape: boolean
  minLevel: number
  minLevelDraft: string
  onMinLevelDraftChange: (val: string) => void
  onMinLevelBlur: () => void
  topN: number
  onTopNChange: (val: number) => void
  solverThreads: string
  onSolverThreadsChange: (val: string) => void
  cpuCount: number
  excludeTeammates: boolean
  onExcludeTeammatesChange: (val: boolean) => void
  excludeOthers: boolean
  onExcludeOthersChange: (val: boolean) => void
  excludeLocked: boolean
  onExcludeLockedChange: (val: boolean) => void
  excludeCharKeys: CharacterKey[]
  onExcludeCharKeysChange: React.Dispatch<React.SetStateAction<CharacterKey[]>>
  excludeCharPickerOpen: boolean
  onToggleExcludeCharPicker: () => void
  equippedRosterCharKeys: CharacterKey[]
  excludeArtifactIds: string[]
  onExcludeArtifactIdsChange: React.Dispatch<React.SetStateAction<string[]>>
  excludedListOpen: boolean
  onToggleExcludedList: () => void
}

/**
 * 098: one summary for both the constraints header and the left-rail target chips.
 * Order: crit mode · set rules · stat floors · main-stat filter.
 */
export function summarizeOptimizerConstraints(
  config: OptimizerConstraintsConfig,
  critMode: 'avg' | 'crit' | 'nonCrit',
  locale: UiLocale,
): [string, string, string, string] {
  const chs = locale === 'chs'
  const filledCustomCount = (config.customConstraints ?? []).filter((c) => c.valueStr.trim() !== '').length
  const critLabel =
    critMode === 'avg'
      ? chs ? '平均伤害' : 'Avg'
      : critMode === 'crit'
        ? chs ? '暴击' : 'Crit'
        : chs ? '不暴击' : 'Non-Crit'
  const setParts: string[] = []
  if (config.allow4pc) {
    setParts.push(
      config.setFilter4.length
        ? `${chs ? '4件套' : '4pc'}(${config.setFilter4.length})`
        : chs
          ? '4件套'
          : '4pc'
    )
  }
  if (config.allow2pc) {
    setParts.push(config.setFilter2.length ? `2+2(${config.setFilter2.length})` : '2+2')
  }
  if (config.allow2pc && config.allowRainbow3) setParts.push(chs ? '3散件' : '3-Rain')
  if (config.allowRainbow5) setParts.push(chs ? '5散件' : '5-Rain')

  const limitParts: string[] = []
  if (config.minER.trim()) limitParts.push(`${chs ? '充能' : 'ER'}≥${config.minER}%`)
  if (config.minCR.trim()) limitParts.push(`${chs ? '暴击' : 'CR'}≥${config.minCR}%`)
  if (config.minEM.trim()) limitParts.push(`${chs ? '精通' : 'EM'}≥${config.minEM}`)
  if (filledCustomCount > 0) limitParts.push(chs ? `自定义×${filledCustomCount}` : `Custom×${filledCustomCount}`)

  const mainCount = config.sandsMains.length + config.gobletMains.length + config.circletMains.length
  return [
    critLabel,
    setParts.join('/') || (chs ? '无套装' : 'None'),
    limitParts.length > 0 ? limitParts.join(' · ') : chs ? '属性未限制' : 'Stats unlimited',
    mainCount > 0 ? (chs ? `主词条 ${mainCount} 项` : `${mainCount} main stats`) : chs ? '主词条不限' : 'Any main stat',
  ]
}

export function OptimizerConstraintsPanel({
  locale,
  gameNames,
  charKey,
  critMode,
  config,
  expanded,
  animateEnter = false,
  onToggleExpanded,
  onUpdateConfig,
  onToggleMainStat,
  onOpenSetPicker,
  onOpenSetConditions,
  onOpenConstraintPicker,
  artifacts,
  artById,
  hasValidSetShape,
  minLevel,
  minLevelDraft,
  onMinLevelDraftChange,
  onMinLevelBlur,
  topN,
  onTopNChange,
  solverThreads,
  onSolverThreadsChange,
  cpuCount,
  excludeTeammates,
  onExcludeTeammatesChange,
  excludeOthers,
  onExcludeOthersChange,
  excludeLocked,
  onExcludeLockedChange,
  excludeCharKeys,
  onExcludeCharKeysChange,
  excludeCharPickerOpen,
  onToggleExcludeCharPicker,
  equippedRosterCharKeys,
  excludeArtifactIds,
  onExcludeArtifactIdsChange,
  excludedListOpen,
  onToggleExcludedList,
}: OptimizerConstraintsPanelProps) {
  const chs = locale === 'chs'
  const t = getUiStrings(locale)
  const inputCls =
    'bg-giao-input border-giao-hairline-strong text-giao-text placeholder:text-giao-text-muted/70 outline-none focus:border-giao-primary transition-colors'

  const customList = config.customConstraints ?? []
  const filledCustomCount = customList.filter((c) => c.valueStr.trim() !== '').length
  const filledFloorCount =
    (config.minER.trim() ? 1 : 0) +
    (config.minCR.trim() ? 1 : 0) +
    (config.minEM.trim() ? 1 : 0) +
    filledCustomCount
  const hasAnyStatLimit = filledFloorCount > 0 || customList.length > 0

  const selectedMainCount =
    config.sandsMains.length + config.gobletMains.length + config.circletMains.length

  const headerSummary = summarizeOptimizerConstraints(config, critMode, locale).slice(0, 3).join(' · ')

  const missingSetNotes =
    config.setFilter4.length > 0
      ? config.setFilter4
          .map((sk) => {
            const missingSlots = allArtifactSlotKeys.filter(
              (slot) => !artifacts.some((a) => a.setKey === sk && a.slotKey === slot)
            )
            if (missingSlots.length === 0) return null
            return `${getSetName(gameNames, sk, locale)} (${missingSlots
              .map((s) => getSlotName(gameNames, s, locale))
              .join(' / ')})`
          })
          .filter(Boolean)
      : []

  const unleveledCount = artifacts.filter((a) => a.level < 16).length
  const showUnleveledTip = minLevel === 0 && unleveledCount > 100
  const showNoLevelMatchTip =
    minLevel > 0 && artifacts.length > 0 && !artifacts.some((a) => a.level >= minLevel)

  const shapeBtnClass = (on: boolean, disabled = false) =>
    `px-2 h-6.5 rounded-md border text-xs font-medium inline-flex items-center gap-1 transition-colors ${
      disabled
        ? 'opacity-40 cursor-not-allowed bg-giao-input border-giao-hairline text-giao-text-muted'
        : on
          ? 'amg-selected-chip cursor-pointer'
          : 'bg-giao-input border-giao-hairline-strong text-giao-text-muted hover:text-giao-text-secondary hover:bg-giao-card-hover cursor-pointer'
    }`

  const setScopeHint =
    config.setFilter4.length > 0
      ? config.setFilter2.length > 0
        ? chs
          ? '仅比较所选四件套与所选两件套的 2+2，第五件可用散件。'
          : 'Compare only selected 4pc and 2+2 from selected 2pc; 5th piece unrestricted.'
        : chs
          ? '仅搜索所选四件套，第五件可用散件；勾选两件套可加入指定 2+2。'
          : 'Only selected 4pc sets are searched; select 2pc sets to add 2+2 candidates.'
      : null

  return (
    <section
      aria-label={chs ? '优化条件' : 'Optimization Constraints'}
      className="optimizer-constraints @container rounded-xl border border-giao-hairline bg-giao-card overflow-hidden"
    >
      {/* Header Bar */}
      <div className="optimizer-constraints-head px-3.5 py-2 bg-giao-panel border-b border-giao-hairline flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <SlidersHorizontal className="w-3.5 h-3.5 text-giao-silver shrink-0" />
          <h3 className="text-xs font-medium text-giao-text truncate">
            {chs
              ? `${getCharName(gameNames, charKey, locale)} · 优化条件`
              : `${getCharName(gameNames, charKey, locale)} · Constraints`}
          </h3>
          <span className="text-xs text-giao-text-muted truncate" title={headerSummary}>{headerSummary}</span>
        </div>

        <button
          type="button"
          onClick={onToggleExpanded}
          className={`px-2.5 h-7 rounded-lg border text-xs font-medium inline-flex items-center gap-1 hover:bg-giao-card-hover cursor-pointer shrink-0 ${inputCls}`}
        >
          <span>{expanded ? (chs ? '收起优化条件' : 'Hide Filters') : chs ? '修改优化条件' : 'Edit Filters'}</span>
          {expanded ? <ChevronUp className="w-3.5 h-3.5 text-giao-text-muted" /> : <ChevronDown className="w-3.5 h-3.5 text-giao-text-muted" />}
        </button>
      </div>

      {expanded && (
        <div className="optimizer-constraints-body divide-y divide-giao-hairline text-xs" data-enter={animateEnter ? 'true' : undefined}>
          {/* Band 1: Sets & Triggers (Full-width compact 2-row strip) */}
          <div className="px-3.5 py-2.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span className="text-xs font-medium text-giao-text-secondary shrink-0">
                  {chs ? '套装与触发' : 'Sets & Triggers'}
                </span>
                {setScopeHint && (
                  <span className="text-[11px] text-giao-text-muted truncate" title={setScopeHint}>
                    {setScopeHint}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onOpenSetPicker}
                  className="px-2.5 h-6.5 rounded-md bg-giao-input hover:bg-giao-card-hover border border-giao-hairline-strong text-giao-text text-xs font-medium inline-flex items-center gap-1.5 giao-press cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>{chs ? '选择圣遗物套装' : 'Select Artifact Sets'}</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenSetConditions}
                  className={`px-2.5 h-6.5 rounded-md border text-xs font-medium hover:bg-giao-card-hover cursor-pointer ${inputCls}`}
                >
                  {chs ? '套装生效条件' : 'Set activation conditions'}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                {config.setFilter4.map((sk) => (
                  <span
                    key={`4_${sk}`}
                    className="inline-flex items-center gap-1.5 pl-1 pr-2 h-6.5 rounded-md amg-selected-chip border font-medium text-xs"
                  >
                    <img
                      src={safeArtifactIcon(sk, 'flower')}
                      alt={sk}
                      className="w-4.5 h-4.5 rounded object-contain bg-giao-input"
                    />
                    <span>4× {getSetName(gameNames, sk, locale)}</span>
                    <button
                      type="button"
                      aria-label={chs ? `移除 4 件套 ${getSetName(gameNames, sk, locale)}` : `Remove 4pc ${getSetName(gameNames, sk, locale)}`}
                      onClick={() =>
                        onUpdateConfig({
                          setFilter4: config.setFilter4.filter((x) => x !== sk),
                        })
                      }
                      className="text-giao-text-muted hover:text-giao-text cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
                {config.setFilter2.map((sk) => (
                  <span
                    key={`2_${sk}`}
                    className="inline-flex items-center gap-1.5 pl-1 pr-2 h-6.5 rounded-md bg-giao-silver/7 border border-giao-hairline-strong text-giao-silver font-medium text-xs"
                  >
                    <img
                      src={safeArtifactIcon(sk, 'flower')}
                      alt={sk}
                      className="w-4.5 h-4.5 rounded object-contain bg-giao-input"
                    />
                    <span>2× {getSetName(gameNames, sk, locale)}</span>
                    <button
                      type="button"
                      aria-label={chs ? `移除 2 件套 ${getSetName(gameNames, sk, locale)}` : `Remove 2pc ${getSetName(gameNames, sk, locale)}`}
                      onClick={() =>
                        onUpdateConfig({
                          setFilter2: config.setFilter2.filter((x) => x !== sk),
                        })
                      }
                      className="text-giao-text-muted hover:text-giao-text cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
                {config.setFilter4.length === 0 && config.setFilter2.length === 0 && (
                  <span className="text-[11px] text-giao-text-muted">
                    {chs
                      ? '未限定具体套装，按右侧允许的套装形状全局寻优'
                      : 'Any set allowed; searching enabled shapes on the right'}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={config.setFilter4.length > 0 && config.setFilter2.length === 0}
                  onClick={() => onUpdateConfig({ allow2pc: !config.allow2pc })}
                  className={shapeBtnClass(
                    config.allow2pc,
                    config.setFilter4.length > 0 && config.setFilter2.length === 0
                  )}
                >
                  {config.allow2pc && <Check className="w-3 h-3 shrink-0" />}
                  <span>
                    {chs ? '2件套：' : '2pc: '}{config.allow2pc ? (chs ? '允许' : 'ON') : chs ? '排除' : 'OFF'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ allow4pc: !config.allow4pc })}
                  className={shapeBtnClass(config.allow4pc)}
                >
                  {config.allow4pc && <Check className="w-3 h-3 shrink-0" />}
                  <span>
                    {chs ? '4件套：' : '4pc: '}{config.allow4pc ? (chs ? '允许' : 'ON') : chs ? '排除' : 'OFF'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={!config.allow2pc || config.setFilter4.length > 0}
                  onClick={() => onUpdateConfig({ allowRainbow3: !config.allowRainbow3 })}
                  className={shapeBtnClass(
                    config.allow2pc && config.allowRainbow3,
                    !config.allow2pc || config.setFilter4.length > 0
                  )}
                >
                  {config.allow2pc && config.allowRainbow3 && <Check className="w-3 h-3 shrink-0" />}
                  <span>
                    {chs ? '两件套配三散件：' : '3-Rainbow: '}
                    {config.allow2pc && config.allowRainbow3 ? (chs ? '允许' : 'ON') : chs ? '排除' : 'OFF'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={config.setFilter4.length > 0}
                  onClick={() => onUpdateConfig({ allowRainbow5: !config.allowRainbow5 })}
                  className={shapeBtnClass(config.allowRainbow5, config.setFilter4.length > 0)}
                >
                  {config.allowRainbow5 && <Check className="w-3 h-3 shrink-0" />}
                  <span>
                    {chs ? '五散件：' : '5-Rainbow: '}{config.allowRainbow5 ? (chs ? '允许' : 'ON') : chs ? '排除' : 'OFF'}
                  </span>
                </button>
              </div>
            </div>

            {missingSetNotes.length > 0 && (
              <div className="px-2.5 py-1.5 rounded-lg bg-giao-warning/8 border border-giao-warning/30 text-xs text-giao-text-secondary">
                {chs
                  ? `提示：当前库内 ${missingSetNotes.join('、')} 部位为 0 件，4 件套最多仅允许 1 个散件位；若游戏背包中有该部位，可在「扫描」页重新扫描增量补齐。`
                  : `Note: 0 owned pieces in ${missingSetNotes.join(', ')}. 4pc allows at most 1 off-piece; rescan if you own them in-game.`}
              </div>
            )}

            {!hasValidSetShape && (
              <div className="px-2.5 py-1.5 rounded-lg bg-giao-negative/12 border border-giao-negative/40 text-xs text-giao-negative-soft font-medium">
                {chs
                  ? '当前已排除全部圣遗物套装形状（2件套、4件套、5散件均关闭），无合法组合，请至少开启一项。'
                  : 'All artifact set shapes are excluded. Enable at least one shape to optimize.'}
              </div>
            )}
          </div>

          {/* Band 2: Two-column telemetry split — Main Stats (Left) | Stat Limits & Custom Constraints (Right) */}
          <div className="grid grid-cols-1 @min-[820px]:grid-cols-[minmax(0,1.62fr)_minmax(0,1fr)] divide-y @min-[820px]:divide-y-0 @min-[820px]:divide-x divide-giao-hairline">
            {/* Group 2: Main Stats */}
            <div className="px-3.5 py-2.5 space-y-2 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-giao-text-secondary">
                    {chs ? '主词条' : 'Main Stats'}
                  </span>
                  <span className="text-[11px] text-giao-text-muted">
                    {selectedMainCount > 0
                      ? chs
                        ? `已选 ${selectedMainCount} 项 · 未选部位不限`
                        : `${selectedMainCount} selected · Empty slot allows any`
                      : chs
                        ? '未限制 · 点击直接勾选'
                        : 'Unlimited · Click to filter'}
                  </span>
                </div>
                {selectedMainCount > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateConfig({
                        sandsMains: [],
                        gobletMains: [],
                        circletMains: [],
                      })
                    }
                    className="text-xs text-giao-accent hover:text-giao-text hover:underline cursor-pointer"
                  >
                    {chs ? '清空主词条' : 'Clear main stats'}
                  </button>
                )}
              </div>

              <div className="space-y-1.5">
                {(
                  [
                    ['sands', 'sandsMains', config.sandsMains],
                    ['goblet', 'gobletMains', config.gobletMains],
                    ['circlet', 'circletMains', config.circletMains],
                  ] as const
                ).map(([slot, field, selected]) => (
                  <div key={slot} className="flex items-center gap-1.5">
                    <div className="w-12 shrink-0 text-[11px] font-medium text-giao-text-muted whitespace-nowrap">
                      {getShortSlotName(gameNames, slot, locale)}
                    </div>
                    <div className="flex flex-wrap items-center gap-1 flex-1 min-w-0">
                      {MAIN_STAT_SLOT_ORDER[slot].map((ms) => {
                        const on = selected.includes(ms)
                        const fullLabel = getStatName(gameNames, ms, locale)
                        const shortLabel = MAIN_STAT_SHORT_LABEL[ms]?.[locale] ?? fullLabel
                        const palette = ELEMENT_MAIN_STAT_STYLE[ms] ?? NEUTRAL_MAIN_STAT_STYLE
                        return (
                          <button
                            key={ms}
                            type="button"
                            aria-label={fullLabel}
                            aria-pressed={on}
                            title={fullLabel}
                            onClick={() => onToggleMainStat(field, ms)}
                            className={`h-6.5 px-2 rounded-md border text-xs inline-flex items-center gap-1 transition-colors cursor-pointer ${
                              on ? palette.active : palette.idle
                            }`}
                          >
                            {on && <Check className="w-3 h-3 shrink-0" />}
                            <span>{shortLabel}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Group 3: Stat Limits & Extra Constraints */}
            <div className="px-3.5 py-2.5 space-y-2 min-w-0 flex flex-col justify-between">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-giao-text-secondary">
                      {chs ? '属性与额外约束' : 'Stat Limits & Constraints'}
                    </span>
                    {!hasAnyStatLimit ? (
                      <span className="px-1.5 py-0.5 rounded bg-giao-panel border border-giao-hairline text-[11px] text-giao-text-muted">
                        {chs ? '未限制' : 'Unlimited'}
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.5 rounded bg-giao-silver/7 border border-giao-hairline-strong text-[11px] giao-num tabular-nums text-giao-silver">
                        {chs ? `已设 ${filledFloorCount} 项` : `${filledFloorCount} active`}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={onOpenConstraintPicker}
                    className={`px-2 h-6.5 rounded-md border text-xs font-medium inline-flex items-center gap-1 hover:bg-giao-card-hover cursor-pointer ${inputCls}`}
                  >
                    <Plus className="w-3 h-3 text-giao-silver" />
                    <span>{chs ? '添加自定义约束' : 'Add Constraint'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <label className="space-y-1 min-w-0">
                    <span className="text-[11px] text-giao-text-muted block truncate">{t.optimizer.minER}</span>
                    <input
                      type="number"
                      placeholder={chs ? '未限制' : 'Unlimited'}
                      value={config.minER}
                      onChange={(e) => onUpdateConfig({ minER: e.target.value })}
                      className={`w-full px-2 h-7 rounded-md border giao-num tabular-nums text-xs ${inputCls}`}
                    />
                  </label>
                  <label className="space-y-1 min-w-0">
                    <span className="text-[11px] text-giao-text-muted block truncate">{t.optimizer.minCR}</span>
                    <input
                      type="number"
                      placeholder={chs ? '未限制' : 'Unlimited'}
                      value={config.minCR}
                      onChange={(e) => onUpdateConfig({ minCR: e.target.value })}
                      className={`w-full px-2 h-7 rounded-md border giao-num tabular-nums text-xs ${inputCls}`}
                    />
                  </label>
                  <label className="space-y-1 min-w-0">
                    <span className="text-[11px] text-giao-text-muted block truncate">{t.optimizer.minEM}</span>
                    <input
                      type="number"
                      placeholder={chs ? '未限制' : 'Unlimited'}
                      value={config.minEM}
                      onChange={(e) => onUpdateConfig({ minEM: e.target.value })}
                      className={`w-full px-2 h-7 rounded-md border giao-num tabular-nums text-xs ${inputCls}`}
                    />
                  </label>
                </div>
              </div>

              {customList.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-giao-hairline/70">
                  {customList.map((row) => (
                    <div
                      key={row.id}
                      className="inline-flex items-center gap-1 px-2 h-7 rounded-md bg-giao-panel border border-giao-hairline text-xs"
                    >
                      <span className="text-giao-text font-medium max-w-[130px] truncate" title={row.label}>
                        {row.label}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateConfig({
                            customConstraints: customList.map((c) =>
                              c.id === row.id ? { ...c, isMax: !c.isMax } : c
                            ),
                          })
                        }
                        title={chs ? '点击切换 ≥ / ≤' : 'Toggle ≥ / ≤'}
                        className="px-1.5 h-5.5 rounded bg-giao-silver/7 border border-giao-hairline-strong text-giao-silver giao-num font-medium cursor-pointer hover:bg-giao-card-hover transition-colors"
                      >
                        {row.isMax ? '≤' : '≥'}
                      </button>
                      <input
                        type="number"
                        step="any"
                        placeholder="0"
                        value={row.valueStr}
                        onChange={(e) =>
                          onUpdateConfig({
                            customConstraints: customList.map((c) =>
                              c.id === row.id ? { ...c, valueStr: e.target.value } : c
                            ),
                          })
                        }
                        className={`w-16 h-5.5 px-1.5 rounded border giao-num tabular-nums text-right text-xs ${inputCls}`}
                      />
                      {row.isPercentStat && <span className="text-giao-text-muted giao-num">%</span>}
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateConfig({
                            customConstraints: customList.filter((c) => c.id !== row.id),
                          })
                        }
                        className="text-giao-text-muted hover:text-giao-negative cursor-pointer ml-0.5 transition-colors"
                        title={chs ? '删除约束' : 'Remove constraint'}
                        aria-label={chs ? `删除约束 ${row.label}` : `Remove constraint ${row.label}`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Band 3: Search Settings & Exclusions (Single-row precision utility strip) */}
          <div className="px-3.5 py-2 bg-giao-panel/45 space-y-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="text-xs font-medium text-giao-text-secondary shrink-0">
                {chs ? '搜索设置' : 'Search Settings'}
              </span>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <label className="inline-flex items-center rounded-md border border-giao-hairline bg-giao-input focus-within:border-giao-primary/70 transition-colors">
                  <span className="pl-2 pr-1 text-[11px] text-giao-text-muted whitespace-nowrap select-none">
                    {t.optimizer.minLevel}
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={minLevelDraft}
                    onChange={(e) => onMinLevelDraftChange(e.target.value)}
                    onBlur={onMinLevelBlur}
                    className="w-10 h-7 px-1 bg-transparent text-giao-text giao-num tabular-nums text-xs text-center outline-none"
                  />
                </label>

                <label
                  className="inline-flex items-center rounded-md border border-giao-hairline bg-giao-input hover:border-giao-hairline-strong focus-within:border-giao-primary/70 transition-colors"
                  title={
                    chs
                      ? '仅展示伤害最高的前 N 套配装方案；选得越少剪枝越快'
                      : 'Show only the top N highest-DMG builds; fewer builds solves faster'
                  }
                >
                  <span className="pl-2 pr-0.5 text-[11px] text-giao-text-muted whitespace-nowrap select-none">
                    {t.optimizer.topN}
                  </span>
                  <PrecisionSelect
                    variant="cell"
                    value={topN}
                    onChange={(e) => onTopNChange(Number(e.target.value) || 5)}
                    wrapperClassName="rounded-r-md"
                    className="pl-1 pr-5"
                  >
                    <option value={1}>{chs ? '1 套 (最快)' : '1 (Fastest)'}</option>
                    <option value={5}>{chs ? '5 套 (推荐)' : '5 (Rec.)'}</option>
                    <option value={10}>{chs ? '10 套' : '10'}</option>
                    <option value={20}>{chs ? '20 套' : '20'}</option>
                  </PrecisionSelect>
                </label>

                <label
                  className="inline-flex items-center rounded-md border border-giao-hairline bg-giao-input hover:border-giao-hairline-strong focus-within:border-giao-primary/70 transition-colors"
                  title={
                    chs
                      ? '设置求解器并行线程数；默认自动根据 CPU 核心数分配'
                      : 'Set parallel solver thread count; Auto uses available CPU cores'
                  }
                >
                  <span className="pl-2 pr-0.5 text-[11px] text-giao-text-muted whitespace-nowrap select-none">
                    {chs ? '线程数' : 'Threads'}
                  </span>
                  <PrecisionSelect
                    variant="cell"
                    value={solverThreads}
                    onChange={(e) => onSolverThreadsChange(e.target.value)}
                    wrapperClassName="rounded-r-md"
                    className="pl-1 pr-5"
                  >
                    <option value="auto">{chs ? '自动 (推荐)' : 'Auto (Rec.)'}</option>
                    {Array.from({ length: Math.max(1, cpuCount) }, (_, idx) => idx + 1).map((n) => (
                      <option key={n} value={String(n)}>
                        {n} {chs ? '线程' : n === 1 ? 'Thread' : 'Threads'}
                      </option>
                    ))}
                  </PrecisionSelect>
                </label>
              </div>

              <span aria-hidden="true" className="hidden @min-[900px]:inline-block h-4 w-px bg-giao-hairline shrink-0" />

              {/* Compact Horizontal Exclusion Controls */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-giao-text-secondary">
                <label className="inline-flex items-center gap-1.5 cursor-pointer hover:text-giao-text">
                  <input
                    type="checkbox"
                    checked={excludeTeammates}
                    onChange={(e) => onExcludeTeammatesChange(e.target.checked)}
                    className="accent-giao-primary"
                  />
                  <span>{t.optimizer.excludeTeammates}</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer hover:text-giao-text">
                  <input
                    type="checkbox"
                    checked={excludeOthers}
                    onChange={(e) => onExcludeOthersChange(e.target.checked)}
                    className="accent-giao-primary"
                  />
                  <span>{t.optimizer.excludeOthers}</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer hover:text-giao-text">
                  <input
                    type="checkbox"
                    checked={excludeLocked}
                    onChange={(e) => onExcludeLockedChange(e.target.checked)}
                    className="accent-giao-primary"
                  />
                  <span>{t.optimizer.excludeLocked}</span>
                </label>
                <button
                  type="button"
                  onClick={onToggleExcludeCharPicker}
                  className="text-xs text-giao-accent hover:text-giao-text hover:underline cursor-pointer"
                >
                  {chs
                    ? `排除指定角色圣遗物 (${excludeCharKeys.length})`
                    : `Exclude Chars (${excludeCharKeys.length})`}
                </button>
                {excludeArtifactIds.length > 0 && (
                  <button
                    type="button"
                    onClick={onToggleExcludedList}
                    className="text-xs text-giao-accent hover:text-giao-text hover:underline cursor-pointer"
                  >
                    {chs
                      ? `已排除单件圣遗物 (${excludeArtifactIds.length})`
                      : `Excluded artifacts (${excludeArtifactIds.length})`}
                  </button>
                )}
              </div>
            </div>

            {excludeArtifactIds.length > 0 && excludedListOpen && (
              <div className="p-2.5 rounded-lg bg-giao-panel border border-giao-hairline space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-giao-text-muted">
                    {chs ? '当前已排除的单件圣遗物：' : 'Excluded individual artifacts:'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onExcludeArtifactIdsChange([])}
                    className="text-giao-accent hover:text-giao-text hover:underline cursor-pointer"
                  >
                    {chs ? '清空单件排除' : 'Clear artifact exclusions'}
                  </button>
                </div>
                {excludeArtifactIds.map((id) => {
                  const a = artById.get(id)
                  return (
                    <div key={id} className="flex items-center justify-between gap-2 text-giao-text-secondary">
                      <span className="truncate">
                        {a
                          ? `${getSetName(gameNames, a.setKey, locale)} · ${getSlotName(gameNames, a.slotKey, locale)} · ${getStatName(gameNames, a.mainStatKey, locale)}`
                          : chs
                            ? '已移除的圣遗物'
                            : 'Removed artifact'}
                      </span>
                      <button
                        type="button"
                        onClick={() => onExcludeArtifactIdsChange((prev) => prev.filter((x) => x !== id))}
                        className="text-giao-accent hover:text-giao-text hover:underline cursor-pointer shrink-0"
                      >
                        {chs ? '恢复' : 'Restore'}
                      </button>
                    </div>
                  )
                })}
              </div>
            )}

            {excludeCharPickerOpen && (
              <div className="p-2.5 rounded-lg bg-giao-panel border border-giao-hairline space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2 text-giao-text-muted">
                  <span>
                    {chs
                      ? '勾选要保护圣遗物的角色（求解器不会拆用他们的装备，适合深渊两队防抢装备）：'
                      : 'Exclude artifacts equipped by selected characters:'}
                  </span>
                  {excludeCharKeys.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onExcludeCharKeysChange([])}
                      className="text-giao-accent hover:text-giao-text hover:underline cursor-pointer shrink-0"
                    >
                      {chs ? '清空' : 'Clear'}
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {equippedRosterCharKeys
                    .filter((ck) => ck !== charKey && ck !== charKeyToLocCharKey(charKey))
                    .map((ck) => {
                      const active = excludeCharKeys.includes(ck)
                      const displayLabel =
                        ck === ('Traveler' as string)
                          ? chs ? '旅行者' : 'Traveler'
                          : getCharName(gameNames, ck, locale)
                      return (
                        <button
                          key={ck}
                          type="button"
                          onClick={() =>
                            onExcludeCharKeysChange((prev) =>
                              active ? prev.filter((x) => x !== ck) : [...prev, ck]
                            )
                          }
                          className={`h-7 px-2.5 rounded-lg border text-xs inline-flex items-center gap-1 transition-colors cursor-pointer ${
                            active
                              ? 'amg-selected-chip font-medium'
                              : 'bg-giao-input border-giao-hairline-strong text-giao-text-secondary hover:bg-giao-card-hover'
                          }`}
                        >
                          {active && <Check className="w-3 h-3 shrink-0" />}
                          <span>{displayLabel}</span>
                        </button>
                      )
                    })}
                </div>
              </div>
            )}

            {showUnleveledTip && (
              <div className="px-3 py-2 rounded-lg bg-giao-warning/8 border border-giao-warning/30 text-xs text-giao-text-secondary">
                {chs
                  ? `提示：当前最低等级为 0，库内有 ${unleveledCount} 件未强化圣遗物（< +16）会大幅增加计算耗时；日常配装建议设为 16 或 20。`
                  : `Tip: Min Level is 0 with ${unleveledCount} unleveled artifacts (< +16), which can greatly slow down solving. Set Min Level to 16 or 20 for faster optimization.`}
              </div>
            )}
            {showNoLevelMatchTip && (
              <div className="px-3 py-2 rounded-lg bg-giao-warning/8 border border-giao-warning/30 text-xs text-giao-text-secondary">
                {chs
                  ? `提示：当前最低等级为 +${minLevel}，库内暂无满足该等级的圣遗物，可调低最低等级。`
                  : `Tip: Min Level is +${minLevel} and no owned artifacts meet it. Lower Min Level to include more artifacts.`}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
