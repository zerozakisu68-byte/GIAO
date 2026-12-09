import { fork, type ChildProcess } from 'node:child_process'
import type { ExtremePanelProgress, ExtremePanelRequest, ExtremePanelResponse } from '@giao/go-bridge'

type Task = { request: ExtremePanelRequest; progress: (p: ExtremePanelProgress) => void; resolve: (r: ExtremePanelResponse) => void; reject: (e: Error) => void; settled: boolean }

/** Hold the single process slot until close, including after cancellation. */
export class ExtremePanelJob {
  private active: { task: Task; child: ChildProcess } | null = null
  private pending: Task | null = null
  private disposed = false
  constructor(private processPath: string, private betaPath: () => string | null, private timeoutMs = 300000) {}

  cancel() {
    if (this.pending) { this.finish(this.pending, new Error('极限面板模拟已取消')); this.pending = null }
    if (this.active) { this.finish(this.active.task, new Error('极限面板模拟已取消')); this.active.child.kill() }
  }
  dispose() { this.disposed = true; this.cancel() }
  run(request: ExtremePanelRequest, progress: (p: ExtremePanelProgress) => void): Promise<ExtremePanelResponse> {
    if (this.disposed) return Promise.reject(new Error('极限面板模拟已关闭'))
    this.cancel()
    return new Promise((resolve, reject) => {
      this.pending = { request, progress, resolve, reject, settled: false }
      this.drain()
    })
  }
  private finish(task: Task, error?: Error, response?: ExtremePanelResponse) {
    if (task.settled) return
    task.settled = true
    error ? task.reject(error) : task.resolve(response!)
  }
  private drain() {
    if (this.disposed || this.active || !this.pending) return
    const task = this.pending; this.pending = null
    let child: ChildProcess
    try {
      child = fork(this.processPath, [], { execArgv: ['--max-old-space-size=768'], env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
        stdio: ['ignore', 'ignore', 'pipe', 'ipc'], serialization: 'advanced', windowsHide: true })
    } catch (error) {
      this.finish(task, error instanceof Error ? error : new Error(String(error)))
      queueMicrotask(() => this.drain()); return
    }
    this.active = { task, child }
    const timer = setTimeout(() => { this.finish(task, new Error('极限面板模拟超时，请限定套装或主词条后重试')); child.kill() }, this.timeoutMs)
    let stderr = ''
    child.stderr?.on('data', data => { stderr = (stderr + String(data)).slice(-4000) })
    child.on('message', (raw: unknown) => {
      if (task.settled) return
      const msg = raw as { type: string; response: ExtremePanelResponse; progress: ExtremePanelProgress; message: string }
      if (msg.type === 'progress') task.progress(msg.progress)
      else { this.finish(task, msg.type === 'done' ? undefined : new Error(msg.message || '极限面板模拟失败'), msg.response); child.kill() }
    })
    child.once('error', error => { this.finish(task, error); child.kill() })
    child.once('close', () => {
      clearTimeout(timer)
      if (!task.settled) this.finish(task, new Error(`极限面板计算进程异常退出${/heap|memory/i.test(stderr) ? '（内存不足，请缩小套装或主词条范围）' : ''}`))
      if (this.active?.child === child) this.active = null
      this.drain()
    })
    child.send({ request: task.request, betaPackPath: this.betaPath() }, error => { if (error) { this.finish(task, error); child.kill() } })
  }
}
