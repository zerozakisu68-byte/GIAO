import { describe, expect, test } from 'vitest'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import type { ICharacter, IWeapon } from '@genshin-optimizer/gi/good'
import { allStats } from '@genshin-optimizer/gi/stats'
import {
  evaluateCharacterBuild as E, evaluateLiveTeamSnapshot as live, evaluateFullDamageSheet as sheet,
  createArtifactStatEvaluator as fast, inspectFormulaDebug, listCharacterFormulas as L,
  getGameNames, getSheetLocalizedConditionals, type ConditionalInput,
} from '../index'

const character = (key: CharacterKey, constellation = 0): ICharacter => ({ key, level: 90, ascension: 6, constellation, talent: { auto: 9, skill: 9, burst: 9 } })
const weapon = (key: WeaponKey, refinement: IWeapon['refinement'] = 1): IWeapon => ({ key, level: 90, ascension: 6, refinement, location: '', lock: false })
const defaultWeapon = (key: CharacterKey): IWeapon => weapon(({ sword: 'FavoniusSword', claymore: 'FavoniusGreatsword', catalyst: 'FavoniusCodex', polearm: 'FavoniusLance', bow: 'FavoniusWarbow' } as Record<string, WeaponKey>)[getGameNames().characters[key]!.weaponType]!)
const req = (key: CharacterKey, name: string, c = 0) => ({ character: character(key, c), weapon: defaultWeapon(key), artifacts: [], targetTag: L(key).find(f => f.name === name && f.dim === 'dmg')!.tag, critMode: 'nonCrit' as const })
const mate = (key: CharacterKey, c = 0, w?: IWeapon) => ({ character: character(key, c), weapon: w ?? defaultWeapon(key) })
const cond = (src: ConditionalInput['src'], key: string, name: string, value: string | number = 1): ConditionalInput => ({ src, sheet: key, name, value })
const value = (r: Parameters<typeof E>[0]) => E(r).targetValue
function parity(r: Parameters<typeof E>[0]) {
  const expected = value(r)
  expect(fast(r).score(r.artifacts)).toBeCloseTo(expected, 7)
  expect(live(r).targetValue).toBeCloseTo(expected, 7)
  const row = sheet(r).formulas.find(f => f.name === r.targetTag.name && f.dim === 'dmg')
  if (expected > 0) { expect(row).toBeDefined(); expect(row!.value).toBeCloseTo(expected, 7) }
  return expected
}

