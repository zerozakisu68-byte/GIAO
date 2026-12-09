// @vitest-environment node
import path from 'node:path'
import { Worker } from 'node:worker_threads'
import { expect, test } from 'vitest'
import { read, sum, prod, type NumTagFree } from '@genshin-optimizer/pando/engine'
import { compareInvestments, listCharacterFormulas, type InvestmentRequest, type ICachedArtifact } from '@giao/go-bridge'
import fixture from '../../../../packages/go-bridge/src/__tests__/fixtures/durin-go-dark-pyro-cup.json'
import { InvestmentJob } from '../investmentJob'
import { InvestmentSearchPool } from '../investmentSearchPool'
import { runOptimizeWorksChunk, type OptimizeSearchInput } from '../../../../packages/go-bridge/src/engine/OptimizeSearch'
import { createSharedSearchBound, readSharedSearchBound } from '../../../../packages/go-bridge/src/engine/SharedSearchBound'

const workerPath = path.resolve(__dirname, '../../dist-electron/investmentSearchWorker.cjs')
function search(tie = false, size = 20): OptimizeSearchInput {
  const q = (key: string) => read({ q: key }, undefined) as NumTagFree
  const candidates = Array.from({ length: 4 }, (_, i) => Array.from({ length: size }, (_, j) => ({ id: `${i}:${j}`, a: tie ? 1 : j + i, b: tie ? 1 : size + 2 - j })))
  const ids = candidates.map(slot => slot.map(c => c.id))
  return { nodes: [prod(sum(1, q('a')), sum(1, q('b'))), q('a')], minimum: [-Infinity, 0], candidates,
    works: [0, 1, 2, 3].map(i => ({ ids: [ids[0]!.slice(i * (size / 4), (i + 1) * (size / 4)), ...ids.slice(1)], count: size ** 4 / 4 })), topN: 1 } as unknown as OptimizeSearchInput
}

test('real numeric pool preserves serial winner/ties and reuses bounded workers across scenarios', async () => {
  const pool = new InvestmentSearchPool(workerPath, 2)
  try {
    const single = search(false, 24)
    single.works = [{ ids: single.candidates.map(slot => slot.map(c => c.id)), count: 24 ** 4 }]
    const internalTie = structuredClone(single)
    // The runner-up can be inside the winning shard, rather than in another shard.
    internalTie.nodes = [read({ q: 'a' }, undefined) as NumTagFree]
    internalTie.minimum = [-Infinity]
    Object.assign(internalTie.candidates[3]![22]!, internalTie.candidates[3]![23]!, { id: '3:22' })
    const inputs = [search(), search(true), single, internalTie]
    const results = await Promise.all(inputs.map(input => pool.solve(input)))
    results.forEach((result, i) => expect(result.builds).toEqual(runOptimizeWorksChunk(inputs[i]!).builds))
    expect(results.every(r => !r.cancelled && r.remaining === 0)).toBe(true)
  } finally { await pool.dispose() }
  await expect(pool.solve(search())).rejects.toThrow('停止')
}, 30000)

test('parallel search threads atomically publish a common valid bound', async () => {
  const buffer = createSharedSearchBound(), input = search()
  const workers = Array.from({ length: 2 }, () => new Worker(workerPath))
  try {
    const replies = await Promise.all(workers.map((worker, i) => new Promise<any>((resolve, reject) => {
      worker.once('message', resolve); worker.once('error', reject)
      worker.postMessage({ id: i, input: { ...input, works: [input.works[i]!] }, sharedBound: buffer })
    })))
    const best = Math.max(...replies.flatMap(r => r.result.builds.map((b: any) => b.value)))
    expect(readSharedSearchBound(buffer)).toBeLessThan(best)
    expect(readSharedSearchBound(buffer)).toBeCloseTo(best, 5)
  } finally { await Promise.all(workers.map(w => w.terminate())) }
}, 30000)

test('pool errors reject queued searches and cancellation tears down active work', async () => {
  const broken = new InvestmentSearchPool(path.resolve(__dirname, 'missing-investment-worker.cjs'), 1)
  try {
    const results = await Promise.allSettled([broken.solve(search()), broken.solve(search())])
    expect(results.every(r => r.status === 'rejected')).toBe(true)
  } finally { await broken.dispose() }
  const pool = new InvestmentSearchPool(workerPath, 1)
  const task = pool.solve(search()).catch(error => error)
  await pool.dispose()
  expect(await task).toBeInstanceOf(Error)
})

