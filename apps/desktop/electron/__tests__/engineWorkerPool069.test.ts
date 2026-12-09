// @vitest-environment node
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'
import { once } from 'node:events'
import { afterEach, expect, test } from 'vitest'
import { listCharacterFormulas, optimizeArtifactsSync, type OptimizeArtifactsRequest, type ICachedArtifact } from '@giao/go-bridge'
import { OptimizerJobManager } from '../optimizerJobManager'
import { EngineWorkerPool, engineBetaSignature } from '../engineWorkerPool'
import fixture from '../../../../packages/go-bridge/src/__tests__/fixtures/durin-go-dark-pyro-cup.json'

const workerPath = path.resolve(__dirname, '../../dist-electron/optimizerWorker.cjs')
const searchWorkerPath = path.resolve(__dirname, '../../dist-electron/optimizerSearchWorker.cjs')
const cleanup: Array<() => void> = []
afterEach(() => { for (const close of cleanup.splice(0)) close() })
function request(): OptimizeArtifactsRequest {
  return {
    character: { key: 'HuTao', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } },
    weapon: { key: 'StaffOfHoma', id: 'homa', level: 90, ascension: 6, refinement: 1, location: '', lock: false },
    allArtifacts: fixture.artifacts.flatMap((a, i) => [a, { ...a, id: `other-${i}`, setKey: 'GladiatorsFinale' }]) as unknown as ICachedArtifact[],
    targetTag: listCharacterFormulas('HuTao').find(f => f.name === 'charged')!.tag,
    conditionals: [{ src: '0', sheet: 'HuTao', name: 'GuideToAfterlifeVoyage', value: 1 }],
    topN: 5, maxThreads: 1, allowRainbow: true,
  }
}

test('real warm prepare/finalize keeps ordered Top-N, stats and baseline exact across changed requests', async () => {
  const threads = new Set<number>(), times: number[] = []
  const manager = new OptimizerJobManager({ workerPath, searchWorkerPath, reuseEngineWorker: true,
    getBetaPackPath: () => null, onProgress: () => {}, onWorkerSpawned: (w, stage) => { if (stage === 'prepare') threads.add(w.threadId) } })
  cleanup.push(() => manager.dispose())
  for (const c of [0, 2, 0]) {
    const r = request(); r.character.constellation = c
    const reference = optimizeArtifactsSync(r)
    const start = performance.now(), result = await manager.run(r)
    times.push(performance.now() - start)
    expect(result.cancelled).toBe(false)
    expect(result.builds).toEqual(reference.builds)
    expect(result.baselineValue).toEqual(reference.baselineValue)
    expect(manager.getActiveWorkerCount()).toBe(0)
  }
  expect(threads.size).toBe(1)
  console.log('ENGINE_POOL_COLD_WARM_MS', times)
}, 30000)

test('cancelled warm work cannot leak into the following job', async () => {
  let cancel = false
  const manager = new OptimizerJobManager({ workerPath, searchWorkerPath, reuseEngineWorker: true,
    getBetaPackPath: () => null, onProgress: () => {}, onStage: stage => { if (cancel && stage === 'prepare') manager.cancelCurrent() } })
  cleanup.push(() => manager.dispose())
  await manager.run(request())
  cancel = true
  expect((await manager.run(request())).cancelled).toBe(true)
  cancel = false
  expect((await manager.run(request())).builds).toEqual(optimizeArtifactsSync(request()).builds)
}, 30000)

test('warm coordinator preserves identical ordered Top-N with single and parallel numeric shards', async () => {
  const manager = new OptimizerJobManager({ workerPath, searchWorkerPath, reuseEngineWorker: true,
    getBetaPackPath: () => null, onProgress: () => {}, cpuCount: 2, parallelThreshold: 1 })
  cleanup.push(() => manager.dispose())
  const r = request(), reference = optimizeArtifactsSync(r)
  for (const maxThreads of [1, 2, 1]) {
    const result = await manager.run({ ...r, maxThreads })
    expect(result.builds).toEqual(reference.builds)
    expect(result.baselineValue).toBe(reference.baselineValue)
  }
}, 30000)

test('rapid restart during solve cannot terminate the newer job sharing the idle engine', async () => {
  let restart = false, next: ReturnType<OptimizerJobManager['run']> | undefined
  const replacement = request(); replacement.character.constellation = 2
  const manager = new OptimizerJobManager({ workerPath, searchWorkerPath, reuseEngineWorker: true,
    getBetaPackPath: () => null, onProgress: () => {}, onStage: stage => {
      if (restart && stage === 'solve') { restart = false; next = manager.run(replacement) }
    } })
  cleanup.push(() => manager.dispose())
  await manager.run(request())
  restart = true
  expect((await manager.run(request())).cancelled).toBe(true)
  expect((await next!).builds).toEqual(optimizeArtifactsSync(replacement).builds)
  expect(manager.getActiveWorkerCount()).toBe(0)
}, 30000)

