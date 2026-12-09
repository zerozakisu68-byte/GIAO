import { expect, test } from 'vitest'
import { evaluateCharacterBuild, listCharacterFormulas, simulateExtremePanel, type ExtremePanelRequest } from '../index'
import fixture from './fixtures/durin-go-dark-pyro-cup.json'

function request(mode: 'avg' | 'crit' | 'nonCrit'): ExtremePanelRequest {
  const live = { ...fixture,
    character: { key: 'Diluc', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } },
    weapon: { key: 'FavoniusGreatsword', level: 90, ascension: 6, refinement: 1, location: '', lock: false },
    targetTag: listCharacterFormulas('Diluc').find(f => f.name === 'skill_first')!.tag,
    teammates: [], conditionals: [], customBuffs: {}, critMode: mode, reaction: 'none', frames: undefined }
  return { live, optimization: { ...live, weapon: { ...live.weapon, id: 'w' }, allArtifacts: [],
    mainStatFilters: { sands: ['atk_'], goblet: ['pyro_dmg_'], circlet: ['critDMG_'] },
    statFilters: [{ tag: { qt: 'final', q: 'critRate_' }, value: .85, isMax: false }],
    customConstraints: [{ id: 'cap', tag: { et: 'own', sheet: 'agg', qt: 'final', q: 'critRate_' }, value: 1, isMax: true }] },
    setScope: 'equipped' } as unknown as ExtremePanelRequest
}
for (const mode of ['avg', 'crit', 'nonCrit'] as const)
test(`extreme ${mode}: preserves damage mode, CR 85%-100%, main stats and full-engine output`, () => {
  const r = request(mode), before = JSON.stringify(r)
  const result = simulateExtremePanel(r)
  expect(result.stats.critRate_).toBeGreaterThanOrEqual(.85 - 1e-8)
  expect(result.stats.uncappedCritRate_).toBeLessThanOrEqual(1 + 1e-8)
  expect(result.artifacts.find(a => a.slotKey === 'goblet')!.mainStatKey).toBe('pyro_dmg_')
  expect(result.artifacts.find(a => a.slotKey === 'circlet')!.mainStatKey).toBe('critDMG_')
  expect(result.originalValue).toBeCloseTo(evaluateCharacterBuild(r.live).targetValue, 7)
  expect(result.value).toBeCloseTo(evaluateCharacterBuild({ ...r.live, artifacts: result.artifacts }).targetValue, 6)
  if (mode === 'crit') expect(result.value).toBeGreaterThan(evaluateCharacterBuild({ ...r.live, artifacts: result.artifacts, critMode: 'avg' }).targetValue)
  expect(JSON.stringify(r)).toBe(before)
}, 120000)

test('extreme preserves weighted frames, per-frame reactions, custom buffs and enemy settings', () => {
  const r = request('crit')
  r.live.frames = [ { id: 'one', tag: r.live.targetTag, multiplier: 1, reaction: 'vaporize' }, { id: 'two', tag: r.live.targetTag, multiplier: 2, reaction: 'none' } ]
  r.live.customBuffs = { eleMas: 200, atk_: 25 }
  r.live.enemy = { level: 100, resistance: .25 }
  r.optimization = { ...r.optimization, ...r.live, weapon: { ...r.live.weapon, id: 'w' } }
  const result = simulateExtremePanel(r)
  const single = (reaction: 'vaporize' | 'none') => evaluateCharacterBuild({ ...r.live, frames: undefined, reaction, artifacts: result.artifacts }).targetValue
  expect(result.value).toBeCloseTo(single('vaporize') + 2 * single('none'), 6)
}, 120000)