function request(): InvestmentRequest {
  const live: InvestmentRequest['live'] = { character: { key: 'Diluc', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } },
    weapon: { key: 'FavoniusGreatsword', level: 90, ascension: 6, refinement: 1, location: '', lock: false }, artifacts: [],
    targetTag: listCharacterFormulas('Diluc').find(f => f.name === 'skill_first')!.tag }
  return { mode: 'constellations', live, optimization: { ...live, weapon: { ...live.weapon, id: 'w' }, allArtifacts: fixture.artifacts.map(a => ({ ...a, location: '' })) as unknown as ICachedArtifact[], allowRainbow5: true, maxThreads: 2 },
    members: [{ enabled: true, maxConstellation: 6, selectedConstellations: [1, 2, 3, 6] }], budget: 4 }
}

test('isolated investment process matches complete serial results and can restart after cancel/error', async () => {
  const job = new InvestmentJob(path.resolve(__dirname, '../../dist-electron/investmentProcess.cjs'), () => null)
  const req = request(), reference = compareInvestments(req)
  let progress = 0
  try {
    const actual = await job.run(req, () => { progress++ })
    expect(actual.baseline).toEqual(reference.baseline); expect(actual.rows).toEqual(reference.rows)
    expect(progress).toBeGreaterThan(0)
    const task = job.run(req, () => {})
    await new Promise(resolve => setTimeout(resolve, 10)); job.cancel()
    expect((await task).cancelled).toBe(true)
    await expect(job.run({ ...req, members: [{ ...req.members[0]!, candidate: { weapon: { ...req.live.weapon, key: 'FavoniusSword' }, cost: 1, conditionals: [] } }] }, () => {})).rejects.toThrow('五星武器')
    expect((await job.run(req, () => {})).rows).toEqual(reference.rows)
    const refinements: InvestmentRequest = { ...req, mode: 'budget', budget: 2, standardWeaponsFree: true, compareRefinements: true, maxWeaponRefinement: 3,
      members: [{ ...req.members[0]!, candidate: { weapon: { ...req.live.weapon, key: 'RedhornStonethresher' }, cost: 1, conditionals: [] } }] }
    const refined = await job.run(refinements, () => {})
    expect(refined.rows).toEqual(compareInvestments(refinements).rows)
    expect(refined.rows.some(row => row.weaponRefinements?.[0] === 2)).toBe(true)
  } finally { job.dispose() }
}, 60000)

test('isolated process preserves exact scoped teams and shared candidate settings in both precision modes', async () => {
  const job = new InvestmentJob(path.resolve(__dirname, '../../dist-electron/investmentProcess.cjs'), () => null)
  const req = request()
  req.live.teammates = ['Jean', 'Nahida', 'Furina'].map(key => ({ character: { ...req.live.character, key } as any, weapon: { ...req.live.weapon, key: key === 'Nahida' ? 'FavoniusCodex' : 'FavoniusSword' } as any }))
  const candidates = ['KaedeharaKazuha', 'Xilonen', 'Xianyun'].map(key => ({ slotIndex: 1 as const, owned: true, ownedConstellation: 0, maxConstellation: 0, conditionals: [], teammate: { character: { ...req.live.character, key } as any, weapon: { ...req.live.weapon, key: key === 'Xianyun' ? 'FavoniusCodex' : 'FavoniusSword' } as any } }))
  Object.assign(req, { budget: 0, replacementScope: 'two', replacementSlots: [1, 3], budgetReplacements: candidates, replacements: candidates, members: [] })
  try {
    for (const mode of ['budget', 'replace_opt'] as const) {
      req.mode = mode
      const actual = await job.run(req, () => {})
      const reference = compareInvestments(req)
      expect(actual.rows).toHaveLength(3)
      expect(actual.rows).toEqual(reference.rows)
      expect(actual.baseline).toEqual(reference.baseline)
      expect(actual.rows.every(row => row.teamSelections!.map(s => s.slotIndex).join(',') === '1,3')).toBe(true)
    }
  } finally { job.dispose() }
}, 60000)
