import { spawn } from 'node:child_process'
import { isCurrentProcessAdmin, launchElevatedScanner, type ScannerProcess } from './scannerTransport'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
import type { IArtifact } from '@giao/go-bridge'
import type {
  ScannerCalibrationResult,
  ScannerStartConfig,
  ScannerStatusInfo,
  ScannerWindowInfo,
} from './types'

interface PendingRpc {
  child: ScannerProcess
  resolve: (value: unknown) => void
  reject: (reason: Error) => void
  timer: NodeJS.Timeout
}

/**
 * Manages the Python 3.13 native Windows OCR scanner sidecar over line-delimited JSON-RPC (stdio).
 */
export class ScannerSidecarManager extends EventEmitter {
  private proc: ScannerProcess | null = null
  private nextId = 1
  private pending = new Map<number, PendingRpc>()
  private readonly completedProcesses = new WeakSet<ScannerProcess>()
  private partial = new Map<number, { artifact: IArtifact; meta: unknown }>()
  private scanStartedAt = 0
  private scanGeneration = 0
  private runningScan = false
  private currentMode: string | null = null
  private spawnedSrcMtimeMs = 0
  private elevated = process.env.GIAO_SCANNER_ELEVATED === '1'
  enableElevation() { if (this.runningScan) throw new Error('请先停止扫描再切换扫描器权限。'); this.dispose(); this.elevated=true }
  private readonly repoRoot: string
  private readonly resourcesPath?: string
  private readonly getParentHwnd?: () => number | undefined

  constructor(repoRoot: string, resourcesPath?: string, getParentHwnd?: () => number | undefined) {
    super()
    this.repoRoot = repoRoot
    this.resourcesPath = resourcesPath
    this.getParentHwnd = getParentHwnd
  }

  private resolveElevatorExecutable(): string | undefined {
    const candidates = [
      ...(this.resourcesPath ? [path.join(this.resourcesPath, 'capture', 'giao-capture.exe')] : []),
      path.join(this.repoRoot, 'capture', 'dist', 'giao-capture.exe'),
    ]
    return candidates.find((p) => fs.existsSync(p))
  }

