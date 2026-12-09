import { describe, expect, test } from 'vitest'
import type { CharacterKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import type { ICharacter, IWeapon } from '@genshin-optimizer/gi/good'
import {
  evaluateCharacterBuild as E,
  evaluateFullDamageSheet as F,
  listCharacterFormulas as L,
  getGameNames,
  type ConditionalInput,
} from '../index'

const char = (key: CharacterKey, constellation = 0, level = 90): ICharacter => ({
  key,
  level,
  ascension: level >= 80 ? 6 : 0,
  constellation,
  talent: { auto: 9, skill: 9, burst: 9 },
})
const weapon = (key: CharacterKey): IWeapon => ({
  key: ({
    sword: 'FavoniusSword',
    claymore: 'FavoniusGreatsword',
    polearm: 'FavoniusLance',
    bow: 'FavoniusWarbow',
    catalyst: 'FavoniusCodex',
  } as Record<string, WeaponKey>)[getGameNames().characters[key]!.weaponType]!,
  level: 90,
  ascension: 6,
  refinement: 1,
  location: '',
  lock: false,
})
const cond = (
  src: ConditionalInput['src'],
  sheet: string,
  name: string,
  value: number | string = 1,
): ConditionalInput => ({ src, sheet, name, value })
const req = (key: CharacterKey, name?: string, constellation = 0, level = 90) => ({
  character: char(key, constellation, level),
  weapon: weapon(key),
  artifacts: [],
  targetTag: L(key).find((f) => f.dim === 'dmg' && (!name || f.name === name))!.tag,
})
const mate = (key: CharacterKey, constellation = 0) => ({
  character: char(key, constellation),
  weapon: weapon(key),
})

describe('P0 transformative reactions', () => {
  test('overloaded uses 5.2 multiplier and responds to RES', () => {
    const base = { ...req('Fischl'), enemy: { level: 100, resistance: 0.1 } }
    const highRes = { ...req('Fischl'), enemy: { level: 100, resistance: 0.7 } }
    const v10 = F(base).reactions.find((r) => r.key === 'overloaded')!.value
    const v70 = F(highRes).reactions.find((r) => r.key === 'overloaded')!.value
    // Level 90, 0 EM, multi 2.75 × lvlMulti × postRes(10%) → ~3581
    expect(v10).toBeCloseTo(2.75 * 1446.8535 * 0.9, 0)
    expect(v70).toBeCloseTo(2.75 * 1446.8535 * 0.3, 0)
    expect(v70).toBeLessThan(v10 * 0.55)
    expect(v70).toBeGreaterThan(0)
  })

  test('aggravate stays finite at level 95/100', () => {
    for (const level of [90, 95, 100]) {
      const sheet = F({ ...req('Fischl', undefined, 0, level), reaction: 'aggravate' })
      expect(Number.isFinite(sheet.targetValue)).toBe(true)
      expect(sheet.targetValue).toBeGreaterThan(0)
    }
    const skill = L('Fischl').find(f => f.group === 'skill' && f.dim === 'dmg')!
    const added = [90, 95, 100].map(level => {
      const base = { ...req('Fischl', undefined, 0, level), targetTag: skill.tag, critMode: 'nonCrit' as const }
      return E({ ...base, reaction: 'aggravate' }).targetValue - E({ ...base, reaction: 'none' }).targetValue
    })
    expect(added[0]).toBeGreaterThan(0)
    expect(added[1]).toBeGreaterThan(added[0]!)
    expect(added[2]).toBeGreaterThan(added[1]!)
  })
})

describe('P1 Raiden C2 / Musou Isshin scope', () => {
  test('C2 boosts Musou listings and burst, not skill coordinated hits', () => {
    const burst = req('RaidenShogun', 'burst', 2)
    const hit1 = req('RaidenShogun', 'burst_hit1', 2)
    const skill = req('RaidenShogun', 'skill', 2)
    const coor = req('RaidenShogun', 'skill_coorDmg', 2)
    const on = [cond('0', 'RaidenShogun', 'InBurst')]
    expect(E({ ...burst, conditionals: on }).targetValue / E(burst).targetValue).toBeCloseTo(390 / 270, 6)
    expect(E({ ...hit1, conditionals: on }).targetValue / E(hit1).targetValue).toBeCloseTo(390 / 270, 6)
    expect(E({ ...skill, conditionals: on }).targetValue).toBeCloseTo(E(skill).targetValue, 6)
    expect(E({ ...coor, conditionals: on }).targetValue).toBeCloseTo(E(coor).targetValue, 6)
  })

  test('Xianyun plunge base buff does not apply to Raiden Musou plunge', () => {
    const r = {
      ...req('RaidenShogun', 'burst_plungeHigh', 0),
      teammates: [{ ...mate('Xianyun'), statOverrides: { atk: 3000 } }],
      conditionals: [cond('0', 'RaidenShogun', 'InBurst'), cond('1', 'Xianyun', 'a4HasStacks')],
    }
    const off = E({
      ...req('RaidenShogun', 'burst_plungeHigh', 0),
      teammates: [{ ...mate('Xianyun'), statOverrides: { atk: 3000 } }],
      conditionals: [cond('0', 'RaidenShogun', 'InBurst')],
    })
    expect(E(r).targetValue).toBeCloseTo(off.targetValue, 6)
  })
})

describe('P1 resonance full-party gate', () => {
  test('pyro resonance ATK% only with 4 members', () => {
    const duo = { ...req('Diluc'), teammates: [mate('Amber')] }
    const full = {
      ...req('Diluc'),
      teammates: [mate('Amber'), mate('Barbara'), mate('Lisa')],
    }
    const duoAtk = E(duo).stats.atk
    const fullAtk = E(full).stats.atk
    // Same two pyro characters; only the full party should gain +25% ATK resonance.
    expect(fullAtk / duoAtk).toBeCloseTo(1.25, 5)
  })
})

describe('P1 lunar transformative uses trigger panel', () => {
  test('lunar-charged level table matches keymap at 95/100 and stays finite', () => {
    const team = [mate('Aino'), mate('Ineffa'), mate('Zhongli')]
    for (const level of [90, 95, 100]) {
      const sheet = F({
        character: char('Neuvillette', 0, level),
        weapon: weapon('Neuvillette'),
        artifacts: [],
        teammates: team,
        targetTag: L('Neuvillette').find((f) => f.dim === 'dmg')!.tag,
      })
      // The focused Hydro character is the trigger in this preview.
      const lunar = sheet.reactions.find((r) => r.key === 'lunarcharged')
      expect(lunar).toBeDefined()
      expect(lunar!.value).toBeGreaterThan(0)
      expect(Number.isFinite(lunar!.value)).toBe(true)
    }
  })

  test('off-element focus uses the eligible teammate panel for both custom target and reaction row', () => {
    const values = [90, 95, 100].map(level => {
      const base = { ...req('Bennett'), teammates: [
        { character: char('Ineffa', 0, level), weapon: weapon('Ineffa') }, mate('Aino'), mate('Zhongli'),
      ] }
      const lunar = F(base).reactions.find(r => r.key === 'lunarcharged')
      expect(lunar).toBeDefined()
      expect(lunar!.value).toBeGreaterThan(0)
      const target = { et: 'own', sheet: 'custom', qt: 'misc', name: 'lunarcharged' } as const
      expect(E({ ...base, targetTag: target }).targetValue).toBeCloseTo(lunar!.value, 7)
      expect(F({ ...base, customBuffs: { eleMas: 900 } }).reactions.find(r => r.key === 'lunarcharged')!.value)
        .toBeCloseTo(lunar!.value, 7)
      return lunar!.value
    })
    expect(values[1]).toBeGreaterThan(values[0]!)
    expect(values[2]).toBeGreaterThan(values[1]!)
  })
})
