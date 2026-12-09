import { expect, test } from 'vitest'
import { compareInvestments, compareInvestmentsAsync, evaluateCharacterBuild, getGameNames, investmentCharacters, investmentContext, investmentScenarioCount, investmentScenarios, listCharacterFormulas, maxInvestmentBudget, MAX_INVESTMENT_BUDGET, optimizeArtifactsSync, runOptimizeWorksChunk, type ICachedArtifact, type InvestmentRequest } from '../index'
import fixture from './fixtures/durin-go-dark-pyro-cup.json'

function request(): InvestmentRequest {
  const character = { key: 'Diluc' as const, level: 90, ascension: 6 as const, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } }
  const weapon = { key: 'FavoniusGreatsword' as const, level: 90, ascension: 6 as const, refinement: 1 as const, lock: false, location: '' as const }
  const live: InvestmentRequest['live'] = { character, weapon, artifacts: [], targetTag: listCharacterFormulas('Diluc').find(f => f.name === 'skill_first')!.tag,
    teammates: ['Jean', 'Nahida', 'Furina'].map(key => ({ character: { ...character, key: key as typeof character.key }, weapon: { ...weapon, key: key === 'Nahida' ? 'FavoniusCodex' : 'FavoniusSword' } })) }
  return { mode: 'budget', live, budget: 0, standardWeaponsFree: true, autoTeamSelection: true,
    members: Array.from({ length: 4 }, () => ({ enabled: false, maxConstellation: 0, selectedConstellations: [] })),
    optimization: { ...live, weapon: { ...weapon, id: 'test-main' }, allArtifacts: fixture.artifacts.map(a => ({ ...a, location: '' })) as unknown as ICachedArtifact[], allowRainbow5: true, excludeTeammateArtifacts: false, topN: 1 },
    budgetReplacements: ['KaedeharaKazuha', 'Dehya', 'Xianyun'].map(key => ({ slotIndex: 1, owned: true, maxConstellation: 0,
      teammate: { character: { ...character, key: key as typeof character.key }, weapon: { ...weapon, key: getGameNames().characters[key as typeof character.key]!.weaponType === 'claymore' ? 'FavoniusGreatsword' : key === 'Xianyun' ? 'FavoniusCodex' : 'FavoniusSword' } }, conditionals: [] })) }
}

test('three candidates generate every unordered team once, including replacing one, two or three teammates', () => {
  const req = request(), rows = investmentScenarios(req), teams = new Set(rows.map(row => investmentCharacters({ ...req, live: investmentContext(req, row) }).map(c => c.key).sort().join(',')))
  expect(rows).toHaveLength(19); expect(teams.size).toBe(19)
  expect(rows.filter(r => r.teamSelections!.length === 1)).toHaveLength(9)
  expect(rows.filter(r => r.teamSelections!.length === 2)).toHaveLength(9)
  expect(rows.filter(r => r.teamSelections!.length === 3)).toHaveLength(1)
  expect(rows.every(r => r.cost === 0)).toBe(true)
})

test('exact replacement counts and fixed positions are applied before allocation in both modes', () => {
  for (const mode of ['budget', 'replace', 'replace_opt'] as const) {
    const req = request(); req.mode = mode
    if (mode !== 'budget') req.replacements = req.budgetReplacements
    for (const [scope, expected] of [['one', 9], ['two', 9], ['all', 1], ['auto', 19], ['none', 0]] as const) {
      req.replacementScope = scope; req.replacementSlots = []
      const rows = investmentScenarios(req)
      expect(rows).toHaveLength(expected)
      if (scope === 'one' || scope === 'two') expect(rows.every(r => r.teamSelections!.length === (scope === 'one' ? 1 : 2))).toBe(true)
    }
    req.replacementScope = 'one'; req.replacementSlots = [3]
    expect(investmentScenarios(req)).toHaveLength(3)
    expect(investmentScenarios(req).every(r => r.teamSelections![0]!.slotIndex === 3)).toBe(true)
    req.replacementScope = 'two'; req.replacementSlots = [1, 3]
    expect(investmentScenarios(req)).toHaveLength(3)
    expect(investmentScenarios(req).every(r => r.teamSelections!.map(s => s.slotIndex).join(',') === '1,3')).toBe(true)
    req.replacementSlots = [1]
    expect(() => investmentScenarios(req)).toThrow('指定 2 名')
    req.replacementSlots = [1, 1]
    expect(() => investmentScenarios(req)).toThrow('不重复')
  }
})

