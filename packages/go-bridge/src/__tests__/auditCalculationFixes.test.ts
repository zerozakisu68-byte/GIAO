import { expect, test } from 'vitest'
import { compareArtifactSetSwaps, createArtifactStatEvaluator, evaluateCharacterBuild, getCondCatalog, listCharacterFormulas,
  type ICachedArtifact, type LiveTeamSnapshotRequest } from '../index'

function request(key: 'Alhaitham' | 'Diluc'): LiveTeamSnapshotRequest {
  return { character: { key, level: 90, ascension: 6, constellation: 0, talent: { auto: 10, skill: 10, burst: 10 } },
    weapon: { key: key === 'Diluc' ? 'WasterGreatsword' : 'DullBlade', level: 1, ascension: 0, refinement: 1, location: '', lock: false },
    artifacts: [], targetTag: listCharacterFormulas(key).find(f => f.dim === 'dmg' && f.group === (key === 'Diluc' ? 'normal' : 'skill'))!.tag,
    critMode: 'nonCrit', enemy: { level: 90, resistance: 0 } }
}

test('Alhaitham distinguishes off from zero mirrors, including C6, with independent C4 bonus expectations', () => {
  const base = request('Alhaitham')
  const original = evaluateCharacterBuild(base)
  expect(original.stats.dendro_dmg_).toBeCloseTo(.288, 10)
  expect(original.stats.eleMas).toBe(0)
  for (const constellation of [0, 3, 4, 5, 6]) for (const consumed of [0, 1, 2, 3]) {
    const r = { ...base, character: { ...base.character, constellation }, conditionals: [{ src: '0' as const, sheet: 'Alhaitham', name: 'mirrorsConsumed', value: consumed ? String(consumed) : 'zero' }] }
    const actual = evaluateCharacterBuild(r)
    const bonus = constellation < 4 ? 0 : .1 * (constellation === 6 ? 3 : 3 - consumed)
    expect(actual.stats.dendro_dmg_ - original.stats.dendro_dmg_).toBeCloseTo(bonus, 10)
    expect(actual.stats.eleMas).toBe(original.stats.eleMas)
    expect(createArtifactStatEvaluator(r).score([])).toBeCloseTo(actual.targetValue, 8)
  }
  for (const off of ['', 0, '0']) expect(evaluateCharacterBuild({ ...base, character: { ...base.character, constellation: 6 },
    conditionals: [{ src: '0', sheet: 'Alhaitham', name: 'mirrorsConsumed', value: off }] }).stats.dendro_dmg_).toBe(original.stats.dendro_dmg_)
  const def = getCondCatalog().Alhaitham.mirrorsConsumed
  expect(def.type).toBe('list')
  expect(def.optionLabels?.zero.chs).toContain('0')
})

test('Alhaitham C4 grants EM only to other members, regardless of which member is active', () => {
  const main = request('Diluc'), mate = request('Alhaitham')
  for (const constellation of [0, 4, 6]) for (const consumed of [0, 1, 2, 3]) for (const activeMember of ['0', '1'] as const) {
    const r = { ...main, activeMember, teammates: [{ character: { ...mate.character, constellation }, weapon: mate.weapon, artifacts: [] }],
      conditionals: [{ src: '1' as const, sheet: 'Alhaitham', name: 'mirrorsConsumed', value: consumed ? String(consumed) : 'zero' }] }
    expect(evaluateCharacterBuild(r).stats.eleMas).toBe(constellation >= 4 ? 30 * consumed : 0)
  }
})

test('set-only placeholders add no HP, ATK or percent main stats to incomplete builds', () => {
  const req = request('Diluc'), original = evaluateCharacterBuild(req)
  const result = compareArtifactSetSwaps({ ...req, rebalanceCrit: 'none', candidates: [
    { id: 'two', kind: '2+2', set2A: 'GladiatorsFinale', set2B: 'GladiatorsFinale' },
    { id: 'four', kind: '4pc', set4: 'GladiatorsFinale' },
  ] })
  // No artifacts: total ATK equals base ATK. Gladiator 2pc adds 18%; 4pc adds 35% normal DMG.
  expect(result.entries.find(r => r.set2A)?.targetValue).toBeCloseTo(original.targetValue * 1.18, 8)
  expect(result.entries.find(r => r.set4)?.targetValue).toBeCloseTo(original.targetValue * 1.18 * 1.35, 8)
})

test('single 2pc never inherits original 4pc, through candidate and custom modes, preserving input artifacts', () => {
  const req = request('Diluc')
  const artifacts: ICachedArtifact[] = (['flower', 'plume', 'sands', 'goblet', 'circlet'] as const).map((slotKey, i) => ({
    id: `a${i}`, slotKey, setKey: 'GladiatorsFinale', rarity: 5, level: 20, mainStatKey: slotKey === 'flower' ? 'hp' : slotKey === 'plume' ? 'atk' : 'atk_',
    mainStatVal: 0, location: '', lock: false, substats: [], unactivatedSubstats: [],
  }))
  const before = structuredClone(artifacts)
  const original = evaluateCharacterBuild({ ...req, artifacts })
  for (const mode of ['candidates', 'custom'] as const) {
    const result = compareArtifactSetSwaps({ ...req, artifacts, rebalanceCrit: 'none', mode,
      ...(mode === 'custom' ? { targetSet2A: 'GladiatorsFinale' as const } : { candidates: [{ id: 'two', kind: '2+2' as const, set2A: 'GladiatorsFinale' as const, set2B: 'GladiatorsFinale' as const }] }) })
    expect(result.entries[0]!.targetValue).toBeCloseTo(original.targetValue / 1.35, 8)
  }
  expect(artifacts).toEqual(before)
})
