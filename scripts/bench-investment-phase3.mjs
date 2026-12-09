import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { ViteNodeServer } from 'vite-node/server'
import { ViteNodeRunner } from 'vite-node/client'
import { createGoAliases } from '../packages/go-bridge/goAliases.mjs'

// Reproducible synthetic inventory. No player saves are read or written.
const server = await createServer({ configFile: false, root: process.cwd(), resolve: { alias: createGoAliases(process.cwd()) },
  server: { middlewareMode: true, watch: null, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] } })
let pool
try {
  const node = new ViteNodeServer(server)
  const runner = new ViteNodeRunner({ root: server.config.root, base: server.config.base,
    fetchModule: id => node.fetchModule(id), resolveId: (id, importer) => node.resolveId(id, importer) })
  const engine = await runner.executeId('/packages/go-bridge/src/index.ts')
  const { InvestmentSearchPool } = await runner.executeId('/apps/desktop/electron/investmentSearchPool.ts')
  if (process.argv.includes('--search-only')) {
    const pando = await runner.executeId('/vendor/genshin-optimizer/libs/pando/engine/src/index.ts')
    const q = key => pando.read({ q: key }, undefined)
    const candidates = Array.from({ length: 5 }, (_, slot) => Array.from({ length: 56 }, (_, i) => ({ id: `${slot}:${i}`, a: i + 1,
      b: 57 - i + Math.sin(i * 7.3 + slot) * .1, c: 2 + Math.cos(i * 3.7 + slot) * .8 })))
    const input = { nodes: [pando.prod(pando.sum(1, q('a')), pando.sum(1, q('b')), pando.sum(1, q('c')))], minimum: [-Infinity], candidates,
      works: [{ ids: candidates.map(slot => slot.map(c => c.id)), count: 56 ** 5 }], topN: 1 }
    const timings = []
    for (let round = 0; round < 3; round++) {
      let start = performance.now()
      const expected = engine.runOptimizeWorksChunk(input), serialMs = performance.now() - start
      pool = new InvestmentSearchPool(path.resolve('apps/desktop/dist-electron/investmentSearchWorker.cjs'), 4)
      start = performance.now()
      const actual = await pool.solve(input), parallelMs = performance.now() - start
      await pool.dispose(); pool = null
      assert.deepEqual(actual.builds, expected.builds)
      timings.push({ serialMs, parallelMs, speedup: serialMs / parallelMs, computed: actual.computed, skipped: actual.skipped })
      console.log(JSON.stringify({ round, ...timings.at(-1) }))
    }
    const at = process.argv.indexOf('--output')
    if (at >= 0) fs.writeFileSync(process.argv[at + 1], JSON.stringify({ fixture: 'synthetic pure search, 56^5, four threads including pool startup, exact raw-build equality', timings }, null, 2))
  } else {
  const fixture = JSON.parse(fs.readFileSync('packages/go-bridge/src/__tests__/fixtures/durin-go-dark-pyro-cup.json', 'utf8'))
  let seed = 1202
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296 }
  const inventory = fixture.artifacts.flatMap((original, slot) => Array.from({ length: 32 }, (_, i) => {
    const mains = ['hp', 'atk', 'atk_', 'pyro_dmg_', 'critDMG_']
    const keys = ['critRate_', 'critDMG_', 'atk_', 'eleMas'].filter(k => k !== mains[slot])
    const values = [5 + random() * 12, 8 + random() * 25, 4 + random() * 15, 20 + random() * 80]
    return { ...original, id: `synthetic:${slot}:${i}`, location: '', setKey: 'CrimsonWitchOfFlames', mainStatKey: mains[slot],
      substats: keys.map((key, j) => ({ key, value: values[j], accurateValue: values[j], rolls: [], efficiency: 1 })) }
  }))
  const character = { key: 'Diluc', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } }
  const weapon = { key: 'FavoniusGreatsword', level: 90, ascension: 6, refinement: 1, location: '', lock: false }
  const live = { character, weapon, artifacts: [], targetTag: engine.listCharacterFormulas('Diluc').find(f => f.name === 'skill_first').tag,
    reaction: 'vaporize', teammates: ['Jean', 'Nahida', 'Furina'].map(key => ({ character: { ...character, key }, weapon: { ...weapon, key: key === 'Nahida' ? 'FavoniusCodex' : 'FavoniusSword' } })) }
  const req = { mode: 'budget', live, budget: 4, members: Array.from({ length: 4 }, () => ({ enabled: true, maxConstellation: 6, selectedConstellations: [1, 2, 3, 4, 5, 6] })),
    optimization: { ...live, weapon: { ...weapon, id: 'w' }, allArtifacts: inventory, allow4pc: true, setFilter4: ['CrimsonWitchOfFlames'], allow2pc: false, allowRainbow5: false, excludeTeammateArtifacts: false, topN: 1 } }
  req.members[0].candidate = { weapon: { ...weapon, key: 'WolfsGravestone' }, cost: 1, conditionals: [] }
  const plan = engine.prepareOptimizeShardPlan(req.optimization)
  console.log(JSON.stringify({ retainedCandidates: plan.pruned.candidates.map(c => c.length), combinations: plan.works.reduce((sum, w) => sum + w.count, 0), works: plan.works.length }))
  const timings = []
  for (let round = 0; round < 3; round++) {
    let start = performance.now()
    const reference = engine.compareInvestments(req)
    const serialMs = performance.now() - start
    pool = new InvestmentSearchPool(path.resolve('apps/desktop/dist-electron/investmentSearchWorker.cjs'), 4)
    start = performance.now()
    const actual = await engine.compareInvestmentsAsync(req, { concurrency: 4, solve: input => pool.solve(input) })
    const parallelMs = performance.now() - start
    await pool.dispose(); pool = null
    assert.deepEqual(actual.baseline, reference.baseline)
    assert.deepEqual(actual.rows, reference.rows)
    timings.push({ serialMs, parallelMs, speedup: serialMs / parallelMs, metrics: actual.metrics })
    console.log(JSON.stringify({ round, ...timings.at(-1), rows: actual.rows.length }))
  }
  const at = process.argv.indexOf('--output')
  if (at >= 0) fs.writeFileSync(process.argv[at + 1], JSON.stringify({ fixture: 'synthetic 160-artifact, exact four-gold, 4-thread, full-row equality', timings }, null, 2))
  }
} finally { await pool?.dispose(); await server.close() }
