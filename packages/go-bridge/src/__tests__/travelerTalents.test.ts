import { expect, test } from 'vitest'
import {
  evaluateCharacterBuild,
  getCondCatalog,
  getLocalizedFormulaName,
  getSheetLocalizedConditionals,
  listCharacterFormulas,
  optimizeArtifactsSync,
  type CharacterKey,
  type ICachedArtifact,
} from '../index'

const TRAVELER_KEYS: CharacterKey[] = [
  'TravelerAnemo',
  'TravelerGeo',
  'TravelerElectro',
  'TravelerDendro',
  'TravelerHydro',
  'TravelerPyro',
  'TravelerCryo',
]

const RESONANCE_CONDS = [
  'traveleranemo',
  'travelergeo',
  'travelerelectro',
  'travelerdendro',
  'travelerhydro',
  'travelerpyro',
  'travelercryo',
]

test('all 7 Traveler elements expose quest bonuses, True Moon lockedPassive, and 7 element resonances in cond_catalog', () => {
  const catalog = getCondCatalog()
  for (const key of TRAVELER_KEYS) {
    const defs = getSheetLocalizedConditionals(key)
    const names = new Set(defs.map((d) => d.name))
    expect(catalog[key], key).toBeDefined()
    for (const shared of ['bonusCanned', 'bonusSkirk1', 'bonusSkirk2', 'bonusSkirk3', 'lockedPassive', ...RESONANCE_CONDS]) {
      expect(names.has(shared), `${key} missing ${shared}`).toBe(true)
    }
  }
  expect(getLocalizedFormulaName('TravelerHydro', 'skill_surge', 'chs')).toBe('喷发激流伤害')
  expect(getLocalizedFormulaName('TravelerHydro', 'skill_dewdrop', 'chs')).toBe('露滴伤害')
  expect(getLocalizedFormulaName('TravelerHydro', 'skill_surge', 'en')).toBe('Torrent Surge DMG')
  expect(getLocalizedFormulaName('TravelerHydro', 'skill_dewdrop', 'en')).toBe('Dewdrop DMG')
})

