import { expect, test } from 'vitest'
import { allStats } from '@genshin-optimizer/gi/stats'
import { createArtifactStatEvaluator, evaluateCharacterBuild, listCharacterFormulas, type CharacterKey, type LiveTeamSnapshotRequest, type WeaponKey } from '../index'

function request(key: CharacterKey, weapon: WeaponKey = 'DullBlade'): LiveTeamSnapshotRequest {
  return { character: { key, level: 90, ascension: 6, constellation: 0, talent: { auto: 10, skill: 10, burst: 10 } },
    weapon: { key: weapon, level: 1, ascension: 0, refinement: 1, location: '', lock: false }, artifacts: [],
    targetTag: listCharacterFormulas(key).find(f => f.dim === 'dmg' && f.group === 'skill')!.tag,
    enemy: { level: 100, resistance: .1 }, critMode: 'avg' }
}
function param(req: LiveTeamSnapshotRequest, name: string) {
  return evaluateCharacterBuild({ ...req, targetTag: { src: '0', et: 'own', sheet: req.character.key, qt: 'formula', q: 'param', name } }).targetValue
}

test('Raiden A4 uses ER over 100%, with independent damage and energy expectations', () => {
  const req = request('RaidenShogun', 'EngulfingLightning')
  req.weapon = { ...req.weapon, level: 90, ascension: 6 }
  const result = evaluateCharacterBuild(req)
  expect(result.stats.enerRech_).toBeCloseTo(1.87128, 8)
  expect(result.stats.electro_dmg_).toBeCloseTo(.348512, 8)
  expect(param(req, 'a4_energyRestore')).toBeCloseTo(.522768, 8)
  expect(param(req, 'burst_energyGen')).toBeCloseTo(2.5 * (1 + .522768), 8)
  // Engulfing uses bonus ER, unlike total-ER passives. Do not add a base 100% to it.
  const refined = evaluateCharacterBuild({ ...req, weapon: { ...req.weapon, refinement: 2 } })
  expect(result.stats.atk / refined.stats.atk).toBeCloseTo((1 + .28 * .87128) / (1 + .35 * .87128), 8)
})

test('Mona converts total ER to Hydro bonus, including base 100%', () => {
  const req = request('Mona', 'ApprenticesNotes')
  expect(evaluateCharacterBuild(req).stats.hydro_dmg_).toBeCloseTo(.264, 9)
  expect(evaluateCharacterBuild({ ...req, customBuffs: { enerRech_: 100 } }).stats.hydro_dmg_).toBeCloseTo(.464, 9)
  expect(evaluateCharacterBuild({ ...req, character: { ...req.character, level: 50, ascension: 3 } }).stats.hydro_dmg_).toBe(0)
})

test('Alyosha skill and burst use total ER and cap their A4 at 70%', () => {
  const req = request('Alyosha', 'BeginnersProtector')
  for (const extraER of [0, 73.33, 300]) for (const group of ['skill', 'burst']) {
    const target = listCharacterFormulas('Alyosha').find(f => f.dim === 'dmg' && f.group === group)!
    const r = { ...req, targetTag: target.tag, customBuffs: { enerRech_: extraER } }
    const result = evaluateCharacterBuild(r)
    const multiplier = allStats.char.skillParam.Alyosha[group === 'skill' ? 'skill' : 'burst'][0]![9]!
    const expected = result.stats.atk * multiplier * (1 + Math.min(.7, result.stats.enerRech_ * .35)) * 1.025 * (190 / 390) * .9
    expect(result.targetValue).toBeCloseTo(expected, 6)
    expect(createArtifactStatEvaluator(r).score([])).toBeCloseTo(expected, 6)
  }
})

test('Electro Traveler amulet includes 10% of total ER and only buffs the active recipient', () => {
  const req = request('TravelerElectro')
  expect(evaluateCharacterBuild(req).stats.enerRech_).toBeCloseTo(1, 9)
  req.conditionals = [{ src: '0', sheet: 'TravelerElectro', name: 'electroSkillAmulet', value: 1 }]
  expect(evaluateCharacterBuild(req).stats.enerRech_).toBeCloseTo(1.3, 9)
  expect(evaluateCharacterBuild({ ...req, customBuffs: { enerRech_: 100 } }).stats.enerRech_).toBeCloseTo(2.4, 9)
  expect(evaluateCharacterBuild({ ...req, character: { ...req.character, level: 50, ascension: 3 } }).stats.enerRech_).toBeCloseTo(1.2, 9)
  const mate = request('Mona', 'ApprenticesNotes')
  expect(evaluateCharacterBuild({ ...req, activeMember: '1', teammates: [{ ...mate, artifacts: [...mate.artifacts] }] }).stats.enerRech_).toBeCloseTo(1, 9)
})

test('Dori energy return uses total ER: 5 at 100%, 10 at 200%, capped at 15', () => {
  const req = request('Dori', 'WasterGreatsword')
  for (const [extraER, expected] of [[0, 5], [100, 10], [300, 15]]) {
    expect(param({ ...req, customBuffs: { enerRech_: extraER } }, 'a4_energyRegen')).toBeCloseTo(expected!, 9)
  }
})
