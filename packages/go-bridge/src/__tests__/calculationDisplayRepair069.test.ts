import { expect, test } from 'vitest'
import { createArtifactStatEvaluator, evaluateCharacterBuild as E, evaluateFullDamageSheet as sheet, evaluateLiveTeamSnapshot as live, getCondCatalog, getGameNames, listCharacterFormulas as L } from '../index'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'

const character=(key:CharacterKey,constellation=0)=>({key,level:90,ascension:6 as const,constellation,talent:{auto:9,skill:9,burst:9}})
const weapon=(key:WeaponKey)=>({key,level:90,ascension:6 as const,refinement:1 as const,location:'' as const,lock:false})
function req(key:CharacterKey,name:string,dim='dmg',c=0):Parameters<typeof E>[0]{
 const w=({sword:'FavoniusSword',claymore:'FavoniusGreatsword',bow:'FavoniusWarbow',polearm:'FavoniusLance',catalyst:'FavoniusCodex'} as Record<string,WeaponKey>)[getGameNames().characters[key]!.weaponType]!
 return{character:character(key,c),weapon:weapon(w),artifacts:[],targetTag:L(key).find(f=>f.name===name&&f.dim===dim)!.tag,critMode:'nonCrit'}
}
const cond=(sheet:string,name:string,value:string|number=1,src:'0'|'1'='1')=>({src,sheet,name,value})
const mona={character:character('Mona',1),weapon:weapon('FavoniusCodex')}
const c1=cond('Mona','ProphecyOfSubmersion')

test('Mona C1 only increases Hydro Swirl; other Swirls remain unchanged',()=>{
 const r={...req('KaedeharaKazuha','skill_press'),teammates:[mona]},off=sheet(r),on=sheet({...r,conditionals:[c1]})
 for(const ele of ['pyro','hydro','electro','cryo']){
  const before=off.reactions.find(x=>x.key===`swirl_${ele}`)!.value,after=on.reactions.find(x=>x.key===`swirl_${ele}`)!.value
  if(ele==='hydro'){
   // Swirl EM scaling is 1 + 16*EM/(EM+2000); the C1 reaction bucket adds .15.
   const em=off.stats.eleMas
   expect((after/before-1)*(1+16*em/(em+2000))).toBeCloseTo(.15,10)
  }else expect(after).toBeCloseTo(before,10)
 }
})
test('Mona C1 preserves ordinary Vaporize and Electro-Charged in the correct bucket',()=>{
 const r={...req('Diluc','skill_first'),reaction:'vaporize' as const,teammates:[mona]},on={...r,conditionals:[c1]}
 expect(E(on).targetValue/E(r).targetValue).toBeCloseTo(1.15,10)
 expect(createArtifactStatEvaluator(on).score([])).toBeCloseTo(E(on).targetValue,8)
 const e={...req('RaidenShogun','skill'),teammates:[mona]}
 expect(sheet({...e,conditionals:[c1]}).reactions.find(x=>x.key==='electrocharged')!.value/sheet(e).reactions.find(x=>x.key==='electrocharged')!.value).toBeCloseTo(1.15,10)
 expect(E({...on,reaction:'none'}).targetValue).toBeCloseTo(E({...r,reaction:'none'}).targetValue,10)
})
test('Buff probes report all five Mona C1 reaction bonuses without inventing other Swirls',()=>{
 const r={...req('Diluc','skill_first'),reaction:'vaporize' as const,teammates:[mona],conditionals:[c1],probeConditionals:[{key:'c1',src:'1' as const,sheet:'Mona',name:'ProphecyOfSubmersion',previewValue:1}]}
 const delta=Object.fromEntries(live(r).buffImpacts.c1!.statDeltas.map(x=>[x.stat,x.delta]))
 for(const key of ['vaporize_dmg_','electrocharged_dmg_','swirl_hydro_dmg_','lunarcharged_dmg_','lunarcrystallize_dmg_'])expect(delta[key]).toBeCloseTo(.15,10)
 for(const key of ['swirl_pyro_dmg_','swirl_electro_dmg_','swirl_cryo_dmg_'])expect(delta[key]).toBeUndefined()
 const omen=live({...r,conditionals:[c1,cond('Mona','Omen')],probeConditionals:[{key:'omen',src:'1',sheet:'Mona',name:'Omen',previewValue:1}]}).buffImpacts.omen!
 expect(omen.statDeltas.some(d=>d.stat==='vaporize_dmg_')).toBe(false)
})

