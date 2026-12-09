import { team, own } from '@genshin-optimizer/gi/formula'
import { expect, test } from 'vitest'
import { evaluateCharacterBuild, evaluateLiveTeamSnapshot, evaluateFullDamageSheet, getCondCatalog, getMagicTeamStatus, MAGIC_QUALIFICATION_CONDITIONS, REVELATION_QUALIFICATION_CONDITIONS, listCharacterFormulas, optimizeArtifactsSync, type ConditionalInput, type LiveTeamSnapshotRequest, type ICachedArtifact } from '../index'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import fixture from './fixtures/durin-go-dark-pyro-cup.json'
const character = (key: CharacterKey) => ({ key, level: 90, ascension: 6 as const, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } })
const weapon = (key: WeaponKey) => ({ key, level: 90, ascension: 6 as const, refinement: 1 as const, location: '' as const, lock: false })
const cases = [['Beidou','FavoniusGreatsword'],['YaeMiko','FavoniusCodex'],['Diona','FavoniusWarbow'],['Cyno','FavoniusLance'],['Qiqi','FavoniusSword'],['Wriothesley','FavoniusCodex'],['YumemizukiMizuki','FavoniusCodex']] as const
const base = (): LiveTeamSnapshotRequest => ({ character: character('Klee'), weapon: weapon('FavoniusCodex'), artifacts: [], targetTag: listCharacterFormulas('Klee').find(f=>f.tag.q==='dmg')!.tag })
const qualification = (src: ConditionalInput['src'], key: string, revelation = false): ConditionalInput => ({ src, sheet: key, name: revelation ? 'lockRevelation' : 'lockHomework', value: 1 })

test('all seven Revelation characters have distinct labels and never count as Hexerei',()=>{
 for(const [key] of cases){
  expect(MAGIC_QUALIFICATION_CONDITIONS[key]).toBeUndefined()
  expect(REVELATION_QUALIFICATION_CONDITIONS[key]).toBe('lockRevelation')
  const def=getCondCatalog()[key]!.lockRevelation!
  expect(def.label.chs).toBe('启示强化状态已开启')
  expect(def.desc?.chs).toContain('不参与魔导统计')
  expect(getMagicTeamStatus([{charKey:'Klee',qualificationValue:1},{charKey:key,qualificationValue:1}]).count).toBe(1)
 }
})

for(const [key,wep] of cases) test(`${key}: Revelation does not raise actual team or individual Hexerei tally`,()=>{
 const req={...base(),teammates:[{character:character(key),weapon:weapon(wep)}],conditionals:[qualification('0','Klee'),qualification('1',key,true)]}
 for(const src of ['0','1'] as const){
  const value=evaluateCharacterBuild({...req,targetTag:src==='0'?team.common.hexerei.tag:{...own.common.hexerei.tag,src}}).targetValue
  expect(value).toBe(src==='0'?1:0)
 }
})

test('two Revelation characters give zero Hexerei while two Homework members still give two',()=>{
 const req={...base(),character:character('YaeMiko'),teammates:[{character:character('Diona'),weapon:weapon('FavoniusWarbow')}],conditionals:[qualification('0','YaeMiko',true),qualification('1','Diona',true)],targetTag:team.common.hexerei.tag}
 expect(evaluateCharacterBuild(req).targetValue).toBe(0)
 expect(evaluateCharacterBuild({...base(),teammates:[{character:character('Sucrose'),weapon:weapon('FavoniusCodex')}],conditionals:[qualification('0','Klee'),qualification('1','Sucrose')],targetTag:req.targetTag}).targetValue).toBe(2)
})

