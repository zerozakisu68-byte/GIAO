import { Worker } from 'node:worker_threads'
import type { InvestmentLeaderPruning, InvestmentRequest, InvestmentScenario, InvestmentShardResult } from '@giao/go-bridge'

type Pending = { resolve: (r: InvestmentShardResult) => void; reject: (e: Error) => void }
type Slot = { worker: Worker; pending?: Pending & { id: number } }

/**
 * Fixed investment threads, addressed by index so the coordinator can keep related scenarios on
 * the thread whose caches already hold them. Each thread runs one shard at a time.
 */
export class InvestmentShardPool {
  private slots: Slot[]
  private sequence = 0
  private closed = false
  private failure?: Error
  private terminations: Promise<unknown>[] = []
  constructor(workerPath: string, readonly size: number, request: InvestmentRequest, betaPackPath?: string | null, heapMb = 1024) {
    if (!Number.isInteger(size) || size < 1 || size > 8) throw new Error('Invalid investment concurrency')
    this.slots = Array.from({ length: size }, () => {
      const worker = new Worker(workerPath, { workerData: { request, betaPackPath }, resourceLimits: { maxOldGenerationSizeMb: heapMb } })
      const slot: Slot = { worker }
      worker.on('message', (msg: { id: number; result?: InvestmentShardResult; error?: string }) => {
        const pending = slot.pending
        if (this.closed || !pending || msg.id !== pending.id) return
        slot.pending = undefined
        if (msg.error) { this.abort(new Error(msg.error)); pending.reject(new Error(msg.error)); return }
        pending.resolve(msg.result!)
      })
      worker.once('error', error => this.abort(error))
      worker.once('exit', () => { if (!this.closed) this.abort(new Error('精算线程异常退出')) })
      return slot
    })
  }
  run(index: number, indices: number[], fullStats: boolean, prune: InvestmentLeaderPruning | undefined, scenarios: InvestmentScenario[]): Promise<InvestmentShardResult> {
    if (this.closed) return Promise.reject(this.failure ?? new Error('精算已停止'))
    const slot = this.slots[index]
    if (!slot) return Promise.reject(new Error('Unknown investment thread'))
    if (slot.pending) return Promise.reject(new Error('Investment thread is busy'))
    return new Promise((resolve, reject) => {
      const id = ++this.sequence
      slot.pending = { id, resolve, reject }
      try { slot.worker.postMessage({ id, indices, fullStats, prune, scenarios }) }
      catch (error) { this.abort(error instanceof Error ? error : new Error(String(error))) }
    })
  }
  private abort(error: Error) {
    if (this.closed) return
    this.closed = true; this.failure = error
    for (const slot of this.slots) { slot.pending?.reject(error); slot.pending = undefined }
    this.terminations = this.slots.map(slot => slot.worker.terminate().catch(() => {}))
  }
  async dispose() {
    this.abort(new Error('精算已停止'))
    await Promise.all(this.terminations)
  }
}