test('fixed team scopes equal the exact subset of unrestricted precision results', async () => {
  const req = request(); req.budget = 1; req.members[0]!.enabled = true; req.members[0]!.maxConstellation = 2
  req.replacementScope = 'auto'
  const all = compareInvestments(req)
  req.replacementScope = 'two'; req.replacementSlots = [1, 3]
  const fixed = await compareInvestmentsAsync(req, { concurrency: 2, solve: async input => runOptimizeWorksChunk(input) })
  const subset = all.rows.filter(r => r.teamSelections?.length === 2 && r.teamSelections.map(s => s.slotIndex).join(',') === '1,3')
  expect(fixed.rows).toEqual(subset); expect(fixed.baseline).toEqual(all.baseline)
  req.mode = 'replace_opt'; req.replacements = req.budgetReplacements
  const reoptimized = compareInvestments(req)
  for (const row of reoptimized.rows) {
    const live = investmentContext(req, row)
    expect(row.build).toEqual(optimizeArtifactsSync({ ...req.optimization, ...live, weapon: { ...live.weapon, id: req.optimization.weapon.id }, topN: 1 }).builds[0])
  }
}, 60000)

test('owned four-star candidates retain manually selected constellations at zero character cost', () => {
  const req = request(); req.replacementScope = 'one'; req.replacementSlots = [3]
  req.budgetReplacements = [{ slotIndex: 1, owned: true, maxConstellation: 6, conditionals: [], teammate: { character: { ...req.live.character, key: 'Diona', constellation: 4 }, weapon: { ...req.live.weapon, key: 'FavoniusWarbow' } } }]
  const result = compareInvestments(req)
  expect(result.rows).toHaveLength(1)
  expect(result.rows[0]!.constellations[3]).toBe(4)
  expect(result.rows[0]!.cost).toBe(0)
  req.budgetReplacements[0]!.teammate.character.constellation = 6
  expect(compareInvestments(req).rows[0]!.constellations[3]).toBe(6)
})

test('a shared simulated constellation does not become a free owned constellation in budget mode', () => {
  const req = request(); req.replacementScope = 'one'; req.replacementSlots = [1]
  req.budgetReplacements = [req.budgetReplacements![0]!]
  const candidate = req.budgetReplacements[0]!
  candidate.owned = true; candidate.ownedConstellation = 0
  candidate.teammate.character.constellation = 2; candidate.maxConstellation = 2
  expect(compareInvestments(req).rows.map(r => r.constellations[1])).toEqual([0])
  req.mode = 'replace'; req.replacements = req.budgetReplacements
  expect(compareInvestments(req).rows.map(r => r.constellations[1])).toEqual([2])
})

test('multi-replacement tests each on-field candidate while deduplicating interchangeable off-field slots', () => {
  const req = request(); req.replacementScope = 'all'; req.live.activeMember = '2'
  const rows = investmentScenarios(req)
  expect(rows).toHaveLength(3)
  expect(new Set(rows.map(r => r.teamSelections!.find(s => s.slotIndex === 2)!.replacementIndex)).size).toBe(3)
  for (const row of rows) expect(investmentContext(req, row).activeMember).toBe('2')
  req.budgetReplacements!.push(structuredClone(req.budgetReplacements![0]!))
  // Alternative builds of one character may be compared, but never equipped twice.
  const variants = investmentScenarios(req)
  expect(variants).toHaveLength(6)
  for (const row of variants) {
    const live = investmentContext(req, row)
    expect(new Set(live.teammates!.map(m => m.character.key)).size).toBe(3)
  }
})

