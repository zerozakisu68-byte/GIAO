import { expect, test } from 'vitest'
import { createRequire } from 'node:module'
import { registerBetaPack, getGameNames, getSheetLocalizedConditionals } from '../index'
import { compareInvestments, compareInvestmentsAsync, runOptimizeWorksChunk, createOptimizePreparationCache, prepareOptimizeShardPlan, listCharacterFormulas,
  type ICachedArtifact, type InvestmentRequest, type OptimizeArtifactsRequest } from '../index'
import fixture from './fixtures/durin-go-dark-pyro-cup.json'
function request(): InvestmentRequest {
  const character: InvestmentRequest['live']['character'] = { key: 'Diluc', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } }
  const weapon: InvestmentRequest['live']['weapon'] = { key: 'FavoniusGreatsword', level: 90, ascension: 6, refinement: 1, location: '', lock: false }
  const live: InvestmentRequest['live'] = { character, weapon, artifacts: [], targetTag: listCharacterFormulas('Diluc').find(f => f.name === 'skill_first')!.tag,
    teammates: ['Jean', 'Nahida', 'Furina'].map(key => ({ character: { ...character, key: key as typeof character.key }, weapon: { ...weapon, key: key === 'Nahida' ? 'FavoniusCodex' : 'FavoniusSword' } })) }
  return { mode: 'budget', live, budget: 4, members: Array.from({ length: 4 }, () => ({ enabled: true, maxConstellation: 6, selectedConstellations: [1, 2, 3, 4, 5, 6] })),
    optimization: { ...live, weapon: { ...weapon, id: 'test' }, allArtifacts: fixture.artifacts.map(a => ({ ...a, location: '' })) as unknown as ICachedArtifact[], allowRainbow5: true, excludeTeammateArtifacts: false, topN: 1 } }
}

test('bounded asynchronous precision preserves every exact-cost row and deduplicates in-flight searches', async () => {
  const req = request()
  req.members[0]!.candidate = { weapon: { ...req.live.weapon, key: 'WolfsGravestone' }, cost: 1, conditionals: [] }
  req.optimization.allArtifacts = req.optimization.allArtifacts.flatMap(a => [a, { ...a, id: `duplicate_${a.id}` }])
  const reference = compareInvestments(req, { reuseSearches: false })
  let active = 0, maximum = 0, calls = 0
  const progress: number[] = []
  const actual = await compareInvestmentsAsync(req, { concurrency: 3, solve: async input => {
    calls++; active++; maximum = Math.max(maximum, active)
    await new Promise(resolve => setTimeout(resolve, calls % 3))
    try { return runOptimizeWorksChunk(input) } finally { active-- }
  }, onProgress: r => progress.push(r.rows.length) })
  expect(actual.rows).toEqual(reference.rows)
  expect(actual.baseline).toEqual(reference.baseline)
  expect(actual.rows).toHaveLength(55)
  expect(actual.rows.every(r => r.cost === 4)).toBe(true)
  expect(actual.cancelled).toBe(false)
  expect(actual.metrics!.searches).toBe(calls)
  expect(actual.metrics!.reusedSearches).toBeGreaterThan(0)
  expect(maximum).toBeLessThanOrEqual(3)
  expect(progress).toEqual(Array.from({ length: 56 }, (_, i) => i))
}, 60000)

test('asynchronous precision retains main stats, exclusions, constraints and replacement contexts', async () => {
  const req = request(); req.mode = 'constellations'
  req.members.forEach(m => { m.selectedConstellations = [1, 3] })
  req.optimization.statFilters = [{ tag: { qt: 'final', q: 'eleMas' }, value: 100, isMax: false }]
  req.optimization.customConstraints = [{ id: 'target', tag: req.live.targetTag, value: 100, isMax: false }]
  req.optimization.mainStatFilters = { sands: ['atk_'] }
  const run = () => compareInvestmentsAsync(req, { concurrency: 4, solve: async input => runOptimizeWorksChunk(input) })
  expect((await run()).rows).toEqual(compareInvestments(req, { reuseSearches: false }).rows)
  req.optimization.excludeArtifactIds = [req.optimization.allArtifacts[0]!.id]
  expect((await run()).rows).toEqual(compareInvestments(req).rows)
  req.optimization.excludeArtifactIds = []
  req.mode = 'replace_opt'
  req.replacement = { slotIndex: 1, teammate: { character: { ...req.live.character, key: 'Bennett' }, weapon: { ...req.live.weapon, key: 'FavoniusSword' } }, conditionals: [{ src: '1', sheet: 'Bennett', name: 'burst', value: 1 }], constellations: [0, 1, 6] }
  expect((await run()).rows).toEqual(compareInvestments(req, { reuseSearches: false }).rows)
}, 60000)

