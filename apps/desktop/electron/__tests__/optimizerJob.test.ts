// @vitest-environment node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { Worker } from 'node:worker_threads'
import { afterEach, describe, expect, test } from 'vitest'
import {
  listCharacterFormulas,
  prepareOptimizeShardPlan,
  type ICachedArtifact,
  type ICachedWeapon,
  type ICharacter,
  type OptimizeArtifactsRequest,
} from '@giao/go-bridge'
import { OptimizerJobManager, splitOptimizeWorks } from '../optimizerJobManager'

const workerPath = path.resolve(__dirname, '../../dist-electron/optimizerWorker.cjs')
const searchWorkerPath = path.resolve(__dirname, '../../dist-electron/optimizerSearchWorker.cjs')
const activeManagers: OptimizerJobManager[] = []

afterEach(() => {
  while (activeManagers.length > 0) {
    activeManagers.pop()!.cancelCurrent('test_cleanup')
  }
})

function makeOptRequest(maxThreads: number, artCountPerSlot = 2): OptimizeArtifactsRequest {
  const raiden: ICharacter = {
    key: 'RaidenShogun',
    level: 90,
    ascension: 6,
    constellation: 0,
    talent: { auto: 9, skill: 9, burst: 9 },
  }
  const weapon: ICachedWeapon = {
    id: 'wep_test_1',
    key: 'EngulfingLightning',
    level: 90,
    ascension: 6,
    refinement: 1,
    location: 'RaidenShogun',
    lock: false,
  }
  const slots = ['flower', 'plume', 'sands', 'goblet', 'circlet'] as const
  const mainStats = {
    flower: 'hp',
    plume: 'atk',
    sands: 'enerRech_',
    goblet: 'electro_dmg_',
    circlet: 'critRate_',
  } as const
  const mainStatVals = {
    flower: 4780,
    plume: 311,
    sands: 0.518,
    goblet: 0.466,
    circlet: 0.311,
  } as const
  const allArtifacts: ICachedArtifact[] = []
  for (const slot of slots) {
    for (let i = 0; i < artCountPerSlot; i++) {
      allArtifacts.push({
        id: `${slot}_${i}`,
        setKey: i % 2 === 0 ? 'EmblemOfSeveredFate' : 'GladiatorsFinale',
        slotKey: slot,
        level: 20,
        rarity: 5,
        mainStatKey: mainStats[slot],
        mainStatVal: mainStatVals[slot],
        location: i === 0 ? 'RaidenShogun' : '',
        lock: false,
        unactivatedSubstats: [],
        substats: [
          { key: 'critRate_', value: 3.9 + i * 2.5, accurateValue: 3.9 + i * 2.5, rolls: [], efficiency: 0 },
          { key: 'critDMG_', value: 14.0 + i * 3.5, accurateValue: 14.0 + i * 3.5, rolls: [], efficiency: 0 },
          { key: 'enerRech_', value: 11.0, accurateValue: 11.0, rolls: [], efficiency: 0 },
          { key: 'atk_', value: 5.3, accurateValue: 5.3, rolls: [], efficiency: 0 },
        ],
      })
    }
  }
  const burstFormula = listCharacterFormulas('RaidenShogun').find(
    (f) => f.name === 'burst_dmg' || f.id.includes('burst')
  )!
  return {
    character: raiden,
    weapon,
    allArtifacts,
    targetTag: burstFormula.tag,
    maxThreads,
    topN: 3,
    allowRainbow: true,
  }
}

