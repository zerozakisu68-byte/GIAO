import { Worker } from 'node:worker_threads'
import { statSync } from 'node:fs'

export function engineBetaSignature(betaPath: string | null): string {
  if (!betaPath) return ''
  try { const s = statSync(betaPath, { bigint: true }); return `${betaPath}:${s.mtimeNs}:${s.size}` }
  catch { return `${betaPath}:missing` }
}

/** One idle full-engine thread; numeric search workers keep their existing lifecycle. */
export class EngineWorkerPool {
  private idle?: { worker: Worker; signature: string; timer: ReturnType<typeof setTimeout> }
  private all = new Set<Worker>()
  private uses = new WeakMap<Worker, number>()
  private signatures = new WeakMap<Worker, string>()
  private leaseListeners = new WeakMap<Worker, Array<{ event: string; listener: (...args: any[]) => void }>>()
  private disposed = false

  constructor(private path: string, private idleMs = 30_000, private maxUses = 24) {}

  acquire(payload: Record<string, unknown>, betaPath: string | null, expectedSignature?: string): Worker {
    if (this.disposed) throw new Error('优化线程池已关闭')
    const signature = engineBetaSignature(betaPath)
    if (expectedSignature !== undefined && expectedSignature !== signature) throw new Error('Beta资料已更新，请重新开始优化')
    let worker: Worker | undefined
    if (this.idle) {
      const idle = this.idle
      this.idle = undefined
      clearTimeout(idle.timer)
      if (idle.signature === signature && idle.worker.threadId !== -1) worker = idle.worker
      else void idle.worker.terminate()
    }
    if (!worker) {
      worker = new Worker(this.path, { workerData: { mode: 'engine_service', betaPackPath: betaPath },
        resourceLimits: { maxOldGenerationSizeMb: 512 } })
      this.all.add(worker)
      this.signatures.set(worker, signature)
      // These listeners survive lease release and handle idle failures safely.
      const current = worker
      const handlers = { error: () => this.forget(current), exit: () => this.forget(current) }
      worker.on('error', handlers.error)
      worker.on('exit', handlers.exit)
    }
    worker.ref()
    this.uses.set(worker, (this.uses.get(worker) ?? 0) + 1)
    // Queueing the send lets the caller install its task listeners first.
    const leased = worker
    queueMicrotask(() => {
      if (leased.threadId !== -1) {
        try { leased.postMessage({ type: 'engine_task', payload }) }
        catch (error) { leased.emit('error', error) }
      }
    })
    return worker
  }

  release(worker: Worker): void {
    if (!this.all.has(worker)) return
    // A completed lease must retain no old job callbacks or requests.
    for (const { event, listener } of this.leaseListeners.get(worker) ?? []) worker.removeListener(event, listener)
    this.leaseListeners.delete(worker)
    if (this.disposed || worker.threadId === -1 || (this.uses.get(worker) ?? 0) >= this.maxUses) {
      void worker.terminate(); return
    }
    if (this.idle) { clearTimeout(this.idle.timer); void this.idle.worker.terminate() }
    const timer = setTimeout(() => {
      if (this.idle?.worker === worker) this.idle = undefined
      void worker.terminate()
    }, this.idleMs)
    timer.unref()
    worker.unref()
    this.idle = { worker, signature: this.signatures.get(worker)!, timer }
  }

  dispose(): void {
    this.disposed = true
    if (this.idle) clearTimeout(this.idle.timer)
    this.idle = undefined
    for (const worker of this.all) void worker.terminate()
    this.all.clear()
  }

  on(worker: Worker, event: 'message' | 'error' | 'exit', listener: (...args: any[]) => void): void {
    this.leaseListeners.set(worker, [...(this.leaseListeners.get(worker) ?? []), { event, listener }])
    worker.on(event, listener)
  }

  private forget(worker: Worker): void {
    this.all.delete(worker)
    if (this.idle?.worker === worker) { clearTimeout(this.idle.timer); this.idle = undefined }
  }
}
