import React, { useMemo, useState } from 'react'
import { Check, Search, Sparkles, X } from 'lucide-react'
import {
  formulaDisplayElement,
  getLocalizedFormulaName,
  type ElementKey,
  type FormulaGroup,
  type FormulaTargetOption,
  type GameNamesBundle,
  type UiLocale,
} from '@giao/go-bridge'
import { getStatName } from '../../utils/gameDisplay'
import { useEscapeClose } from '../../utils/useEscapeClose'
import { formatSpecialReactionBadgeText, getSpecialReactionDisplayMeta } from '../../utils/specialReactionMeta'
import { ELEMENT_META } from './CharacterPickerModal'

const GROUP_LABELS: Record<FormulaGroup | 'all', { chs: string; en: string }> = {
  all: { chs: '全部项目', en: 'All' },
  normal: { chs: '普通攻击', en: 'Normal' },
  charged: { chs: '重击', en: 'Charged' },
  plunging: { chs: '下落攻击', en: 'Plunging' },
  skill: { chs: '元素战技 E', en: 'Skill (E)' },
  burst: { chs: '元素爆发 Q', en: 'Burst (Q)' },
  passive: { chs: '天赋 / 其他', en: 'Passive / Other' },
  stat: { chs: '面板属性', en: 'Final Stats' },
  fun: { chs: '娱乐模拟', en: 'Fun / Troll' },
}

export function formatFormulaDisplayName(
  formula: FormulaTargetOption,
  gameNames: GameNamesBundle | null,
  locale: UiLocale
): string {
  if (formula.category === 'stat') {
    const statLabel = getStatName(gameNames, formula.name, locale)
    return locale === 'chs' ? `面板 · ${statLabel}` : `Stat · ${statLabel}`
  }
  const official = getLocalizedFormulaName(formula.sheet, formula.name, locale)
  if (official) {
    if (locale === 'chs') {
      if (formula.dim === 'heal' && !official.includes('治疗') && !official.includes('回复')) {
        return `${official} · 治疗`
      }
      if (formula.dim === 'shield' && !official.includes('护盾') && !official.includes('吸收')) {
        return `${official} · 护盾`
      }
      return official
    }
    if (formula.dim === 'heal' && !official.toLowerCase().includes('heal')) return `${official} · Heal`
    if (formula.dim === 'shield' && !official.toLowerCase().includes('shield')) return `${official} · Shield`
    return official
  }
  const generic: Record<string, string> = { burst: '元素爆发伤害', burstdmg: '元素爆发伤害', skill: '元素战技伤害', skilldmg: '元素战技伤害', normaldmg: '普通攻击伤害', chargeddmg: '重击伤害', plungingdmg: '下落攻击伤害' }
  const fallback = generic[formula.name.replace(/[_ ]/g, '').toLowerCase()]
  if (locale === 'chs' && formula.dim === 'dmg' && fallback) return fallback
  const readable = formula.name
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
  const dimLabel =
    locale === 'chs'
      ? formula.dim === 'dmg'
        ? '伤害'
        : formula.dim === 'heal'
          ? '治疗'
          : formula.dim === 'shield'
            ? '护盾'
            : formula.dim
      : formula.dim
  return `${readable} · ${dimLabel}`
}

/** Only call a target a total when its own name explicitly says so. */
export function formulaScopeLabel(formula: FormulaTargetOption, gameNames: GameNamesBundle | null, locale: UiLocale): string {
  if (formula.category === 'stat') return locale === 'chs' ? '面板数值' : 'Stat value'
  if (formula.dim === 'heal') return locale === 'chs' ? '治疗量' : 'Healing'
  if (formula.dim === 'shield') return locale === 'chs' ? '护盾吸收量' : 'Shield absorption'
  const name = formatFormulaDisplayName(formula, gameNames, locale)
  if (/总伤害|合计伤害|伤害合计|total (?:damage|dmg)/i.test(name)) return locale === 'chs' ? '合计项目 ×1' : 'Total target ×1'
  return locale === 'chs' ? '所选项目 ×1' : 'Selected target ×1'
}

interface FormulaPickerModalProps {
  open: boolean
  locale: UiLocale
  gameNames: GameNamesBundle | null
  characterLabel: string
  constellation?: number
  activeInfusion?: string
  formulas: FormulaTargetOption[]
  selectedId: string
  onSelect: (formula: FormulaTargetOption) => void
  onClose: () => void
}

