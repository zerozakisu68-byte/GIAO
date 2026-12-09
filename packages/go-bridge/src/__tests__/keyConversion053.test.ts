import {expect,test} from 'vitest'
import {evaluateCharacterBuild as E,evaluateLiveTeamSnapshot as S,listCharacterFormulas as L,compareMainStats,createArtifactStatEvaluator,replaceMainStatAndResolveConflict,optimizeArtifactsSync,
  type CharacterKey,type WeaponKey,type LiveTeamSnapshotRequest,type ICachedArtifact,type ConditionalInput} from '../index'
import fixture from './fixtures/durin-go-dark-pyro-cup.json'

const character=(key:CharacterKey)=>({key,level:90,ascension:6 as const,constellation:0,talent:{auto:9,skill:9,burst:9}})
const weapon=(key:WeaponKey,refinement:1|2|3|4|5=1)=>({key,level:90,ascension:6 as const,refinement,location:'' as const,lock:false})
const cond=(src:ConditionalInput['src'],stacks:number):ConditionalInput=>({src,sheet:'KeyOfKhajNisut',name:'afterSkillStacks',value:stacks})
const keyRequest=(refinement:1|2|3|4|5,stacks:number):LiveTeamSnapshotRequest=>({
  character:character('KaedeharaKazuha'),weapon:weapon('KeyOfKhajNisut',refinement),artifacts:[],
  targetTag:L('KaedeharaKazuha').find(f=>f.group==='skill'&&f.dim==='dmg')!.tag,
  teammates:[{character:character('Xiangling'),weapon:weapon('FavoniusLance')}],conditionals:[cond('0',stacks)]
})
const selfRates=[0,.0012,.0015,.0018,.0021,.0024],teamRates=[0,.002,.0025,.003,.0035,.004]
for(const ref of [1,2,3,4,5] as const)for(const stacks of [0,1,2,3])test(`Key R${ref} ${stacks} stacks: total HP gives the correct self EM and separate full-stack team aura`,()=>{
  const r=keyRequest(ref,stacks),off=S(keyRequest(ref,0)),on=S(r)
  const selfRate=selfRates[ref]!*stacks,teamRate=stacks===3?teamRates[ref]!:0
  expect(on.stats.eleMas-off.stats.eleMas).toBeCloseTo(on.stats.hp*(selfRate+teamRate),7)
  expect(on.teammateStats[0]!.eleMas-off.teammateStats[0]!.eleMas).toBeCloseTo(on.stats.hp*teamRate,7)
  const more=S({...r,customBuffs:{hp:10000}})
  expect(more.stats.eleMas-on.stats.eleMas).toBeCloseTo(10000*(selfRate+teamRate),7)
  expect(more.teammateStats[0]!.eleMas-on.teammateStats[0]!.eleMas).toBeCloseTo(10000*teamRate,7)
})
for(const ref of [1,5] as const)test(`Key R${ref} on a teammate: the wielder gets self+shared EM and focus gets shared EM only`,()=>{
  const r:LiveTeamSnapshotRequest={character:character('Xiangling'),weapon:weapon('FavoniusLance'),artifacts:[],
    targetTag:L('Xiangling').find(f=>f.dim==='dmg')!.tag,
    teammates:[{character:character('KaedeharaKazuha'),weapon:weapon('KeyOfKhajNisut',ref),statOverrides:{hp:50000}}]}
  const off=S(r),on=S({...r,conditionals:[cond('1',3)]})
  expect(on.teammateStats[0]!.hp).toBeCloseTo(50000,7)
  expect(on.stats.eleMas-off.stats.eleMas).toBeCloseTo(50000*teamRates[ref]!,7)
  expect(on.teammateStats[0]!.eleMas-off.teammateStats[0]!.eleMas).toBeCloseTo(50000*(3*selfRates[ref]!+teamRates[ref]!),7)
})
test('HP main-stat replacement rebuilds the Key self conversion in compiled scores and comparison rows',()=>{
  const base=keyRequest(1,3),arts=structuredClone(fixture.artifacts) as unknown as ICachedArtifact[]
  const r={...base,character:character('Alhaitham'),targetTag:L('Alhaitham').find(f=>f.group==='skill'&&f.dim==='dmg')!.tag,artifacts:arts,teammates:[]}
  const old=E(r),changed=arts.map(a=>replaceMainStatAndResolveConflict(a,a.slotKey==='sands'?'hp_':a.mainStatKey))
  const next=E({...r,artifacts:changed})
  expect(next.stats.eleMas-old.stats.eleMas).toBeCloseTo((next.stats.hp-old.stats.hp)*.0056,7)
  const compiled=createArtifactStatEvaluator(r)
  expect(compiled.dependencies.has('hp_')).toBe(true)
  expect(compiled.score(changed)).toBeCloseTo(next.targetValue,6)
  const rows=compareMainStats(r).rows
  expect(rows.length).toBeGreaterThan(0)
  for(const row of rows){
    const off=E({...r,artifacts:row.artifacts,conditionals:[],finalCritAdjustment:row.finalCritAdjustment})
    expect(row.stats.eleMas-off.stats.eleMas).toBeCloseTo(row.stats.hp*.0056,7)
    expect(row.value).toBeCloseTo(E({...r,artifacts:row.artifacts,finalCritAdjustment:row.finalCritAdjustment}).targetValue,6)
  }
})
test('the artifact solver preserves the corrected HP conversion when detaching and pruning',()=>{
  const base=keyRequest(1,3),arts=structuredClone(fixture.artifacts).map(a=>({...a,location:''})) as unknown as ICachedArtifact[]
  const hpSand={...arts.find(a=>a.slotKey==='sands')!,id:'key_hp_sand',mainStatKey:'hp_' as const}
  const inventory=[...arts,hpSand]
  const targetTag=L('KaedeharaKazuha').find(f=>f.category==='stat'&&f.name==='eleMas')!.tag
  const r={...base,artifacts:arts,targetTag,teammates:[]}
  const result=optimizeArtifactsSync({...r,weapon:{...r.weapon,id:'key_weapon'},allArtifacts:inventory,allowRainbow5:true,excludeTeammateArtifacts:false,topN:1})
  const build=result.builds[0]!
  expect(build.artifactIds.sands).toBe(hpSand.id)
  const selected=inventory.filter(a=>Object.values(build.artifactIds).includes(a.id)),off=E({...r,artifacts:selected,conditionals:[]})
  expect(build.targetValue).toBeCloseTo(off.stats.eleMas+off.stats.hp*.0056,7)
})
for(const ref of [1,5] as const)for(const stacks of [0,1,2,3])test(`Scarlet R${ref} ${stacks} stacks still converts new EM into the expected ATK`,()=>{
  const r:LiveTeamSnapshotRequest={character:character('Xiangling'),weapon:weapon('StaffOfTheScarletSands',ref),artifacts:[],
    targetTag:L('Xiangling').find(f=>f.dim==='dmg')!.tag,conditionals:[{src:'0',sheet:'StaffOfTheScarletSands',name:'stacks',value:stacks}]}
  const off=E(r),on=E({...r,customBuffs:{eleMas:100}})
  expect(on.stats.atk-off.stats.atk).toBeCloseTo(100*((ref===1?.52:1.04)+stacks*(ref===1?.28:.56)),7)
})
