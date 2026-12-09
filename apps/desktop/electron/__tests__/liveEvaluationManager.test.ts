// @vitest-environment node
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'
import { randomUUID } from 'node:crypto'
import { expect, test } from 'vitest'
import { evaluateFullDamageSheet, evaluateLiveTeamSnapshot, listCharacterFormulas, type LiveTeamSnapshotRequest } from '@giao/go-bridge'
import { LiveEvaluationManager } from '../liveEvaluationManager'
const request:LiveTeamSnapshotRequest={character:{key:'Durin',level:90,ascension:6,constellation:2,talent:{auto:9,skill:9,burst:9}},weapon:{key:'FavoniusGreatsword',level:90,ascension:6,refinement:1,location:'',lock:false},artifacts:[],targetTag:listCharacterFormulas('Durin').find(f=>f.tag.q==='dmg')!.tag}
const workerPath=path.resolve(__dirname,'../../dist-electron/evaluationProcess.cjs')
test('live calculation leaves the caller event loop free and returns the real isolated process snapshot',async()=>{
 const manager=new LiveEvaluationManager(workerPath,()=>null)
 try{
   let ticked=false;const timer=setTimeout(()=>{ticked=true},0)
   const response=await manager.run('base','live',request)
   clearTimeout(timer);expect(ticked).toBe(true);expect(response.targetValue).toBeGreaterThan(0);expect(response.buffImpacts).toEqual({})
 }finally{manager.dispose()}
},30000)

test('an abruptly exiting calculation process leaves the caller alive and the next request succeeds',async()=>{
 const fixture=path.join(os.tmpdir(),`giao-evaluation-exit-${randomUUID()}.cjs`)
 fs.writeFileSync(fixture,"process.on('message', p => { if(p.request.fail) process.exit(17); process.send({id:p.id,type:'evaluation_done',response:{alive:true}}) });process.on('disconnect',()=>process.exit(0))",'utf8')
 const events:Array<{event:string;details:Record<string,unknown>}>=[]
 const manager=new LiveEvaluationManager(fixture,()=>null,(event,details)=>events.push({event,details}))
 try{
   await expect(manager.run('base','live',{fail:true})).rejects.toThrow('主窗口已保留')
   expect(events).toContainEqual({event:'evaluation_process_exited',details:expect.objectContaining({code:17})})
   expect(await manager.run('base','live',{fail:false})).toEqual({alive:true})
 }finally{manager.dispose();fs.unlinkSync(fixture)}
},30000)

test('a warm real process keeps changed buffs and crit modes isolated between requests',async()=>{
 const manager=new LiveEvaluationManager(workerPath,()=>null)
 try{
   const times:number[]=[]
   for(const critMode of ['avg','crit','nonCrit','avg'] as const){
     const r={...request,critMode,customBuffs:{atk:critMode==='crit'?1000:0}}
     const start=performance.now(),response=await manager.run('base','live',r)
     times.push(performance.now()-start)
     expect(response).toEqual(evaluateLiveTeamSnapshot(r))
   }
   expect(await manager.run('sheet','sheet',request)).toEqual(evaluateFullDamageSheet(request))
   expect(await manager.run('base','live',request)).toEqual(evaluateLiveTeamSnapshot(request))
   console.log('LIVE_WARM_BENCH_MS',times.map(n=>Math.round(n*10)/10))
 }finally{manager.dispose()}
},30000)
test('superseded preview processes are terminated and only the newest request completes',async()=>{
 const manager=new LiveEvaluationManager(workerPath,()=>null)
 try{
   const old=manager.run('preview','live',{...request,probeConditionals:Array.from({length:60},(_,i)=>({key:`p${i}`,src:'0',sheet:'Durin',name:'lockHomework',previewValue:1}))}).then(()=>false,()=>true)
   const current=manager.run('preview','live',request)
   expect(await old).toBe(true)
   expect((await current).targetValue).toBeGreaterThan(0)
 }finally{manager.dispose()}
},30000)

test('shipped warm sessions preserve Buff deltas across repeated previews and condition changes',async()=>{
 const manager=new LiveEvaluationManager(workerPath,()=>null)
 try{
   for(const on of [false,true,true,false]){
     const r:LiveTeamSnapshotRequest={...request,conditionals:on?[{src:'0',sheet:'Durin',name:'lockHomework',value:1}]:[],
       probeConditionals:[{key:'homework',src:'0',sheet:'Durin',name:'lockHomework',previewValue:1}]}
     expect(await manager.run('base','live',r)).toEqual(evaluateLiveTeamSnapshot(r))
     expect(await manager.run('preview','live',r)).toEqual(evaluateLiveTeamSnapshot(r))
     expect(await manager.run('sheet','sheet',r)).toEqual(evaluateFullDamageSheet(r))
   }
 }finally{manager.dispose()}
},30000)
