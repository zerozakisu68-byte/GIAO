import { formatPanelNumber } from '../../utils/formatPanelNumber'
import React, { useState } from 'react'
import {
  CheckCircle2,
  Flame,
  GitBranch,
  Shield,
  Sparkles,
  Swords,
  Target,
  Zap,
} from 'lucide-react'
import {
  allArtifactSlotKeys,
  type CharacterKey,
  type ElementKey,
  type EvaluatedFormulaItem,
  type FormulaGroup,
  type FullDamageSheetResponse,
  type GameNamesBundle,
  type ICachedArtifact,
  type ReactionMode,
  type ReactionOptionInfo,
  type Tag,
  type UiLocale,
  type WeaponKey,
} from '@giao/go-bridge'
import { ELEMENT_META } from '../pickers/CharacterPickerModal'
import { formatFormulaDisplayName } from '../pickers/FormulaPickerModal'
import {
  formatStatValue,
  getCharName,
  getSetName,
  getStatName,
  getShortStatName,
  getWeaponName,
  safeArtifactIcon,
  safeWeaponIcon,
} from '../../utils/gameDisplay'
import { formatSpecialReactionBadgeText, getSpecialReactionDisplayMeta } from '../../utils/specialReactionMeta'
import { InfusionBadge } from './InfusionBadge'
import { FeedbackButton } from '../common/FeedbackButton'
import { ELEMENT_RGB, elementDotStyle } from '../../utils/elementAccent'

/** Element identity for a damage row: neutral name + 6px metal dot (DESIGN: element colour = wash or dot, never body text). */
function EleDot({ element }: { element?: string | null }) {
  if (!element || element === 'physical' || !(element in ELEMENT_RGB)) return null
  return <span aria-hidden="true" data-element-dot={element} style={elementDotStyle(element)} className="w-1.5 h-1.5 rounded-full shrink-0" />
}

const ELE_STAT_KEY_MAP: Record<ElementKey, { key: keyof FullDamageSheetResponse['stats']; chs: string; en: string }> = {
  pyro: { key: 'pyro_dmg_', chs: '火元素伤害加成', en: 'Pyro DMG Bonus' },
  hydro: { key: 'hydro_dmg_', chs: '水元素伤害加成', en: 'Hydro DMG Bonus' },
  electro: { key: 'electro_dmg_', chs: '雷元素伤害加成', en: 'Electro DMG Bonus' },
  cryo: { key: 'cryo_dmg_', chs: '冰元素伤害加成', en: 'Cryo DMG Bonus' },
  anemo: { key: 'anemo_dmg_', chs: '风元素伤害加成', en: 'Anemo DMG Bonus' },
  geo: { key: 'geo_dmg_', chs: '岩元素伤害加成', en: 'Geo DMG Bonus' },
  dendro: { key: 'dendro_dmg_', chs: '草元素伤害加成', en: 'Dendro DMG Bonus' },
}

const GROUP_SECTIONS: Array<{
  group: FormulaGroup
  chs: string
  en: string
  column: 'mid' | 'right'
}> = [
  { group: 'burst', chs: '元素爆发 Q', en: 'Ele. Burst', column: 'mid' },
  { group: 'passive', chs: '固有天赋与命座', en: 'Passives & Constellations', column: 'mid' },
  { group: 'normal', chs: '普通攻击', en: 'Normal Atk.', column: 'right' },
  { group: 'charged', chs: '重击', en: 'Charged Atk.', column: 'right' },
  { group: 'plunging', chs: '下落攻击', en: 'Plunging Atk.', column: 'right' },
  { group: 'skill', chs: '元素战技 E', en: 'Ele. Skill', column: 'right' },
]

function formatDmg(val: number): string {
  if (!Number.isFinite(val)) return '—'
  return Math.round(val).toLocaleString()
}

function formatStatPrecise(key: keyof FullDamageSheetResponse['stats'], val: number): string {
  if (key === 'hp') return Math.round(val).toLocaleString()
  if (key === 'atk' || key === 'def') return formatPanelNumber(val, 1)
  if (key === 'eleMas') {
    const rounded2 = Math.round(val * 100) / 100
    return Math.abs(rounded2 - Math.round(rounded2)) < 0.01 ? String(Math.round(rounded2)) : rounded2.toFixed(2)
  }
  return `${(val * 100).toFixed(1)}%`
}