test('asynchronous cancellation and solver failures do not publish unfinished rows', async () => {
  const req = request(); let cancelled = false
  const result = await compareInvestmentsAsync(req, { concurrency: 4, shouldCancel: () => cancelled,
    solve: async input => { cancelled = true; return runOptimizeWorksChunk(input) } })
  expect(result.cancelled).toBe(true); expect(result.rows).toEqual([]); expect(result.baseline).toBeNull()
  let calls = 0
  const stopped = await compareInvestmentsAsync(req, { concurrency: 4, solve: async input => {
    calls++; return { ...runOptimizeWorksChunk(input), cancelled: true }
  } })
  expect(calls).toBe(1); expect(stopped.cancelled).toBe(true); expect(stopped.rows).toEqual([])
  await expect(compareInvestmentsAsync(req, { solve: async () => { throw new Error('test solver failure') } })).rejects.toThrow('test solver failure')
})

test('eight- and twelve-gold allocations remain complete and equal with a bounded pipeline', async () => {
  const req = request()
  for (const budget of [8, 12]) {
    req.budget = budget
    const expected = compareInvestments(req)
    const actual = await compareInvestmentsAsync(req, { concurrency: 4, solve: async input => runOptimizeWorksChunk(input) })
    expect(actual.rows).toEqual(expected.rows); expect(actual.baseline).toEqual(expected.baseline)
    expect(actual.rows.length).toBeGreaterThan(100)
    expect(actual.rows.every(row => row.cost === budget)).toBe(true)
    expect(actual.cancelled).toBe(false)
  }
}, 60000)

test('Beta enum buffs and new constellation conditions match the serial engine', async () => {
  const mod = createRequire(import.meta.url)('../../../../beta/pack.cjs')
  registerBetaPack(mod?.default?.default ?? mod?.default ?? mod)
  try {
    const req = request(); req.mode = 'constellations'
    const key = 'Anastasya' as typeof req.live.character.key
    const names = getGameNames(), weaponType = names.characters[key]!.weaponType
    const weaponKey = Object.entries(names.weapons).find(([, v]) => v.weaponType === weaponType && v.rarity === 4)![0] as typeof req.live.weapon.key
    req.live.character = { ...req.live.character, key }
    req.live.weapon = { ...req.live.weapon, key: weaponKey }
    req.live.targetTag = listCharacterFormulas(key).find(f => f.dim === 'dmg')!.tag
    req.live.conditionals = getSheetLocalizedConditionals(key).map(d => ({ src: '0' as const, sheet: key, name: d.name,
      value: d.type === 'list' ? (d.list?.find(v => !['0', 'none', ''].includes(v)) ?? 0) : d.type === 'num' ? (d.max ?? 1) : 1 }))
    const reference = compareInvestments(req, { reuseSearches: false })
    const actual = await compareInvestmentsAsync(req, { concurrency: 3, solve: async input => runOptimizeWorksChunk(input) })
    expect(actual.baseline).toEqual(reference.baseline); expect(actual.rows).toEqual(reference.rows)
  } finally { registerBetaPack(null) }
}, 60000)
test('complete four-gold allocation matches uncached optimization row-for-row, including equal-score artifact ordering', () => {
  const req = request()
  req.members[0]!.candidate = { weapon: { ...req.live.weapon, key: 'WolfsGravestone' }, cost: 1, conditionals: [] }
  const reference = compareInvestments(req, { reuseSearches: false })
  const cached = compareInvestments(req)
  expect(cached.baseline).toEqual(reference.baseline)
  expect(cached.rows).toEqual(reference.rows)
  expect(cached.rows).toHaveLength(55)
  expect(cached.rows.every(r => r.cost === 4)).toBe(true)
  expect(cached.metrics!.reusedSearches).toBeGreaterThan(0)
  expect(cached.metrics!.searches).toBeLessThan(reference.metrics!.searches)
  expect(cached.metrics!.inventoryReuses).toBe(cached.rows.length)
}, 60000)
test('reuse respects custom damage constraints and minimums, and does not persist between changed runs', () => {
  const req = request(); req.mode = 'constellations'
  req.optimization.statFilters = [{ tag: { qt: 'final', q: 'eleMas' }, value: 100, isMax: false }]
  req.optimization.customConstraints = [{ id: 'damage', tag: req.live.targetTag, value: 100, isMax: false }]
  expect(compareInvestments(req).rows).toEqual(compareInvestments(req, { reuseSearches: false }).rows)
  req.optimization.excludeArtifactIds = [req.optimization.allArtifacts[0]!.id]
  const empty = compareInvestments(req)
  expect(empty.baseline?.value).toBeNull(); expect(empty.rows.every(r => r.value === null)).toBe(true)
})
test('equal-score duplicate artifacts preserve exactly the reference five-piece choice', () => {
  const req = request(); req.budget = 2
  req.optimization.allArtifacts = req.optimization.allArtifacts.flatMap(a => [a, { ...a, id: `same_score_${a.id}` }])
  const reference = compareInvestments(req, { reuseSearches: false }), cached = compareInvestments(req)
  expect(cached.rows).toEqual(reference.rows)
  expect(cached.baseline).toEqual(reference.baseline)
  expect(cached.metrics!.reusedSearches).toBeGreaterThan(0)
})
test('prepared inventory cache invalidates for exclusions, main stats, caps, teammates and inventory identity', () => {
  const req: OptimizeArtifactsRequest = request().optimization, cache = createOptimizePreparationCache()
  const original = prepareOptimizeShardPlan(req, cache)
  const again = prepareOptimizeShardPlan(req, cache)
  expect(again.artByIdEntries).toBe(original.artByIdEntries); expect(cache.hits).toBe(1)
  const variants: OptimizeArtifactsRequest[] = [
    { ...req, excludeArtifactIds: [req.allArtifacts[0]!.id] },
    { ...req, mainStatFilters: { sands: ['eleMas'] } },
    { ...req, maxPerSlot: 1 },
    { ...req, excludeTeammateArtifacts: true },
    { ...req, allArtifacts: [...req.allArtifacts] },
  ]
  for (const variant of variants) {
    const actual = prepareOptimizeShardPlan(variant, cache), expected = prepareOptimizeShardPlan(variant)
    expect(actual.artByIdEntries).toEqual(expected.artByIdEntries)
    expect(actual.pruned).toEqual(expected.pruned); expect(actual.works).toEqual(expected.works)
  }
  expect(cache.hits).toBe(1)
})

