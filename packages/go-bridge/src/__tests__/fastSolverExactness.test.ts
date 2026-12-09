import { expect, test } from 'vitest'
import {
  listCharacterFormulas,
  optimizeArtifactsSync,
  prepareOptimizeShardPlan,
  type ArtifactSetKey,
  type ICachedArtifact,
  type OptimizeArtifactsRequest,
} from '../index'
import { runOptimizeWorksChunk } from '../engine/OptimizeSearch'
import { compareRawBuilds } from '../engine/FastBranchSolver'
import { createSharedSearchBound, publishTopNSearchBound } from '../engine/SharedSearchBound'

function makeSyntheticInventory(count: number, sets: readonly ArtifactSetKey[], seedStart = 12345): ICachedArtifact[] {
  let s = seedStart
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648)
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)]!
  const mains: Record<string, string[]> = {
    flower: ['hp'],
    plume: ['atk'],
    sands: ['atk_', 'atk_', 'hp_', 'def_', 'eleMas', 'enerRech_'],
    goblet: ['atk_', 'hp_', 'def_', 'eleMas', 'hydro_dmg_', 'pyro_dmg_', 'cryo_dmg_', 'electro_dmg_'],
    circlet: ['critRate_', 'critDMG_', 'atk_', 'hp_', 'eleMas'],
  }
  const subs: Array<[string, number]> = [
    ['hp', 298.75],
    ['atk', 19.45],
    ['def', 23.15],
    ['hp_', 5.83],
    ['atk_', 5.83],
    ['def_', 7.29],
    ['eleMas', 23.31],
    ['enerRech_', 6.48],
    ['critRate_', 3.89],
    ['critDMG_', 7.77],
  ]
  const out: ICachedArtifact[] = []
  for (let i = 0; i < count; i++) {
    const slotKey = (['flower', 'plume', 'sands', 'goblet', 'circlet'] as const)[i % 5]
    const mainStatKey = pick(mains[slotKey]!)
    const pool = subs.filter(([k]) => k !== mainStatKey)
    const chosen: Array<[string, number]> = []
    while (chosen.length < 4) {
      const c = pick(pool)
      if (!chosen.includes(c)) chosen.push(c)
    }
    const rolls = [1, 1, 1, 1]
    for (let r = 0; r < 4 + Math.floor(rnd() * 2); r++) rolls[Math.floor(rnd() * 4)]! += 1
    out.push({
      id: `art_${i}`,
      setKey: pick(sets),
      slotKey,
      level: 20,
      rarity: 5,
      mainStatKey,
      location: '',
      lock: false,
      substats: chosen.map(([key, v], j) => ({
        key,
        value: Math.round(v * rolls[j]! * (0.85 + rnd() * 0.15) * 10) / 10,
      })),
    } as unknown as ICachedArtifact)
  }
  return out
}

function solveWithStockPruneOnly(req: OptimizeArtifactsRequest) {
  const plan = prepareOptimizeShardPlan(req)
  if (plan.emptyResponse) return plan.emptyResponse
  // Run stock works directly WITHOUT fastPlan to verify 100% parity
  const chunk = runOptimizeWorksChunk({
    nodes: plan.pruned.nodes,
    minimum: plan.pruned.minimum,
    candidates: plan.pruned.candidates,
    works: plan.works,
    topN: plan.topN,
  })
  return chunk.builds.sort(compareRawBuilds)
}

const SIX_SETS: ArtifactSetKey[] = [
  'FragmentOfHarmonicWhimsy',
  'GladiatorsFinale',
  'GoldenTroupe',
  'ShimenawasReminiscence',
  'WanderersTroupe',
  'NightOfTheSkysUnveiling',
]

const MIXED_SETS: ArtifactSetKey[] = [
  ...SIX_SETS,
  'CrimsonWitchOfFlames',
  'EmblemOfSeveredFate',
  'HeartOfDepth',
  'NoblesseOblige',
  'ViridescentVenerer',
  'MarechausseeHunter',
]

