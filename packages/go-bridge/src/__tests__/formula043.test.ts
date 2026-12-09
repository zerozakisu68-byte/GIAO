import { describe, expect, test } from 'vitest'
import type { CharacterKey, WeaponKey, ArtifactSetKey } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact, ICachedWeapon } from '@genshin-optimizer/gi/db'
import fixture from './fixtures/durin-go-dark-pyro-cup.json'
import { getMainStatValue } from '@genshin-optimizer/gi/util'
import type { ICharacter, IWeapon } from '@genshin-optimizer/gi/good'
import { evaluateCharacterBuild as E, evaluateFullDamageSheet as F, listCharacterFormulas as L, getGameNames, optimizeArtifactsSync, type ConditionalInput } from '../index'

const char = (key: CharacterKey, constellation = 0): ICharacter => ({ key, level: 90, ascension: 6, constellation, talent: { auto: 9, skill: 9, burst: 9 } })
const weapon = (key: CharacterKey): IWeapon => ({ key: ({ sword: 'FavoniusSword', claymore: 'FavoniusGreatsword', polearm: 'FavoniusLance', bow: 'FavoniusWarbow', catalyst: 'FavoniusCodex' } as Record<string, WeaponKey>)[getGameNames().characters[key]!.weaponType]!, level: 90, ascension: 6, refinement: 1, location: '', lock: false })
const cond = (src: ConditionalInput['src'], sheet: string, name: string, value: number | string = 1): ConditionalInput => ({ src, sheet, name, value })
const req = (key: CharacterKey, name?: string, constellation = 0) => ({ character: char(key, constellation), weapon: weapon(key), artifacts: [], targetTag: L(key).find(f => f.dim === 'dmg' && (!name || f.name === name))!.tag })
const mate = (key: CharacterKey, constellation = 0) => ({ character: char(key, constellation), weapon: weapon(key) })
const arts = (set: ArtifactSetKey, count = 4): ICachedArtifact[] => fixture.artifacts.map((a, i) => ({ ...a, setKey: i < count ? set : 'Adventurer', mainStatVal: getMainStatValue(a.mainStatKey as ICachedArtifact['mainStatKey'], 5, 20), substats: a.substats.map(s => ({ ...s, accurateValue: s.value, rolls: [], efficiency: 0 })) })) as ICachedArtifact[]

describe('0.4.3 attacker-specific defense effects', () => {
  for (const c of [2, 5, 6]) for (const name of ['skill_normal_0', 'skill_chargedCyclicDmg', 'burst']) {
    test(`Mavuika C${c} ${name}: ring debuff applies on bike only at C6`, () => {
      const r = { ...req('Mavuika', name, c), conditionals: [cond('0', 'Mavuika', 'c2FlameForm')] }
      const off = E(r), on = E({ ...r, conditionals: [...r.conditionals, cond('0', 'Mavuika', 'c2RingForm')] })
      expect(on.stats.atk).toBeCloseTo(off.stats.atk, 8)
      expect(on.targetValue / off.targetValue).toBeCloseTo(c >= 6 ? 390 / 350 : 1, 8)
    })
  }
  test('Raiden C2 affects her damage, never teammate damage', () => {
    const r = { ...req('Diluc', 'skill_first'), teammates: [mate('RaidenShogun', 2)] }
    expect(E({ ...r, conditionals: [cond('1', 'RaidenShogun', 'InBurst')] }).targetValue).toBeCloseTo(E(r).targetValue, 8)
    const own = req('RaidenShogun', 'burst', 2)
    expect(E({ ...own, conditionals: [cond('0', 'RaidenShogun', 'InBurst')] }).targetValue / E(own).targetValue).toBeCloseTo(390 / 270, 8)
  })
  for (const name of ['skill_2', 'skill_3', 'burst', 'normal_0']) test(`Yae C6 only affects turrets: ${name}`, () => {
    expect(E(req('YaeMiko', name, 6)).targetValue / E(req('YaeMiko', name, 5)).targetValue).toBeCloseTo(name.startsWith('skill_') ? 390 / 270 : 1, 8)
  })
  test('Nicole C6 A1 works on self as well as the active teammate', () => {
    const cs = ['skillGraceActive', 'a1GuidanceActive'].map(n => cond('0', 'Nicole', n))
    const a = E({ ...req('Nicole', 'skill', 5), conditionals: cs }), b = E({ ...req('Nicole', 'skill', 6), conditionals: cs })
    expect((b.targetValue / a.targetValue) / (b.stats.atk / a.stats.atk)).toBeCloseTo(390 / 310, 8)
  })
  for (const [activeMember, a4] of [['0', false], ['1', false], ['1', true]] as const) test(`Nicole teammate active=${activeMember} A4=${a4}`, () => {
    const conditionals = ['skillGraceActive', 'a1GuidanceActive', ...(a4 ? ['a4NicoleGuidance'] : [])].map(n => cond('1', 'Nicole', n))
    const r = { ...req('Diluc', 'skill_first'), activeMember, conditionals }
    const a = E({ ...r, teammates: [mate('Nicole', 5)] }), b = E({ ...r, teammates: [mate('Nicole', 6)] })
    expect((b.targetValue / a.targetValue) / (b.stats.atk / a.stats.atk)).toBeCloseTo(activeMember === '0' || a4 ? 390 / 310 : 1, 8)
  })
  test('Mavuika ring reduction still buffs teammates below C6', () => {
    const r = { ...req('Diluc', 'skill_first'), teammates: [mate('Mavuika', 2)], conditionals: [cond('1', 'Mavuika', 'c2FlameForm')] }
    expect(E({ ...r, conditionals: [...r.conditionals, cond('1', 'Mavuika', 'c2RingForm')] }).targetValue / E(r).targetValue).toBeCloseTo(390 / 350, 8)
  })
})

