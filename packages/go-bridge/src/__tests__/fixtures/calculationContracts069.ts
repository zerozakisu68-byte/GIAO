/** Independent semantic contracts. Expected relations below come from skill
 * rules, not from either implementation's damage output. No engine imports. */
import assert from 'node:assert/strict'
import type { LiveTeamSnapshotRequest, LiveTeamSnapshotResponse } from '../../engine/OptimizerAdapter'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'

const character = (key: CharacterKey, constellation = 0) => ({ key, level: 90, ascension: 6 as const, constellation, talent: { auto: 9, skill: 9, burst: 9 } })
const weapon = (key: WeaponKey, refinement: 1 | 5 = 1) => ({ key, level: 90, ascension: 6 as const, refinement, location: '' as const, lock: false })
const mate = (key: CharacterKey, w: WeaponKey, c = 0, r: 1 | 5 = 1) => ({ character: character(key,c), weapon: weapon(w,r) })
const cond = (src: '0'|'1'|'2', sheet: string, name: string) => ({ src, sheet, name, value: 1 })
const request = (key: CharacterKey, w: WeaponKey, name: string, c = 0, move = 'skill', ele?: string): LiveTeamSnapshotRequest => ({
  character: character(key,c), weapon: weapon(w), artifacts: [], critMode: 'nonCrit',
  targetTag: { et: 'own', qt: 'formula', q: 'dmg', sheet: key, name, move, ...(ele ? {ele} : {}) } as LiveTeamSnapshotRequest['targetTag'],
})
export const calculationContracts069: Array<{id: string; request: LiveTeamSnapshotRequest}> = []
const add = (id: string, r: LiveTeamSnapshotRequest) => calculationContracts069.push({id,request:r})

for (const [variant, name, bonus] of [
  ['sc','skill_codaStellarconductDmg','stellarConduct_specialDmg_'],
  ['ss','skill_codaStellarswirlDmg','stellarSwirl_specialDmg_'],
] as const) {
  const r={...request('Odette','FavoniusSword',name,6),conditionals:[cond('0','Odette','a1TeamSplendor')]}
  add(`odette-${variant}`,r);add(`odette-${variant}-plus`,{...r,customBuffs:{[bonus]:100}})
}
for(const activeMember of ['0','1','2'] as const) add(`linnea-active-${activeMember}`,{
  ...request('Linnea','FavoniusWarbow','skill_hammerDmg'),activeMember,
  teammates:[mate('Zibai','FavoniusSword'),mate('Bennett','FavoniusSword')],
})
for(const [variant,name] of [['sc','charged_beamStellarDmg'],['ss','charged_beamSsDmg']] as const) {
  const r={...request('Sandrone','FavoniusCodex',name,0,'charged','cryo'),teammates:[{...mate('Qiqi','FavoniusSword',6),statOverrides:{atk:1000}}],conditionals:[cond('1','Qiqi','lockRevelation')]}
  add(`qiqi-${variant}-off`,r);add(`qiqi-${variant}-on`,{...r,conditionals:[...r.conditionals,cond('1','Qiqi','QiqiC6')]})
}
const klee={...request('Klee','FavoniusCodex','c4',4,'burst','pyro'),teammates:[mate('Barbara','FavoniusCodex')]}
add('klee-off',klee);add('klee-on',{...klee,conditionals:[cond('0','Klee','lockHomework')]});add('klee-back',{...klee,activeMember:'1',conditionals:[cond('0','Klee','lockHomework')]})
for(const activeMember of ['0','1','2'] as const) {
 const r={...request('Fischl','FavoniusWarbow','normal_0',0,'normal'),activeMember,teammates:[mate('KaedeharaKazuha','FavoniusSword'),mate('Chongyun','ForestRegalia')]}
 add(`leaf-${activeMember}-off`,r);add(`leaf-${activeMember}-on`,{...r,conditionals:[cond('2','ForestRegalia','passive')]})
}
const elegy={...request('Diluc','FavoniusGreatsword','skill_first',0,'skill','pyro'),teammates:[mate('Amber','ElegyForTheEnd'),mate('Diona','ElegyForTheEnd',0,5)]}
add('elegy-off',elegy);add('elegy-high',{...elegy,conditionals:[cond('2','ElegyForTheEnd','ThePartingRefrain')]});add('elegy-both',{...elegy,conditionals:[cond('1','ElegyForTheEnd','ThePartingRefrain'),cond('2','ElegyForTheEnd','ThePartingRefrain')]})
const freedom={...request('Diluc','FavoniusGreatsword','normal_0',0,'normal'),teammates:[mate('Bennett','FreedomSworn'),mate('Kaeya','FreedomSworn')]}
add('freedom-off',freedom);add('freedom-one',{...freedom,conditionals:[cond('1','FreedomSworn','MillennialMovement')]});add('freedom-both',{...freedom,conditionals:[cond('1','FreedomSworn','MillennialMovement'),cond('2','FreedomSworn','MillennialMovement')]})
const hutao={...request('HuTao','FavoniusLance','charged',0,'charged'),conditionals:[cond('0','HuTao','GuideToAfterlifeVoyage')]}
add('hutao-c0',hutao);add('hutao-c1',{...hutao,character:character('HuTao',1)})
for(const [name,move] of [['normal_0','normal'],['skill_enhanced_0','normal'],['charged','charged']] as const) for(const c of [1,2]) add(`wrio-${name}-c${c}`,{
 ...request('Wriothesley','FavoniusCodex',name,c,move,'cryo'),conditionals:[cond('0','Wriothesley','lockRevelation'),{src:'0',sheet:'Wriothesley',name:'a4EdictStacks',value:5}],
})

