import type { InvestmentRequest, InvestmentScenario } from './InvestmentScenarios'

export type ReplacementScope = 'none' | 'one' | 'two' | 'all' | 'auto'
export type TeamSelection = NonNullable<InvestmentScenario['teamSelections']>

/** Generate only the requested replacement counts/positions, before any expensive evaluation. */
export function replacementFormations(req: InvestmentRequest): TeamSelection[] {
  const slots = req.live.teammates?.length ?? 0
  const reps = req.mode === 'budget' ? req.budgetReplacements ?? [] : req.replacements ?? (req.replacement ? [req.replacement] : [])
  if (req.replacementScope === undefined) {
    if (!req.autoTeamSelection) return [[], ...reps.map((rep, replacementIndex) => [{ slotIndex: rep.slotIndex, replacementIndex }])]
  }
  const scope = req.replacementScope ?? 'auto'
  if (scope === 'none') return [[]]
  const fixed = req.replacementSlots ?? []
  if (fixed.some(slot => !Number.isInteger(slot) || slot < 1 || slot > slots) || new Set(fixed).size !== fixed.length) throw new Error('请选择有效且不重复的替换位置')
  const count = scope === 'one' ? 1 : scope === 'two' ? 2 : scope === 'all' ? slots : 0
  if ((scope === 'one' || scope === 'two') && fixed.length && fixed.length !== count) throw new Error(`请指定 ${count} 名要替换的队友，或选择自动位置`)
  const choose = (items: number[], n: number): number[][] => {
    const result: number[][] = []
    const visit = (offset: number, picked: number[]) => {
      if (picked.length === n) { result.push(picked); return }
      for (let i = offset; i <= items.length - (n - picked.length); i++) visit(i + 1, [...picked, items[i]!])
    }
    visit(0, [])
    return result
  }
  const out: TeamSelection[] = scope === 'auto' ? [[]] : []
  const counts = scope === 'auto' ? Array.from({ length: slots }, (_, i) => i + 1) : [count]
  for (const n of counts) {
    if (!n || n > slots || n > reps.length) continue
    const positions = (scope === 'one' || scope === 'two') && fixed.length ? [[...fixed].sort()] : choose(Array.from({ length: slots }, (_, i) => i + 1), n)
    for (const positionsGroup of positions) for (const pool of choose(reps.map((_, i) => i), n)) {
      // Off-field slots are interchangeable, but the selected on-field slot is not.
      const activeIndex = positionsGroup.indexOf(Number(req.live.activeMember ?? '0'))
      const assignments = activeIndex < 0 ? [pool] : pool.map(onField => {
        const remaining = pool.filter(index => index !== onField)
        return positionsGroup.map((_, i) => i === activeIndex ? onField : remaining.shift()!)
      })
      for (const assignment of assignments) out.push(assignment.map((replacementIndex, i) => ({ slotIndex: positionsGroup[i]! as 1 | 2 | 3, replacementIndex })))
    }
  }
  return out
}
