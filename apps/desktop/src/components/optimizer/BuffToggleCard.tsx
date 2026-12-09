import { BuffPreviewVisibility } from './BuffPreviewVisibility'
import React, { useState, useContext, useEffect, useRef, useId } from 'react'
import { ChevronDown, ChevronUp, Info, Lock, X } from 'lucide-react'
import { AnchoredPopover } from '../common/AnchoredPopover'
import { PrecisionSelect } from '../common/PrecisionSelect'
import {
  getCondDescription,
  type BuffDeltaStatKey,
  type BuffImpactPreview,
  type GameNamesBundle,
  type LocalizedConditionalDef,
  type UiLocale,
} from '@giao/go-bridge'

const STAT_SHORT_LABEL: Partial<Record<BuffDeltaStatKey, { chs: string; en: string; pct?: boolean }>> = {
  vaporize_dmg_: {chs:'蒸发增伤',en:'Vaporize bonus',pct:true},
  melt_dmg_: {chs:'融化增伤',en:'Melt bonus',pct:true},
  aggravate_dmg_: {chs:'超激化增伤',en:'Aggravate bonus',pct:true},
  spread_dmg_: {chs:'蔓激化增伤',en:'Spread bonus',pct:true},
  overloaded_dmg_: {chs:'超载增伤',en:'Overloaded bonus',pct:true},
  electrocharged_dmg_: {chs:'感电增伤',en:'Electro-Charged bonus',pct:true},
  superconduct_dmg_: {chs:'超导增伤',en:'Superconduct bonus',pct:true},
  shattered_dmg_: {chs:'碎冰增伤',en:'Shatter bonus',pct:true},
  burning_dmg_: {chs:'燃烧增伤',en:'Burning bonus',pct:true},
  bloom_dmg_: {chs:'绽放增伤',en:'Bloom bonus',pct:true},
  burgeon_dmg_: {chs:'烈绽放增伤',en:'Burgeon bonus',pct:true},
  hyperbloom_dmg_: {chs:'超绽放增伤',en:'Hyperbloom bonus',pct:true},
  swirl_pyro_dmg_: {chs:'火扩散增伤',en:'Pyro Swirl bonus',pct:true},
  swirl_hydro_dmg_: {chs:'水扩散增伤',en:'Hydro Swirl bonus',pct:true},
  swirl_electro_dmg_: {chs:'雷扩散增伤',en:'Electro Swirl bonus',pct:true},
  swirl_cryo_dmg_: {chs:'冰扩散增伤',en:'Cryo Swirl bonus',pct:true},
  atkSPD_: {chs:'攻击速度',en:'ATK SPD',pct:true},
  moveSPD_: {chs:'移动速度',en:'Movement SPD',pct:true},
  shield_: {chs:'护盾强效',en:'Shield strength',pct:true},
  incHeal_: {chs:'受治疗加成',en:'Incoming healing',pct:true},
  hp: { chs: '生命', en: 'HP' },
  hp_: { chs: '生命', en: 'HP', pct: true },
  atk: { chs: '攻击', en: 'ATK' },
  atk_: { chs: '攻击', en: 'ATK', pct: true },
  def: { chs: '防御', en: 'DEF' },
  def_: { chs: '防御', en: 'DEF', pct: true },
  eleMas: { chs: '精通', en: 'EM' },
  enerRech_: { chs: '充能', en: 'ER', pct: true },
  critRate_: { chs: '暴击', en: 'CR', pct: true },
  uncappedCritRate_: { chs: '暴击(未封顶)', en: 'Raw CR', pct: true },
  critDMG_: { chs: '暴伤', en: 'CD', pct: true },
  heal_: { chs: '治疗', en: 'Heal', pct: true },
  pyro_dmg_: { chs: '火伤', en: 'Pyro', pct: true },
  hydro_dmg_: { chs: '水伤', en: 'Hydro', pct: true },
  electro_dmg_: { chs: '雷伤', en: 'Electro', pct: true },
  cryo_dmg_: { chs: '冰伤', en: 'Cryo', pct: true },
  anemo_dmg_: { chs: '风伤', en: 'Anemo', pct: true },
  geo_dmg_: { chs: '岩伤', en: 'Geo', pct: true },
  dendro_dmg_: { chs: '草伤', en: 'Dendro', pct: true },
  physical_dmg_: { chs: '物伤', en: 'Phys', pct: true },
  all_dmg_: { chs: '全伤', en: 'All DMG', pct: true },
  pyro_enemyRes_: { chs: '火抗', en: 'Pyro RES', pct: true },
  hydro_enemyRes_: { chs: '水抗', en: 'Hydro RES', pct: true },
  electro_enemyRes_: { chs: '雷抗', en: 'Electro RES', pct: true },
  cryo_enemyRes_: { chs: '冰抗', en: 'Cryo RES', pct: true },
  anemo_enemyRes_: { chs: '风抗', en: 'Anemo RES', pct: true },
  geo_enemyRes_: { chs: '岩抗', en: 'Geo RES', pct: true },
  dendro_enemyRes_: { chs: '草抗', en: 'Dendro RES', pct: true },
  physical_enemyRes_: { chs: '物抗', en: 'Phys RES', pct: true },
  lunarcharged_dmg_: { chs: '月感电增伤', en: 'Lunar-Charged', pct: true },
  lunarbloom_dmg_: { chs: '月绽放增伤', en: 'Lunar-Bloom', pct: true },
  lunarcrystallize_dmg_: { chs: '月结晶增伤', en: 'Lunar-Cryst', pct: true },
  stellarconduct_dmg_: { chs: '星超导增伤', en: 'Stellar-Cond', pct: true },
  stellarswirl_dmg_: { chs: '星扩散增伤', en: 'Stellar-Swirl', pct: true },
  lunarcharged_critDMG_: { chs: '月感电暴伤', en: 'LC CD', pct: true },
  lunarbloom_critDMG_: { chs: '月绽放暴伤', en: 'LB CD', pct: true },
  lunarcrystallize_critDMG_: { chs: '月结晶暴伤', en: 'LCr CD', pct: true },
  stellarconduct_critDMG_: { chs: '星超导暴伤', en: 'SC CD', pct: true },
  stellarswirl_critDMG_: { chs: '星扩散暴伤', en: 'SS CD', pct: true },
  lunarcharged_dmgInc: { chs: '月感电基础附加', en: 'LC Flat Inc' },
  lunarbloom_dmgInc: { chs: '月绽放基础附加', en: 'LB Flat Inc' },
  lunarcrystallize_dmgInc: { chs: '月结晶基础附加', en: 'LCr Flat Inc' },
  stellarconduct_dmgInc: { chs: '星超导基础附加', en: 'SC Flat Inc' },
  stellarswirl_dmgInc: { chs: '星扩散基础附加', en: 'SS Flat Inc' },
  normal_dmg_: { chs: '普攻增伤', en: 'Normal DMG', pct: true },
  charged_dmg_: { chs: '重击增伤', en: 'Charged DMG', pct: true },
  plunging_dmg_: { chs: '下落增伤', en: 'Plunge DMG', pct: true },
  skill_dmg_: { chs: '战技增伤', en: 'Skill DMG', pct: true },
  burst_dmg_: { chs: '爆发增伤', en: 'Burst DMG', pct: true },
  normal_critRate_: { chs: '普攻暴击', en: 'Normal CR', pct: true },
  charged_critRate_: { chs: '重击暴击', en: 'Charged CR', pct: true },
  plunging_critRate_: { chs: '下落暴击', en: 'Plunge CR', pct: true },
  skill_critRate_: { chs: '战技暴击', en: 'Skill CR', pct: true },
  burst_critRate_: { chs: '爆发暴击', en: 'Burst CR', pct: true },
  normal_critDMG_: { chs: '普攻暴伤', en: 'Normal CD', pct: true },
  charged_critDMG_: { chs: '重击暴伤', en: 'Charged CD', pct: true },
  plunging_critDMG_: { chs: '下落暴伤', en: 'Plunge CD', pct: true },
  skill_critDMG_: { chs: '战技暴伤', en: 'Skill CD', pct: true },
  burst_critDMG_: { chs: '爆发暴伤', en: 'Burst CD', pct: true },
  enemyDefRed_: { chs: '敌人减防', en: 'DEF Shred', pct: true },
  enemyDefIgn_: { chs: '无视防御', en: 'DEF Ignore', pct: true },
}

