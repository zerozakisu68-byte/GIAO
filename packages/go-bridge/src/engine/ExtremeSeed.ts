import { executionStr } from '@genshin-optimizer/pando/engine'
import type { OptimizeWarmStartInput, OptimizeRawBuild } from './OptimizerAdapter'

/** Time-bounded coordinate search only provides a feasible lower bound.
 * It never removes candidates; the exact solver still proves the answer. */
export function findExtremeSeed(input: OptimizeWarmStartInput, check: () => void, budgetMs = 350): OptimizeRawBuild | undefined {
  if (input.candidates.some(col => !col.length)) return undefined
  const { str, names } = executionStr(input.nodes, 'v', ({ tag }) => `(stats[${JSON.stringify(tag.q)}]??0)`)
  const run = new Function('stats', `'use strict';const ${str};return [${input.nodes.map(n => names.get(n)).join(',')}];`) as (stats: Record<string, number>) => number[]
  const columns = input.candidates.map(col => col.map(candidate => ({ id: candidate.id,
    values: Object.fromEntries(Object.entries(candidate).filter(([k, v]) => k !== 'id' && typeof v === 'number')) as Record<string, number> })))
  const end = Date.now() + budgetMs
  let best: OptimizeRawBuild | undefined, evaluations = 0
  const rank = (values: number[]) => {
    if (values.some(v => !Number.isFinite(v))) return Infinity
    return values.slice(1).reduce((sum, value, i) => sum + Math.max(0, input.minimum[i + 1]! - value) / Math.max(1, Math.abs(input.minimum[i + 1]!)), 0)
  }
  const evaluate = (stats: Record<string, number>, ids: string[]) => {
    if (++evaluations % 256 === 0) check()
    const values = run(stats), violation = rank(values)
    if (violation === 0 && values[0]! >= input.minimum[0]! && (!best || values[0]! > best.value)) best = { ids: [...ids], value: values[0]! }
    return { value: values[0]!, violation }
  }
  const add = (stats: Record<string, number>, values: Record<string, number>, sign: number) => {
    for (const [k, v] of Object.entries(values)) stats[k] = (stats[k] ?? 0) + v * sign
  }
  // Distinct deterministic starting points improve the chance of an early bound.
  for (const preferred of ['', 'critRate_', 'eleMas']) {
    const picks = columns.map(col => {
      if (!preferred) return col[0]!
      return col.reduce((best, c) => (c.values[preferred] ?? 0) > (best.values[preferred] ?? 0) ? c : best)
    })
    const stats: Record<string, number> = {}
    picks.forEach(p => add(stats, p.values, 1))
    const ids = picks.map(p => p.id)
    evaluate(stats, ids)
    for (let sweep = 0; sweep < 4; sweep++) {
      let changed = false
      for (let slot = 0; slot < columns.length; slot++) {
        check()
        let selected = picks[slot]!, score = evaluate(stats, ids)
        add(stats, selected.values, -1)
        for (const candidate of columns[slot]!) {
          add(stats, candidate.values, 1); ids[slot] = candidate.id
          const next = evaluate(stats, ids)
          add(stats, candidate.values, -1)
          if (next.violation < score.violation || (next.violation === score.violation && next.value > score.value)) { selected = candidate; score = next }
          if (Date.now() >= end) return best
        }
        changed ||= selected !== picks[slot]
        picks[slot] = selected; ids[slot] = selected.id; add(stats, selected.values, 1)
      }
      if (!changed) break
    }
    if (Date.now() >= end) break
  }
  return best
}
