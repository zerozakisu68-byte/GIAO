import React from 'react'
import type { ReplacementScope, UiLocale } from '@giao/go-bridge'

export function InvestmentSetupSummary({ mode, budget, scope, positions, candidates, candidateNames, compareRefinements, maxRefinement, reoptimize, locale }: {
  mode: 'quick' | 'budget' | 'replace'; budget: number; scope: ReplacementScope; positions: string[]
  candidates: number; candidateNames: string[]; compareRefinements: boolean; maxRefinement: number; reoptimize: boolean; locale: UiLocale
}) {
  const chs = locale === 'chs'
  const scopeText = ({ none: chs ? '保持原队' : 'Keep team', one: chs ? '换1人' : 'Replace 1', two: chs ? '换2人' : 'Replace 2', all: chs ? '替换全部队友' : 'Replace all teammates', auto: chs ? '自动组合' : 'Automatic combinations' })[scope]
  const positionText = scope === 'all' ? (chs ? '全部队友位' : 'All teammate slots') : scope === 'two' && positions.length === 1 ? `${positions[0]} · ${chs ? '待补选1位' : 'Choose one more'}` : positions.length ? positions.join(' / ') : (chs ? '自动选择位置' : 'Automatic positions')
  const rows = [
    ...(mode === 'budget' ? [[chs ? '预算' : 'Budget', chs ? `恰好 ${budget} 金` : `Exactly ${budget} gold`]] : []),
    ...(mode !== 'quick' ? [[chs ? '替换范围' : 'Replacement scope', scopeText], ...(scope !== 'none' ? [[chs ? '替换位置' : 'Positions', positionText], [chs ? '备选角色' : 'Candidates', candidates ? `${candidates} · ${candidateNames.join(' / ')}` : (chs ? '尚未选择' : 'Not selected')]] : [])] : []),
    [chs ? '圣遗物' : 'Artifacts', mode === 'budget' || reoptimize ? (chs ? '按当前限制重新优化主C' : 'Re-optimize main character with current filters') : (chs ? '固定当前配装' : 'Keep current build')],
    ...(mode === 'budget' && compareRefinements ? [[chs ? '武器精炼' : 'Weapon refinement', chs ? `最高 R${maxRefinement}` : `Up to R${maxRefinement}`]] : []),
  ]
  return <dl className="investment-setup-summary" aria-label={chs ? '本次比较摘要' : 'Comparison setup summary'}>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
}
