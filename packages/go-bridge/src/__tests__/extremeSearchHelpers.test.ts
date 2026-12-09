import { expect, test } from 'vitest'
import { coalesceExtremeCandidates } from '../engine/ExtremeCoalesce'
import { findExtremeSeed } from '../engine/ExtremeSeed'
import { optimizeArtifactsSync, type OptimizeArtifactsRequest, type OptimizeWarmStartInput } from '../index'
import fixture from './fixtures/durin-go-dark-pyro-cup.json'
import { listCharacterFormulas } from '../index'

const nodes = (keys: string[]) => keys.map(q => ({ op: 'read', tag: { q }, x: [], br: [] })) as OptimizeWarmStartInput['nodes']

test('coalescing preserves every additive value and expands to valid original candidates', () => {
  const columns = [
    [{ id: 'weapon', atk: 100 }],
    Array.from({ length: 12 }, (_, i) => ({ id: `flower${i}`, atk: i })),
    Array.from({ length: 12 }, (_, i) => ({ id: `plume${i}`, atk: i })),
  ] as unknown as OptimizeWarmStartInput['candidates']
  const before = JSON.stringify(columns)
  const combined = coalesceExtremeCandidates({ nodes: nodes(['atk']), minimum: [-Infinity], candidates: columns }, () => {})
  expect(combined.candidates).toHaveLength(2)
  expect(combined.candidates[1]).toHaveLength(23)
  const values = new Set<number>()
  for (const candidate of combined.candidates[1]!) {
    const ids = combined.expand(['weapon', candidate.id])
    expect(ids).toHaveLength(3)
    const original = columns.reduce((sum, col, i) => sum + Number(col.find(c => c.id === ids[i])!.atk ?? 0), 0)
    expect(original).toBe(100 + Number(candidate.atk))
    values.add(original)
  }
  expect([...values].sort((a, b) => a - b)).toEqual(Array.from({ length: 23 }, (_, i) => i + 100))
  expect(JSON.stringify(columns)).toBe(before)
})

test('a seed must satisfy constraints and an infeasible search supplies no bound', () => {
  const input = { nodes: nodes(['x', 'y']), minimum: [-Infinity, 5], candidates: [
    [{ id: 'weapon', x: 0, y: 0 }], [{ id: 'a', x: 5, y: 0 }, { id: 'b', x: 1, y: 5 }], [{ id: 'c', x: 5, y: 0 }, { id: 'd', x: 1, y: 5 }],
  ] } as unknown as OptimizeWarmStartInput
  const seed = findExtremeSeed(input, () => {}, 100)!
  const picked = seed.ids.map((id, i) => input.candidates[i]!.find(c => c.id === id)!)
  expect(picked.reduce((n, c) => n + Number(c.y), 0)).toBeGreaterThanOrEqual(5)
  expect(seed.value).toBe(picked.reduce((n, c) => n + Number(c.x), 0))
  expect(findExtremeSeed({ ...input, minimum: [-Infinity, 999] }, () => {}, 100)).toBeUndefined()
})

test('the adapter rejects an unverified inflated seed instead of pruning away the real answer', () => {
  const req = { ...fixture, character: { ...fixture.character, key: 'Diluc', level: 90, constellation: 0 }, teammates: [], conditionals: [], customBuffs: {},
    weapon: { key: 'FavoniusGreatsword', id: 'weapon', level: 90, ascension: 6, refinement: 1 }, allArtifacts: fixture.artifacts,
    targetTag: listCharacterFormulas('Diluc').find(f => f.name === 'skill_first')!.tag, topN: 1 } as unknown as OptimizeArtifactsRequest
  const baseline = optimizeArtifactsSync(req)
  const actual = optimizeArtifactsSync(req, { searchOptions: { warmStart: input => ({ ids: input.candidates.map(col => col[0]!.id), value: 1e30 }) } })
  expect(actual.builds[0]!.targetValue).toBeCloseTo(baseline.builds[0]!.targetValue, 9)
})