describe('0.6.8 role/destination and reaction coverage repairs', () => {
  test.each(['skill_codaStellarconductDmg', 'skill_codaStellarswirlDmg'])('Odette self C6 retains both elevations: %s', name => {
    const r = { ...req('Odette', name, 6), conditionals: [cond('0', 'Odette', 'a1TeamSplendor')] }
    expect(inspectFormulaDebug(r).readable!.steps.find(s => s.label === '独立伤害提升')!.value).toBeCloseTo(1.45, 10)
    parity(r)
    const off = { ...r, conditionals: [] }
    expect(inspectFormulaDebug(off).readable!.steps.find(s => s.label === '独立伤害提升')!.value).toBeCloseTo(1.2, 10)
  })

  test.each(['0', '1', '2'] as const)('Linnea A4 routes exactly once for active member %s', activeMember => {
    const r = { ...req('Linnea', 'skill_hammerDmg'), teammates: [mate('Zibai'), mate('Bennett')], activeMember }
    const v = live(r), amount = v.stats.def * .05
    expect(v.stats.eleMas).toBeCloseTo(activeMember === '1' ? 0 : amount, 8)
    expect(v.teammateStats[0]!.eleMas).toBeCloseTo(activeMember === '1' ? amount : 0, 8)
    expect(v.teammateStats[1]!.eleMas).toBeCloseTo(0, 8)
    parity(r)
  })
  test('Linnea A4 remains DEF-dependent in compiled evaluator', () => {
    const r = { ...req('Linnea', 'skill_hammerDmg'), teammates: [mate('Bennett')], activeMember: '1' as const }
    const a = { id: 'linnea:def', setKey: 'GladiatorsFinale' as const, slotKey: 'sands' as const, rarity: 5 as const, level: 20, mainStatKey: 'def_' as const, mainStatVal: .583, unactivatedSubstats: [], location: '' as const, lock: false, substats: [] }
    const compiled = fast(r)
    expect(compiled.score([a])).toBeCloseTo(value({ ...r, artifacts: [a] }), 7)
    expect(live({ ...r, artifacts: [a] }).stats.eleMas).toBeGreaterThan(live(r).stats.eleMas)
  })
  test('Linnea teammate A4 does not leak to a different moon character or stay on herself', () => {
    const r = { ...req('Zibai', 'skill_stride2Dmg'), teammates: [mate('Linnea'), mate('Bennett')], activeMember: '0' as const }
    const v = live(r)
    expect(v.stats.eleMas).toBeCloseTo(v.teammateStats[0]!.def * .05, 8)
    expect(v.teammateStats[0]!.eleMas).toBe(0)
    parity(r)
  })
  test('Qiqi C6 adds the same flat ATK scaling to SC and SS', () => {
    const diffs = ['charged_beamStellarDmg', 'charged_beamSsDmg'].map(name => {
      const r = { ...req('Sandrone', name), teammates: [mate('Qiqi', 6)], conditionals: [cond('1', 'Qiqi', 'lockRevelation')] }
      const before = value(r), on = { ...r, conditionals: [...r.conditionals, cond('1', 'Qiqi', 'QiqiC6')] }
      const expected = live(r).teammateStats[0]!.atk * 6 * .9
      const added = parity(on) - before
      expect(added).toBeCloseTo(expected, 7)
      expect(value({ ...on, activeMember: '1' })).toBeCloseTo(value({ ...r, activeMember: '1' }), 7)
      return added
    })
    expect(diffs[0]).toBeCloseTo(diffs[1]!, 7)
  })
  test('Klee upgraded C4 grants 100% additive DMG only while on field', () => {
    const r = req('Klee', 'c4', 4), on = { ...r, teammates: [mate('Barbara')], conditionals: [cond('0', 'Klee', 'lockHomework')] }
    // Klee ascension Pyro DMG is 28.8%, so +100% adds 1 to 1.288.
    expect(parity(on) / value(r)).toBeCloseTo(2.288 / 1.288, 8)
    expect(value({ ...on, activeMember: '1' })).toBeCloseTo(value(r), 8)
    expect(value({ ...on, character: character('Klee', 3) })).toBeCloseTo(value({ ...r, character: character('Klee', 3) }), 8)
  })
})