describe('OptimizerJobManager (B1 + B5)', () => {
  for (const topN of [1, 5, 10]) test(`global Top-${topN} matches the original ordered search, including tied slots`, async () => {
    const manager = new OptimizerJobManager({ workerPath, searchWorkerPath, getBetaPackPath: () => null, onProgress: () => {}, cpuCount: 2, parallelThreshold: 1 })
    activeManagers.push(manager)
    const request = { ...makeOptRequest(1, 4), topN }
    const reference = await manager.run(request)
    const parallel = await manager.run({ ...request, maxThreads: 2 })
    expect(parallel.cancelled).toBe(false)
    expect(parallel.builds).toEqual(reference.builds)
  })
  test('splitting a single Cartesian work covers every combination exactly once', () => {
    const work = { ids: [['w'], ['a', 'b', 'c'], ['x', 'y']], count: 6 }
    const before = structuredClone(work), parts = splitOptimizeWorks([work], 5)
    const tuples = parts.flatMap(part => part.ids[1]!.flatMap(a => part.ids[2]!.map(b => `${a}/${b}`)))
    expect(tuples.sort()).toEqual(['a/x','a/y','b/x','b/y','c/x','c/y'])
    expect(parts.reduce((n, part) => n + part.count, 0)).toBe(6)
    expect(work).toEqual(before)
  })

  test('a single unrestricted work uses multiple solve workers and retains the exact Top-N', async () => {
    const req = makeOptRequest(1, 4)
    req.allArtifacts = req.allArtifacts.map(a => ({ ...a, setKey: 'GladiatorsFinale', substats: a.substats.filter(s => s.key !== a.mainStatKey) }))
    req.allowRainbow5 = true
    expect(prepareOptimizeShardPlan(req).works).toHaveLength(1)
    let spawned = 0
    const m = new OptimizerJobManager({ workerPath, searchWorkerPath, getBetaPackPath: () => null, onProgress: () => {},
      cpuCount: 2, parallelThreshold: 1, onWorkerSpawned: (_worker, stage) => { if(stage==='solve')spawned++ } })
    activeManagers.push(m)
    const reference = await m.run(req)
    spawned = 0
    const parallel = await m.run({ ...req, maxThreads: 2 })
    expect(spawned).toBe(2)
    expect(parallel.builds).toEqual(reference.builds)
  })

  test('prepareOptimizeShardPlan output survives structuredClone cleanly', () => {
    const req = makeOptRequest(1, 2)
    const plan = prepareOptimizeShardPlan(req)
    expect(plan.emptyResponse).toBeUndefined()
    const cloned = structuredClone(plan)
    expect(cloned.works.length).toBe(plan.works.length)
    expect(cloned.pruned.candidates.length).toBe(plan.pruned.candidates.length)
  })

  test('single-thread and multi-thread shard execution produce identical Top-N builds', async () => {
    const req1 = makeOptRequest(1, 3)
    const req2 = makeOptRequest(2, 3)

    const m1 = new OptimizerJobManager({
      workerPath,
      searchWorkerPath,
      getBetaPackPath: () => null,
      onProgress: () => {},
      cpuCount: Math.max(2, os.cpus().length),
      parallelThreshold: 1, // force multi-shard on req2
    })
    activeManagers.push(m1)

    const res1 = await m1.run(req1)
    const res2 = await m1.run(req2)

    expect(res1.cancelled).toBe(false)
    expect(res2.cancelled).toBe(false)
    expect(res1.builds.length).toBe(3)
    expect(res2.builds.map((b) => b.artifactIds)).toEqual(res1.builds.map((b) => b.artifactIds))
    expect(res2.builds[0]!.targetValue).toBeCloseTo(res1.builds[0]!.targetValue, 4)
  })

  test('cancels during prepare phase cleanly and settles promise', async () => {
    const mgr = new OptimizerJobManager({
      workerPath,
      searchWorkerPath,
      getBetaPackPath: () => null,
      onProgress: () => {},
    })
    activeManagers.push(mgr)

    const p = mgr.run(makeOptRequest(1, 4))
    mgr.cancelCurrent('test_prepare_cancel')
    const res = await p
    expect(res.cancelled).toBe(true)
    expect(mgr.getActiveWorkerCount()).toBe(0)
  })

  test('cancels during solve phase via SharedArrayBuffer and rapid double-start supersedes old job', async () => {
    const progressEvents: number[] = []
    const mgr = new OptimizerJobManager({
      workerPath,
      searchWorkerPath,
      getBetaPackPath: () => null,
      onProgress: (p) => progressEvents.push(p.computed),
      parallelThreshold: 1,
      cpuCount: 2,
      cancelTerminateTimeoutMs: 150,
    })
    activeManagers.push(mgr)

    // Large combination count so solve phase takes measurable time
    const largeReq = makeOptRequest(2, 12)
    const p1 = mgr.run(largeReq)
    // Supersede immediately with a small fast job
    const smallReq = makeOptRequest(1, 2)
    const p2 = mgr.run(smallReq)

    const [r1, r2] = await Promise.all([p1, p2])
    expect(r1.cancelled).toBe(true)
    expect(r2.cancelled).toBe(false)
    expect(r2.builds.length).toBeGreaterThan(0)
    expect(mgr.getActiveWorkerCount()).toBe(0)
  })

  test('rejects cleanly and cleans workers when worker script errors', async () => {
    const badMgr = new OptimizerJobManager({
      workerPath: path.resolve(__dirname, 'nonexistent_worker.cjs'),
      getBetaPackPath: () => null,
      onProgress: () => {},
    })
    activeManagers.push(badMgr)

    await expect(badMgr.run(makeOptRequest(1, 2))).rejects.toThrow()
    expect(badMgr.getActiveWorkerCount()).toBe(0)
  })

  test('cancels after entering real solve stage and resolves cancelled:true promptly', async () => {
    let enteredSolveResolve!: () => void
    const enteredSolve = new Promise<void>((resolve) => {
      enteredSolveResolve = resolve
    })
    const exitedPromises: Promise<number>[] = []

    const mgr = new OptimizerJobManager({
      workerPath,
      searchWorkerPath,
      getBetaPackPath: () => null,
      onProgress: () => {},
      onStage: (stage) => {
        if (stage === 'solve') enteredSolveResolve()
      },
      onWorkerSpawned: (w: Worker) => {
        exitedPromises.push(new Promise<number>((resolve) => w.once('exit', resolve)))
      },
      parallelThreshold: 1,
      cpuCount: 2,
      cancelTerminateTimeoutMs: 300,
    })
    activeManagers.push(mgr)

    const runPromise = mgr.run(makeOptRequest(2, 12))
    await enteredSolve
    mgr.cancelCurrent('test_solve_cancel')

    const res = await runPromise
    expect(res.cancelled).toBe(true)
    expect(mgr.getActiveWorkerCount()).toBe(0)
    expect(exitedPromises.length).toBeGreaterThanOrEqual(2)
    await Promise.all(exitedPromises)
  })

  test('cancel timeout fallback forcefully terminates hung shard worker and resolves cancelled:true', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'giao-hang-worker-'))
    const hangWorkerPath = path.join(tmpDir, 'hangWorker.cjs')
    fs.writeFileSync(
      hangWorkerPath,
      `
const { parentPort, workerData } = require('node:worker_threads');
if (workerData.mode === 'prepare') {
  parentPort.postMessage({
    type: 'prepared',
    plan: {
      pruned: { nodes: [], minimum: [], candidates: [] },
      works: [{ count: 1000, filters: [] }],
      topN: 1,
      initialSkipped: 0,
      initialRemaining: 1000,
      totalUnpruned: 1000,
      baselineValue: null,
      t0: Date.now(),
    },
  });
  parentPort.close();
} else if (workerData.mode === 'shard') {
  // Deliberately ignore cancel and stay alive until manager cancelTerminateTimeoutMs fires
  setInterval(() => {}, 1000);
}
`,
      'utf8'
    )

    try {
      let enteredSolveResolve!: () => void
      const enteredSolve = new Promise<void>((resolve) => {
        enteredSolveResolve = resolve
      })
      const exitedPromises: Promise<number>[] = []

      const mgr = new OptimizerJobManager({
        workerPath: hangWorkerPath,
        getBetaPackPath: () => null,
        onProgress: () => {},
        onStage: (stage) => {
          if (stage === 'solve') enteredSolveResolve()
        },
        onWorkerSpawned: (w: Worker) => {
          exitedPromises.push(new Promise<number>((resolve) => w.once('exit', resolve)))
        },
        cancelTerminateTimeoutMs: 120,
      })
      activeManagers.push(mgr)

      const t0 = Date.now()
      const runPromise = mgr.run(makeOptRequest(1, 2))
      await enteredSolve
      mgr.cancelCurrent('test_timeout_fallback')

      const res = await runPromise
      expect(res.cancelled).toBe(true)
      expect(Date.now() - t0).toBeLessThan(3000)
      expect(mgr.getActiveWorkerCount()).toBe(0)
      expect(exitedPromises.length).toBe(2)
      await Promise.all(exitedPromises)
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  })

  test('all real spawned workers exit across consecutive runs, empty results, and errors', async () => {
    const trackedExits: Array<{ stage: string; exited: boolean; done: Promise<number> }> = []
    const trackWorker = (w: Worker, stage: string) => {
      const entry = {
        stage,
        exited: false,
        done: new Promise<number>((resolve) => {
          w.once('exit', (code) => {
            entry.exited = true
            resolve(code)
          })
        }),
      }
      trackedExits.push(entry)
    }

    const mgr = new OptimizerJobManager({
      workerPath,
      searchWorkerPath,
      getBetaPackPath: () => null,
      onProgress: () => {},
      onWorkerSpawned: (w, stage) => trackWorker(w, stage),
      parallelThreshold: 1,
      cpuCount: 2,
    })
    activeManagers.push(mgr)

    // 1. Consecutive normal runs (1T then 2T)
    const r1 = await mgr.run(makeOptRequest(1, 2))
    const r2 = await mgr.run(makeOptRequest(2, 3))
    expect(r1.builds.length).toBeGreaterThan(0)
    expect(r2.builds.length).toBeGreaterThan(0)

    // 2. Empty result run (no artifacts)
    const emptyReq = { ...makeOptRequest(1, 2), allArtifacts: [] }
    const rEmpty = await mgr.run(emptyReq)
    expect(rEmpty.builds.length).toBe(0)
    expect(rEmpty.cancelled).toBe(false)

    // 3. Worker error run
    const errMgr = new OptimizerJobManager({
      workerPath: path.resolve(__dirname, 'nonexistent_worker.cjs'),
      getBetaPackPath: () => null,
      onProgress: () => {},
      onWorkerSpawned: (w, stage) => trackWorker(w, stage),
    })
    activeManagers.push(errMgr)
    await expect(errMgr.run(makeOptRequest(1, 2))).rejects.toThrow()

    await Promise.all(trackedExits.map((e) => e.done))
    expect(trackedExits.length).toBeGreaterThanOrEqual(6)
    expect(trackedExits.every((e) => e.exited)).toBe(true)
    expect(mgr.getActiveWorkerCount()).toBe(0)
    expect(errMgr.getActiveWorkerCount()).toBe(0)
  })
})
