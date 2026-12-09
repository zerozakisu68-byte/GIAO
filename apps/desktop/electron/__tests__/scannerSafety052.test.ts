// @vitest-environment node
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { afterEach, expect, test, vi } from 'vitest'
const { spawn } = vi.hoisted(()=>({spawn:vi.fn()}))
vi.mock('node:child_process',()=>({spawn}))
import { ScannerSidecarManager } from '../scannerSidecar'
import { DiffOriginGuard } from '../diffOriginGuard'

class Child extends EventEmitter {
  stdin=new PassThrough();stdout=new PassThrough();stderr=new PassThrough()
  killed=false;exitCode:number|null=null
  kill(){this.killed=true;return true}
  send(value:unknown){this.stdout.write(JSON.stringify(value)+'\n')}
}
const managers:ScannerSidecarManager[]=[]
afterEach(()=>{for(const m of managers.splice(0))m.dispose();vi.useRealTimers();vi.clearAllMocks()})
function setup(){
  const child=new Child();spawn.mockReturnValue(child)
  const manager=new ScannerSidecarManager(process.cwd());managers.push(manager)
  vi.spyOn(manager,'resolvePythonExecutable').mockReturnValue({command:'scanner',args:[],cwd:process.cwd(),env:{}})
  return {manager,child}
}
test('late close/stdout of old scanner cannot clear or settle requests of its replacement',async()=>{
  const {manager,child:old}=setup()
  const first=manager.listWindows();old.send({id:1,result:[]});await first
  manager.dispose()
  const current=new Child();spawn.mockReturnValue(current)
  const pending=manager.listWindows()
  old.emit('close',0);old.send({id:2,result:[{title:'old'}]})
  current.send({id:2,result:[{title:'new'}]})
  expect(await pending).toEqual([{title:'new'}])
  const next=manager.listWindows();current.send({id:3,result:[]});await next
  expect(spawn).toHaveBeenCalledTimes(2)
})
test('spawn and broken stdin errors reject safely without unhandled events',async()=>{
  const {manager,child}=setup()
  const first=manager.listWindows();const assertion=expect(first).rejects.toThrow('无法启动')
  child.emit('error',new Error('EACCES'));await assertion
  const second=new Child();spawn.mockReturnValue(second)
  const pending=manager.listWindows();const rejected=expect(pending).rejects.toThrow('通信中断')
  second.stdin.emit('error',new Error('EPIPE'));await rejected
})
test('unrelated or malformed scanner stdout cannot crash the manager or consume a pending reply',async()=>{
  const {manager,child}=setup()
  const pending=manager.listWindows()
  child.stdout.write('null\n[]\nOCR log\n')
  child.send({id:1,result:[]})
  expect(await pending).toEqual([])
})
test('forced emergency stop retains every returned artifact, including out-of-order OCR progress',async()=>{
  vi.useFakeTimers()
  const {manager,child}=setup(),events:any[]=[]
  manager.on('scanner-event',event=>events.push(event))
  const starting=manager.startScan({hwnd:1,mode:'auto_scroll',language:'auto'})
  child.send({event:'started',data:{mode:'auto_scroll'}});child.send({id:1,result:{started:true}});await starting
  const a={setKey:'EmblemOfSeveredFate',level:20},b={setKey:'GladiatorsFinale',level:16}
  child.send({event:'progress',data:{artifactIndex:1,scannedCount:2,lastArtifact:b,lastMeta:{confidence:.8}}})
  child.send({event:'progress',data:{artifactIndex:0,scannedCount:1,lastArtifact:a,lastMeta:{confidence:.9}}})
  const stopping=manager.stopScan()
  await vi.advanceTimersByTimeAsync(2501);await stopping
  const completed=events.filter(e=>e.type==='completed')
  expect(completed).toHaveLength(1);expect(completed[0].artifacts).toEqual([a,b])
  expect(completed[0].scanMetaByIndex[1].confidence).toBe(.8)
  expect(child.killed).toBe(true)
  child.emit('close',1);expect(events.filter(e=>e.type==='completed')).toHaveLength(1)
})
test('RPC stop acknowledgement is not final completion; new scans stay blocked until results arrive',async()=>{
  const {manager,child}=setup()
  const starting=manager.startScan({hwnd:1,mode:'auto_scroll',language:'auto'})
  child.send({id:1,result:{started:true}});await starting
  const stopping=manager.stopScan();child.send({id:2,result:{stopped:true}})
  await expect(manager.startScan({hwnd:1,mode:'auto_scroll',language:'auto'})).rejects.toThrow('保留结果')
  child.send({event:'completed',data:{artifacts:[],scanMetaByIndex:{},elapsedSec:1}})
  await stopping;expect(manager.getStatus().running).toBe(false)
})
test('scan error and native crash preserve partial data once',async()=>{
  const {manager,child}=setup(),events:any[]=[]
  manager.on('scanner-event',event=>events.push(event))
  const starting=manager.startScan({hwnd:1,mode:'auto_scroll',language:'auto'})
  child.send({id:1,result:{started:true}});await starting
  child.send({event:'progress',data:{scannedCount:1,lastArtifact:{setKey:'EmblemOfSeveredFate'}}})
  child.send({event:'error',data:{message:'OCR failed'}});child.emit('close',1)
  expect(events.filter(e=>e.type==='completed')).toHaveLength(1)
  expect(events.find(e=>e.type==='completed').artifacts).toHaveLength(1)
})
test('late stop timeout from a finished scan cannot kill a newer scan in the same process',async()=>{
  vi.useFakeTimers()
  const {manager,child}=setup()
  const first=manager.startScan({hwnd:1,mode:'auto_scroll',language:'auto'})
  child.send({id:1,result:{started:true}});await first
  const stopping=manager.stopScan()
  child.send({event:'completed',data:{artifacts:[],scanMetaByIndex:{},elapsedSec:1}})
  const next=manager.startScan({hwnd:1,mode:'manual_watch',language:'auto'})
  child.send({id:3,result:{started:true}});await next
  await vi.advanceTimersByTimeAsync(2501);await stopping
  expect(child.killed).toBe(false)
  expect(manager.getStatus().running).toBe(true)
  expect(manager.getStatus().mode).toBe('manual_watch')
})
test('start RPC timeout also stops automation and preserves progress already received',async()=>{
  vi.useFakeTimers()
  const {manager,child}=setup(),events:any[]=[]
  manager.on('scanner-event',event=>events.push(event))
  const starting=manager.startScan({hwnd:1,mode:'auto_scroll',language:'auto'})
  const rejected=expect(starting).rejects.toThrow('timeout')
  child.send({event:'progress',data:{scannedCount:1,lastArtifact:{setKey:'GladiatorsFinale'}}})
  await vi.advanceTimersByTimeAsync(15001);await rejected
  expect(child.killed).toBe(true)
  expect(manager.getStatus().running).toBe(false)
  expect(events.find(e=>e.type==='completed').artifacts).toHaveLength(1)
})
test('diff origins reject cross-slot and A-B-A replies; unbound diffs are rejected',()=>{
  let slot='a';const guard=new DiffOriginGuard(()=>slot),origin=guard.capture()
  guard.assert(origin);slot='b';expect(()=>guard.assert(origin)).toThrow('所属存档')
  guard.invalidate();slot='a';expect(()=>guard.assert(origin)).toThrow()
  expect(()=>guard.assert({})).toThrow();guard.assert(guard.capture())
})
