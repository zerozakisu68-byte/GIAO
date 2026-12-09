// @vitest-environment node
import { execFileSync, spawn } from 'node:child_process'
import { EventEmitter, once } from 'node:events'
import path from 'node:path'
import { PassThrough } from 'node:stream'
import { expect, test } from 'vitest'
import { buildElevateArgs, extractNativeHwnd, launchElevatedScanner } from '../scannerTransport'

test('scanner pipe transport runs real Python RPC and flushes requests queued before authentication', async()=>{
  const root=path.resolve(__dirname,'../../../..')
  const command={command:path.join(root,'scanner/.venv/Scripts/python.exe'),args:['-u','-m','giao_scanner.cli','rpc'],cwd:path.join(root,'scanner'),env:{...process.env,PYTHONPATH:path.join(root,'scanner/src'),PYTHONIOENCODING:'utf-8'}}
  let child:ReturnType<typeof spawn>|undefined
  const scanner=launchElevatedScanner(command,args=>child=spawn(command.command,args,{cwd:command.cwd,env:command.env,stdio:['ignore','ignore','pipe'],windowsHide:true}))
  let stderr='';scanner.stderr.on('data',d=>stderr+=String(d))
  try {
    const result=new Promise<any>((resolve,reject)=>{
      let buf=''
      scanner.on('error',reject)
      scanner.stdout.on('data',d=>{buf+=String(d);let newline;while((newline=buf.indexOf('\n'))>=0){const line=buf.slice(0,newline);buf=buf.slice(newline+1);const value=JSON.parse(line);if(value.id===1)resolve(value)}})
    })
    scanner.stdin.write(JSON.stringify({id:1,method:'ping'})+'\n')
    expect((await result).result.ok,stderr).toBe(true)
  } finally {
    const closed=child && once(child,'close')
    scanner.kill()
    if(closed)await closed
  }
},15000)

test('elevation launch failure is reported as an ordinary transport error',async()=>{
  const scanner=launchElevatedScanner({command:'none',args:[],cwd:process.cwd(),env:{}},()=>{throw new Error('UAC cancelled')})
  const error=await new Promise<Error>(resolve=>scanner.once('error',resolve))
  expect(error.message).toBe('UAC cancelled')
  expect(scanner.exitCode).toBe(1)
  scanner.kill()
})

test('extractNativeHwnd, buildElevateArgs, stderr forwarding, and native --is-admin work cleanly', async () => {
  const buf = Buffer.alloc(8)
  buf.writeBigUInt64LE(0x123456n, 0)
  expect(extractNativeHwnd(buf)).toBe(0x123456)
  expect(extractNativeHwnd(undefined)).toBeUndefined()

  const args = buildElevateArgs(
    { command: 'D:\\GIAO\\giao-scanner.exe', args: ['rpc'], cwd: 'D:\\GIAO', env: {}, parentHwnd: 0x123456 },
    ['rpc', '--pipe', '\\\\.\\pipe\\GIAO-scanner-test', '--token', 'tok']
  )
  expect(args).toEqual([
    '--elevate', '--exe', 'D:\\GIAO\\giao-scanner.exe', '--cwd', 'D:\\GIAO',
    '--hwnd', String(0x123456), '--', 'rpc', '--pipe', '\\\\.\\pipe\\GIAO-scanner-test', '--token', 'tok',
  ])

  const root = path.resolve(__dirname, '../../../..')
  const captureExe = path.join(root, 'capture/dist/giao-capture.exe')
  const adminOut = execFileSync(captureExe, ['--is-admin'], { encoding: 'utf8', windowsHide: true, timeout: 10000 })
  expect(typeof JSON.parse(adminOut).isAdmin).toBe('boolean')

  const fakeStderr = new PassThrough()
  const fakeController = Object.assign(new EventEmitter(), {
    stderr: fakeStderr,
    kill: () => true,
  }) as unknown as ReturnType<typeof spawn>
  const scanner = launchElevatedScanner({ command: 'none', args: [], cwd: process.cwd(), env: {}, label: '抓包采集程序' }, () => fakeController)
  const errPromise = new Promise<Error>(resolve => scanner.once('error', resolve))
  setTimeout(() => {
    fakeStderr.write('管理员授权已取消（Win32 错误码 1223）\n')
    fakeController.emit('close', 1223)
  }, 30)
  const err = await errPromise
  expect(err.message).toContain('管理员授权已取消')
  scanner.kill()
})
