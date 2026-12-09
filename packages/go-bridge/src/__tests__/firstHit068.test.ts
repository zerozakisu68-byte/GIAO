import { expect, test } from 'vitest'
import { createArtifactStatEvaluator, evaluateCharacterBuild as evaluate, getSheetLocalizedConditionals,
  listCharacterFormulas, optimizeArtifactsSync, type LiveTeamSnapshotRequest, type ICachedArtifact } from '../index'

const names = { Zibai: ['skill_stride2Dmg', 'skill_stride2FirstDmg'], Kinich: ['skill_cannon', 'skill_cannonFirstDmg'] } as const
function request(key: keyof typeof names, c: number, first = false): LiveTeamSnapshotRequest {
  return { character: { key, level: 90, ascension: 6, constellation: c, talent: { auto: 10, skill: 10, burst: 10 } },
    weapon: { key: key === 'Zibai' ? 'DullBlade' : 'WasterGreatsword', level: 1, ascension: 0, refinement: 1, location: '', lock: false },
    artifacts: [], critMode: 'nonCrit', targetTag: listCharacterFormulas(key).find(f => f.name === names[key][first ? 1 : 0])!.tag }
}
for (const key of ['Zibai', 'Kinich'] as const) for (const c of [0, 1, 2, 6])
test(`${key} C${c}: first and normal targets coexist and mixed frames do not share the first-hit buff`, () => {
  const normal = request(key, c), first = request(key, c, true)
  const a = evaluate(normal), b = evaluate(first)
  const unlocked = c >= (key === 'Zibai' ? 1 : 2)
  const ratio = !unlocked ? 1 : key === 'Kinich' ? 2 : 1 + 2.2 / (1 + 6 * a.stats.eleMas / (a.stats.eleMas + 2000))
  expect(a.targetValue).toBeGreaterThan(0)
  expect(b.targetValue / a.targetValue).toBeCloseTo(ratio, 9)
  for (const critMode of ['avg', 'crit', 'nonCrit'] as const) {
    const r = { ...normal, critMode, frames: [
      { id: 'first', tag: first.targetTag, multiplier: 1 },
      { id: 'normal', tag: normal.targetTag, multiplier: 3 },
    ] }
    const expected = evaluate({ ...first, critMode }).targetValue + 3 * evaluate({ ...normal, critMode }).targetValue
    expect(evaluate(r).targetValue).toBeCloseTo(expected, 7)
    expect(createArtifactStatEvaluator(r).score([])).toBeCloseTo(expected, 7)
  }
  const legacy = { src: '0' as const, sheet: key, name: key === 'Kinich' ? 'c2FirstHit' : 'c1FirstStride', value: 1 }
  expect(evaluate({ ...normal, conditionals: [legacy] }).targetValue).toBeCloseTo(a.targetValue, 8)
  expect(evaluate({ ...first, conditionals: [legacy] }).targetValue).toBeCloseTo(b.targetValue, 8)
  expect(getSheetLocalizedConditionals(key).some(d => d.name === legacy.name)).toBe(false)
})

for (const key of ['Zibai', 'Kinich'] as const)
test(`${key}: first-hit mixed target solver matches an independent exhaustive ranking`, () => {
  const r = request(key, 2), first = request(key, 2, true)
  const artifacts: ICachedArtifact[] = (['flower', 'plume', 'sands', 'goblet', 'circlet'] as const).flatMap(slotKey => [0, 1].map(n => ({
    id: `${slotKey}-${n}`, setKey: 'GladiatorsFinale' as const, slotKey, rarity: 5 as const, level: 20,
    mainStatKey: slotKey === 'flower' ? 'hp' as const : slotKey === 'plume' ? 'atk' as const : 'atk_' as const,
    mainStatVal: 0, substats: [{ key: 'critDMG_' as const, value: n ? 14 : 7, accurateValue: n ? 14 : 7, rolls: [], efficiency: 0 }],
    unactivatedSubstats: [], location: '', lock: false,
  })))
  const mixed = { ...r, critMode: 'crit' as const, frames: [{ id: 'first', tag: first.targetTag, multiplier: 1 }, { id: 'normal', tag: r.targetTag, multiplier: 3 }] }
  const expected = Array.from({ length: 32 }, (_, mask) => {
    const selected = Array.from({ length: 5 }, (_, i) => artifacts[i * 2 + ((mask >> i) & 1)]!)
    return evaluate({ ...first, artifacts: selected, critMode: 'crit' }).targetValue + 3 * evaluate({ ...r, artifacts: selected, critMode: 'crit' }).targetValue
  }).sort((a, b) => b - a)
  const result = optimizeArtifactsSync({ ...mixed, weapon: { ...r.weapon, id: 'test' }, allArtifacts: artifacts, allowRainbow: true, topN: 3 })
  expect(result.builds).toHaveLength(3)
  result.builds.forEach((build, i) => expect(build.targetValue).toBeCloseTo(expected[i]!, 7))
})
