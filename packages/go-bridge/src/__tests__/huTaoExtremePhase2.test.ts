import { expect,test } from 'vitest'
import { simulateExtremePanel,evaluateCharacterBuild,listCharacterFormulas,type ExtremePanelRequest,type ICachedArtifact } from '../index'
import fixture from './fixtures/durin-go-dark-pyro-cup.json'

test('reported Hu Tao Homa CW4 HP/EM Pyro CR/CD search completes with legal max-roll artifacts and the full-engine optimum',()=>{
  const live={character:{key:'HuTao' as const,level:90,ascension:6 as const,constellation:0,talent:{auto:10,skill:10,burst:10}},
    weapon:{key:'StaffOfHoma' as const,level:90,ascension:6 as const,refinement:1 as const,location:'' as const,lock:false},
    artifacts:fixture.artifacts.map(a=>({...a,setKey:'CrimsonWitchOfFlames'})) as unknown as ICachedArtifact[],
    targetTag:listCharacterFormulas('HuTao').find(f=>f.group==='charged'&&f.dim==='dmg')!.tag,reaction:'vaporize' as const,
    conditionals:[{src:'0' as const,sheet:'HuTao',name:'GuideToAfterlifeVoyage',value:1},{src:'0' as const,sheet:'HuTao',name:'SanguineRouge',value:1},
      {src:'0' as const,sheet:'StaffOfHoma',name:'RecklessCinnabar',value:1},{src:'0' as const,sheet:'CrimsonWitchOfFlames',name:'stack',value:1}]}
  const req:ExtremePanelRequest={live,setScope:'equipped',optimization:{...live,weapon:{...live.weapon,id:'homa'},allArtifacts:[],
    mainStatFilters:{sands:['hp_','eleMas'],goblet:['pyro_dmg_'],circlet:['critRate_','critDMG_']}}}
  const actual=simulateExtremePanel(req)
  expect(actual.candidates).toBe(18269)
  expect(actual.value).toBeCloseTo(68289.50404896658,6)
  expect(actual.value).toBeCloseTo(evaluateCharacterBuild({...live,artifacts:actual.artifacts,critMode:'avg'}).targetValue,6)
  expect(actual.artifacts.reduce((n,a)=>n+a.substats.reduce((m,s)=>m+s.rolls.length,0),0)).toBe(45)
  for(const a of actual.artifacts){expect(new Set(a.substats.map(s=>s.key)).size).toBe(4);expect(a.substats.some(s=>s.key===a.mainStatKey)).toBe(false)}
  console.log('HUTAO_PHASE2', {ms:actual.elapsedMs,value:actual.value,candidates:actual.candidates})
},120000)
