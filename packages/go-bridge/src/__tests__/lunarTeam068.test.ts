import { expect, test } from 'vitest'
import { getMainStatValue } from '@genshin-optimizer/gi/util'
import { createArtifactStatEvaluator, evaluateCharacterBuild as evaluate, listCharacterFormulas,
  optimizeArtifactsSync, type CharacterKey, type WeaponKey, type LiveTeamSnapshotRequest,
  type TeammateInput, type ICachedArtifact } from '../index'

const weapons: Partial<Record<CharacterKey, WeaponKey>> = {
  Zibai: 'DullBlade', Linnea: 'HuntersBow', Lauma: 'ApprenticesNotes', Nefer: 'ApprenticesNotes',
  Columbina: 'ApprenticesNotes', Xilonen: 'DullBlade', Illuga: 'BeginnersProtector',
  Barbara: 'ApprenticesNotes', Xingqiu: 'DullBlade',
}
function member(key: CharacterKey, constellation = 0): TeammateInput {
  return { character: { key, level: 90, ascension: 6, constellation, talent: { auto: 10, skill: 10, burst: 10 } },
    weapon: { key: weapons[key]!, level: 1, ascension: 0, refinement: 1, location: '', lock: false }, artifacts: [] }
}
function request(key: CharacterKey, name: string, constellation = 0): LiveTeamSnapshotRequest {
  const m = member(key, constellation)
  return { character: m.character, weapon: m.weapon!, artifacts: [],
    targetTag: listCharacterFormulas(key).find(f => f.name === name)!.tag,
    critMode: 'crit', enemy: { level: 90, resistance: 0 } }
}
const cond = (sheet: string, name: string, value: number, src: '0' | '1' = '1') => ({ src, sheet, name, value })
function parity(r: LiveTeamSnapshotRequest) {
  const result = evaluate(r)
  expect(createArtifactStatEvaluator(r).score(r.artifacts)).toBeCloseTo(result.targetValue, 7)
  return result
}

for (const [main, target, support] of [
  ['Zibai', 'skill_stride2Dmg', 'Linnea'],
  ['Columbina', 'skill_lunarcrystallizeDmg', 'Linnea'],
  ['Columbina', 'lunarcrystallize', 'Linnea'],
  ['Nefer', 'skill_shade1Dmg', 'Lauma'],
  ['Columbina', 'skill_lunarbloomDmg', 'Lauma'],
] as const) test(`${support} C6: team elevation is exactly 25% for ${main}:${target}`, () => {
  const r = request(main, target)
  for (const activeMember of ['0', '1'] as const) {
    const before = parity({ ...r, activeMember, teammates: [member(support, 5)] })
    const after = parity({ ...r, activeMember, teammates: [member(support, 6)] })
    expect(after.targetValue / before.targetValue).toBeCloseTo(1.25, 10)
  }
})

for (const [main, target, teammate] of [
  ['Linnea', 'skill_hammerDmg', 'Zibai'], ['Lauma', 'skill_hold2Dmg', 'Nefer'],
] as const) test(`${main} C6: self elevation requires Gleam and never doubles`, () => {
  for (const gleam of [false, true]) {
    const r = { ...request(main, target, 5), teammates: gleam ? [member(teammate)] : [],
      customBuffs: { eleMas: 200 },
      conditionals: main === 'Lauma' ? [cond('Lauma', 'skillVerdantDew', 1, '0')] : [] }
    const before = parity(r), after = parity({ ...r, character: { ...r.character, constellation: 6 } })
    expect(before.targetValue).toBeGreaterThan(0)
    expect(after.targetValue / before.targetValue).toBeCloseTo(gleam ? 1.25 : 1, 10)
  }
})

