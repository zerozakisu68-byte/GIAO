import { execFileSync, spawn } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { PassThrough, type Readable, type Writable } from 'node:stream'

export interface ScannerProcess extends EventEmitter {
  stdin: Writable; stdout: Readable; stderr: Readable
  killed: boolean; exitCode: number | null
  kill(): boolean
}
export interface ScannerCommand {
  command: string
  args: string[]
  cwd: string
  env: NodeJS.ProcessEnv
  label?: string
  parentHwnd?: number
  elevatorExe?: string
  alreadyAdmin?: boolean
}

let cachedAdminCheck: { exe: string; isAdmin: boolean } | null = null

export function extractNativeHwnd(handleBuf: Buffer | undefined): number | undefined {
  if (!handleBuf || handleBuf.length < 4) return undefined
  const val = handleBuf.length >= 8 ? Number(handleBuf.readBigUInt64LE(0)) : handleBuf.readUInt32LE(0)
  return Number.isSafeInteger(val) && val > 0 ? val : undefined
}

export function isCurrentProcessAdmin(elevatorExe?: string): boolean {
  if (process.platform !== 'win32') return false
  if (!elevatorExe || !fs.existsSync(elevatorExe)) return false
  if (cachedAdminCheck && cachedAdminCheck.exe === elevatorExe) return cachedAdminCheck.isAdmin
  try {
    const raw = execFileSync(elevatorExe, ['--is-admin'], { encoding: 'utf8', windowsHide: true, timeout: 5000 })
    const parsed = JSON.parse(raw) as { isAdmin?: boolean }
    const isAdmin = Boolean(parsed.isAdmin)
    cachedAdminCheck = { exe: elevatorExe, isAdmin }
    return isAdmin
  } catch {
    return false
  }
}

export function buildElevateArgs(command: ScannerCommand, childArgs: string[]): string[] {
  const elevateArgs = ['--elevate', '--exe', command.command, '--cwd', command.cwd]
  if (command.parentHwnd && Number.isSafeInteger(command.parentHwnd) && command.parentHwnd > 0) {
    elevateArgs.push('--hwnd', String(command.parentHwnd))
  }
  elevateArgs.push('--', ...childArgs)
  return elevateArgs
}