// Scoped bonuses belong on trigger cards, never in the generic character panel.
function scopedStatLabel(stat: string): {chs:string;en:string;pct:boolean} | undefined {
  const scopes: Record<string,[string,string]> = {pyro:['火伤','Pyro'],hydro:['水伤','Hydro'],electro:['雷伤','Electro'],cryo:['冰伤','Cryo'],anemo:['风伤','Anemo'],geo:['岩伤','Geo'],dendro:['草伤','Dendro'],physical:['物理','Physical'],elemental:['元素','Elemental'],normal:['普攻','Normal'],charged:['重击','Charged'],plunging:['下落','Plunge'],skill:['战技','Skill'],burst:['爆发','Burst'],lunarcharged:['月感电','Lunar-Charged'],lunarbloom:['月绽放','Lunar-Bloom'],lunarcrystallize:['月结晶','Lunar-Crystallize'],stellarconduct:['星超导','Stellar-Conduct'],stellarswirl:['星扩散','Stellar-Swirl']}
  const match = /^(.*)_(critRate_|critDMG_|dmgInc|dmg_)$/.exec(stat)
  if(!match) return undefined
  const parts = match[1]!.split('_').map(s=>scopes[s])
  if(parts.some(p=>!p)) return undefined
  const suffix: Record<string,[string,string]> = {critRate_:['暴击率','CR'],critDMG_:['暴击伤害','CD'],dmgInc:['基础附加','Flat DMG'],dmg_:['增伤','DMG Bonus']}
  const end=suffix[match[2]!]!
  return {chs:parts.map(p=>p![0]).join('·')+end[0],en:parts.map(p=>p![1]).join(' ')+ ' '+end[1],pct:match[2]!=='dmgInc'}
}