for (const [support, target] of [['Nefer', 'skill_lunarbloomDmg'], ['Zibai', 'skill_lunarcrystallizeDmg']] as const)
test(`${support} self-only C6 does not become a team elevation`, () => {
  const r = request('Columbina', target)
  expect(parity({ ...r, teammates: [member(support, 6)] }).targetValue)
    .toBeCloseTo(parity({ ...r, teammates: [member(support, 5)] }).targetValue, 8)
})

for (const c of [0, 1, 5, 6]) for (const target of ['skill_stride2Dmg', 'lunarcrystallize'])
test(`Linnea C${c}: shared flat damage enters ${target} once, outside EM scaling`, () => {
  const r = { ...request('Zibai', target), teammates: [member('Linnea', c)], customBuffs: { eleMas: 500 } }
  const before = parity(r)
  const after = parity({ ...r, conditionals: [cond('Linnea', 'c1TeamStacks', 1)] })
  const supportDef = evaluate(request('Linnea', 'skill_hammerDmg', c)).stats.def
  // C1 = 75% DEF; C6 consumes twice the stacks with the 0.75 per-stack factor.
  const flat = c < 1 ? 0 : supportDef * .75 * (c >= 6 ? 2 * .75 : 1)
  const expected = flat * (1 + after.stats.critDMG_) * (c >= 6 ? 1.25 : 1)
  expect(after.targetValue - before.targetValue).toBeCloseTo(expected, 7)
})

test('Linnea hammer receives the team charge once; Lumi crush replaces it and preserves stack count', () => {
  for (const c of [1, 6]) {
    const supportDef = evaluate(request('Linnea', 'skill_hammerDmg', c)).stats.def
    for (const target of ['skill_hammerDmg', 'skill_crushDmg']) {
      const r = { ...request('Linnea', target, c), teammates: [member('Zibai')] }
      const before = parity(r)
      const on = parity({ ...r, conditionals: [cond('Linnea', 'c1TeamStacks', 1, '0')] })
      const expected = target === 'skill_crushDmg' ? 0 : supportDef * .75 * (c === 6 ? 1.5 : 1) * (1 + on.stats.critDMG_) * (c === 6 ? 1.25 : 1)
      expect(on.targetValue - before.targetValue).toBeCloseTo(expected, 7)
      if (target === 'skill_crushDmg') {
        const charged = parity({ ...r, conditionals: [cond('Linnea', 'c1LumiStacks', 3, '0')] })
        const both = parity({ ...r, conditionals: [cond('Linnea', 'c1LumiStacks', 3, '0'), cond('Linnea', 'c1TeamStacks', 1, '0')] })
        expect(both.targetValue).toBeCloseTo(charged.targetValue, 8)
        expect(charged.targetValue - before.targetValue).toBeCloseTo(
          3 * 1.5 * supportDef * (c === 6 ? .75 : 1) * (1 + charged.stats.critDMG_) * (c === 6 ? 1.25 : 1), 7)
      }
    }
  }
})

test('Illuga Q/A4 are direct-only: boost stride but not ordinary lunar crystallize; active target only', () => {
  for (const target of ['skill_stride2Dmg', 'lunarcrystallize']) for (const activeMember of ['0', '1'] as const) {
    const r = { ...request('Zibai', target), activeMember, teammates: [member('Illuga')] }
    const before = parity(r), after = parity({ ...r, conditionals: [cond('Illuga', 'burstSong', 1)] })
    if (target === 'skill_stride2Dmg' && activeMember === '0') expect(after.targetValue).toBeGreaterThan(before.targetValue)
    else expect(after.targetValue).toBeCloseTo(before.targetValue, 8)
  }
})

