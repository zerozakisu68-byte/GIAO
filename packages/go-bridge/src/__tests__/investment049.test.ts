import { expect, test } from 'vitest'
import { compareInvestments, evaluateCharacterBuild, getEffectiveRosterTalents, getGameNames, getSupportBuffCapSuggestion, investmentContext, investmentScenarios, listCharacterFormulas, optimizeArtifactsSync, type ICachedArtifact, type InvestmentRequest, type InvestmentScenario } from '../index'
import fixture from './fixtures/durin-go-dark-pyro-cup.json'

const character = (key: InvestmentRequest['live']['character']['key'], constellation = 0): InvestmentRequest['live']['character'] => ({ key, constellation, level: 90, ascension: 6, talent: { auto: 9, skill: 9, burst: 9 } })
const weapon = { key: 'FavoniusGreatsword' as const, level: 90, ascension: 6 as const, refinement: 1 as const, location: '' as const, lock: false }
function request(): InvestmentRequest {
  const chars = [character('Diluc'), character('Bennett'), character('Nahida'), character('Furina')]
  const live = { character: chars[0]!, weapon, artifacts: [] as ICachedArtifact[], targetTag: listCharacterFormulas('Diluc').find(f => f.name === 'skill_first')!.tag,
    teammates: chars.slice(1).map(c => ({ character: c, weapon: { ...weapon, key: (getGameNames().characters[c.key]!.weaponType === 'catalyst' ? 'FavoniusCodex' : 'FavoniusSword') as 'FavoniusSword' | 'FavoniusCodex' } })),
    conditionals: [{ src: '1' as const, sheet: 'Bennett', name: 'burst', value: 1 }] }
  return { mode: 'budget', live, optimization: { ...live, weapon: { ...weapon, id: 'weapon' }, allArtifacts: [] }, budget: 3,
    members: chars.map(() => ({ enabled: true, maxConstellation: 6, selectedConstellations: [1, 2] })) }
}
test('3-gold allocation enumerates all 10 exact-cost combinations across three five-stars with a fixed four-star', () => {
  const req = request(), scenarios = investmentScenarios(req)
  expect(scenarios).toHaveLength(10)
  expect(new Set(scenarios.map(s => s.id)).size).toBe(10)
  for (const s of scenarios) expect(s.constellations.reduce((a, b) => a + b, 0)).toBe(s.cost)
  expect(scenarios.some(s => s.constellations.join() === '1,0,1,1')).toBe(true)
})
test('exact budget respects actual constellations, disabled characters and caps', () => {
  const req = request(); req.live.character.constellation = 2; req.members[0]!.maxConstellation = 3
  req.members[1]!.enabled = false
  const scenarios = investmentScenarios(req)
  expect(scenarios.length).toBeGreaterThan(0)
  expect(scenarios.every(s => s.cost === 3)).toBe(true)
  for (const s of scenarios) { expect(s.constellations[0]).toBeGreaterThanOrEqual(2); expect(s.constellations[0]).toBeLessThanOrEqual(3); expect(s.constellations[1]).toBe(0); expect(s.cost).toBe(3) }
})
test('unreachable exact budget returns no cheaper substitutes', () => {
  const req = request(); req.budget = 4
  req.members.forEach(m => { m.enabled = false })
  req.members[0]!.enabled = true; req.members[0]!.maxConstellation = 1
  expect(investmentScenarios(req)).toEqual([])
})
for (const [budget, count] of [[4, 192], [8, 1376], [12, 3232]]) test(`${budget} gold enumerates every exact-cost constellation and four-weapon allocation`, () => {
  const req = request(); req.budget = budget!
  req.live.teammates![0]!.character.key = 'Jean' // All four are five-stars in this exhaustive allocation fixture.
  req.members.forEach((m, i) => { m.candidate = { weapon: req.live.weapon, cost: 1, conditionals: [] } })
  const scenarios = investmentScenarios(req)
  expect(scenarios).toHaveLength(count!)
  expect(scenarios.every(s => s.cost === budget)).toBe(true)
  expect(new Set(scenarios.map(s => s.id)).size).toBe(count)
})
test('full quick ladder changes exactly one character and never downgrades', () => {
  const req = request(); req.mode = 'quick'; req.live.character.constellation = 4
  const scenarios = investmentScenarios(req)
  expect(scenarios).toHaveLength(20)
  for (const s of scenarios) expect(s.constellations.filter((c, i) => c !== [4, 0, 0, 0][i])).toHaveLength(1)
})
test('selected constellation precision only evaluates selected upgrades, once each', () => {
  const req = request(); req.mode = 'constellations'; req.members.forEach(m => m.selectedConstellations = [])
  req.members[2]!.selectedConstellations = [2, 2, 6]
  expect(investmentScenarios(req).map(s => s.constellations[2])).toEqual([2, 6])
})
test('weapon branch consumes one gold and removes old weapon conditions only for its owner', () => {
  const req = request(); req.members[0]!.candidate = { weapon: { ...weapon, key: 'WolfsGravestone' }, cost: 1, conditionals: [{ src: '0', sheet: 'WolfsGravestone', name: 'atk', value: 1 }] }
  req.live.conditionals = [...(req.live.conditionals ?? []), { src: '0', sheet: weapon.key, name: 'test', value: 1 }]
  const scenario = investmentScenarios(req).find(s => s.weapons[0] && s.cost === req.budget)!
  const before = JSON.stringify(req), live = investmentContext(req, scenario)
  expect(live.weapon.key).toBe('WolfsGravestone')
  expect(live.conditionals?.some(c => c.sheet === weapon.key && c.src === '0')).toBe(false)
  expect(live.conditionals?.some(c => c.sheet === 'Bennett')).toBe(true)
  expect(live.conditionals?.some(c => c.sheet === 'WolfsGravestone')).toBe(true)
  expect(JSON.stringify(req)).toBe(before)
})
test('one owned weapon cannot be allocated to two characters; free weapon remains possible at zero budget', () => {
  const req = request(); req.budget = 0
  for (const i of [0, 1]) req.members[i]!.candidate = { weapon: { ...weapon, key: 'WolfsGravestone' }, cost: 0, ownedWeaponId: 'same', conditionals: [] }
  const scenarios = investmentScenarios(req)
  expect(scenarios).toHaveLength(2)
  expect(scenarios.every(s => s.weapons.filter(Boolean).length === 1 && s.cost === 0)).toBe(true)
})
test('candidate replacement updates teammate weapon and remaps passive source', () => {
  const req = request(); req.members[1]!.candidate = { weapon: { ...weapon, key: 'SkywardBlade' }, cost: 1, conditionals: [{ src: '0', sheet: 'wrong', name: 'passive', value: 1 }] }
  const s: InvestmentScenario = { id: 'test', constellations: [0, 2, 0, 0], weapons: [false, true, false, false], cost: 3 }
  const live = investmentContext(req, s)
  expect(live.teammates?.[0]?.weapon.key).toBe('SkywardBlade')
  expect(live.teammates?.[0]?.character.constellation).toBe(2)
  expect(live.conditionals?.at(-1)).toMatchObject({ src: '1', sheet: 'SkywardBlade' })
})
test('quick ladder matches direct evaluation, including C3/C5 talent changes; source remains unchanged', () => {
  const req = request(); req.mode = 'quick'
  const before = JSON.stringify(req), result = compareInvestments(req)
  expect(result.rows).toHaveLength(24)
  expect(result.baseline?.value).toBeCloseTo(evaluateCharacterBuild(req.live).targetValue, 8)
  for (const row of result.rows) expect(row.value).toBeCloseTo(evaluateCharacterBuild(investmentContext(req, row)).targetValue, 8)
  const c3 = result.rows.find(r => r.constellations.join() === '3,0,0,0')!
  expect(c3.value).toBeGreaterThan(result.baseline!.value!)
  expect(JSON.stringify(req)).toBe(before)
})
test('precision reoptimizes baseline and scenario, keeps exclusions, and returns only one build', () => {
  const req = request(); req.mode = 'constellations'
  req.members.forEach(m => m.selectedConstellations = []); req.members[0]!.selectedConstellations = [3]
  req.optimization.allArtifacts = fixture.artifacts as unknown as ICachedArtifact[]
  req.optimization.topN = 5
  req.optimization.allowRainbow5 = true; req.optimization.excludeTeammateArtifacts = false
  const r = compareInvestments(req)
  const direct = optimizeArtifactsSync({ ...req.optimization, topN: 1 })
  expect(r.baseline?.value).toBeCloseTo(direct.builds[0]!.targetValue, 8)
  expect(r.rows).toHaveLength(1); expect(Object.keys(r.rows[0]!.build!.artifactIds)).toHaveLength(5)
  req.optimization.excludeArtifactIds = [req.optimization.allArtifacts[0]!.id]
  const empty = compareInvestments(req)
  expect(empty.baseline?.value).toBeNull(); expect(empty.rows[0]!.value).toBeNull()
})
test('cancel retains only fully completed results and skips remaining scenarios', () => {
  const req = request(); req.mode = 'quick'; let calls = 0
  const r = compareInvestments(req, { shouldCancel: () => calls >= 2, onProgress: () => calls++ })
  expect(r.cancelled).toBe(true); expect(r.baseline).not.toBeNull(); expect(r.rows).toHaveLength(1)
})
test('budget precision independently matches every combined constellation/weapon optimization', () => {
  const req = request(); req.budget = 2
  req.live.teammates = req.live.teammates!.slice(0, 1)
  req.members = req.members.slice(0, 2)
  req.members.forEach(m => m.maxConstellation = 1)
  req.members[0]!.candidate = { weapon: { ...weapon, key: 'WolfsGravestone' }, cost: 1, conditionals: [] }
  req.members[1]!.candidate = { weapon: { ...weapon, key: 'SkywardBlade' }, cost: 1, conditionals: [] }
  req.optimization.allArtifacts = fixture.artifacts as unknown as ICachedArtifact[]
  req.optimization.allowRainbow5 = true; req.optimization.excludeTeammateArtifacts = false
  const result = compareInvestments(req)
  expect(result.rows).toHaveLength(3)
  for (const row of result.rows) {
    const { artifacts: _arts, ...context } = investmentContext(req, row)
    const direct = optimizeArtifactsSync({ ...req.optimization, ...context, weapon: { ...context.weapon, id: 'weapon' }, topN: 1 })
    expect(row.value).toBeCloseTo(direct.builds[0]!.targetValue, 8)
    expect(row.build?.artifactIds).toEqual(direct.builds[0]!.artifactIds)
  }
  expect(result.rows.map(r => r.value)).toEqual([...result.rows.map(r => r.value)].sort((a, b) => b! - a!))
})
test('wrong weapon type and non-five-star candidates are rejected', () => {
  const req = request(); req.members[0]!.candidate = { weapon: { ...weapon, key: 'SkywardBlade' }, cost: 1, conditionals: [] }
  expect(() => compareInvestments(req)).toThrow('五星武器')
  req.members[0]!.candidate!.weapon = weapon
  expect(() => compareInvestments(req)).toThrow('五星武器')
})

