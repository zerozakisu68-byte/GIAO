import type {ICachedArtifact,ArtifactSetKey} from '../index'
import {expect,test} from 'vitest'
import {resolveArtifactSetPrefs} from '../engine/PureHelpers'
import {isArtifactComboAllowedBySetPrefs,optimizeArtifactsSync,prepareOptimizeShardPlan,listCharacterFormulas,type OptimizeArtifactsRequest} from '../engine/OptimizerAdapter'
import {compareInvestments,type InvestmentRequest} from '../engine/InvestmentCompare'
import fixture from './fixtures/durin-go-dark-pyro-cup.json'
const A='CrimsonWitchOfFlames',B='GladiatorsFinale',C='WanderersTroupe'
const selected={setFilter4:[A],setFilter2:[],allow4pc:false,allow2pc:true,allowRainbow3:true,allowRainbow5:true} as const
function request():OptimizeArtifactsRequest {
 const allArtifacts=fixture.artifacts.flatMap((art,index)=>[A,B,C].map((setKey)=>({...art,id:`${index}_${setKey}`,setKey,location:'',substats:art.substats}))) as unknown as ICachedArtifact[]
 return {character:{key:'HuTao',level:90,ascension:6,constellation:0,talent:{auto:9,skill:9,burst:9}},weapon:{id:'homa',key:'StaffOfHoma',level:90,ascension:6,refinement:1,location:'HuTao',lock:false},targetTag:listCharacterFormulas('HuTao').find(f=>f.name==='charged')!.tag,allArtifacts,topN:5,setFilter4:[A],setFilter2:[],allow4pc:true,allow2pc:true,allowRainbow3:true,allowRainbow5:true}
}
function assertFour(ids:Record<string,string>,req:OptimizeArtifactsRequest,sets:readonly string[]){
 const counts=new Map<string,number>()
 for(const id of Object.values(ids)){const art=req.allArtifacts.find(a=>a.id===id)!;counts.set(art.setKey,(counts.get(art.setKey)??0)+1)}
 expect(sets.some(set=>(counts.get(set)??0)>=4)).toBe(true)
}
test('selected four-piece scope overrides explicit legacy mixed shape switches',()=>{
 const prefs=resolveArtifactSetPrefs(selected)
 expect(prefs).toMatchObject({allow4pc:true,allow2pc:false,allowRainbow3:false,allowRainbow5:false})
 expect(isArtifactComboAllowedBySetPrefs([A,A,A,A,B],prefs)).toBe(true)
 for(const sets of [[A,A,B,B,C],[B,B,B,B,C],[A,B,C,'NoblesseOblige','EmblemOfSeveredFate']])expect(isArtifactComboAllowedBySetPrefs(sets as ArtifactSetKey[],prefs)).toBe(false)
})
test('ordinary solver searches only selected four-piece sets and allows the fifth off-piece',()=>{
 const req=request(),result=optimizeArtifactsSync(req)
 expect(result.builds.length).toBeGreaterThan(0)
 for(const build of result.builds)assertFour(build.artifactIds,req,[A])
 const multi:OptimizeArtifactsRequest={...req,setFilter4:[A,C]};for(const build of optimizeArtifactsSync(multi).builds)assertFour(build.artifactIds,multi,[A,C])
 const missing={...req,allArtifacts:req.allArtifacts.filter(a=>a.setKey!==A)}
 expect(optimizeArtifactsSync(missing).builds).toHaveLength(0)
})
test('constellation refinement and gold allocation inherit exactly the same four-piece scope',()=>{
 const optimization=request();const {allArtifacts:_pool,topN:_top,...liveBase}=optimization
 const live={...liveBase,artifacts:optimization.allArtifacts.filter(a=>a.setKey===A)}
 const req:InvestmentRequest={live,optimization,mode:'constellations',budget:1,members:[{enabled:true,maxConstellation:1,selectedConstellations:[1]}]}
 for(const mode of ['constellations','budget'] as const){
  const result=compareInvestments({...req,mode})
  expect(result.rows.length).toBeGreaterThan(0);expect(result.baseline?.build).toBeDefined()
  for(const row of [result.baseline!,...result.rows]){expect(row.build).toBeDefined();assertFour(row.build!.artifactIds,optimization,[A])}
 }
})
test('clearing four-piece selection restores explicit two-piece settings',()=>{
 const prefs=resolveArtifactSetPrefs({...selected,setFilter2:[B,C],setFilter4:[],allow4pc:false})
 expect(prefs.allow2pc).toBe(true);expect(prefs.allow4pc).toBe(false)
 expect(isArtifactComboAllowedBySetPrefs([B,B,C,C,A],prefs)).toBe(true)
})