export function FormulaPickerModal({
  open,
  locale,
  gameNames,
  characterLabel,
  constellation = 0,
  formulas,
  activeInfusion,
  selectedId,
  onSelect,
  onClose,
}: FormulaPickerModalProps) {
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<FormulaGroup | 'all'>('all')

  const availableGroups = useMemo(() => {
    const counts = new Map<FormulaGroup, number>()
    for (const f of formulas) {
      counts.set(f.group, (counts.get(f.group) ?? 0) + 1)
    }
    return (
      ['normal', 'charged', 'plunging', 'skill', 'burst', 'passive', 'stat', 'fun'] as FormulaGroup[]
    ).filter((g) => (counts.get(g) ?? 0) > 0)
  }, [formulas])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return formulas.filter((f) => {
      if (group !== 'all' && f.group !== group) return false
      if (q) {
        const label = formatFormulaDisplayName(f, gameNames, locale).toLowerCase()
        const chsOfficial = (getLocalizedFormulaName(f.sheet, f.name, 'chs') ?? '').toLowerCase()
        const enOfficial = (getLocalizedFormulaName(f.sheet, f.name, 'en') ?? '').toLowerCase()
        if (
          !label.includes(q) &&
          !chsOfficial.includes(q) &&
          !enOfficial.includes(q) &&
          !f.name.toLowerCase().includes(q) &&
          !f.dim.toLowerCase().includes(q) &&
          !`${GROUP_LABELS[f.group].chs} ${GROUP_LABELS[f.group].en}`.toLowerCase().includes(q)
        ) {
          return false
        }
      }
      return true
    })
  }, [formulas, group, query, gameNames, locale])

  useEscapeClose(open, onClose)

  if (!open) return null

  const selected = formulas.find(f => f.id === selectedId)
  const groupCount = (g: FormulaGroup) => formulas.filter(f => f.group === g).length
  const elementBadge = (f: FormulaTargetOption) => {
    const element = formulaDisplayElement(f, activeInfusion)
    if (!element) return null
    const meta = ELEMENT_META[element as ElementKey]
    return <span className={`px-1.5 py-0.5 rounded border text-xs font-medium ${element === 'physical' ? 'border-giao-hairline-strong bg-giao-input text-giao-text-secondary' : meta?.badge ?? 'border-giao-hairline text-giao-text-secondary'}`}>
      {element === 'physical' ? (locale === 'chs' ? '物理' : 'Physical') : meta?.[locale] ?? element}
    </span>
  }

  return (
    <div className="giao-modal-backdrop fixed inset-0 z-50 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <section role="dialog" aria-modal="true" aria-label={locale === 'chs' ? '选择优化目标' : 'Select Optimization Target'}
        className="formula-picker-workbench giao-modal-panel w-full max-w-4xl max-h-[88vh] rounded-xl bg-giao-canvas border border-giao-hairline-strong flex flex-col overflow-hidden"
        onClick={e => e.stopPropagation()}>
        <header className="px-5 py-4 border-b border-giao-hairline flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-medium text-base text-giao-text flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-giao-silver shrink-0" />
              {locale === 'chs' ? '选择优化目标' : 'Select Optimization Target'}
              <span className="font-normal text-[13px] text-giao-text-muted">{characterLabel}</span>
            </h2>
          </div>
          <button type="button" onClick={onClose} aria-label={locale === 'chs' ? '关闭' : 'Close'}
            className="p-2 rounded-lg hover:bg-giao-card-hover text-giao-text-muted hover:text-giao-text cursor-pointer transition-colors">
            <X className="w-4 h-4" />
          </button>
        </header>
        <div className="px-5 py-4 border-b border-giao-hairline space-y-3 bg-giao-panel">
          {selected && <div className="flex flex-wrap items-center gap-2 text-[13px] pb-3 border-b border-giao-hairline">
            <span className="text-giao-text-muted">{locale === 'chs' ? '当前目标' : 'Current target'}</span>
            <span className="text-giao-text font-medium">{formatFormulaDisplayName(selected, gameNames, locale)}</span>
            {elementBadge(selected)}
          </div>}
          <div className="relative">
            <Search className="w-4 h-4 text-giao-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input autoFocus type="text" value={query} onChange={e => setQuery(e.target.value)}
              aria-label={locale === 'chs' ? '搜索技能或属性' : 'Search skills or stats'}
              placeholder={locale === 'chs' ? '搜索技能、伤害项目或属性…' : 'Search skills, damage targets, or stats…'}
              className="w-full pl-9 pr-9 h-9 rounded-lg bg-giao-input border border-giao-hairline-strong text-[13px] text-giao-text placeholder:text-giao-text-muted outline-none focus:border-giao-primary" />
            {query && <button type="button" onClick={() => setQuery('')} aria-label={locale === 'chs' ? '清除搜索' : 'Clear search'} className="absolute right-1 top-1 p-1.5 text-giao-text-muted hover:text-giao-text cursor-pointer"><X className="w-4 h-4" /></button>}
          </div>
          <nav aria-label={locale === 'chs' ? '目标类型' : 'Target types'} className="flex flex-wrap gap-1.5 text-xs">
            {(['all', ...availableGroups] as const).map(g => <button key={g} type="button" aria-pressed={group === g} onClick={() => setGroup(g)}
              className={`px-2.5 min-h-8 rounded-lg border font-medium cursor-pointer transition-colors ${group === g ? 'amg-selected-chip' : 'bg-giao-card border-giao-hairline text-giao-text-secondary hover:text-giao-text hover:bg-giao-card-hover'}`}>
              {GROUP_LABELS[g][locale]}<span className="ml-1.5 text-xs giao-num tabular-nums text-giao-text-muted">{g === 'all' ? formulas.length : groupCount(g)}</span>
            </button>)}
          </nav>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">
          <p role="status" className="text-xs text-giao-text-muted mb-3">{locale === 'chs' ? `${filtered.length} 个可选项目 · 点选后立即应用` : `${filtered.length} targets · Select to apply`}</p>
          {filtered.length === 0 ? <div className="py-10 text-center space-y-3">
            <p className="text-sm text-giao-text-secondary">{locale === 'chs' ? '没有找到匹配的项目' : 'No matching targets'}</p>
            <button type="button" onClick={() => { setQuery(''); setGroup('all') }} className="text-sm text-giao-text-secondary hover:text-giao-text hover:underline cursor-pointer">{locale === 'chs' ? '清除搜索与分类' : 'Clear search and category'}</button>
          </div> : <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {filtered.map(f => {
              const active = f.id === selectedId
              const specialMeta = f.category === 'character' ? getSpecialReactionDisplayMeta(f.specialReaction, constellation) : null
              return <button type="button" key={f.id} aria-pressed={active} onClick={() => { onSelect(f); onClose() }}
                className={`formula-target-card min-h-[72px] p-3 rounded-lg border text-left transition-colors cursor-pointer flex items-start justify-between gap-3 ${active ? 'bg-giao-primary/10 border-giao-primary/60' : 'bg-giao-card border-giao-hairline hover:border-giao-hairline-strong hover:bg-giao-card-hover'}`}>
                <div className="min-w-0 space-y-2">
                  <div className={`text-[13px] font-medium leading-relaxed ${specialMeta ? specialMeta.textClass : 'text-giao-text'}`}>{formatFormulaDisplayName(f, gameNames, locale)}</div>
                  <div className="text-xs text-giao-text-muted flex flex-wrap items-center gap-1.5">
                    <span>{GROUP_LABELS[f.group][locale]}</span>
                    {elementBadge(f)}
                    {f.name === 'plunging_dmg' && (
                      <span className="px-1.5 py-0.5 rounded border border-giao-hairline-strong bg-giao-panel text-giao-text-secondary">
                        {locale === 'chs' ? '空中碰擦 · 不吃坠地附伤' : 'Mid-air hit · No impact bonus'}
                      </span>
                    )}
                    {specialMeta && <span className={`px-1.5 py-0.5 rounded border font-medium ${specialMeta.badgeClass}`}>{formatSpecialReactionBadgeText(specialMeta, locale, true)}</span>}
                    <span className="ml-auto">{formulaScopeLabel(f, gameNames, locale)}</span>
                  </div>
                </div>
                {active && <Check className="w-4 h-4 text-giao-primary shrink-0 mt-1" aria-label={locale === 'chs' ? '当前' : 'Active'} />}
              </button>
            })}
          </div>}
        </div>
        <footer className="px-5 py-3 border-t border-giao-hairline text-xs leading-relaxed text-giao-text-secondary bg-giao-panel">
          {locale === 'chs' ? '“×1”表示计算一次所选项目。多段／合计以项目名称为准；多次命中可在「Multi-Opt 多段循环」中设置次数。' : '“×1” evaluates the selected target once. Segment/total scope follows its name; set repeated hits in Multi-Opt Rotation.'}
        </footer>
      </section>
    </div>
  )
}