for (const key of ['Alyosha','Bennett'] as const) test(`${key} stays at its current constellation in gold allocation but supports a five-star weapon and quick ladder`, () => {
  const req=request(); req.live.teammates![0]!.character=character(key,2)
  const candidateKey=key === 'Alyosha' ? 'StaffOfHoma' : 'SkywardBlade'
  req.members[1]!.candidate={weapon:{...weapon,key:candidateKey},cost:1,conditionals:[]}
  const scenarios=investmentScenarios(req)
  expect(scenarios.length).toBeGreaterThan(0)
  expect(scenarios.every(s=>s.constellations[1]===2&&s.cost===3)).toBe(true)
  expect(scenarios.some(s=>s.weapons[1])).toBe(true)
  req.members.forEach(m=>m.enabled=false);req.members[1]!.enabled=true;req.budget=2
  expect(investmentScenarios(req)).toEqual([])
  req.budget=1
  expect(investmentScenarios(req)).toHaveLength(1)
  req.mode='quick'
  expect(investmentScenarios(req).some(s=>s.constellations[1]===6)).toBe(true)
})

test('standalone teammate replacement replaces target slot, clears old slot conditionals, and matches direct evaluation', () => {
  const req = request()
  req.mode = 'replace'
  req.live.conditionals = [
    { src: '1', sheet: 'Bennett', name: 'burst', value: 1 },
    { src: '1', sheet: 'NoblesseOblige', name: 'set4', value: 1 },
    { src: '3', sheet: 'Furina', name: 'burstFanfare', value: 200 },
  ]
  req.replacement = {
    slotIndex: 1,
    teammate: {
      character: { key: 'KaedeharaKazuha', level: 90, ascension: 6, constellation: 2, talent: { auto: 8, skill: 10, burst: 10 } },
      weapon: { key: 'FreedomSworn', level: 90, ascension: 6, refinement: 1, location: '', lock: false },
      set4: 'ViridescentVenerer',
      artifacts: [],
    },
    conditionals: [
      { src: '0', sheet: 'KaedeharaKazuha', name: 'swirlpyro', value: 'pyro' },
      { src: '0', sheet: 'ViridescentVenerer', name: 'pyro', value: 'pyro' },
    ],
  }
  const before = JSON.stringify(req)
  const result = compareInvestments(req)
  expect(result.rows).toHaveLength(1)
  expect(result.rows[0]!.replacedSlot).toBe(1)
  const replacedCtx = investmentContext(req, result.rows[0]!)
  expect(replacedCtx.teammates![0]!.character.key).toBe('KaedeharaKazuha')
  expect(replacedCtx.teammates![0]!.character.constellation).toBe(2)
  expect(replacedCtx.teammates![0]!.character.talent).toEqual({ auto: 8, skill: 10, burst: 10 })
  expect(replacedCtx.conditionals?.some(c => c.src === '1' && c.sheet === 'Bennett')).toBe(false)
  expect(replacedCtx.conditionals?.some(c => c.src === '1' && c.sheet === 'NoblesseOblige')).toBe(false)
  expect(replacedCtx.conditionals?.some(c => c.src === '1' && c.sheet === 'KaedeharaKazuha' && c.name === 'swirlpyro')).toBe(true)
  expect(replacedCtx.conditionals?.some(c => c.src === '3' && c.sheet === 'Furina')).toBe(true)
  expect(result.baseline!.value).toBeCloseTo(evaluateCharacterBuild(req.live).targetValue, 8)
  expect(result.rows[0]!.value).toBeCloseTo(evaluateCharacterBuild(replacedCtx).targetValue, 8)
  expect(result.rows[0]!.value).not.toBeCloseTo(result.baseline!.value!, 3)
  expect(JSON.stringify(req)).toBe(before)
})