test('default allow2pc collapses objective-irrelevant set pairs into fewer works',()=>{
  const manySets=['CrimsonWitchOfFlames','GladiatorsFinale','WanderersTroupe','NoblesseOblige','EmblemOfSeveredFate','ViridescentVenerer','ShimenawasReminiscence','BlizzardStrayer'] as const
  const allArtifacts=fixture.artifacts.flatMap((art,index)=>manySets.map((setKey)=>({...art,id:`${index}_${setKey}`,setKey,location:'',substats:art.substats}))) as unknown as ICachedArtifact[]
  const base={character:{key:'HuTao',level:90,ascension:6,constellation:0,talent:{auto:9,skill:9,burst:9}},weapon:{id:'homa',key:'StaffOfHoma',level:90,ascension:6,refinement:1,location:'HuTao',lock:false},targetTag:listCharacterFormulas('HuTao').find(f=>f.name==='charged')!.tag,allArtifacts,topN:3,setFilter4:[] as string[],setFilter2:[] as string[],allow4pc:true,allow2pc:true,allowRainbow3:false,allowRainbow5:false}
  const collapsed=prepareOptimizeShardPlan(base as OptimizeArtifactsRequest)
  const pairCount=(manySets.length*(manySets.length-1))/2
  // Without collapse, 2pc alone is already dozens of pair×layout filters.
  expect(collapsed.works.length).toBeLessThan(pairCount*10)
  expect(collapsed.works.length).toBeGreaterThan(0)
  const open=optimizeArtifactsSync(base as OptimizeArtifactsRequest)
  const filtered=optimizeArtifactsSync({...base,setFilter4:['CrimsonWitchOfFlames']} as OptimizeArtifactsRequest)
  expect(open.builds.length).toBeGreaterThan(0)
  expect(filtered.builds.length).toBeGreaterThan(0)
  // Open search may pick CW 4pc; filtered must.
  for(const build of filtered.builds){
    const sets=Object.values(build.artifactIds).map(id=>allArtifacts.find(a=>a.id===id)!.setKey)
    expect(sets.filter(s=>s==='CrimsonWitchOfFlames').length).toBeGreaterThanOrEqual(4)
  }
})

test('explicit two-piece and four-piece selections add only their own allowed candidates',()=>{
 const prefs=resolveArtifactSetPrefs({...selected,setFilter2:[B,C]})
 expect(prefs.allow2pc).toBe(true)
 expect(isArtifactComboAllowedBySetPrefs([A,A,A,A,B],prefs)).toBe(true)
 expect(isArtifactComboAllowedBySetPrefs([B,B,C,C,A],prefs)).toBe(true)
 expect(isArtifactComboAllowedBySetPrefs([A,A,B,B,C],prefs)).toBe(false)
 expect(isArtifactComboAllowedBySetPrefs([B,B,B,B,C],prefs)).toBe(false)
 const single=resolveArtifactSetPrefs({...selected,setFilter2:[B]})
 expect(isArtifactComboAllowedBySetPrefs([B,B,C,C,A],single)).toBe(false)
 const singleRequest:OptimizeArtifactsRequest={...request(),setFilter2:[B]}
 for(const row of optimizeArtifactsSync(singleRequest).builds)assertFour(row.artifactIds,singleRequest,[A])
 const req:OptimizeArtifactsRequest={...request(),setFilter2:[B,C]}
 for(const row of optimizeArtifactsSync(req).builds){
  const sets=Object.values(row.artifactIds).map(id=>req.allArtifacts.find(a=>a.id===id)!.setKey)
  const count=(key:string)=>sets.filter(set=>set===key).length
  expect(count(A)>=4||(count(B)>=2&&count(C)>=2)).toBe(true)
 }
})

test('unrestricted collapsed work retains all distinct Top-1/5/10 builds',()=>{
 const sets=['HuskOfOpulentDreams','MaidenBeloved','OceanHuedClam','ViridescentVenerer'] as const
 const allArtifacts=fixture.artifacts.flatMap((art,slot)=>sets.map((setKey,set)=>({
  ...art,id:`distinct:${slot}:${set}`,setKey,location:'',
  substats:['atk_','critRate_','critDMG_','eleMas','hp_'].filter(key=>key!==art.mainStatKey).slice(0,4)
   .map(key=>({key,value:1+slot+set})),
 }))) as unknown as ICachedArtifact[]
 for(const topN of [1,5,10]){
  const req:OptimizeArtifactsRequest={...request(),character:{key:'Diluc',level:90,ascension:6,constellation:0,talent:{auto:9,skill:9,burst:9}},
   weapon:{id:'w',key:'FavoniusGreatsword',level:90,ascension:6,refinement:1,location:'',lock:false},
   targetTag:listCharacterFormulas('Diluc').find(f=>f.name==='skill_first')!.tag,critMode:'crit',
   allArtifacts,topN,setFilter2:[],setFilter4:[],allow4pc:true,allow2pc:true,allowRainbow3:false,allowRainbow5:false}
  const actual=optimizeArtifactsSync(req),reference=optimizeArtifactsSync({...req,setFilter2:[...sets],setFilter4:[...sets]})
  expect(actual.builds).toHaveLength(topN)
  expect(new Set(actual.builds.map(b=>JSON.stringify(b.artifactIds))).size).toBe(topN)
  expect(actual.builds.map(b=>b.targetValue).sort((a,b)=>b-a)).toEqual(reference.builds.map(b=>b.targetValue).sort((a,b)=>b-a))
  expect(prepareOptimizeShardPlan(req).works).toHaveLength(1)
 }
})