test('new characters cost one gold at C0 and exactly the selected budget is used', () => {
  const req = request(); req.budget = 3; req.budgetReplacements!.forEach(rep => { rep.owned = false })
  const rows = investmentScenarios(req)
  expect(rows).toHaveLength(1); expect(rows[0]!.teamSelections).toHaveLength(3); expect(rows[0]!.cost).toBe(3)
})

test('the most investable gold is the largest budget that still has a plan', () => {
  const largestReachable = (req: InvestmentRequest) => {
    let found = -1
    for (let budget = 0; budget <= MAX_INVESTMENT_BUDGET; budget++) {
      let any: boolean
      try { any = investmentScenarios({ ...req, budget }).length > 0 }
      catch (error) { if (!String(error).includes('可行方案超过')) throw error; any = true }
      if (any) found = budget
    }
    return Math.max(0, found)
  }
  const variants: InvestmentRequest[] = []
  variants.push(request())
  const unowned = request(); unowned.budgetReplacements!.forEach(rep => { rep.owned = false }); variants.push(unowned)
  const deep = request(); deep.budgetReplacements!.forEach((rep, i) => { rep.owned = i === 0; rep.maxConstellation = 2 + i }); variants.push(deep)
  const weapons = request(); weapons.autoTeamSelection = false; weapons.budgetReplacements = []; weapons.compareRefinements = true; weapons.maxWeaponRefinement = 3
  weapons.members[0] = { enabled: true, maxConstellation: 2, selectedConstellations: [], candidate: { weapon: { ...weapons.live.weapon, key: 'RedhornStonethresher' }, cost: 1, conditionals: [] } }
  variants.push(weapons)
  // One inventory copy wanted by two slots: the dearest pair is unreachable.
  const shared = request(); shared.autoTeamSelection = false; shared.budgetReplacements = []
  shared.live.weapon = { ...shared.live.weapon, key: 'WolfsGravestone' }; shared.baseWeaponOwnedIds = ['shared', null, null, null]
  shared.live.teammates![0]!.character.key = 'Dehya'; shared.live.teammates![0]!.weapon.key = 'FavoniusGreatsword'
  shared.members[0] = { enabled: true, maxConstellation: 1, selectedConstellations: [], candidate: { weapon: { ...shared.live.weapon, key: 'RedhornStonethresher' }, cost: 1, conditionals: [] } }
  shared.members[1] = { enabled: true, maxConstellation: 0, selectedConstellations: [], candidate: { weapon: { ...shared.live.weapon }, cost: 1, ownedWeaponId: 'shared', conditionals: [] } }
  variants.push(shared)
  for (const [i, req] of variants.entries()) expect(maxInvestmentBudget(req), `variant ${i}`).toBe(largestReachable(req))
  expect(maxInvestmentBudget({ ...request(), mode: 'quick' })).toBeUndefined()
  // Settings that could spend past the cap read as "beyond it", never as exactly the cap.
  const deepest = request(); deepest.autoTeamSelection = false; deepest.budgetReplacements = []; deepest.compareRefinements = true; deepest.maxWeaponRefinement = 5
  deepest.members = deepest.members.map(() => ({ enabled: true, maxConstellation: 6, selectedConstellations: [], candidate: { weapon: { ...deepest.live.weapon, key: 'RedhornStonethresher' }, cost: 1, conditionals: [] } }))
  expect(maxInvestmentBudget(deepest)).toBe(MAX_INVESTMENT_BUDGET + 1)
  expect(investmentScenarios({ ...deepest, budget: MAX_INVESTMENT_BUDGET }).length).toBeGreaterThan(0)
})