test('teammate replacement teamConditionals override shared conditions only for the replaced scenario', () => {
  const req = request()
  req.mode = 'replace'
  req.live.teammates = [req.live.teammates![0]!]
  req.live.conditionals = [{ src: 'all', sheet: 'reaction', name: 'polestarActive', value: 0 }]
  req.replacement = {
    slotIndex: 1,
    teammate: {
      character: character('Diona', 6),
      weapon: { key: 'FavoniusWarbow', level: 90, ascension: 6, refinement: 1, location: '', lock: false },
      set4: '',
      artifacts: [],
    },
    conditionals: [],
    teamConditionals: [
      { src: 'all', sheet: 'reaction', name: 'polestarActive', value: 1 },
      { src: 'all', sheet: 'reaction', name: 'polestarStacks', value: 8 },
    ],
  }
  const baseCtx = investmentContext(req, { id: 'baseline', constellations: [0, 0], weapons: [false, false], cost: 0 })
  const repScenario = investmentScenarios(req)[0]!
  const repCtx = investmentContext(req, repScenario)
  expect(baseCtx.conditionals?.find(c => c.src === 'all' && c.name === 'polestarActive')?.value).toBe(0)
  expect(repCtx.conditionals?.find(c => c.src === 'all' && c.name === 'polestarActive')?.value).toBe(1)
  expect(repCtx.conditionals?.find(c => c.src === 'all' && c.name === 'polestarStacks')?.value).toBe(8)
})