describe('non-stacking weapons and leaf recipient', () => {
  test.each([
    ['FreedomSworn', 'MillennialMovement', 'Diluc', 'normal_0', 'Bennett', 'Kaeya'],
    ['ElegyForTheEnd', 'ThePartingRefrain', 'Diluc', 'skill_first', 'Amber', 'Diona'],
    ['BreezeborneRefrain', 'viper', 'Sandrone', 'charged_beamStellarDmg', 'Fischl', 'Diona'],
  ] as const)('%s keeps strongest active refinement, independent of source order', (w, name, main, target, a, b) => {
    for (const refs of [[1, 1], [1, 5], [5, 1], [5, 5]] as const) {
      const r = { ...req(main, target), teammates: [mate(a, 0, weapon(w, refs[0])), mate(b, 0, weapon(w, refs[1]))] }
      const both = { ...r, conditionals: [cond('1', w, name), cond('2', w, name)] }
      const strongSrc = refs[0]! >= refs[1]! ? '1' : '2'
      expect(parity(both)).toBeCloseTo(value({ ...r, conditionals: [cond(strongSrc, w, name)] }), 8)
      const v = E(both), off = E(r), maxRef = Math.max(...refs)
      if (w === 'ElegyForTheEnd') expect(v.stats.eleMas - off.stats.eleMas).toBeCloseTo(100 + (maxRef - 1) * 25, 8)
      if (w === 'BreezeborneRefrain') expect(v.targetValue / off.targetValue).toBeCloseTo(1 + (.24 + (maxRef - 1) * .06) / (1 + 6 * off.stats.eleMas / (off.stats.eleMas + 2000)), 8)
      if (w === 'FreedomSworn') expect((v.targetValue / off.targetValue) / (v.stats.atk / off.stats.atk)).toBeCloseTo(1 + .16 + (maxRef - 1) * .04, 8)
    }
  })
  test.each(['0', '1', '2', '3'] as const)('Forest Regalia leaf follows active member %s', activeMember => {
    const r = { ...req('Fischl', 'normal_0'), teammates: [mate('KaedeharaKazuha'), mate('Chongyun', 0, weapon('ForestRegalia')), mate('Barbara')], activeMember }
    const before = live(r), after = live({ ...r, conditionals: [cond('2', 'ForestRegalia', 'passive')] })
    const ems = (v: ReturnType<typeof live>) => [v.stats.eleMas, ...v.teammateStats.map(m => m.eleMas)]
    ems(after).forEach((em, i) => expect(em - ems(before)[i]!).toBeCloseTo(String(i) === activeMember ? 60 : 0, 8))
    parity({ ...r, conditionals: [cond('2', 'ForestRegalia', 'passive')] })
  })
})

describe('Wriothesley WR project coverage', () => {
  const sc = [cond('0', 'Wriothesley', 'lockRevelation'), cond('0', 'Wriothesley', 'lockStellarRadianceSc')]
  test.each(['normal_0', 'skill_enhanced_0', 'charged', 'charged_rebuke'])('non-SC full-stack C2 multiplier: %s', name => {
    const r = { ...req('Wriothesley', name, 1), conditionals: [sc[0]!, cond('0', 'Wriothesley', 'a4EdictStacks', 5)] }
    expect(parity({ ...r, character: character('Wriothesley', 2) }) / value(r)).toBeCloseTo(name.startsWith('charged') ? 1.3 : name.startsWith('skill_enhanced') ? 1.25 : 1, 8)
    const partial = { ...r, conditionals: [sc[0]!, cond('0', 'Wriothesley', 'a4EdictStacks', 4)] }
    expect(value({ ...partial, character: character('Wriothesley', 2) })).toBeCloseTo(value(partial), 8)
    expect(value({ ...r, character: character('Wriothesley', 2), conditionals: [...r.conditionals, sc[1]!] })).toBeCloseTo(value({ ...r, conditionals: [...r.conditionals, sc[1]!] }), 8)
  })
  test.each(['skill_hit3StellarDmg', 'skill_hit5StellarDmg', 'charged_lusterStellarDmg'])('SC target has independent WR scaling and gates: %s', name => {
    const r = { ...req('Wriothesley', name, 0), conditionals: sc }
    const sp = allStats.char.skillParam.Wriothesley, e = E(r)
    const expectedBase = name.includes('hit3') ? sp.auto[2]![8]! * sp.skill[0]![8]! * .6 : name.includes('hit5') ? sp.auto[5]![8]! * sp.skill[0]![8]! * .8 : sp.auto[6]![8]!
    // 0 EM; A1 SC DMG +30%; zero field stacks; 10% Cryo RES; no DEF multiplier.
    expect(parity(r)).toBeCloseTo(e.stats.atk * expectedBase * 1.3 * .9, 7)
    expect(value({ ...r, conditionals: [] })).toBe(0)
    expect(value({ ...r, conditionals: [sc[0]!] })).toBe(0)
    const full = { ...r, conditionals: [...sc, cond('0', 'Wriothesley', 'a4EdictStacks', 5)] }
    expect(value({ ...full, character: character('Wriothesley', 2) }) / value(full)).toBeCloseTo(1.5, 8)
  })
  test.each([
    ['skill_hit5StellarDmg', 'c6_hit5StellarDmg'], ['charged_lusterStellarDmg', 'c6_lusterStellarDmg'],
  ])('C6 extra icicle is 20%% of %s', (primary, extra) => {
    const r = { ...req('Wriothesley', extra!, 6), conditionals: [...sc, cond('0', 'Wriothesley', 'c1Luster'), cond('0', 'Wriothesley', 'c15Hit')] }
    expect(parity(r) / value({ ...r, targetTag: req('Wriothesley', primary!, 6).targetTag })).toBeCloseTo(.2, 8)
    expect(value({ ...r, character: character('Wriothesley', 5) })).toBe(0)
    expect(value({ ...r, conditionals: [] })).toBe(0)
  })
  test('C1 conditions and ordinary C6 icicle are selectable, distinct and scoped', () => {
    expect(getSheetLocalizedConditionals('Wriothesley').map(c => c.name)).toEqual(expect.arrayContaining(['c1Luster', 'c15Hit']))
    for (const [name, toggle] of [['skill_hit5StellarDmg', 'c1Luster'], ['charged_lusterStellarDmg', 'c15Hit']]) {
      const r = { ...req('Wriothesley', name!, 1), conditionals: sc }
      expect(parity({ ...r, conditionals: [...sc, cond('0', 'Wriothesley', toggle!)] }) / value(r)).toBeCloseTo(1.8 / 1.3, 8)
    }
    const r = { ...req('Wriothesley', 'c6_icicleDmg', 6), conditionals: [sc[0]!, cond('0', 'Wriothesley', 'a4EdictStacks', 5)] }
    expect(parity(r)).toBeCloseTo(value({ ...r, targetTag: req('Wriothesley', 'charged_rebuke', 6).targetTag }), 7)
    expect(value({ ...r, character: character('Wriothesley', 5) })).toBe(0)
  })
})

