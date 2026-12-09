// @vitest-environment node
import path from 'node:path'
import os from 'node:os'
import { createRequire } from 'node:module'
import { afterAll, expect, test, vi } from 'vitest'
import { simulateExtremePanel, type ExtremePanelRequest } from '@giao/go-bridge'
import { runExtremeParallel } from '../extremeParallel'
import { ExtremePanelJob } from '../extremePanelJob'
import { listCharacterFormulas, getGameNames, registerBetaPack, evaluateCharacterBuild } from '@giao/go-bridge'
import fixture from '../../../../packages/go-bridge/src/__tests__/fixtures/durin-go-dark-pyro-cup.json'

const worker = path.resolve(__dirname, '../../dist-electron/extremePanelProcess.cjs')
// Ensure these small fixtures exercise two workers even on a busy test host.
const memory = vi.spyOn(os, 'freemem').mockReturnValue(4 * 1024 ** 3)
afterAll(() => memory.mockRestore())
function request(): ExtremePanelRequest {
  const live = { ...fixture, character: { key: 'Diluc', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } },
    weapon: { key: 'FavoniusGreatsword', level: 90, ascension: 6, refinement: 1, location: '', lock: false },
    teammates: [], conditionals: [], customBuffs: {}, reaction: 'none', frames: undefined, critMode: 'crit',
    targetTag: listCharacterFormulas('Diluc').find(f => f.name === 'skill_first')!.tag }
  return { live, optimization: { ...live, weapon: { ...live.weapon, id: 'w' }, allArtifacts: [], maxThreads: 2,
    setFilter4: ['GladiatorsFinale', 'ShimenawasReminiscence', 'EchoesOfAnOffering', 'VermillionHereafter'],
    allow4pc: true, allow2pc: false, allowRainbow3: false, allowRainbow5: false,
    mainStatFilters: { sands: ['atk_'], goblet: ['pyro_dmg_'], circlet: ['critDMG_'] } }, setScope: 'filters' } as unknown as ExtremePanelRequest
}
test('parallel complete set groups preserve tied winner artifact IDs, stats and all patterns', async () => {
  const r = request(), before = JSON.stringify(r), reference = simulateExtremePanel(r)
  const progress: number[] = []
  let workers = 0
  const parallel = await runExtremeParallel(r, worker, null, p => progress.push(p.done), { concurrency: 2, minPatterns: 2, minPatternMs: 0, onWorkerSpawn: () => { workers++ } })
  expect(workers).toBe(2)
  expect(parallel.value).toBe(reference.value)
  expect(parallel.artifacts).toEqual(reference.artifacts)
  expect(parallel.stats).toEqual(reference.stats)
  expect(parallel.patterns).toBe(reference.patterns)
  expect(parallel.candidates).toBe(reference.candidates)
  expect(progress.at(-1)).toBe(reference.patterns)
  expect(JSON.stringify(r)).toBe(before)
}, 120000)

test('later winning sets, per-frame reactions and constraints retain exact serial results', async () => {
  const r = request()
  r.optimization.setFilter4 = ['GladiatorsFinale', 'HuskOfOpulentDreams', 'HeartOfDepth', 'CrimsonWitchOfFlames']
  r.live.frames = [{ id: 'vape', tag: r.live.targetTag, multiplier: 1, reaction: 'vaporize' }, { id: 'plain', tag: r.live.targetTag, multiplier: 2, reaction: 'none' }]
  r.live.customBuffs = { eleMas: 200 }
  r.optimization.statFilters = [{ tag: { qt: 'final', q: 'critRate_' }, value: .85, isMax: false }]
  const reference = simulateExtremePanel(r)
  const parallel = await runExtremeParallel(r, worker, null, () => {}, { concurrency: 2, minPatterns: 2, minPatternMs: 0 })
  expect(parallel.value).toBe(reference.value)
  expect(parallel.artifacts).toEqual(reference.artifacts)
  expect(parallel.stats).toEqual(reference.stats)
}, 120000)