test('Sandrone Stellar-Conduct budget precision preserves exact uncached parity and positive-scalar reuse', async () => {
  const mod = createRequire(import.meta.url)('../../../../beta/pack.cjs')
  registerBetaPack(mod?.default?.default ?? mod?.default ?? mod)
  try {
    const names = getGameNames()
    const pickW = (ck: string, rarity: number) =>
      Object.entries(names.weapons).find(([, v]) => v.weaponType === names.characters[ck]!.weaponType && v.rarity === rarity)![0] as any
    const conds = (src: '0' | '1' | '2' | '3', sheet: string) =>
      getSheetLocalizedConditionals(sheet).map(d => ({
        src, sheet, name: d.name,
        value: d.type === 'list' ? (d.list?.find(v => !['0', 'none', ''].includes(v)) ?? 0) : d.type === 'num' ? (d.max ?? 1) : 1,
      }))
    const formula = listCharacterFormulas('Sandrone' as any).find(f => f.name === 'charged_beamStellarDmg')!
    const live: InvestmentRequest['live'] = {
      character: { key: 'Sandrone' as any, level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } },
      weapon: { key: pickW('Sandrone', 4), level: 90, ascension: 6, refinement: 1, location: '', lock: false },
      artifacts: [],
      targetTag: formula.tag,
      teammates: [
        { character: { key: 'Odette' as any, level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } }, weapon: { key: pickW('Odette', 4), level: 90, ascension: 6, refinement: 1, location: '', lock: false } },
        { character: { key: 'Alyosha' as any, level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } }, weapon: { key: pickW('Alyosha', 4), level: 90, ascension: 6, refinement: 1, location: '', lock: false } },
        { character: { key: 'Xilonen' as any, level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } }, weapon: { key: 'FavoniusSword' as any, level: 90, ascension: 6, refinement: 1, location: '', lock: false } },
      ],
      conditionals: [
        ...conds('0', 'Sandrone'),
        ...conds('1', 'Odette'),
        ...conds('2', 'Alyosha'),
        ...conds('3', 'Xilonen'),
      ],
    }
    const req: InvestmentRequest = {
      mode: 'budget',
      budget: 6,
      live,
      members: [
        { enabled: true, maxConstellation: 6, selectedConstellations: [1, 2, 3, 6] },
        { enabled: true, maxConstellation: 2, selectedConstellations: [1, 2] },
        { enabled: false, maxConstellation: 0, selectedConstellations: [] },
        { enabled: true, maxConstellation: 3, selectedConstellations: [2, 3], candidate: { weapon: { ...live.weapon, key: 'PeakPatrolSong' as any }, cost: 1, conditionals: [] } },
      ],
      optimization: {
        ...live,
        weapon: { ...live.weapon, id: 'w0' },
        allArtifacts: fixture.artifacts.map(a => ({ ...a, location: '' })) as unknown as ICachedArtifact[],
        allow4pc: true,
        allow2pc: true,
        allowRainbow3: true,
        allowRainbow5: true,
        topN: 1,
      },
    }
    const reference = compareInvestments(req, { reuseSearches: false })
    const actual = await compareInvestmentsAsync(req, { concurrency: 2, solve: async input => runOptimizeWorksChunk(input) })
    expect(actual.baseline).toEqual(reference.baseline)
    expect(actual.rows).toEqual(reference.rows)
    expect(actual.metrics!.reusedSearches).toBeGreaterThan(0)
  } finally { registerBetaPack(null) }
}, 60000)