test('TravelerHydro quest bonuses, True Moon 7-element resonances, Tidebound CA, and A4 HP-consumed bonus compute accurately', () => {
  const char = { key: 'TravelerHydro', level: 90, ascension: 6, constellation: 6, talent: { auto: 9, skill: 10, burst: 10 } } as never
  const weapon = { id: 'w0', key: 'DullBlade', level: 90, ascension: 6, refinement: 1, location: 'Traveler', lock: false } as never
  const formulas = listCharacterFormulas('TravelerHydro')
  const surgeTag = formulas.find((f) => f.name === 'skill_surge')!.tag
  const dewdropTag = formulas.find((f) => f.name === 'skill_dewdrop')!.tag
  const tideboundTag = formulas.find((f) => f.name === 'lockedPassive_dmg1')!.tag

  const base = evaluateCharacterBuild({ character: char, weapon, artifacts: [], targetTag: surgeTag, critMode: 'avg' })

  // 1. Quest Bonuses: +3 Base ATK, +7 Base ATK, +15 EM, +50 Base HP (with 24% ascension ATK%, base ATK +10 -> +12.4 final ATK)
  const withQuest = evaluateCharacterBuild({
    character: char,
    weapon,
    artifacts: [],
    targetTag: surgeTag,
    critMode: 'avg',
    conditionals: [
      { src: '0', sheet: 'TravelerHydro', name: 'bonusCanned', value: 1 },
      { src: '0', sheet: 'TravelerHydro', name: 'bonusSkirk1', value: 1 },
      { src: '0', sheet: 'TravelerHydro', name: 'bonusSkirk2', value: 1 },
      { src: '0', sheet: 'TravelerHydro', name: 'bonusSkirk3', value: 1 },
    ],
  })
  expect(withQuest.stats.eleMas - base.stats.eleMas).toBeCloseTo(15, 5)
  expect(withQuest.stats.hp - base.stats.hp).toBeCloseTo(50, 5)
  expect(withQuest.stats.atk - base.stats.atk).toBeCloseTo(10 * 1.24, 4)

  // 2. True Moon lockedPassive + all 7 element resonances (sent via sheet: 'TravelerHydro', routed to 'Traveler' automatically)
  const withResonances = evaluateCharacterBuild({
    character: char,
    weapon,
    artifacts: [],
    targetTag: surgeTag,
    critMode: 'avg',
    conditionals: [
      { src: '0', sheet: 'TravelerHydro', name: 'lockedPassive', value: 1 },
      ...RESONANCE_CONDS.map((name) => ({ src: '0' as const, sheet: 'TravelerHydro', name, value: 1 })),
    ],
  })
  expect(withResonances.stats.critRate_ - base.stats.critRate_).toBeCloseTo(0.1, 5)
  expect(withResonances.stats.enerRech_ - base.stats.enerRech_).toBeCloseTo(0.2, 5)
  expect(withResonances.stats.eleMas - base.stats.eleMas).toBeCloseTo(60, 5)
  expect(withResonances.stats.critDMG_ - base.stats.critDMG_).toBeCloseTo(0.2, 5)
  expect(withResonances.stats.hp / base.stats.hp).toBeCloseTo(1.2, 4)
  expect(withResonances.stats.def / base.stats.def).toBeCloseTo(1.2, 4)
  expect(withResonances.stats.atk - base.stats.atk).toBeGreaterThan(50)

  // 3. Tidebound Charged Attack + HP >= 50% extra +100% ATK bonus
  const tbBase = evaluateCharacterBuild({
    character: char,
    weapon,
    artifacts: [],
    targetTag: tideboundTag,
    critMode: 'avg',
    conditionals: [{ src: '0', sheet: 'TravelerHydro', name: 'lockedPassive', value: 1 }],
  })
  const tbHp = evaluateCharacterBuild({
    character: char,
    weapon,
    artifacts: [],
    targetTag: tideboundTag,
    critMode: 'avg',
    conditionals: [
      { src: '0', sheet: 'TravelerHydro', name: 'lockedPassive', value: 1 },
      { src: '0', sheet: 'TravelerHydro', name: 'lockedPassiveHp', value: 1 },
    ],
  })
  expect(tbBase.targetValue).toBeGreaterThan(0)
  expect(tbHp.targetValue).toBeGreaterThan(tbBase.targetValue * 1.3)

  // 4. A4 HP-consumed boosts skill_surge (喷发激流伤害) and Suffusion boosts skill_dewdrop (露滴伤害)
  const surgeWithA4 = evaluateCharacterBuild({
    character: char,
    weapon,
    artifacts: [],
    targetTag: surgeTag,
    critMode: 'avg',
    conditionals: [{ src: '0', sheet: 'TravelerHydro', name: 'a4HpConsumedPercent', value: '0.24' }],
  })
  expect(surgeWithA4.targetValue).toBeGreaterThan(base.targetValue * 1.4)

  const dewBase = evaluateCharacterBuild({ character: char, weapon, artifacts: [], targetTag: dewdropTag, critMode: 'avg' })
  const dewSuff = evaluateCharacterBuild({
    character: char,
    weapon,
    artifacts: [],
    targetTag: dewdropTag,
    critMode: 'avg',
    conditionals: [{ src: '0', sheet: 'TravelerHydro', name: 'suffusion', value: 1 }],
  })
  expect(dewSuff.targetValue).toBeGreaterThan(dewBase.targetValue * 1.3)

  // 5. Optimizer solver matches live evaluation with all TravelerHydro bonuses + A4 active
  const arts: ICachedArtifact[] = (['flower', 'plume', 'sands', 'goblet', 'circlet'] as const).map((slotKey, i) => ({
    id: `th_${i}`,
    setKey: 'GladiatorsFinale',
    slotKey,
    level: 20,
    rarity: 5,
    mainStatKey: slotKey === 'flower' ? 'hp' : slotKey === 'plume' ? 'atk' : slotKey === 'sands' ? 'atk_' : slotKey === 'goblet' ? 'hydro_dmg_' : 'critRate_',
    location: '',
    lock: false,
    substats: [
      { key: 'critDMG_', value: 20 },
      { key: 'hp_', value: 15 },
    ],
  })) as unknown as ICachedArtifact[]

  const conds = [
    { src: '0' as const, sheet: 'TravelerHydro', name: 'bonusCanned', value: 1 },
    { src: '0' as const, sheet: 'TravelerHydro', name: 'lockedPassive', value: 1 },
    { src: '0' as const, sheet: 'TravelerHydro', name: 'a4HpConsumedPercent', value: '0.24' },
    ...RESONANCE_CONDS.map((name) => ({ src: '0' as const, sheet: 'TravelerHydro', name, value: 1 })),
  ]
  const opt = optimizeArtifactsSync({
    character: char,
    weapon,
    targetTag: surgeTag,
    reaction: 'vaporize',
    allArtifacts: arts,
    conditionals: conds,
    topN: 1,
    allow4pc: true,
    allow2pc: true,
    allowRainbow3: true,
    allowRainbow5: true,
  })
  const direct = evaluateCharacterBuild({
    character: char,
    weapon,
    artifacts: arts,
    targetTag: surgeTag,
    reaction: 'vaporize',
    conditionals: conds,
  })
  expect(opt.builds.length).toBe(1)
  expect(opt.builds[0]!.targetValue).toBeCloseTo(direct.targetValue, 4)
})

