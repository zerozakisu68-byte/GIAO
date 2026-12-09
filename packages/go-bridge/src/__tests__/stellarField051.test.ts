import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'
import { evaluateCharacterBuild, listCharacterFormulas, optimizeArtifactsSync, registerBetaPack, resolveStellarField, type CharacterKey, type ConditionalInput, type LiveTeamSnapshotRequest, type ICachedArtifact } from '../index'
import fixture from './fixtures/durin-go-dark-pyro-cup.json'
const field = (stacks: number, active = 1): ConditionalInput[] => [
  { src:'all',sheet:'reaction',name:'polestarActive',value:active },
  { src:'all',sheet:'reaction',name:'polestarStacks',value:stacks },
]
function request(key: 'Sandrone' | 'Odette', name: string): LiveTeamSnapshotRequest {
  return { character:{key,level:90,ascension:6,constellation:0,talent:{auto:10,skill:10,burst:10}},weapon:{key:key==='Sandrone'?'FavoniusGreatsword':'FavoniusSword',level:90,ascension:6,refinement:1,location:'',lock:false},artifacts:[],critMode:'crit',targetTag:listCharacterFormulas(key).find(f => f.name===name)!.tag,conditionals:[{src:'0',sheet:key,name:key==='Sandrone'?'a0StellarRadianceSc':'a0StellarRadiance',value:key==='Sandrone'?'on':'sc'}] }
}
test('field uses the independent GO 0–12 stack tables, and disabling preserves no buff', () => {
  const multipliers=[0,.45,.5,.55,.6,.65,.7,.75,.8,.85,.9,.95,1]
  const elements=[.2,.29,.3,.31,.32,.33,.34,.35,.36,.37,.38,.39,.4]
  for(let n=0;n<=12;n++) {
    const result=resolveStellarField(['Sandrone'],field(n))
    expect(result.multiplier).toBeCloseTo(multipliers[n]!,12)
    expect(result.elementalBonus).toBeCloseTo(elements[n]!,12)
  }
  expect(resolveStellarField(['Diluc'],field(12)).active).toBe(false)
  expect(resolveStellarField(['Sandrone'],field(12,0)).multiplier).toBe(0)
})
for(const [key,name] of [['Sandrone','charged_beamStellarDmg'],['Odette','skill_codaStellarconductDmg']] as const) test(`${key} direct stellar damage gains exactly 45–100% at 1–12 stacks`, () => {
  const r=request(key,name),base=evaluateCharacterBuild(r).targetValue
  for(let n=0;n<=12;n++) {
    const result=evaluateCharacterBuild({...r,conditionals:[...r.conditionals!,...field(n)]})
    expect(result.targetValue/base).toBeCloseTo(1+(n===0?0:.4+.05*n),8)
    expect(result.stats.cryo_dmg_).toBeCloseTo(n===0?.2:.28+.01*n,8)
  }
  expect(evaluateCharacterBuild({...r,conditionals:[...r.conditionals!,...field(12,0)]}).targetValue).toBeCloseTo(base,8)
})
test('field elemental bonus applies to ordinary ice attacks but not to stellarswirl direct damage', () => {
  const r=request('Sandrone','charged_beamDmg')
  expect(evaluateCharacterBuild({...r,conditionals:[...r.conditionals!,...field(12)]}).targetValue/evaluateCharacterBuild(r).targetValue).toBeCloseTo(1.4,8)
  const ss={...request('Sandrone','charged_beamSsDmg'),conditionals:[{src:'0' as const,sheet:'Sandrone',name:'a0StellarRadianceSc',value:'ss'}]}
  expect(evaluateCharacterBuild({...ss,conditionals:[...ss.conditionals,...field(12)]}).targetValue).toBeCloseTo(evaluateCharacterBuild(ss).targetValue,8)
})
test('field is active-character only and optimizer uses the same field damage as live evaluation', () => {
  const r=request('Sandrone','charged_beamStellarDmg')
  const teammate={character:request('Odette','skill_codaStellarconductDmg').character,weapon:request('Odette','skill_codaStellarconductDmg').weapon}
  const backline={...r,teammates:[teammate],activeMember:'1' as const}
  expect(evaluateCharacterBuild({...backline,conditionals:[...r.conditionals!,...field(12)]}).targetValue).toBeCloseTo(evaluateCharacterBuild(backline).targetValue,8)
  const artifacts=fixture.artifacts.map(a=>({...a,location:''})) as unknown as ICachedArtifact[]
  const req={...r,conditionals:[...r.conditionals!,...field(12)]}
  const solved=optimizeArtifactsSync({...req,weapon:{...req.weapon,id:'test'},allArtifacts:artifacts,allowRainbow5:true,topN:1})
  expect(solved.builds[0]!.targetValue).toBeCloseTo(evaluateCharacterBuild({...req,artifacts}).targetValue,7)
})

