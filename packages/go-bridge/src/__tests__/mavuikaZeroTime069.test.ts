import { expect, test } from 'vitest'
import { createArtifactStatEvaluator, evaluateCharacterBuild, evaluateFullDamageSheet, evaluateLiveTeamSnapshot, getCondCatalog, getSheetLocalizedConditionals, listCharacterFormulas } from '../index'

const request=(c:number,time:string|number)=>({
  character:{key:'Mavuika' as const,level:90,ascension:6 as const,constellation:c,talent:{auto:9,skill:9,burst:9}},
  weapon:{key:'FavoniusGreatsword' as const,level:90,ascension:6 as const,refinement:1 as const,location:'' as const,lock:false},
  artifacts:[],targetTag:listCharacterFormulas('Mavuika').find(f=>f.name==='skill_chargedCyclicDmg')!.tag,critMode:'nonCrit' as const,
  conditionals:[{src:'0' as const,sheet:'Mavuika',name:'burstSpirit',value:'200'},{src:'0' as const,sheet:'Mavuika',name:'a4TimeSinceBurst',value:time}],
})
const score=(r:ReturnType<typeof request>)=>evaluateCharacterBuild(r).targetValue

test('zero seconds has a distinct UI token and bilingual time units; off remains numeric zero',()=>{
  for(const def of [getCondCatalog().Mavuika!.a4TimeSinceBurst!,getSheetLocalizedConditionals('Mavuika').find(d=>d.name==='a4TimeSinceBurst')!]){
    expect(def.list).toHaveLength(20)
    expect(def.list![0]).toBe('zero')
    expect(def.optionLabels!.zero).toEqual({chs:'0 秒',en:'0 s'})
    expect(def.optionLabels!['10']).toEqual({chs:'10 秒',en:'10 s'})
  }
})
test('200 spirit gives 40% A4 at zero seconds, decays at C3 and stays at 50% at C4',()=>{
  const off3=score(request(3,0)),off4=score(request(4,0))
  expect(score(request(3,'zero'))/off3).toBeCloseTo(1.4,10)
  expect(score(request(3,'10'))/off3).toBeCloseTo(1.2,10)
  expect(score(request(4,'zero'))/off4).toBeCloseTo(1.5,10)
  expect(score(request(4,'10'))).toBeCloseTo(score(request(4,'zero')),10)
  expect(score(request(4,'19'))).toBeCloseTo(score(request(4,'zero')),10)
  expect(score(request(4,'0'))).toBeCloseTo(off4,10) // legacy off sentinel
  expect(score(request(4,1))).toBeCloseTo(score(request(4,'zero')),10) // native first-option encoding
})
test('zero-second damage agrees in compiled, live and full-sheet paths',()=>{
  for(const c of [0,3,4,6]){
    const r=request(c,'zero'),expected=score(r)
    expect(createArtifactStatEvaluator(r).score([])).toBeCloseTo(expected,8)
    expect(evaluateLiveTeamSnapshot(r).targetValue).toBeCloseTo(expected,8)
    expect(evaluateFullDamageSheet(r).targetValue).toBeCloseTo(expected,8)
  }
})