test('scenario counts match the enumerated scenarios without building them', () => {
  const variants: InvestmentRequest[] = [request()]
  const unowned = request(); unowned.budgetReplacements!.forEach((rep, i) => { rep.owned = i !== 1; rep.maxConstellation = 1 + i }); variants.push(unowned)
  const weapons = request(); weapons.compareRefinements = true; weapons.maxWeaponRefinement = 3
  weapons.members[0] = { enabled: true, maxConstellation: 2, selectedConstellations: [], candidate: { weapon: { ...weapons.live.weapon, key: 'RedhornStonethresher' }, cost: 1, conditionals: [] } }
  weapons.members[2] = { enabled: true, maxConstellation: 3, selectedConstellations: [], candidate: { weapon: { ...weapons.live.weapon, key: 'WolfsGravestone' }, cost: 1, conditionals: [] } }
  variants.push(weapons)
  const shared = request(); shared.autoTeamSelection = false; shared.budgetReplacements = []
  shared.live.weapon = { ...shared.live.weapon, key: 'WolfsGravestone' }; shared.baseWeaponOwnedIds = ['shared', null, null, null]
  shared.members[0] = { enabled: true, maxConstellation: 2, selectedConstellations: [], candidate: { weapon: { ...shared.live.weapon, key: 'RedhornStonethresher' }, cost: 1, conditionals: [] } }
  shared.members[1] = { enabled: true, maxConstellation: 1, selectedConstellations: [], candidate: { weapon: { ...shared.live.weapon }, cost: 1, ownedWeaponId: 'shared', conditionals: [] } }
  variants.push(shared)
  let nonEmpty = 0
  for (const [i, req] of variants.entries()) for (let budget = 0; budget <= 12; budget++) {
    const r = { ...req, budget }
    const rows = investmentScenarios(r)
    const teams = new Set(rows.map(s => s.teamSelections?.map(t => `${t.slotIndex}=${t.replacementIndex}`).join(',') ?? 'original')).size
    expect(investmentScenarioCount(r), `variant ${i} budget ${budget}`).toEqual({ count: rows.length, teams })
    if (rows.length) nonEmpty++
  }
  expect(nonEmpty).toBeGreaterThan(20)
  expect(investmentScenarioCount({ ...request(), mode: 'quick' }).count).toBe(investmentScenarios({ ...request(), mode: 'quick' }).length)
})

test('standard weapons are free; limited new copies and incremental refinement consume the right gold', () => {
  const req = request(); req.autoTeamSelection = false; req.budgetReplacements = []
  req.members[0] = { enabled: true, maxConstellation: 0, selectedConstellations: [], candidate: { weapon: { ...req.live.weapon, key: 'WolfsGravestone' }, cost: 1, conditionals: [] } }
  expect(investmentScenarios(req).some(r => r.weapons[0])).toBe(true)
  req.members[0]!.candidate!.weapon.key = 'RedhornStonethresher'
  expect(investmentScenarios(req)).toHaveLength(0)
  req.compareRefinements = true; req.maxWeaponRefinement = 5; req.budget = 3
  const fresh = investmentScenarios(req)
  expect(fresh).toHaveLength(1); expect(fresh[0]!.weapons[0]).toBe(true); expect(fresh[0]!.weaponRefinements![0]).toBe(3)
  req.members[0]!.candidate = undefined
  req.live.weapon = { ...req.live.weapon, key: 'RedhornStonethresher', refinement: 2 }; req.budget = 2
  const extra = investmentScenarios(req)
  expect(extra).toHaveLength(1); expect(extra[0]!.weaponRefinements![0]).toBe(4)
  expect(investmentContext(req, extra[0]!).weapon.refinement).toBe(4)
})

