import React from 'react'
import { type GameNamesBundle, type ReplacementScope, type TeammateInput, type UiLocale } from '@giao/go-bridge'
import { safeCharIcon } from '../../utils/gameDisplay'

export function ReplacementScopePicker({ scope, slots, teammates, locale, gameNames, allowNone = true, mixOriginalInAll = false, maxCandidates = 4, onScopeChange, onSlotsChange }: {
  allowNone?: boolean; mixOriginalInAll?: boolean; maxCandidates?: number; scope: ReplacementScope; slots: (1 | 2 | 3)[]; teammates: readonly TeammateInput[]; locale: UiLocale; gameNames: GameNamesBundle | null
  onScopeChange: (scope: ReplacementScope) => void; onSlotsChange: (slots: (1 | 2 | 3)[]) => void
}) {
  const cn = locale === 'chs'
  const choices: [ReplacementScope, string, string][] = [['none', '不替换', 'Keep team'], ['one', '换1人', 'Replace 1'], ['two', '换2人', 'Replace 2'], ['all', '全替换', 'Replace all']]
  const chip = 'h-8 px-3 rounded-lg border text-xs font-medium cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
  const selected = 'border-giao-primary/60 bg-giao-primary/14 text-giao-text'
  const idle = 'border-giao-hairline-strong bg-giao-input text-giao-text-secondary hover:bg-giao-card-hover'
  return <section aria-label={cn ? '队友替换范围' : 'Replacement scope'} className="investment-scope space-y-2 py-1">
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-giao-text-muted w-16 shrink-0">{cn ? '替换范围' : 'Scope'}</span>
      <div role="group" aria-label={cn ? '替换人数' : 'Replacement count'} className="flex flex-wrap gap-1.5">
        {choices.filter(([value]) => allowNone || value !== 'none').map(([value, name, en]) => <button key={value} type="button" aria-pressed={scope === value} disabled={!teammates.length && value !== 'none' || value === 'two' && teammates.length < 2} onClick={() => onScopeChange(value)} className={`${chip} ${scope === value ? selected : idle}`}>{cn ? name : en}</button>)}
      </div>
    </div>
    {(scope === 'one' || scope === 'two') && <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-giao-text-muted w-16 shrink-0">{cn ? '替换位置' : 'Positions'}</span>
      <button type="button" aria-pressed={!slots.length} onClick={() => onSlotsChange([])} className={`${chip} ${!slots.length ? selected : idle}`}>{cn ? '自动选择' : 'Automatic'}</button>
      {teammates.map((mate, i) => {
        const slot = (i + 1) as 1 | 2 | 3, active = slots.includes(slot)
        const name = gameNames?.characters[mate.character.key]?.[locale] ?? mate.character.key
        return <button key={slot} type="button" aria-label={`${cn ? '队友' : 'Teammate'} ${slot} · ${name}`} aria-pressed={active} onClick={() => onSlotsChange(scope === 'one' ? active ? [] : [slot] : active ? slots.filter(s => s !== slot) : slots.length < 2 ? [...slots, slot] : [slots[1]!, slot])} className={`${chip} inline-flex items-center gap-1.5 ${active ? selected : idle}`}>
          <img src={safeCharIcon(mate.character.key)} alt="" className="w-5 h-5 rounded-full object-cover" />{name}<span className="text-giao-text-muted">{cn ? active ? '替换' : slots.length ? '保留' : '可替换' : active ? 'Replace' : 'Keep'}</span>
        </button>
      })}
      {scope === 'two' && slots.length === 1 && <span className="text-xs text-giao-warning">{cn ? '再选一名，或使用自动位置' : 'Select one more or use automatic positions'}</span>}
    </div>}
    {mixOriginalInAll && scope === 'all' && teammates.length > 0 && (
      <p className="text-xs text-giao-text-muted pl-[4.5rem]">
        {cn
          ? `全替换：从原队 ${teammates.length} 名队友与最多 ${maxCandidates} 名备选角色中混选最优 ${teammates.length} 人（1–${maxCandidates} 名备选均可模拟，${maxCandidates} 名备选共 C(${teammates.length + maxCandidates},${teammates.length}) 组）。`
          : `All slots: finds the optimal ${teammates.length}-teammate lineup from the ${teammates.length} current teammates plus up to ${maxCandidates} candidates.`}
      </p>
    )}
  </section>
}
