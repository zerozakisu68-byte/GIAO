import { fork, type ChildProcess } from 'node:child_process'
import type { InvestmentRequest, InvestmentResponse } from '@giao/go-bridge'

/** Process isolation contains heap/native failures; the slot remains held until close. */
export class InvestmentJob {
  private active?: { child: ChildProcess; cancel: () => void }
  private cleanup: Promise<void> = Promise.resolve()
  private disposed = false
  private revision = 0
  constructor(private processPath: string, private betaPath: () => string | null) {}
  cancel() { this.revision++; this.active?.cancel() }
  dispose() { this.disposed = true; this.cancel() }
  async run(request: InvestmentRequest, progress: (r: InvestmentResponse) => void): Promise<InvestmentResponse> {
    if (this.active) throw new Error('已有投资对比正在计算，请先取消')
    const revision = this.revision
    await this.cleanup
    if (revision !== this.revision) return { baseline: null, rows: [], total: 0, cancelled: true }
    if (this.disposed) throw new Error('投资对比已关闭')
    if (this.active) throw new Error('已有投资对比正在计算，请先取消')
    return new Promise((resolve, reject) => {
      let child: ChildProcess
      try {
        child = fork(this.processPath, [], { execArgv: ['--max-old-space-size=768'], env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
          stdio: ['ignore', 'ignore', 'pipe', 'ipc'], serialization: 'advanced', windowsHide: true })
      } catch (error) { reject(error); return }
      let settled = false, stderr = ''
      let latest: InvestmentResponse = { baseline: null, rows: [], total: 0, cancelled: false }
      const finish = (error?: Error, response?: InvestmentResponse) => {
        if (settled) return
        settled = true
        if (this.active?.child === child) this.active = undefined
        error ? reject(error) : resolve(response!)
        child.kill()
      }
      this.active = { child, cancel: () => finish(undefined, { ...latest, cancelled: true }) }
      this.cleanup = new Promise(done => child.once('close', () => {
        if (!settled) finish(new Error(`精算进程异常退出${/heap|memory/i.test(stderr) ? '：内存不足，请缩小候选范围后重试' : ''}`))
        done()
      }))
      child.stderr?.on('data', data => { stderr = (stderr + String(data)).slice(-4000) })
      child.on('message', (raw: unknown) => {
        if (settled) return
        const msg = raw as { type: string; response: InvestmentResponse; message?: string }
        if (msg.type === 'progress') { latest = msg.response; progress(latest) }
        else if (msg.type === 'done') finish(undefined, msg.response)
        else finish(new Error(msg.message || '精算失败'))
      })
      child.once('error', error => finish(error))
      try { child.send({ request, betaPackPath: this.betaPath() }, error => { if (error) finish(error) }) }
      catch (error) { finish(error instanceof Error ? error : new Error(String(error))) }
    })
  }
}
