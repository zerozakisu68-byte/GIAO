// @vitest-environment node
import path from 'node:path'
import {Worker} from 'node:worker_threads'
import {expect,test} from 'vitest'
import {evaluateCharacterBuild,listCharacterFormulas,type MainStatCompareRequest,type MainStatCompareResponse} from '@giao/go-bridge'
import fixture from '../../../../packages/go-bridge/src/__tests__/fixtures/durin-go-dark-pyro-cup.json'
const request=()=>({...fixture,targetTag:listCharacterFormulas('Durin').find(f=>f.name==='burst_decayDmg')!.tag}) as unknown as MainStatCompareRequest
test('built main-stat worker reports progress, completes all combinations and returns live-verified rows',async()=>{
  const req=request(),progress:number[]=[]
  const worker=new Worker(path.resolve(__dirname,'../../dist-electron/optimizerWorker.cjs'),{workerData:{mode:'mainStats',request:req,cancelSab:new SharedArrayBuffer(4)}})
  try{
    const result=await new Promise<MainStatCompareResponse>((resolve,reject)=>{
      worker.on('message',msg=>{if(msg.type==='mainStats_progress')progress.push(msg.done);else if(msg.type==='mainStats_done')resolve(msg.response);else reject(new Error(msg.message))})
      worker.once('error',reject)
      worker.once('exit',code=>{if(code)reject(new Error(`exit ${code}`))})
    })
    expect(progress.at(-1)).toBe(result.total)
    expect(result.rows).toHaveLength(10)
    expect(result.rows[0]!.value).toBeGreaterThan(0)
    expect(result.rows[0]!.value).toBeCloseTo(evaluateCharacterBuild({...req,artifacts:result.rows[0]!.artifacts,finalCritAdjustment:result.rows[0]!.finalCritAdjustment}).targetValue,6)
  }finally{await worker.terminate()}
},30000)
test('built main-stat worker observes an already cancelled shared flag',async()=>{
  const cancelSab=new SharedArrayBuffer(4);Atomics.store(new Int32Array(cancelSab),0,1)
  const worker=new Worker(path.resolve(__dirname,'../../dist-electron/optimizerWorker.cjs'),{workerData:{mode:'mainStats',request:request(),cancelSab}})
  try{
    const msg:any=await new Promise((resolve,reject)=>{worker.once('message',resolve);worker.once('error',reject)})
    expect(msg.type).toBe('error');expect(msg.message).toContain('已取消')
  }finally{await worker.terminate()}
},30000)