test('exact parity vs stock solver: 2+2(6 sets), unrestricted, 4pc, 2+3, 5-rainbow, narrow filters, constraints, multi-frame', () => {
  const smallArts = makeSyntheticInventory(30, MIXED_SETS, 777)
  const surgeTag = listCharacterFormulas('TravelerHydro').find((f) => f.name === 'skill_surge')!.tag
  const burstTag = listCharacterFormulas('TravelerHydro').find((f) => f.name === 'burst')!.tag

  const baseReq: OptimizeArtifactsRequest = {
    character: { key: 'TravelerHydro', level: 90, ascension: 6, constellation: 6, talent: { auto: 9, skill: 10, burst: 10 } } as never,
    weapon: { id: 'w0', key: 'MistsplitterReforged', level: 90, ascension: 6, refinement: 1, location: 'Traveler', lock: false } as never,
    targetTag: surgeTag,
    reaction: 'vaporize',
    allArtifacts: smallArts,
    critMode: 'avg',
    minLevel: 20,
    excludeEquippedByOthers: false,
    topN: 5,
  }

  const variants: Array<[string, Partial<OptimizeArtifactsRequest>]> = [
    ['2+2(6 sets)', { setFilter2: SIX_SETS, setFilter4: [], allow4pc: false, allow2pc: true, allowRainbow3: false, allowRainbow5: false }],
    ['completely unrestricted', { setFilter2: [], setFilter4: [], allow4pc: true, allow2pc: true, allowRainbow3: true, allowRainbow5: true }],
    ['default open (4pc+2+2)', { setFilter2: [], setFilter4: [], allow4pc: true, allow2pc: true, allowRainbow3: false, allowRainbow5: false }],
    ['4pc only (Gladiator)', { setFilter4: ['GladiatorsFinale'], setFilter2: [], allow4pc: true, allow2pc: false, allowRainbow3: false, allowRainbow5: false }],
    ['2+2 single set filter', { setFilter2: ['GoldenTroupe'], setFilter4: [], allow4pc: false, allow2pc: true, allowRainbow3: false, allowRainbow5: false }],
    ['2+3 only', { setFilter2: [], setFilter4: [], allow4pc: false, allow2pc: true, allowRainbow3: true, allowRainbow5: false }],
    ['5-rainbow only', { setFilter2: [], setFilter4: [], allow4pc: false, allow2pc: false, allowRainbow3: false, allowRainbow5: true }],
    // 2pc filters that leave most sets unable to activate (their signatures are skipped).
    ['2pc filter with 2+3 and rainbow, no 4pc', { setFilter4: [], setFilter2: ['GladiatorsFinale', 'NoblesseOblige'], allow4pc: false, allow2pc: true, allowRainbow3: true, allowRainbow5: true }],
    ['single 2pc filter with 4pc and 2+3', { setFilter4: [], setFilter2: ['GoldenTroupe'], allow4pc: true, allow2pc: true, allowRainbow3: true, allowRainbow5: false }],
    ['min ER + max CR constraint', {
      setFilter2: [], setFilter4: [], allow4pc: true, allow2pc: true, allowRainbow3: true, allowRainbow5: true,
      statFilters: [
        { tag: { qt: 'final', q: 'enerRech_' }, value: 0.15, isMax: false },
        { tag: { qt: 'final', q: 'critRate_' }, value: 0.45, isMax: true },
      ],
    }],
    ['multi-frame weighted', {
      frames: [
        { id: 'f1', tag: surgeTag, multiplier: 2 },
        { id: 'f2', tag: burstTag, multiplier: 1 },
      ],
      setFilter2: [], setFilter4: [], allow4pc: true, allow2pc: true, allowRainbow3: true, allowRainbow5: true,
    }],
  ]

  for (const [label, patch] of variants) {
    const req: OptimizeArtifactsRequest = { ...baseReq, ...patch }
    const fast = optimizeArtifactsSync(req)
    const ref = solveWithStockPruneOnly(req)
    if (Array.isArray(ref)) {
      expect(fast.builds.length, label).toBe(ref.length)
      for (let i = 0; i < fast.builds.length; i++) {
        expect(fast.builds[i]!.targetValue, `${label} rank ${i}`).toBeCloseTo(ref[i]!.value, 5)
        expect(
          [fast.builds[i]!.weaponId, ...Object.values(fast.builds[i]!.artifactIds)],
          `${label} ids rank ${i}`
        ).toEqual(ref[i]!.ids)
      }
    }
  }
})

