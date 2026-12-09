import React, { useMemo, useState } from 'react'
import { Plus, RotateCcw, Search, Sparkles, X } from 'lucide-react'
import type { CustomBonusBuffs, UiLocale } from '@giao/go-bridge'
import { useEscapeClose } from '../../utils/useEscapeClose'

export interface BonusStatDef {
  key: keyof CustomBonusBuffs
  group: 'basic' | 'dmg' | 'enemy' | 'reaction'
  chs: string
  en: string
  isPercent: boolean
  colorClass?: string
}

export const BONUS_STAT_DEFS: BonusStatDef[] = [
  // Basic Stats
  { key: 'hp', group: 'basic', chs: '生命值', en: 'Flat HP', isPercent: false },
  { key: 'hp_', group: 'basic', chs: '生命值 %', en: 'HP %', isPercent: true },
  { key: 'atk', group: 'basic', chs: '攻击力', en: 'Flat ATK', isPercent: false },
  { key: 'atk_', group: 'basic', chs: '攻击力 %', en: 'ATK %', isPercent: true },
  { key: 'def', group: 'basic', chs: '防御力', en: 'Flat DEF', isPercent: false },
  { key: 'def_', group: 'basic', chs: '防御力 %', en: 'DEF %', isPercent: true },
  { key: 'eleMas', group: 'basic', chs: '元素精通', en: 'Elemental Mastery', isPercent: false },
  { key: 'enerRech_', group: 'basic', chs: '元素充能效率 %', en: 'Energy Recharge %', isPercent: true },
  { key: 'critRate_', group: 'basic', chs: '暴击率 %', en: 'CRIT Rate %', isPercent: true, colorClass: 'text-giao-silver' },
  { key: 'critDMG_', group: 'basic', chs: '暴击伤害 %', en: 'CRIT DMG %', isPercent: true, colorClass: 'text-giao-silver' },
  { key: 'heal_', group: 'basic', chs: '治疗加成 %', en: 'Healing Bonus %', isPercent: true },

  // Elemental & Talent DMG Bonuses
  { key: 'dmg_', group: 'dmg', chs: '全伤害加成 %', en: 'All DMG Bonus %', isPercent: true },
  { key: 'pyro_dmg_', group: 'dmg', chs: '火元素伤害加成 %', en: 'Pyro DMG Bonus %', isPercent: true, colorClass: 'text-giao-pyro-soft' },
  { key: 'hydro_dmg_', group: 'dmg', chs: '水元素伤害加成 %', en: 'Hydro DMG Bonus %', isPercent: true, colorClass: 'text-giao-hydro-soft' },
  { key: 'electro_dmg_', group: 'dmg', chs: '雷元素伤害加成 %', en: 'Electro DMG Bonus %', isPercent: true, colorClass: 'text-giao-electro-soft' },
  { key: 'cryo_dmg_', group: 'dmg', chs: '冰元素伤害加成 %', en: 'Cryo DMG Bonus %', isPercent: true, colorClass: 'text-giao-cryo-soft' },
  { key: 'anemo_dmg_', group: 'dmg', chs: '风元素伤害加成 %', en: 'Anemo DMG Bonus %', isPercent: true, colorClass: 'text-giao-anemo-soft' },
  { key: 'geo_dmg_', group: 'dmg', chs: '岩元素伤害加成 %', en: 'Geo DMG Bonus %', isPercent: true, colorClass: 'text-giao-geo-soft' },
  { key: 'dendro_dmg_', group: 'dmg', chs: '草元素伤害加成 %', en: 'Dendro DMG Bonus %', isPercent: true, colorClass: 'text-giao-dendro-soft' },
  { key: 'physical_dmg_', group: 'dmg', chs: '物理伤害加成 %', en: 'Physical DMG Bonus %', isPercent: true },
  { key: 'normal_dmg_', group: 'dmg', chs: '普通攻击伤害加成 %', en: 'Normal ATK DMG %', isPercent: true },
  { key: 'charged_dmg_', group: 'dmg', chs: '重击伤害加成 %', en: 'Charged ATK DMG %', isPercent: true },
  { key: 'plunging_dmg_', group: 'dmg', chs: '下落攻击伤害加成 %', en: 'Plunging ATK DMG %', isPercent: true },
  { key: 'skill_dmg_', group: 'dmg', chs: '元素战技伤害加成 %', en: 'Elemental Skill DMG %', isPercent: true },
  { key: 'burst_dmg_', group: 'dmg', chs: '元素爆发伤害加成 %', en: 'Elemental Burst DMG %', isPercent: true },

  // Enemy Debuffs
  { key: 'enemyResRed_', group: 'enemy', chs: '敌人全抗性降低 %', en: 'Enemy All RES Shred %', isPercent: true },
  { key: 'pyro_enemyResRed_', group: 'enemy', chs: '敌人火抗降低 %', en: 'Enemy Pyro RES Shred %', isPercent: true, colorClass: 'text-giao-pyro-soft' },
  { key: 'hydro_enemyResRed_', group: 'enemy', chs: '敌人水抗降低 %', en: 'Enemy Hydro RES Shred %', isPercent: true, colorClass: 'text-giao-hydro-soft' },
  { key: 'electro_enemyResRed_', group: 'enemy', chs: '敌人雷抗降低 %', en: 'Enemy Electro RES Shred %', isPercent: true, colorClass: 'text-giao-electro-soft' },
  { key: 'cryo_enemyResRed_', group: 'enemy', chs: '敌人冰抗降低 %', en: 'Enemy Cryo RES Shred %', isPercent: true, colorClass: 'text-giao-cryo-soft' },
  { key: 'anemo_enemyResRed_', group: 'enemy', chs: '敌人风抗降低 %', en: 'Enemy Anemo RES Shred %', isPercent: true, colorClass: 'text-giao-anemo-soft' },
  { key: 'geo_enemyResRed_', group: 'enemy', chs: '敌人岩抗降低 %', en: 'Enemy Geo RES Shred %', isPercent: true, colorClass: 'text-giao-geo-soft' },
  { key: 'dendro_enemyResRed_', group: 'enemy', chs: '敌人草抗降低 %', en: 'Enemy Dendro RES Shred %', isPercent: true, colorClass: 'text-giao-dendro-soft' },
  { key: 'physical_enemyResRed_', group: 'enemy', chs: '敌人物抗降低 %', en: 'Enemy Physical RES Shred %', isPercent: true },
  { key: 'enemyDefRed_', group: 'enemy', chs: '敌人防御力降低 %', en: 'Enemy DEF Reduction %', isPercent: true },
  { key: 'enemyDefIgn_', group: 'enemy', chs: '无视敌人防御力 %', en: 'Ignore Enemy DEF %', isPercent: true },

  // Reaction DMG & CRIT Bonuses
  { key: 'vaporize_dmg_', group: 'reaction', chs: '蒸发反应增伤 %', en: 'Vaporize DMG Bonus %', isPercent: true },
  { key: 'melt_dmg_', group: 'reaction', chs: '融化反应增伤 %', en: 'Melt DMG Bonus %', isPercent: true },
  { key: 'overloaded_dmg_', group: 'reaction', chs: '超载伤害加成 %', en: 'Overloaded DMG Bonus %', isPercent: true },
  { key: 'electroCharged_dmg_', group: 'reaction', chs: '感电伤害加成 %', en: 'Electro-Charged DMG %', isPercent: true },
  { key: 'lunarCharged_dmg_', group: 'reaction', chs: '月感电伤害加成 %', en: 'Lunar-Charged DMG %', isPercent: true },
  { key: 'superconduct_dmg_', group: 'reaction', chs: '超导伤害加成 %', en: 'Superconduct DMG %', isPercent: true },
  { key: 'swirl_dmg_', group: 'reaction', chs: '扩散伤害加成 %', en: 'Swirl DMG Bonus %', isPercent: true },
  { key: 'burning_dmg_', group: 'reaction', chs: '燃烧伤害加成 %', en: 'Burning DMG Bonus %', isPercent: true },
  { key: 'bloom_dmg_', group: 'reaction', chs: '绽放伤害加成 %', en: 'Bloom DMG Bonus %', isPercent: true },
  { key: 'burgeon_dmg_', group: 'reaction', chs: '烈绽放伤害加成 %', en: 'Burgeon DMG Bonus %', isPercent: true },
  { key: 'hyperbloom_dmg_', group: 'reaction', chs: '超绽放伤害加成 %', en: 'Hyperbloom DMG %', isPercent: true },
  { key: 'lunarBloom_dmg_', group: 'reaction', chs: '月绽放伤害加成 %', en: 'Lunar-Bloom DMG %', isPercent: true },
  { key: 'lunarCrystallize_dmg_', group: 'reaction', chs: '月结晶伤害加成 %', en: 'Lunar-Crystallize DMG %', isPercent: true },
  { key: 'lunarCharged_critRate_', group: 'reaction', chs: '月感电暴击率 %', en: 'Lunar-Charged CRIT Rate %', isPercent: true },
  { key: 'lunarCharged_critDMG_', group: 'reaction', chs: '月感电暴击伤害 %', en: 'Lunar-Charged CRIT DMG %', isPercent: true },
  { key: 'bloom_critRate_', group: 'reaction', chs: '绽放暴击率 %', en: 'Bloom CRIT Rate %', isPercent: true },
  { key: 'bloom_critDMG_', group: 'reaction', chs: '绽放暴击伤害 %', en: 'Bloom CRIT DMG %', isPercent: true },
  { key: 'burgeon_critRate_', group: 'reaction', chs: '烈绽放暴击率 %', en: 'Burgeon CRIT Rate %', isPercent: true },
  { key: 'burgeon_critDMG_', group: 'reaction', chs: '烈绽放暴击伤害 %', en: 'Burgeon CRIT DMG %', isPercent: true },
  { key: 'hyperbloom_critRate_', group: 'reaction', chs: '超绽放暴击率 %', en: 'Hyperbloom CRIT Rate %', isPercent: true },
  { key: 'hyperbloom_critDMG_', group: 'reaction', chs: '超绽放暴击伤害 %', en: 'Hyperbloom CRIT DMG %', isPercent: true },
  { key: 'lunarBloom_critRate_', group: 'reaction', chs: '月绽放暴击率 %', en: 'Lunar-Bloom CRIT Rate %', isPercent: true },
  { key: 'lunarBloom_critDMG_', group: 'reaction', chs: '月绽放暴击伤害 %', en: 'Lunar-Bloom CRIT DMG %', isPercent: true },
  { key: 'lunarCrystallize_critRate_', group: 'reaction', chs: '月结晶暴击率 %', en: 'Lunar-Crystallize CRIT Rate %', isPercent: true },
  { key: 'lunarCrystallize_critDMG_', group: 'reaction', chs: '月结晶暴击伤害 %', en: 'Lunar-Crystallize CRIT DMG %', isPercent: true },
  // Stellar Reaction DMG% & CRIT + Independent Lunar/Stellar Base DMG & Elevation Buckets
  { key: 'stellarConduct_dmg_', group: 'reaction', chs: '星超导伤害加成 %', en: 'Stellar-Conduct DMG %', isPercent: true },
  { key: 'stellarSwirl_dmg_', group: 'reaction', chs: '星扩散伤害加成 %', en: 'Stellar Swirl DMG %', isPercent: true },
  { key: 'stellarConduct_critRate_', group: 'reaction', chs: '星超导暴击率 %', en: 'Stellar-Conduct CRIT Rate %', isPercent: true },
  { key: 'stellarConduct_critDMG_', group: 'reaction', chs: '星超导暴击伤害 %', en: 'Stellar-Conduct CRIT DMG %', isPercent: true },
  { key: 'stellarSwirl_critRate_', group: 'reaction', chs: '星扩散暴击率 %', en: 'Stellar Swirl CRIT Rate %', isPercent: true },
  { key: 'stellarSwirl_critDMG_', group: 'reaction', chs: '星扩散暴击伤害 %', en: 'Stellar Swirl CRIT DMG %', isPercent: true },
  { key: 'lunarCharged_baseDmg_', group: 'reaction', chs: '月感电基础伤害提高 % (基础区)', en: 'Lunar-Charged Base DMG %', isPercent: true },
  { key: 'lunarBloom_baseDmg_', group: 'reaction', chs: '月绽放基础伤害提高 % (基础区)', en: 'Lunar-Bloom Base DMG %', isPercent: true },
  { key: 'lunarCrystallize_baseDmg_', group: 'reaction', chs: '月结晶基础伤害提高 % (基础区)', en: 'Lunar-Crystallize Base DMG %', isPercent: true },
  { key: 'stellarConduct_baseDmg_', group: 'reaction', chs: '星超导基础伤害提高 % (基础区)', en: 'Stellar-Conduct Base DMG %', isPercent: true },
  { key: 'stellarSwirl_baseDmg_', group: 'reaction', chs: '星扩散基础伤害提高 % (基础区)', en: 'Stellar Swirl Base DMG %', isPercent: true },
  { key: 'lunarCharged_specialDmg_', group: 'reaction', chs: '月感电擢升 % (独立乘区)', en: 'Lunar-Charged Elevation %', isPercent: true },
  { key: 'lunarBloom_specialDmg_', group: 'reaction', chs: '月绽放擢升 % (独立乘区)', en: 'Lunar-Bloom Elevation %', isPercent: true },
  { key: 'lunarCrystallize_specialDmg_', group: 'reaction', chs: '月结晶擢升 % (独立乘区)', en: 'Lunar-Crystallize Elevation %', isPercent: true },
  { key: 'stellarConduct_specialDmg_', group: 'reaction', chs: '星超导擢升 % (独立乘区)', en: 'Stellar-Conduct Elevation %', isPercent: true },
  { key: 'stellarSwirl_specialDmg_', group: 'reaction', chs: '星扩散擢升 % (独立乘区)', en: 'Stellar Swirl Elevation %', isPercent: true },
]

