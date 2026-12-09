import { createRequire } from 'node:module'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { compareMainStats, compareWeapons, createArtifactComparisonEvaluator, createArtifactStatEvaluator,
  evaluateCharacterBuild, getSheetLocalizedConditionals, listCharacterFormulas, registerBetaPack,
  replaceMainStatAndResolveConflict, type LiveTeamSnapshotRequest, type CharacterKey, type WeaponKey, type ICachedArtifact } from '../index'
import fixture from './fixtures/durin-go-dark-pyro-cup.json'

beforeAll(() => {
  const mod = createRequire(import.meta.url)('../../../../beta/pack.cjs')
  registerBetaPack(mod?.default?.default ?? mod?.default ?? mod)
})
afterAll(() => registerBetaPack(null))

function request(key: CharacterKey | 'Danica' | 'Anastasya', weapon: WeaponKey): LiveTeamSnapshotRequest {
  const target = listCharacterFormulas(key as CharacterKey).find(f => f.dim === 'dmg' && ['skill','burst','charged'].includes(f.group))!
  return { character: {key:key as CharacterKey,level:90,ascension:6,constellation:6,talent:{auto:9,skill:9,burst:9}},
    weapon: {key:weapon,level:90,ascension:6,refinement:1,location:'',lock:false},
    artifacts: structuredClone(fixture.artifacts) as unknown as ICachedArtifact[], targetTag: target.tag,
    conditionals: [key,weapon].flatMap(sheet => getSheetLocalizedConditionals(sheet).map(d => ({src:'0' as const,sheet,name:d.name,
      value:d.type==='list'?(d.list?.find(v=>!['0','none',''].includes(v))??0):d.type==='num'?(d.max??1):1}))),
    reaction:'vaporize',critMode:'avg' }
}

for (const [key, weapon] of [
  ['HuTao','StaffOfHoma'],['Cyno','StaffOfTheScarletSands'],['Alhaitham','KeyOfKhajNisut'],
  ['Neuvillette','FavoniusCodex'],['Noelle','RedhornStonethresher'],['RaidenShogun','EngulfingLightning'],
  ['Sandrone','FavoniusGreatsword'],['Durin','FavoniusSword'],
] as const) test(`${key}: compiled comparison preserves conversions, both signed final crit inputs, overflow and weighted frames`, () => {
  const req = request(key,weapon)
  for(const framed of [false,true]) {
    const r = framed ? {...req,frames:[{id:'one',tag:req.targetTag,multiplier:2,reaction:'melt' as const},{id:'two',tag:req.targetTag,multiplier:1,reaction:'none' as const}]} : req
    const fast = createArtifactComparisonEvaluator(r)
    expect([...fast.dependencies].sort()).toEqual([...createArtifactStatEvaluator(r).dependencies].sort())
    for (const main of ['atk_','hp_','eleMas'] as const) for(const adjustment of [{critRate_:.31,critDMG_:-.62},{critRate_:-.2,critDMG_:.4}]) {
      const artifacts = r.artifacts.map(a => replaceMainStatAndResolveConflict(a,a.slotKey==='sands'?main:a.mainStatKey))
      const actual=fast.score(artifacts,adjustment),expected=evaluateCharacterBuild({...r,artifacts,finalCritAdjustment:adjustment})
      expect(actual.targetValue).toBeCloseTo(expected.targetValue,6)
      expect(actual.critRate).toBeCloseTo(expected.stats.uncappedCritRate_!,9)
      expect(actual.critDMG).toBeCloseTo(expected.stats.critDMG_,9)
      expect(actual.energyRecharge).toBeCloseTo(expected.stats.enerRech_,9)
    }
  }
})