describe('0.4.3 flat damage and recipient eligibility', () => {
  for (const c of [0, 2]) for (const name of ['plunging_high', 'plunging_low', 'plunging_dmg', 'skill_first']) test(`Xianyun C${c} teammate ${name}`, () => {
    const r = { ...req('Diluc', name), teammates: [{ ...mate('Xianyun', c), statOverrides: { atk: 3000 } }] }
    const off = E(r), on = E({ ...r, conditionals: [cond('1', 'Xianyun', 'a4HasStacks')] })
    const expected = name === 'plunging_high' || name === 'plunging_low' ? 6000 * (c >= 2 ? 2 : 1) * .9 * 190 / 390 * (1 + off.stats.critRate_ * off.stats.critDMG_) : 0
    expect(on.targetValue - off.targetValue).toBeCloseTo(expected, 6)
  })
  for (const activeMember of ['0', '1'] as const) test(`Nahida EM recipient active=${activeMember}`, () => {
    const r = { ...req('Diluc'), activeMember, customBuffs: { eleMas: 1000 }, teammates: [mate('Nahida')], conditionals: [cond('1', 'Nahida', 'a1ActiveInBurst'), cond('1', 'Nahida', 'partyInBurst')] }
    expect(E(r).stats.eleMas).toBeCloseTo(activeMember === '0' ? 1250 : 1000, 8)
  })
  for (const activeMember of ['0', '1'] as const) test(`Sigewinne only buffs off-field teammate active=${activeMember}`, () => {
    const r = { ...req('Diluc', 'skill_first'), activeMember, teammates: [{ ...mate('Sigewinne'), statOverrides: { hp: 50000 } }] }
    const a = E(r), b = E({ ...r, conditionals: [cond('1', 'Sigewinne', 'a1Conva')] })
    expect(b.targetValue - a.targetValue).toBeCloseTo(activeMember === '0' ? 0 : 786.4246153846153, 6)
  })
})

