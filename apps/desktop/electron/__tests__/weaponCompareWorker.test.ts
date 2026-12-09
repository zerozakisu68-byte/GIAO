// @vitest-environment node
import path from 'node:path'
import { Worker } from 'node:worker_threads'
import { expect, test } from 'vitest'
import { listCharacterFormulas, type WeaponCompareRequest } from '@giao/go-bridge'

test('weapon comparison runs in the built Electron worker and returns serializable results',async()=>{
  const req:WeaponCompareRequest={character:{key:'RaidenShogun',level:90,ascension:6,constellation:0,talent:{auto:9,skill:9,burst:9}},weapon:{key:'TheCatch',level:90,ascension:6,refinement:5,location:'',lock:false},artifacts:[],targetTag:listCharacterFormulas('RaidenShogun').find(f=>f.tag.q==='dmg')!.tag,candidates:[{id:'candidate',weapon:{key:'EngulfingLightning',level:90,ascension:6,refinement:1,location:'',lock:false}}],minimumER:100}
  const worker=new Worker(path.resolve(__dirname,'../../dist-electron/optimizerWorker.cjs'),{workerData:{mode:'compareWeapons',request:req}})
  try{
    const message:any=await new Promise((resolve,reject)=>{worker.once('message',resolve);worker.once('error',reject)})
    expect(message.type).toBe('weapons_done')
    expect(message.response.baseline.weapon.key).toBe('TheCatch')
    expect(message.response.entries[0].id).toBe('candidate')
    expect(message.response.entries[0].rawValue).toBeGreaterThan(0)
    expect(message.response.entries[0].meetsER).toBe(true)
  }finally{await worker.terminate()}
},30000)