/** UAC applies to the scanner/capture helper only. A random authenticated pipe replaces inherited stdio. */
export function launchElevatedScanner(command: ScannerCommand,
  launch?: (args: string[]) => ReturnType<typeof spawn>): ScannerProcess {
  const toolLabel = command.label || '扫描器'
  const pipeName = `\\\\.\\pipe\\GIAO-scanner-${randomUUID()}`
  const token = randomUUID()
  const processProxy = new EventEmitter() as ScannerProcess
  processProxy.stdin = new PassThrough()
  processProxy.stdout = new PassThrough()
  processProxy.stderr = new PassThrough()
  processProxy.killed = false; processProxy.exitCode = null
  let socket: net.Socket | undefined, controller: ReturnType<typeof spawn> | undefined
  let ended = false
  let stderrText = ''
  const server = net.createServer()
  const finish = (code: number, error?: Error) => {
    if (ended) return
    ended = true; clearTimeout(timer)
    server.close(); socket?.destroy()
    processProxy.exitCode = code
    if (error) processProxy.emit('error',error)
    processProxy.emit('close',code)
  }
  const timer = setTimeout(() => {
    const detail = stderrText.trim()
    finish(1, new Error(detail ? `${toolLabel}：${detail}` : `${toolLabel}管理员授权超时或已取消。若未见授权弹窗，请检查任务栏盾牌图标或右键「以管理员身份运行」GIAO。`))
    controller?.kill()
  }, 60000)
  processProxy.kill = () => {
    processProxy.killed = true
    socket?.destroy(); controller?.kill(); finish(0)
    return true
  }
  server.on('error',error => finish(1,error))
  server.on('connection',candidate => {
    if (socket || ended) { candidate.destroy(); return }
    let handshake = Buffer.alloc(0)
    const timeout = setTimeout(()=>candidate.destroy(),3000)
    candidate.on('error',error => { if(socket===candidate)finish(1,error) })
    candidate.on('close',()=>{clearTimeout(timeout);if(socket===candidate)finish(0)})
    const hello = (data: Buffer) => {
      handshake=Buffer.concat([handshake,data])
      if (handshake.length>8192) {candidate.destroy();return}
      const newline=handshake.indexOf(10)
      if(newline<0)return
      let valid=false
      try {valid=JSON.parse(handshake.subarray(0,newline).toString()).token===token} catch{}
      if(!valid){candidate.destroy();return}
      clearTimeout(timeout);clearTimeout(timer);socket=candidate;server.close()
      candidate.off('data',hello)
      const rest=handshake.subarray(newline+1)
      if(rest.length)(processProxy.stdout as PassThrough).write(rest)
      candidate.pipe(processProxy.stdout as PassThrough)
      processProxy.stdin.pipe(candidate)
    }
    candidate.on('data',hello)
  })
  server.listen(pipeName,()=>{
    if(ended)return
    const args=[...command.args,'--pipe',pipeName,'--token',token]
    try {
      if(launch) controller=launch(args)
      else {
        // -m relies on PYTHONPATH, which ShellExecute/UAC may discard. Embed the source path explicitly.
        if(command.env.PYTHONPATH && args.includes('-m')) {
          const at=args.indexOf('-m')
          args.splice(at,2,'-c',`import sys;sys.path.insert(0,${JSON.stringify(command.env.PYTHONPATH)});from giao_scanner.cli import main;sys.exit(main())`)
        }
        const alreadyAdmin = command.alreadyAdmin ?? isCurrentProcessAdmin(command.elevatorExe)
        if (alreadyAdmin) {
          controller = spawn(command.command, args, {
            cwd: command.cwd,
            env: command.env,
            windowsHide: true,
            stdio: ['ignore', 'ignore', 'pipe'],
          })
        } else if (command.elevatorExe && fs.existsSync(command.elevatorExe)) {
          // Native Win32 ShellExecuteExW("runas") bound to GIAO's foreground HWND — no PowerShell -EncodedCommand.
          controller = spawn(command.elevatorExe, buildElevateArgs(command, args), {
            cwd: path.dirname(command.elevatorExe),
            env: command.env,
            windowsHide: true,
            stdio: ['ignore', 'ignore', 'pipe'],
          })
        } else {
          const literal=(s:string)=>`'${s.replace(/'/g,"''")}'`
          const quote=(s:string)=>`"${s.replace(/(\\*)"/g,'$1$1\\"').replace(/(\\+)$/,'$1$1')}"`
          const script=`$ErrorActionPreference='Stop'; try { $p=Start-Process -FilePath ${literal(command.command)} -ArgumentList ${literal(args.map(quote).join(' '))} -WorkingDirectory ${literal(command.cwd)} -Verb RunAs -PassThru; $p.WaitForExit(); exit $p.ExitCode } catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }`
          controller=spawn('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,stdio:['ignore','ignore','pipe']})
        }
      }
      controller.on('error',error=>finish(1,error))
      controller.stderr?.on('data',data=>{
        const chunk = Buffer.isBuffer(data) ? data : Buffer.from(String(data))
        if (stderrText.length < 4096) stderrText += chunk.toString('utf8')
        ;(processProxy.stderr as PassThrough).write(chunk)
      })
      controller.stderr?.on('error',error=>finish(1,error))
      controller.on('close',code=>{
        if (code && code !== 0) {
          const detail = stderrText.trim()
          finish(code, new Error(detail ? `${toolLabel}：${detail}` : `${toolLabel}管理员启动失败或授权被取消。`))
        } else if (socket) {
          finish(0)
        }
      })
    } catch(error) {finish(1,error instanceof Error ? error : new Error(String(error)))}
  })
  return processProxy
}