export function formatImpactSummary(
  impact: BuffImpactPreview | undefined,
  locale: UiLocale
): { statTags: string[]; dmgTag: string | null } {
  if (!impact) return { statTags: [], dmgTag: null }
  const statTags = impact.statDeltas.map(({ stat, delta }) => {
    const meta = STAT_SHORT_LABEL[stat] ?? scopedStatLabel(stat) ?? {
      chs: stat,
      en: stat,
      pct: stat.endsWith('_'),
    }
    const sign = delta >= 0 ? '+' : ''
    const valStr = meta.pct ? `${(delta * 100).toFixed(1)}%` : `${Math.round(delta).toLocaleString()}`
    return `${meta[locale]} ${sign}${valStr}`
  })
  const dmgTag =
    Math.abs(impact.targetDeltaPct) >= 0.05
      ? `${locale === 'chs' ? '目标' : 'DMG'} ${impact.targetDeltaPct >= 0 ? '+' : ''}${impact.targetDeltaPct.toFixed(1)}%`
      : null
  return { statTags, dmgTag }
}

interface BuffToggleCardProps {
  def: LocalizedConditionalDef
  value: number | string | undefined
  onChange: (nextVal: number | string) => void
  impact?: BuffImpactPreview
  locale: UiLocale
  gameNames?: GameNamesBundle | null
  weaponRefinement?: number
  compact?: boolean
  sourceBadge?: string
  lockedReason?: string
}