const GROUP_META: Array<{ id: BonusStatDef['group']; chs: string; en: string }> = [
  { id: 'basic', chs: '基础属性', en: 'Basic Stats' },
  { id: 'dmg', chs: '元素与技能增伤', en: 'Elemental & Talent DMG' },
  { id: 'enemy', chs: '敌人减抗与减防', en: 'Enemy Debuffs' },
  { id: 'reaction', chs: '反应增伤与反应双暴', en: 'Reaction DMG & CRIT' },
]

interface BonusStatsBarProps {
  locale: UiLocale
  customBuffs: CustomBonusBuffs
  onChange: (next: CustomBonusBuffs) => void
  compact?: boolean
}

interface BonusStatNumericInputProps {
  value: number
  onCommit: (next: number) => void
  autoFocus?: boolean
  label?: string
}

function BonusStatNumericInput({ value, onCommit, autoFocus=false, label }: BonusStatNumericInputProps) {
  const [draft, setDraft] = useState<string>(() => (Number.isFinite(value) ? String(value) : '0'))
  const [editing, setEditing] = useState(false)

  const shown = editing ? draft : Number.isFinite(value) ? String(value) : '0'

  return (
    <input
      type="text"
      autoFocus={autoFocus}
      aria-label={label}
      inputMode="decimal"
      value={shown}
      onFocus={(e) => {
        setEditing(true)
        setDraft(Number.isFinite(value) ? String(value) : '0')
        e.currentTarget.select()
      }}
      onChange={(e) => {
        const raw = e.target.value
        setDraft(raw)
        if (raw === '' || raw === '-' || raw === '.' || raw === '-.') return
        const n = Number(raw)
        if (Number.isFinite(n)) onCommit(n)
      }}
      onBlur={() => {
        setEditing(false)
        const n = Number(draft)
        const finalVal = Number.isFinite(n) ? n : 0
        setDraft(String(finalVal))
        onCommit(finalVal)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
      }}
      className="no-spinner w-16 px-1.5 py-0.5 rounded-md border border-giao-hairline-strong bg-giao-canvas text-right giao-num text-xs text-giao-text focus:border-giao-primary focus:outline-none"
    />
  )
}