test('Celestial Gift uses genuine Witch qualification for bearer and team tiers',()=>{
 const arts=fixture.artifacts.map(a=>({...a,setKey:'CelestialGift',location:''})) as unknown as ICachedArtifact[]
 for(const [key,wep] of cases){
  const req={...base(),artifacts:arts,teammates:[{character:character(key),weapon:weapon(wep)}]}
  const conditions:ConditionalInput[]=[qualification('0','Klee'),qualification('1',key,true)]
  const off=evaluateCharacterBuild({...req,conditionals:conditions}).stats.pyro_dmg_
  const on=evaluateCharacterBuild({...req,conditionals:[...conditions,{src:'0',sheet:'CelestialGift',name:'set4',value:1}]}).stats.pyro_dmg_
  expect(on-off).toBeCloseTo(.2,8)
 }
 const req={...base(),character:character('YaeMiko'),artifacts:arts,teammates:[{character:character('Klee'),weapon:weapon('FavoniusCodex')}],conditionals:[qualification('0','YaeMiko',true),qualification('1','Klee')]}
 const off=evaluateCharacterBuild(req).stats.electro_dmg_
 expect(evaluateCharacterBuild({...req,conditionals:[...req.conditionals,{src:'0',sheet:'CelestialGift',name:'set4',value:1}]}).stats.electro_dmg_).toBeCloseTo(off,8)
})

test('Revelation personal buffs remain active: Yae C2 EM changes without qualifying for Hexerei',()=>{
 const req={...base(),character:{...character('YaeMiko'),constellation:2},conditionals:[qualification('0','YaeMiko',true),{src:'0' as const,sheet:'YaeMiko',name:'c2',value:'4'}]}
 const on=evaluateLiveTeamSnapshot(req)
 const off=evaluateLiveTeamSnapshot({...req,conditionals:[]})
 expect(on.stats.eleMas).toBeGreaterThan(off.stats.eleMas)
})


test('live snapshot, complete sheet and exact artifact search use the same corrected magic qualification',()=>{
 const arts=fixture.artifacts.map(a=>({...a,setKey:'CelestialGift',location:''})) as unknown as ICachedArtifact[]
 const alternate=arts.map((a,i)=>({...a,id:`alternative_${i}`,setKey:'GladiatorsFinale' as const}))
 const req={...base(),teammates:[{character:character('YaeMiko'),weapon:weapon('FavoniusCodex')}],conditionals:[qualification('0','Klee'),qualification('1','YaeMiko',true),{src:'0' as const,sheet:'CelestialGift',name:'set4',value:1}]}
 let best=-Infinity
 for(let mask=0;mask<32;mask++)best=Math.max(best,evaluateCharacterBuild({...req,artifacts:arts.map((a,i)=>(mask&(1<<i))?alternate[i]!:a)}).targetValue)
 const result=optimizeArtifactsSync({...req,weapon:{...req.weapon,id:'magic-search'},allArtifacts:[...arts,...alternate],allowRainbow:true,topN:1})
 expect(result.builds[0]!.targetValue).toBeCloseTo(best,6)
 const build={...req,artifacts:arts}
 expect(evaluateFullDamageSheet(build).targetValue).toBeCloseTo(evaluateLiveTeamSnapshot(build).targetAvg,6)
 expect(evaluateCharacterBuild(build).targetValue).toBeCloseTo(evaluateLiveTeamSnapshot(build).targetAvg,6)
})


test('Beidou Revelation C6 still grants on-field EM while contributing zero magic qualification',()=>{
 const req={...base(),teammates:[{character:{...character('Beidou'),constellation:6},weapon:weapon('FavoniusGreatsword')}],conditionals:[qualification('0','Klee'),{src:'1' as const,sheet:'Beidou',name:'burst',value:1},{src:'1' as const,sheet:'Beidou',name:'lockStellarRadianceSc',value:1}]}
 const off=evaluateLiveTeamSnapshot(req)
 const on=evaluateLiveTeamSnapshot({...req,conditionals:[...req.conditionals,qualification('1','Beidou',true)]})
 expect(on.stats.eleMas).toBeGreaterThan(off.stats.eleMas)
 expect(evaluateCharacterBuild({...req,conditionals:[...req.conditionals,qualification('1','Beidou',true)],targetTag:team.common.hexerei.tag}).targetValue).toBe(1)
})