test('replace_opt reoptimizes main character using new teammate artifact exclusions without cross-team cache pollution', () => {
  const req = request()
  req.mode = 'replace_opt'
  req.live.teammates = [req.live.teammates![0]!]
  const arts = structuredClone(fixture.artifacts) as unknown as ICachedArtifact[]
  // Give flower #0 to Bennett (old teammate) and clone an inferior flower for Diluc so freeing Bennett's flower changes the optimal build.
  arts[0]!.location = 'Bennett'
  const weakFlower: ICachedArtifact = {
    ...structuredClone(arts[0]!),
    id: 'weak_flower',
    location: 'Diluc',
    substats: [{ key: 'def', value: 16, rolls: [16], efficiency: 0, accurateValue: 16 }],
  }
  req.optimization.allArtifacts = [...arts, weakFlower]
  req.optimization.allowRainbow5 = true
  req.optimization.excludeEquippedByOthers = false
  req.optimization.excludeTeammateArtifacts = true
  req.replacement = {
    slotIndex: 1,
    teammate: {
      character: character('Jean', 0),
      weapon: { key: 'FavoniusSword', level: 90, ascension: 6, refinement: 1, location: '', lock: false },
      set4: '',
      artifacts: [],
    },
    conditionals: [],
  }
  const result = compareInvestments(req)
  expect(result.baseline?.build?.artifactIds.flower).toBe('weak_flower')
  // Once Bennett is replaced by Jean, Bennett's flower is no longer excluded as a teammate artifact.
  expect(result.rows[0]?.build?.artifactIds.flower).toBe(arts[0]!.id)
})

test('teammate replacement rejects invalid slot, duplicate member, duplicate Traveler, and mismatched weapon type', () => {
  const base = () => {
    const req = request()
    req.mode = 'replace'
    req.replacement = {
      slotIndex: 1,
      teammate: {
        character: character('Jean', 0),
        weapon: { key: 'FavoniusSword', level: 90, ascension: 6, refinement: 1, location: '', lock: false },
        set4: '',
        artifacts: [],
      },
      conditionals: [],
    }
    return req
  }
  const missing = base(); delete missing.replacement
  expect(() => compareInvestments(missing)).toThrow('替换')
  const duplicateMain = base(); duplicateMain.replacement!.teammate.character.key = 'Diluc'
  expect(() => compareInvestments(duplicateMain)).toThrow('重复')
  const duplicateKept = base(); duplicateKept.replacement!.teammate.character.key = 'Furina'
  expect(() => compareInvestments(duplicateKept)).toThrow('重复')
  const duplicateTraveler = base()
  duplicateTraveler.live.teammates![1]!.character.key = 'TravelerDendro'
  duplicateTraveler.replacement!.teammate.character.key = 'TravelerPyro'
  expect(() => compareInvestments(duplicateTraveler)).toThrow('重复')
  const badWeapon = base(); badWeapon.replacement!.teammate.weapon.key = 'FavoniusWarbow'
  expect(() => compareInvestments(badWeapon)).toThrow('武器类型')
})

test('support buff cap suggestions return exact official ceilings and keep uncapped scalers manual', () => {
  expect(getSupportBuffCapSuggestion('Danica').overrides).toEqual({ atk: 4000 })
  expect(getSupportBuffCapSuggestion('Vodyanitsa', 'HymnOfTheMaelstrom').overrides).toEqual({ hp: 65000 })
  expect(getSupportBuffCapSuggestion('Alyosha').overrides).toEqual({ enerRech_: 200 })
  expect(getSupportBuffCapSuggestion('Xilonen', 'PeakPatrolSong').overrides).toEqual({ def: 3200 })
  expect(getSupportBuffCapSuggestion('Xilonen', 'PeakPatrolSong').uncappedStats.map(u => u.stat)).toContain('def')
  expect(getSupportBuffCapSuggestion('KaedeharaKazuha').overrides).toEqual({})
  expect(getSupportBuffCapSuggestion('KaedeharaKazuha').uncappedStats.map(u => u.stat)).toContain('eleMas')
})

test('teammate replacement multi-constellation ladder generates sorted unique scenarios and returns main DPS stats', () => {
  const req = request()
  req.mode = 'replace'
  req.replacement = {
    slotIndex: 1,
    constellations: [6, 0, 2, 2],
    teammate: {
      character: { key: 'KaedeharaKazuha', level: 90, ascension: 6, constellation: 0, talent: { auto: 8, skill: 10, burst: 10 } },
      weapon: { key: 'FreedomSworn', level: 90, ascension: 6, refinement: 1, location: '', lock: false },
      set4: 'ViridescentVenerer',
      artifacts: [],
      statOverrides: { eleMas: 1000 },
    },
    conditionals: [
      { src: '1', sheet: 'KaedeharaKazuha', name: 'swirlpyro', value: 'pyro' },
      { src: '1', sheet: 'KaedeharaKazuha', name: 'c2p', value: 'c2p' },
      { src: '1', sheet: 'ViridescentVenerer', name: 'pyro', value: 'pyro' },
    ],
  }
  const scenarios = investmentScenarios(req)
  expect(scenarios.map(s => s.constellations[1])).toEqual([0, 2, 6])
  expect(scenarios.map(s => s.id)).toEqual(['replace-1-KaedeharaKazuha-c0', 'replace-1-KaedeharaKazuha-c2', 'replace-1-KaedeharaKazuha-c6'])

  const result = compareInvestments(req)
  expect(result.rows).toHaveLength(3)
  expect(result.baseline?.stats).toBeDefined()
  expect(result.baseline!.stats!.atk).toBeGreaterThan(0)

  const c0Row = result.rows.find(r => r.constellations[1] === 0)!
  const c2Row = result.rows.find(r => r.constellations[1] === 2)!
  expect(c0Row.stats).toBeDefined()
  expect(c2Row.stats).toBeDefined()
  // Kazuha C2 adds +200 EM to the active character while C0 does not.
  expect(c2Row.stats!.eleMas - c0Row.stats!.eleMas).toBeCloseTo(200, 1)
  expect(c0Row.value).toBeCloseTo(evaluateCharacterBuild(investmentContext(req, c0Row)).targetValue, 8)
  expect(c2Row.value).toBeCloseTo(evaluateCharacterBuild(investmentContext(req, c2Row)).targetValue, 8)
})

