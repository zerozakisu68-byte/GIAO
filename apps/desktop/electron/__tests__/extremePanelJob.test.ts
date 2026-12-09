// @vitest-environment node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { expect, test } from 'vitest'
import { evaluateCharacterBuild, listCharacterFormulas, type ExtremePanelRequest } from '@giao/go-bridge'
import fixture from '../../../../packages/go-bridge/src/__tests__/fixtures/durin-go-dark-pyro-cup.json'
import { ExtremePanelJob } from '../extremePanelJob'

test('real extreme process returns progress and live-verified results without blocking the caller', async () => {
  const live = { ...fixture, character: { key: 'Diluc', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } },
    weapon: { key: 'FavoniusGreatsword', level: 90, ascension: 6, refinement: 1 }, teammates: [], conditionals: [], customBuffs: {},
    targetTag: listCharacterFormulas('Diluc').find(f => f.name === 'skill_first')!.tag }
  const request = { live, optimization: { ...live, weapon: { ...live.weapon, id: 'weapon' }, allArtifacts: [], mainStatFilters: { sands: ['atk_'], goblet: ['pyro_dmg_'], circlet: ['critDMG_'] } }, setScope: 'equipped' } as unknown as ExtremePanelRequest
  const manager = new ExtremePanelJob(path.resolve(__dirname, '../../dist-electron/extremePanelProcess.cjs'), () => null)
  try {
    let ticked = false, progressed = false
    setTimeout(() => { ticked = true }, 0)
    const result = await manager.run(request, () => { progressed = true })
    expect(ticked).toBe(true); expect(progressed).toBe(true)
    expect(result.value).toBeCloseTo(evaluateCharacterBuild({ ...request.live, artifacts: result.artifacts, critMode: 'avg' }).targetValue, 6)
  } finally { manager.dispose() }
}, 30000)

test('cancel, abrupt exit and timeout preserve the manager and allow the next job', async () => {
  const file = path.join(os.tmpdir(), `giao-extreme-${randomUUID()}.cjs`)
  fs.writeFileSync(file, "process.once('message', p=>{ if(p.request.crash)process.exit(17); if(p.request.wait)setInterval(()=>{},1000); else process.send({type:'done',response:{alive:true}},()=>process.disconnect()) })")
  const manager = new ExtremePanelJob(file, () => null)
  try {
    await expect(manager.run({ crash: true } as unknown as ExtremePanelRequest, () => {})).rejects.toThrow('异常退出')
    const old = manager.run({ wait: true } as unknown as ExtremePanelRequest, () => {}).catch(e => e.message)
    const next = manager.run({} as ExtremePanelRequest, () => {})
    expect(await old).toContain('已取消')
    expect(await next).toEqual({ alive: true })
    const timeout = new ExtremePanelJob(file, () => null, 50)
    try { await expect(timeout.run({ wait: true } as unknown as ExtremePanelRequest, () => {})).rejects.toThrow('超时') }
    finally { timeout.dispose() }
  } finally { manager.dispose(); fs.unlinkSync(file) }
}, 30000)