// Independently specified unlocks for newly created shields/heals (including
// cooperative shields), not a copy of the interpreter's extracted thresholds.
const unlockedEffects=[
 ['Kaeya','c4_shield','shield',4],['Beidou','c1_shield','shield',1],['Zhongli','c6_heal','heal',6],
 ['Fischl','c4_heal','heal',4],['Qiqi','c4_heal','heal',4],['Diona','c2_pressShield','shield',2],
 ['Yanfei','c4_shield','shield',4],['Gorou','c4_heal','heal',4],['Kirara','c2_shield','shield',2],
 ['Dori','c6_heal','heal',6],['Layla','c1PartyShield','shield',1],['Yaoyao','c6_heal','heal',6],
 ['Dehya','c4_heal','heal',4],['Baizhu','c2_heal','heal',2],['Charlotte','c1Heal','heal',1],['Charlotte','c6Heal','heal',6],
 ['Furina','c6_heal','heal',6],['Chevreuse','c6_heal','heal',6],['Gaming','c1_heal','heal',1],
 ['Xianyun','c4_heal1','heal',4],['Sigewinne','c2_shield','shield',2],['Xilonen','c6_heal','heal',6],
 ['YumemizukiMizuki','c4_heal','heal',4],['Lauma','c1_heal','heal',1],['Alyosha','c4_heal','heal',4],
 ['TravelerHydro','c4_shield','shield',4],['TravelerHydro','c6_heal','heal',6],
] as const
test.each(unlockedEffects)('%s %s (%s) requires C%i',(key,name,dim,min)=>{
 const r=req(key,name,dim,min-1)
 expect(E(r).targetValue).toBe(0)
 expect(createArtifactStatEvaluator(r).score([])).toBe(0)
 const on={...r,character:character(key,min)}
 expect(E(on).targetValue).toBeGreaterThan(0)
 expect(createArtifactStatEvaluator(on).score([])).toBeCloseTo(E(on).targetValue,8)
})
test('basic shields survive, co-op shields require C2, and full/live sheets keep the gate',()=>{
 expect(E(req('Diona','pressShield','shield')).targetValue).toBeGreaterThan(0)
 const coop=req('Diona','c2_pressShield','shield')
 expect(E(coop).targetValue).toBe(0)
 const heal=req('Charlotte','c6Heal','heal')
 expect(live(heal).targetValue).toBe(0)
 expect(sheet(heal).targetValue).toBe(0)
 expect(sheet({...heal,character:character('Charlotte',6)}).targetValue).toBeGreaterThan(0)
})
test('Skirk zero absorbed rifts grants its base Desolation bonus and remains distinct from Off',()=>{
 const def=getCondCatalog().Skirk!.burstVoidAbsorb!
 expect(def.list).toEqual(['zero','1','2','3'])
 expect(def.optionLabels!.zero!.chs).toBe('0 枚')
 const r=req('Skirk','skill_0'),off=E(r).targetValue,on={...r,conditionals:[cond('Skirk','burstVoidAbsorb','zero','0')]}
 expect(E(on).targetValue/off).toBeCloseTo(1.075,10) // level 9: 7.5% normal DMG bonus for zero rifts
 expect(E({...r,conditionals:[cond('Skirk','burstVoidAbsorb',0,'0')]}).targetValue).toBeCloseTo(off,10)
 expect(E({...r,conditionals:[cond('Skirk','burstVoidAbsorb',1,'0')]}).targetValue).toBeCloseTo(E(on).targetValue,10)
 expect(createArtifactStatEvaluator(on).score([])).toBeCloseTo(E(on).targetValue,8)
 expect(live(on).targetValue).toBeCloseTo(E(on).targetValue,8)
 expect(sheet(on).targetValue).toBeCloseTo(E(on).targetValue,8)
})
