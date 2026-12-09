import fs from 'node:fs'
import { createServer } from 'vite'
import { ViteNodeServer } from 'vite-node/server'
import { ViteNodeRunner } from 'vite-node/client'
import { createGoAliases } from '../packages/go-bridge/goAliases.mjs'

// Synthetic fixture only; never reads or writes the player's database.
const server = await createServer({ configFile: false, root: process.cwd(), resolve: { alias: createGoAliases(process.cwd()) },
  server: { middlewareMode: true, watch: null, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] } })
try {
  const node = new ViteNodeServer(server)
  const runner = new ViteNodeRunner({ root: server.config.root, base: server.config.base,
    fetchModule: id => node.fetchModule(id), resolveId: (id, importer) => node.resolveId(id, importer) })
  const engine = await runner.executeId('/packages/go-bridge/src/index.ts')
  const character = { key: 'HuTao', level: 90, ascension: 6, constellation: 0, talent: { auto: 10, skill: 10, burst: 10 } }
  const weapon = { key: 'StaffOfHoma', level: 90, ascension: 6, refinement: 1, location: '', lock: false }
  const mains = ['hp', 'atk', 'hp_', 'pyro_dmg_', 'critDMG_']
  const artifacts = engine.allArtifactSlotKeys.map((slotKey, i) => ({ id: `bench:${slotKey}`, slotKey, setKey: 'CrimsonWitchOfFlames',
    mainStatKey: mains[i], mainStatVal: 0, rarity: 5, level: 20, location: '', lock: false, unactivatedSubstats: [],
    substats: ['critRate_', 'critDMG_', 'atk', 'eleMas'].filter(key => key !== mains[i]).map(key => ({ key, value: 10, accurateValue: 10, rolls: [], efficiency: 1 })) }))
  const targetTag = engine.listCharacterFormulas('HuTao').find(f => f.group === 'charged' && f.dim === 'dmg').tag
  const live = { character, weapon, artifacts, targetTag, reaction: 'vaporize', teammates: [], conditionals: [
    {src:'0',sheet:'HuTao',name:'GuideToAfterlifeVoyage',value:1}, {src:'0',sheet:'HuTao',name:'SanguineRouge',value:1},
    {src:'0',sheet:'StaffOfHoma',name:'RecklessCinnabar',value:1}, {src:'0',sheet:'CrimsonWitchOfFlames',name:'stack',value:1},
  ] }
  const request = { live, setScope: 'equipped', optimization: { ...live, weapon: { ...weapon, id: 'bench:weapon' }, allArtifacts: [],
    mainStatFilters: { sands: ['hp_', 'eleMas'], goblet: ['pyro_dmg_'], circlet: ['critRate_', 'critDMG_'] },
    setFilter4: ['CrimsonWitchOfFlames'], setFilter2: ['CrimsonWitchOfFlames'], allow4pc: true, allow2pc: true, allowRainbow3: false, allowRainbow5: false } }
  const start = performance.now(), limit = Number(process.env.GIAO_EXTREME_TIMEOUT_MS ?? 120000)
  if (process.argv.includes('--inspect')) {
    const relevant = engine.getOptimizationStatDependencies(request.optimization, artifacts)
    const allArtifacts = engine.allArtifactSlotKeys.flatMap((slot, i) => {
      const choices = request.optimization.mainStatFilters[slot] ?? [mains[i]]
      return choices.flatMap(main => engine.generateExtremeArtifacts(slot, main, 'CrimsonWitchOfFlames', relevant))
    })
    const plan = engine.prepareOptimizeShardPlan({ ...request.optimization, allArtifacts, topN: 1 })
    console.log(JSON.stringify({ relevant: [...relevant], nodes: plan.pruned.nodes, minimum: plan.pruned.minimum,
      columns: plan.pruned.candidates.map(c => c.length), keys: Object.keys(plan.pruned.candidates.flat().find(c => Object.keys(c).length > 2)) }))
    await server.close()
    process.exit(0)
  }
  let latest, lastLog = 0
  const callbacks = { warmStart: !process.argv.includes('--reference'), shouldCancel: () => performance.now() - start > limit,
    onProgress: p => { latest = p; const now = performance.now(); if (now - lastLog > 1000) { console.log(JSON.stringify(p)); lastLog = now } } }
  let report
  try { const result = engine.simulateExtremePanel(request, callbacks); report = { status: 'complete', request, result } }
  catch (error) { report = { status: 'error', elapsedMs: performance.now() - start, message: String(error), latest } }
  const at = process.argv.indexOf('--output')
  if (at >= 0) fs.writeFileSync(process.argv[at + 1], JSON.stringify(report, null, 2))
  console.log('EXTREME_PHASE2_RESULT', JSON.stringify(report.result ? { ...report.result, artifacts: undefined } : report))
  if (report.status !== 'complete') process.exitCode = 1
} finally { await server.close() }
