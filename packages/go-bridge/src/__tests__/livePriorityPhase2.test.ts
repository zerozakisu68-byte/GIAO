import { createRequire } from 'node:module'
import { afterAll,beforeAll,expect,test } from 'vitest'
import { evaluateCharacterBuild as E,evaluateLiveTeamSnapshot as S,listCharacterFormulas as L,registerBetaPack,
  type LiveTeamSnapshotRequest,type ICachedArtifact,type CharacterKey } from '../index'
import fixture from './fixtures/durin-go-dark-pyro-cup.json'
beforeAll(()=>{const mod=createRequire(import.meta.url)('../../../../beta/pack.cjs');registerBetaPack(mod?.default?.default??mod?.default??mod)})
afterAll(()=>registerBetaPack(null))
const rolls={critRate_:3.306,critDMG_:6.612,atk_:4.955,hp_:4.955,def_:6.197,eleMas:19.815,enerRech_:5.508,atk:16.535,hp:253.94,def:19.675}
for(const [key,weapon,sheet,name,value]of [
  ['HuTao','StaffOfHoma','HuTao','GuideToAfterlifeVoyage',1],
  ['Alhaitham','KeyOfKhajNisut','KeyOfKhajNisut','afterSkillStacks',3],
  ['Cyno','StaffOfTheScarletSands','StaffOfTheScarletSands','stacks',3],
  ['Sandrone','FavoniusGreatsword','Sandrone','a0StellarRadianceSc','on'],
  ['Danica','FavoniusGreatsword','Danica','qEnhanced',1],
  ['Nahida','AThousandFloatingDreams','Nahida','partyInBurst',1],
] as const)test(`${key}: compiled roll priorities equal independent full-graph extra buffs including conversions`,()=>{
  const target=L(key as CharacterKey).find(f=>f.dim==='dmg'&&['skill','charged','burst'].includes(f.group))!.tag
  const req:LiveTeamSnapshotRequest={character:{key:key as CharacterKey,level:90,ascension:6,constellation:6,talent:{auto:9,skill:9,burst:9}},
    weapon:{key:weapon,level:90,ascension:6,refinement:1,location:'',lock:false},artifacts:structuredClone(fixture.artifacts) as unknown as ICachedArtifact[],
    targetTag:target,customBuffs:{eleMas:100,hp_:10,critRate_:15},conditionals:[{src:'0',sheet,name,value}],reaction:'vaporize',
    frames:[{id:'one',tag:target,multiplier:2,reaction:'vaporize'},{id:'two',tag:target,multiplier:1,reaction:'none'}]}
  const actual=S({...req,includeSubstatPriority:true}),before=E(req)
  expect(actual.substatPriority).toHaveLength(10)
  for(const item of actual.substatPriority!){
    const expected=E({...req,customBuffs:{...req.customBuffs,[item.stat]:(req.customBuffs?.[item.stat as keyof typeof rolls]??0)+rolls[item.stat as keyof typeof rolls]}}).targetValue-before.targetValue
    expect(item.targetDelta).toBeCloseTo(expected,6)
    expect(item.targetDeltaPct).toBeCloseTo(expected/before.targetValue*100,7)
  }
})