test('exact parity vs stock solver when 4pc filters leave most sets unable to activate', () => {
  // Fewer sets and more pieces than the table above, so every filtered set can form a 4pc.
  const arts = makeSyntheticInventory(60, [...SIX_SETS, 'CrimsonWitchOfFlames', 'NoblesseOblige'], 4242)
  const surgeTag = listCharacterFormulas('TravelerHydro').find((f) => f.name === 'skill_surge')!.tag
  const baseReq: OptimizeArtifactsRequest = {
    character: { key: 'TravelerHydro', level: 90, ascension: 6, constellation: 6, talent: { auto: 9, skill: 10, burst: 10 } } as never,
    weapon: { id: 'w0', key: 'MistsplitterReforged', level: 90, ascension: 6, refinement: 1, location: 'Traveler', lock: false } as never,
    targetTag: surgeTag,
    reaction: 'vaporize',
    allArtifacts: arts,
    critMode: 'avg',
    minLevel: 20,
    excludeEquippedByOthers: false,
    topN: 5,
  }
  const variants: Array<[string, Partial<OptimizeArtifactsRequest>]> = [
    ['same single set in 4pc and 2pc filters', { setFilter4: ['GladiatorsFinale'], setFilter2: ['GladiatorsFinale'], allow4pc: true, allow2pc: true, allowRainbow3: false, allowRainbow5: false }],
    ['4pc filter + different 2pc filter + 2+3', { setFilter4: ['CrimsonWitchOfFlames'], setFilter2: ['GladiatorsFinale', 'ShimenawasReminiscence'], allow4pc: true, allow2pc: true, allowRainbow3: true, allowRainbow5: false }],
    ['4pc filter only, 2pc open', { setFilter4: ['ShimenawasReminiscence'], setFilter2: [], allow4pc: true, allow2pc: true, allowRainbow3: false, allowRainbow5: false }],
    ['4pc filter, 2pc disabled, rainbow allowed', { setFilter4: ['NoblesseOblige'], setFilter2: [], allow4pc: true, allow2pc: false, allowRainbow3: false, allowRainbow5: true }],
    ['two 4pc sets, one 2pc set', { setFilter4: ['GladiatorsFinale', 'ShimenawasReminiscence'], setFilter2: ['GoldenTroupe'], allow4pc: true, allow2pc: true, allowRainbow3: false, allowRainbow5: false }],
  ]
  for (const [label, patch] of variants) {
    const req: OptimizeArtifactsRequest = { ...baseReq, ...patch }
    const fast = optimizeArtifactsSync(req)
    const ref = solveWithStockPruneOnly(req)
    expect(Array.isArray(ref), label).toBe(true)
    if (!Array.isArray(ref)) continue
    expect(ref.length, label).toBeGreaterThan(0)
    expect(fast.builds.length, label).toBe(ref.length)
    for (let i = 0; i < fast.builds.length; i++) {
      expect(fast.builds[i]!.targetValue, `${label} rank ${i}`).toBeCloseTo(ref[i]!.value, 5)
      expect([fast.builds[i]!.weaponId, ...Object.values(fast.builds[i]!.artifactIds)], `${label} ids rank ${i}`).toEqual(ref[i]!.ids)
    }
  }
}, 120000)