describe('0.4.3 reaction bonus buckets', () => {
  for (const support of ['Qiqi', 'Diona'] as const) test(`${support} ordinary superconduct bonus`, () => {
    const r = { ...req('RaidenShogun'), teammates: [mate(support, 6)] }
    const base = support === 'Diona' ? [cond('1', support, 'Constellation6', 'higher'), cond('1', support, 'lockStellarRadianceSc', 'on')] : [cond('1', support, 'QiqiLk'), cond('1', support, 'lockStellarRadianceSc', 'on')]
    const a = { ...r, conditionals: base }, b = { ...r, conditionals: [...base, cond('1', support, 'lockRevelation')] }
    const value = (r: Parameters<typeof F>[0]) => F(r).reactions.find(x => x.key === 'superconduct')!.value
    const em = E(a).stats.eleMas
    expect(E(b).stats.eleMas).toBeCloseTo(em, 8)
    expect(value(b) / value(a)).toBeCloseTo(1 + (support === 'Qiqi' ? .5 : .4) / (1 + 16 * em / (2000 + em)), 8)
  })
  test('Nilou bountiful bloom bonus applies to ordinary bloom', () => {
    const r = { ...req('Nahida'), teammates: [{ ...mate('Nilou'), statOverrides: { hp: 60000 } }] }
    const read = (cs: ConditionalInput[]) => F({ ...r, conditionals: cs }).reactions.find(x => x.key === 'bloom')!.value
    expect(read([cond('1', 'Nilou', 'a1AfterSkill')])).toBeGreaterThan(read([]))
  })
  for (const set of ['CrimsonWitchOfFlames', 'ThunderingFury', 'FlowerOfParadiseLost', 'ViridescentVenerer', 'DisenchantmentInDeepShadow'] as const) test(`${set} reaction bonus matches independent scaling`, () => {
    const [key, reaction, bonus] = set === 'CrimsonWitchOfFlames' ? ['Diluc', 'overloaded', .4] as const : set === 'ThunderingFury' ? ['Fischl', 'electrocharged', .4] as const : set === 'FlowerOfParadiseLost' ? ['Nahida', 'bloom', .4] as const : set === 'ViridescentVenerer' ? ['Sucrose', 'swirl_pyro', .6] as const : ['Fischl', 'superconduct', .8] as const
    const r = req(key)
    const a = { ...r, artifacts: arts(set, 2) }, b = { ...r, artifacts: arts(set, 4) }
    const before = F(a).reactions.find(x => x.key === reaction)!.value, after = F(b).reactions.find(x => x.key === reaction)!.value
    const em = E(a).stats.eleMas
    expect(E(b).stats.eleMas).toBeCloseTo(em, 8)
    expect(after / before).toBeCloseTo(1 + bonus / (1 + 16 * em / (2000 + em)), 8)
  })
  test('Thundering Fury aggravate increases only the additive reaction base', () => {
    const r = { ...req('Fischl'), reaction: 'aggravate' as const }
    r.targetTag = L('Fischl').find(f => f.dim === 'dmg' && f.tag.ele === 'electro')!.tag
    const a = { ...r, artifacts: arts('ThunderingFury', 2) }, b = { ...r, artifacts: arts('ThunderingFury', 4) }
    const plain = E({ ...a, reaction: 'none' }).targetValue, base = E(a).targetValue, em = E(a).stats.eleMas
    expect(E(b).targetValue).toBeCloseTo(base + (base - plain) * .2 / (1 + 5 * em / (1200 + em)), 6)
    expect(E({ ...a, customBuffs: { aggravate_dmg_: 20 } }).targetValue).toBeCloseTo(E(b).targetValue, 6)
  })
  for (const [w, key, reaction] of [['BlackmarrowLantern', 'Nahida', 'bloom'], ['ProspectorsShovel', 'RaidenShogun', 'electrocharged']] as const) test(`${w} refinement reaction bonus`, () => {
    const r = req(key), a = { ...r, weapon: { ...r.weapon, key: w, refinement: 1 as const } }, b = { ...a, weapon: { ...a.weapon, refinement: 5 as const } }
    const v = (r: Parameters<typeof F>[0]) => F(r).reactions.find(x => x.key === reaction)!.value
    const em = E(a).stats.eleMas
    expect(E(b).stats.eleMas).toBeCloseTo(em, 8)
    expect(v(b) / v(a)).toBeCloseTo((1 + 16 * em / (2000 + em) + .96) / (1 + 16 * em / (2000 + em) + .48), 8)
  })
  test('Nightweaver team reaction passive reaches bloom', () => {
    const r = { ...req('Nahida'), teammates: [{ ...mate('Barbara'), weapon: { ...weapon('Barbara'), key: 'NightweaversLookingGlass' as const } }] }
    const cs = [cond('1', 'NightweaversLookingGlass', 'afterHydroOrDendro'), cond('1', 'NightweaversLookingGlass', 'afterLunarBloom')]
    const a = F(r).reactions.find(x => x.key === 'bloom')!.value, b = F({ ...r, conditionals: cs }).reactions.find(x => x.key === 'bloom')!.value, em = E(r).stats.eleMas
    expect(b / a).toBeCloseTo(1 + 1.2 / (1 + 16 * em / (2000 + em)), 8)
  })
  test('Mona C1 vaporize is additive to EM scaling, unaffected by ordinary DMG%', () => {
    for (const dmg_ of [0, 100]) {
      const r = { ...req('Diluc', 'skill_first'), reaction: 'vaporize' as const, customBuffs: { eleMas: 200, dmg_ }, teammates: [mate('Mona', 1)] }
      const ratio = E({ ...r, conditionals: [cond('1', 'Mona', 'ProphecyOfSubmersion')] }).targetValue / E(r).targetValue
      expect(ratio).toBeCloseTo(1 + .15 / (1 + 25 / 9 * 200 / 1600), 8)
    }
  })
  test('Nahida C2 bloom has fixed 20% CR and 100% CD', () => {
    const r = { ...req('Nahida', 'skill_press', 2), conditionals: [cond('0', 'Nahida', 'c2Bloom')] }
    const bloom = (r: Parameters<typeof F>[0]) => F(r).reactions.find(x => x.key === 'bloom')!.value
    expect(bloom(r) / bloom({ ...r, conditionals: [] })).toBeCloseTo(1.2, 8)
    expect(bloom({ ...r, critMode: 'crit' }) / bloom({ ...r, critMode: 'nonCrit' })).toBeCloseTo(2, 8)
  })
  test('custom ordinary reaction crit uses its own channel, not ordinary character crit', () => {
    const r = { ...req('Nahida'), customBuffs: { critRate_: 100, critDMG_: 200 } }
    const bloom = (r: Parameters<typeof F>[0]) => F(r).reactions.find(x => x.key === 'bloom')!.value
    const ordinary = bloom(r)
    expect(ordinary).toBeCloseTo(bloom({ ...r, customBuffs: {} }), 8)
    expect(bloom({ ...r, customBuffs: { ...r.customBuffs, bloom_critRate_: 20, bloom_critDMG_: 100 } }) / ordinary).toBeCloseTo(1.2, 8)
  })
  for (const [key, reaction, name, value] of [
    ['Mona', 'electrocharged', 'ProphecyOfSubmersion', 1],
    ['Baizhu', 'bloom', 'a4AfterHeal', 1],
    ['Kaveh', 'bloom', 'afterBurst', 1],
    ['Aino', 'electrocharged', 'c6AfterBurst', 1],
    ['Ifa', 'electrocharged', 'a1Essentials', '40'],
    ['YumemizukiMizuki', 'swirl_pyro', 'skillDream', 1],
  ] as const) test(`${key} ${reaction} bonus reaches reaction damage`, () => {
    const r = { ...req(key === 'Ifa' ? 'Mona' : key, undefined, 6), customBuffs: { eleMas: 200 }, teammates: key === 'Ifa' ? [mate('Ifa', 6)] : [] }
    const read = (cs: ConditionalInput[]) => F({ ...r, conditionals: cs }).reactions.find(x => x.key === reaction)!.value
    expect(read([cond(key === 'Ifa' ? '1' : '0', key, name, value)])).toBeGreaterThan(read([]))
  })
})