export function BuffToggleCard({
  def,
  value,
  onChange,
  impact,
  locale,
  compact = false,
  weaponRefinement = 1,
  sourceBadge,
  lockedReason,
}: BuffToggleCardProps) {
  const [showDesc, setShowDesc] = useState(false)
  const descTrigger = useRef<HTMLButtonElement>(null), descId = useId()
  const [updating, setUpdating] = useState(false)
  const isLocked = Boolean(lockedReason)
  const prevValueRef = useRef(value)
  useEffect(() => {
    if (prevValueRef.current === value) return
    prevValueRef.current = value
    if (!impact || isLocked) {
      setUpdating(false)
      return
    }
    setUpdating(true)
    const timer = setTimeout(() => setUpdating(false), 8000)
    return () => clearTimeout(timer)
  }, [value, isLocked])
  useEffect(() => {
    setUpdating(false)
  }, [impact, isLocked])
  const visibility=useContext(BuffPreviewVisibility),cardRef=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    if(!visibility)return
    const id=`${def.sheet}:${def.name}`
    if(typeof IntersectionObserver==='undefined'){visibility(id,true);return()=>visibility(id,false)}
    let visible=false
    const observer=new IntersectionObserver(entries=>{const next=entries.some(e=>e.isIntersecting);if(next!==visible){visible=next;visibility(id,next)}},{rootMargin:'60px'})
    if(cardRef.current)observer.observe(cardRef.current)
    return()=>{observer.disconnect();if(visible)visibility(id,false)}
  },[visibility,def.sheet,def.name])

  const isSingleListToggle = def.type === 'list' && (def.list?.length ?? 0) === 1
  const singleListValue = isSingleListToggle ? def.list![0]! : ''
  const useListSelect = def.type === 'list' && (def.list?.length ?? 0) > 8

  const isActive =
    !isLocked &&
    (def.type === 'bool'
      ? Number(value ?? 0) > 0
      : isSingleListToggle
        ? Boolean(value && value !== 0 && value !== '0')
        : def.type === 'num'
          ? Number(value ?? 0) > 0
          : Boolean(value && value !== 0 && value !== '0' && value !== 'none'))

  const { statTags } = isLocked ? { statTags: [] } : formatImpactSummary(impact, locale)
  const resolvedDesc = getCondDescription(def,weaponRefinement)
  const rawDescText = resolvedDesc?.[locale] || resolvedDesc?.chs || resolvedDesc?.en || ''
  const refinementFactor=1+0.25*(Math.max(1,Math.min(5,weaponRefinement))-1)
  const descText=rawDescText
  const sunnyEffect=def.sheet==='SunnyMorningSleepIn'?({swirl:120,afterSkill:96,afterBurst:32} as Record<string,number>)[def.name]:undefined
  const weaponEffect=sunnyEffect?`${locale==='chs'?'精通':'EM'} +${sunnyEffect*refinementFactor} · ${({swirl:6,afterSkill:9,afterBurst:30} as Record<string,number>)[def.name]}${locale==='chs'?' 秒':'s'}`:undefined
  const hasDesc = Boolean(descText)
  const conciseEffectSummary = weaponEffect && statTags.length===0 ? weaponEffect :
    statTags.length===0&&impact
      ? Math.abs(impact.targetDelta)>0.001
        ? (locale==='chs'?'作用于特定技能或伤害公式，点 ⓘ 查看条件':'Affects a specific skill or damage formula; see ⓘ')
        : (locale==='chs'?'本次预览无属性变化，点 ⓘ 检查触发条件':'No stat change in this preview; see ⓘ for conditions')
      : statTags.length === 0 && hasDesc
      ? def.kind === 'weapon'
        ? locale === 'chs'
          ? '武器条件说明（按当前精炼，点右上角 ⓘ 查看原文）'
          : 'Weapon condition (scales with refinement; click ⓘ for details)'
        : (() => {
            const singleLine = descText.replace(/\s+/g, ' ').trim()
            const firstClause = singleLine.split(/[。；;\n]/)[0]?.trim() || singleLine
            return firstClause.length > 68 ? `${firstClause.slice(0, 68)}…` : firstClause
          })()
      : ''

  const cardClass = isLocked
    ? 'bg-giao-panel border-giao-hairline opacity-65'
    : isActive
      ? 'bg-giao-card border-giao-primary/45'
      : 'bg-giao-card border-giao-hairline hover:border-giao-hairline-strong'

  const handleToggle = () => {
    if (isLocked) return
    if (def.type === 'bool') {
      onChange(isActive ? 0 : 1)
    } else if (isSingleListToggle) {
      onChange(isActive ? 0 : singleListValue)
    }
  }

  return (
    <div ref={cardRef} data-buff-filter-item data-buff-active={isActive} className={`buff-toggle-card [&_button]:min-h-7 [&_button]:focus-visible:outline-2 [&_button]:focus-visible:outline-giao-primary [&_button]:focus-visible:outline-offset-2 rounded-xl border transition-colors duration-[var(--dur-hover)] ${compact ? 'p-2.5' : 'p-3'} ${cardClass}`}>
      {/* Header Row: Section Badge + Condition Label + Action Control */}
      <div className="buff-card-heading flex items-start justify-between gap-2">
        <div
          className={`min-w-0 flex-1 ${!isLocked && (def.type === 'bool' || isSingleListToggle) ? 'cursor-pointer' : ''}`}
          onClick={!isLocked && (def.type === 'bool' || isSingleListToggle) ? handleToggle : undefined}
        >
          <div className="buff-card-source flex flex-wrap items-center gap-1.5 mb-0.5">
            {sourceBadge && (
              <span className="px-1.5 py-0.5 rounded bg-giao-accent/14 border border-giao-accent/35 text-xs font-medium text-giao-accent">
                {sourceBadge}
              </span>
            )}
            {!def.label[locale].startsWith(def.sectionTitle[locale]) && <span className="text-xs font-medium text-giao-text-muted">
              {def.sectionTitle[locale]}
            </span>}
          </div>
          <div
            className={`buff-condition-label text-[13px] font-medium leading-relaxed flex items-start gap-2 ${
              isLocked
                ? 'text-giao-text-muted'
                : isActive
                  ? 'text-giao-text'
                  : 'text-giao-text-secondary'
            }`}
          >
            {isActive && !isLocked && (
              <span
                aria-hidden="true"
                className="mt-[7px] w-1.5 h-1.5 rounded-full bg-giao-primary shrink-0"
              />
            )}
            <span>{def.label[locale]}</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {hasDesc && (
            <button
              ref={descTrigger}
              type="button"
              onClick={() => setShowDesc((s) => !s)}
              aria-expanded={showDesc}
              aria-haspopup="dialog"
              aria-controls={showDesc ? descId : undefined}
              aria-label={`${locale === 'chs' ? '查看说明：' : 'Description: '}${def.label[locale]}`}
              title={locale === 'chs' ? '查看技能/效果原文说明' : 'View official description'}
              className={`p-1 rounded-md text-xs cursor-pointer transition-colors ${
                showDesc
                  ? 'amg-selected-chip border'
                  : 'text-giao-text-muted hover:text-giao-text hover:bg-giao-card-hover'
              }`}
            >
              <Info className="w-3.5 h-3.5" />
            </button>
          )}

          {isLocked ? (
            <span className="px-2 py-1 rounded-lg bg-giao-input/90 border border-giao-hairline-strong text-giao-text-muted text-xs font-medium flex items-center gap-1">
              <Lock className="w-3 h-3 text-giao-text-muted shrink-0" />
              <span>{lockedReason}</span>
            </span>
          ) : (
            (def.type === 'bool' || isSingleListToggle) && (
              <button
                type="button"
                onClick={handleToggle}
                aria-pressed={isActive}
                className={`buff-state-control px-2.5 py-1 rounded-lg text-xs font-medium border giao-press cursor-pointer ${
                  isActive
                    ? 'bg-giao-primary text-giao-primary-ink border-giao-primary'
                    : 'bg-giao-input text-giao-text-secondary border-giao-hairline-strong hover:text-giao-text hover:bg-giao-card-hover'
                }`}
              >
                {isActive ? (locale === 'chs' ? '已启用' : 'ON') : locale === 'chs' ? '未启用' : 'OFF'}
              </button>
            )
          )}
        </div>
      </div>

      {/* Numeric Slider / Input Control */}
      {!isLocked && def.type === 'num' && (
        <div className="mt-2 flex items-center gap-2">
          <input
            type="range"
            min={0}
            max={def.max ?? 10}
            step={def.intOnly === false ? 0.5 : 1}
            value={Number(value ?? 0)}
            onChange={(e) => onChange(Number(e.target.value))}
            className="amg-range flex-1"
          />
          <input
            type="number"
            min={0}
            max={def.max ?? 999}
            step={def.intOnly === false ? 0.5 : 1}
            value={Number(value ?? 0)}
            onChange={(e) => {
              const n = Number(e.target.value)
              const clamped = Math.max(0, Math.min(def.max ?? 999, Number.isFinite(n) ? n : 0))
              onChange(clamped)
            }}
            className={`w-14 px-1.5 py-0.5 rounded-lg border text-xs giao-num text-center ${
              'bg-giao-canvas border-giao-hairline-strong text-giao-primary'
            }`}
          />
          <button
            type="button"
            onClick={() => onChange(Number(value ?? 0) > 0 ? 0 : (def.max ?? 1))}
            className={`px-2 py-0.5 rounded-lg border text-xs font-medium cursor-pointer ${
              'bg-giao-input border-giao-hairline-strong text-giao-text-secondary hover:border-giao-primary'
            }`}
          >
            {Number(value ?? 0) > 0 ? (locale === 'chs' ? '清零' : '0') : locale === 'chs' ? '满层' : 'MAX'}
          </button>
        </div>
      )}

      {/* Multi-option List Precision Select */}
      {!isLocked && useListSelect && (
        <PrecisionSelect
          variant="well"
          accent={isActive}
          wrapperClassName="mt-2 w-full"
          aria-label={def.label[locale]}
          value={isActive ? String(value) : '0'}
          onChange={e => onChange(e.target.value === '0' ? 0 : e.target.value)}
        >
          <option value="0">{locale === 'chs' ? '不触发' : 'Off'}</option>
          {def.list!.map(opt => <option key={opt} value={opt}>{def.optionLabels?.[opt]?.[locale] ?? opt}</option>)}
        </PrecisionSelect>
      )}
      {!isLocked && def.type === 'list' && !isSingleListToggle && !useListSelect && def.list && (
        <div className="mt-2 flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => onChange(0)}
            className={`px-2 py-1 rounded-lg border text-xs font-medium cursor-pointer ${
              !isActive
                ? 'bg-giao-card-hover text-giao-text border-giao-hairline-strong'
                : 'bg-giao-canvas/60 border-giao-hairline text-giao-text-muted hover:text-giao-text-secondary'
            }`}
          >
            {locale === 'chs' ? '不触发' : 'Off'}
          </button>
          {def.list.map((opt) => {
            const selected = String(value ?? '') === opt
            const optLabel = def.optionLabels?.[opt]?.[locale] ?? opt
            return (
              <button
                key={opt}
                type="button"
                onClick={() => onChange(selected ? 0 : opt)}
                className={`px-2 py-1 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                  selected
                    ? 'amg-selected-chip'
                    : 'bg-giao-canvas/60 border-giao-hairline-strong text-giao-text-secondary hover:border-giao-primary/50'
                }`}
              >
                {optLabel}
              </button>
            )
          })}
        </div>
      )}

      {/* Live Real-Time Buff Value / Concise Effect Summary */}
      <div className="buff-effect-summary content-start [&>span:first-child]:basis-full [&>span:first-child]:min-h-4 mt-2 min-h-5 flex flex-wrap items-center gap-1 text-xs" aria-busy={updating}>
          <span role={updating ? 'status' : undefined} className={isActive ? 'text-giao-primary font-medium' : 'text-giao-text-muted'}>
            {updating ? (locale === 'chs' ? '效果更新中…' : 'Updating effect…') : isActive
              ? locale === 'chs'
                ? (statTags.length?'当前生效:':'条件说明:')
                : 'Active:'
              : locale === 'chs'
                ? '效果:'
                : 'Effect:'}
          </span>
          {statTags.map((tag) => (
            <span
              key={tag}
              className={`px-1.5 py-0.5 rounded giao-num ${
                isActive
                  ? 'bg-giao-primary/14 text-giao-primary border border-giao-primary/40'
                  : 'bg-giao-input/80 text-giao-text-secondary border border-giao-hairline-strong/70'
              }`}
            >
              {tag}
            </span>
          ))}
          {statTags.length === 0 && conciseEffectSummary && (
            <span
              title={descText}
              className={`buff-effect-description line-clamp-2 max-w-full px-1.5 py-0.5 rounded ${
                isActive
                  ? 'bg-giao-accent/14 text-giao-accent border border-giao-accent/35'
                  : 'bg-giao-input/70 text-giao-text-secondary border border-giao-hairline-strong/60'
              }`}
            >
              {conciseEffectSummary}
            </span>
          )}
      </div>

      {/* Collapsible Official In-Game Skill/Set Description */}
      <AnchoredPopover open={showDesc && hasDesc} anchorRef={descTrigger} onClose={() => setShowDesc(false)} label={locale === 'chs' ? '技能与效果说明' : 'Skill and effect description'} id={descId} width={420} className="giao-buff-description">
        <div className="giao-popover-heading"><strong>{def.sectionTitle[locale]}</strong><button type="button" aria-label={locale === 'chs' ? '关闭说明' : 'Close description'} onClick={() => setShowDesc(false)}><X className="w-3.5 h-3.5" /></button></div>
        <div className="text-xs leading-relaxed whitespace-pre-line text-giao-text-secondary">{descText}</div>
      </AnchoredPopover>
    </div>
  )
}
