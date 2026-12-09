import { expect, test } from 'vitest'
import { evaluateCharacterBuild as E, evaluateFullDamageSheet as F, listCharacterFormulas as L, optimizeArtifactsSync, type ICachedArtifact, type LiveTeamSnapshotRequest } from '../index'
import fixture from './fixtures/durin-go-dark-pyro-cup.json'
const request=(variant:'lunarcharged'|'lunarcrystallize',constellation=4):LiveTeamSnapshotRequest=>({
 character:{key:'Columbina',level:90,ascension:6,constellation,talent:{auto:9,skill:9,burst:9}},
 weapon:{key:'FavoniusCodex',level:90,ascension:6,refinement:1,location:'',lock:false},artifacts:[],
 targetTag:L('Columbina').find(f=>f.sheet==='reaction'&&f.name===variant)!.tag,
})
for(const variant of ['lunarcharged','lunarcrystallize'] as const) {
 test(`${variant} shared reaction target equals the damage sheet at levels 90,95,100 and all crit modes`,()=>{
  let previous=0
  for(const level of [90,95,100]) {
   const r=request(variant);r.character.level=level
   for(const critMode of ['avg','crit','nonCrit'] as const) {
    const value=E({...r,critMode}).targetValue
    expect(value).toBeGreaterThan(0)
    expect(value).toBeCloseTo(F({...r,critMode}).reactions.find(x=>x.key===variant)!.value,8)
   }
   expect(E(r).targetValue).toBeGreaterThan(previous);previous=E(r).targetValue
  }
 })
 test(`${variant} GO C4 is skill-local, not a blanket reaction bonus`,()=>{
  const off=request(variant),on={...off,conditionals:[{src:'0' as const,sheet:'Columbina',name:'c4Buff',value:1}]}
  expect(E(on).targetValue).toBeCloseTo(E(off).targetValue,8)
  const targetTag=L('Columbina').find(f=>f.name===`skill_${variant}Dmg`)!.tag
  expect(E({...on,targetTag}).targetValue).toBeGreaterThan(E({...off,targetTag}).targetValue)
  const low=request(variant,3)
  expect(E({...low,conditionals:on.conditionals,targetTag}).targetValue).toBeCloseTo(E({...low,targetTag}).targetValue,8)
 })
 test(`${variant} optimization chooses a real best build using the same formula`,()=>{
  const r=request(variant),allArtifacts=fixture.artifacts as unknown as ICachedArtifact[]
  const result=optimizeArtifactsSync({...r,weapon:{...r.weapon,id:'w'},allArtifacts,allowRainbow5:true,topN:1})
  const build=result.builds[0]!
  expect(build).toBeDefined()
  const artifacts=allArtifacts.filter(a=>Object.values(build.artifactIds).includes(a.id))
  expect(build.targetValue).toBeCloseTo(E({...r,artifacts}).targetValue,8)
 })
}
test('ordinary character without a moon-sign provider cannot optimize a lunar reaction',()=>{
 const r=request('lunarcharged');r.character.key='Lisa'
 expect(E(r).targetValue).toBe(0)
})