test('multi-candidate replacements evaluate different characters and same-character build variants in one ranked run', () => {
  const req = request()
  req.mode = 'replace'
  req.replacements = [
    {
      id: 'cand-kazuha-fs',
      slotIndex: 1,
      constellations: [0, 2],
      teammate: {
        character: { key: 'KaedeharaKazuha', level: 90, ascension: 6, constellation: 0, talent: { auto: 8, skill: 10, burst: 10 } },
        weapon: { key: 'FreedomSworn', level: 90, ascension: 6, refinement: 1, location: '', lock: false },
        set4: 'ViridescentVenerer',
        artifacts: [],
        statOverrides: { eleMas: 1000 },
      },
      conditionals: [
        { src: '1', sheet: 'KaedeharaKazuha', name: 'swirlpyro', value: 'pyro' },
        { src: '1', sheet: 'KaedeharaKazuha', name: 'c2p', value: 'c2p' },
        { src: '1', sheet: 'ViridescentVenerer', name: 'pyro', value: 'pyro' },
      ],
    },
    {
      id: 'cand-kazuha-fav',
      slotIndex: 1,
      teammate: {
        character: { key: 'KaedeharaKazuha', level: 90, ascension: 6, constellation: 0, talent: { auto: 8, skill: 10, burst: 10 } },
        weapon: { key: 'FavoniusSword', level: 90, ascension: 6, refinement: 5, location: '', lock: false },
        set4: 'ViridescentVenerer',
        artifacts: [],
        statOverrides: { eleMas: 800 },
      },
      conditionals: [
        { src: '1', sheet: 'KaedeharaKazuha', name: 'swirlpyro', value: 'pyro' },
        { src: '1', sheet: 'ViridescentVenerer', name: 'pyro', value: 'pyro' },
      ],
    },
    {
      id: 'cand-jean',
      slotIndex: 1,
      teammate: {
        character: { key: 'Jean', level: 90, ascension: 6, constellation: 0, talent: { auto: 8, skill: 8, burst: 9 } },
        weapon: { key: 'FavoniusSword', level: 90, ascension: 6, refinement: 5, location: '', lock: false },
        set4: 'NoblesseOblige',
        artifacts: [],
      },
      conditionals: [{ src: '1', sheet: 'NoblesseOblige', name: 'set4', value: 1 }],
    },
  ]

  const scenarios = investmentScenarios(req)
  expect(scenarios).toHaveLength(4)
  expect(new Set(scenarios.map(s => s.id)).size).toBe(4)
  expect(scenarios.map(s => s.replacementIndex)).toEqual([0, 0, 1, 2])

  const result = compareInvestments(req)
  expect(result.rows).toHaveLength(4)
  expect(result.rows.map(r => r.value)).toEqual([...result.rows.map(r => r.value)].sort((a, b) => b! - a!))
  for (const row of result.rows) {
    expect(row.stats).toBeDefined()
    expect(row.value).toBeCloseTo(evaluateCharacterBuild(investmentContext(req, row)).targetValue, 8)
  }
})

test('teammate replacement applies C3/C5 +3 once (Faruzan Q10 -> Q13 at C5) and Traveler elements expose talentBoost', () => {
  const req = request()
  req.mode = 'replace'
  req.live.character = character('Xiao', 0)
  req.live.weapon = { ...weapon, key: 'FavoniusLance' }
  req.live.targetTag = listCharacterFormulas('Xiao').find(f => f.name === 'plunging_high')!.tag
  req.live.teammates = [req.live.teammates![0]!]
  req.live.conditionals = []
  req.replacement = {
    slotIndex: 1,
    constellations: [0, 5],
    teammate: {
      character: { key: 'Faruzan', level: 90, ascension: 6, constellation: 0, talent: { auto: 10, skill: 10, burst: 10 } },
      weapon: { key: 'FavoniusWarbow', level: 90, ascension: 6, refinement: 1, location: '', lock: false },
      set4: '',
      artifacts: [],
    },
    conditionals: [{ src: '1', sheet: 'Faruzan', name: 'burstBenefit', value: 1 }],
  }
  const result = compareInvestments(req)
  const c0 = result.rows.find(r => r.constellations[1] === 0)!
  const c5 = result.rows.find(r => r.constellations[1] === 5)!
  // Faruzan Q Anemo DMG bonus: Lv.10 = 32.4%, Lv.13 (C5 +3) = 38.25% -> delta = +5.85%.
  expect(c0.stats!.anemo_dmg_).toBeCloseTo(0.324, 4)
  expect(c5.stats!.anemo_dmg_).toBeCloseTo(0.3825, 4)
  expect(c5.stats!.anemo_dmg_ - c0.stats!.anemo_dmg_).toBeCloseTo(0.0585, 4)

  // All 7 Traveler elements expose accurate C3/C5 talentBoost via getGameNames().
  expect(getEffectiveRosterTalents('TravelerCryo', 6, { auto: 6, skill: 9, burst: 9 })).toMatchObject({
    auto: 6,
    skill: 12,
    burst: 12,
  })
  expect(getEffectiveRosterTalents('TravelerPyro', 3, { auto: 6, skill: 9, burst: 9 })).toMatchObject({
    auto: 6,
    skill: 12,
    burst: 9,
  })
})

