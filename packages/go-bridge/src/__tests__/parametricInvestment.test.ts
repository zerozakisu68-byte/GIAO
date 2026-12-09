import { expect, test } from 'vitest'
import { compareInvestments, compareInvestmentsAsync, compareInvestmentsSharded, investmentScenarios, createInvestmentShardState, runInvestmentShard, type InvestmentShardState, type InvestmentLeaderPruning, type InvestmentScenario, getGameNames, listCharacterFormulas, runOptimizeWorksChunk, type ICachedArtifact, type InvestmentRequest, type InvestmentRow } from '../index'
import fixture from './fixtures/durin-go-dark-pyro-cup.json'

function request(): InvestmentRequest {
  const character = { key: 'Diluc' as const, level: 90, ascension: 6 as const, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } }
  const weapon = { key: 'FavoniusGreatsword' as const, level: 90, ascension: 6 as const, refinement: 1 as const, lock: false, location: '' as const }
  const live: InvestmentRequest['live'] = { character, weapon, artifacts: [], targetTag: listCharacterFormulas('Diluc').find(f => f.name === 'skill_first')!.tag,
    teammates: ['Jean', 'Nahida', 'Furina'].map(key => ({ character: { ...character, key: key as typeof character.key }, weapon: { ...weapon, key: key === 'Nahida' ? 'FavoniusCodex' : 'FavoniusSword' } })) }
  return { mode: 'budget', live, budget: 2, standardWeaponsFree: true, autoTeamSelection: true, replacementScope: 'auto',
    members: Array.from({ length: 4 }, () => ({ enabled: true, maxConstellation: 6, selectedConstellations: [0, 1, 2, 3, 4, 5, 6] })),
    optimization: { ...live, weapon: { ...weapon, id: 'test-main' }, allArtifacts: fixture.artifacts.map(a => ({ ...a, location: '' })) as unknown as ICachedArtifact[], allowRainbow5: true, excludeTeammateArtifacts: false, topN: 1 },
    budgetReplacements: ['KaedeharaKazuha', 'Xianyun'].map(key => ({ slotIndex: 1, owned: false, maxConstellation: 6,
      teammate: { character: { ...character, key: key as typeof character.key }, weapon: { ...weapon, key: getGameNames().characters[key as typeof character.key]!.weaponType === 'claymore' ? 'FavoniusGreatsword' : key === 'Xianyun' ? 'FavoniusCodex' : 'FavoniusSword' } }, conditionals: [] })) }
}

const views = (rows: InvestmentRow[]): InvestmentRow[][] => [
  rows,
  rows.filter(r => r.replacedSlot === undefined && !r.teamSelections?.length),
  ...[0, 1].map(i => rows.filter(r => r.replacementIndex === i || r.teamSelections?.some(s => s.replacementIndex === i))),
]

test('parametric preparation with deferred stats keeps every exact value and fills each view\'s leading rows', async () => {
  const req = request()
  const reference = compareInvestments(req)
  const actual = await compareInvestmentsAsync(req, { concurrency: 3, statsForTopRows: 3, solve: async input => runOptimizeWorksChunk(input) })
  expect(actual.cancelled).toBe(false)
  expect(actual.baseline).toEqual(reference.baseline)
  expect(actual.rows.length).toBeGreaterThan(30)
  expect(actual.rows.map(r => [r.id, r.value])).toEqual(reference.rows.map(r => [r.id, r.value]))
  const byId = new Map(reference.rows.map(r => [r.id, r]))
  for (const row of actual.rows.filter(r => r.stats)) {
    expect(row.build).toEqual(byId.get(row.id)!.build)
    expect(row.stats).toEqual(byId.get(row.id)!.stats)
  }
  // Same order as the investment modal (ties broken by id).
  const ordered = [...actual.rows].sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity) || a.cost - b.cost || a.id.localeCompare(b.id))
  for (const view of views(ordered)) {
    for (const row of view.slice(0, 3)) if (row.value !== null) expect(row.stats).toBeDefined()
  }
  expect(actual.rows.some(r => r.value !== null && !r.stats)).toBe(true)
}, 120000)

function shardWorkers(req: InvestmentRequest, count: number, memoryPressure?: () => boolean) {
  // As in the desktop worker: no enumeration, scenarios arrive (cloned) with each shard.
  const states: InvestmentShardState[] = Array.from({ length: count }, () => createInvestmentShardState(structuredClone(req), { enumerate: false }))
  const seen = states.map(() => 0)
  return {
    seen,
    runShard: async (worker: number, indices: number[], fullStats: boolean, prune: InvestmentLeaderPruning | undefined, scenarios: InvestmentScenario[]) => {
      await new Promise(resolve => setTimeout(resolve, indices[0]! % 3))
      seen[worker]! += indices.length
      expect(states[worker]!.scenarios).toHaveLength(0)
      return runInvestmentShard(states[worker]!, indices, { fullStats, memoryPressure, prune, scenarios: structuredClone(scenarios) })
    },
  }
}

test('sharded workers with private caches reproduce the serial rows exactly', async () => {
  const req = request()
  const reference = compareInvestments(req)
  const pool = shardWorkers(req, 3)
  const actual = await compareInvestmentsSharded(req, { workers: 3, runShard: pool.runShard })
  expect(actual.cancelled).toBe(false)
  expect(actual.baseline).toEqual(reference.baseline)
  expect(actual.rows).toEqual(reference.rows)
  expect(pool.seen.filter(n => n > 0).length).toBeGreaterThan(1)
  expect(actual.metrics!.searches + actual.metrics!.reusedSearches).toBe(reference.rows.length + 1)
}, 120000)

