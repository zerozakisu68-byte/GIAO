import type { OptimizeWorkItem } from '@giao/go-bridge'

/** Partition the Cartesian space without removing or duplicating a build. */
export function splitOptimizeWorks(works: readonly OptimizeWorkItem[], targetCount: number): OptimizeWorkItem[] {
  const result = works.slice()
  while (result.length < targetCount) {
    let index = -1
    for (let i = 0; i < result.length; i++) {
      if (result[i]!.ids.some(ids => ids.length > 1) && (index < 0 || result[i]!.count > result[index]!.count)) index = i
    }
    if (index < 0) break
    const work = result[index]!
    let slot = 0
    for (let i = 1; i < work.ids.length; i++) if (work.ids[i]!.length > work.ids[slot]!.length) slot = i
    const middle = Math.ceil(work.ids[slot]!.length / 2)
    const parts = [work.ids[slot]!.slice(0, middle), work.ids[slot]!.slice(middle)].map(part => {
      const ids = work.ids.map((column, i) => i === slot ? part : column)
      return { ids, count: ids.reduce((n, column) => n * column.length, 1) }
    })
    result.splice(index, 1, ...parts)
  }
  return result
}