test('budget mode unowned 5-star replacement charges 1 gold for C0 and supports candidate 5-star weapon + combined team allocation', () => {
  const req = request()
  req.live.teammates = req.live.teammates!.slice(0, 1) // [Diluc C0, Bennett C0]
  req.members = [
    { enabled: true, maxConstellation: 2, selectedConstellations: [] },
    { enabled: false, maxConstellation: 0, selectedConstellations: [] },
  ]
  const kazuhaRep = {
    slotIndex: 1 as const,
    owned: false,
    maxConstellation: 2,
    teammate: {
      character: character('KaedeharaKazuha', 0),
      weapon: { ...weapon, key: 'FavoniusSword' as const },
      set4: 'ViridescentVenerer' as const,
      artifacts: [],
    },
    conditionals: [{ src: '1' as const, sheet: 'KaedeharaKazuha', name: 'c2p', value: 'c2p' }],
    candidate: {
      weapon: { ...weapon, key: 'FreedomSworn' as const },
      cost: 1 as const,
      conditionals: [{ src: '1' as const, sheet: 'FreedomSworn', name: 'sigil', value: 1 }],
    },
  }
  req.budgetReplacements = [kazuhaRep]

  // Budget 0: unowned C0 requires 1 gold, so 0 replacement scenarios.
  req.budget = 0
  expect(investmentScenarios(req).filter(s => s.replacedSlot !== undefined)).toHaveLength(0)

  // Budget 1: Diluc C1 (original) + Kazuha C0 w/ Favonius (1 gold).
  req.budget = 1
  const s1 = investmentScenarios(req)
  const rep1 = s1.filter(s => s.replacedSlot === 1)
  expect(rep1).toHaveLength(1)
  expect(rep1[0]).toMatchObject({ constellations: [0, 0], weapons: [false, false], cost: 1, replacedSlot: 1, replacementIndex: 0 })

  // Budget 2: replacement paths = [Diluc C1 + Kazuha C0 (2g), Diluc C0 + Kazuha C1 (2g), Diluc C0 + Kazuha C0+FreedomSworn (2g)]
  req.budget = 2
  const s2 = investmentScenarios(req)
  const rep2 = s2.filter(s => s.replacedSlot === 1)
  expect(rep2).toHaveLength(3)
  expect(rep2.map(s => `${s.constellations.join(',')}/${s.weapons.map(Number).join('')}`).sort()).toEqual([
    '0,0/01',
    '0,1/00',
    '1,0/00',
  ])
  expect(s2.some(s => s.replacedSlot === undefined && s.constellations.join(',') === '2,0')).toBe(true)
  expect(new Set(s2.map(s => s.id)).size).toBe(s2.length)
})

test('budget mode owned 5-star replacement starts at 0 gold, shares ownedWeaponId conflict check, and matches exact optimization', () => {
  const req = request()
  req.live.teammates = req.live.teammates!.slice(0, 1) // [Diluc C0, Bennett C0]
  req.members = [
    {
      enabled: true,
      maxConstellation: 1,
      selectedConstellations: [],
      candidate: { weapon: { ...weapon, key: 'WolfsGravestone' }, cost: 0, ownedWeaponId: 'shared_wep', conditionals: [] },
    },
    { enabled: false, maxConstellation: 0, selectedConstellations: [] },
  ]
  req.budgetReplacements = [
    {
      slotIndex: 1,
      owned: true,
      maxConstellation: 2,
      teammate: {
        character: character('KaedeharaKazuha', 1), // Owned at C1
        weapon: { ...weapon, key: 'FavoniusSword' },
        set4: 'ViridescentVenerer',
        artifacts: [],
      },
      conditionals: [{ src: '1', sheet: 'KaedeharaKazuha', name: 'c2p', value: 'c2p' }],
      candidate: {
        weapon: { ...weapon, key: 'FreedomSworn' },
        cost: 0,
        ownedWeaponId: 'shared_wep',
        conditionals: [{ src: '1', sheet: 'FreedomSworn', name: 'sigil', value: 1 }],
      },
    },
  ]

  // Budget 0: owned C1 Kazuha can enter for 0 gold; shared ownedWeaponId prevents equipping both weapons simultaneously.
  req.budget = 0
  const s0 = investmentScenarios(req)
  const rep0 = s0.filter(s => s.replacedSlot === 1)
  expect(rep0.every(s => !(s.weapons[0] && s.weapons[1]))).toBe(true)
  expect(rep0.map(s => `${s.constellations.join(',')}/${s.weapons.map(Number).join('')}`).sort()).toEqual([
    '0,1/00',
    '0,1/01',
    '0,1/10',
  ])

  // Budget 1 with exact optimization: verify compareInvestments matches direct optimizeArtifactsSync and preserves req immutability.
  req.budget = 1
  req.members[0]!.candidate = undefined
  req.budgetReplacements[0]!.candidate = {
    weapon: { ...weapon, key: 'FreedomSworn' },
    cost: 1,
    conditionals: [{ src: '1', sheet: 'FreedomSworn', name: 'sigil', value: 1 }],
  }
  req.optimization.allArtifacts = fixture.artifacts as unknown as ICachedArtifact[]
  req.optimization.allowRainbow5 = true
  req.optimization.excludeTeammateArtifacts = false

  const before = JSON.stringify(req)
  const res = compareInvestments(req)
  expect(JSON.stringify(req)).toBe(before)
  // Expected scenarios at 1 gold: original Diluc C1; Kazuha C2 (1g); Kazuha C1+FreedomSworn (1g); Diluc C1+Kazuha C1 (1g).
  expect(res.rows).toHaveLength(4)
  for (const row of res.rows) {
    const live = investmentContext(req, row)
    const { artifacts: _a, includeSubstatPriority: _p, probeConditionals: _pr, ...ctx } = live
    const direct = optimizeArtifactsSync({ ...req.optimization, ...ctx, weapon: { ...live.weapon, id: req.optimization.weapon.id }, topN: 1 })
    expect(row.value).toBeCloseTo(direct.builds[0]!.targetValue, 6)
    if (row.replacedSlot === 1 && row.weapons[1]) {
      expect(live.teammates?.[0]?.weapon.key).toBe('FreedomSworn')
      expect(live.conditionals?.some(c => c.src === '1' && c.sheet === 'FreedomSworn')).toBe(true)
    }
  }
  // Kazuha C2 EM (+200) applies only in the C2 row and not in the C1 row (even though c2p toggle is pre-enabled).
  const kazuhaC1Row = res.rows.find(r => r.replacedSlot === 1 && r.constellations[1] === 1 && !r.weapons[1])!
  const kazuhaC2Row = res.rows.find(r => r.replacedSlot === 1 && r.constellations[1] === 2 && !r.weapons[1])!
  const emAtC1 = evaluateCharacterBuild(investmentContext(req, kazuhaC1Row)).stats.eleMas
  const emAtC2 = evaluateCharacterBuild(investmentContext(req, kazuhaC2Row)).stats.eleMas
  expect(emAtC2 - emAtC1).toBeCloseTo(200, 4)
})

