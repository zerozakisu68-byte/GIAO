import { expect, test } from 'vitest'
import { createLiveEvaluationSession, evaluateFullDamageSheet, evaluateLiveTeamSnapshot, type LiveTeamSnapshotRequest } from '../engine/OptimizerAdapter'
import { getSheetLocalizedConditionals } from '../engine/CondCatalog'
import { calculationContracts069 } from './fixtures/calculationContracts069'

test('bounded sessions preserve every live/sheet field of all independent calculation contracts', () => {
  const session = createLiveEvaluationSession()
  for (const { id, request } of calculationContracts069) {
    expect(session.evaluateLive(request), id).toEqual(evaluateLiveTeamSnapshot(request))
    expect(session.evaluateSheet(request), id).toEqual(evaluateFullDamageSheet(request))
    expect(session.diagnostics().size).toBeLessThanOrEqual(12)
  }
  expect(session.diagnostics().hits).toBeGreaterThan(0)
}, 60000)

test('same-context card batches, trigger toggles, crit modes and mutated inputs stay isolated', () => {
  const session = createLiveEvaluationSession()
  const request = structuredClone(calculationContracts069.find(c => c.id === 'mona-swirl-hydro-true')!.request)
  const variants: LiveTeamSnapshotRequest[] = [request,
    { ...request, customBuffs: { eleMas: 500, atk_: 25 } },
    { ...request, critMode: 'crit', enemy: { level: 95, resistance: .4 } },
    { ...request, critMode: 'nonCrit', activeMember: '1' },
    { ...request, character: { ...request.character, constellation: 6, level: 80 } },
    { ...request, weapon: { ...request.weapon, refinement: 5, level: 80, ascension: 5 } },
    { ...request, teammates: request.teammates?.map(m => ({ ...m, statOverrides: { eleMas: 123, atk: 1500 } })) },
    { ...request, frames: [{ id: 'double', tag: request.targetTag, multiplier: 2, reaction: 'none' }] },
  ]
  for (const input of [...variants, ...variants.reverse()]) {
    expect(session.evaluateLive(input)).toEqual(evaluateLiveTeamSnapshot(input))
  }
  const first = session.evaluateLive(request)
  first.stats.atk = -999
  request.character.constellation = 4
  expect(session.evaluateLive(request)).toEqual(evaluateLiveTeamSnapshot(request))
  session.clear()
  expect(session.diagnostics().size).toBe(0)
}, 30000)

test('real Buff deltas remain exact while repeated card batches reuse graphs', () => {
  const session = createLiveEvaluationSession()
  const request = structuredClone(calculationContracts069.find(c => c.request.character.key === 'Skirk')!.request)
  const probes = getSheetLocalizedConditionals('Skirk').slice(0, 5).map(d => ({
    key: d.name, src: '0' as const, sheet: 'Skirk', name: d.name,
    previewValue: d.type === 'bool' ? 1 : d.type === 'num' ? d.max! : d.list![0]!,
  }))
  request.probeConditionals = probes
  for (const enabled of [false, true, false]) {
    const input = { ...request, conditionals: enabled ? probes.map(p => ({ ...p, value: p.previewValue })) : [] }
    expect(session.evaluateLive(input)).toEqual(evaluateLiveTeamSnapshot(input))
    const before = session.diagnostics()
    expect(session.evaluateLive(input)).toEqual(evaluateLiveTeamSnapshot(input))
    expect(session.diagnostics().misses).toBe(before.misses)
    expect(session.diagnostics().hits).toBeGreaterThan(before.hits)
  }
}, 30000)

test('eviction rebuilds exactly instead of returning a stale graph', () => {
  const session = createLiveEvaluationSession(1)
  for (const { request } of calculationContracts069.slice(0, 4)) {
    expect(session.evaluateLive(request)).toEqual(evaluateLiveTeamSnapshot(request))
    expect(session.diagnostics().size).toBe(1)
  }
})
