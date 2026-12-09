import { splitOptimizeWorks } from './splitOptimizeWorks'
import { EngineWorkerPool, engineBetaSignature } from './engineWorkerPool'
import {
  createSharedSearchBound,
  publishTopNSearchBound,
  needsReferenceTieOrder,
  referenceRerunMinimum,
} from '../../../packages/go-bridge/src/engine/SharedSearchBound'
import os from 'node:os'
import { Worker } from 'node:worker_threads'
import {
  finalizeOptimizeBuilds,
  type OptimizeArtifactsRequest,
  type OptimizeArtifactsResponse,
  type OptimizeRawBuild,
  type OptimizeShardPlan,
  type OptimizeWorkItem,
  type Progress,
} from '@giao/go-bridge'

export interface OptimizerJobManagerOptions {
  workerPath: string
  /** Slim numeric shard worker. Falls back to workerPath when omitted. */
  searchWorkerPath?: string
  getBetaPackPath: () => string | null
  onProgress: (progress: Progress) => void
  onStage?: (stage: 'prepare' | 'solve', jobId: number) => void
  onWorkerSpawned?: (worker: Worker, stage: 'prepare' | 'solve', jobId: number) => void
  cpuCount?: number
  parallelThreshold?: number
  cancelTerminateTimeoutMs?: number
  /** Production uses one bounded idle prepare/finalize thread. */
  reuseEngineWorker?: boolean
}

interface ActiveJobState {
  jobId: number
  cancelled: boolean
  settled: boolean
  cancelSab: SharedArrayBuffer
  cancelView: Int32Array
  workers: Set<Worker>
  cancelTimer?: ReturnType<typeof setTimeout>
  finishCancel: () => void
  betaSignature: string
}

export { splitOptimizeWorks } from './splitOptimizeWorks'

/** Raw build combinations per search worker for fast plans (see startShardSolve). */
const FAST_COMBINATIONS_PER_WORKER = 20_000_000

export class OptimizerJobManager {
  private readonly workerPath: string
  private readonly searchWorkerPath: string
  private readonly getBetaPackPath: () => string | null
  private readonly onProgress: (progress: Progress) => void
  private readonly onStage?: (stage: 'prepare' | 'solve', jobId: number) => void
  private readonly onWorkerSpawned?: (
    worker: Worker,
    stage: 'prepare' | 'solve',
    jobId: number
  ) => void
  private readonly cpuCount: number
  private readonly parallelThreshold: number
  private readonly cancelTerminateTimeoutMs: number

  private jobSeq = 0
  private activeJob: ActiveJobState | null = null
  private readonly enginePool?: EngineWorkerPool
  private disposed = false

  constructor(options: OptimizerJobManagerOptions) {
    this.workerPath = options.workerPath
    this.searchWorkerPath = options.searchWorkerPath ?? options.workerPath
    this.getBetaPackPath = options.getBetaPackPath
    this.onProgress = options.onProgress
    this.onStage = options.onStage
    this.onWorkerSpawned = options.onWorkerSpawned
    this.cpuCount = Math.max(1, options.cpuCount ?? os.cpus().length)
    // Spawning cold full-engine shards costs ~0.5s each. Prefer staying on one
    // thread until the search space is large enough to amortize that cost.
    this.parallelThreshold = options.parallelThreshold ?? 2_000_000
    this.cancelTerminateTimeoutMs = options.cancelTerminateTimeoutMs ?? 400
    if (options.reuseEngineWorker) this.enginePool = new EngineWorkerPool(this.workerPath)
  }

  dispose(): void { this.disposed = true; this.cancelCurrent('shutdown'); this.enginePool?.dispose() }

  private onEngine(worker: Worker, event: 'message' | 'error' | 'exit', listener: (...args: any[]) => void): void {
    if (this.enginePool) this.enginePool.on(worker, event, listener)
    else worker.on(event, listener)
  }

  getActiveJobId(): number | null {
    return this.activeJob && !this.activeJob.settled ? this.activeJob.jobId : null
  }

  getActiveWorkerCount(): number {
    return this.activeJob ? this.activeJob.workers.size : 0
  }