test('a Beta change between preparation and verification rejects mixing versions, then recovers', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'giao-warm-beta-'))
  const betaPath = path.join(dir, 'pack.cjs')
  const pack = (version: string) => `module.exports={manifest:{packVersion:'${version}',gameBetaVersion:'test',characters:[],weapons:[],artifactSets:[],assets:{characters:{},weapons:{},artifactSets:{}}},gameNamesPatch:{characters:{},weapons:{},artifactSets:{}},condCatalogPatch:{},formulaNamesPatch:{},specialReactionMetaPatch:{},listCharacterFormulas:()=>[],buildTeamEntries:()=>[],buildTargetNode:()=>null}`
  fs.writeFileSync(betaPath, pack('one'))
  let change = true
  const manager = new OptimizerJobManager({ workerPath, searchWorkerPath, reuseEngineWorker: true,
    getBetaPackPath: () => betaPath, onProgress: () => {}, onStage: stage => {
      if (change && stage === 'solve') { change = false; fs.writeFileSync(betaPath, pack('version-two')) }
    } })
  cleanup.push(() => { manager.dispose(); fs.rmSync(dir, { recursive: true, force: true }) })
  await expect(manager.run(request())).rejects.toThrow('Beta资料已更新')
  expect(manager.getActiveWorkerCount()).toBe(0)
  expect((await manager.run(request())).builds).toEqual(optimizeArtifactsSync(request()).builds)
}, 30000)

function fixturePool(idleMs = 10000, maxUses = 24) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'giao-warm-engine-'))
  const file = path.join(dir, 'worker.cjs')
  fs.writeFileSync(file, `const {parentPort}=require('node:worker_threads');parentPort.on('message',m=>{if(m.payload.crash)throw Error('fixture crash');parentPort.postMessage(m.payload)})`)
  const pool = new EngineWorkerPool(file, idleMs, maxUses)
  cleanup.push(() => { pool.dispose(); fs.rmSync(dir, { recursive: true, force: true }) })
  return { pool, dir }
}

test('pool isolates changed Beta signatures, survives errors, and clears old job listeners', async () => {
  const { pool, dir } = fixturePool()
  const beta = path.join(dir, 'beta.cjs'); fs.writeFileSync(beta, 'one')
  const first = pool.acquire({ value: 1 }, beta)
  expect((await once(first, 'message'))[0]).toEqual({ value: 1 })
  pool.on(first, 'message', () => { throw Error('stale callback') })
  pool.release(first)
  const same = pool.acquire({ value: 2 }, beta)
  expect(same).toBe(first)
  expect((await once(same, 'message'))[0]).toEqual({ value: 2 })
  pool.release(same)
  const previousSignature = engineBetaSignature(beta)
  fs.writeFileSync(beta, 'version two has a different size')
  expect(() => pool.acquire({}, beta, previousSignature)).toThrow('Beta资料已更新')
  const changed = pool.acquire({ value: 3 }, beta)
  expect(changed).not.toBe(first)
  expect((await once(changed, 'message'))[0]).toEqual({ value: 3 })
  pool.release(changed)
  const broken = pool.acquire({ crash: true }, beta)
  await new Promise<void>(resolve => broken.once('error', () => resolve()))
  const next = pool.acquire({ alive: true }, beta)
  expect(next).not.toBe(broken)
  expect((await once(next, 'message'))[0]).toEqual({ alive: true })
  pool.release(next)
}, 15000)

test('idle timeout, use limit and disposal actually terminate retained threads', async () => {
  const { pool } = fixturePool(20, 2)
  const first = pool.acquire({}, null); await once(first, 'message'); pool.release(first)
  const second = pool.acquire({}, null); expect(second).toBe(first); await once(second, 'message')
  const retired = once(second, 'exit'); pool.release(second); await retired
  const idle = pool.acquire({}, null); await once(idle, 'message')
  const idleExit = once(idle, 'exit'); pool.release(idle); await idleExit
  const last = pool.acquire({}, null); await once(last, 'message')
  const lastExit = once(last, 'exit'); pool.release(last); pool.dispose(); await lastExit
  expect(() => pool.acquire({}, null)).toThrow('已关闭')
}, 15000)