export const BonusStatsBar: React.FC<BonusStatsBarProps> = ({
  locale,
  customBuffs,
  onChange,
  compact = false,
}) => {
  const [pickerOpen, setPickerOpen] = useState(false)
  const [query, setQuery] = useState('')
  useEscapeClose(pickerOpen, () => setPickerOpen(false))

  const activeEntries = useMemo(
    () =>
      BONUS_STAT_DEFS.filter((def) => customBuffs[def.key] !== undefined),
    [customBuffs]
  )

  const filteredByGroup = useMemo(() => {
    const q = query.trim().toLowerCase()
    return GROUP_META.map((grp) => ({
      ...grp,
      items: BONUS_STAT_DEFS.filter((d) => {
        if (d.group !== grp.id) return false
        if (!q) return true
        return (
          d.chs.toLowerCase().includes(q) ||
          d.en.toLowerCase().includes(q) ||
          String(d.key).toLowerCase().includes(q)
        )
      }),
    })).filter((g) => g.items.length > 0)
  }, [query])

  const setStatValue = (key: keyof CustomBonusBuffs, val: number | undefined) => {
    const next = { ...customBuffs }
    if (val === undefined) {
      delete next[key]
    } else {
      next[key] = val
    }
    onChange(next)
  }

  const cardBg = 'bg-giao-card border-giao-hairline'

  return (
    <div className={`${compact ? 'p-3' : 'p-3.5'} rounded-xl border space-y-2 ${cardBg}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-giao-silver">
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span>{locale === 'chs' ? '额外自定义增益' : 'Bonus Stats'}</span>
          {activeEntries.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-giao-silver/7 text-giao-silver giao-num text-xs">
              {activeEntries.length}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {activeEntries.length > 0 && (
            <button
              type="button"
              onClick={() => onChange({})}
              title={locale === 'chs' ? '清空全部额外 Buff' : 'Clear all bonus stats'}
              className="p-1 rounded-lg border border-giao-hairline-strong/80 text-giao-text-muted hover:text-white cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="px-2.5 py-1 rounded-lg bg-giao-input hover:bg-giao-card-hover border border-giao-hairline-strong text-giao-text text-xs font-medium flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            <span>{locale === 'chs' ? '添加额外 Buff' : 'Add Bonus'}</span>
          </button>
        </div>
      </div>

      {activeEntries.length === 0 ? (
        <p className="text-xs text-giao-text-muted leading-relaxed">
          {locale === 'chs'
            ? '点击「添加额外 Buff」可随时补充精通（如教官 +120）、增伤、减抗、无视防御或月曜/反应加成，实时参与伤害计算与求解。'
            : 'Click Add Bonus to inject extra EM, DMG%, RES shred, DEF ignore, or reaction bonuses.'}
        </p>
      ) : (
        <div className="space-y-1.5">
          {activeEntries.map((def) => {
            const val = customBuffs[def.key] ?? 0
            return (
              <div
                key={String(def.key)}
                className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-xl bg-giao-panel/80 border border-giao-hairline text-xs"
              >
                <span className={`truncate font-medium ${def.colorClass ?? 'text-giao-text-secondary'}`}>
                  {def[locale]}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <BonusStatNumericInput
                    value={Number.isFinite(val) ? val : 0}
                    onCommit={(n) => setStatValue(def.key, n)}
                  />
                  {def.isPercent && <span className="text-xs text-giao-text-muted">%</span>}
                  <button
                    type="button"
                    onClick={() => setStatValue(def.key, undefined)}
                    title={locale === 'chs' ? '移除' : 'Remove'}
                    className="p-0.5 text-giao-text-muted hover:text-giao-negative cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {pickerOpen && (
        <div
          className="giao-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm"
          onClick={() => setPickerOpen(false)}
        >
          <div
            className="giao-modal-panel flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-giao-hairline-strong bg-giao-card shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-giao-hairline px-5 py-3.5">
              <div>
                <h3 className="text-sm font-semibold text-giao-text">
                  {locale === 'chs' ? '添加额外自定义增益' : 'Add Bonus Stats'}
                </h3>
                <p className="text-xs text-giao-text-muted">
                  {locale === 'chs'
                    ? '点选属性后直接在这里填写数值，关闭后保留设置。'
                    : 'Select a stat and enter its value here; closing keeps your settings.'}
                </p>
              </div>
              <button
                type="button"
                aria-label={locale==='chs'?'关闭额外Buff':'Close bonus picker'}
                onClick={() => setPickerOpen(false)}
                className="rounded-lg p-1.5 text-giao-text-muted hover:bg-giao-input hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-giao-hairline px-5 py-2.5 bg-giao-canvas/50">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-giao-text-muted" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={locale === 'chs' ? '搜索属性：如 精通、水伤、减抗、无视防御、蒸发、月绽放...' : 'Search bonus stat...'}
                  className="w-full rounded-xl border border-giao-hairline-strong bg-giao-panel py-1.5 pl-8 pr-3 text-xs text-giao-text-secondary placeholder:text-giao-text-muted focus:border-giao-primary focus:outline-none"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredByGroup.map((grp) => (
                <div key={grp.id} className="rounded-xl border border-giao-hairline bg-giao-panel/50 p-3 space-y-2">
                  <div className="text-xs font-semibold text-giao-text-secondary border-b border-giao-hairline pb-1.5">
                    {grp[locale]}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {grp.items.map((def) => {
                      const active = customBuffs[def.key] !== undefined
                      return (
                        <div key={String(def.key)} className="px-2.5 py-2 rounded-lg border border-giao-hairline-strong bg-giao-canvas/70 space-y-2">
                          <button type="button" onClick={()=>{if(!active)setStatValue(def.key,0)}} className={`w-full text-left text-xs font-medium ${active?'text-giao-text':'text-giao-text-secondary'}`}>
                            {def[locale]} {active?'✓':''}
                          </button>
                          {active&&<div className="flex items-center gap-2"><label className="text-xs text-giao-text-muted">{locale==='chs'?'数值':'Value'} <BonusStatNumericInput autoFocus label={`${def[locale]} ${locale==='chs'?'数值':'value'}`} value={customBuffs[def.key]??0} onCommit={v=>setStatValue(def.key,v)}/>{def.isPercent?' %':''}</label><button type="button" onClick={()=>setStatValue(def.key,undefined)} className="text-xs text-giao-negative-soft">{locale==='chs'?'移除':'Remove'}</button></div>}
                        </div>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
