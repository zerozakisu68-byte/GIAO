import { Worker } from 'node:worker_threads'
import { runOptimizeWorksChunk, type OptimizeSearchInput, type OptimizeSearchResult } from '../../../packages/go-bridge/src/engine/OptimizeSearch'
import { createSharedSearchBound, referenceRerunMinimum } from '../../../packages/go-bridge/src/engine/SharedSearchBound'
import { splitOptimizeWorks } from './splitOptimizeWorks'

type Task = { id: number; input: OptimizeSearchInput; sharedBound?: SharedArrayBuffer; resolve: (r: OptimizeSearchResult) => void; reject: (e: Error) => void }
type Slot = { worker: Worker; task?: Task }

/** One fixed-size pool for the whole investment job, never one pool per scenario. */
export class InvestmentSearchPool {
  private slots: Slot[] = []
  private queue: Task[] = []
  private sequence = 0
  private closed = false
  private failure?: Error
  private terminations: Promise<unknown>[] = []
  constructor(private workerPath: string, readonly concurrency: number) {
    if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 8) throw new Error('Invalid search concurrency')
  }
  async solve(input: OptimizeSearchInput): Promise<OptimizeSearchResult> {
    if (this.closed) throw this.failure ?? new Error('精算已停止')
    if (input.fastPlan) {
      return this.enqueue(input)
    }
    const count = input.works.reduce((sum, work) => sum + work.count, 0)
    // Tiny searches are cheaper than cloning and scheduling a worker task.
    if (count < 50000) return runOptimizeWorksChunk(input)
    const works = count >= 200000 ? splitOptimizeWorks(input.works, this.concurrency) : input.works
    const shards = Math.min(this.concurrency, works.length)
    if (shards <= 1 || input.topN !== 1) return this.enqueue(input)
    const groups = Array.from({ length: shards }, () => [] as OptimizeSearchInput['works'])
    works.forEach((work, index) => groups[index % shards]!.push(work))
    const sharedBound = createSharedSearchBound()
    const chunks = await Promise.all(groups.map(works => this.enqueue({ ...input, works }, sharedBound)))
    const builds = chunks.flatMap(chunk => chunk.builds).sort((a, b) => b.value - a.value)
    const best = builds[0], second = builds[1]
    // Preserve the original solver's exact tie ordering, including near ties.
    // Re-run with the known Top-1 floor so the fallback is not a full brute sweep.
    if (best && second && Math.abs(best.value - second.value) <= Math.max(1e-7, Math.abs(best.value) * 1e-12)) {
      return this.enqueue({
        ...input,
        minimum: referenceRerunMinimum(input.minimum, builds, 1),
      })
    }
    return { builds: builds.slice(0, 1), computed: chunks.reduce((s, c) => s + c.computed, 0),
      failed: chunks.reduce((s, c) => s + c.failed, 0), skipped: chunks.reduce((s, c) => s + c.skipped, 0),
      remaining: chunks.reduce((s, c) => s + c.remaining, 0), cancelled: chunks.some(c => c.cancelled) }
  }
  private enqueue(input: OptimizeSearchInput, sharedBound?: SharedArrayBuffer): Promise<OptimizeSearchResult> {
    if (this.closed) return Promise.reject(this.failure ?? new Error('精算已停止'))
    return new Promise((resolve, reject) => {
      this.queue.push({ id: ++this.sequence, input, sharedBound, resolve, reject })
      this.drain()
    })
  }
  private drain() {
    if (this.closed) return
    while (this.queue.length) {
      let slot = this.slots.find(s => !s.task)
      if (!slot) {
        if (this.slots.length >= this.concurrency) return
        let worker: Worker
        try { worker = new Worker(this.workerPath, { resourceLimits: { maxOldGenerationSizeMb: 256 } }) }
        catch (error) { this.abort(error instanceof Error ? error : new Error(String(error))); return }
        slot = { worker }; this.slots.push(slot)
        const current = slot
        worker.on('message', (msg: { id: number; result: OptimizeSearchResult; error?: string }) => {
          if (this.closed || msg.id !== current.task?.id) return
          if (msg.error) { this.abort(new Error(msg.error)); return }
          const task = current.task; current.task = undefined
          task.resolve(msg.result); this.drain()
        })
        worker.once('error', error => this.abort(error))
        worker.once('exit', () => { if (!this.closed) this.abort(new Error('精算搜索线程异常退出')) })
      }
      slot.task = this.queue.shift()!
      try { slot.worker.postMessage({ id: slot.task.id, input: slot.task.input, sharedBound: slot.task.sharedBound }) }
      catch (error) { this.abort(error instanceof Error ? error : new Error(String(error))); return }
    }
  }
  private abort(error: Error) {
    if (this.closed) return
    this.closed = true; this.failure = error
    for (const task of [...this.queue, ...this.slots.flatMap(s => s.task ? [s.task] : [])]) task.reject(error)
    this.queue = []
    this.terminations = this.slots.map(slot => slot.worker.terminate().catch(() => {}))
  }
  async dispose() {
    this.abort(new Error('精算已停止'))
    await Promise.all(this.terminations)
  }
}