test('an inventory copy in a retained base slot cannot also equip a candidate; releasing it permits reuse', () => {
  const req = request(); req.autoTeamSelection = false; req.budgetReplacements = []; req.budget = 1
  req.live.weapon = { ...req.live.weapon, key: 'WolfsGravestone' }; req.baseWeaponOwnedIds = ['shared', null, null, null]
  req.live.teammates![0]!.character.key = 'Dehya'; req.live.teammates![0]!.weapon.key = 'FavoniusGreatsword'
  req.members[0] = { enabled: true, maxConstellation: 1, selectedConstellations: [], candidate: { weapon: { ...req.live.weapon, key: 'RedhornStonethresher' }, cost: 1, conditionals: [] } }
  req.members[1] = { enabled: true, maxConstellation: 0, selectedConstellations: [], candidate: { weapon: { ...req.live.weapon }, cost: 0, ownedWeaponId: 'shared', conditionals: [] } }
  const rows = investmentScenarios(req)
  expect(rows.some(r => r.weapons[1] && !r.weapons[0])).toBe(false)
  expect(rows.some(r => r.weapons[0] && r.weapons[1])).toBe(true)
})

test('refinement changes use the full weapon formula, including attribute conversions', () => {
  const req = request(); req.autoTeamSelection = false; req.budgetReplacements = []; req.compareRefinements = true; req.maxWeaponRefinement = 5
  req.live.weapon = { ...req.live.weapon, key: 'WolfsGravestone' }
  req.members[0] = { enabled: true, maxConstellation: 0, selectedConstellations: [] }
  const free = compareInvestments(req)
  expect(free.rows).toHaveLength(4)
  const r5 = free.rows.find(r => r.weaponRefinements![0] === 5)!
  expect(r5.stats!.atk).toBeGreaterThan(free.baseline!.stats!.atk)
  expect(r5.value!).toBeGreaterThan(free.baseline!.value!)
  req.live.character = { ...req.live.character, key: 'HuTao' }
  req.live.targetTag = listCharacterFormulas('HuTao').find(f => f.group === 'charged' && f.dim === 'dmg')!.tag
  req.live.weapon = { ...req.live.weapon, key: 'StaffOfHoma', refinement: 1 }
  req.live.conditionals = [{ src: '0', sheet: 'HuTao', name: 'GuideToAfterlifeVoyage', value: 1 }, { src: '0', sheet: 'StaffOfHoma', name: 'RecklessCinnabar', value: 1 }]
  req.budget = 2
  const paid = compareInvestments(req)
  expect(paid.rows).toHaveLength(1)
  expect(paid.rows[0]!.weaponRefinements![0]).toBe(3)
  const direct = investmentContext(req, paid.rows[0]!)
  const expected = optimizeArtifactsSync({ ...req.optimization, ...direct, weapon: { ...direct.weapon, id: 'test-main' }, topN: 1 }).builds[0]
  expect(paid.rows[0]!.build).toEqual(expected)
})

test('multi-replacement remaps every buff and weapon and matches independent full optimization row-for-row', async () => {
  const req = request()
  req.budgetReplacements![0]!.conditionals = [{ src: '1', sheet: 'KaedeharaKazuha', name: 'swirlpyro', value: 'pyro' }]
  req.budgetReplacements![0]!.teammate.set4 = 'ViridescentVenerer'
  const result = await compareInvestmentsAsync(req, { concurrency: 3, solve: async input => runOptimizeWorksChunk(input) })
  const serial = compareInvestments(req)
  expect(result.rows).toEqual(serial.rows); expect(result.baseline).toEqual(serial.baseline)
  for (const row of result.rows) {
    const live = investmentContext(req, row)
    const expected = optimizeArtifactsSync({ ...req.optimization, ...live, weapon: { ...live.weapon, id: req.optimization.weapon.id }, topN: 1 }).builds[0]
    expect(row.build).toEqual(expected)
    const selection = row.teamSelections!.find(s => s.replacementIndex === 0)
    if (selection) expect(live.conditionals!.some(c => c.sheet === 'KaedeharaKazuha' && c.src === String(selection.slotIndex))).toBe(true)
    expect(evaluateCharacterBuild({ ...live, artifacts: req.optimization.allArtifacts }).targetValue).toBeGreaterThanOrEqual(0)
  }
}, 60000)

