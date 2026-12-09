import { fork, type ChildProcess } from 'node:child_process'
import { statSync } from 'node:fs'

type Task = {
  lane: string
  mode: 'live' | 'sheet'
  request: unknown
  resolve: (response: any) => void
  reject: (error: Error) => void
  settled: boolean
}
export type EvaluationDiagnostic = (event: string, details: Record<string, unknown>) => void
type ProcessState = { child: ChildProcess; ready: boolean; stopping: boolean; signature: string; betaPath: string | null; stderr: string; requests: number }

/** Only the latest request per lane is queued. A killed process occupies the single
 * execution slot until its close event confirms that its resources were released. */
export class LiveEvaluationManager {
  private tasks = new Map<string, Task>()
  private active: { task: Task; id: number; timer: ReturnType<typeof setTimeout>; sent: boolean } | null = null
  private process: ProcessState | null = null
  private sequence = 0
  private disposed = false

  constructor(private processPath: string, private betaPath: () => string | null,
    private diagnostic: EvaluationDiagnostic = () => {}) {}

  cancel(lane: string) {
    const task = this.tasks.get(lane)
    if (!task) return
    this.settle(task, new Error('计算已被新设置替代'))
    if (this.active?.task === task) this.stopProcess()
  }

  dispose() {
    this.disposed = true
    for (const lane of [...this.tasks.keys()]) this.cancel(lane)
    this.stopProcess()
  }

  run(lane: string, mode: 'live' | 'sheet', request: unknown): Promise<any> {
    if (this.disposed) return Promise.reject(new Error('实时计算已关闭'))
    this.cancel(lane)
    if (lane === 'base') this.cancel('preview')
    return new Promise((resolve, reject) => {
      this.tasks.set(lane, { lane, mode, request, resolve, reject, settled: false })
      this.drain()
    })
  }

  private settle(task: Task, error?: Error, response?: unknown) {
    if (task.settled) return
    task.settled = true
    if (this.tasks.get(task.lane) === task) this.tasks.delete(task.lane)
    if (error) task.reject(error)
    else task.resolve(response)
  }

  private drain() {
    if (this.disposed || this.active) return
    const task = [...this.tasks.values()].sort((a, b) =>
      this.priority(a.lane) - this.priority(b.lane))[0]
    if (!task) return
    const betaPackPath = this.betaPath()
    let signature = betaPackPath ?? ''
    if (betaPackPath) {
      try { const stat = statSync(betaPackPath, { bigint: true }); signature += `:${stat.mtimeNs}:${stat.size}` } catch { /* Loading reports the actual error. */ }
    }
    if (this.process && (this.process.signature !== signature || this.process.stopping)) {
      this.stopProcess()
      return
    }
    if (!this.process) this.spawnProcess(task, betaPackPath, signature)
    const state = this.process
    if (!state || state.stopping) return
    const id = ++this.sequence
    const timer = setTimeout(() => {
      this.report(task, 'evaluation_timeout', { pid: state.child.pid })
      this.settle(task, new Error('实时计算超时，请减少同时预览的条件'))
      this.stopProcess()
    }, 60000)
    this.active = { task, id, timer, sent: false }
    this.sendActive(state)
  }

  private stopProcess() {
    const state = this.process
    if (!state || state.stopping) return
    state.stopping = true
    if (this.active) clearTimeout(this.active.timer)
    state.child.kill()
  }

  private sendActive(state: ProcessState) {
    const active = this.active
    if (!active || active.sent || active.task.settled || !state.ready || state.stopping || this.process !== state) return
    active.sent = true
    const failed = (error: Error | null) => {
      if (!error || this.active !== active || active.task.settled) return
      this.report(active.task, 'evaluation_send_failed', { message: error.message })
      this.settle(active.task, error)
      this.stopProcess()
    }
    try { state.child.send({ id: active.id, mode: active.task.mode, request: active.task.request, betaPackPath: state.betaPath }, failed) }
    catch (error) { failed(error instanceof Error ? error : new Error(String(error))) }
  }

  private spawnProcess(task: Task, betaPackPath: string | null, signature: string) {
    let child: ChildProcess
    try {
      child = fork(this.processPath, [], {
        execArgv: ['--max-old-space-size=768'],
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
        stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
        serialization: 'advanced',
        windowsHide: true,
      })
    } catch (error) {
      this.report(task, 'evaluation_spawn_failed', { message: String(error) })
      this.settle(task, error instanceof Error ? error : new Error(String(error)))
      queueMicrotask(() => this.drain())
      return
    }
    const state: ProcessState = { child, ready: false, stopping: false, signature, betaPath: betaPackPath, stderr: '', requests: 0 }
    this.process = state
    child.stderr?.on('data', chunk => { state.stderr = (state.stderr + String(chunk)).slice(-16000) })
    child.on('message', (raw: unknown) => {
      const active = this.active
      const msg = raw as { id?: number; type?: string; response?: unknown; message?: string; rss?: number }
      if (state.stopping || this.process !== state || !active || active.task.settled || msg.id !== active.id) return
      clearTimeout(active.timer)
      if (msg.type === 'evaluation_done') this.settle(active.task, undefined, msg.response)
      else {
        this.report(active.task, 'evaluation_error', { message: msg.message })
        this.settle(active.task, new Error(msg.message ?? '实时计算失败'))
      }
      this.active = null
      // Recycle while idle; completed replies have already been delivered.
      if (++state.requests >= 256 || (msg.rss ?? 0) > 512 * 1024 * 1024 || msg.type !== 'evaluation_done') this.stopProcess()
      this.drain()
    })
    child.once('error', error => {
      if (this.process !== state) return
      if (this.active) {
        this.report(this.active.task, 'evaluation_process_error', { message: error.message })
        this.settle(this.active.task, error)
      }
      this.stopProcess()
    })
    child.once('close', (code, signal) => {
      if (this.process !== state) return
      const active = this.active
      if (active) {
        clearTimeout(active.timer)
        if (!active.task.settled) {
          this.report(active.task, 'evaluation_process_exited', { pid: child.pid, code, signal, stderr: state.stderr })
          this.settle(active.task, new Error('实时计算进程异常退出，主窗口已保留；请重新切换该 Buff'))
        }
      }
      this.active = null
      this.process = null
      this.drain()
    })
    child.once('spawn', () => {
      state.ready = true
      this.sendActive(state)
    })
  }

  private priority(lane: string) { return lane === 'base' ? 0 : lane === 'sheet' ? 1 : 2 }

  private report(task: Task, event: string, details: Record<string, unknown>) {
    const request = (task.request ?? {}) as { character?: { key?: string }; teammates?: Array<{ character?: { key?: string } }>; conditionals?: Array<{ src?: string; sheet?: string; name?: string; value?: unknown }> }
    this.diagnostic(event, {
      ...details, lane: task.lane, mode: task.mode,
      character: request.character?.key,
      teammates: Array.isArray(request.teammates) ? request.teammates.slice(0, 3).map(m => m?.character?.key) : undefined,
      conditions: Array.isArray(request.conditionals) ? request.conditionals.slice(0, 200).map(c => ({ src: c?.src, sheet: c?.sheet, name: c?.name, value: c?.value })) : undefined,
    })
  }
}
