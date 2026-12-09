import {expect,test} from 'vitest'
import {createRequire} from 'node:module'
import {compareMainStats,createArtifactStatEvaluator,equivalentSubstatRolls,evaluateCharacterBuild,replaceMainStatAndResolveConflict,matchOriginalCritRate,listCharacterFormulas,registerBetaPack,type MainStatCompareRequest,type ICachedArtifact,type SubstatKey} from '../index'
import fixture from './fixtures/durin-go-dark-pyro-cup.json'
const req=()=>({...fixture,targetTag:listCharacterFormulas('Durin').find(f=>f.name==='burst_decayDmg')!.tag}) as unknown as MainStatCompareRequest
const budget=(a:ICachedArtifact)=>a.substats.reduce((n,s)=>n+equivalentSubstatRolls(a,s.key as SubstatKey,s.accurateValue??s.value),0)
test('compiled fixed-set scorer matches live for stat, main-stat, reaction and multi-frame changes',()=>{
  const r=req(),score=createArtifactStatEvaluator(r)
  for(const key of ['eleMas','atk_','hp_'] as const){
    const arts=structuredClone(r.artifacts) as ICachedArtifact[]
    arts.find(a=>a.slotKey==='sands')!.mainStatKey=key
    expect(score.score(arts)).toBeCloseTo(evaluateCharacterBuild({...r,artifacts:arts}).targetValue,6)
  }
  const rounded=structuredClone(r.artifacts) as ICachedArtifact[]
  for(const a of rounded)for(const sub of a.substats)sub.accurateValue=0
  expect(score.score(rounded)).toBeCloseTo(evaluateCharacterBuild({...r,artifacts:rounded}).targetValue,6)
  expect(score.dependencies.has('atk_')).toBe(true)
  expect(score.dependencies.has('def_')).toBe(false)
  const frames=[{id:'melt',tag:r.targetTag,multiplier:2,reaction:'melt' as const},{id:'plain',tag:r.targetTag,multiplier:1,reaction:'none' as const}]
  const mixed={...r,frames},compiled=createArtifactStatEvaluator(mixed)
  expect(compiled.score(r.artifacts)).toBeCloseTo(evaluateCharacterBuild(mixed).targetValue,6)
})
for(const [key,name,weapon,required]of [
  ['Neuvillette','charged_judgment','FavoniusCodex','hp_'],
  ['Zibai','skill_stride2Dmg','FavoniusSword','def_'],
] as const)test(`${key} retains its actual damage stat dependencies and excludes ATK for this target`,()=>{
  const base=req()
  const r={...base,character:{...base.character,key,constellation:0},weapon:{...base.weapon,key:weapon},teammates:[],conditionals:[],customBuffs:{},
    targetTag:listCharacterFormulas(key).find(f=>f.name===name)!.tag}
  const fast=createArtifactStatEvaluator(r)
  expect(fast.dependencies.has(required)).toBe(true)
  expect(fast.dependencies.has('atk_')).toBe(false)
  expect(fast.score(r.artifacts)).toBeCloseTo(evaluateCharacterBuild(r).targetValue,6)
})
test('EM sands ATK% conflict deterministically swaps into EM at 5.0 / 19.8 average rolls',()=>{
  const art=structuredClone(req().artifacts.find(a=>a.slotKey==='sands')!)
  art.mainStatKey='eleMas';art.substats=[{key:'atk_',value:10},{key:'critRate_',value:7},{key:'critDMG_',value:14},{key:'enerRech_',value:6.5}].map(s=>({...s,accurateValue:s.value,rolls:[],efficiency:0})) as ICachedArtifact['substats']
  const before=JSON.stringify(art),a=replaceMainStatAndResolveConflict(art,'atk_')
  expect(a.substats.find(s=>s.key==='eleMas')!.value).toBeCloseTo(39.6,9)
  expect(a.substats.some(s=>s.key==='atk_')).toBe(false)
  expect(a.substats.filter(s=>s.key!=='eleMas')).toEqual(art.substats.filter(s=>s.key!=='atk_'))
  expect(budget(a)).toBeCloseTo(budget(art),7)
  expect(a.substats).toHaveLength(4)
  expect(JSON.stringify(art)).toBe(before)
  const reversed=replaceMainStatAndResolveConflict(a,'eleMas')
  expect(reversed.substats.find(s=>s.key==='atk_')!.value).toBeCloseTo(10,9)
})