for (const [key,w,name,c,move,ele] of [
 ['Yoimiya','FavoniusWarbow','c6_0',6,'normal','pyro'],
 ['Beidou','FavoniusGreatsword','c4',4,'elemental','electro'],
 ['Charlotte','FavoniusCodex','c6Dmg',6,'burst','cryo'],
] as const) {
 add(`unlock-${key}-off`,request(key,w,name,0,move,ele))
 add(`unlock-${key}-on`,request(key,w,name,c,move,ele))
}
add('mualani-first-base',request('Mualani','FavoniusCodex','skill_surgingDmg',0,'normal','hydro'))
add('mualani-first-c0',request('Mualani','FavoniusCodex','c1',0,'normal','hydro'))
add('mualani-first-c1',request('Mualani','FavoniusCodex','c1',1,'normal','hydro'))
add('mualani-first-c5',request('Mualani','FavoniusCodex','c1',5,'normal','hydro'))
add('mualani-normal-c5',request('Mualani','FavoniusCodex','skill_surgingDmg',5,'normal','hydro'))
add('mualani-first-c6',request('Mualani','FavoniusCodex','c1',6,'normal','hydro'))
add('mualani-normal-c6',request('Mualani','FavoniusCodex','skill_surgingDmg',6,'normal','hydro'))
add('amber-manual-base',request('Amber','FavoniusWarbow','skill',0,'skill','pyro'))
add('amber-manual-c0',request('Amber','FavoniusWarbow','c2',0,'skill','pyro'))
add('amber-manual-c2',request('Amber','FavoniusWarbow','c2',2,'skill','pyro'))
for(const [id,c,time] of [['c3-off',3,0],['c3-zero',3,'zero'],['c3-ten',3,'10'],['c4-off',4,0],['c4-zero',4,'zero'],['c4-late',4,'19']] as const) add(`mavuika-${id}`,{
 ...request('Mavuika','FavoniusGreatsword','skill_chargedCyclicDmg',c,'charged','pyro'),conditionals:[{src:'0',sheet:'Mavuika',name:'burstSpirit',value:'200'},{src:'0',sheet:'Mavuika',name:'a4TimeSinceBurst',value:time}],
})
for(const ele of ['pyro','hydro','electro','cryo'] as const)for(const on of [false,true])add(`mona-swirl-${ele}-${on}`,{
 ...request('KaedeharaKazuha','FavoniusSword','skill_press'),
 targetTag:{et:'own',sheet:'static',qt:'formula',q:'swirl',trans:'swirl',ele,name:`swirl_${ele}`} as LiveTeamSnapshotRequest['targetTag'],
 teammates:[mate('Mona','FavoniusCodex',1)],conditionals:on?[cond('1','Mona','ProphecyOfSubmersion')]:[],
})
for(const [key,w,name,dim,min] of [['Beidou','FavoniusGreatsword','c1_shield','shield',1],['Charlotte','FavoniusCodex','c6Heal','heal',6],['Diona','FavoniusWarbow','c2_pressShield','shield',2]] as const)for(const c of [0,min])add(`support-unlock-${key}-${c}`,{
 ...request(key,w,name,c),targetTag:{et:'own',sheet:key,qt:'formula',q:dim,name} as LiveTeamSnapshotRequest['targetTag'],
})
for(const [id,v] of [['off',0],['zero','zero']] as const)add(`skirk-rifts-${id}`,{
 ...request('Skirk','FavoniusSword','skill_0',0,'normal','cryo'),conditionals:[{src:'0',sheet:'Skirk',name:'burstVoidAbsorb',value:v}],
})

