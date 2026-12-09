/**
 * 配装优化速度基准（默认跳过）。
 *   GIAO_BENCH=1 npx vitest run src/__tests__/optimizeSpeed.bench.test.ts
 * 可选：GIAO_BENCH_SLOT=<存档 slot_*.json 路径> 使用真实存档；否则用固定种子的合成 956 件库存。
 *       GIAO_BENCH_BUDGET_MS=<单线程搜索最长毫秒数，超出后按速率外推>
 */
import fs from 'node:fs'
import { test } from 'vitest'
import type { ArtifactSetKey, ICachedArtifact } from '../index'
import { listCharacterFormulas, prepareOptimizeShardPlan, type OptimizeArtifactsRequest } from '../engine/OptimizerAdapter'
import { runOptimizeWorksChunk } from '../engine/OptimizeSearch'
import { prune } from '@genshin-optimizer/pando/engine'

const enabled = process.env.GIAO_BENCH === '1'
const SETS: ArtifactSetKey[] = ['FragmentOfHarmonicWhimsy', 'GladiatorsFinale', 'GoldenTroupe', 'ShimenawasReminiscence', 'WanderersTroupe', 'NightOfTheSkysUnveiling'] as ArtifactSetKey[]

function loadSlot(file: string): ICachedArtifact[] {
  const entries = JSON.parse(fs.readFileSync(file, 'utf8')).entries as Record<string, string>
  return Object.keys(entries).filter(k => k.startsWith('artifact_')).map(k => ({ ...JSON.parse(entries[k]!), id: k })) as ICachedArtifact[]
}

function synthetic(): ICachedArtifact[] {
  let s = 12345
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648)
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)]!
  const sets = [...SETS, 'ObsidianCodex', 'SilkenMoonsSerenade', 'EmblemOfSeveredFate', 'DeepwoodMemories', 'FinaleOfTheDeepGalleries', 'MarechausseeHunter', 'ScrollOfTheHeroOfCinderCity', 'Instructor', 'CrimsonWitchOfFlames', 'NoblesseOblige', 'HeartOfDepth', 'CelestialGift', 'LongNightsOath', 'TenacityOfTheMillelith'] as ArtifactSetKey[]
  const mains: Record<string, string[]> = {
    flower: ['hp'], plume: ['atk'], sands: ['atk_', 'atk_', 'hp_', 'def_', 'eleMas', 'enerRech_'],
    goblet: ['atk_', 'hp_', 'def_', 'eleMas', 'hydro_dmg_', 'pyro_dmg_', 'cryo_dmg_', 'electro_dmg_', 'physical_dmg_', 'anemo_dmg_', 'dendro_dmg_', 'geo_dmg_'],
    circlet: ['critRate_', 'critDMG_', 'atk_', 'hp_', 'def_', 'eleMas', 'heal_'],
  }
  const subs: Array<[string, number]> = [['hp', 298.75], ['atk', 19.45], ['def', 23.15], ['hp_', 5.83], ['atk_', 5.83], ['def_', 7.29], ['eleMas', 23.31], ['enerRech_', 6.48], ['critRate_', 3.89], ['critDMG_', 7.77]]
  const out: ICachedArtifact[] = []
  for (let i = 0; i < 956; i++) {
    const slotKey = (['flower', 'plume', 'sands', 'goblet', 'circlet'] as const)[i % 5]
    const mainStatKey = pick(mains[slotKey]!)
    const pool = subs.filter(([k]) => k !== mainStatKey)
    const chosen: Array<[string, number]> = []
    while (chosen.length < 4) { const c = pick(pool); if (!chosen.includes(c)) chosen.push(c) }
    const rolls = [1, 1, 1, 1]; for (let r = 0; r < 4 + Math.floor(rnd() * 2); r++) rolls[Math.floor(rnd() * 4)]! += 1
    out.push({
      id: `a${i}`, setKey: pick(sets), slotKey, level: 20, rarity: 5, mainStatKey, location: rnd() < 0.4 ? 'Chongyun' : '', lock: false,
      substats: chosen.map(([key, v], j) => ({ key, value: Math.round(v * rolls[j]! * (0.85 + rnd() * 0.15) * 10) / 10 })),
    } as unknown as ICachedArtifact)
  }
  return out
}