  cancelCurrent(_reason = 'user_cancel'): void {
    const job = this.activeJob
    if (!job || job.settled) return
    job.cancelled = true
    Atomics.store(job.cancelView, 0, 1)
    for (const w of job.workers) {
      try {
        w.postMessage({ type: 'cancel' })
      } catch {
        // Ignore already-closed workers
      }
    }
    if (!job.cancelTimer) {
      job.cancelTimer = setTimeout(() => {
        if (!job.settled) {
          job.finishCancel()
        }
      }, this.cancelTerminateTimeoutMs)
    }
  }

  run(request: OptimizeArtifactsRequest): Promise<OptimizeArtifactsResponse> {
    if (this.disposed) return Promise.reject(new Error('优化线程池已关闭'))
    this.cancelCurrent('superseded')

    const jobId = ++this.jobSeq
    const cancelSab = new SharedArrayBuffer(4)
    const cancelView = new Int32Array(cancelSab)
    const betaPackPath = this.getBetaPackPath()
    const t0 = Date.now()

    return new Promise<OptimizeArtifactsResponse>((resolve, reject) => {
      const terminatedWorkers = new WeakSet<Worker>()

      const terminateWorker = (w: Worker) => {
        if (terminatedWorkers.has(w)) return
        terminatedWorkers.add(w)
        job.workers.delete(w)
        void w.terminate().catch(() => {})
      }

      const releaseAllWorkers = () => {
        const snapshot = Array.from(job.workers)
        job.workers.clear()
        for (const w of snapshot) {
          if (terminatedWorkers.has(w)) continue
          terminatedWorkers.add(w)
          void w.terminate().catch(() => {})
        }
      }

      const settle = (
        outcome:
          | { kind: 'resolve'; response: OptimizeArtifactsResponse }
          | { kind: 'reject'; error: Error }
      ) => {
        if (job.settled) return
        job.settled = true
        if (job.cancelTimer) {
          clearTimeout(job.cancelTimer)
          job.cancelTimer = undefined
        }
        if (this.activeJob?.jobId === jobId) {
          this.activeJob = null
        }
        releaseAllWorkers()
        if (outcome.kind === 'resolve') {
          resolve(outcome.response)
        } else {
          reject(outcome.error)
        }
      }

      const settleSuccess = (response: OptimizeArtifactsResponse) => {
        settle({ kind: 'resolve', response })
      }

      const settleError = (error: Error) => {
        settle({ kind: 'reject', error })
      }

      const job: ActiveJobState = {
        jobId,
        cancelled: false,
        settled: false,
        cancelSab,
        cancelView,
        workers: new Set<Worker>(),
        betaSignature: engineBetaSignature(betaPackPath),
        finishCancel: () => {
          settleSuccess({
            builds: [],
            baselineValue: null,
            progress: {
              computed: 0,
              failed: 0,
              skipped: 0,
              remaining: 0,
              total: 0,
            },
            cancelled: true,
            elapsedMs: Date.now() - t0,
          })
        },
      }
      this.activeJob = job

      // Stage 1: Prepare + Prune in Worker (prevents Electron main-thread freeze)
      const preparePayload = { mode: 'prepare', betaPackPath, cancelSab, request }
      let prepWorker: Worker
      try {
      prepWorker = this.enginePool?.acquire(preparePayload, betaPackPath, job.betaSignature) ?? new Worker(this.workerPath, {
        workerData: {
          mode: 'prepare',
          betaPackPath,
          cancelSab,
          request,
        },
      })
      } catch (error) { settleError(error instanceof Error ? error : new Error(String(error))); return }
      job.workers.add(prepWorker)
      this.onWorkerSpawned?.(prepWorker, 'prepare', jobId)
      this.onStage?.('prepare', jobId)

      this.onEngine(prepWorker,
        'message',
        (msg: {
          type: string
          plan?: OptimizeShardPlan
          response?: OptimizeArtifactsResponse
          message?: string
        }) => {
          if (job.settled) return

          if (msg.type === 'cancelled' || job.cancelled || Atomics.load(cancelView, 0) !== 0) {
            job.finishCancel()
            return
          }

          if (msg.type === 'error') {
            settleError(new Error(msg.message ?? 'Optimizer prepare worker error'))
            return
          }

          if (msg.type === 'empty' && msg.response) {
            if (this.enginePool) { job.workers.delete(prepWorker); this.enginePool.release(prepWorker) }
            settleSuccess(msg.response)
            return
          }

          if (msg.type === 'prepared' && msg.plan) {
            const plan = msg.plan
            // Release prepare worker immediately before entering shard solve
            if (this.enginePool) { job.workers.delete(prepWorker); this.enginePool.release(prepWorker) }
            else terminateWorker(prepWorker)

            if (plan.emptyResponse) {
              settleSuccess(plan.emptyResponse)
              return
            }
            if (job.cancelled || Atomics.load(cancelView, 0) !== 0) {
              job.finishCancel()
              return
            }

            // Stage 2: Shard Solve (both single-thread and multi-thread reuse `plan`!)
            this.startShardSolve(
              job,
              request,
              plan,
              betaPackPath,
              settleSuccess,
              settleError,
              terminatedWorkers
            )
          }
        }
      )

      this.onEngine(prepWorker, 'error', (err) => {
        if (job.settled || terminatedWorkers.has(prepWorker)) return
        if (job.cancelled) {
          job.finishCancel()
        } else {
          settleError(err instanceof Error ? err : new Error(String(err)))
        }
      })

      this.onEngine(prepWorker, 'exit', (code) => {
        job.workers.delete(prepWorker)
        if (job.settled || terminatedWorkers.has(prepWorker)) return
        if (job.cancelled) {
          job.finishCancel()
        } else if (code !== 0 || this.enginePool) {
          settleError(new Error(`Optimizer prepare worker exited with code ${code}`))
        }
      })
    })
  }