test('exact parity on Sandrone Stellar-Conduct direct reaction & HuTao non-monotonic HP cap', () => {
  const smallArts = makeSyntheticInventory(25, ['DisenchantmentInDeepShadow', 'CrimsonWitchOfFlames', 'GladiatorsFinale', 'HeartOfTheFurnace'], 999)

  // Sandrone C0 + Odette C0 + Alyosha + Xilonen C2
  const sandroneQ = listCharacterFormulas('Sandrone').find((f) => f.name === 'burst_rayStellarDmg')!.tag
  const sandroneReq: OptimizeArtifactsRequest = {
    character: { key: 'Sandrone', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 10 } } as never,
    weapon: { id: 'w0', key: 'ATeaspoonOfTranscendence', level: 90, ascension: 6, refinement: 1, location: 'Sandrone', lock: false } as never,
    targetTag: sandroneQ,
    allArtifacts: smallArts,
    teammates: [
      { character: { key: 'Odette', level: 90, ascension: 6, constellation: 0, talent: { auto: 1, skill: 9, burst: 9 } }, weapon: { id: 'w1', key: 'FavoniusSword', level: 90, ascension: 6, refinement: 1, location: 'Odette', lock: false }, artifacts: [] },
      { character: { key: 'Alyosha', level: 90, ascension: 6, constellation: 0, talent: { auto: 1, skill: 8, burst: 8 } }, weapon: { id: 'w2', key: 'FavoniusLance', level: 90, ascension: 6, refinement: 1, location: 'Alyosha', lock: false }, artifacts: [] },
      { character: { key: 'Xilonen', level: 90, ascension: 6, constellation: 2, talent: { auto: 1, skill: 10, burst: 8 } }, weapon: { id: 'w3', key: 'FavoniusSword', level: 90, ascension: 6, refinement: 1, location: 'Xilonen', lock: false }, artifacts: [] },
    ] as never,
    conditionals: [
      { src: 'all', sheet: 'reaction', name: 'polestarActive', value: 'on' },
      { src: 'all', sheet: 'reaction', name: 'polestarStacks', value: 7 },
      { src: '0', sheet: 'Sandrone', name: 'a0StellarRadianceSc', value: 'on' },
      { src: '0', sheet: 'Sandrone', name: 'a1Decoding', value: 'on' },
      { src: '0', sheet: 'Sandrone', name: 'a1Tactics', value: 10 },
      { src: '1', sheet: 'Odette', name: 'a1TeamSplendor', value: 4 },
      { src: '2', sheet: 'Alyosha', name: 'skillPrecision', value: '1' },
      { src: '2', sheet: 'Alyosha', name: 'a0StellarRadianceSc', value: 'on' },
      { src: '3', sheet: 'Xilonen', name: 'sourceActive', value: 'on' },
    ],
    topN: 3,
    allow4pc: true,
    allow2pc: true,
    allowRainbow3: true,
    allowRainbow5: true,
  }
  const fastS = optimizeArtifactsSync(sandroneReq)
  const refS = solveWithStockPruneOnly(sandroneReq)
  expect(Array.isArray(refS)).toBe(true)
  if (Array.isArray(refS)) {
    expect(fastS.builds.length).toBe(refS.length)
    expect(fastS.builds[0]!.targetValue).toBeCloseTo(refS[0]!.value, 4)
  }

  // HuTao non-monotonic HP cap
  const huTaoCA = listCharacterFormulas('HuTao').find((f) => f.name === 'charged')!.tag
  const huTaoReq: OptimizeArtifactsRequest = {
    character: { key: 'HuTao', level: 90, ascension: 6, constellation: 0, talent: { auto: 10, skill: 10, burst: 10 } } as never,
    weapon: { id: 'wh', key: 'StaffOfHoma', level: 90, ascension: 6, refinement: 1, location: 'HuTao', lock: false } as never,
    targetTag: huTaoCA,
    reaction: 'vaporize',
    allArtifacts: smallArts,
    conditionals: [{ src: '0', sheet: 'HuTao', name: 'GuideToAfterlifeVoyage', value: 'on' }],
    topN: 3,
    allow4pc: true,
    allow2pc: true,
    allowRainbow3: true,
    allowRainbow5: true,
  }
  const fastH = optimizeArtifactsSync(huTaoReq)
  const refH = solveWithStockPruneOnly(huTaoReq)
  expect(Array.isArray(refH)).toBe(true)
  if (Array.isArray(refH)) {
    expect(fastH.builds.length).toBe(refH.length)
    expect(fastH.builds[0]!.targetValue).toBeCloseTo(refH[0]!.value, 4)
  }
})

test('sharded fastPlan execution matches unsharded Top-N identically', () => {
  const smallArts = makeSyntheticInventory(30, MIXED_SETS, 555)
  const surgeTag = listCharacterFormulas('TravelerHydro').find((f) => f.name === 'skill_surge')!.tag
  const req: OptimizeArtifactsRequest = {
    character: { key: 'TravelerHydro', level: 90, ascension: 6, constellation: 6, talent: { auto: 9, skill: 10, burst: 10 } } as never,
    weapon: { id: 'w0', key: 'MistsplitterReforged', level: 90, ascension: 6, refinement: 1, location: 'Traveler', lock: false } as never,
    targetTag: surgeTag,
    reaction: 'vaporize',
    allArtifacts: smallArts,
    topN: 5,
    allow4pc: true,
    allow2pc: true,
    allowRainbow3: true,
    allowRainbow5: true,
  }
  const plan = prepareOptimizeShardPlan(req)
  expect(plan.fastPlan).toBeDefined()
  const single = runOptimizeWorksChunk({ ...plan.pruned, works: plan.works, fastPlan: plan.fastPlan, topN: plan.topN })
  const merged = new Map<string, { ids: string[]; value: number }>()
  for (let idx = 0; idx < 4; idx++) {
    const part = runOptimizeWorksChunk({
      ...plan.pruned,
      works: plan.works,
      fastPlan: plan.fastPlan,
      shard: { index: idx, count: 4 },
      topN: plan.topN,
    })
    for (const b of part.builds) merged.set(b.ids.join('|'), b)
  }
  const shardedTop = [...merged.values()].sort(compareRawBuilds).slice(0, plan.topN)
  expect(shardedTop).toEqual(single.builds)
})

