import { expect, test } from 'vitest'
import { read, sum, prod, type NumTagFree } from '@genshin-optimizer/pando/engine'
import { runOptimizeWorksChunk, type OptimizeSearchInput } from '../engine/OptimizeSearch'
import { createSharedSearchBound, readSharedSearchBound, publishSharedSearchBound, publishTopNSearchBound, needsReferenceTieOrder, referenceRerunMinimum } from '../engine/SharedSearchBound'

test('shared threshold accepts only finite valid scores and monotonically increases, including negative values', () => {
  const buffer = createSharedSearchBound()
  expect(readSharedSearchBound(buffer)).toBe(-Infinity)
  for (const bad of [NaN, Infinity, -Infinity]) publishSharedSearchBound(buffer, bad)
  expect(readSharedSearchBound(buffer)).toBe(-Infinity)
  publishSharedSearchBound(buffer, -20)
  expect(readSharedSearchBound(buffer)).toBeLessThan(-20)
  publishSharedSearchBound(buffer, -30)
  expect(readSharedSearchBound(buffer)).toBeGreaterThan(-21)
  publishSharedSearchBound(buffer, 100)
  expect(readSharedSearchBound(buffer)).toBeLessThan(100)
  expect(readSharedSearchBound(buffer)).toBeGreaterThan(99.999)
})

test('Top-N bounds need N distinct feasible builds, handle negative scores and detect ties', () => {
  const buffer = createSharedSearchBound()
  const builds = [{ ids: ['one'], value: -2 }, { ids: ['one'], value: -2 }, { ids: ['two'], value: -3 }]
  publishTopNSearchBound(buffer, builds, 3)
  expect(readSharedSearchBound(buffer)).toBe(-Infinity)
  publishTopNSearchBound(buffer, [...builds, { ids: ['three'], value: -4 }], 3)
  expect(readSharedSearchBound(buffer)).toBeLessThan(-4)
  expect(readSharedSearchBound(buffer)).toBeGreaterThan(-4.001)
  expect(needsReferenceTieOrder([{ ids: ['a'], value: 10 }, { ids: ['b'], value: 10 }], 1)).toBe(true)
  expect(needsReferenceTieOrder([{ ids: ['a'], value: 10 }, { ids: ['a'], value: 10 }], 1)).toBe(false)
})

test('shared Top-1/5/10 matches unshared complete rankings and every constraint', () => {
  const q = (key: string) => read({ q: key }, undefined) as NumTagFree
  for (const n of [1, 5, 10]) for (let trial = 0; trial < 12; trial++) {
    const candidates = Array.from({ length: 3 }, (_, slot) => Array.from({ length: 6 }, (_, i) => ({
      id: `${slot}:${i}`, a: (i * 13 + slot * 7 + trial) % 19, b: (i * 7 + slot * 11 + trial) % 23,
    })))
    const input = { nodes: [sum(prod(q('a'), q('b')), prod(-1, q('a'))), q('a'), prod(-1, q('b'))],
      minimum: [-Infinity, trial, -60], candidates,
      works: [{ ids: candidates.map(slot => slot.map(c => c.id)), count: 216 }], topN: n } as unknown as OptimizeSearchInput
    expect(runOptimizeWorksChunk(input, { sharedTopNBound: createSharedSearchBound() }).builds)
      .toEqual(runOptimizeWorksChunk(input).builds)
  }
})

test('a valid sibling Top-N bound prunes only losers and keeps the full global ranking', () => {
  const q = (key: string) => read({ q: key }, undefined) as NumTagFree
  for (const n of [1, 5, 10]) {
    const candidates = Array.from({ length: 4 }, (_, slot) => Array.from({ length: 6 }, (_, i) => ({ id: `${slot}:${i}`, a: i * 10 ** slot, b: i % 3 })))
    const ids = candidates.map(slot => slot.map(c => c.id))
    const input = { nodes: [q('a'), q('b')], minimum: [-Infinity, 2], candidates, works: [{ ids, count: 1296 }], topN: n } as unknown as OptimizeSearchInput
    const first = { ...input, works: [{ ids: [ids[0]!.slice(0, 3), ...ids.slice(1)], count: 648 }] }
    const second = { ...input, works: [{ ids: [ids[0]!.slice(3), ...ids.slice(1)], count: 648 }] }
    const known = runOptimizeWorksChunk(first), sharedTopNBound = createSharedSearchBound()
    publishTopNSearchBound(sharedTopNBound, known.builds, n)
    const rest = runOptimizeWorksChunk(second, { sharedTopNBound })
    expect([...known.builds, ...rest.builds].sort((a, b) => b.value - a.value).slice(0, n)).toEqual(runOptimizeWorksChunk(input).builds)
  }
})

test('reference rerun minimum lifts the objective floor from a known Top-N frontier', () => {
  const builds = [
    { ids: ['a'], value: 100 },
    { ids: ['b'], value: 90 },
    { ids: ['c'], value: 80 },
  ]
  const next = referenceRerunMinimum([-Infinity, 1], builds, 2)
  expect(next[0]).toBeGreaterThan(89.9)
  expect(next[0]).toBeLessThan(90)
  expect(next[1]).toBe(1)
  expect(referenceRerunMinimum([-Infinity], [], 3)).toEqual([-Infinity])
})

test('shared top-one bound preserves exact winners and constraints over fixed-seed exhaustive cases', () => {
  const q = (key: string) => read({ q: key }, undefined) as NumTagFree
  let seed = 12
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) % 17 }
  for (let trial = 0; trial < 30; trial++) {
    const candidates = Array.from({ length: 4 }, (_, i) => Array.from({ length: 5 }, (_, j) => ({ id: `${i}:${j}`, a: random(), b: random() })))
    const input = { nodes: [prod(sum(1, q('a')), sum(1, q('b'))), q('a'), prod(-1, q('b'))], minimum: [-Infinity, trial, -50], candidates,
      works: [{ ids: candidates.map(slot => slot.map(c => c.id)), count: 625 }], topN: 1 } as unknown as OptimizeSearchInput
    expect(runOptimizeWorksChunk(input, { sharedBound: createSharedSearchBound() }).builds).toEqual(runOptimizeWorksChunk(input).builds)
    const topThree = { ...input, topN: 3 }, unrelated = createSharedSearchBound()
    publishSharedSearchBound(unrelated, 1e15)
    expect(runOptimizeWorksChunk(topThree, { sharedBound: unrelated }).builds).toEqual(runOptimizeWorksChunk(topThree).builds)
  }
})
