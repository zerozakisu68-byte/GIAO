import { createRequire } from 'node:module'
import path from 'node:path'
import { afterAll, expect, test } from 'vitest'
import { evaluateLiveTeamSnapshot, getGameNames, getSheetLocalizedConditionals, listCharacterFormulas, optimizeArtifactsSync, registerBetaPack,
  type CharacterKey, type ConditionalInput, type ICachedArtifact, type ICharacter, type IWeapon, type LiveTeamSnapshotRequest, type WeaponKey } from '../index'
import fixture from './fixtures/durin-go-dark-pyro-cup.json'

const mod = createRequire(import.meta.url)(path.resolve(__dirname, '../../../../beta/pack.cjs'))
registerBetaPack(mod?.default?.default ?? mod?.default ?? mod)
afterAll(() => registerBetaPack(null))
const names = getGameNames()
const character = (key: string, constellation = 6): ICharacter => ({ key: key as CharacterKey, level: 90, ascension: 6, constellation, talent: { auto: 9, skill: 9, burst: 9 } })
const weapon = (key: string): IWeapon => ({ key: ({ sword: 'FavoniusSword', claymore: 'FavoniusGreatsword', polearm: 'FavoniusLance', bow: 'FavoniusWarbow', catalyst: 'FavoniusCodex' } as Record<string, WeaponKey>)[names.characters[key]!.weaponType]!, level: 90, ascension: 6, refinement: 1, location: '', lock: false })
const target = (key: string) => listCharacterFormulas(key as CharacterKey).find(f => f.dim === 'dmg')!.tag
const cond = (src: ConditionalInput['src'], sheet: string, name: string, value: string | number): ConditionalInput => ({ src, sheet, name, value })
const guard = (c = 6): LiveTeamSnapshotRequest => ({ character: character('Sandrone'), weapon: weapon('Sandrone'), artifacts: [], targetTag: target('Sandrone'), teammates: [{ character: character('Danica', c), weapon: weapon('Danica') }], conditionals: [cond('1', 'Danica', 'form', 'guard')] })
const enhanced = (r: LiveTeamSnapshotRequest): LiveTeamSnapshotRequest => ({ ...r, conditionals: [...r.conditionals ?? [], cond('1', 'Danica', 'qEnhanced', 1)] })

for (const [c, ratio, cap] of [[0, .095, 380], [1, .19, 760], [3, .2236, 894.4], [6, .2236, 894.4]]) {
  test(`Danica C${c} Guard Q gives the same finite, nonrecursive flat ATK to self and teammate`, () => {
    const r = guard(c), off = evaluateLiveTeamSnapshot(r), on = evaluateLiveTeamSnapshot(enhanced(r))
    const expected = Math.min(off.teammateStats[0]!.atk * ratio!, cap!)
    expect(on.stats.atk - off.stats.atk).toBeCloseTo(expected, 7)
    expect(on.teammateStats[0]!.atk - off.teammateStats[0]!.atk).toBeCloseTo(expected, 7)
    expect(Number.isFinite(on.targetValue)).toBe(true)
  })
  test(`Danica C${c} Guard Q respects the talent/constellation cap at high ATK`, () => {
    const r = guard(c)
    r.teammates![0]!.statOverrides = { baseAtk: 20000 }
    const off = evaluateLiveTeamSnapshot(r), on = evaluateLiveTeamSnapshot(enhanced(r))
    expect(on.stats.atk - off.stats.atk).toBeCloseTo(cap!, 6)
    expect(on.teammateStats[0]!.atk - off.teammateStats[0]!.atk).toBeCloseTo(cap!, 6)
  })
}
test('Guard Q previews work in both inactive and active states', () => {
  const r = { ...guard(), probeConditionals: [{ key: 'guardQ', src: '1' as const, sheet: 'Danica', name: 'qEnhanced', previewValue: 1 }] }
  const off = evaluateLiveTeamSnapshot(r), on = evaluateLiveTeamSnapshot(enhanced(r))
  expect(off.buffImpacts.guardQ!.active).toBe(false); expect(on.buffImpacts.guardQ!.active).toBe(true)
  expect(off.buffImpacts.guardQ!.statDeltas.find(d => d.stat === 'atk')!.delta).toBeGreaterThan(0)
  expect(on.buffImpacts.guardQ!.statDeltas.find(d => d.stat === 'atk')!.delta).toBeCloseTo(off.buffImpacts.guardQ!.statDeltas.find(d => d.stat === 'atk')!.delta, 7)
})