test('Xilonen three-Geo: C0/C1 Nightsoul geo sampler is on-field only; C2 stays active off-field', () => {
  for (const c of [0, 1, 2]) for (const activeMember of ['0', '1'] as const) {
    const r = { ...request('Zibai', 'skill_stride2Dmg'), activeMember,
      teammates: [member('Xilonen', c), member('Linnea'), member('Columbina')] }
    const before = parity({ ...r, teammates: [member('Xilonen'), member('Linnea'), member('Columbina')] })
    const after = parity({ ...r, conditionals: [cond('Xilonen', 'nsBlessing', 1), cond('Xilonen', 'sourceActive', 1)] })
    // At level 10: -36% RES. Enemy 0% -> negative-RES multiplier 1.18.
    expect(after.targetValue / before.targetValue).toBeCloseTo(c >= 2 || activeMember === '1' ? 1.18 : 1, 10)
  }
})

test('Xilonen full sampler persists with two PHEC sources, but not with three converted geo samples', () => {
  for (const phec of [1, 2, 3]) {
    const mates = phec === 1 ? [member('Xilonen'), member('Linnea'), member('Columbina')]
      : phec === 2 ? [member('Xilonen'), member('Barbara'), member('Xingqiu')]
      : [member('Xilonen'), member('Barbara'), member('Xingqiu')]
    const r = { ...request(phec === 3 ? 'Columbina' : 'Zibai', phec === 3 ? 'skill_lunarcrystallizeDmg' : 'skill_stride2Dmg'), teammates: mates }
    const before = parity(r), after = parity({ ...r, conditionals: [cond('Xilonen', 'sourceActive', 1)] })
    expect(after.targetValue / before.targetValue).toBeCloseTo(phec === 2 ? 1.18 : 1, 10)
  }
})

test('Xilonen C2 ordinary geo DMG bonus never leaks into lunar crystallize', () => {
  const r = { ...request('Zibai', 'skill_stride2Dmg'), teammates: [member('Xilonen'), member('Barbara'), member('Xingqiu')],
    conditionals: [cond('Xilonen', 'sourceActive', 1)] }
  expect(parity({ ...r, teammates: [member('Xilonen', 2), member('Barbara'), member('Xingqiu')] }).targetValue)
    .toBeCloseTo(parity(r).targetValue, 8)
})

test('corrected lunar team buffs rank legal artifact candidates like exhaustive evaluation', () => {
  const r = { ...request('Zibai', 'skill_stride2Dmg'), teammates: [member('Linnea', 6), member('Xilonen', 1), member('Columbina')],
    conditionals: [cond('Linnea', 'c1TeamStacks', 1), { src: '2' as const, sheet: 'Xilonen', name: 'nsBlessing', value: 1 }] }
  const artifacts: ICachedArtifact[] = (['flower', 'plume', 'sands', 'goblet', 'circlet'] as const).flatMap(slotKey => [0, 1].map(n => ({
    id: `${slotKey}-${n}`, setKey: 'GladiatorsFinale' as const, slotKey, rarity: 5 as const, level: 20,
    mainStatKey: slotKey === 'flower' ? 'hp' as const : slotKey === 'plume' ? 'atk' as const : 'def_' as const,
    mainStatVal: getMainStatValue(slotKey === 'flower' ? 'hp' : slotKey === 'plume' ? 'atk' : 'def_', 5, 20),
    substats: [{ key: 'critDMG_' as const, value: n ? 14 : 7 }, { key: 'eleMas' as const, value: n ? 19 : 40 }]
      .map(s => ({ ...s, accurateValue: s.value, rolls: [], efficiency: 0 })),
    unactivatedSubstats: [], location: '', lock: false,
  })))
  const expected = Array.from({ length: 32 }, (_, mask) => {
    const arts = Array.from({ length: 5 }, (_, i) => artifacts[i * 2 + ((mask >> i) & 1)]!)
    return evaluate({ ...r, artifacts: arts }).targetValue
  }).sort((a, b) => b - a)
  const result = optimizeArtifactsSync({ ...r, weapon: { ...r.weapon, id: 'test-weapon' }, allArtifacts: artifacts, allowRainbow: true, topN: 3 })
  expect(result.builds).toHaveLength(3)
  result.builds.forEach((build, i) => expect(build.targetValue).toBeCloseTo(expected[i]!, 6))
})
