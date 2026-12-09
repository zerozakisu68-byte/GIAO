import { expect, test } from 'vitest'
import type { CharacterKey, CondCatalogMap, EvaluatedStats, InvestmentRequest, InvestmentRow } from '@giao/go-bridge'
import { explainInvestmentGain as explain, snapshotInvestmentRequest } from '../utils/investmentExplanation'

const request = (key: CharacterKey = 'HuTao'): InvestmentRequest => ({
  mode:'quick',budget:4,members:[{enabled:true,maxConstellation:6,selectedConstellations:[1]}],
  live:{character:{key:key as 'HuTao',level:90,ascension:6,constellation:0,talent:{auto:9,skill:9,burst:9}},weapon:{key:'StaffOfHoma',level:90,ascension:6,refinement:1,location:'',lock:false},artifacts:[],targetTag:{et:'own',sheet:key,name:'charged',qt:'formula',q:'dmg',move:'charged'}},
  optimization:{character:{key:'HuTao',level:90,ascension:6,constellation:0,talent:{auto:9,skill:9,burst:9}},weapon:{id:'w',key:'StaffOfHoma',level:90,ascension:6,refinement:1,location:'',lock:false},allArtifacts:[],targetTag:{et:'own',sheet:key,name:'charged',qt:'formula',q:'dmg'},statFilters:[{tag:{qt:'final',q:'enerRech_'},value:.6,isMax:false}]},
})
const row=(c:number,value:number|null=100):InvestmentRow=>({id:`c${c}`,constellations:[c],weapons:[false],cost:c,value})
test('submitted snapshot isolates nested triggers, frames, filters and teammate data',()=>{
  const r=request();r.live.conditionals=[{src:'0',sheet:'HuTao',name:'GuideToAfterlifeVoyage',value:1}]
  r.live.frames=[{id:'one',tag:{...r.live.targetTag},multiplier:1}]
  const frozen=snapshotInvestmentRequest(r)
  r.live.conditionals[0]!.value=0;r.live.frames[0]!.multiplier=2;r.optimization.statFilters![0]!.value=1
  expect(frozen.live.conditionals![0]!.value).toBe(1);expect(frozen.live.frames![0]!.multiplier).toBe(1);expect(frozen.optimization.statFilters![0]!.value).toBe(.6)
})
test('Hu Tao C1 explains stamina, not damage, including fixed multi-action requests',()=>{
  const r=request();expect(explain(r,row(0),row(1),0,null,'chs')?.kind).toBe('fixed-count')
  r.live.frames=[{id:'charged',tag:r.live.targetTag,multiplier:8}]
  expect(explain(r,row(0),row(1),0,null,'en')?.body).toContain('number of actions')
})
test('C2 other-project explanation is limited to the main character charged-only target',()=>{
  const r=request();expect(explain(r,row(0),row(2),0,null,'chs')?.kind).toBe('other-project')
  r.live.targetTag={...r.live.targetTag,name:'burst',move:'burst'}
  expect(explain(r,row(0),row(2),0,null,'chs')?.kind).toBe('unknown')
})
test('tiny positive/negative changes are labelled as rounding, not unchanged damage',()=>{
  for(const v of [100.001,99.999]) {
    const result=explain(request(),row(0),row(1,v),0,null,'chs')!
    expect(result.kind).toBe('rounded');expect(result.body).toContain('0.001000')
  }
  expect(explain(request(),row(0),row(1,101),0,null,'chs')).toBeNull()
})
test('invalid, zero baseline, unavailable and non-upgrade cells have no info button data',()=>{
  for(const base of [row(0,0),row(0,null),row(0,NaN)])expect(explain(request(),base,row(1),0,null,'chs')).toBeNull()
  expect(explain(request(),row(0),row(1,null),0,null,'chs')).toBeNull()
  expect(explain(request(),row(1),row(1),0,null,'chs')).toBeNull()
})
test('missing new triggers are factual checks and never labelled as proof of the cause',()=>{
  const catalog={HuTao:{ButterflysEmbrace:{name:'ButterflysEmbrace',sheet:'HuTao',kind:'char',type:'bool',minConstellation:6,label:{chs:'蝶引来生',en:'Butterfly’s Embrace'},section:'constellation6',sectionTitle:{chs:'六命',en:'C6'},teamBuff:false}}} as CondCatalogMap
  const r=request();const a=explain(r,row(0),row(6),0,catalog,'chs')!
  expect(a.kind).toBe('trigger');expect(a.checks).toEqual(['C6 · 蝶引来生'])
  r.live.conditionals=[{src:'0',sheet:'HuTao',name:'ButterflysEmbrace',value:1}]
  expect(explain(r,row(0),row(6),0,catalog,'chs')?.kind).toBe('unknown')
})
test('Hu Tao C6 CR is excluded by explicit CRIT/non-CRIT modes; cap requires baseline at 100%',()=>{
  const r=request();r.live.conditionals=[{src:'0',sheet:'HuTao',name:'ButterflysEmbrace',value:1}]
  r.live.critMode='crit';expect(explain(r,row(5),row(6),0,null,'chs')?.kind).toBe('crit-mode')
  r.live.critMode='avg';const b={...row(5),stats:{critRate_:1,uncappedCritRate_:1.1} as EvaluatedStats}
  expect(explain(r,b,row(6),0,null,'chs')?.kind).toBe('cap')
  b.stats.uncappedCritRate_=.99;b.stats.critRate_=.99;expect(explain(r,b,row(6),0,null,'chs')?.kind).toBe('unknown')
})
test('unverified zero benefits stay neutral; no hidden damage evaluation is needed',()=>{
  expect(explain(request('Diluc'),row(0),row(1),0,null,'chs')?.kind).toBe('unknown')
  for(const key of ['Yelan','KaedeharaKazuha'] as const)expect(explain(request(key),row(0),row(1),0,null,'chs')?.kind).toBe('fixed-count')
})