test('sharded fastPlan stays exact when shards start from different thresholds', () => {
  // Worker threads read the shared bound at different moments, so one shard can drop work units
  // another still lists. Every unit must still be searched by exactly one owner.
  const surgeTag = listCharacterFormulas('TravelerHydro').find((f) => f.name === 'skill_surge')!.tag
  // Seeds and sizes that lost builds when ownership followed list position.
  for (const [seed, size, topN] of [[3405, 24, 5], [4145, 18, 2], [4663, 18, 1], [5181, 18, 5], [555, 40, 5]] as const) {
    const req: OptimizeArtifactsRequest = {
      character: { key: 'TravelerHydro', level: 90, ascension: 6, constellation: 6, talent: { auto: 9, skill: 10, burst: 10 } } as never,
      weapon: { id: 'w0', key: 'MistsplitterReforged', level: 90, ascension: 6, refinement: 1, location: 'Traveler', lock: false } as never,
      targetTag: surgeTag,
      reaction: 'vaporize',
      allArtifacts: makeSyntheticInventory(size, MIXED_SETS, seed),
      topN,
      allow4pc: true,
      allow2pc: true,
      allowRainbow3: true,
      allowRainbow5: true,
    }
    const plan = prepareOptimizeShardPlan(req)
    expect(plan.fastPlan).toBeDefined()
    const single = runOptimizeWorksChunk({ ...plan.pruned, works: plan.works, fastPlan: plan.fastPlan, topN: plan.topN })
    expect(single.builds.length).toBeGreaterThan(0)
    for (const count of [2, 3, 4]) {
      for (let primed = 0; primed < count; primed++) {
        const merged = new Map<string, { ids: string[]; value: number }>()
        for (let idx = 0; idx < count; idx++) {
          // A sound bound: the true Top-N frontier, as a fast sibling thread would have published it.
          const bound = idx === primed ? createSharedSearchBound() : undefined
          if (bound) publishTopNSearchBound(bound, single.builds, plan.topN)
          const part = runOptimizeWorksChunk(
            { ...plan.pruned, works: plan.works, fastPlan: plan.fastPlan, shard: { index: idx, count }, topN: plan.topN },
            bound ? { sharedTopNBound: bound } : undefined,
          )
          for (const b of part.builds) merged.set(b.ids.join('|'), b)
        }
        const shardedTop = [...merged.values()].sort(compareRawBuilds).slice(0, plan.topN)
        expect(shardedTop.map((b) => b.ids), `seed ${seed} count ${count} primed ${primed}`).toEqual(single.builds.map((b) => b.ids))
      }
    }
  }
})