test('corrected recipient buffs and defense survive solver detach and mixed reaction frames', () => {
  for (const key of ['Mavuika', 'Diluc'] as const) {
    const base = req(key, key === 'Mavuika' ? 'skill_chargedCyclicDmg' : 'plunging_high', 2)
    const teammates = key === 'Diluc' ? [{ ...mate('Xianyun'), statOverrides: { atk: 3000 } }] : []
    const conditionals = key === 'Diluc' ? [cond('1', 'Xianyun', 'a4HasStacks')] : [cond('0', 'Mavuika', 'c2FlameForm'), cond('0', 'Mavuika', 'c2RingForm')]
    const first = arts('CrimsonWitchOfFlames'), second = arts('ThunderingFury').map(a => ({ ...a, id: a.id + '_b' }))
    const frames = [{ id: 'a', tag: base.targetTag, multiplier: 2, reaction: 'melt' as const }, { id: 'b', tag: base.targetTag, multiplier: 1, reaction: 'vaporize' as const }]
    let maximum = 0
    for (let mask = 0; mask < 32; mask++) maximum = Math.max(maximum, E({ ...base, teammates, conditionals, frames, artifacts: first.map((a, i) => mask & (1 << i) ? second[i]! : a) }).targetValue)
    const result = optimizeArtifactsSync({ ...base, teammates, conditionals, frames, weapon: { ...base.weapon, id: 'test043_weapon' } as ICachedWeapon, allArtifacts: [...first, ...second], allowRainbow: true, topN: 1 })
    expect(result.builds).toHaveLength(1)
    expect(result.builds[0]!.targetValue).toBeCloseTo(maximum, 5)
  }
})