test('a crit circlet becomes ATK/EM without turning other stats into extra damage',()=>{
  const art=req().artifacts.find(a=>a.slotKey==='circlet')!
  for(const main of ['atk_','eleMas'] as const){
    const a=replaceMainStatAndResolveConflict(art,main)
    expect(budget(a)).toBeCloseTo(budget(art),7)
    expect(a.substats.some(s=>s.key===main)).toBe(false)
    expect(a.substats).toEqual(art.substats)
  }
  const head=structuredClone(art)
  head.substats=[{key:'eleMas',value:39.6},{key:'critRate_',value:6.6},{key:'atk',value:16.5},{key:'def',value:19.7}].map(s=>({...s,accurateValue:s.value,rolls:[],efficiency:0})) as ICachedArtifact['substats']
  const a=replaceMainStatAndResolveConflict(head,'eleMas')
  expect(a.substats.find(s=>s.key==='critDMG_')!.value).toBeCloseTo(13.2,9)
  expect(a.substats.some(s=>s.key==='eleMas')).toBe(false)
  expect(budget(a)).toBeCloseTo(budget(head),7)
})

test('whole combination search keeps an unchanged baseline and matches original CR, top ten, and matches the live engine',()=>{
  const r=req(),before=JSON.stringify(r),result=compareMainStats(r)
  expect(result.rows.length).toBeLessThanOrEqual(10)
  expect(result.rows.length).toBeGreaterThan(1)
  expect(result.total).toBeGreaterThan(result.rows.length)
  expect(result.balancedBaseline.value).toBeCloseTo(result.originalValue,8)
  expect(result.balancedBaseline.artifacts).toEqual(r.artifacts)
  expect(result.rows.some(row=>row.critMatched&&!row.current)).toBe(true)
  expect(result.rows[0]!.value).toBeGreaterThanOrEqual(result.balancedBaseline.value-1e-6)
  expect(result.rows.some(row=>row.mains.goblet==='def_')).toBe(false)
  for(const row of [...result.rows,result.balancedBaseline]){
    expect(row.critRateDelta).toBeCloseTo(((row.stats.uncappedCritRate_??row.stats.critRate_)-result.targetCritRate)*100,7)
    if(row.critMatched)expect(row.stats.uncappedCritRate_??row.stats.critRate_).toBeCloseTo(result.targetCritRate,7)
    expect(row.value).toBeCloseTo(evaluateCharacterBuild({...r,artifacts:row.artifacts,finalCritAdjustment:row.finalCritAdjustment}).targetValue,6)
    expect(row.deltaPct).toBeCloseTo((row.value/result.originalValue-1)*100,6)
    expect(row.mainOnlyDeltaPct).toBeCloseTo((row.value/result.balancedBaseline.value-1)*100,6)
    for(const [i,a]of row.artifacts.entries()){
      expect(budget(a)).toBeCloseTo(budget(r.artifacts[i]!),7)
      expect(a.setKey).toBe(r.artifacts[i]!.setKey)
      expect(a.substats.length).toBeLessThanOrEqual(4)
      expect(a.substats.some(s=>s.key===a.mainStatKey)).toBe(false)
    }
  }
  expect(JSON.stringify(r)).toBe(before)
},60000)
test('cancellation and incomplete equipment exit safely',()=>{
  expect(()=>compareMainStats({...req(),artifacts:[]})).toThrow('五件')
  expect(()=>compareMainStats(req(),{shouldCancel:()=>true})).toThrow('已取消')
})
test('Beta teammate buffs and a stellar target stay dynamic when the wearer changes main stats',()=>{
  const mod=createRequire(import.meta.url)('../../../../beta/pack.cjs')
  registerBetaPack(mod?.default?.default??mod?.default??mod)
  try {
    const base=req()
    const r:MainStatCompareRequest={...base,
      character:{...base.character,key:'Sandrone',constellation:0},
      weapon:{key:'FavoniusGreatsword',level:90,ascension:6,refinement:1,location:'',lock:false},
      teammates:[{character:{...base.character,key:'Anastasya' as any,constellation:2},weapon:{key:'FavoniusWarbow',level:90,ascension:6,refinement:1,location:'',lock:false}}],
      conditionals:[{src:'1',sheet:'Anastasya',name:'blessing',value:'charity'},{src:'all',sheet:'reaction',name:'polestarActive',value:1},{src:'all',sheet:'reaction',name:'polestarStacks',value:6}],
      targetTag:listCharacterFormulas('Sandrone').find(f=>f.name==='charged_beamStellarDmg')!.tag}
    const score=createArtifactStatEvaluator(r)
    for(const main of ['atk_','eleMas','hp_'] as const){
      const arts=structuredClone(r.artifacts) as ICachedArtifact[]
      arts.find(a=>a.slotKey==='sands')!.mainStatKey=main
      expect(score.score(arts)).toBeCloseTo(evaluateCharacterBuild({...r,artifacts:arts}).targetValue,6)
    }
  }finally{registerBetaPack(null)}
})