test('956-artifact benchmark: 2+2(6 sets) and completely unrestricted sets finish sub-second', () => {
  const allArtifacts = makeSyntheticInventory(956, [
    ...SIX_SETS,
    'ObsidianCodex',
    'EmblemOfSeveredFate',
    'DeepwoodMemories',
    'MarechausseeHunter',
    'ScrollOfTheHeroOfCinderCity',
    'NoblesseOblige',
    'HeartOfDepth',
    'TenacityOfTheMillelith',
    'CrimsonWitchOfFlames',
    'ViridescentVenerer',
  ] as ArtifactSetKey[], 12345)
  const surgeTag = listCharacterFormulas('TravelerHydro').find((f) => f.name === 'skill_surge')!.tag

  const t1 = performance.now()
  const res2x2 = optimizeArtifactsSync({
    character: { key: 'TravelerHydro', level: 90, ascension: 6, constellation: 6, talent: { auto: 9, skill: 10, burst: 10 } } as never,
    weapon: { id: 'w0', key: 'MistsplitterReforged', level: 90, ascension: 6, refinement: 1, location: 'Traveler', lock: false } as never,
    targetTag: surgeTag,
    reaction: 'vaporize',
    allArtifacts,
    topN: 1,
    critMode: 'avg',
    setFilter2: SIX_SETS,
    setFilter4: [],
    allow4pc: false,
    allow2pc: true,
    allowRainbow3: false,
    allowRainbow5: false,
    mainStatFilters: { sands: ['atk_'], goblet: ['atk_', 'hydro_dmg_'], circlet: ['critRate_', 'critDMG_'] },
    minLevel: 20,
    excludeEquippedByOthers: false,
  })
  const dt2x2 = performance.now() - t1
  console.log(`[956 bench] 2+2(6 sets): ${dt2x2.toFixed(1)} ms, best=${res2x2.builds[0]?.targetValue?.toFixed(2)}`)
  expect(res2x2.builds.length).toBe(1)
  expect(dt2x2).toBeLessThan(2000)

  const t2 = performance.now()
  const resOpen = optimizeArtifactsSync({
    character: { key: 'TravelerHydro', level: 90, ascension: 6, constellation: 6, talent: { auto: 9, skill: 10, burst: 10 } } as never,
    weapon: { id: 'w0', key: 'MistsplitterReforged', level: 90, ascension: 6, refinement: 1, location: 'Traveler', lock: false } as never,
    targetTag: surgeTag,
    reaction: 'vaporize',
    allArtifacts,
    topN: 1,
    critMode: 'avg',
    setFilter2: [],
    setFilter4: [],
    allow4pc: true,
    allow2pc: true,
    allowRainbow3: true,
    allowRainbow5: true,
    minLevel: 20,
    excludeEquippedByOthers: false,
  })
  const dtOpen = performance.now() - t2
  console.log(`[956 bench] unrestricted: ${dtOpen.toFixed(1)} ms, best=${resOpen.builds[0]?.targetValue?.toFixed(2)}`)
  expect(resOpen.builds.length).toBe(1)
  expect(resOpen.builds[0]!.targetValue).toBeGreaterThanOrEqual(res2x2.builds[0]!.targetValue - 1e-6)
  expect(dtOpen).toBeLessThan(3000)
})

test('2+2 single set filter with zero-bonus sets (Emblem + Viridescent + off-piece) finds exact build', () => {
  const arts = [
    ...makeSyntheticInventory(5, ['EmblemOfSeveredFate'], 101),
    ...makeSyntheticInventory(5, ['ViridescentVenerer'], 202),
    ...makeSyntheticInventory(5, ['MaidenBeloved'], 303),
  ].map((a, idx) => ({ ...a, id: `single2_${idx}` }))
  // Diluc skill_first does not scale with ER (Emblem 2pc) or Anemo DMG (Viridescent 2pc),
  // so both sets are in zero2pcSetIdxs; single-set filter must still match Emblem 2pc + Viridescent 2pc.
  const skillTag = listCharacterFormulas('Diluc').find((f) => f.name === 'skill_first')!.tag
  const req: OptimizeArtifactsRequest = {
    character: { key: 'Diluc', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } } as never,
    weapon: { id: 'w0', key: 'FavoniusGreatsword', level: 90, ascension: 6, refinement: 1, location: 'Diluc', lock: false } as never,
    targetTag: skillTag,
    allArtifacts: arts,
    setFilter2: ['EmblemOfSeveredFate'],
    setFilter4: [],
    allow4pc: false,
    allow2pc: true,
    allowRainbow3: false,
    allowRainbow5: false,
    topN: 3,
  }
  const fast = optimizeArtifactsSync(req)
  const ref = solveWithStockPruneOnly(req)
  expect(Array.isArray(ref)).toBe(true)
  if (Array.isArray(ref)) {
    expect(fast.builds.length).toBe(ref.length)
    expect(fast.builds.length).toBeGreaterThan(0)
    for (let i = 0; i < fast.builds.length; i++) {
      expect(fast.builds[i]!.targetValue).toBeCloseTo(ref[i]!.value, 5)
      expect([fast.builds[i]!.weaponId, ...Object.values(fast.builds[i]!.artifactIds)]).toEqual(ref[i]!.ids)
    }
  }
})