const loggedConditions: Record<string, Array<[string, string | number]>> = {
  Sandrone: [['a0StellarRadianceSc', 'on'], ['a1Tactics', 10], ['a1Decoding', 1]],
  Odette: [['a0StellarRadiance', 'sc'], ['a1TeamSplendor', 6]],
  Anastasya: [['blessing', 'mercy'], ['qBuffActive', 1], ['honorMode', 'auto']],
  Danica: [['anchorActive', 1], ['gleamStellarConduct', 1], ['form', 'guard'], ['qEnhanced', 1]],
}
for (const focus of ['Sandrone', 'Odette', 'Anastasya', 'Danica']) test(`reported four-person team evaluates with ${focus} as the focused character`, () => {
  const keys = [focus, ...['Sandrone', 'Odette', 'Anastasya', 'Danica'].filter(k => k !== focus)]
  const r = evaluateLiveTeamSnapshot({ character: character(focus), weapon: weapon(focus), artifacts: [], targetTag: target(focus), teammates: keys.slice(1).map(k => ({ character: character(k), weapon: weapon(k) })), conditionals: keys.flatMap((k, i) => loggedConditions[k]!.map(([name, value]) => cond(String(i) as ConditionalInput['src'], k, name, value))) })
  expect([r.targetValue, r.stats.atk, ...r.teammateStats.map(m => m.atk)].every(Number.isFinite)).toBe(true)
})
test('Guard Q optimizer returns one best set, matching direct evaluation of those pieces', () => {
  const r = enhanced(guard()), allArtifacts = fixture.artifacts.map(a => ({ ...a, location: '' })) as unknown as ICachedArtifact[]
  const solved = optimizeArtifactsSync({ ...r, weapon: { ...r.weapon, id: 'test' }, allArtifacts, allowRainbow5: true, topN: 1, excludeTeammateArtifacts: false })
  expect(solved.builds).toHaveLength(1)
  const ids = new Set(Object.values(solved.builds[0]!.artifactIds))
  expect(solved.builds[0]!.targetValue).toBeCloseTo(evaluateLiveTeamSnapshot({ ...r, artifacts: allArtifacts.filter(a => ids.has(a.id)) }).targetValue, 7)
})

function activeConditions(key: string, src: ConditionalInput['src']): ConditionalInput[] {
  return getSheetLocalizedConditionals(key).map(d => cond(src, key, d.name,
    d.type === 'list' ? d.list?.find(v => !['0', 'none', ''].includes(v)) ?? 0 : d.type === 'num' ? d.max ?? 1 : 1))
}
const auditKeys = Object.keys(names.characters).filter(k => listCharacterFormulas(k as CharacterKey).some(f => f.dim === 'dmg'))
for (const [key, element, mismatch] of [['Danica', 'electro', 'cryo'], ['Anastasya', 'cryo', 'electro']] as const) {
  for (const asTeammate of [false, true]) test(`${key} as ${asTeammate ? 'teammate' : 'focus'}: Sucrose A1 reads the Beta element and grants only the matching 50 EM`, () => {
    const main = asTeammate ? 'Diluc' : key
    const mates: string[] = asTeammate ? [key, 'Sucrose'] : ['Sucrose']
    const src = String(mates.length) as ConditionalInput['src']
    const r: LiveTeamSnapshotRequest = { character: character(main, 0), weapon: weapon(main), artifacts: [], targetTag: target(main), teammates: mates.map(k => ({ character: character(k, 0), weapon: weapon(k) })) }
    const read = (conditionals: ConditionalInput[]) => {
      const result = evaluateLiveTeamSnapshot({ ...r, conditionals })
      return asTeammate ? result.teammateStats[0]!.eleMas : result.stats.eleMas
    }
    const off = read([])
    expect(read([cond(src, 'Sucrose', `swirl${element}`, 1)]) - off).toBeCloseTo(50, 7)
    expect(read([cond(src, 'Sucrose', `swirl${mismatch}`, 1)]) - off).toBeCloseTo(0, 7)
  })
}
test.each(auditKeys)('%s: active character conditions and conversion supports produce finite stats without recursive formulas', key => {
  const mates = (['Iansan', 'Nicole', 'Nahida', 'Sucrose'] as CharacterKey[]).filter(k => k !== key).slice(0, 3)
  const r = evaluateLiveTeamSnapshot({ character: character(key), weapon: weapon(key), artifacts: [], targetTag: target(key), teammates: mates.map(k => ({ character: character(k), weapon: weapon(k) })), conditionals: [...activeConditions(key, '0'), ...mates.flatMap((k, i) => activeConditions(k, String(i + 1) as ConditionalInput['src']))] })
  expect([r.targetValue, r.stats.atk, r.stats.hp, r.stats.def, r.stats.eleMas, ...r.teammateStats.flatMap(m => [m.atk, m.eleMas])].every(Number.isFinite)).toBe(true)
})
for (const key of ['MakhairaAquamarine', 'WanderingEvenstar', 'XiphosMoonlight', 'KeyOfKhajNisut', 'StaffOfHoma', 'StaffOfTheScarletSands', 'PrimordialJadeCutter'] as WeaponKey[]) test(`${key}: weapon conversion remains finite alongside Guard Q and EM-sharing supports`, () => {
  const type = names.weapons[key]!.weaponType
  const main = ({ claymore: 'Danica', sword: 'KaedeharaKazuha', polearm: 'Cyno', catalyst: 'Nahida', bow: 'Diona' } as Record<string, string>)[type]!
  const mates = ['Danica', 'Nahida', 'Sucrose', 'Iansan'].filter(k => k !== main).slice(0, 3)
  const keys = [main, ...mates]
  const conditions = keys.flatMap((k, i) => activeConditions(k, String(i) as ConditionalInput['src']))
  const di = keys.indexOf('Danica')
  // Replace the list choice explicitly to test the previously failing Guard path.
  const cs = conditions.filter(c => !(c.sheet === 'Danica' && c.name === 'form')); cs.push(cond(String(di) as ConditionalInput['src'], 'Danica', 'form', 'guard'))
  const r = evaluateLiveTeamSnapshot({ character: character(main), weapon: { ...weapon(main), key }, artifacts: [], targetTag: target(main), teammates: mates.map(k => ({ character: character(k), weapon: weapon(k) })), conditionals: [...cs, ...activeConditions(key, '0')] })
  expect([r.targetValue, r.stats.atk, r.stats.eleMas, r.stats.enerRech_, ...r.teammateStats.map(m => m.atk)].every(Number.isFinite)).toBe(true)
})