test("sharded workers with deferred stats keep exact values and fill each view's leading rows", async () => {
  const req = request()
  const reference = compareInvestments(req)
  const pool = shardWorkers(req, 4)
  const progress: number[] = []
  const actual = await compareInvestmentsSharded(req, { workers: 4, statsForTopRows: 3, runShard: pool.runShard, onProgress: r => progress.push(r.rows.length) })
  expect(actual.rows.map(r => [r.id, r.value])).toEqual(reference.rows.map(r => [r.id, r.value]))
  const byId = new Map(reference.rows.map(r => [r.id, r]))
  for (const row of actual.rows.filter(r => r.stats)) {
    expect(row.build).toEqual(byId.get(row.id)!.build)
    expect(row.stats).toEqual(byId.get(row.id)!.stats)
  }
  const ordered = [...actual.rows].sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity) || a.cost - b.cost || a.id.localeCompare(b.id))
  for (const view of views(ordered)) {
    for (const row of view.slice(0, 3)) if (row.value !== null) expect(row.stats).toBeDefined()
  }
  expect(progress.at(-1)).toBe(actual.rows.length)
}, 120000)

test("pruning below the leaders keeps every view's leading rows exact and skips the rest", async () => {
  const displayOrder = (rows: InvestmentRow[]) => [...rows].sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity) || a.cost - b.cost || a.id.localeCompare(b.id))
  for (const [budget, workers, size] of [[2, 4, 3], [3, 3, 5], [4, 1, 2], [4, 2, 3]] as const) {
    // Spending that moves the main character's value, so the leading rows are not one big tie.
    const req: InvestmentRequest = { ...request(), budget, compareRefinements: true, maxWeaponRefinement: 5 }
    req.members = req.members.map((m, i) => ({ ...m, enabled: i === 0,
      candidate: i === 0 ? { weapon: { ...req.live.weapon, key: 'RedhornStonethresher', refinement: 1 }, cost: 1, conditionals: [] } : undefined }))
    const reference = compareInvestments(req)
    const pool = shardWorkers(req, workers)
    const progress: number[] = []
    const actual = await compareInvestmentsSharded(req, { workers, statsForTopRows: size, pruneBelowLeaders: true, runShard: pool.runShard, onProgress: r => progress.push(r.completed!) })
    expect(actual.cancelled).toBe(false)
    expect(actual.completed).toBe(actual.total)
    expect(progress.at(-1)).toBe(actual.total)
    if (budget === 4) expect(actual.metrics!.pruned, `budget ${budget} workers ${workers}`).toBeGreaterThan(reference.rows.length / 4)
    expect(actual.rows.length + actual.metrics!.pruned!).toBe(reference.rows.length)
    const expected = views(displayOrder(reference.rows)), got = views(displayOrder(actual.rows))
    for (let v = 0; v < expected.length; v++) {
      const want = expected[v]!.slice(0, size), have = got[v]!.slice(0, size)
      expect(have.map(r => [r.id, r.value]), `budget ${budget} view ${v}`).toEqual(want.map(r => [r.id, r.value]))
      for (let i = 0; i < want.length; i++) if (want[i]!.value !== null) expect(have[i]!.stats).toEqual(want[i]!.stats)
    }
  }
}, 240000)

test('dropping shard caches under memory pressure keeps every row exact', async () => {
  const req = request()
  const reference = compareInvestments(req)
  let resets = 0
  const pool = shardWorkers(req, 2, () => { resets++; return true })
  const actual = await compareInvestmentsSharded(req, { workers: 2, statsForTopRows: 3, runShard: pool.runShard })
  expect(resets).toBeGreaterThanOrEqual(reference.rows.length)
  expect(actual.baseline).toEqual(reference.baseline)
  expect(actual.rows.map(r => [r.id, r.value])).toEqual(reference.rows.map(r => [r.id, r.value]))
  const byId = new Map(reference.rows.map(r => [r.id, r]))
  for (const row of actual.rows.filter(r => r.stats)) expect(row.stats).toEqual(byId.get(row.id)!.stats)
  // Every scenario searched afresh: nothing survives a reset.
  expect(actual.metrics!.reusedSearches).toBe(0)
}, 120000)

test('sharded runs stop on cancellation and surface worker failures', async () => {
  const req = request()
  let calls = 0
  const pool = shardWorkers(req, 2)
  const stopped = await compareInvestmentsSharded(req, { workers: 2, shouldCancel: () => calls > 0,
    runShard: async (w, i, f, p, s) => { calls++; return pool.runShard(w, i, f, p, s) } })
  expect(stopped.cancelled).toBe(true)
  await expect(compareInvestmentsSharded(req, { workers: 2, runShard: async () => { throw new Error('test shard failure') } })).rejects.toThrow('test shard failure')
}, 120000)

test('budget accepts up to 36 gold and rejects anything above with the localized range message', () => {
  const req = request()
  req.budget = 36
  expect(() => investmentScenarios(req)).not.toThrow()
  req.budget = 37
  expect(() => investmentScenarios(req)).toThrow('预算须为 0–36 金')
})