test('Anastasya A4 automatically adds +1 effective Polestar stack without raising the 12-stack cap', () => {
  const anaA4 = [{ key: 'Sandrone', ascension: 6 }, { key: 'Anastasya', ascension: 4 }]
  const anaA3 = [{ key: 'Sandrone', ascension: 6 }, { key: 'Anastasya', ascension: 3 }]

  const at0 = resolveStellarField(anaA4, field(0))
  expect(at0.stacks).toBe(0)
  expect(at0.bonusStacks).toBe(1)
  expect(at0.effectiveStacks).toBe(1)
  expect(at0.multiplier).toBeCloseTo(0.45, 12)
  expect(at0.elementalBonus).toBeCloseTo(0.29, 12)

  const at6 = resolveStellarField(anaA4, field(6))
  expect(at6.stacks).toBe(6)
  expect(at6.effectiveStacks).toBe(7)
  expect(at6.multiplier).toBeCloseTo(0.75, 12)
  expect(at6.elementalBonus).toBeCloseTo(0.35, 12)

  const at11 = resolveStellarField(anaA4, field(11))
  expect(at11.effectiveStacks).toBe(12)
  expect(at11.multiplier).toBeCloseTo(1.0, 12)
  expect(at11.elementalBonus).toBeCloseTo(0.4, 12)

  // Cap remains strictly 12 (does not become 13).
  const at12 = resolveStellarField(anaA4, field(12))
  expect(at12.effectiveStacks).toBe(12)
  expect(at12.multiplier).toBeCloseTo(1.0, 12)
  expect(at12.elementalBonus).toBeCloseTo(0.4, 12)

  // Ascension < 4 does not unlock A4 bonus.
  const locked = resolveStellarField(anaA3, field(6))
  expect(locked.bonusStacks).toBe(0)
  expect(locked.effectiveStacks).toBe(6)
  expect(locked.multiplier).toBeCloseTo(0.7, 12)

  // End-to-end evaluation with registered Anastasya beta pack.
  const betaPackPath = path.resolve(__dirname, '../../../../beta/pack.cjs')
  if (fs.existsSync(betaPackPath)) {
    const reqMod = createRequire(import.meta.url)(betaPackPath)
    registerBetaPack(reqMod?.default?.default ?? reqMod?.default ?? reqMod)
    try {
      const r = request('Sandrone', 'charged_beamStellarDmg')
      const anaMate = {
        character: { key: 'Anastasya' as CharacterKey, level: 90, ascension: 6 as const, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } },
        weapon: { key: 'FavoniusWarbow' as const, level: 90, ascension: 6 as const, refinement: 1 as const, location: '' as const, lock: false },
      }
      const withAna6 = evaluateCharacterBuild({
        ...r,
        teammates: [anaMate],
        conditionals: [...r.conditionals!, ...field(6), { src: '1', sheet: 'Anastasya', name: 'honorMode', value: 'none' }],
      })
      const withAna12 = evaluateCharacterBuild({
        ...r,
        teammates: [anaMate],
        conditionals: [...r.conditionals!, ...field(12), { src: '1', sheet: 'Anastasya', name: 'honorMode', value: 'none' }],
      })
      // 6 selected stacks -> effective 7 (+35% Cryo DMG), 12 selected -> capped at 12 (+40% Cryo DMG).
      expect(withAna6.stats.cryo_dmg_).toBeCloseTo(0.35, 8)
      expect(withAna12.stats.cryo_dmg_).toBeCloseTo(0.4, 8)
    } finally {
      registerBetaPack(null)
    }
  }
})