function plainRequest():MainStatCompareRequest {
  const r=req()
  return {...r,character:{key:'Diluc',level:90,ascension:6,constellation:0,talent:{auto:9,skill:9,burst:9}},
    weapon:{key:'FavoniusGreatsword',level:90,ascension:6,refinement:1,location:'',lock:false},teammates:[],conditionals:[],customBuffs:{},
    targetTag:listCharacterFormulas('Diluc').find(f=>f.name==='skill_first')!.tag}
}
for(const from of ['critRate_','critDMG_'] as const)test(`head ${from} -> ATK restores previous CR and removes the corresponding main-stat CV from total CD`,()=>{
  const r=plainRequest(),original=structuredClone(r.artifacts) as ICachedArtifact[]
  const head=original.find(a=>a.slotKey==='circlet')!
  head.mainStatKey=from
  head.substats=[{key:from==='critRate_'?'critDMG_':'critRate_',value:from==='critRate_'?13.2:6.6},{key:'atk',value:16.5},{key:'def',value:19.7},{key:'hp',value:254}].map(s=>({...s,accurateValue:s.value,rolls:[],efficiency:0})) as ICachedArtifact['substats']
  const before=evaluateCharacterBuild({...r,artifacts:original}),replaced=original.map(a=>replaceMainStatAndResolveConflict(a,a.slotKey==='circlet'?'atk_':a.mainStatKey))
  const target=before.stats.uncappedCritRate_??before.stats.critRate_,balanced=matchOriginalCritRate(r,replaced,target)!
  expect(balanced).not.toBeNull()
  const after=evaluateCharacterBuild({...r,artifacts:balanced.artifacts,finalCritAdjustment:balanced.finalCritAdjustment})
  expect(after.stats.uncappedCritRate_??after.stats.critRate_).toBeCloseTo(target,7)
  expect(after.stats.critDMG_-before.stats.critDMG_).toBeCloseTo(-0.622,7)
})
test('head EM conflict enters the crit pool before matching CR, including CR overflow',()=>{
  const r=plainRequest(),arts=structuredClone(r.artifacts) as ICachedArtifact[]
  const head=arts.find(a=>a.slotKey==='circlet')!
  head.mainStatKey='critDMG_'
  head.substats=[{key:'critRate_',value:6.6},{key:'eleMas',value:39.6},{key:'atk',value:16.5},{key:'def',value:19.7}].map(s=>({...s,accurateValue:s.value,rolls:[],efficiency:0})) as ICachedArtifact['substats']
  const params={...r,artifacts:arts,customBuffs:{critRate_:80}}
  const before=evaluateCharacterBuild(params),target=before.stats.uncappedCritRate_!
  expect(target).toBeGreaterThan(1)
  const replaced=arts.map(a=>replaceMainStatAndResolveConflict(a,a.slotKey==='circlet'?'eleMas':a.mainStatKey))
  const matched=matchOriginalCritRate(params,replaced,target)!
  const after=evaluateCharacterBuild({...params,artifacts:matched.artifacts,finalCritAdjustment:matched.finalCritAdjustment})
  expect(after.stats.uncappedCritRate_).toBeCloseTo(target,7)
  expect(after.stats.critDMG_-before.stats.critDMG_).toBeCloseTo(-0.622+0.132,7)
})
test('switching CD and CR circlets preserves both total crit stats after matching the old rate',()=>{
  const r=plainRequest(),before=evaluateCharacterBuild(r)
  const arts=r.artifacts.map(a=>replaceMainStatAndResolveConflict(a,a.slotKey==='circlet'?'critRate_':a.mainStatKey))
  const balanced=matchOriginalCritRate(r,arts,before.stats.uncappedCritRate_!)!
  const after=evaluateCharacterBuild({...r,artifacts:balanced.artifacts,finalCritAdjustment:balanced.finalCritAdjustment})
  expect(after.stats.uncappedCritRate_).toBeCloseTo(before.stats.uncappedCritRate_!,7)
  expect(after.stats.critDMG_).toBeCloseTo(before.stats.critDMG_,7)
  expect(after.targetValue).toBeCloseTo(before.targetValue,6)
})
test('tiny artifact crit budgets still match the total panel without changing artifact substats',()=>{
  const r=plainRequest(),arts=structuredClone(r.artifacts) as ICachedArtifact[]
  for(const a of arts)a.substats=[]
  const head=arts.find(a=>a.slotKey==='circlet')!
  head.mainStatKey='critRate_';head.substats=[{key:'critDMG_',value:6.6,accurateValue:6.6,rolls:[],efficiency:0}]
  const before=evaluateCharacterBuild({...r,artifacts:arts}),target=before.stats.uncappedCritRate_!
  const replaced=arts.map(a=>replaceMainStatAndResolveConflict(a,a.slotKey==='circlet'?'atk_':a.mainStatKey))
  const result=matchOriginalCritRate(r,replaced,target)!
  expect(result.critRate).toBeCloseTo(target,8)
  expect(result.artifacts).toEqual(replaced)
  expect(result.finalCritAdjustment.critRate_).toBeCloseTo(0.311,8)
  expect(result.finalCritAdjustment.critDMG_).toBeCloseTo(-0.622,8)
  expect(result.evaluation.stats.critDMG_).toBeCloseTo(before.stats.critDMG_-0.622,8)
  for(const [i,a] of result.artifacts.entries())expect(budget(a)).toBeCloseTo(budget(replaced[i]!),7)
})
test('rounded top-tier CR/CD values do not invalidate a valid low-level artifact',()=>{
  const r=plainRequest(),arts=structuredClone(r.artifacts) as ICachedArtifact[]
  for(const a of arts)a.substats=[]
  const flower=arts.find(a=>a.slotKey==='flower')!
  flower.level=0
  flower.substats=[{key:'critRate_',value:3.9},{key:'critDMG_',value:7.8},{key:'atk',value:19.5},{key:'eleMas',value:23.3}].map(s=>({...s,accurateValue:0,rolls:[],efficiency:0})) as ICachedArtifact['substats']
  const original=evaluateCharacterBuild({...r,artifacts:arts}),target=original.stats.uncappedCritRate_!
  const matched=matchOriginalCritRate(r,arts,target)!
  expect(matched).not.toBeNull()
  expect(matched.critRate).toBeCloseTo(target,8)
  expect(evaluateCharacterBuild({...r,artifacts:matched.artifacts,finalCritAdjustment:matched.finalCritAdjustment}).stats.critDMG_).toBeCloseTo(original.stats.critDMG_,8)
})