export function verifyCalculationContracts069(results: Record<string, LiveTeamSnapshotResponse>): number {
  let checks=0
  const near=(actual:number,expected:number,rule:string)=>{checks++;assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<=Math.max(1e-7,Math.abs(expected)*1e-8),`${rule}: expected ${expected}, got ${actual}`)}
  const value=(id:string)=>{assert.ok(results[id],`Missing contract result: ${id}`);return results[id]!.targetValue}
  for(const entry of calculationContracts069) {assert.ok(results[entry.id],`Missing contract: ${entry.id}`);assert.ok(Number.isFinite(value(entry.id)),`Nonfinite target: ${entry.id}`)}
  // C6: +25% shared elevation and +20% self elevation. Adding another +100%
  // must multiply damage by 2.45/1.45; all talent/ATK/EM terms cancel.
  for(const variant of ['sc','ss']) near(value(`odette-${variant}-plus`)/value(`odette-${variant}`),2.45/1.45,`Odette ${variant}: 25% + 20% elevation`)
  // No DEF-changing effects in these fixtures: premod DEF == panel DEF.
  for(const active of ['0','1','2']) {
    const r=results[`linnea-active-${active}`]!,amount=r.stats.def*.05
    near(r.stats.eleMas,active==='1'?0:amount,`Linnea self route, active ${active}`)
    near(r.teammateStats[0]!.eleMas,active==='1'?amount:0,`Linnea moon teammate route, active ${active}`)
    near(r.teammateStats[1]!.eleMas,0,`Linnea non-moon teammate excluded, active ${active}`)
  }
  // Qiqi C6: 600% of fixed 1000 ATK, flat direct term, 10% RES, no crit.
  for(const variant of ['sc','ss']) near(value(`qiqi-${variant}-on`)-value(`qiqi-${variant}-off`),1000*6*.9,`Qiqi C6 ${variant} flat addition`)
  // Klee has 28.8% ascension Pyro DMG; on-field C4 adds 100% in that bucket.
  near(value('klee-on')/value('klee-off'),2.288/1.288,'Klee C4 on-field additive 100%')
  near(value('klee-back'),value('klee-off'),'Klee C4 off-field gate')
  for(const active of ['0','1','2']) {
    const em=(r:LiveTeamSnapshotResponse)=>[r.stats.eleMas,...r.teammateStats.map(m=>m.eleMas)]
    const before=em(results[`leaf-${active}-off`]!),after=em(results[`leaf-${active}-on`]!)
    after.forEach((v,i)=>near(v-before[i]!,String(i)===active?60:0,`Forest Regalia R1 recipient ${i}, active ${active}`))
  }
  near(results['elegy-high']!.stats.eleMas-results['elegy-off']!.stats.eleMas,200,'Elegy R5 +200 EM')
  near(value('elegy-both'),value('elegy-high'),'Elegy strongest active copy only')
  const normalFactor=(value('freedom-one')/value('freedom-off'))/(results['freedom-one']!.stats.atk/results['freedom-off']!.stats.atk)
  near(normalFactor,1.16,'Freedom R1 +16% normal damage')
  near(value('freedom-both'),value('freedom-one'),'Freedom duplicate buff does not stack')
  near(value('hutao-c1'),value('hutao-c0'),'Hu Tao C1 stamina does not change hit damage')
  for(const [name,multi] of [['normal_0',1],['skill_enhanced_0',1.25],['charged',1.3]] as const) near(value(`wrio-${name}-c2`)/value(`wrio-${name}-c1`),multi,`Wriothesley C2 scope: ${name}`)
  for (const key of ['Yoimiya','Beidou','Charlotte']) {
    near(value(`unlock-${key}-off`),0,`${key} locked attack must be zero`)
    checks++;assert.ok(value(`unlock-${key}-on`)>0,`${key} unlocked attack must deal damage`)
  }
  near(value('mualani-first-c0'),value('mualani-first-base'),'Mualani C0 first bite retains base damage')
  checks++;assert.ok(value('mualani-first-c1')>value('mualani-first-base'),'Mualani C1 first bite gains damage')
  near(value('mualani-normal-c6'),value('mualani-first-c6'),'Mualani C6 normal full-stack bite equals first bite')
  near(value('mualani-first-c6'),value('mualani-first-c5'),'Mualani C6 does not double first-bite bonus')
  checks++;assert.ok(value('mualani-normal-c6')>value('mualani-normal-c5'),'Mualani C6 upgrades subsequent bites')
  near(value('amber-manual-c0'),value('amber-manual-base'),'Amber C0 manual variant retains base damage')
  near(value('amber-manual-c2')/value('amber-manual-base'),3,'Amber C2 manual bonus unlocks only at C2')
  near(value('mavuika-c3-zero')/value('mavuika-c3-off'),1.4,'Mavuika zero seconds gives full 40% A4')
  near(value('mavuika-c3-ten')/value('mavuika-c3-off'),1.2,'Mavuika A4 decays before C4')
  near(value('mavuika-c4-zero')/value('mavuika-c4-off'),1.5,'Mavuika C4 zero seconds gives full 50%')
  near(value('mavuika-c4-late'),value('mavuika-c4-zero'),'Mavuika C4 prevents time decay')
  for(const ele of ['pyro','electro','cryo'])near(value(`mona-swirl-${ele}-true`),value(`mona-swirl-${ele}-false`),`Mona C1 excludes ${ele} Swirl`)
  const em=results['mona-swirl-hydro-false']!.stats.eleMas
  near((value('mona-swirl-hydro-true')/value('mona-swirl-hydro-false')-1)*(1+16*em/(em+2000)),.15,'Mona C1 Hydro Swirl reaction bucket')
  for(const [key,min] of [['Beidou',1],['Charlotte',6],['Diona',2]] as const){
    near(value(`support-unlock-${key}-0`),0,`${key} locked shield/heal is zero`)
    checks++;assert.ok(value(`support-unlock-${key}-${min}`)>0,`${key} unlocked shield/heal is positive`)
  }
  near(value('skirk-rifts-zero')/value('skirk-rifts-off'),1.075,'Skirk zero-rift Desolation has its base bonus')
  return checks
}
