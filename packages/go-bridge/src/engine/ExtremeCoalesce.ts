import type { Candidate } from '@genshin-optimizer/game-opt/solver'
import type { OptimizeWarmStartInput } from './OptimizerAdapter'

/** Adjacent candidate columns may have exactly equal additive sums. Keep one
 * legal witness for each sum; every objective/constraint still reads that sum. */
export function coalesceExtremeCandidates(input: OptimizeWarmStartInput, check: () => void) {
  const expansions = new Map<string, string[]>()
  let candidates = input.candidates
  let serial = 0
  const additive = (node: unknown): boolean => {
    if (!node || typeof node !== 'object') return true
    const n = node as Record<string, unknown>
    if (n.op === 'read') {
      const tag = n.tag as Record<string, unknown> | undefined
      if (!tag || Object.keys(tag).some(k => k !== 'q') || typeof tag.q !== 'string' || n.acc !== undefined) return false
    }
    return Object.values(n).every(value => Array.isArray(value) ? value.every(additive) : additive(value))
  }
  if (!input.nodes.every(additive)) return { candidates, expand: (ids: string[]) => ids }
  for (let pass = 0; pass < 2; pass++) {
    let replaced = false
    const pairs = candidates.slice(1, -1).map((_, i) => i + 1)
      .sort((a, b) => candidates[a]!.length * candidates[a + 1]!.length - candidates[b]!.length * candidates[b + 1]!.length)
    for (const i of pairs) {
      const left = candidates[i]!, right = candidates[i + 1]!, count = left.length * right.length
      if (count < 100 || count > 100000) continue
      const keys = [...new Set([...left, ...right].flatMap(c => Object.keys(c).filter(k => k !== 'id')))].sort()
      const merged = new Map<string, { candidate: Candidate<string>; ids: string[] }>()
      let failed = false, ticks = 0
      for (const a of left) {
        for (const b of right) {
          if (++ticks % 256 === 0) check()
          const sums = keys.map(k => Number(a[k] ?? 0) + Number(b[k] ?? 0))
          if (!sums.every(Number.isFinite)) { failed = true; break }
          const key = sums.map(v => Object.is(v, -0) ? '-0' : String(v)).join('|')
          if (!merged.has(key)) {
            const id = `extreme-merged:${serial++}`
            merged.set(key, { candidate: { id, ...Object.fromEntries(keys.map((k, j) => [k, sums[j]!])) } as Candidate<string>, ids: [a.id, b.id] })
          }
          if (merged.size > 20000) { failed = true; break }
        }
        if (failed) break
      }
      if (failed || merged.size >= count * 0.8) continue
      const column = [...merged.values()].map(({ candidate, ids }) => { expansions.set(candidate.id, ids); return candidate })
      candidates = [...candidates.slice(0, i), column, ...candidates.slice(i + 2)]
      replaced = true; break
    }
    if (!replaced) break
  }
  const expandOne = (id: string): string[] => expansions.has(id) ? expansions.get(id)!.flatMap(expandOne) : [id]
  return { candidates, expand: (ids: string[]) => ids.flatMap(expandOne) }
}
