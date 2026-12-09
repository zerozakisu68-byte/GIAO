import { describe, expect, test } from 'vitest'
import {
  createArtifactStatEvaluator, evaluateCharacterBuild as evaluate, evaluateFullDamageSheet,
  evaluateLiveTeamSnapshot, getGameNames, getLocalizedFormulaName, listCharacterFormulas,
} from '../index'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'

// Independent gameplay requirements, not generated from the implementation's
// listing interpretation. Each row is an attack created by the named unlock.
const attacks = [
  ['KamisatoAyaka','c2_cutting',2],['Razor','c6',6],['Amber','c1_secondAimed',1],['Venti','c1_aimed',1],
  ['Xiangling','c2',2],['Beidou','c4',4],['Klee','c4',4],['Fischl','c6_oz',6],['Bennett','c4',4],
  ['Noelle','c4',4],['Chongyun','c1',1],['Keqing','c1',1],['Yoimiya','c6_0',6],
  ['SangonomiyaKokomi','c1',1],['KujouSara','c2',2],['Yelan','c2',2],['Kirara','c4',4],
  ['KukiShinobu','markDmg',4],['KamisatoAyato','c6',6],['Collei','c6',6],['Dori','c2',2],
  ['Tighnari','c6_cluster',6],['Candace','c6',6],['Wanderer','c6_0',6],['Yaoyao','c6',6],
  ['Kaveh','c6',6],['Baizhu','c2',2],['Lyney','c6',6],['Neuvillette','c6',6],['Charlotte','c6Dmg',6],
  ['Chiori','c2_dollDmg',2],['Arlecchino','bloodfireDmg',2],['Clorinde','c1',1],['Kachina','c6',6],
  ['Kinich','c6',6],['Citlali','c4',4],['Escoffier','c6',6],['Ifa','c6',6],['Skirk','c1',1],['Ineffa','c2',2],
] as const
function request(key: CharacterKey, name: string, constellation = 0): Parameters<typeof evaluate>[0] {
  const weapon = ({ sword:'FavoniusSword', claymore:'FavoniusGreatsword', catalyst:'FavoniusCodex', polearm:'FavoniusLance', bow:'FavoniusWarbow' } as Record<string, WeaponKey>)[getGameNames().characters[key]!.weaponType]!
  return {
    character:{key,level:90,ascension:6,constellation,talent:{auto:9,skill:9,burst:9}},
    weapon:{key:weapon,level:90,ascension:6,refinement:1,location:'',lock:false},
    artifacts:[],targetTag:listCharacterFormulas(key).find(f=>f.name===name&&f.dim==='dmg')!.tag,critMode:'nonCrit',
  }
}
const score = (r: Parameters<typeof evaluate>[0]) => evaluate(r).targetValue

describe('independent extra attacks require their unlock', () => {
  test.each(attacks)('%s %s requires C%i', (key, name, minimum) => {
    const r=request(key,name,minimum-1)
    expect(score(r)).toBe(0)
    expect(score({...r,character:{...r.character,constellation:0}})).toBe(0)
    expect(createArtifactStatEvaluator(r).score([])).toBe(0)
    const on={...r,character:{...r.character,constellation:minimum}}
    expect(score(on)).toBeGreaterThan(0)
    expect(createArtifactStatEvaluator(on).score([])).toBeCloseTo(score(on),8)
  })
  test.each([
    ['Fischl','a4',4],['Chongyun','a4',4],['Mona','a1',1],['Yanfei','a4',4],['Eula','a1_shattered',1],
    ['Collei','a1_sprout',1],['Wanderer','passive2',4],['Emilie','a1',1],['TravelerAnemo','a1',1],
  ] as const)('%s %s requires ascension %i', (key,name,minimum) => {
    const r=request(key,name)
    r.character={...r.character,level:minimum===1?20:60,ascension:(minimum-1) as 0|3,talent:{auto:1,skill:1,burst:1}}
    expect(score(r)).toBe(0)
    expect(createArtifactStatEvaluator(r).score([])).toBe(0)
    expect(score({...r,character:{...r.character,ascension:minimum}})).toBeGreaterThan(0)
  })
  test('nested constellation and ascension gates both apply even when Buffs are selected', () => {
    const r=request('Skirk','c1',1)
    expect(score({...r,character:{...r.character,level:20,ascension:0,talent:{auto:1,skill:1,burst:1}}})).toBe(0)
    const y=request('Yoimiya','c6_0')
    expect(score({...y,conditionals:[{src:'0',sheet:'Yoimiya',name:'skill',value:'skill'}]})).toBe(0)
  })
})

describe('existing attack upgrades retain their base below unlock', () => {
  test.each([
    ['Mualani','c1','skill_surgingDmg',1],['Diluc','c4_second','skill_second',4],
    ['Diluc','c4_third','skill_third',4],['Amber','c2','skill',2],
    ['Varka','c1_fourWind1','skill_fourWind1',1],['Varka','c1_azure2','skill_azure2',1],
  ] as const)('%s %s falls back to %s before C%i', (key,variant,base,min) => {
    const r=request(key,variant,min-1), original=request(key,base,min-1)
    expect(score(r)).toBeGreaterThan(0)
    expect(score(r)).toBeCloseTo(score(original),8)
    expect(createArtifactStatEvaluator(r).score([])).toBeCloseTo(score(original),8)
    expect(score(request(key,variant,min))).toBeGreaterThan(score(request(key,base,min)))
  })
  test.each([['Klee','a1_charged'],['Wriothesley','charged_rebuke']] as const)('%s enhanced charged attack preserves base below A1', (key,name) => {
    const r=request(key,name), original=request(key,'charged')
    for (const q of [r,original]) q.character={...q.character,level:20,ascension:0,talent:{auto:1,skill:1,burst:1}}
    expect(score(r)).toBeGreaterThan(0)
    expect(score(r)).toBeCloseTo(score(original),8)
  })
  test('reverse visibility is not misread as a minimum C2 gate', () => {
    expect(score(request('YaeMiko','skill_1',0))).toBeGreaterThan(0)
    expect(score(request('YaeMiko','skill_4',0))).toBe(0)
    expect(score(request('YaeMiko','skill_4',2))).toBeGreaterThan(0)
  })
})