test('budgetReplacements enforces 5-star only, max 3 candidates, same slot, no duplicates, and supports Beta 5-star names lookup', () => {
  const mkRep = (key: InvestmentRequest['live']['character']['key'], slotIndex: 1 | 2 | 3 = 1) => ({
    slotIndex,
    owned: false,
    maxConstellation: 2,
    teammate: {
      character: character(key, 0),
      weapon: { ...weapon, key: (getGameNames().characters[key]?.weaponType === 'bow' ? 'FavoniusWarbow' : 'FavoniusSword') as 'FavoniusSword' | 'FavoniusWarbow' },
      set4: '' as const,
      artifacts: [],
    },
    conditionals: [],
  })

  // 4-star rejected
  const r4 = request()
  r4.budgetReplacements = [mkRep('Diona', 1)]
  expect(() => compareInvestments(r4)).toThrow(/仅限可抽取五星/)

  // >3 candidates rejected
  const rTooMany = request()
  rTooMany.budgetReplacements = [mkRep('KaedeharaKazuha'), mkRep('Jean'), mkRep('Xilonen'), mkRep('Yelan')]
  expect(() => compareInvestments(rTooMany)).toThrow(/至多支持 3 名/)

  // Mixed slotIndex rejected
  const rMixed = request()
  rMixed.budgetReplacements = [mkRep('KaedeharaKazuha', 1), mkRep('Jean', 2)]
  expect(() => compareInvestments(rMixed)).toThrow(/同一队友位置/)

  // Duplicate candidate rejected
  const rDup = request()
  rDup.budgetReplacements = [mkRep('KaedeharaKazuha', 1), mkRep('KaedeharaKazuha', 1)]
  expect(() => compareInvestments(rDup)).toThrow(/重复/)

  // Custom Beta 5-star recognized via names lookup in investmentScenarios
  const rBeta = request()
  rBeta.budget = 1
  rBeta.members.forEach(m => { m.enabled = false })
  rBeta.budgetReplacements = [
    {
      slotIndex: 1,
      owned: false,
      maxConstellation: 2,
      teammate: {
        character: character('BetaFiveStar' as unknown as InvestmentRequest['live']['character']['key'], 0),
        weapon: { ...weapon, key: 'FavoniusSword' },
        set4: '',
        artifacts: [],
      },
      conditionals: [],
    },
  ]
  const betaScenarios = investmentScenarios(rBeta, {
    characters: { ...getGameNames().characters, BetaFiveStar: { chs: '测试五星', en: 'BetaFiveStar', element: 'cryo', weaponType: 'sword', rarity: 5 } },
    weapons: getGameNames().weapons,
  })
  expect(betaScenarios).toHaveLength(1)
  expect(betaScenarios[0]).toMatchObject({ cost: 1, replacedSlot: 1, replacementIndex: 0, constellations: [0, 0, 0, 0] })
})