interface FullDamageSheetPanelProps {
  locale: UiLocale
  gameNames: GameNamesBundle | null
  charKey: CharacterKey
  mainElement: ElementKey
  constellation?: number
  weaponKey: WeaponKey
  weaponLevel: number
  refinement: number
  equippedArtifacts: ICachedArtifact[]
  sheet: FullDamageSheetResponse | null
  loading: boolean
  critMode: 'avg' | 'crit' | 'nonCrit'
  activeTargetIds: Set<string>
  badgeTitle?: string
  reaction?: ReactionMode
  availableReactions?: ReactionOptionInfo[]
  onReactionChange?: (r: ReactionMode) => void
  onSelectTargetFormula?: (formulaId: string) => void
  onApplyBuild?: () => unknown | Promise<unknown>
  applyContextKey?: string
  onInspectFormula?: (tag: Tag) => void
  compareSheet?: FullDamageSheetResponse | null
}

export function FullDamageSheetPanel({
  locale,
  gameNames,
  charKey,
  mainElement,
  constellation = Infinity,
  weaponKey,
  weaponLevel,
  refinement,
  equippedArtifacts,
  sheet,
  loading,
  critMode,
  activeTargetIds,
  badgeTitle,
  reaction,
  availableReactions,
  onReactionChange,
  onSelectTargetFormula,
  onApplyBuild,
  applyContextKey,
  onInspectFormula,
  compareSheet,
}: FullDamageSheetPanelProps) {
  const [expandedFormulaId, setExpandedFormulaId] = useState<string | null>(null)

  const cardBg = 'bg-giao-card border-giao-hairline'
  const innerBg = 'bg-giao-panel/70 border-giao-hairline'

  const artBySlot = new Map<string, ICachedArtifact>()
  const setCounts: Record<string, number> = {}
  for (const a of equippedArtifacts) {
    artBySlot.set(a.slotKey, a)
    setCounts[a.setKey] = (setCounts[a.setKey] ?? 0) + 1
  }

  const eleMeta = ELEMENT_META[mainElement]
  const eleDmgMeta = ELE_STAT_KEY_MAP[mainElement]

  const renderFormulaCard = (sec: (typeof GROUP_SECTIONS)[number]) => {
    const items: EvaluatedFormulaItem[] = (sheet?.formulas ?? []).filter((f) => f.group === sec.group)
    if (items.length === 0) return null

    return (
      <div key={sec.group} className={`rounded-xl border overflow-hidden ${cardBg}`}>
        <div className="px-3 py-2 border-b border-giao-hairline flex items-center justify-between gap-2 bg-giao-panel">
          <span className="text-xs font-medium text-giao-text">{sec[locale]}</span>
          <span className={`px-1.5 py-0.5 rounded border text-xs giao-num tabular-nums font-medium bg-giao-input border-giao-hairline-strong text-giao-text-secondary`}>
            {locale === 'chs' ? `${items.length} 项` : `${items.length}`}
          </span>
        </div>
        <div className="p-2 space-y-1">
          {items.map((f) => {
            const isTarget = activeTargetIds.has(f.id)
            const isExpanded = expandedFormulaId === f.id
            const compareFormula = compareSheet?.formulas.find((cf) => cf.id === f.id)
            const deltaPct =
              compareFormula && compareFormula.value > 0
                ? ((f.value - compareFormula.value) / compareFormula.value) * 100
                : null
            const label = formatFormulaDisplayName(
              { id: f.id, sheet: f.sheet, name: f.name, dim: f.dim, category: 'character', group: f.group, element: f.element, tag: {} },
              gameNames,
              locale
            )
            const specialMeta = getSpecialReactionDisplayMeta(f.specialReaction, constellation)

            return (
              <div key={f.id} className="space-y-1">
                <button
                  type="button"
                  onClick={() => setExpandedFormulaId(isExpanded ? null : f.id)}
                  className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-left text-xs transition-colors duration-150 cursor-pointer ${
                    isTarget
                      ? 'border border-giao-primary/60 bg-giao-primary/14 shadow-[inset_0_1px_0_rgb(212_220_230/0.10)]'
                      : specialMeta
                        ? `border ${specialMeta.cardClass}`
                        : 'border border-transparent hover:bg-giao-card-hover'
                  }`}
                >
                  <div className="min-w-0 flex items-center gap-1.5">
                    {isTarget && (
                      <span className="px-1.5 py-0.5 rounded bg-giao-primary text-giao-primary-ink text-xs leading-none font-medium shrink-0 flex items-center gap-0.5">
                        <Target className="w-2.5 h-2.5" />
                        {locale === 'chs' ? '模拟目标' : 'TARGET'}
                      </span>
                    )}
                    {specialMeta && (
                      <span className={`px-1.5 py-0.5 rounded border text-xs leading-none font-medium shrink-0 ${specialMeta.badgeClass}`}>
                        {formatSpecialReactionBadgeText(specialMeta, locale, false)}
                      </span>
                    )}
                    {!isTarget && !specialMeta && <EleDot element={f.element} />}
                    <span className={`${isTarget ? 'line-clamp-2 leading-tight' : 'truncate'} font-medium ${isTarget ? 'text-giao-text font-medium' : specialMeta ? specialMeta.textClass : 'text-giao-text-secondary'}`} title={label}>
                      {label}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {deltaPct !== null && Math.abs(deltaPct) >= 0.05 && (
                      <span
                        className={`text-xs giao-num tabular-nums font-medium ${
                          deltaPct > 0 ? 'text-giao-positive' : 'text-giao-negative'
                        }`}
                      >
                        {deltaPct > 0 ? '+' : ''}
                        {deltaPct.toFixed(1)}%
                      </span>
                    )}
                    <span className={`giao-num tabular-nums font-semibold text-right ${isTarget ? 'text-giao-text text-sm' : 'text-giao-text'}`}>
                      {formatDmg(f.value)}
                    </span>
                  </div>
                </button>

                {isExpanded && (
                  <div className="mx-1 px-2.5 py-2 rounded-lg bg-giao-panel border border-giao-hairline text-xs flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-3 giao-num tabular-nums text-giao-text-secondary">
                      <span>
                        <span className="font-sans text-giao-text-muted">{locale === 'chs' ? '期望 ' : 'Avg '}</span>
                        <strong className={critMode === 'avg' ? 'text-giao-primary' : 'text-giao-text'}>
                          {formatDmg(f.avg)}
                        </strong>
                      </span>
                      <span>
                        <span className="font-sans text-giao-text-muted">{locale === 'chs' ? '暴击 ' : 'Crit '}</span>
                        <strong className={critMode === 'crit' ? 'text-giao-primary' : 'text-giao-text'}>
                          {formatDmg(f.crit)}
                        </strong>
                      </span>
                      <span>
                        <span className="font-sans text-giao-text-muted">{locale === 'chs' ? '未暴 ' : 'Non '}</span>
                        <strong className={critMode === 'nonCrit' ? 'text-giao-primary' : 'text-giao-text'}>
                          {formatDmg(f.nonCrit)}
                        </strong>
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {onInspectFormula && (
                        <button
                          type="button"
                          onClick={() => onInspectFormula({ qt: 'formula', q: f.dim, sheet: f.sheet as Tag['sheet'], name: f.name })}
                          className="px-2 py-0.5 rounded bg-giao-accent/12 hover:bg-giao-accent/22 border border-giao-accent/40 text-giao-accent font-medium flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <GitBranch className="w-3 h-3" />
                          {locale === 'chs' ? '公式拆解' : 'Formula'}
                        </button>
                      )}
                      {onSelectTargetFormula && !isTarget && (
                        <button
                          type="button"
                          onClick={() => onSelectTargetFormula(f.id)}
                          className="px-2 py-0.5 rounded bg-giao-primary/14 hover:bg-giao-primary/24 border border-giao-primary/50 text-giao-text font-medium transition-colors cursor-pointer"
                        >
                          {locale === 'chs' ? '设为模拟目标' : 'Set as Target'}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-3.5">
      {/* Top Header Strip: Build Badge + Set Bonuses + Weapon + 5 Artifacts */}
      <div className={`p-3.5 rounded-xl border space-y-3 ${cardBg}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-giao-silver/7 border border-giao-hairline-strong text-giao-silver text-xs font-medium flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              {badgeTitle ?? (locale === 'chs' ? `${getCharName(gameNames, charKey, locale)} · 完整伤害总览` : 'Full Damage Sheet')}
            </span>
            {Object.entries(setCounts)
              .filter(([, cnt]) => cnt >= 2)
              .map(([sk, cnt]) => (
                <span
                  key={sk}
                  className="px-2 py-0.5 rounded-lg bg-giao-silver/7 border border-giao-hairline-strong text-giao-silver text-xs font-medium"
                >
                  {cnt}× {getSetName(gameNames, sk, locale)}
                </span>
              ))}
            {loading && (
              <span role="status" className="giao-loading-hint text-xs text-giao-text-muted flex items-center gap-1">
                <Zap className="w-3.5 h-3.5" />
                {locale === 'chs' ? '实时演算中...' : 'Calculating...'}
              </span>
            )}
            {sheet?.activeInfusion && sheet.activeInfusion !== 'physical' && (
              <InfusionBadge element={sheet.activeInfusion as ElementKey} locale={locale} />
            )}
            {availableReactions && availableReactions.length > 1 && onReactionChange && (
              <div className="flex flex-wrap items-center gap-1">
                {availableReactions.map((opt) => (
                  <button
                    key={opt.mode}
                    type="button"
                    onClick={() => onReactionChange(opt.mode)}
                    className={`px-2 py-0.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                      reaction === opt.mode
                        ? 'amg-selected-chip'
                        : 'bg-giao-input border-giao-hairline-strong text-giao-text-secondary hover:bg-giao-card-hover'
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
          </div>
          <div className="flex items-center gap-2">
            {sheet && (
              <div className="px-2.5 py-1 rounded-lg border border-giao-primary/50 bg-giao-primary/14 text-giao-text-secondary text-xs font-medium flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5 text-giao-primary" />
                <span>{locale === 'chs' ? '当前模拟目标：' : 'Target: '}</span>
                <span className="giao-num font-semibold tabular-nums text-giao-text">{formatDmg(sheet.targetValue)}</span>
              </div>
            )}
            {onApplyBuild && (
              <FeedbackButton
                action={onApplyBuild}
                resetKey={applyContextKey ?? `${charKey}:${equippedArtifacts.map(a=>a.id).join('|')}`}
                labels={locale === 'chs' ? { idle: '一键应用此配装', pending: '正在应用…', success: '已应用此配装', error: '重试应用配装' } : { idle: 'Equip Build', pending: 'Equipping…', success: 'Build equipped', error: 'Retry equip' }}
                icon={<CheckCircle2 className="w-3.5 h-3.5" />}
                className="px-3 h-7 rounded-lg border border-giao-hairline-strong bg-giao-input hover:bg-giao-card-hover text-giao-text text-xs font-medium flex items-center gap-1 [&_svg]:text-giao-positive giao-press cursor-pointer"
              />
            )}
          </div>
        </div>

        {/* 6-Card Equipment Row: Weapon + 5 Artifacts (container queries for sidebar layout) */}
        <div className="@container">
        <div className="grid grid-cols-2 @min-[480px]:grid-cols-3 @min-[720px]:grid-cols-6 gap-2">
          {/* Weapon Card */}
          <div className={`p-2.5 rounded-xl border text-xs space-y-1.5 ${innerBg}`}>
            <div className="flex items-center gap-2">
              <img
                src={safeWeaponIcon(weaponKey)}
                alt={weaponKey}
                className="w-9 h-9 rounded-lg bg-giao-input border border-giao-hairline object-contain p-0.5 shrink-0"
              />
              <div className="min-w-0">
                <div className="font-medium text-giao-text line-clamp-2 leading-tight" title={getWeaponName(gameNames, weaponKey, locale)}>
                  {getWeaponName(gameNames, weaponKey, locale)}
                </div>
                <div className="text-xs giao-num tabular-nums text-giao-silver mt-0.5">
                  Lv.{weaponLevel} · R{refinement}
                </div>
              </div>
            </div>
            <div className="text-xs text-giao-text-muted">
              {locale === 'chs' ? '当前武器配置' : 'Equipped Weapon'}
            </div>
          </div>

          {/* 5 Artifact Cards */}
          {allArtifactSlotKeys.map((slot) => {
            const art = artBySlot.get(slot)
            if (!art) {
              return (
                <div
                  key={slot}
                  className={`p-2.5 rounded-xl border border-dashed text-xs flex items-center justify-center text-giao-text-muted ${innerBg}`}
                >
                  {locale === 'chs' ? '未装备' : 'Empty'}
                </div>
              )
            }
            return (
              <div key={slot} className={`p-2.5 rounded-xl border text-xs space-y-1.5 ${innerBg}`}>
                <div className="flex items-center gap-2">
                  <div className="relative shrink-0">
                    <img
                      src={safeArtifactIcon(art.setKey, art.slotKey)}
                      alt={art.setKey}
                      className="w-8 h-8 rounded-lg bg-giao-input border border-giao-hairline object-contain p-0.5"
                    />
                    <span className="absolute -bottom-1 -right-1 px-1 rounded bg-giao-panel border border-giao-hairline-strong text-xs leading-tight giao-num tabular-nums text-giao-silver">
                      +{art.level}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="line-clamp-2 leading-tight font-medium text-giao-text" title={getSetName(gameNames, art.setKey, locale)}>
                      {getSetName(gameNames, art.setKey, locale)}
                    </div>

                  </div>
                </div>
                    <div className="text-xs text-giao-silver flex items-baseline justify-between gap-1 mt-0.5">
                      <span className="truncate" title={getStatName(gameNames, art.mainStatKey, locale)}><span className="sr-only">{getStatName(gameNames, art.mainStatKey, locale)}</span><span aria-hidden="true">{getShortStatName(gameNames, art.mainStatKey, locale)}</span></span>
                      <span className="giao-num font-mono tabular-nums shrink-0">{formatStatValue(art.mainStatKey, art.mainStatVal)}</span>
                    </div>
                <div className="space-y-0.5 text-xs text-giao-text-muted pt-1 border-t border-giao-hairline">
                  {art.substats.filter((s) => s.key).map((s, idx) => (
                    <div key={idx} className="flex justify-between gap-1.5">
                      <span className="truncate" title={getStatName(gameNames, s.key, locale)}>{getShortStatName(gameNames, s.key, locale)}</span>
                      <span className="giao-num tabular-nums text-giao-text-secondary shrink-0">
                        +{formatStatValue(s.key, s.value)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
        </div>
      </div>

      {/* 3-Column GO-Style Dashboard (container queries for sidebar+stats widths) */}
      {sheet && (
        <div className="@container">
        <div className="grid grid-cols-1 @min-[560px]:grid-cols-2 @min-[820px]:grid-cols-3 gap-3.5 items-start">
          {/* LEFT COLUMN: Basic Stats + Moonsign + Received Team Buffs */}
          <div className="space-y-3.5">
            <div className={`rounded-xl border overflow-hidden ${cardBg}`}>
              <div className="px-3 py-2 border-b border-giao-hairline flex items-center justify-between bg-giao-panel">
                <span className="text-xs font-medium text-giao-text flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5 text-giao-silver" />
                  {locale === 'chs' ? '基础面板' : 'Basic Stats'}
                </span>
                <span className={`px-1.5 py-0.5 rounded border text-xs font-medium ${eleMeta.badge}`}>
                  {eleMeta[locale]}
                </span>
              </div>
              <div className="p-2.5 space-y-1 text-xs">
                {(
                  [
                    ['hp', locale === 'chs' ? '生命值' : 'HP', sheet.stats.hp],
                    ['atk', locale === 'chs' ? '攻击力' : 'ATK', sheet.stats.atk],
                    ['def', locale === 'chs' ? '防御力' : 'DEF', sheet.stats.def],
                    ['eleMas', locale === 'chs' ? '元素精通' : 'Elemental Mastery', sheet.stats.eleMas],
                    ['enerRech_', locale === 'chs' ? '元素充能效率' : 'Energy Recharge', sheet.stats.enerRech_],
                    ['critRate_', locale === 'chs' ? '暴击率' : 'CRIT Rate', sheet.stats.uncappedCritRate_ ?? sheet.stats.critRate_],
                    ['critDMG_', locale === 'chs' ? '暴击伤害' : 'CRIT DMG', sheet.stats.critDMG_],
                    ['heal_', locale === 'chs' ? '治疗加成' : 'Healing Bonus', sheet.stats.heal_],
                    [eleDmgMeta.key, eleDmgMeta[locale], sheet.stats[eleDmgMeta.key]],
                    ...(
                      (
                        [
                          ['pyro_dmg_', locale === 'chs' ? '火元素伤害加成' : 'Pyro DMG Bonus'],
                          ['hydro_dmg_', locale === 'chs' ? '水元素伤害加成' : 'Hydro DMG Bonus'],
                          ['electro_dmg_', locale === 'chs' ? '雷元素伤害加成' : 'Electro DMG Bonus'],
                          ['cryo_dmg_', locale === 'chs' ? '冰元素伤害加成' : 'Cryo DMG Bonus'],
                          ['anemo_dmg_', locale === 'chs' ? '风元素伤害加成' : 'Anemo DMG Bonus'],
                          ['geo_dmg_', locale === 'chs' ? '岩元素伤害加成' : 'Geo DMG Bonus'],
                          ['dendro_dmg_', locale === 'chs' ? '草元素伤害加成' : 'Dendro DMG Bonus'],
                        ] as Array<[keyof FullDamageSheetResponse['stats'], string]>
                      )
                        .filter(([k]) => k !== eleDmgMeta.key && (sheet.stats[k] ?? 0) > 0.001)
                        .map(([k, lbl]) => [k, lbl, sheet.stats[k]] as [keyof FullDamageSheetResponse['stats'], string, number])
                    ),
                    ...((sheet.stats.all_dmg_ ?? 0) > 0.0005
                      ? ([
                          [
                            'all_dmg_',
                            locale === 'chs' ? '全伤害加成' : 'All DMG Bonus',
                            sheet.stats.all_dmg_ ?? 0,
                          ],
                        ] as Array<[keyof FullDamageSheetResponse['stats'], string, number]>)
                      : []),
                    ['physical_dmg_', locale === 'chs' ? '物理伤害加成' : 'Physical DMG Bonus', sheet.stats.physical_dmg_],
                  ] as Array<[keyof FullDamageSheetResponse['stats'], string, number]>
                ).map(([k, lbl, val]) => {
                  const cmpVal =
                    k === 'critRate_'
                      ? compareSheet
                        ? (compareSheet.stats.uncappedCritRate_ ?? compareSheet.stats.critRate_)
                        : undefined
                      : compareSheet?.stats[k]
                  const diff = cmpVal !== undefined ? val - cmpVal : 0
                  const isPct = k.endsWith('_')
                  const hasDiff = cmpVal !== undefined && Math.abs(diff) >= (isPct ? 0.001 : 0.5)
                  return (
                    <div key={k} className="flex items-center justify-between gap-2 py-0.5 border-b border-giao-hairline/60 last:border-0">
                      <span className="text-giao-text-muted">{lbl}</span>
                      <div className="flex items-center gap-1.5">
                        {hasDiff && (
                          <span
                            className={`text-xs giao-num tabular-nums font-medium ${
                              diff > 0 ? 'text-giao-positive' : 'text-giao-negative'
                            }`}
                          >
                            {diff > 0 ? '+' : ''}
                            {isPct ? `${(diff * 100).toFixed(1)}%` : Math.round(diff).toLocaleString()}
                          </span>
                        )}
                        <span className="giao-num tabular-nums font-medium text-giao-text text-right">
                          {formatStatPrecise(k, val)}
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {sheet.moonsignBonus.moonsignCount >= 1 && (
              <div className={`rounded-xl border overflow-hidden ${cardBg}`}>
                <div className="px-3 py-2 border-b border-giao-hairline flex items-center justify-between bg-giao-panel">
                  <span className="text-xs font-medium text-giao-text flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-giao-silver" />
                    {locale === 'chs' ? '月兆与月曜独立乘区' : 'Moonsign & Lunar Multipliers'}
                  </span>
                  <span className="px-1.5 py-0.5 rounded border border-giao-hairline-strong bg-giao-silver/7 text-giao-silver text-xs font-medium">
                    {sheet.moonsignBonus.moonsignCount >= 2
                      ? locale === 'chs' ? '满辉' : 'Ascendant'
                      : locale === 'chs' ? '初辉' : 'Nascent'}
                  </span>
                </div>
                <div className="p-2.5 space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span className="text-giao-text-muted">{locale === 'chs' ? '基础倍率提升区' : 'Lunar Base DMG Mult'}</span>
                    <span className="giao-num tabular-nums font-medium text-giao-positive">
                      +{(sheet.moonsignBonus.lunarBaseDmg_ * 100).toFixed(1)}%
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-giao-text-muted">{locale === 'chs' ? '月感电总增伤' : 'Total Lunar-Charged DMG Bonus'}</span>
                    <span className="giao-num tabular-nums font-medium text-giao-positive">
                      +{(sheet.moonsignBonus.lunarChargedDmg_ * 100).toFixed(1)}%
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-giao-text-muted">{locale === 'chs' ? '濯升独立乘区' : 'Special DMG Bonus'}</span>
                    <span className="giao-num tabular-nums font-medium text-giao-positive">
                      +{(sheet.moonsignBonus.lunarSpecialDmg_ * 100).toFixed(1)}%
                    </span>
                  </div>
                </div>
              </div>
            )}

            {sheet.receivedTeamBuffs.length > 0 && (
              <div className={`rounded-xl border overflow-hidden ${cardBg}`}>
                <div className="px-3 py-2 border-b border-giao-hairline flex items-center justify-between bg-giao-panel">
                  <span className="text-xs font-medium text-giao-text flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5 text-giao-silver" />
                    {locale === 'chs' ? '收到队伍加成' : 'Received Team Buffs'}
                  </span>
                </div>
                <div className="p-2.5 space-y-1 text-xs">
                  {sheet.receivedTeamBuffs.map((b) => (
                    <div key={b.stat} className="flex items-center justify-between py-0.5 border-b border-giao-hairline/60 last:border-0">
                      <span className="text-giao-text-secondary">
                        {b.stat === 'all_dmg_'
                          ? locale === 'chs'
                            ? '全伤害加成'
                            : 'All DMG Bonus'
                          : getStatName(gameNames, b.stat, locale)}
                      </span>
                      <span className="giao-num tabular-nums font-medium text-giao-positive text-right">
                        +{formatStatPrecise(b.stat, b.delta)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* MIDDLE COLUMN: Transformative Reactions + Burst + Passives & Constellations */}
          <div className="space-y-3.5">
            {sheet.reactions.length > 0 && (
              <div className={`rounded-xl border overflow-hidden ${cardBg}`}>
                <div className="px-3 py-2 border-b border-giao-hairline flex items-center justify-between bg-giao-panel">
                  <span className="text-xs font-medium text-giao-text flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-giao-silver" />
                    {locale === 'chs' ? '剧变与月曜反应伤害' : 'Transformative Reactions'}
                  </span>
                </div>
                <div className="p-2.5 space-y-1 text-xs">
                  {sheet.reactions.map((r) => {
                    const colorClass = r.key === 'lunarcharged' ? 'text-giao-text font-medium' : 'text-giao-text-secondary'
                    return (
                      <div key={r.key} className="flex items-center justify-between py-0.5 border-b border-giao-hairline/60 last:border-0">
                        <span className={`inline-flex items-center gap-2 ${colorClass}`}>
                          <EleDot element={r.element} />
                          {locale === 'chs' ? r.labelChs : r.labelEn}
                        </span>
                        <span className="giao-num tabular-nums font-medium text-giao-text text-right">{formatDmg(r.value)}</span>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {GROUP_SECTIONS.filter((s) => s.column === 'mid').map(renderFormulaCard)}
          </div>

          {/* RIGHT COLUMN: Normal / Charged / Plunging / Skill */}
          <div className="space-y-3.5">
            {GROUP_SECTIONS.filter((s) => s.column === 'right').map(renderFormulaCard)}
            {sheet.formulas.length === 0 && (
              <div className={`p-6 rounded-xl border text-center text-xs text-giao-text-muted ${cardBg}`}>
                <Swords className="w-5 h-5 mx-auto mb-1 text-giao-text-muted" />
                {locale === 'chs' ? '暂无可展示的技能伤害公式' : 'No damage formulas available'}
              </div>
            )}
          </div>
        </div>
        </div>
      )}
    </div>
  )
}