test.skipIf(!enabled)('optimize speed benchmark: TravelerHydro 2+2(6 sets)', () => {
  const allArtifacts = process.env.GIAO_BENCH_SLOT ? loadSlot(process.env.GIAO_BENCH_SLOT) : synthetic()
  const formulas = listCharacterFormulas('TravelerHydro' as never)
  const formula = formulas.find(f => f.name === (process.env.GIAO_BENCH_FORMULA ?? 'skill_dewdrop')) ?? formulas[0]!
  const req: OptimizeArtifactsRequest = {
    character: { key: 'TravelerHydro', level: 90, ascension: 6, constellation: 6, talent: { auto: 9, skill: 10, burst: 9 } } as never,
    weapon: { id: 'w', key: 'MistsplitterReforged', level: 90, ascension: 6, refinement: 1, location: 'Traveler', lock: false } as never,
    targetTag: formula.tag, allArtifacts, topN: 1, critMode: 'avg',
    setFilter2: SETS, setFilter4: [], allow4pc: false, allow2pc: true, allowRainbow3: false, allowRainbow5: false,
    mainStatFilters: { sands: ['atk_'], goblet: ['atk_', 'hydro_dmg_'], circlet: ['critRate_', 'critDMG_'] } as never,
    minLevel: 20, excludeEquippedByOthers: false, excludeTeammateArtifacts: true,
    excludeCharKeys: ['Nicole', 'Vodyanitsa', 'Citlali'] as never,
  }
  const marks: Array<[string, number]> = []
  const t0 = performance.now()
  const plan = prepareOptimizeShardPlan(req, undefined, { onStage: st => marks.push([st, performance.now() - t0]) })
  const tPrep = performance.now() - t0
  console.log(`[bench] formula=${formula.name} artifacts=${allArtifacts.length}`)
  console.log(`[bench] prepare ${tPrep.toFixed(0)} ms; stages ${marks.map(([s, t]) => `${s}@${t.toFixed(0)}`).join(' ')}`)
  console.log(`[bench] pruned candidates per slot: ${plan.pruned.candidates.map(c => c.length).join(' x ')}; nodes=${plan.pruned.nodes.length}`)
  console.log(`[bench] works=${plan.works.length} totalUnpruned=${plan.totalUnpruned.toExponential(3)} initialRemaining=${plan.initialRemaining.toExponential(3)}`)

  const budget = Number(process.env.GIAO_BENCH_BUDGET_MS ?? 60000)
  const ts = performance.now()
  let computed = 0, skipped = 0, failed = 0
  const res = runOptimizeWorksChunk(
    { nodes: plan.pruned.nodes, minimum: plan.pruned.minimum, candidates: plan.pruned.candidates, works: plan.works, fastPlan: plan.fastPlan, topN: plan.topN },
    { onDelta: d => { computed += d.computed; skipped += d.skipped; failed += d.failed }, shouldCancel: () => performance.now() - ts > budget },
  )
  const tSearch = performance.now() - ts
  const rate = res.computed / (tSearch / 1000)
  console.log(`[bench] search ${tSearch.toFixed(0)} ms cancelled=${res.cancelled} computed=${res.computed.toExponential(3)} failed=${res.failed.toExponential(3)} skipped=${res.skipped.toExponential(3)} remaining=${res.remaining.toExponential(3)} rate=${(rate / 1e6).toFixed(2)}M builds/s`)
  if (res.cancelled) console.log(`[bench] extrapolated single-thread total ≈ ${((res.computed + res.remaining) / rate).toFixed(0)} s (upper bound: assumes no further pruning)`)
  console.log(`[bench] best ${JSON.stringify(res.builds[0])}`)

  if (process.env.GIAO_BENCH_EXPERIMENT !== '1') return
  // Experiment: enumerate only the legal 2+2 shapes as disjoint works (what buildArtifactSetFilters
  // would produce if the 512 cap did not drop it), then let the stock solver prune each work.
  const setById = new Map(allArtifacts.map(a => [a.id, a.setKey]))
  const cols = plan.pruned.candidates.map(col => col.map(c => c.id as string))
  const art = cols.slice(1)
  const idsOf = (slot: number, sets: ReadonlySet<string>, invert = false) => art[slot]!.filter(id => sets.has(setById.get(id)!) !== invert)
  const works: Array<{ ids: string[][]; count: number }> = []
  const push = (cols5: string[][]) => { const ids = [cols[0]!, ...cols5]; const count = ids.reduce((n, c) => n * c.length, 1); if (count) works.push({ ids, count }) }
  for (let i = 0; i < SETS.length; i++) for (let j = i + 1; j < SETS.length; j++) {
    const a = new Set([SETS[i]!]), b = new Set([SETS[j]!]), ab = new Set([SETS[i]!, SETS[j]!])
    for (let off = 0; off < 5; off++) {
      const rem = [0, 1, 2, 3, 4].filter(s => s !== off)
      for (let x = 0; x < 4; x++) for (let y = x + 1; y < 4; y++) {
        const aSlots = [rem[x]!, rem[y]!]
        push([0, 1, 2, 3, 4].map(s => s === off ? idsOf(s, ab, true) : aSlots.includes(s) ? idsOf(s, a) : idsOf(s, b)))
      }
    }
    for (let x = 0; x < 5; x++) for (let y = x + 1; y < 5; y++) {
      const two = [x, y]
      push([0, 1, 2, 3, 4].map(s => two.includes(s) ? idsOf(s, b) : idsOf(s, a)))
      push([0, 1, 2, 3, 4].map(s => two.includes(s) ? idsOf(s, a) : idsOf(s, b)))
    }
  }
  const legal = works.reduce((n, w) => n + w.count, 0)
  console.log(`[exp] disjoint works=${works.length} legal builds=${legal.toExponential(3)} (${(legal / plan.initialRemaining * 100).toFixed(3)}% of current search space)`)
  {
    const byId = plan.pruned.candidates.map(col => new Map(col.map(c => [c.id as string, c])))
    const tp = performance.now(); let after = 0
    for (const w of works) after += prune(plan.pruned.nodes, w.ids.map((ids, s) => ids.map(id => byId[s]!.get(id)!)), 'q', [...plan.pruned.minimum], plan.topN).candidates.reduce((n, c) => n * c.length, 1)
    const tq = performance.now(); let after1 = 0
    for (const w of works) after1 += prune(plan.pruned.nodes.slice(0, 1), w.ids.map((ids, s) => ids.map(id => byId[s]!.get(id)!)), 'q', plan.pruned.minimum.slice(0, 1), plan.topN).candidates.reduce((n, c) => n * c.length, 1)
    console.log(`[exp] prune-only objective-only nodes: ${(performance.now() - tq).toFixed(0)} ms, builds left ${after1.toExponential(3)}`)
    console.log(`[exp] prune-only over all works (no threshold): ${(performance.now() - tp).toFixed(0)} ms, builds left ${after.toExponential(3)}`)
  }
  const te = performance.now()
  const res2 = runOptimizeWorksChunk({ nodes: plan.pruned.nodes, minimum: plan.pruned.minimum, candidates: plan.pruned.candidates, works, topN: plan.topN })
  const tExp = performance.now() - te
  console.log(`[exp] search ${tExp.toFixed(0)} ms computed=${res2.computed.toExponential(3)} failed=${res2.failed} skipped=${res2.skipped.toExponential(3)}`)
  console.log(`[exp] best ${JSON.stringify(res2.builds[0])}`)
  if (process.env.GIAO_BENCH_VERIFY !== '1') return
  // Exactness check: the stock single-universe search, seeded just below the experiment's best,
  // must find nothing better (and must rediscover the same build).
  const best = res2.builds[0]!.value
  const seeded = [...plan.pruned.minimum]; seeded[0] = best - Math.max(1e-7, Math.abs(best) * 1e-9)
  const tv = performance.now()
  const ref = runOptimizeWorksChunk({ nodes: plan.pruned.nodes, minimum: seeded, candidates: plan.pruned.candidates, works: plan.works, topN: plan.topN })
  console.log(`[verify] stock search seeded at best-ε: ${(performance.now() - tv).toFixed(0)} ms computed=${ref.computed.toExponential(3)} best ${JSON.stringify(ref.builds[0])}`)
  console.log(`[verify] identical=${JSON.stringify(ref.builds[0]) === JSON.stringify(res2.builds[0])}`)
}, 3_600_000)