test('budget mode excludes Traveler and Aloy from pullable 5-star constellations and replacements', () => {
  // 1) Original team containing Aloy and TravelerPyro cannot spend gold on their constellations.
  const req = request()
  req.budget = 1
  req.live.character = character('Aloy', 0)
  req.live.weapon = { ...weapon, key: 'FavoniusWarbow' }
  req.live.targetTag = listCharacterFormulas('Aloy')[0]!.tag
  req.live.teammates = [
    { character: character('TravelerPyro', 0), weapon: { ...weapon, key: 'FavoniusSword' } },
  ]
  req.members = [
    { enabled: true, maxConstellation: 6, selectedConstellations: [] },
    { enabled: true, maxConstellation: 6, selectedConstellations: [] },
  ]
  expect(investmentScenarios(req)).toEqual([])

  // 2) Traveler variants & Aloy are rejected as budget replacement candidates (never generate 1-gold C0).
  const rAloy = request()
  rAloy.budget = 1
  rAloy.members.forEach(m => { m.enabled = false })
  rAloy.budgetReplacements = [
    {
      slotIndex: 1,
      owned: false,
      maxConstellation: 6,
      teammate: { character: character('Aloy', 0), weapon: { ...weapon, key: 'FavoniusWarbow' }, set4: '', artifacts: [] },
      conditionals: [],
    },
  ]
  expect(investmentScenarios(rAloy)).toEqual([])
  expect(() => compareInvestments(rAloy)).toThrow(/不含旅行者、埃洛伊/)

  const rTrav = request()
  rTrav.budget = 1
  rTrav.members.forEach(m => { m.enabled = false })
  rTrav.budgetReplacements = [
    {
      slotIndex: 1,
      owned: false,
      maxConstellation: 6,
      teammate: { character: character('TravelerPyro', 0), weapon: { ...weapon, key: 'FavoniusSword' }, set4: '', artifacts: [] },
      conditionals: [],
    },
  ]
  expect(investmentScenarios(rTrav)).toEqual([])
  expect(() => compareInvestments(rTrav)).toThrow(/不含旅行者、埃洛伊/)
})

test('budget mode blocks unowned 5-star base weapons and enforces ownedWeaponId exclusivity for owned 5-star base weapons', () => {
  const req = request()
  req.budget = 1
  req.live.teammates = req.live.teammates!.slice(0, 1) // [Diluc C0, Bennett C0]
  req.members = [
    {
      enabled: true,
      maxConstellation: 0,
      selectedConstellations: [],
      candidate: { weapon: { ...weapon, key: 'WolfsGravestone' }, cost: 0, ownedWeaponId: 'shared_5star', conditionals: [] },
    },
    { enabled: false, maxConstellation: 0, selectedConstellations: [] },
  ]

  // Unowned 5-star FreedomSworn as 0-gold base weapon (no baseWeaponOwnedId) -> rejected!
  req.budgetReplacements = [
    {
      slotIndex: 1,
      owned: false,
      maxConstellation: 0,
      teammate: { character: character('KaedeharaKazuha', 0), weapon: { ...weapon, key: 'FreedomSworn' }, set4: '', artifacts: [] },
      conditionals: [],
    },
  ]
  expect(investmentScenarios(req).filter(s => s.replacedSlot === 1)).toEqual([])
  expect(() => compareInvestments(req)).toThrow(/须从库存选择/)

  // Once bound to an owned inventory copy (baseWeaponOwnedId), C0 Kazuha + owned FreedomSworn = 1 gold,
  // and cannot share the same ownedWeaponId with Diluc in the same scenario.
  req.budgetReplacements[0]!.baseWeaponOwnedId = 'shared_5star'
  const scenarios = investmentScenarios(req).filter(s => s.replacedSlot === 1)
  expect(scenarios).toHaveLength(1)
  expect(scenarios[0]).toMatchObject({ cost: 1, constellations: [0, 0], weapons: [false, false] })
})

test('budget mode deduplicates identical 0-gold weapon/passive loadouts while preserving distinct passive states', () => {
  // 1) Replacement base weapon + candidate weapon are the exact same owned FreedomSworn with identical passive -> 1 scenario, not 2.
  const req = request()
  req.budget = 1
  req.live.teammates = req.live.teammates!.slice(0, 1) // [Diluc C0, Bennett C0]
  req.members = [
    { enabled: false, maxConstellation: 0, selectedConstellations: [] },
    { enabled: false, maxConstellation: 0, selectedConstellations: [] },
  ]
  req.budgetReplacements = [
    {
      slotIndex: 1,
      owned: false,
      maxConstellation: 0,
      baseWeaponOwnedId: 'w_fs_1',
      teammate: {
        character: character('KaedeharaKazuha', 0),
        weapon: { ...weapon, key: 'FreedomSworn', level: 90, ascension: 6, refinement: 1 },
        set4: '',
        artifacts: [],
      },
      conditionals: [{ src: '1', sheet: 'FreedomSworn', name: 'sigil', value: 1 }],
      candidate: {
        weapon: { ...weapon, key: 'FreedomSworn', level: 90, ascension: 6, refinement: 1 },
        cost: 0,
        ownedWeaponId: 'w_fs_1',
        conditionals: [{ src: '1', sheet: 'FreedomSworn', name: 'sigil', value: 1 }],
      },
    },
  ]
  const deduped = investmentScenarios(req)
  expect(deduped).toHaveLength(1)
  expect(deduped[0]).toMatchObject({ replacedSlot: 1, weapons: [false, false], cost: 1 })

  // 2) Same weapon but DIFFERENT passive toggle (sigil OFF vs ON) -> kept as 2 distinct scenarios.
  req.budgetReplacements[0]!.candidate!.conditionals = []
  expect(investmentScenarios(req)).toHaveLength(2)

  // 3) Original team member selecting their own identical equipped weapon + passive at 0 gold does not emit a duplicate/baseline clone.
  const rOrig = request()
  rOrig.budget = 0
  rOrig.live.teammates = []
  rOrig.live.conditionals = [{ src: '0', sheet: 'FavoniusGreatsword', name: 'test', value: 1 }]
  rOrig.members = [
    {
      enabled: true,
      maxConstellation: 0,
      selectedConstellations: [],
      candidate: {
        weapon: { ...rOrig.live.weapon },
        cost: 0,
        ownedWeaponId: 'w_own',
        conditionals: [{ src: '0', sheet: 'FavoniusGreatsword', name: 'test', value: 1 }],
      },
    },
  ]
  expect(investmentScenarios(rOrig)).toEqual([])
})