test('conflicting shared conditions and overlapping support artifacts are handled explicitly', () => {
  const req = request()
  req.budgetReplacements![0]!.teamConditionals = [{ src: 'all', sheet: 'StellarField', name: 'stacks', value: 2 }]
  req.budgetReplacements![1]!.teamConditionals = [{ src: 'all', sheet: 'StellarField', name: 'stacks', value: 6 }]
  expect(() => investmentScenarios(req)).toThrow('共用队伍条件不一致')
  req.budgetReplacements!.forEach(r => { r.teamConditionals = undefined })
  req.budgetReplacements![0]!.teammate.artifacts = [req.optimization.allArtifacts[0]!]
  req.budgetReplacements![1]!.teammate.artifacts = [req.optimization.allArtifacts[0]!]
  expect(investmentScenarios(req).every(r => !(r.teamSelections!.some(s => s.replacementIndex === 0) && r.teamSelections!.some(s => s.replacementIndex === 1)))).toBe(true)
})

test('replacement preserves the selected on-field slot instead of silently putting the focused character on field', () => {
  const req = request(); req.live.activeMember = '1'
  const row = investmentScenarios(req).find(r => r.teamSelections!.some(s => s.slotIndex === 1))!
  expect(investmentContext(req, row).activeMember).toBe('1')
})

test('replace mode accepts up to 4 candidates, evaluates C(7,3) combinations under auto, works with 2 candidates, and supports replace-1 with 4 candidates', () => {
  const req = request()
  req.mode = 'replace'
  const fourthChar = 'Xilonen' as const
  req.replacements = [
    ...req.budgetReplacements!,
    {
      slotIndex: 1,
      owned: true,
      maxConstellation: 0,
      teammate: {
        character: { ...req.live.character, key: fourthChar },
        weapon: { ...req.live.weapon, key: 'FavoniusSword' },
      },
      conditionals: [],
    },
  ]

  // 4 candidates + 3 original teammates = 7 -> C(7, 3) = 35 total (34 replacement teams + 1 baseline)
  req.replacementScope = 'auto'
  req.replacementSlots = []
  const allFromFour = investmentScenarios(req)
  expect(allFromFour).toHaveLength(34)
  const uniqueTeams = new Set(
    allFromFour.map(row => investmentCharacters({ ...req, live: investmentContext(req, row) }).map(c => c.key).sort().join(','))
  )
  expect(uniqueTeams.size).toBe(34)

  // Replace 1 with 4 candidates -> 3*4 = 12 (auto positions) and 4 (fixed slot)
  req.replacementScope = 'one'
  req.replacementSlots = []
  expect(investmentScenarios(req)).toHaveLength(12)
  req.replacementSlots = [2]
  expect(investmentScenarios(req)).toHaveLength(4)

  // Only 2 candidates under auto (全替换) -> C(5, 3) - 1 = 9 replacement teams (no longer 0)
  req.replacements = req.replacements.slice(0, 2)
  req.replacementScope = 'auto'
  req.replacementSlots = []
  expect(investmentScenarios(req)).toHaveLength(9)

  // 5th distinct candidate in replace mode throws
  req.replacements = ['KaedeharaKazuha', 'Dehya', 'Xianyun', 'Xilonen', 'Zhongli'].map(key => ({
    slotIndex: 1 as const,
    owned: true,
    maxConstellation: 0,
    teammate: {
      character: { ...req.live.character, key: key as typeof req.live.character.key },
      weapon: { ...req.live.weapon, key: key === 'Dehya' ? 'FavoniusGreatsword' : key === 'Xianyun' ? 'FavoniusCodex' : key === 'Zhongli' ? 'FavoniusLance' : 'FavoniusSword' },
    },
    conditionals: [],
  }))
  expect(() => investmentScenarios(req)).toThrow('最多选择 4 种备选角色')
})
