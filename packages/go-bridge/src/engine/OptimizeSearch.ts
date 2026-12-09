import { prune, traverse, type AnyNode, type NumTagFree, type OP as TaggedOP, type Range } from '@genshin-optimizer/pando/engine'
import { Worker as SolverWorker } from '@genshin-optimizer/game-opt/solver/worker'
import type { OptimizeShardPlan, OptimizeWorkItem, OptimizeRawBuild } from './OptimizerAdapter'
import { readSharedSearchBound, publishSharedSearchBound, publishTopNSearchBound } from './SharedSearchBound'
import {
  replaceSortedBuild,
  compileFastKernel,
  solveCartesianFast,
  type FastCompiledKernel,
  type FastSlotData,
} from './FastBranchSolver'
import { runFastSetPlan, type FastSetSearchPlan } from './FastSetSolver'

type OP = Exclude<TaggedOP, 'tag' | 'dtag' | 'vtag'>

function extractReadKeys(nodes: readonly NumTagFree[]): string[] {
  const keys = new Set<string>()
  const seen = new Set<AnyNode<OP>>()
  const visit = (n: AnyNode<OP>) => {
    if (seen.has(n)) return
    seen.add(n)
    if (n.op === 'read' && typeof n.tag.q === 'string') keys.add(n.tag.q)
    for (const c of n.x) visit(c)
    for (const c of n.br) visit(c)
  }
  for (const r of nodes) visit(r)
  return [...keys].sort()
}