test('an infeasible group does not hide a feasible group; all-infeasible and broken workers reject', async () => {
  const r = request()
  r.optimization.setFilter4 = ['GladiatorsFinale', 'NoblesseOblige', 'ArchaicPetra', 'CrimsonWitchOfFlames']
  r.optimization.statFilters = [{ tag: { qt: 'final', q: 'dmg_', ele: 'geo' }, value: .1, isMax: false }]
  const reference = simulateExtremePanel(r)
  expect((await runExtremeParallel(r, worker, null, () => {}, { concurrency: 2, minPatterns: 2, minPatternMs: 0 })).artifacts).toEqual(reference.artifacts)
  r.optimization.statFilters[0]!.value = 10
  await expect(runExtremeParallel(r, worker, null, () => {}, { concurrency: 2, minPatterns: 2, minPatternMs: 0 })).rejects.toThrow('没有合法')
  await expect(runExtremeParallel(request(), `${worker}.missing`, null, () => {}, { concurrency: 2, minPatterns: 2, minPatternMs: 0 })).rejects.toThrow()
}, 120000)

test('isolated process cancels, then a fresh request returns the exact serial result', async () => {
  const job = new ExtremePanelJob(worker, () => null)
  try {
    const r = request(), pending = job.run(r, () => job.cancel())
    await expect(pending).rejects.toThrow('取消')
    r.optimization.maxThreads = 1
    expect((await job.run(r, () => {})).artifacts).toEqual(simulateExtremePanel(r).artifacts)
  } finally { job.dispose() }
}, 120000)

test('low memory and cheap searches retain exact serial results without spawning a worker', async () => {
  const r = request(), reference = simulateExtremePanel(r)
  memory.mockReturnValueOnce(512 * 1024 ** 2)
  expect((await runExtremeParallel(r, `${worker}.missing`, null, () => {}, { concurrency: 2, minPatterns: 2, minPatternMs: 0 })).artifacts).toEqual(reference.artifacts)
  expect((await runExtremeParallel(r, `${worker}.missing`, null, () => {}, { concurrency: 2, minPatterns: 2, minPatternMs: Infinity })).artifacts).toEqual(reference.artifacts)
}, 120000)

test('converted weapons and current Beta formulas remain identical across complete set groups', async () => {
  const betaPath = path.resolve(__dirname, '../../../../beta/pack.cjs')
  const mod = createRequire(import.meta.url)(betaPath)
  registerBetaPack(mod?.default?.default ?? mod?.default ?? mod)
  try {
    for (const beta of [false, true]) {
      const r = request(), key = beta ? 'Danica' as typeof r.live.character.key : 'Cyno'
      r.live.character = { ...r.live.character, key }
      const weaponType = getGameNames().characters[key]!.weaponType
      r.live.weapon = { ...r.live.weapon, level: beta ? 1 : 90, ascension: beta ? 0 : 6, key: beta
        ? ({ sword: 'DullBlade', polearm: 'BeginnersProtector', claymore: 'WasterGreatsword', catalyst: 'ApprenticesNotes', bow: 'HuntersBow' } as const)[weaponType]
        : 'StaffOfTheScarletSands' }
      r.live.targetTag = listCharacterFormulas(key).find(f => f.name === (beta ? 'normal_0' : 'burst_normal_0'))!.tag
      r.live.customBuffs = { eleMas: 200 }
      expect(evaluateCharacterBuild(r.live).targetValue, `${key} initial damage`).toBeGreaterThan(0)
      const reference = (() => { try { return simulateExtremePanel(r) } catch (error) { throw new Error(`${key} reference failed`, { cause: error }) } })()
      expect(reference.value).toBeGreaterThan(0)
      const parallel = await runExtremeParallel(r, worker, betaPath, () => {}, { concurrency: 2, minPatterns: 2, minPatternMs: 0 })
      expect(parallel.value).toBe(reference.value)
      expect(parallel.artifacts).toEqual(reference.artifacts)
      expect(parallel.stats).toEqual(reference.stats)
    }
  } finally { registerBetaPack(null) }
}, 120000)
