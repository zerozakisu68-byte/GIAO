import os from 'node:os'
import { Worker } from 'node:worker_threads'
import { allArtifactSlotKeys, getExtremeSetPatterns, simulateExtremePanel, NoExtremeBuildError,
  type ExtremePanelRequest, type ExtremePanelResponse, type ExtremePanelProgress } from '@giao/go-bridge'
import { createSharedSearchBound, publishSharedSearchBound, readSharedSearchBound } from '../../../packages/go-bridge/src/engine/SharedSearchBound'

function valuesNearlyEqual(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.max(1e-7, Math.abs(a) * 1e-12)
}

/** Complete partition; the original synchronous search remains the reference. */
export async function runExtremeParallel(request: ExtremePanelRequest, workerPath: string, betaPackPath: string | null,
  progress: (p: ExtremePanelProgress) => void, options: { concurrency?: number; minPatterns?: number; minPatternMs?: number; onWorkerSpawn?: (worker: Worker) => void } = {}): Promise<ExtremePanelResponse> {
  const started = Date.now(), patterns = getExtremeSetPatterns(request)
  const requested = request.optimization.maxThreads
  const requestedWorkers = typeof requested === 'number' && Number.isFinite(requested) && requested >= 1 ? Math.floor(requested) : 2
  const concurrency = Math.min(2, options.concurrency ?? os.availableParallelism(),
    requestedWorkers, Math.max(1, Math.floor(os.freemem() / (768 * 1024 * 1024))))
  if (concurrency < 2 || patterns.length < (options.minPatterns ?? 16)) return simulateExtremePanel(request, { onProgress: progress })
  // Measure real work, not just pattern count. A cheap first pattern is also
  // useful work: continue serially from its verified winner instead of paying
  // cold-thread startup or evaluating that pattern twice.
  let initial: ExtremePanelResponse | undefined
  let initialMetrics = { candidates: 0, computed: 0, skipped: 0 }
  const probeStarted = Date.now()
  try {
    initial = simulateExtremePanel(request, { patterns: [patterns[0]!],
      onProgress: p => progress({ ...p, total: patterns.length, elapsedMs: Date.now() - started }) })
    initialMetrics = { candidates: initial.candidates, computed: initial.computed ?? 0, skipped: initial.skipped ?? 0 }
  } catch (error) {
    if (!(error instanceof NoExtremeBuildError)) throw error
    initialMetrics = { candidates: error.metrics.candidates, computed: error.metrics.computed ?? 0, skipped: error.metrics.skipped ?? 0 }
  }
  if (Date.now() - probeStarted < (options.minPatternMs ?? 100)) {
    try {
      const rest = simulateExtremePanel(request, { patterns: patterns.slice(1), initialBest: initial,
        onProgress: p => progress({ ...p, done: p.done + 1, total: patterns.length,
          candidates: p.candidates + initialMetrics.candidates, elapsedMs: Date.now() - started }) })
      return { ...rest, candidates: rest.candidates + initialMetrics.candidates, patterns: patterns.length,
        computed: (rest.computed ?? 0) + initialMetrics.computed, skipped: (rest.skipped ?? 0) + initialMetrics.skipped, elapsedMs: Date.now() - started }
    } catch (error) {
      if (error instanceof NoExtremeBuildError) throw new NoExtremeBuildError({ ...error.metrics,
        candidates: error.metrics.candidates + initialMetrics.candidates, patterns: patterns.length, elapsedMs: Date.now() - started })
      throw error
    }
  }
  const groups = Array.from({ length: concurrency }, () => [] as number[])
  patterns.slice(1).forEach((_, i) => groups[i % concurrency]!.push(i + 1))
  while (groups.at(-1)?.length === 0) groups.pop()
  const latest: Array<ExtremePanelProgress | undefined> = groups.map(() => undefined)
  const prefixValues = new Map<number, number>()
  if (initial) prefixValues.set(0, initial.value)
  const sharedBound = createSharedSearchBound()
  if (initial) publishSharedSearchBound(sharedBound, initial.value)
  const workers: Worker[] = []
  type Result = { response: ExtremePanelResponse | null; metrics: Pick<ExtremePanelResponse, 'candidates' | 'computed' | 'skipped'> }
  try {
    const results = await Promise.all(groups.map((indices, group) => new Promise<Result>((resolve, reject) => {
      const worker = new Worker(workerPath, { workerData: { mode: 'extreme-patterns', request, betaPackPath,
        patterns: indices.map(i => patterns[i]), initialBest: initial, sharedBound }, resourceLimits: { maxOldGenerationSizeMb: 384 } })
      workers.push(worker)
      options.onWorkerSpawn?.(worker)
      let completed = false
      worker.on('message', (message: { type: string; progress?: ExtremePanelProgress; index?: number; bestValue?: number; result?: Result; message?: string }) => {
        if (message.type === 'pattern' && message.index !== undefined && message.bestValue !== undefined) {
          prefixValues.set(indices[message.index]!, message.bestValue)
          publishSharedSearchBound(sharedBound, message.bestValue)
        } else if (message.type === 'progress' && message.progress) {
          latest[group] = message.progress
          const snapshots = latest.filter((p): p is ExtremePanelProgress => Boolean(p))
          const values = snapshots.flatMap(p => p.bestValue === undefined ? [] : [p.bestValue])
          const sharedBest = readSharedSearchBound(sharedBound)
          if (Number.isFinite(sharedBest)) values.push(sharedBest)
          progress({ phase: message.progress.phase, done: Math.min(patterns.length - 1, 1 + snapshots.reduce((n, p) => n + p.done, 0)), total: patterns.length,
            candidates: initialMetrics.candidates + snapshots.reduce((n, p) => n + p.candidates, 0), elapsedMs: Date.now() - started,
            bestValue: values.length ? Math.max(...values) : undefined })
        } else if (message.type === 'done' && message.result) { completed = true; resolve(message.result) }
        else if (message.type === 'error') reject(new Error(message.message || '极限面板计算线程失败'))
      })
      worker.once('error', reject)
      worker.once('exit', code => { if (!completed) reject(new Error(`极限面板计算线程异常退出 (${code})`)) })
    })))
    const metrics = { candidates: results.reduce((n, r) => n + r.metrics.candidates, initialMetrics.candidates),
      computed: results.reduce((n, r) => n + (r.metrics.computed ?? 0), initialMetrics.computed), skipped: results.reduce((n, r) => n + (r.metrics.skipped ?? 0), initialMetrics.skipped) }
    const valid = results.flatMap(r => r.response ? [r.response] : [])
    const patternIndex = (r: ExtremePanelResponse) => patterns.findIndex(p => p.every((set, i) => r.artifacts.find(a => a.slotKey === allArtifactSlotKeys[i])?.setKey === set))
    valid.sort((a, b) => b.value - a.value || patternIndex(a) - patternIndex(b))
    const winner = valid[0]
    if (!winner) throw new NoExtremeBuildError({ ...metrics, patterns: patterns.length, elapsedMs: Date.now() - started })
    const index = patternIndex(winner)
    if (index < 0) throw new Error('极限配装不在允许的套装范围内')
    const earlier = [...prefixValues].filter(([i]) => i < index).map(([, value]) => value)
    // Reproduce the winner using its exact preceding serial lower bound. This
    // preserves artifact IDs even when seed selection or scores are tied.
    progress({ phase: 'verify', done: patterns.length - 1, total: patterns.length, candidates: metrics.candidates, elapsedMs: Date.now() - started, bestValue: winner.value })
    const verified = index === 0 && initial ? initial : simulateExtremePanel(request, { patterns: [patterns[index]!],
      initialLowerBound: earlier.length ? Math.max(...earlier) : undefined })
    if (!valuesNearlyEqual(verified.value, winner.value)) throw new Error('并行极限搜索与原始搜索复核结果不一致')
    const response = { ...verified, ...metrics, computed: metrics.computed + (verified === initial ? 0 : verified.computed ?? 0),
      skipped: metrics.skipped + (verified === initial ? 0 : verified.skipped ?? 0), patterns: patterns.length, elapsedMs: Date.now() - started }
    progress({ phase: 'verify', done: patterns.length, total: patterns.length, candidates: metrics.candidates, bestValue: response.value, elapsedMs: response.elapsedMs })
    return response
  } finally { await Promise.all(workers.map(worker => worker.terminate().catch(() => undefined))) }
}
