// @vitest-environment node
import path from 'node:path'
import { createRequire } from 'node:module'
import { afterAll, expect, test } from 'vitest'
import { listCharacterFormulas, optimizeArtifactsSync, registerBetaPack, type ArtifactSetKey, type CharacterKey, type ICharacter, type IWeapon, type ICachedArtifact, type OptimizeArtifactsRequest } from '@giao/go-bridge'
import { OptimizerJobManager } from '../optimizerJobManager'
import fixture from '../../../../packages/go-bridge/src/__tests__/fixtures/durin-go-dark-pyro-cup.json'

const betaPackPath = path.resolve(__dirname, '../../../../beta/pack.cjs')
const loaded = createRequire(import.meta.url)(betaPackPath)
registerBetaPack(loaded?.default?.default ?? loaded?.default ?? loaded)
afterAll(() => registerBetaPack(null))
const character = (key: string): ICharacter => ({ key: key as CharacterKey, level: 90, ascension: 6, constellation: 6, talent: { auto: 9, skill: 9, burst: 9 } })
const weapon: IWeapon = { key: 'FavoniusGreatsword', level: 90, ascension: 6, refinement: 1, location: '', lock: false }

test('reported Guard Q team finishes real optimizer prepare/solve at 1 and requested 10 threads, topN 1', async () => {
  const sets: ArtifactSetKey[] = ['GladiatorsFinale', 'WanderersTroupe', 'NoblesseOblige', 'EmblemOfSeveredFate', 'ViridescentVenerer', 'BlizzardStrayer', 'TenacityOfTheMillelith', 'DeepwoodMemories', 'OceanHuedClam', 'ShimenawasReminiscence']
  const allArtifacts = sets.flatMap((setKey, i) => fixture.artifacts.map(a => ({ ...a, id: `${setKey}_${a.slotKey}`, setKey, location: '', substats: a.substats.map(s => ({ ...s, value: s.key === 'critDMG_' ? s.value + i * .37 : s.value })) }))) as unknown as ICachedArtifact[]
  const request: OptimizeArtifactsRequest = {
    character: character('Sandrone'), weapon: { ...weapon, id: 'test' }, allArtifacts,
    targetTag: listCharacterFormulas('Sandrone').find(f => f.dim === 'dmg')!.tag,
    teammates: [{ character: character('Odette'), weapon: { ...weapon, key: 'FavoniusCodex' } }, { character: character('Anastasya'), weapon: { ...weapon, key: 'FavoniusSword' } }, { character: character('Danica'), weapon }],
    conditionals: [{ src: '3', sheet: 'Danica', name: 'form', value: 'guard' }, { src: '3', sheet: 'Danica', name: 'qEnhanced', value: 1 }, { src: '3', sheet: 'Danica', name: 'anchorActive', value: 1 }, { src: '2', sheet: 'Anastasya', name: 'blessing', value: 'mercy' }, { src: '2', sheet: 'Anastasya', name: 'qBuffActive', value: 1 }],
    setFilter4: sets, allow4pc: true, allow2pc: false, allowRainbow3: false, allowRainbow5: false, topN: 1,
    excludeTeammateArtifacts: false,
  }
  const expected = optimizeArtifactsSync(request)
  expect(expected.builds).toHaveLength(1)
  for (const maxThreads of [1, 10]) {
    const stages: string[] = []; let solveWorkers = 0
    const manager = new OptimizerJobManager({ workerPath: path.resolve(__dirname, '../../dist-electron/optimizerWorker.cjs'), getBetaPackPath: () => betaPackPath, onProgress: () => {}, onStage: stage => stages.push(stage), onWorkerSpawned: (_worker, stage) => { if (stage === 'solve') solveWorkers++ }, cpuCount: 10, parallelThreshold: 1 })
    try {
      const result = await manager.run({ ...request, maxThreads })
      expect(result.cancelled).toBe(false); expect(result.builds).toHaveLength(1)
      expect(stages).toEqual(['prepare', 'solve'])
      expect(solveWorkers).toBe(maxThreads)
      expect(result.builds[0]!.targetValue).toBeCloseTo(expected.builds[0]!.targetValue, 6)
      expect(result.builds[0]!.artifactIds).toEqual(expected.builds[0]!.artifactIds)
    } finally { manager.cancelCurrent('test_cleanup') }
  }
}, 60000)
