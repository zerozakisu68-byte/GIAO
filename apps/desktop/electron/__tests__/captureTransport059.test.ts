// @vitest-environment node
import {EventEmitter} from 'node:events'
import {PassThrough} from 'node:stream'
import {expect,test,vi} from 'vitest'
const launch=vi.hoisted(()=>vi.fn())
vi.mock('../scannerTransport',()=>({launchElevatedScanner:launch}))
import {CaptureSidecar} from '../captureSidecar'
import type {ScannerProcess} from '../scannerTransport'
import path from 'node:path'
test('capture transport preserves UTF-8 across pipe chunks and releases a completed process',async()=>{
 const child=new EventEmitter() as ScannerProcess
 child.stdin=new PassThrough();child.stdout=new PassThrough();child.stderr=new PassThrough()
 child.kill=vi.fn(()=>{child.emit('close',0);return true})
 launch.mockReturnValue(child)
 const manager=new CaptureSidecar(path.resolve(__dirname,'../../../..'),'missing-resources',()=>4242)
 const progress=vi.fn();const result=manager.run(progress)
 const packet=Buffer.from(JSON.stringify({type:'progress',message:'正在获取角色'})+'\n')
 const position=packet.indexOf(Buffer.from('正在'))+1
 child.stdout.emit('data',packet.subarray(0,position));child.stdout.emit('data',packet.subarray(position))
 expect(progress).toHaveBeenCalledWith({type:'progress',message:'正在获取角色'})
 child.stdout.emit('data',Buffer.from('{"type":"completed"}\n'))
 await expect(result).resolves.toEqual({type:'completed'});expect(manager.running).toBe(false);expect(child.kill).toHaveBeenCalledOnce()
 expect(launch).toHaveBeenCalledWith(expect.objectContaining({label:'抓包采集程序',parentHwnd:4242,elevatorExe:expect.stringContaining('giao-capture.exe')}))
})

test('capture sidecar surfaces stderr details when elevated launch closes without completing', async () => {
 const child=new EventEmitter() as ScannerProcess
 child.stdin=new PassThrough();child.stdout=new PassThrough();child.stderr=new PassThrough()
 child.kill=vi.fn(()=>true)
 launch.mockReturnValue(child)
 const manager=new CaptureSidecar(path.resolve(__dirname,'../../../..'),'missing-resources')
 const pending=manager.run(()=>{})
 child.stderr.emit('data',Buffer.from('管理员授权已取消（Win32 错误码 1223）'))
 child.emit('close',1223)
 await expect(pending).rejects.toThrow('管理员授权已取消')
})