test('current CD circlet canonicalizes all crit candidates to CD before ranking',()=>{
  const r=plainRequest(),result=compareMainStats(r)
  expect(result.rows.every(row=>row.mains.circlet!=='critRate_')).toBe(true)
  expect(result.rows.every(row=>row.critMatched&&row.critRateDelta===0)).toBe(true)
})
test('current CR circlet canonicalizes all crit candidates to CR before ranking',()=>{
  const r=plainRequest(),arts=structuredClone(r.artifacts) as ICachedArtifact[]
  const head=arts.find(a=>a.slotKey==='circlet')!
  head.mainStatKey='critRate_';head.substats=head.substats.filter(s=>s.key!=='critRate_')
  const result=compareMainStats({...r,artifacts:arts})
  expect(result.rows.every(row=>row.mains.circlet!=='critDMG_')).toBe(true)
  expect(result.rows.some(row=>row.mains.circlet==='critRate_')).toBe(true)
})
test('a noncrit current circlet offers only CR, even if only CD affects guaranteed-crit damage',()=>{
  const r=plainRequest(),arts=structuredClone(r.artifacts) as ICachedArtifact[]
  arts.find(a=>a.slotKey==='circlet')!.mainStatKey='atk_'
  const result=compareMainStats({...r,artifacts:arts,critMode:'crit'})
  expect(result.rows.every(row=>row.mains.circlet!=='critDMG_')).toBe(true)
  expect(result.rows.some(row=>row.mains.circlet==='critRate_')).toBe(true)
})
test('panel CR adjustment really enters both weighted frames and special-reaction damage',()=>{
  const r=plainRequest(),target=(evaluateCharacterBuild(r).stats.uncappedCritRate_??0)+0.1
  const frames=[{id:'first',tag:r.targetTag,multiplier:2,reaction:'melt' as const},{id:'second',tag:r.targetTag,multiplier:1,reaction:'none' as const}]
  const paired=matchOriginalCritRate({...r,frames},r.artifacts,target)
  expect(paired.evaluation.targetValue).toBeCloseTo(evaluateCharacterBuild({...r,frames,finalCritAdjustment:paired.finalCritAdjustment}).targetValue,7)
  const special={...r,character:{...r.character,key:'Sandrone' as const},targetTag:listCharacterFormulas('Sandrone').find(f=>f.name==='charged_beamStellarDmg')!.tag}
  const result=matchOriginalCritRate(special,special.artifacts,target)
  const direct=evaluateCharacterBuild({...special,finalCritAdjustment:result.finalCritAdjustment})
  expect(result.evaluation.targetValue).toBeCloseTo(direct.targetValue,7)
  expect(direct.stats.uncappedCritRate_).toBeCloseTo(target,8)
  expect(result.artifacts).toEqual(special.artifacts)
})