for (const [key,weapon] of [['HuTao','StaffOfHoma'],['Cyno','StaffOfTheScarletSands'],['Alhaitham','KeyOfKhajNisut']] as const)
test(`${key}: weapon comparison keeps the reference search points, winners, panels and ranking`, () => {
  const r=request(key,weapon),req={...r,candidates:[{id:'r5',weapon:{...r.weapon,refinement:5 as const},conditionals:r.conditionals}],minimumER:120}
  const before=JSON.stringify(req),start=performance.now(),reference=compareWeapons(req,undefined,{reference:true}),referenceMs=performance.now()-start
  const fastStart=performance.now(),fast=compareWeapons(req),fastMs=performance.now()-fastStart
  expect(fast).toEqual(reference)
  expect(JSON.stringify(req)).toBe(before)
  console.log('WEAPON_PARITY_BENCH', {key,referenceMs:Math.round(referenceMs),fastMs:Math.round(fastMs)})
},60000)

test('Danica weighted targets preserve full-graph weapon and main-stat results when fast evaluation is unsupported',()=>{
  const r=request('Danica','FavoniusGreatsword')
  r.conditionals=[{src:'0',sheet:'Danica',name:'qEnhanced',value:1}]
  r.frames=[{id:'one',tag:r.targetTag,multiplier:2,reaction:'vaporize'},{id:'two',tag:r.targetTag,multiplier:1,reaction:'none'}]
  const weapons={...r,candidates:[{id:'r5',weapon:{...r.weapon,refinement:5 as const}}]}
  expect(compareWeapons(weapons)).toEqual(compareWeapons(weapons,undefined,{reference:true}))
  const actual=compareMainStats(r),reference=compareMainStats(r,{reference:true})
  expect(actual.rows).toEqual(reference.rows)
  expect(actual.rows.every(row=>Number.isFinite(row.value))).toBe(true)
},60000)

test('Beta weapon comparisons use actual scoped crit nodes and never request a missing native element listing',()=>{
  const r=request('Danica','FavoniusGreatsword')
  r.targetTag=listCharacterFormulas('Danica' as CharacterKey).find(f=>f.name==='skill_dmg')!.tag
  r.teammates=[{character:{key:'KujouSara',level:90,ascension:6,constellation:6,talent:{auto:9,skill:9,burst:9}},
    weapon:{key:'FavoniusWarbow',level:90,ascension:6,refinement:1,location:'',lock:false}}]
  r.conditionals=[{src:'1',sheet:'KujouSara',name:'c6',value:'c6'},{src:'1',sheet:'KujouSara',name:'TenguJuuraiAmbush',value:'TenguJuuraiAmbush'}]
  const full=evaluateCharacterBuild(r),actual=compareWeapons({...r,candidates:[]})
  expect(actual.baseline.rawCD).toBeCloseTo(full.stats.critDMG_+.6,8)
  const cryo=request('Anastasya','FavoniusWarbow')
  expect(compareWeapons({...cryo,candidates:[]}).baseline.rawValue).toBeCloseTo(evaluateCharacterBuild(cryo).targetValue,6)
},60000)

for (const [key,weapon] of [['HuTao','StaffOfHoma'],['Alhaitham','KeyOfKhajNisut']] as const)
test(`${key}: every displayed main-stat combination matches the full-evaluation reference`, () => {
  const req=request(key,weapon),before=JSON.stringify(req),start=performance.now(),reference=compareMainStats(req,{reference:true}),referenceMs=performance.now()-start
  const fastStart=performance.now(),fast=compareMainStats(req),fastMs=performance.now()-fastStart
  expect(fast.total).toBe(reference.total)
  expect(fast.rows).toEqual(reference.rows)
  expect(fast.balancedBaseline).toEqual(reference.balancedBaseline)
  expect(fast.evaluations).toBeLessThan(reference.evaluations)
  expect(JSON.stringify(req)).toBe(before)
  console.log('MAIN_PARITY_BENCH', {key,referenceMs:Math.round(referenceMs),fastMs:Math.round(fastMs),combinations:fast.total})
},60000)
