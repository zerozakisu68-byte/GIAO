// @vitest-environment node
import path from 'node:path'
import { Worker } from 'node:worker_threads'
import { expect, test } from 'vitest'
import { listCharacterFormulas, type InvestmentRequest } from '@giao/go-bridge'

test('built investment worker reports progress and serializable full constellation table', async () => {
  const live: InvestmentRequest['live'] = { character: { key: 'Diluc', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } }, weapon: { key: 'FavoniusGreatsword', level: 90, ascension: 6, refinement: 1, location: '', lock: false }, artifacts: [], targetTag: listCharacterFormulas('Diluc').find(f => f.name === 'skill_first')!.tag }
  const request: InvestmentRequest = { mode: 'quick', live, optimization: { ...live, weapon: { ...live.weapon, id: 'w' }, allArtifacts: [] }, budget: 4, members: [{ enabled: true, maxConstellation: 6, selectedConstellations: [2] }] }
  const worker = new Worker(path.resolve(__dirname, '../../dist-electron/optimizerWorker.cjs'), { workerData: { mode: 'investment', request } })
  let updates = 0
  try {
    const r: any = await new Promise((resolve, reject) => {
      worker.on('message', m => { if (m.type === 'investment_progress') updates++; else if (m.type === 'investment_done') resolve(m.response); else if (m.type === 'error') reject(new Error(m.message)) })
      worker.once('error', reject)
    })
    expect(updates).toBeGreaterThanOrEqual(1); expect(updates).toBeLessThanOrEqual(7); expect(r.rows).toHaveLength(6)
    expect(r.baseline.value).toBeGreaterThan(0)
    expect(r.rows.find((r: any) => r.constellations[0] === 3).value).toBeGreaterThan(r.baseline.value)
  } finally { await worker.terminate() }
}, 30000)