export function runOptimizeWorksChunk(
  input: {
    nodes: OptimizeShardPlan['pruned']['nodes']
    minimum: number[]
    candidates: OptimizeShardPlan['pruned']['candidates']
    works: OptimizeWorkItem[]
    topN: number
    fastPlan?: FastSetSearchPlan
    shard?: { index: number; count: number }
  },
  callbacks?: {
    onDelta?: (delta: { computed: number; failed: number; skipped: number; remaining: number }) => void
    onBest?: (build: OptimizeRawBuild) => void
    shouldCancel?: () => boolean
    sharedBound?: SharedArrayBuffer
    sharedTopNBound?: SharedArrayBuffer
    onBuilds?: (builds: OptimizeRawBuild[]) => void
    /** Internal parallel merge: retain a runner-up so tied winners can use reference ordering. */
    detectTies?: boolean
    /**
     * Fast plans only, in search-value units: builds below this value are not needed, so the
     * search may stop proving anything about them. Ignored by the work-item path.
     */
    initialThreshold?: number
  }
): {
  builds: OptimizeRawBuild[]
  computed: number
  failed: number
  skipped: number
  remaining: number
  cancelled: boolean
} {
  if (callbacks?.shouldCancel?.()) {
    const remaining = input.fastPlan
      ? input.fastPlan.totalDisplaySpace
      : input.works.reduce((acc, w) => acc + w.count, 0)
    return { builds: [], computed: 0, failed: 0, skipped: 0, remaining, cancelled: true }
  }

  if (input.fastPlan) {
    return runFastSetPlan(input.fastPlan, {
      shouldCancel: callbacks?.shouldCancel,
      onDelta: callbacks?.onDelta,
      onBuilds: callbacks?.onBuilds,
      onBest: callbacks?.onBest,
      sharedBound: callbacks?.sharedBound,
      sharedTopNBound: callbacks?.sharedTopNBound,
      detectTies: callbacks?.detectTies,
      shard: input.shard,
      initialMin0: Math.max(input.minimum[0] ?? -Infinity, callbacks?.initialThreshold ?? -Infinity),
    })
  }

  const effectiveTopN = callbacks?.detectTies ? input.topN + 1 : input.topN
  const sharedBound = callbacks?.sharedTopNBound ?? (input.topN === 1 ? callbacks?.sharedBound : undefined)
  let threshold = input.minimum[0] ?? -Infinity
  if (sharedBound) {
    const sb = readSharedSearchBound(sharedBound)
    if (sb > threshold) threshold = sb
  }

  const candMaps = input.candidates.map((col) => new Map(col.map((c) => [c.id, c])))
  const totalWork = input.works.reduce((acc, w) => acc + w.count, 0)
  let computed = 0
  let failed = 0
  let skipped = 0
  let remaining = totalWork
  let cancelled = false

  const bestMap = new Map<string, OptimizeRawBuild>()
  let sortedBest: OptimizeRawBuild[] = []
  const tieMargin = (v: number) => Math.max(1e-7, Math.abs(v) * 1e-11)

  const insertBuilds = (builds: readonly OptimizeRawBuild[]) => {
    let changed = false
    for (const b of builds) {
      if (!Number.isFinite(b.value)) continue
      const key = b.ids.join('|')
      const prev = bestMap.get(key)
      if (!prev || b.value > prev.value) {
        bestMap.set(key, b)
        replaceSortedBuild(sortedBest, prev, b)
        changed = true
      }
    }
    if (!changed) return
    if (sortedBest.length >= effectiveTopN) {
      const nth = sortedBest[effectiveTopN - 1]!.value
      const floor = nth - tieMargin(nth)
      let trimIdx = sortedBest.length
      while (trimIdx > effectiveTopN && sortedBest[trimIdx - 1]!.value < floor) trimIdx--
      if (trimIdx < sortedBest.length) {
        for (let k = trimIdx; k < sortedBest.length; k++) {
          bestMap.delete(sortedBest[k]!.ids.join('|'))
        }
        sortedBest.length = trimIdx
      }
      if (floor > threshold) threshold = floor
    }
    if (sharedBound) {
      if (callbacks?.sharedTopNBound) publishTopNSearchBound(sharedBound, sortedBest, input.topN)
      else if (sortedBest[0]) publishSharedSearchBound(sharedBound, sortedBest[0].value)
    }
  }

  // Parent progress callbacks are throttled; the counters themselves always stay exact.
  let pendingDelta = { computed: 0, failed: 0, skipped: 0 }
  let lastDelta = 0
  const emitDelta = (d: { computed: number; failed: number; skipped: number }, force = false) => {
    if (!callbacks?.onDelta) return
    pendingDelta.computed += d.computed
    pendingDelta.failed += d.failed
    pendingDelta.skipped += d.skipped
    const now = Date.now()
    if (!force && now - lastDelta < 50) return
    callbacks.onDelta({ ...pendingDelta, remaining: Math.max(0, remaining) })
    pendingDelta = { computed: 0, failed: 0, skipped: 0 }
    lastDelta = now
  }

  const kernelCache = new Map<string, FastCompiledKernel>()
  const fallbackWorks: OptimizeWorkItem[] = []

  for (const work of input.works) {
    if (callbacks?.shouldCancel?.()) {
      cancelled = true
      break
    }
    if (sharedBound) {
      const sb = readSharedSearchBound(sharedBound)
      if (sb > threshold) threshold = sb
    }

    const workCands = work.ids.map((ids, slot) => ids.map((id) => candMaps[slot]!.get(id)!))
    const workMin = [Math.max(input.minimum[0] ?? -Infinity, threshold), ...input.minimum.slice(1)]
    const pruned = prune(input.nodes, workCands, 'q', workMin, effectiveTopN)
    const prunedCount = pruned.candidates.reduce((acc, c) => acc * c.length, 1)
    if (prunedCount === 0) {
      skipped += work.count
      remaining -= work.count
      emitDelta({ computed: 0, failed: 0, skipped: work.count })
      continue
    }

    const keys = extractReadKeys(pruned.nodes)
    if (keys.length > 24 || pruned.candidates.length > 6 || pruned.candidates.length === 0) {
      fallbackWorks.push(work)
      continue
    }

    const astKey = JSON.stringify(pruned.nodes) + '|' + keys.join(',')
    let kernel = kernelCache.get(astKey)
    if (!kernel) {
      const ranges = new Map<string, Range>()
      for (const k of keys) {
        let minSum = 0
        let maxSum = 0
        for (const r of pruned.cndRanges) {
          const rg = r[k]
          if (rg) {
            minSum += rg.min
            maxSum += rg.max
          }
        }
        ranges.set(k, { min: minSum, max: maxSum })
      }
      kernel = compileFastKernel(pruned.nodes, keys, ranges)
      kernelCache.set(astKey, kernel)
    }

    const fastSlots: FastSlotData[] = pruned.candidates.map((col) => {
      const n = col.length
      const ids = col.map((c) => String(c.id))
      const cols = keys.map((k) => {
        const arr = new Float64Array(n)
        for (let i = 0; i < n; i++) arr[i] = Number(col[i]![k] ?? 0)
        return arr
      })
      return { ids, cols }
    })

    const prunedDrop = work.count - prunedCount
    skipped += prunedDrop
    remaining -= prunedDrop
    if (prunedDrop) emitDelta({ computed: 0, failed: 0, skipped: prunedDrop })

    const res = solveCartesianFast(kernel, fastSlots, pruned.minimum, effectiveTopN, {
      skipPareto: true,
      initialThreshold: threshold,
      initialBuilds: sortedBest,
      sharedBound: callbacks?.sharedBound,
      sharedTopNBound: callbacks?.sharedTopNBound,
      shouldCancel: callbacks?.shouldCancel,
      onDelta: (d) => {
        const stepComp = d.computed
        const stepFail = d.failed
        const stepSkip = d.skipped
        computed += stepComp
        failed += stepFail
        skipped += stepSkip
        remaining -= stepComp + stepSkip
        emitDelta(d)
      },
      onBest: callbacks?.onBest,
      onBuilds: callbacks?.onBuilds,
    })

    insertBuilds(res.builds)
    if (res.cancelled) {
      cancelled = true
      break
    }
  }

  // Stock SolverWorker fallback only for unusual graphs (>24 reads or >6 slots)
  if (!cancelled && fallbackWorks.length > 0) {
    const worker = new SolverWorker({
      nodes: input.nodes,
      minimum: [Math.max(input.minimum[0] ?? -Infinity, threshold), ...input.minimum.slice(1)],
      candidates: input.candidates,
      topN: effectiveTopN,
    })
    worker.add(fallbackWorks)
    // The stock worker reports the remaining count of its own works only.
    const outsideFallback = remaining - fallbackWorks.reduce((acc, w) => acc + w.count, 0)
    while (worker.hasWork()) {
      if (callbacks?.shouldCancel?.()) {
        cancelled = true
        break
      }
      if (sharedBound) {
        const sb = readSharedSearchBound(sharedBound)
        if (sb > threshold) {
          threshold = sb
          worker.setOptThreshold(sb)
        }
      }
      worker.compute()
      const snap = worker.resetProgress()
      computed += snap.computed
      failed += snap.failed
      skipped += snap.skipped
      remaining = outsideFallback + snap.remaining
      insertBuilds(snap.builds.map((b) => ({ ids: b.ids as string[], value: b.value })))
      emitDelta(snap)
    }
    const finalSnap = worker.resetProgress()
    computed += finalSnap.computed
    failed += finalSnap.failed
    skipped += finalSnap.skipped
    remaining = outsideFallback + finalSnap.remaining
    insertBuilds(finalSnap.builds.map((b) => ({ ids: b.ids as string[], value: b.value })))
    emitDelta(finalSnap)
  }

  emitDelta({ computed: 0, failed: 0, skipped: 0 }, true)
  callbacks?.onBuilds?.(sortedBest.slice(0, effectiveTopN))
  if (sortedBest[0]) callbacks?.onBest?.(sortedBest[0])

  return {
    builds: sortedBest.slice(0, effectiveTopN),
    computed,
    failed,
    skipped,
    remaining: Math.max(0, remaining),
    cancelled,
  }
}

export type OptimizeSearchInput = Parameters<typeof runOptimizeWorksChunk>[0]
export type OptimizeSearchResult = ReturnType<typeof runOptimizeWorksChunk>
