import { Worker } from 'node:worker_threads'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { createGoAliases } from '../../goAliases.mjs'
import { expect, test } from 'vitest'
import { createArtifactStatEvaluator, generateExtremeArtifacts, maximumSubstatRoll, simulateExtremePanel, evaluateCharacterBuild, listCharacterFormulas, type ExtremePanelRequest } from '../index'
import fixture from './fixtures/durin-go-dark-pyro-cup.json'

export function simpleExtremeRequest(): ExtremePanelRequest {
  const live = { ...fixture, character: { key: 'Diluc', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } },
    weapon: { key: 'FavoniusGreatsword', level: 90, ascension: 6, refinement: 1, location: '', lock: false },
    teammates: [], conditionals: [], customBuffs: {}, reaction: 'none', frames: undefined,
    targetTag: listCharacterFormulas('Diluc').find(f => f.name === 'skill_first')!.tag }
  return { live, optimization: { ...live, weapon: { ...live.weapon, id: 'weapon' }, allArtifacts: [],
    mainStatFilters: { sands: ['atk_'], goblet: ['pyro_dmg_'], circlet: ['critDMG_'] } }, setScope: 'equipped' } as unknown as ExtremePanelRequest
}

test('virtual artifacts have four unique legal max-tier substats, nine rolls, at most six per stat', () => {
  const candidates = generateExtremeArtifacts('sands', 'atk_', 'GladiatorsFinale', new Set(['atk_', 'atk', 'critRate_', 'critDMG_']))
  expect(candidates.length).toBeGreaterThan(20)
  for (const a of candidates) {
    expect(a.level).toBe(20)
    expect(a.rarity).toBe(5)
    expect(a.substats).toHaveLength(4)
    expect(new Set(a.substats.map(s => s.key)).size).toBe(4)
    expect(a.substats.some(s => s.key === a.mainStatKey)).toBe(false)
    expect(a.substats.reduce((n, s) => n + s.rolls.length, 0)).toBe(9)
    for (const s of a.substats) {
      expect(s.rolls.length).toBeGreaterThanOrEqual(1)
      expect(s.rolls.length).toBeLessThanOrEqual(6)
      expect(s.value).toBeCloseTo(maximumSubstatRoll(s.key as Parameters<typeof maximumSubstatRoll>[0]) * s.rolls.length, 9)
    }
  }
})

test('same compiled stat vectors are merged without deleting legal zero-to-six possibilities', () => {
  const candidates = generateExtremeArtifacts('goblet', 'pyro_dmg_', 'GladiatorsFinale', new Set(['critRate_']))
  expect(candidates).toHaveLength(7)
  expect(candidates.map(a => a.substats.find(s => s.key === 'critRate_')?.rolls.length ?? 0).sort()).toEqual([0, 1, 2, 3, 4, 5, 6])
  expect(() => generateExtremeArtifacts('sands', 'atk_', 'GladiatorsFinale', new Set(['atk']), () => { throw new Error('cancel') })).toThrow('cancel')
})

test('fixed team exact search returns legal five-piece max rolls and full-engine average damage', () => {
  const request = simpleExtremeRequest(), before = JSON.stringify(request)
  const result = simulateExtremePanel(request)
  expect(result.artifacts).toHaveLength(5)
  expect(result.artifacts.reduce((n, a) => n + a.substats.reduce((sum, s) => sum + s.rolls.length, 0), 0)).toBe(45)
  expect(result.value).toBeCloseTo(evaluateCharacterBuild({ ...request.live, artifacts: result.artifacts, critMode: 'avg' }).targetValue, 6)
  expect(result.value).toBeGreaterThan(0)
  expect(JSON.stringify(request)).toBe(before)
  console.log('EXTREME_BENCH', { ms: result.elapsedMs, candidates: result.candidates, value: result.value })
}, 120000)

test('cancellation and impossible main-stat constraints produce clear failures', () => {
  const request = simpleExtremeRequest()
  expect(() => simulateExtremePanel(request, { shouldCancel: () => true })).toThrow('已取消')
  expect(() => simulateExtremePanel({ ...request, optimization: { ...request.optimization, mainStatFilters: { flower: ['atk_'] } } })).toThrow('没有合法')
})

test('all main stats are searched and ER constraints remain effective even when ER adds no direct damage', () => {
  const request = simpleExtremeRequest()
  request.optimization.mainStatFilters = {}
  request.optimization.statFilters = [{ tag: { qt: 'final', q: 'enerRech_' }, value: 0.6, isMax: false }]
  const result = simulateExtremePanel(request)
  expect(result.stats.enerRech_).toBeGreaterThanOrEqual(1.6 - 1e-8)
  console.log('EXTREME_ALL_MAINS', { ms: result.elapsedMs, candidates: result.candidates, value: result.value })
}, 120000)

