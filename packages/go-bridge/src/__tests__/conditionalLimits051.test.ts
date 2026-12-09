import { expect, test } from 'vitest'
import { clampConditionalValue, conditionalMaximum, limitConditionalDef, normalizeConditionalInputs, getCondCatalog, evaluateCharacterBuild, listCharacterFormulas, investmentContext, type InvestmentRequest } from '../index'

const cases = [
  ['Alyosha','skillPrecision',0,1,6,2], ['Yanfei','p1Seals',0,3,6,4],
  ['KamisatoAyato','skillStacks',0,4,2,5],
  ['Nefer','burstVeilsAbsorbed',0,3,2,5], ['Nefer','a1VeilStacks',0,3,2,5],
  ['Mitya','skillDetonation',0,4,1,5], ['Mitya','a1Beacons',0,4,1,5],
  ['Odette','a1TeamSplendor',0,4,1,6], ['Furina','burstFanfare',0,300,1,400],
  ['Ifa','a1Essentials',0,150,2,200], ['Linnea','c1LumiStacks',1,5,6,10],
  ['Lohen','willConsumed',0,100,1,300], ['Mika','a1DetectorStacks',0,4,6,5],
  ['Skirk','burstSerpentOver',0,12,2,22], ['Valeriy','a4Momentum',0,100,4,130],
] as const
for (const [key,name,low,lowMax,high,highMax] of cases) test(`${key} numeric/list bounds follow the evaluated constellation without altering high-constellation drafts`, () => {
  const owner={key,ascension:6,constellation:low}
  expect(conditionalMaximum(key,name,owner)).toBe(lowMax)
  expect(conditionalMaximum(key,name,{...owner,constellation:high})).toBe(highMax)
  expect(clampConditionalValue(key,name,highMax,owner)).toBe(lowMax)
  expect(clampConditionalValue(key,name,String(highMax),owner)).toBe(String(lowMax))
  const def=getCondCatalog()[key]![name]!
  const limited=limitConditionalDef(def,owner)
  expect(limited.max).toBe(lowMax)
  if (def.type==='list') expect(limited.list!.every(v=>Number(v)<=lowMax)).toBe(true)
  const draft=[{src:'0',sheet:key,name,value:highMax}]
  expect(normalizeConditionalInputs(draft,[owner])[0]!.value).toBe(lowMax)
  expect(draft[0]!.value).toBe(highMax)
})

test('Mika ascension and constellation combine, while locked passives and global conditions remain separate', () => {
  const key='Mika',name='a1DetectorStacks'
  expect(conditionalMaximum(key,name,{key,ascension:3,constellation:0})).toBe(3)
  expect(conditionalMaximum(key,name,{key,ascension:3,constellation:6})).toBe(4)
  expect(conditionalMaximum(key,name,{key,ascension:0,constellation:6})).toBe(0)
  expect(normalizeConditionalInputs([{src:'all',sheet:'reaction',name:'polestarStacks',value:12}],[{key,ascension:6,constellation:0}])[0]!.value).toBe(12)
})

test('Odette C0 overshoot evaluates as four layers rather than losing the entire team bonus, and investment rows clamp independently', () => {
  const character={key:'Sandrone' as const,level:90,ascension:6 as const,constellation:0,talent:{auto:10,skill:10,burst:10}}
  const weapon={key:'FavoniusGreatsword' as const,level:90,ascension:6 as const,refinement:1 as const,location:'' as const,lock:false}
  const live={character,weapon,artifacts:[],targetTag:listCharacterFormulas('Sandrone').find(f=>f.name==='charged_beamStellarDmg')!.tag,teammates:[{character:{...character,key:'Odette' as const},weapon:{...weapon,key:'FavoniusSword' as const}}],conditionals:[{src:'0' as const,sheet:'Sandrone',name:'a0StellarRadianceSc',value:'on'},{src:'1' as const,sheet:'Odette',name:'a1TeamSplendor',value:6}]}
  const four={...live,conditionals:live.conditionals.map(c=>c.name==='a1TeamSplendor'?{...c,value:4}:c)}
  expect(evaluateCharacterBuild(live).targetValue).toBeCloseTo(evaluateCharacterBuild(four).targetValue,8)
  const req:InvestmentRequest={live,optimization:{...live,weapon:{...weapon,id:'w'},allArtifacts:[]},mode:'constellations',budget:4,members:[]}
  const c0=investmentContext(req,{id:'c0',constellations:[0,0],weapons:[false,false],cost:0})
  const c1=investmentContext(req,{id:'c1',constellations:[0,1],weapons:[false,false],cost:1})
  expect(c0.conditionals!.find(c=>c.sheet==='Odette')!.value).toBe(4)
  expect(c1.conditionals!.find(c=>c.sheet==='Odette')!.value).toBe(6)
  expect(evaluateCharacterBuild(c1).targetValue).toBeGreaterThan(evaluateCharacterBuild(c0).targetValue)
  expect(req.live.conditionals!.find(c=>c.sheet==='Odette')!.value).toBe(6)
})
