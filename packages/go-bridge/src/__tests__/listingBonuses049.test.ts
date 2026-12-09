import { expect, test } from 'vitest'
import { evaluateCharacterBuild, listCharacterFormulas, optimizeArtifactsSync, type CharacterKey, type ICachedArtifact, type LiveTeamSnapshotRequest } from '../index'
import fixture from './fixtures/durin-go-dark-pyro-cup.json'
function request(key: CharacterKey, name: string, constellation: number): LiveTeamSnapshotRequest {
  return { character: { key, level: 90, ascension: 6, constellation, talent: { auto: 9, skill: 9, burst: 9 } }, weapon: { key: key === 'Sandrone' ? 'FavoniusGreatsword' : 'FavoniusCodex', level: 90, ascension: 6, refinement: 1, location: '', lock: false }, artifacts: [], targetTag: listCharacterFormulas(key).find(f => f.name === name)!.tag, critMode: 'crit' }
}
for (const [name, state] of [['charged_beamDmg', 'on'], ['charged_beamStellarDmg', 'on'], ['charged_beamSsDmg', 'ss']]) {
  test(`Sandrone C2 beam CRIT matches GO +40% and +3×20% CD on ${name}`, () => {
    const make = (c: number) => ({ ...request('Sandrone', name!, c), conditionals: [{ src: '0' as const, sheet: 'Sandrone', name: 'a0StellarRadianceSc', value: state! }, { src: '0' as const, sheet: 'Sandrone', name: 'c2Stacks', value: 3 }] })
    const a = evaluateCharacterBuild(make(1)), b = evaluateCharacterBuild(make(2))
    // Standard character base CD is 50%; C2 adds 40% + 60% locally.
    expect(b.targetValue / a.targetValue).toBeCloseTo(2.5 / 1.5, 8)
  })
}
test('Sandrone C2 never leaks into prism, ray, sweep or overdrive listings', () => {
  for (const name of ['skill_prismStellarDmg', 'burst_rayStellarDmg', 'charged_sweepDmg', 'charged_overdriveDmg']) {
    const r = { ...request('Sandrone', name, 1), conditionals: [{ src: '0' as const, sheet: 'Sandrone', name: 'a0StellarRadianceSc', value: 'on' }, { src: '0' as const, sheet: 'Sandrone', name: 'c2Stacks', value: 3 }] }
    expect(evaluateCharacterBuild({ ...r, character: { ...r.character, constellation: 2 } }).targetValue).toBeCloseTo(evaluateCharacterBuild(r).targetValue, 8)
  }
})
test('new special-reaction constellation listings stay locked below their required constellation', () => {
  for (const [name, c] of [['c4', 3], ['c4_ssDmg', 3], ['c6_dmg2', 5], ['c6_ssDmg', 5]] as const) {
    const r = { ...request('Sandrone', name, c), conditionals: [{ src: '0' as const, sheet: 'Sandrone', name: 'a0StellarRadianceSc', value: name.includes('ss') ? 'ss' : 'on' }] }
    expect(evaluateCharacterBuild(r).targetValue).toBe(0)
  }
})
for (const name of ['c6_dmg2', 'c6_ssDmg']) test(`Sandrone ${name} inherits the same listing-local C2 stacks as GO beamAddl`, () => {
  const r = { ...request('Sandrone', name, 6), conditionals: [{ src: '0' as const, sheet: 'Sandrone', name: 'a0StellarRadianceSc', value: name.includes('ss') ? 'ss' : 'on' }] }
  const off = evaluateCharacterBuild(r), on = evaluateCharacterBuild({ ...r, conditionals: [...r.conditionals, { src: '0', sheet: 'Sandrone', name: 'c2Stacks', value: 3 }] })
  expect(on.targetValue / off.targetValue).toBeCloseTo(2.5 / 1.9, 8)
})
test('Wriothesley C6 enhanced normal attacks receive only their GO-local +10 CR / +80 CD under both flags', () => {
  const flags = ['lockRevelation', 'lockStellarRadianceSc'].map(name => ({ src: '0' as const, sheet: 'Wriothesley', name, value: 1 }))
  for (const f of listCharacterFormulas('Wriothesley').filter(f => /^skill_enhanced_\d+$/.test(f.name))) {
    const r = { ...request('Wriothesley', f.name, 5), conditionals: flags }
    const a = evaluateCharacterBuild(r), b = evaluateCharacterBuild({ ...r, character: { ...r.character, constellation: 6 } })
    expect(b.targetValue / a.targetValue).toBeCloseTo((1 + a.stats.critDMG_ + .8) / (1 + a.stats.critDMG_), 8)
    const avgBefore = evaluateCharacterBuild({ ...r, critMode: 'avg' })
    const avgAfter = evaluateCharacterBuild({ ...r, critMode: 'avg', character: { ...r.character, constellation: 6 } })
    expect(avgAfter.targetValue / avgBefore.targetValue).toBeCloseTo(
      (1 + Math.min(1, a.stats.critRate_ + .1) * (a.stats.critDMG_ + .8)) / (1 + a.stats.critRate_ * a.stats.critDMG_), 8)
    const missingFlag = { ...r, character: { ...r.character, constellation: 6 }, conditionals: flags.slice(0, 1) }
    expect(evaluateCharacterBuild(missingFlag).targetValue).toBeCloseTo(a.targetValue, 8)
  }
})
test('Sandrone special direct reactions still ignore ordinary move DMG/CR bonuses and solver matches exact evaluation', () => {
  const r = { ...request('Sandrone', 'charged_beamStellarDmg', 2), conditionals: [{ src: '0' as const, sheet: 'Sandrone', name: 'a0StellarRadianceSc', value: 'on' }, { src: '0' as const, sheet: 'Sandrone', name: 'c2Stacks', value: 3 }] }
  expect(evaluateCharacterBuild({ ...r, customBuffs: { charged_dmg_: 100 } }).targetValue).toBeCloseTo(evaluateCharacterBuild(r).targetValue, 8)
  const allArtifacts = fixture.artifacts.map(a => ({ ...a, location: '' })) as unknown as ICachedArtifact[]
  const solved = optimizeArtifactsSync({ ...r, weapon: { ...r.weapon, id: 'test' }, allArtifacts, allowRainbow5: true, topN: 1 })
  expect(solved.builds).toHaveLength(1)
  expect(solved.builds[0]!.targetValue).toBeCloseTo(evaluateCharacterBuild({ ...r, artifacts: allArtifacts }).targetValue, 7)
})