test('Scarlet Sands EM conversion participates in optimization and the result matches full evaluation', () => {
  const request = simpleExtremeRequest()
  request.live.character = { ...request.live.character, key: 'Cyno' }
  request.live.weapon = { ...request.live.weapon, key: 'StaffOfTheScarletSands' }
  request.live.targetTag = listCharacterFormulas('Cyno').find(f => f.group === 'skill' && f.dim === 'dmg')!.tag
  request.optimization.mainStatFilters = { sands: ['atk_', 'eleMas'], goblet: ['electro_dmg_'], circlet: ['critRate_', 'critDMG_'] }
  const result = simulateExtremePanel(request)
  expect(result.artifacts.some(a => a.substats.some(s => s.key === 'eleMas') || a.mainStatKey === 'eleMas')).toBe(true)
  expect(result.value).toBeCloseTo(evaluateCharacterBuild({ ...request.live, artifacts: result.artifacts, critMode: 'avg' }).targetValue, 6)
}, 120000)

test('selected four-piece scope and impossible upper constraints are honored', () => {
  const request = simpleExtremeRequest()
  request.setScope = 'filters'
  request.optimization = { ...request.optimization, setFilter4: ['CrimsonWitchOfFlames'], setFilter2: [], allow4pc: true, allow2pc: false, allowRainbow3: false, allowRainbow5: false }
  const result = simulateExtremePanel(request)
  expect(result.artifacts.every(a => a.setKey === 'CrimsonWitchOfFlames')).toBe(true)
  expect(result.patterns).toBe(1)
  request.optimization.statFilters = [{ tag: { qt: 'final', q: 'enerRech_' }, value: -2, isMax: true }]
  expect(() => simulateExtremePanel(request)).toThrow('没有合法')
}, 120000)

test('solver optimum agrees with exhaustive enumeration in a reduced legal search space', () => {
  const request = simpleExtremeRequest()
  request.live.targetTag = { src: '0', et: 'own', sheet: 'agg', qt: 'final', q: 'critRate_' }
  const fast = createArtifactStatEvaluator(request.live)
  const columns = request.live.artifacts.map(a => generateExtremeArtifacts(a.slotKey, a.mainStatKey, a.setKey, fast.dependencies))
  let maximum = -Infinity, enumerated = 0
  const selected: typeof request.live.artifacts[number][] = []
  const visit = (depth: number) => {
    if (depth === columns.length) { maximum = Math.max(maximum, fast.score(selected)); enumerated++; return }
    for (const a of columns[depth]!) { selected[depth] = a; visit(depth + 1) }
  }
  visit(0)
  expect(enumerated).toBeGreaterThan(1000)
  expect(simulateExtremePanel(request).value).toBeCloseTo(maximum, 9)
})

test('two selected two-piece sets remain the only sets in a 2+2 simulation', () => {
  const request = simpleExtremeRequest()
  request.setScope = 'filters'
  request.optimization = { ...request.optimization, setFilter2: ['GladiatorsFinale', 'ShimenawasReminiscence'], setFilter4: [], allow4pc: false, allow2pc: true, allowRainbow3: false, allowRainbow5: false }
  const result = simulateExtremePanel(request)
  expect(result.patterns).toBe(1)
  expect(result.artifacts.filter(a => a.setKey === 'GladiatorsFinale')).toHaveLength(2)
  expect(result.artifacts.filter(a => a.setKey === 'ShimenawasReminiscence')).toHaveLength(3)
})

test('warm exact search matches reference search with main stats, reaction and lower/upper constraints', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..')
  const bundled = await build({ entryPoints: [path.join(root, 'packages/go-bridge/src/__tests__/helpers/extremeReferenceWorker.ts')], bundle: true, write: false, format: 'cjs', platform: 'node', target: 'node22', logLevel: 'silent', alias: createGoAliases(root), define: { 'process.env.GIAO_REPO_ROOT': JSON.stringify(root) } })
  const worker = new Worker(bundled.outputFiles![0]!.text, { eval: true })
  const run = (request: ExtremePanelRequest, warmStart: boolean) => new Promise<any>((resolve, reject) => {
    const cleanup = () => { worker.off('message', message); worker.off('error', failed); worker.off('exit', exited) }
    const message = (response: any) => { cleanup(); response.error ? reject(new Error(response.error)) : resolve(response) }
    const failed = (error: Error) => { cleanup(); reject(error) }
    const exited = (code: number) => failed(new Error(`Extreme reference worker exited: ${code}`))
    worker.once('message', message); worker.once('error', failed); worker.once('exit', exited)
    worker.postMessage({ request, warmStart })
  })
  try {
    for (const constrained of [false, true]) {
      const request = simpleExtremeRequest()
      request.live.reaction = 'vaporize'
      request.optimization.mainStatFilters = { sands: ['atk_'], goblet: ['pyro_dmg_'], circlet: ['critDMG_'] }
      if (constrained) request.optimization.statFilters = [
        { tag: { qt: 'final', q: 'enerRech_' }, value: 0.6, isMax: false },
        { tag: { qt: 'final', q: 'critRate_' }, value: 1.1, isMax: true },
      ]
      const { result: reference } = await run(request, false)
      const { result: accelerated, phases, counters } = await run(request, true)
      expect(accelerated.value).toBeCloseTo(reference.value, 6)
      expect(accelerated.candidates).toBe(reference.candidates)
      expect(phases).toEqual(expect.arrayContaining(['prepare', 'generate', 'seed', 'prune', 'search', 'verify']))
      expect(counters.length).toBeGreaterThan(0)
    }
  } finally { await worker.terminate() }
}, 120000)