describe('self infusion routes generic attacks', () => {
  test.each([
    ['Diluc', 0, 'Burst', 1, 'normal_0_pyro', 'pyro'],
    ['Keqing', 0, 'afterRecast', 'afterRecast', 'normal_0_electro', 'electro'],
    ['Dori', 6, 'c6AfterSkill', 1, 'normal_0_electro', 'electro'],
    ['KamisatoAyaka', 0, 'afterSprint', 'afterSprint', 'normal_0_cryo', 'cryo'],
    ['Bennett', 6, 'activeInArea', 'activeInArea', 'normal_0_pyro', 'pyro'],
    ['Chongyun', 0, 'skill', 'activeInArea', 'normal_0_cryo', 'cryo'],
  ] as const)('%s generic and explicit element attacks agree with infusion on', (key, c, name, v, explicit, element) => {
    const r = { ...req(key, 'normal_0', c), conditionals: [cond('0', key, name, v)] }
    expect(live(r).activeInfusion).toBe(element)
    expect(live({ ...r, conditionals: [] }).activeInfusion).toBeUndefined()
    expect(parity(r)).toBeCloseTo(value({ ...r, targetTag: req(key, explicit, c).targetTag }), 8)
  })
  test('team infusion wins over overridable self; non-overridable self still wins', () => {
    const r = { ...req('Keqing', 'normal_0'), teammates: [mate('Bennett', 6)], conditionals: [cond('0', 'Keqing', 'afterRecast', 'afterRecast'), cond('1', 'Bennett', 'activeInArea', 'activeInArea')] }
    expect(live(r).activeInfusion).toBe('pyro')
    const hutao = { ...req('HuTao', 'normal_0'), teammates: [mate('Chongyun')], conditionals: [cond('0', 'HuTao', 'GuideToAfterlifeVoyage'), cond('1', 'Chongyun', 'skill', 'activeInArea')] }
    expect(live(hutao).activeInfusion).toBe('pyro')
  })
})