  private startShardSolve(
    job: ActiveJobState,
    request: OptimizeArtifactsRequest,
    plan: OptimizeShardPlan,
    betaPackPath: string | null,
    settleSuccess: (res: OptimizeArtifactsResponse) => void,
    settleError: (err: Error) => void,
    terminatedWorkers: WeakSet<Worker>
  ): void {
    const requestedThreads =
      typeof request.maxThreads === 'number' &&
      Number.isFinite(request.maxThreads) &&
      request.maxThreads >= 1
        ? Math.min(this.cpuCount, Math.max(1, Math.round(request.maxThreads)))
        : null

    const useParallel =
      plan.initialRemaining >= this.parallelThreshold &&
      this.cpuCount >= 2 &&
      (requestedThreads === null || requestedThreads >= 2)

    const desiredWorkers = requestedThreads ?? Math.min(8, Math.max(2, this.cpuCount - 2))
    const hasFastPlan = Boolean(plan.fastPlan)
    const works = !hasFastPlan && useParallel ? splitOptimizeWorks(plan.works, desiredWorkers) : plan.works
    // A fast plan's unit list is split by hash, so any count works. On Auto threads small plans do
    // not repay the per-worker start-up and plan copy (FAST_COMBINATIONS_PER_WORKER raw combinations
    // each); an explicit thread count is kept as chosen.
    const workerCount = useParallel
      ? hasFastPlan
        ? requestedThreads !== null
          ? desiredWorkers
          : Math.max(1, Math.min(desiredWorkers, Math.floor(plan.totalUnpruned / FAST_COMBINATIONS_PER_WORKER)))
        : Math.max(1, Math.min(desiredWorkers, works.length))
      : 1

    const shards: OptimizeWorkItem[][] = Array.from({ length: workerCount }, () => [])
    if (!hasFastPlan) {
      const shardCounts = new Array<number>(workerCount).fill(0)
      const sortedWorks = works.slice().sort((a, b) => b.count - a.count)
      for (const work of sortedWorks) {
        let minIdx = 0
        for (let i = 1; i < workerCount; i++) {
          if (shardCounts[i]! < shardCounts[minIdx]!) minIdx = i
        }
        shards[minIdx]!.push(work)
        shardCounts[minIdx]! += work.count
      }
    }
    const activeShards = hasFastPlan ? shards : shards.filter((s) => s.length > 0)
    if (!hasFastPlan && activeShards.length === 0) {
      settleSuccess(
        finalizeOptimizeBuilds(
          request,
          plan,
          [],
          {
            computed: 0,
            failed: 0,
            skipped: plan.initialSkipped,
            remaining: 0,
            total: plan.totalUnpruned,
          },
          job.cancelled
        )
      )
      return
    }

    const aggProgress: Progress = {
      computed: 0,
      failed: 0,
      skipped: hasFastPlan ? 0 : plan.initialSkipped,
      remaining: hasFastPlan ? plan.totalUnpruned : plan.initialRemaining,
      total: plan.totalUnpruned,
    }
    const shardRemaining = activeShards.map((s) =>
      hasFastPlan ? Math.ceil(plan.totalUnpruned / activeShards.length) : s.reduce((acc, w) => acc + w.count, 0)
    )
    const mergedBuilds: OptimizeRawBuild[] = []
    const shardBuilds: OptimizeRawBuild[][] = activeShards.map(() => [])
    const shardFinished = new Array<boolean>(activeShards.length).fill(false)
    const sharedTopNBound = activeShards.length > 1 ? createSharedSearchBound() : undefined
    const referenceProgress: Progress = { ...aggProgress }
    let finishedCount = 0
    let anyCancelled = false
    let lastSentMs = 0

    job.finishCancel = () => {
      // Skip finalizeCharacterBuild work on cancel — the UI discards results.
      settleSuccess({
        builds: [],
        baselineValue: plan.baselineValue,
        progress: { ...aggProgress },
        cancelled: true,
        elapsedMs: Date.now() - plan.t0,
      })
    }

    const finishWithBuilds = (rawBuilds: OptimizeRawBuild[], progress: Progress, cancelled: boolean) => {
      if (cancelled || job.cancelled || Atomics.load(job.cancelView, 0) !== 0) {
        job.finishCancel()
        return
      }
      // Full formula re-eval stays off the Electron main thread.
      const finalizePayload = { mode: 'finalize', betaPackPath, cancelSab: job.cancelSab,
        request, plan, builds: rawBuilds, progress, cancelled: false }
      let finalizeWorker: Worker
      try {
      finalizeWorker = this.enginePool?.acquire(finalizePayload, betaPackPath, job.betaSignature) ?? new Worker(this.workerPath, {
        workerData: {
          mode: 'finalize',
          betaPackPath,
          cancelSab: job.cancelSab,
          request,
          plan,
          builds: rawBuilds,
          progress,
          cancelled: false,
        },
        resourceLimits: { maxOldGenerationSizeMb: 512 },
      })
      } catch (error) { settleError(error instanceof Error ? error : new Error(String(error))); return }
      job.workers.add(finalizeWorker)
      this.onEngine(finalizeWorker, 'message', (msg: { type: string; response?: OptimizeArtifactsResponse; message?: string }) => {
        if (job.settled) return
        if (msg.type === 'cancelled' || job.cancelled || Atomics.load(job.cancelView, 0) !== 0) {
          job.finishCancel()
          return
        }
        if (msg.type === 'error') {
          settleError(new Error(msg.message ?? 'Optimizer finalize worker error'))
          return
        }
        if (msg.type === 'finalized' && msg.response) {
          if (this.enginePool) { job.workers.delete(finalizeWorker); this.enginePool.release(finalizeWorker) }
          settleSuccess(msg.response)
        }
      })
      this.onEngine(finalizeWorker, 'error', (err) => {
        if (job.settled || terminatedWorkers.has(finalizeWorker)) return
        if (job.cancelled) job.finishCancel()
        else settleError(err instanceof Error ? err : new Error(String(err)))
      })
      this.onEngine(finalizeWorker, 'exit', (code) => {
        job.workers.delete(finalizeWorker)
        if (job.settled || terminatedWorkers.has(finalizeWorker)) return
        if (job.cancelled) job.finishCancel()
        else if (code !== 0 || this.enginePool) settleError(new Error(`Optimizer finalize worker exited with code ${code}`))
      })
    }

    const spawned: Worker[] = activeShards.map((shardWorks, idx) => {
      const worker = new Worker(this.searchWorkerPath, {
        workerData: {
          mode: 'shard',
          cancelSab: job.cancelSab,
          nodes: hasFastPlan ? [] : plan.pruned.nodes,
          minimum: hasFastPlan ? [] : plan.pruned.minimum,
          candidates: hasFastPlan ? [] : plan.pruned.candidates,
          works: shardWorks,
          fastPlan: plan.fastPlan,
          shard: hasFastPlan ? { index: idx, count: activeShards.length } : undefined,
          topN: plan.topN,
          sharedTopNBound,
          detectTies: activeShards.length > 1,
        },
        resourceLimits: { maxOldGenerationSizeMb: 384 },
      })
      job.workers.add(worker)
      this.onWorkerSpawned?.(worker, 'solve', job.jobId)

      worker.on(
        'message',
        (msg: {
          type: string
          builds?: OptimizeRawBuild[]
          delta?: { computed: number; failed: number; skipped: number; remaining: number }
          chunk?: {
            builds: OptimizeRawBuild[]
            computed: number
            failed: number
            skipped: number
            remaining: number
            cancelled: boolean
          }
          message?: string
        }) => {
          if (job.settled) return

          if (msg.type === 'builds' && msg.builds) {
            shardBuilds[idx] = msg.builds
            mergedBuilds.splice(0, mergedBuilds.length, ...shardBuilds.flat())
            if (sharedTopNBound) publishTopNSearchBound(sharedTopNBound, mergedBuilds, plan.topN)
          } else if (msg.type === 'reference_delta' && msg.delta) {
            referenceProgress.computed += msg.delta.computed
            referenceProgress.failed += msg.delta.failed
            referenceProgress.skipped += msg.delta.skipped
            referenceProgress.remaining = msg.delta.remaining
            if (this.activeJob?.jobId === job.jobId) this.onProgress({ ...referenceProgress })
          } else if (msg.type === 'reference_done' && msg.chunk) {
            finishWithBuilds(
              msg.chunk.builds,
              referenceProgress,
              msg.chunk.cancelled || job.cancelled,
            )
          } else if (msg.type === 'delta' && msg.delta) {
            aggProgress.computed += msg.delta.computed
            aggProgress.failed += msg.delta.failed
            aggProgress.skipped += msg.delta.skipped
            shardRemaining[idx] = msg.delta.remaining
            aggProgress.remaining = shardRemaining.reduce((a, b) => a + b, 0)
            const now = Date.now()
            if (now - lastSentMs >= 50 && this.activeJob?.jobId === job.jobId) {
              this.onProgress({ ...aggProgress })
              lastSentMs = now
            }
          } else if (msg.type === 'shard_done' && msg.chunk) {
            if (shardFinished[idx]) return
            shardFinished[idx] = true
            shardBuilds[idx] = msg.chunk.builds
            mergedBuilds.splice(0, mergedBuilds.length, ...shardBuilds.flat())
            if (msg.chunk.cancelled || job.cancelled || Atomics.load(job.cancelView, 0) !== 0) {
              anyCancelled = true
            }
            finishedCount += 1
            if (finishedCount === activeShards.length) {
              if (this.activeJob?.jobId === job.jobId) {
                this.onProgress({ ...aggProgress })
              }
              if (anyCancelled) {
                job.finishCancel()
              } else if (activeShards.length > 1 && needsReferenceTieOrder(mergedBuilds, plan.topN)) {
                this.onProgress({ ...referenceProgress })
                spawned[0]!.postMessage({
                  type: 'reference',
                  input: {
                    nodes: hasFastPlan ? [] : plan.pruned.nodes,
                    minimum: referenceRerunMinimum(plan.pruned.minimum, mergedBuilds, plan.topN),
                    candidates: hasFastPlan ? [] : plan.pruned.candidates,
                    works: hasFastPlan ? [] : plan.works,
                    fastPlan: plan.fastPlan,
                    topN: plan.topN,
                  },
                })
              } else {
                finishWithBuilds(mergedBuilds, aggProgress, false)
              }
            }
          } else if (msg.type === 'error') {
            settleError(new Error(msg.message ?? 'Optimizer worker error'))
          }
        }
      )

      worker.on('error', (err) => {
        if (job.settled || terminatedWorkers.has(worker)) return
        if (job.cancelled) {
          job.finishCancel()
        } else {
          settleError(err instanceof Error ? err : new Error(String(err)))
        }
      })

      worker.on('exit', (code) => {
        job.workers.delete(worker)
        if (job.settled || terminatedWorkers.has(worker)) return
        if (job.cancelled) {
          if (!shardFinished[idx]) {
            shardFinished[idx] = true
            finishedCount += 1
          }
          if (finishedCount >= activeShards.length) {
            job.finishCancel()
          }
        } else if (code !== 0) {
          settleError(new Error(`Optimizer worker exited with code ${code}`))
        }
      })

      return worker
    })

    if (spawned.length > 0) {
      this.onStage?.('solve', job.jobId)
    }

    if (job.cancelled || Atomics.load(job.cancelView, 0) !== 0) {
      for (const w of spawned) {
        try {
          w.postMessage({ type: 'cancel' })
        } catch {
          // Ignore already-closed workers
        }
      }
    }
  }
}