test('TravelerAnemo aligns all 7 element resonances under True Moon lockedPassive', () => {
  const char = { key: 'TravelerAnemo', level: 90, ascension: 6, constellation: 6, talent: { auto: 9, skill: 10, burst: 10 } } as never
  const weapon = { id: 'w0', key: 'DullBlade', level: 90, ascension: 6, refinement: 1, location: 'Traveler', lock: false } as never
  const skillTag = listCharacterFormulas('TravelerAnemo').find((f) => f.name === 'skill_storm_max')!.tag

  const base = evaluateCharacterBuild({ character: char, weapon, artifacts: [], targetTag: skillTag })
  // lockedPassive ON with NO resonances checked should NOT grant the hardcoded +10% CR
  const lockedNoRes = evaluateCharacterBuild({
    character: char,
    weapon,
    artifacts: [],
    targetTag: skillTag,
    conditionals: [{ src: '0', sheet: 'TravelerAnemo', name: 'lockedPassive', value: 1 }],
  })
  expect(lockedNoRes.stats.critRate_).toBeCloseTo(base.stats.critRate_, 5)

  // lockedPassive ON with all 7 resonances checked grants all 7 stats identically to other Travelers
  const lockedAllRes = evaluateCharacterBuild({
    character: char,
    weapon,
    artifacts: [],
    targetTag: skillTag,
    conditionals: [
      { src: '0', sheet: 'TravelerAnemo', name: 'lockedPassive', value: 1 },
      ...RESONANCE_CONDS.map((name) => ({ src: '0' as const, sheet: 'TravelerAnemo', name, value: 1 })),
    ],
  })
  expect(lockedAllRes.stats.critRate_ - base.stats.critRate_).toBeCloseTo(0.1, 5)
  expect(lockedAllRes.stats.def / base.stats.def).toBeCloseTo(1.2, 4)
  expect(lockedAllRes.stats.enerRech_ - base.stats.enerRech_).toBeCloseTo(0.2, 5)
  expect(lockedAllRes.stats.eleMas - base.stats.eleMas).toBeCloseTo(60, 5)
  expect(lockedAllRes.stats.hp / base.stats.hp).toBeCloseTo(1.2, 4)
  expect(lockedAllRes.stats.critDMG_ - base.stats.critDMG_).toBeCloseTo(0.2, 5)
  expect(lockedAllRes.stats.atk - base.stats.atk).toBeGreaterThan(50)
})