  private getScannerSourceMaxMtimeMs(): number {
    if (this.resourcesPath) {
      const packagedExe = path.join(this.resourcesPath, 'scanner', 'giao-scanner.exe')
      if (fs.existsSync(packagedExe)) return 0
    }
    const srcDir = path.join(this.repoRoot, 'scanner', 'src', 'giao_scanner')
    try {
      let maxMtime = 0
      for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
        if (entry.isFile() && entry.name.endsWith('.py')) {
          const st = fs.statSync(path.join(srcDir, entry.name))
          if (st.mtimeMs > maxMtime) maxMtime = st.mtimeMs
        }
      }
      return maxMtime
    } catch {
      return 0
    }
  }

  private ensureFreshProcessIfSourceChanged(): void {
    if (!this.proc || this.runningScan || this.spawnedSrcMtimeMs <= 0) return
    const latest = this.getScannerSourceMaxMtimeMs()
    if (latest > this.spawnedSrcMtimeMs) {
      this.dispose()
    }
  }

  resolvePythonExecutable(): { command: string; args: string[]; cwd: string; env: NodeJS.ProcessEnv } | null {
    // 1. Packaged standalone executable in Electron extraResources
    if (this.resourcesPath) {
      const packagedExe = path.join(this.resourcesPath, 'scanner', 'giao-scanner.exe')
      if (fs.existsSync(packagedExe)) {
        return {
          command: packagedExe,
          args: ['rpc'],
          cwd: path.dirname(packagedExe),
          env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' },
        }
      }
    }

    // 2. Development virtualenv inside d:\GIAO\scanner\.venv
    const venvPython = path.join(this.repoRoot, 'scanner', '.venv', 'Scripts', 'python.exe')
    const scannerSrc = path.join(this.repoRoot, 'scanner', 'src')
    if (fs.existsSync(venvPython) && fs.existsSync(scannerSrc)) {
      return {
        command: venvPython,
        args: ['-u', '-m', 'giao_scanner.cli', 'rpc'],
        cwd: path.join(this.repoRoot, 'scanner'),
        env: {
          ...process.env,
          PYTHONUTF8: '1',
          PYTHONIOENCODING: 'utf-8',
          PYTHONPATH: scannerSrc,
        },
      }
    }

    return null
  }

  getStatus(isAdmin = false): ScannerStatusInfo {
    const resolved = this.resolvePythonExecutable()
    return {
      available: Boolean(resolved),
      pythonPath: resolved?.command ?? null,
      running: this.runningScan,
      mode: this.currentMode,
      isAdmin,
    }
  }

  async checkPrivileges(timeoutMs?: number): Promise<{ isAdmin: boolean }> {
    const needsFreshElevation = this.elevated && (!this.proc || this.proc.killed || this.proc.exitCode !== null)
    const effectiveTimeout = timeoutMs ?? (needsFreshElevation ? 65000 : 15000)
    try {
      return await this.call<{ isAdmin: boolean }>('check_privileges', {}, effectiveTimeout)
    } catch {
      if (needsFreshElevation) {
        this.elevated = false
        this.dispose()
      }
      return { isAdmin: false }
    }
  }

  async ensureElevatedReady(timeoutMs = 65000): Promise<void> {
    if (this.runningScan) throw new Error('请先停止扫描再切换扫描器权限。')
    const elevatorExe = this.resolveElevatorExecutable()
    if (isCurrentProcessAdmin(elevatorExe)) {
      this.elevated = false
      const priv = await this.call<{ isAdmin: boolean }>('check_privileges', {}, 15000)
      if (!priv.isAdmin) {
        throw new Error('扫描器未获得管理员权限，请重新以管理员身份运行 GIAO。')
      }
      return
    }
    if (this.elevated && this.proc && !this.proc.killed && this.proc.exitCode === null) {
      const priv = await this.call<{ isAdmin: boolean }>('check_privileges', {}, 15000)
      if (priv.isAdmin) return
    }
    this.dispose()
    this.elevated = true
    try {
      const priv = await this.call<{ isAdmin: boolean }>('check_privileges', {}, timeoutMs)
      if (!priv.isAdmin) {
        throw new Error('扫描器未获得管理员权限，请在系统弹窗点击「是」，或右键「以管理员身份运行」GIAO。')
      }
    } catch (error) {
      this.elevated = false
      this.dispose()
      throw error
    }
  }

  async startVideoScan(
    videoPath: string,
    language: 'auto' | 'chs' | 'en' = 'auto',
    seekFps = 18,
    minRarity = 1,
    minLevel = 0
  ): Promise<{ started: boolean }> {
    this.ensureFreshProcessIfSourceChanged()
    const generation = this.beginScan('video_file')
    let res: {started:boolean}, child:ScannerProcess|null=null
    try { child=this.ensureProcess(); res = await this.call<{ started: boolean }>(
      'start_video_scan',
      { videoPath, language, seekFps, minRarity, minLevel },
      15000
    ) } catch(error) { this.failStart(generation,child,error); throw error }
    if (generation === this.scanGeneration && !res.started) {this.runningScan=false;this.currentMode=null}
    if (generation === this.scanGeneration && res.started && this.proc && !this.completedProcesses.has(this.proc)) {
      this.runningScan = true
      this.currentMode = 'video_file'
    }
    return res
  }

  private failStart(generation: number, child: ScannerProcess | null, error: unknown) {
    if (generation !== this.scanGeneration || (child && this.proc !== child)) return
    if (child) {
      this.finishScan(child,'start_failed',`扫描启动失败：${String(error)}`)
      this.dispose()
    }
    this.runningScan=false;this.currentMode=null
  }

  private beginScan(mode: string) {
    if (this.runningScan) throw new Error('上次扫描仍在运行或保留结果，请稍候再开始。')
    this.partial.clear()
    this.scanStartedAt = Date.now()
    this.currentMode = mode
    this.runningScan = true
    if (this.proc) this.completedProcesses.delete(this.proc)
    return ++this.scanGeneration
  }

  private finishScan(child: ScannerProcess, reason: string, message: string) {
    if (this.proc !== child || this.completedProcesses.has(child)) return
    const sorted = [...this.partial.entries()].sort((a,b) => a[0]-b[0])
    if (sorted.length) {
      this.handleEvent('completed', { artifacts: sorted.map(([,v]) => v.artifact),
        scanMetaByIndex: Object.fromEntries(sorted.map(([,v],i) => [i,v.meta])),
        elapsedSec: Math.max(0,(Date.now()-this.scanStartedAt)/1000),
        interrupted:true,stopReason:reason,stopLabel:`${message}（已保留 ${sorted.length} 件已回传结果）` })
    } else this.handleEvent('error', { message })
  }

  private closeProcess(child: ScannerProcess, error: Error) {
    for (const [id,p] of this.pending) if (p.child === child) {
      clearTimeout(p.timer); this.pending.delete(id); p.reject(error)
    }
    if (this.proc !== child) return
    if (this.runningScan) this.finishScan(child,'process_error',error.message)
    this.proc = null
    this.runningScan = false
    this.currentMode = null
  }

  private ensureProcess(): ScannerProcess {
    if (this.proc && !this.proc.killed && this.proc.exitCode === null) {
      return this.proc
    }

    const resolved = this.resolvePythonExecutable()
    if (!resolved) {
      throw new Error('未检测到本地 Python 扫描器环境（scanner/.venv 或打包产物）')
    }

    const elevatorExe = this.resolveElevatorExecutable()
    const useElevation = this.elevated && !isCurrentProcessAdmin(elevatorExe)
    const child: ScannerProcess = useElevation
      ? launchElevatedScanner({
          ...resolved,
          label: '自动扫描器',
          elevatorExe,
          parentHwnd: this.getParentHwnd?.(),
        })
      : spawn(resolved.command, resolved.args, {
          cwd: resolved.cwd,
          env: resolved.env,
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true,
        })

    const utf8Fatal = new TextDecoder('utf-8', { fatal: true })
    const gb18030 = new TextDecoder('gb18030')
    const decodeBuffer = (buf: Buffer): string => {
      try {
        return utf8Fatal.decode(buf)
      } catch {
        return gb18030.decode(buf)
      }
    }

    let stdoutRemainder: Buffer<ArrayBufferLike> = Buffer.alloc(0)
    const handleStdoutLine = (lineBuf: Buffer) => {
      if (this.proc !== child) return
      const trimmed = decodeBuffer(lineBuf).trim()
      if (!trimmed) return
      let msg: Record<string, unknown>
      try {
        const parsed = JSON.parse(trimmed)
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return
        msg = parsed as Record<string, unknown>
      } catch {
        return
      }

      if (typeof msg.id === 'number') {
        const p = this.pending.get(msg.id)
        if (!p || p.child !== child) return
        this.pending.delete(msg.id)
        clearTimeout(p.timer)
        if (msg.error) {
          const errObj = msg.error as { message?: string }
          p.reject(new Error(errObj.message ?? String(msg.error)))
        } else {
          p.resolve(msg.result)
        }
      } else if (typeof msg.event === 'string') {
        const data = (msg.data ?? {}) as Record<string, unknown>
        if (msg.event === 'progress' && data.lastArtifact && this.runningScan) {
          const index = Number(data.artifactIndex ?? Number(data.scannedCount)-1)
          if (Number.isInteger(index) && index >= 0) this.partial.set(index,{artifact:data.lastArtifact as IArtifact,meta:data.lastMeta ?? {}})
        }
        if (msg.event === 'error' && this.partial.size && this.runningScan) this.finishScan(child,'scan_error',String(data.message ?? '扫描异常'))
        else this.handleEvent(msg.event, data)
      }
    }

    child.stdout.on('data', (chunk: Buffer) => {
      let buf = stdoutRemainder.length > 0 ? Buffer.concat([stdoutRemainder, chunk]) : chunk
      let nlIdx = buf.indexOf(0x0a)
      while (nlIdx !== -1) {
        const lineSlice = buf.subarray(0, nlIdx)
        handleStdoutLine(lineSlice)
        buf = buf.subarray(nlIdx + 1)
        nlIdx = buf.indexOf(0x0a)
      }
      stdoutRemainder = buf
    })

    child.stderr.on('data', (chunk: Buffer) => {
      if (this.proc !== child) return
      const text = decodeBuffer(chunk).trim()
      if (text) {
        this.emit('stderr', text)
      }
    })

    child.on('error', error => { this.closeProcess(child,new Error(`扫描器无法启动或通信失败：${error.message}`)); try { child.kill() } catch {} })
    for (const stream of [child.stdout,child.stderr]) stream.on('error', error => { this.closeProcess(child,new Error(`扫描器输出中断：${error.message}`)); try {child.kill()} catch{} })
    child.stdin.on('error', error => { this.closeProcess(child,new Error(`扫描器通信中断：${error.message}`)); try { child.kill() } catch {} })
    child.on('close', (code) => {
      this.closeProcess(child,new Error(`扫描器进程已退出（${code ?? 'null'}），已保留回传结果。`))
    })

    this.proc = child
    this.spawnedSrcMtimeMs = this.getScannerSourceMaxMtimeMs()
    return child
  }

  private handleEvent(event: string, data: Record<string, unknown>): void {
    if (event === 'started') {
      if (this.proc) this.completedProcesses.delete(this.proc)
      this.runningScan = true
      this.currentMode = String(data.mode ?? '')
    } else if (event === 'completed' || event === 'stopped' || event === 'error') {
      if (this.proc) { this.completedProcesses.add(this.proc); this.emit('scanner-terminal',this.proc) }
      this.runningScan = false
      this.currentMode = null
    }
    this.emit('scanner-event', { type: event, ...data })
    if (['completed','stopped','error'].includes(event)) this.partial.clear()
  }

  private call<T>(method: string, params: Record<string, unknown> = {}, timeoutMs = 60000): Promise<T> {
    const child = this.ensureProcess()
    const id = this.nextId++
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`Scanner RPC timeout (${method})`))
      }, timeoutMs)

      this.pending.set(id, {
        child,
        resolve: (v) => resolve(v as T),
        reject,
        timer,
      })

      const payload =
        JSON.stringify({ id, method, params }).replace(/[\u007f-\uffff]/g, (c) =>
          '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')
        ) + '\n'
      try { child.stdin.write(payload, 'ascii', error => {
        if (error) { const p=this.pending.get(id); if (p?.child===child) { this.pending.delete(id); clearTimeout(p.timer); p.reject(error) } }
      }) } catch(error) { this.pending.delete(id); clearTimeout(timer); reject(error) }
    })
  }

  async listWindows(): Promise<ScannerWindowInfo[]> {
    return this.call<ScannerWindowInfo[]>('list_windows', {}, 15000)
  }

  async previewCalibration(
    hwnd: number,
    language: 'auto' | 'chs' | 'en',
    requireForeground = true
  ): Promise<ScannerCalibrationResult> {
    this.ensureFreshProcessIfSourceChanged()
    return this.call<ScannerCalibrationResult>(
      'preview_calibration',
      { hwnd, language, requireForeground },
      30000
    )
  }

  async startScan(config: ScannerStartConfig): Promise<{ started: boolean }> {
    this.ensureFreshProcessIfSourceChanged()
    const generation = this.beginScan(config.mode)
    let res: {started:boolean}, child:ScannerProcess|null=null
    try { child=this.ensureProcess(); res = await this.call<{ started: boolean }>('start_scan', { ...config }, 15000) }
    catch(error) {this.failStart(generation,child,error);throw error}
    if (generation === this.scanGeneration && !res.started) {this.runningScan=false;this.currentMode=null}
    if (generation === this.scanGeneration && res.started && this.proc && !this.completedProcesses.has(this.proc)) {
      this.runningScan = true
      this.currentMode = config.mode
    }
    return res
  }

  async stopScan(reason = 'user_stop'): Promise<{ stopped: boolean }> {
    if (!this.proc) {
      this.runningScan = false
      this.currentMode = null
      return { stopped: true }
    }
    const child=this.proc, generation=this.scanGeneration
    if (!this.runningScan) return {stopped:true}
    // Install before the RPC so an early completion cannot be missed.
    let timer: ReturnType<typeof setTimeout> | undefined
    let listener: ((finished:ScannerProcess)=>void) | undefined
    const terminal=new Promise<boolean>(resolve => {
      listener=finished=>{if(finished===child && generation===this.scanGeneration)resolve(true)}
      this.on('scanner-terminal',listener)
      timer=setTimeout(()=>resolve(false),5000)
    })
    try {
      await this.call<{ stopped: boolean }>('stop_scan', { reason }, 2500)
      if (!this.completedProcesses.has(child) && !await terminal && this.proc===child && generation===this.scanGeneration) {
        this.finishScan(child,reason,'扫描已强制停止')
        this.dispose()
      }
    } catch {
      if(this.proc===child && generation===this.scanGeneration) { this.finishScan(child,reason,'扫描已强制停止'); this.dispose() }
    } finally {
      if(timer)clearTimeout(timer)
      if(listener)this.off('scanner-terminal',listener)
    }
    return {stopped:true}
  }

  async scanImages(
    filePaths: string[],
    language: 'auto' | 'chs' | 'en'
  ): Promise<{
    artifacts: IArtifact[]
    scanMetaByIndex: Record<number, { confidence?: number; warnings?: string[]; thumbnailBase64?: string }>
  }> {
    return this.call('scan_images', { filePaths, language }, 120000)
  }

  dispose(): void {
    const child=this.proc
    if (!child) return
    this.closeProcess(child,new Error('扫描器已关闭。'))
    try { child.kill() } catch {}
  }
}