test.each(['Yoimiya','Wanderer','KamisatoAyaka','Beidou','Yelan','Charlotte'] as const)('%s full/live/sheet/compiled agree at the unlock boundary', key => {
  const [,name,minimum]=attacks.find(x=>x[0]===key)!
  for (const c of [0,minimum]) {
    const r=request(key,name,c), expected=score(r)
    expect(evaluateLiveTeamSnapshot(r).targetValue).toBeCloseTo(expected,8)
    const full=evaluateFullDamageSheet(r)
    expect(full.targetValue).toBeCloseTo(expected,8)
    const row=full.formulas.find(f=>f.name===name&&f.dim==='dmg')
    if (expected===0) expect(row?.value??0).toBe(0)
    else { expect(row).toBeDefined(); expect(row!.value).toBeCloseTo(expected,8) }
  }
})

test('Multi-Opt ignores locked follow-ups and preserves base frames', () => {
  const r=request('Yoimiya','normal_0_pyro'), extra=request('Yoimiya','c6_0')
  const mixed={...r,frames:[{id:'base',label:'E normal',tag:r.targetTag,multiplier:3},{id:'extra',label:'C6 arrow',tag:extra.targetTag,multiplier:2}]}
  const expected=score(r)*3
  expect(score(mixed)).toBeCloseTo(expected,8)
  expect(evaluateLiveTeamSnapshot(mixed).frameBreakdown.find(f=>f.id==='extra')!.totalHit).toBe(0)
  expect(createArtifactStatEvaluator(mixed).score([])).toBeCloseTo(expected,8)
  expect(evaluateFullDamageSheet(mixed).targetValue).toBeCloseTo(expected,8)
})

test('Mualani C6 makes every full-stack bite equal to the first, without double counting C1', () => {
  const first=request('Mualani','c1',6), full=request('Mualani','skill_surgingDmg',6)
  const normal5=request('Mualani','skill_surgingDmg',5), first5=request('Mualani','c1',5)
  expect(score(full)-score(normal5)).toBeCloseTo(score(first5)-score(normal5),8)
  expect(score(first)).toBeCloseTo(score(full),8)
  expect(score(first)).toBeCloseTo(score(first5),8)
  for (const r of [first,full]) expect(createArtifactStatEvaluator(r).score([])).toBeCloseTo(score(r),8)
  const rotation=(c:number)=>({...request('Mualani','c1',c),frames:[
    {id:'first',label:'first bite',tag:first.targetTag,multiplier:1},
    {id:'other',label:'three full-stack bites',tag:full.targetTag,multiplier:3},
  ]})
  expect(score(rotation(5))).toBeCloseTo(score(first5)+3*score(normal5),8)
  expect(score(rotation(6))).toBeCloseTo(4*score(first),8)
  expect(score(rotation(6))-score(rotation(5))).toBeCloseTo(3*(score(first5)-score(normal5)),8)
  expect(createArtifactStatEvaluator(rotation(6)).score([])).toBeCloseTo(score(rotation(6)),8)
  expect(evaluateFullDamageSheet(rotation(6)).targetValue).toBeCloseTo(score(rotation(6)),8)
  expect(evaluateLiveTeamSnapshot(rotation(6)).targetValue).toBeCloseTo(score(rotation(6)),8)
  expect(score(request('Mualani','c1',1))).toBeCloseTo(score(request('Mualani','c1',2)),8)
  expect(score(request('Mualani','skill_surgingDmg',3))).toBeCloseTo(score(normal5),8)
  for (const critMode of ['avg','crit','nonCrit'] as const) {
    const r={...full,critMode,reaction:'vaporize' as const,customBuffs:{hp_:20}}
    expect(score(r)).toBeCloseTo(score({...r,targetTag:first.targetTag}),8)
    expect(createArtifactStatEvaluator(r).score([])).toBeCloseTo(score(r),8)
  }
})

test('project names show the origin of previously ambiguous damage entries in both languages', () => {
  for (const [key,name,min] of attacks.filter(r=>/^c\d/.test(r[1]))) {
    expect(getLocalizedFormulaName(key,name,'chs')).toMatch(new RegExp(`${min}层|${min}命|${['零','一','二','三','四','五','六'][min]}命`))
    expect(getLocalizedFormulaName(key,name,'en')).toMatch(new RegExp(`C${min}\\b|Constellation.*${min}`, 'i'))
  }
  expect(getLocalizedFormulaName('Yoimiya','c6_0','chs')).toContain('追加箭')
  expect(getLocalizedFormulaName('Wanderer','c6_0','chs')).toContain('追加攻击')
  expect(getLocalizedFormulaName('Charlotte','c6Dmg','chs')).toContain('6命')
  expect(getLocalizedFormulaName('KukiShinobu','markDmg','chs')).toContain('4命')
})
