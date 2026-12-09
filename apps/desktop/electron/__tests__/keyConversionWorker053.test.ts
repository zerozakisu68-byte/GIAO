// @vitest-environment node
import path from 'node:path'
import {Worker} from 'node:worker_threads'
import {expect,test} from 'vitest'
import {evaluateCharacterBuild,listCharacterFormulas,type LiveTeamSnapshotRequest} from '@giao/go-bridge'

test('built live worker uses total HP for Key self EM and full-stack team sharing',async()=>{
  const request:LiveTeamSnapshotRequest={
    character:{key:'KaedeharaKazuha',level:90,ascension:6,constellation:0,talent:{auto:9,skill:9,burst:9}},
    weapon:{key:'KeyOfKhajNisut',level:90,ascension:6,refinement:1,location:'',lock:false},artifacts:[],customBuffs:{hp:10000},
    targetTag:listCharacterFormulas('KaedeharaKazuha').find(f=>f.group==='skill'&&f.dim==='dmg')!.tag,
    teammates:[{character:{key:'Xiangling',level:90,ascension:6,constellation:0,talent:{auto:9,skill:9,burst:9}},weapon:{key:'FavoniusLance',level:90,ascension:6,refinement:1,location:'',lock:false}}],
    conditionals:[{src:'0',sheet:'KeyOfKhajNisut',name:'afterSkillStacks',value:3}]
  }
  const off=evaluateCharacterBuild({...request,conditionals:[]})
  const worker=new Worker(path.resolve(__dirname,'../../dist-electron/optimizerWorker.cjs'),{workerData:{mode:'live',request}})
  try {
    const message:any=await new Promise((resolve,reject)=>{worker.once('message',resolve);worker.once('error',reject)})
    expect(message.type).toBe('evaluation_done')
    expect(message.response.stats.eleMas-off.stats.eleMas).toBeCloseTo(message.response.stats.hp*.0056,7)
    // Xiangling's ascension grants 96 EM; only the shared 0.2% HP aura reaches her.
    expect(message.response.teammateStats[0].eleMas-96).toBeCloseTo(message.response.stats.hp*.002,7)
  }finally{await worker.terminate()}
},30000)
