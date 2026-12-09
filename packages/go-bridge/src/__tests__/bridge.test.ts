import durinDarkPyroCupFixture from './fixtures/durin-go-dark-pyro-cup.json'
import { getArtifactMeta as parityArtifactMeta } from '@genshin-optimizer/gi/util'
import durinParityFixture from './fixtures/durin-go-parity.json'
import { allStats as parityStats } from '@genshin-optimizer/gi/stats'
import type { ConditionalInput } from '../index'
import { artifactConditionDefs, normalizeTravelerKey, isSelectableCharacterKey, getMagicTeamStatus, MAGIC_QUALIFICATION_CONDITIONS, scrollConditionsForReactions } from '../index'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import zlib from 'node:zlib'
import path from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'
import type { ArtifactSetKey, ArtifactSlotKey, CharacterKey, MainStatKey, WeaponKey } from '@genshin-optimizer/gi/consts'
import { allArtifactSlotKeys, charKeyToLocCharKey } from '@genshin-optimizer/gi/consts'
import type { ICachedArtifact, ICachedWeapon } from '@genshin-optimizer/gi/db'
import type { IArtifact, ICharacter, IWeapon } from '@genshin-optimizer/gi/good'
import { getMainStatValue } from '@genshin-optimizer/gi/util'
import {
  applyArtifactDiff,
  buildDefaultSetConditionals,
  compareArtifactSetSwaps,
  compareWeapons,
  rebalanceArtifactCrit,
  computeArtifactDiff,
  DatabaseRegistry,
  resolveCharacterDefaults,
  syncTeamCharacter,
  type SavedTeamPreset,
  evaluateArtifactRV,
  evaluateCharacterBuild,
  evaluateFullDamageSheet,
  evaluateLiveTeamSnapshot,
  exportGoCustomMultiTarget,
  findDuplicateAndUpgradedArtifacts,
  getAvailableReactionOptions,
  getCondCatalog,
  getCondDescription,
  getConditionalTeamLockReason,
  getEffectiveRosterTalents,
  getFormulaNames,
  getGameNames,
  getLocalizedFormulaName,
  getSheetLocalizedConditionals,
  isArtifactComboAllowedBySetPrefs,
  mergeIncomingWeapons,
  type OptimizeArtifactsRequest,
  resolveArtifactSetPrefs,
  giLists,
  importGoCustomMultiTarget,
  inspectFormulaDebug,
  listCharacterFormulas,
  registerBetaPack,
  listSheetConditionals,
  normalizeGoLocale,
  normalizeUiLocale,
  optimizeArtifactsSync,
  prepareOptimizeShardPlan,
  runOptimizeWorksChunk,
  finalizeOptimizeBuilds,
  validateIncomingGOOD,
} from '../index'

const tempDirs: string[] = []
function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'giao-bridge-test-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

function sampleArtifact(overrides: Partial<IArtifact> = {}): IArtifact {
  return {
    setKey: 'EmblemOfSeveredFate',
    slotKey: 'flower',
    level: 20,
    rarity: 5,
    mainStatKey: 'hp',
    location: '',
    lock: true,
    substats: [
      { key: 'critRate_', value: 10.5 },
      { key: 'critDMG_', value: 21.0 },
      { key: 'enerRech_', value: 11.7 },
      { key: 'atk_', value: 5.3 },
    ],
    ...overrides,
  }
}

describe('localeMapper (zh -> chs 404 fix)', () => {
  test('maps zh-CN / zh / zh-Hans to chs and zh-TW / zh-HK to cht', () => {
    expect(normalizeGoLocale('zh')).toBe('chs')
    expect(normalizeGoLocale('zh-CN')).toBe('chs')
    expect(normalizeGoLocale('zh_Hans_CN')).toBe('chs')
    expect(normalizeGoLocale('zh-TW')).toBe('cht')
    expect(normalizeGoLocale('zh-HK')).toBe('cht')
    expect(normalizeGoLocale('en-US')).toBe('en')
    expect(normalizeGoLocale('ja-JP')).toBe('ja')
    expect(normalizeGoLocale(undefined)).toBe('chs')
    expect(normalizeUiLocale('zh-CN')).toBe('chs')
    expect(normalizeUiLocale('en-GB')).toBe('en')
  })

  test('exported game names bundle contains chs and en for 7.2 sets & characters', () => {
    const names = getGameNames()
    expect(names.artifactSets['EmblemOfSeveredFate']?.chs).toBe('绝缘之旗印')
    expect(names.artifactSets['EmblemOfSeveredFate']?.en).toBe('Emblem of Severed Fate')
    expect(names.artifactSets['EmblemOfSeveredFate']?.pieces.flower?.chs).toBe('明威之镡')
    expect(names.characters['RaidenShogun']?.chs).toBe('雷电将军')
    expect(names.slots.flower.chs).toBe('生之花')
    expect(names.statKeys['critRate_']?.chs).toBe('暴击率')
  })

  test('scanner gi_dict.json exists with valid bilingual sets and substat tables', () => {
    const dictPath = path.resolve(__dirname, '../../../../scanner/resources/gi_dict.json')
    expect(fs.existsSync(dictPath)).toBe(true)
    const dict = JSON.parse(fs.readFileSync(dictPath, 'utf-8'))
    expect(Object.keys(dict.artifactSets).length).toBeGreaterThanOrEqual(60)
    expect(dict.artifactSets.EmblemOfSeveredFate.chs).toBe('绝缘之旗印')
    expect(dict.substatValidValues['5'].critRate_.length).toBeGreaterThan(10)
    expect(dict.mainStatDisplay['5'].geo_dmg_[20]).toBeCloseTo(46.6, 1)
  })
})

describe('FileDBStorage & DatabaseRegistry (local persistence >5MB + snapshots)', () => {
  test('supports unlimited slots (>4), persists >5MB data, and rolls back snapshots', () => {
    const root = makeTempDir()
    const registry = new DatabaseRegistry(root)

    // Create 5 extra slots (total 6 > GO web's 4 slot limit)
    for (let i = 1; i <= 5; i++) {
      registry.createSlot(`小号 ${i}`)
    }
    expect(registry.listSlots().length).toBe(6)

    const active = registry.openSlot('default')
    // Insert 200 valid artifacts (ensuring substats never collide with mainStatKey)
    for (let i = 0; i < 200; i++) {
      const slot = allArtifactSlotKeys[i % 5]!
      const mainStatKey =
        slot === 'flower'
          ? 'hp'
          : slot === 'plume'
            ? 'atk'
            : slot === 'sands'
              ? 'def_'
              : slot === 'goblet'
                ? 'geo_dmg_'
                : 'heal_'
      active.db.arts.new(
        sampleArtifact({
          slotKey: slot,
          mainStatKey,
          level: i % 21,
        })
      )
    }
    // Also inject a >5.5MB payload entry to verify no 5MB localStorage ceiling exists
    active.storage.setString('giao_stress_blob', 'x'.repeat(5_600_000))
    const savedMeta = registry.saveSlot('default', active.db, active.storage)
    expect(savedMeta.artifactCount).toBe(200)
    expect(savedMeta.sizeBytes).toBeGreaterThan(5_500_000)

    const snap = registry.createSnapshot('default', 'before_clear')
    expect(snap.artifactCount).toBe(200)

    // Mutate slot (clear all artifacts) and save
    const opened2 = registry.openSlot('default')
    opened2.db.arts.clear()
    const clearedMeta = registry.saveSlot('default', opened2.db, opened2.storage)
    expect(clearedMeta.artifactCount).toBe(0)

    // Roll back to snapshot and verify safety pre_rollback snapshot was also created
    const { safetySnapshot, restoredSlot } = registry.restoreSnapshot('default', snap.id)
    expect(safetySnapshot?.reason).toBe('pre_rollback')
    expect(restoredSlot.artifactCount).toBe(200)

    const reopened = registry.openSlot('default')
    expect(reopened.db.arts.values.length).toBe(200)
    const exported = registry.exportGOOD('default')
    expect(exported.format).toBe('GOOD')
    expect(exported.version).toBe(3)
    expect(exported.artifacts?.length).toBe(200)
  })
})

describe('GOOD v3 incremental Diff & Merge', () => {
  test('classifies unchanged, state_changed, upgraded (preserving ID), added, and keeps missing safe by default', () => {
    const root = makeTempDir()
    const registry = new DatabaseRegistry(root)
    const { db } = registry.openSlot('default')

    const idUnchanged = db.arts.new(sampleArtifact({ setKey: 'EmblemOfSeveredFate', level: 20, lock: true }))
    const idState = db.arts.new(
      sampleArtifact({ setKey: 'GoldenTroupe', slotKey: 'plume', mainStatKey: 'atk', level: 20, lock: false })
    )
    const idUpgrade = db.arts.new(
      sampleArtifact({
        setKey: 'CrimsonWitchOfFlames',
        slotKey: 'sands',
        mainStatKey: 'atk_',
        level: 0,
        substats: [
          { key: 'critRate_', value: 3.5 },
          { key: 'critDMG_', value: 7.0 },
          { key: 'eleMas', value: 19 },
        ],
      })
    )
    const idMissing = db.arts.new(
      sampleArtifact({ setKey: 'ViridescentVenerer', slotKey: 'circlet', mainStatKey: 'heal_', level: 20 })
    )

    const incomingGOOD = {
      format: 'GOOD',
      version: 3,
      source: 'GIAO Scanner',
      artifacts: [
        // Unchanged
        sampleArtifact({ setKey: 'EmblemOfSeveredFate', level: 20, lock: true }),
        // State changed (locked + astralMark)
        sampleArtifact({
          setKey: 'GoldenTroupe',
          slotKey: 'plume',
          mainStatKey: 'atk',
          level: 20,
          lock: true,
          astralMark: true,
        }),
        // Upgraded from +0 to +16
        sampleArtifact({
          setKey: 'CrimsonWitchOfFlames',
          slotKey: 'sands',
          mainStatKey: 'atk_',
          level: 16,
          substats: [
            { key: 'critRate_', value: 10.5 },
            { key: 'critDMG_', value: 14.8 },
            { key: 'eleMas', value: 19 },
            { key: 'enerRech_', value: 5.2 },
          ],
        }),
        // Brand new
        sampleArtifact({ setKey: 'ObsidianCodex', slotKey: 'goblet', mainStatKey: 'pyro_dmg_', level: 0 }),
      ],
    }

    const validation = validateIncomingGOOD(incomingGOOD)
    expect(validation.valid).toBe(true)

    const diff = computeArtifactDiff(db.arts.values, validation.data!.artifacts!)
    expect(diff.unchangedCount).toBe(1)
    expect(diff.stateChangedCount).toBe(1)
    expect(diff.upgradedCount).toBe(1)
    expect(diff.addedCount).toBe(1)
    expect(diff.missingCount).toBe(1)

    const upgItem = diff.items.find((x) => x.kind === 'upgraded')!
    expect(upgItem.existingId).toBe(idUpgrade)

    const applied = applyArtifactDiff(db, diff)
    expect(applied.added).toBe(1)
    expect(applied.upgraded).toBe(1)
    expect(applied.stateChanged).toBe(1)
    expect(applied.deleted).toBe(0)

    // Existing IDs preserved on upgrade and state change, missing artifact untouched!
    expect(db.arts.get(idUnchanged)).toBeDefined()
    expect(db.arts.get(idState)?.lock).toBe(true)
    expect(db.arts.get(idState)?.astralMark).toBe(true)
    expect(db.arts.get(idUpgrade)?.level).toBe(16)
    expect(db.arts.get(idMissing)).toBeDefined()
    expect(db.arts.values.length).toBe(5)
  })
})

describe('OptimizerAdapter (Pando headless solver & RV)', () => {
  test('computes artifact RV accurately', () => {
    const rv = evaluateArtifactRV(sampleArtifact(), ['critRate_', 'critDMG_', 'enerRech_', 'atk_'])
    expect(rv.mainStatVal).toBe(4780)
    expect(rv.currentRV).toBeGreaterThan(500)
    expect(rv.maxRV).toBeGreaterThanOrEqual(rv.currentRV)
  })

  test('lists character formulas and optimizes Noelle skill damage preferring Geo goblet & set bonus', () => {
    const formulas = listCharacterFormulas('Noelle')
    const skillFormula = formulas.find((f) => f.sheet === 'Noelle' && f.name === 'skill' && f.dim === 'dmg')
    expect(skillFormula).toBeDefined()

    const root = makeTempDir()
    const registry = new DatabaseRegistry(root)
    const { db } = registry.openSlot('default')

    const setA: ArtifactSetKey = 'HuskOfOpulentDreams'
    const mk = (slotKey: ArtifactSlotKey, mainStatKey: IArtifact['mainStatKey'], critRate: number) =>
      db.arts.new({
        setKey: setA,
        slotKey,
        level: 20,
        rarity: 5,
        mainStatKey,
        location: '',
        lock: false,
        substats: [
          ...(mainStatKey !== 'critRate_' ? [{ key: 'critRate_' as const, value: critRate }] : [{ key: 'atk_' as const, value: 9.9 }]),
          { key: 'critDMG_', value: 20.2 },
          ...(mainStatKey !== 'def_' ? [{ key: 'def_' as const, value: 12.4 }] : [{ key: 'hp_' as const, value: 9.9 }]),
          { key: 'enerRech_', value: 11.0 },
        ],
      })

    mk('flower', 'hp', 10.5)
    mk('plume', 'atk', 10.5)
    mk('sands', 'def_', 7.0)
    const idGeoGoblet = mk('goblet', 'geo_dmg_', 7.0)
    mk('goblet', 'hp_', 14.0)
    mk('circlet', 'critRate_', 0)

    const weapon: ICachedWeapon = {
      id: 'w1',
      key: 'FavoniusGreatsword',
      level: 90,
      ascension: 6,
      refinement: 5,
      location: 'Noelle',
      lock: false,
    }

    const res = optimizeArtifactsSync({
      character: {
        key: 'Noelle',
        level: 90,
        ascension: 6,
        constellation: 6,
        talent: { auto: 9, skill: 9, burst: 9 },
      },
      weapon,
      allArtifacts: db.arts.values as ICachedArtifact[],
      targetTag: skillFormula!.tag,
      allowRainbow: true,
      topN: 5,
    })

    expect(res.cancelled).toBe(false)
    expect(res.builds.length).toBeGreaterThanOrEqual(2)
    expect(res.builds[0]!.artifactIds.goblet).toBe(idGeoGoblet)
    expect(res.builds[0]!.targetValue).toBeGreaterThan(res.builds[1]!.targetValue)
    expect(res.builds[0]!.stats.geo_dmg_).toBeGreaterThan(0.4)
  })

  test('supports 4-member team with Pyro resonance, Bennett burst + Noblesse 4pc conditional buffs, and Vaporize reaction', () => {
    const names = getGameNames()
    expect(names.characters['HuTao']?.element).toBe('pyro')
    expect(names.characters['HuTao']?.weaponType).toBe('polearm')
    expect(names.weapons['StaffOfHoma']?.weaponType).toBe('polearm')

    const formulas = listCharacterFormulas('HuTao')
    const charged = formulas.find((f) => f.group === 'charged' && f.dim === 'dmg')
    expect(charged).toBeDefined()

    const bennettConds = listSheetConditionals(['Bennett', 'NoblesseOblige'])
    expect(bennettConds.some((c) => c.sheet === 'Bennett' && c.name === 'activeInArea')).toBe(true)
    expect(bennettConds.some((c) => c.sheet === 'NoblesseOblige' && c.name === 'set4')).toBe(true)

    const hutao = {
      key: 'HuTao' as const,
      level: 90,
      ascension: 6 as const,
      constellation: 0,
      talent: { auto: 9, skill: 9, burst: 9 },
    }
    const homa = {
      key: 'StaffOfHoma' as const,
      level: 90,
      ascension: 6 as const,
      refinement: 1 as const,
      location: 'HuTao' as const,
      lock: false,
    }

    const solo = evaluateCharacterBuild({
      character: hutao,
      weapon: homa,
      artifacts: [],
      targetTag: charged!.tag,
      critMode: 'avg',
    })

    const buffedTeam = evaluateCharacterBuild({
      character: hutao,
      weapon: homa,
      artifacts: [],
      targetTag: charged!.tag,
      reaction: 'vaporize',
      critMode: 'avg',
      teammates: [
        {
          character: {
            key: 'Bennett',
            level: 90,
            ascension: 6,
            constellation: 6,
            talent: { auto: 6, skill: 9, burst: 10 },
          },
          weapon: {
            key: 'AquilaFavonia',
            level: 90,
            ascension: 6,
            refinement: 1,
            location: 'Bennett',
            lock: false,
          },
          set4: 'NoblesseOblige',
        },
      ],
      conditionals: [
        { src: '1', dst: '0', sheet: 'Bennett', name: 'activeInArea', value: 'activeInArea' },
        { src: '1', dst: '0', sheet: 'NoblesseOblige', name: 'set4', value: 1 },
      ],
      customBuffs: { dmg_: 15 },
    })

    // Pyro resonance (+25% ATK) + Bennett Q + Noblesse 4pc (+20% ATK) massively boosts ATK & DMG
    expect(buffedTeam.stats.atk).toBeGreaterThan(solo.stats.atk + 800)
    expect(buffedTeam.targetValue).toBeGreaterThan(solo.targetValue * 1.4)
  })

  test('exports official bilingual conditional catalog with accurate teamBuff filtering', () => {
    const catalog = getCondCatalog()
    expect(Object.keys(catalog).length).toBeGreaterThan(300)

    const bennettAll = getSheetLocalizedConditionals('Bennett')
    const bennettTeam = getSheetLocalizedConditionals('Bennett', { teamBuffOnly: true })
    expect(bennettAll.some((c) => c.name === 'underHP' && c.teamBuff === false)).toBe(true)
    expect(bennettTeam.map((c) => c.name)).toEqual(['activeInArea'])
    expect(bennettTeam[0]!.label.chs).toContain('领域')
    expect(bennettTeam[0]!.sectionTitle.chs).toContain('美妙旅程')

    const noblesse = getSheetLocalizedConditionals('NoblesseOblige', { teamBuffOnly: true })
    expect(noblesse.some((c) => c.name === 'set4')).toBe(true)
    expect(noblesse[0]!.label.chs).toContain('元素爆发')

    const vv = getSheetLocalizedConditionals('ViridescentVenerer', { teamBuffOnly: true })
    expect(vv.length).toBe(4)

    const scroll = getSheetLocalizedConditionals('ScrollOfTheHeroOfCinderCity', { teamBuffOnly: true })
    expect(scroll.length).toBeGreaterThanOrEqual(7)
    expect(scroll.some((c) => c.name === 'nightsoul_pyro' && c.label.chs.includes('夜魂'))).toBe(true)

    const ttds = getSheetLocalizedConditionals('ThrillingTalesOfDragonSlayers', { teamBuffOnly: true })
    expect(ttds.length).toBe(1)
  })

  test('computes real-time live stats, per-buff impact deltas, and teammate stat overrides', () => {
    const formulas = listCharacterFormulas('HuTao')
    const charged = formulas.find((f) => f.group === 'charged' && f.dim === 'dmg')!

    const hutao = {
      key: 'HuTao' as const,
      level: 90,
      ascension: 6 as const,
      constellation: 0,
      talent: { auto: 9, skill: 9, burst: 9 },
    }
    const homa = {
      key: 'StaffOfHoma' as const,
      level: 90,
      ascension: 6 as const,
      refinement: 1 as const,
      location: 'HuTao' as const,
      lock: false,
    }

    const snap = evaluateLiveTeamSnapshot({
      character: hutao,
      weapon: homa,
      artifacts: [],
      targetTag: charged.tag,
      critMode: 'avg',
      teammates: [
        {
          character: {
            key: 'Bennett',
            level: 90,
            ascension: 6,
            constellation: 6,
            talent: { auto: 6, skill: 9, burst: 10 },
          },
          weapon: {
            key: 'AquilaFavonia',
            level: 90,
            ascension: 6,
            refinement: 1,
            location: 'Bennett',
            lock: false,
          },
          set4: 'NoblesseOblige',
        },
        {
          character: {
            key: 'KaedeharaKazuha',
            level: 90,
            ascension: 6,
            constellation: 0,
            talent: { auto: 6, skill: 9, burst: 9 },
          },
          weapon: {
            key: 'IronSting',
            level: 90,
            ascension: 6,
            refinement: 1,
            location: 'KaedeharaKazuha',
            lock: false,
          },
          set4: 'ViridescentVenerer',
          statOverrides: { eleMas: 1000 },
        },
      ],
      conditionals: [
        { src: '1', sheet: 'Bennett', name: 'activeInArea', value: 'activeInArea' },
        { src: '2', sheet: 'KaedeharaKazuha', name: 'swirlpyro', value: 'pyro' },
      ],
      probeConditionals: [
        { key: '1:Bennett:activeInArea', src: '1', sheet: 'Bennett', name: 'activeInArea', previewValue: 'activeInArea' },
        { key: '1:NoblesseOblige:set4', src: '1', sheet: 'NoblesseOblige', name: 'set4', previewValue: 1 },
        { key: '2:KaedeharaKazuha:swirlpyro', src: '2', sheet: 'KaedeharaKazuha', name: 'swirlpyro', previewValue: 'pyro' },
      ],
    })

    // Kazuha's overridden 1000 EM must appear in teammateStats AND grant +40% Pyro DMG bonus!
    expect(snap.teammateStats[1]!.eleMas).toBeCloseTo(1000, 0)
    expect(snap.buffImpacts['2:KaedeharaKazuha:swirlpyro']!.active).toBe(true)
    const pyroDelta = snap.buffImpacts['2:KaedeharaKazuha:swirlpyro']!.statDeltas.find((d) => d.stat === 'pyro_dmg_')
    expect(pyroDelta?.delta).toBeCloseTo(0.4, 2)

    // Bennett Q active delta shows exact ATK gain (>800) & positive target DMG %
    const benImpact = snap.buffImpacts['1:Bennett:activeInArea']!
    expect(benImpact.active).toBe(true)
    expect(benImpact.statDeltas.find((d) => d.stat === 'atk')!.delta).toBeGreaterThan(800)
    expect(benImpact.targetDeltaPct).toBeGreaterThan(20)

    // Noblesse 4pc (currently OFF) still reports exact preview gain when toggled ON (as atk_ 20%)
    const nobImpact = snap.buffImpacts['1:NoblesseOblige:set4']!
    expect(nobImpact.active).toBe(false)
    expect(nobImpact.statDeltas.find((d) => d.stat === 'atk_')!.delta).toBeCloseTo(0.2, 3)
    expect(nobImpact.targetDelta).toBeGreaterThan(0)
  })

  test('supports Multi-Opt weighted multi-frame rotation with per-hit reactions in live eval and Pando solver', () => {
    const formulas = listCharacterFormulas('HuTao')
    const normal1 = formulas.find((f) => f.group === 'normal' && f.dim === 'dmg')!
    const charged = formulas.find((f) => f.group === 'charged' && f.dim === 'dmg')!
    const burst = formulas.find((f) => f.group === 'burst' && f.dim === 'dmg')!

    const root = makeTempDir()
    const registry = new DatabaseRegistry(root)
    const { db } = registry.openSlot('default')

    const mkArt = (slotKey: ArtifactSlotKey, mainStatKey: IArtifact['mainStatKey'], em: number) =>
      db.arts.new({
        setKey: 'CrimsonWitchOfFlames',
        slotKey,
        level: 20,
        rarity: 5,
        mainStatKey,
        location: '',
        lock: false,
        substats: [
          ...(mainStatKey !== 'critRate_' ? [{ key: 'critRate_' as const, value: 10.5 }] : [{ key: 'atk_' as const, value: 9.9 }]),
          { key: 'critDMG_', value: 21.0 },
          ...(mainStatKey !== 'eleMas' ? [{ key: 'eleMas' as const, value: em }] : [{ key: 'enerRech_' as const, value: 11.0 }]),
          ...(mainStatKey !== 'hp_' ? [{ key: 'hp_' as const, value: 9.9 }] : [{ key: 'atk_' as const, value: 9.9 }]),
        ],
      })

    mkArt('flower', 'hp', 40)
    mkArt('plume', 'atk', 40)
    mkArt('sands', 'eleMas', 0)
    mkArt('sands', 'def_', 19)
    mkArt('goblet', 'pyro_dmg_', 40)
    mkArt('circlet', 'critRate_', 40)

    const hutao = {
      key: 'HuTao' as const,
      level: 90,
      ascension: 6 as const,
      constellation: 0,
      talent: { auto: 9, skill: 9, burst: 9 },
    }
    const homa: ICachedWeapon = {
      id: 'w_homa',
      key: 'StaffOfHoma',
      level: 90,
      ascension: 6,
      refinement: 1,
      location: 'HuTao',
      lock: false,
    }

    const frames = [
      { id: 'f1', label: '普攻一段', tag: normal1.tag, multiplier: 3, reaction: 'none' as const },
      { id: 'f2', label: '重击蒸发', tag: charged.tag, multiplier: 4, reaction: 'vaporize' as const },
      { id: 'f3', label: '爆发蒸发', tag: burst.tag, multiplier: 1, reaction: 'vaporize' as const },
    ]

    const res = optimizeArtifactsSync({
      character: hutao,
      weapon: homa,
      allArtifacts: db.arts.values as ICachedArtifact[],
      targetTag: charged.tag,
      frames,
      allowRainbow: true,
      topN: 5,
    })

    expect(res.cancelled).toBe(false)
    expect(res.builds.length).toBeGreaterThanOrEqual(2)
    // Best build picks EM sands over DEF sands for Vaporize rotation
    const bestArts = allArtifactSlotKeys.map((s) => db.arts.get(res.builds[0]!.artifactIds[s])!)
    expect(bestArts.find((a) => a.slotKey === 'sands')!.mainStatKey).toBe('eleMas')

    // Verify live breakdown total matches solver targetValue closely
    const live = evaluateLiveTeamSnapshot({
      character: hutao,
      weapon: homa,
      artifacts: bestArts,
      targetTag: charged.tag,
      frames,
    })
    expect(live.frameBreakdown.length).toBe(3)
    const sumBreakdown = live.frameBreakdown.reduce((acc, f) => acc + f.totalHit, 0)
    expect(sumBreakdown).toBeCloseTo(res.builds[0]!.targetValue, 1)
    expect(live.frameBreakdown.reduce((acc, f) => acc + f.sharePercent, 0)).toBeCloseTo(100, 1)
  })

  test('persists saved team presets per slot and rolls them back with snapshots', () => {
    const root = makeTempDir()
    const registry = new DatabaseRegistry(root)

    expect(registry.listTeams('default')).toEqual([])
    const afterSave = registry.saveTeam({
      name: '胡桃蒸发队',
      charKey: 'HuTao',
      charLevel: 90,
      constellation: 1,
      talentAuto: 10,
      talentSkill: 10,
      talentBurst: 9,
      weaponKey: 'StaffOfHoma',
      weaponLevel: 90,
      refinement: 1,
      activeMember: '0',
      teammates: [null, null, null],
      targetMode: 'multi',
      selectedFormulaId: 'HuTao:charged:dmg',
      reaction: 'vaporize',
      multiOptFrames: [{ id: 'f1', formulaId: 'HuTao:charged:dmg', label: '重击', multiplier: 6, reaction: 'vaporize' }],
      critMode: 'avg',
      enemyLevel: 100,
      enemyRes: 10,
      condValues: {},
      customBuffs: {},
    })
    expect(afterSave.length).toBe(1)
    const teamId = afterSave[0]!.id

    const snap = registry.createSnapshot('default', 'with_team')
    const afterDelete = registry.deleteTeam(teamId)
    expect(afterDelete.length).toBe(0)

    registry.restoreSnapshot('default', snap.id)
    const restoredTeams = registry.listTeams('default')
    expect(restoredTeams.length).toBe(1)
    expect(restoredTeams[0]!.name).toBe('胡桃蒸发队')
  })

  test('strips <tooltip> tags cleanly, exports artifact set rarities, and optimizes Flins+Columbina+Ineffa+Sucrose at Lv90/95/100', () => {
    // 1. Verify zero raw <tooltip ...> tags remain anywhere in cond_catalog.json
    const catalog = getCondCatalog()
    for (const sheetMap of Object.values(catalog)) {
      for (const c of Object.values(sheetMap)) {
        expect(c.label.chs).not.toMatch(/<tooltip/i)
        expect(c.desc?.chs ?? '').not.toMatch(/<tooltip/i)
        expect(c.desc?.en ?? '').not.toMatch(/<tooltip/i)
      }
    }
    expect(catalog.Columbina?.c2Brilliance?.label.chs).toContain('皎辉')

    // 2. Verify artifact set rarities metadata (5* vs 4*)
    const names = getGameNames()
    expect(names.artifactSets['NightOfTheSkysUnveiling']?.maxRarity).toBe(5)
    expect(names.artifactSets['Instructor']?.maxRarity).toBe(4)

    // 3. Reproduce & verify Flins + BloodsoakedRuins + Columbina + Ineffa + Sucrose (reaction='none') at Lv 90/95/100
    const flinsFormulas = listCharacterFormulas('Flins')
    const lunarBurst = flinsFormulas.find((f) => f.name === 'burst_finalLunarDmg' && f.dim === 'dmg')
    expect(lunarBurst).toBeDefined()

    const root = makeTempDir()
    const registry = new DatabaseRegistry(root)
    const { db } = registry.openSlot('default')
    for (const slot of allArtifactSlotKeys) {
      db.arts.new({
        setKey: 'NightOfTheSkysUnveiling',
        slotKey: slot,
        level: 20,
        rarity: 5,
        mainStatKey: slot === 'flower' ? 'hp' : slot === 'plume' ? 'atk' : slot === 'goblet' ? 'electro_dmg_' : slot === 'circlet' ? 'critDMG_' : 'atk_',
        location: 'Flins',
        lock: false,
        substats: [
          { key: 'critRate_', value: 10.5 },
          { key: 'eleMas', value: 42 },
          ...(slot !== 'circlet' ? [{ key: 'critDMG_' as const, value: 14.0 }] : [{ key: 'hp_' as const, value: 9.9 }]),
          ...(slot !== 'sands' ? [{ key: 'atk_' as const, value: 9.9 }] : [{ key: 'enerRech_' as const, value: 11.0 }]),
        ],
      })
    }

    const wep: ICachedWeapon = {
      id: 'w_flins',
      key: 'BloodsoakedRuins',
      level: 90,
      ascension: 6,
      refinement: 5,
      location: 'Flins',
      lock: false,
    }
    const teammates = [
      {
        character: { key: 'Columbina' as const, level: 90, ascension: 6 as const, constellation: 2, talent: { auto: 6, skill: 9, burst: 9 } },
        weapon: { key: 'ThrillingTalesOfDragonSlayers' as const, level: 90, ascension: 6 as const, refinement: 5 as const, location: 'Columbina' as const, lock: false },
      },
      {
        character: { key: 'Ineffa' as const, level: 90, ascension: 6 as const, constellation: 0, talent: { auto: 6, skill: 9, burst: 9 } },
        weapon: { key: 'EngulfingLightning' as const, level: 90, ascension: 6 as const, refinement: 1 as const, location: 'Ineffa' as const, lock: false },
      },
      {
        character: { key: 'Sucrose' as const, level: 90, ascension: 6 as const, constellation: 6, talent: { auto: 6, skill: 9, burst: 9 } },
        weapon: { key: 'SacrificialFragments' as const, level: 90, ascension: 6 as const, refinement: 5 as const, location: 'Sucrose' as const, lock: false },
      },
    ]

    const evalAtLevel = (level: number) =>
      evaluateLiveTeamSnapshot({
        character: { key: 'Flins', level, ascension: 6, constellation: 0, talent: { auto: 9, skill: 10, burst: 10 } },
        weapon: wep,
        artifacts: db.arts.values as ICachedArtifact[],
        targetTag: lunarBurst!.tag,
        reaction: 'none',
        teammates,
        conditionals: [
          { src: '1', sheet: 'Columbina', name: 'c2Brilliance', value: 1 },
          { src: '1', sheet: 'Columbina', name: 'c2Lunarcharged', value: 'lunarcharged' },
        ],
      })

    const lv90 = evalAtLevel(90)
    const lv95 = evalAtLevel(95)
    const lv100 = evalAtLevel(100)
    expect(lv90.targetValue).toBeGreaterThan(0)
    expect(lv95.targetValue).toBeGreaterThan(lv90.targetValue)
    expect(lv100.targetValue).toBeGreaterThan(lv95.targetValue)
    expect(lv100.stats.atk).toBeGreaterThan(lv90.stats.atk)

    const optRes = optimizeArtifactsSync({
      character: { key: 'Flins', level: 100, ascension: 6, constellation: 0, talent: { auto: 9, skill: 10, burst: 10 } },
      weapon: wep,
      allArtifacts: db.arts.values as ICachedArtifact[],
      targetTag: lunarBurst!.tag,
      reaction: 'none',
      setFilter4: ['NightOfTheSkysUnveiling'],
      allowRainbow: false,
      teammates,
      conditionals: [{ src: '1', sheet: 'Columbina', name: 'c2Brilliance', value: 1 }],
    })
    expect(optRes.builds.length).toBe(1)
    expect(optRes.builds[0]!.targetValue).toBeGreaterThan(0)
  })

  test('W7: Lunar-Charged uses exact GO WR formula (ignores Electro DMG% & DEF, prefers ATK% goblet, includes baseDmg_/specialDmg_/Sucrose Moonsign) and ER includes 100% base', () => {
    // 1. Verify cond_catalog exports ascension/constellation unlock gates & non-Moonsign ascendant buff
    const catalog = getCondCatalog()
    expect(catalog.Ineffa?.a4AfterBurst?.minAscension).toBe(4)
    expect(catalog.Columbina?.a1Stacks?.minAscension).toBe(1)
    expect(catalog.Columbina?.c2Brilliance?.minConstellation).toBe(2)
    expect(catalog.moonsign?.moonsignAfterSkillBurst?.teamBuff).toBe(true)

    const flinsFormulas = listCharacterFormulas('Flins')
    const lunarBurst = flinsFormulas.find((f) => f.name === 'burst_finalLunarDmg' && f.dim === 'dmg')!
    expect(lunarBurst).toBeDefined()

    const root = makeTempDir()
    const registry = new DatabaseRegistry(root)
    const { db } = registry.openSlot('default')

    // Build 4 base pieces + TWO competing goblets with IDENTICAL substats:
    //   Goblet A: Electro DMG% +46.6% (MUST contribute ZERO to Lunar-Charged!)
    //   Goblet B: ATK% +46.6%         (MUST strictly beat Electro DMG% goblet!)
    const commonSubs = [
      { key: 'critRate_' as const, value: 10.5 },
      { key: 'critDMG_' as const, value: 21.0 },
      { key: 'eleMas' as const, value: 42 },
      { key: 'hp_' as const, value: 5.8 },
    ]
    const idFlower = db.arts.new({
      setKey: 'NightOfTheSkysUnveiling',
      slotKey: 'flower',
      level: 20,
      rarity: 5,
      mainStatKey: 'hp',
      location: '',
      lock: false,
      substats: commonSubs,
    })
    const idPlume = db.arts.new({
      setKey: 'NightOfTheSkysUnveiling',
      slotKey: 'plume',
      level: 20,
      rarity: 5,
      mainStatKey: 'atk',
      location: '',
      lock: false,
      substats: commonSubs,
    })
    const idSands = db.arts.new({
      setKey: 'NightOfTheSkysUnveiling',
      slotKey: 'sands',
      level: 20,
      rarity: 5,
      mainStatKey: 'atk_',
      location: '',
      lock: false,
      substats: commonSubs,
    })
    const idCirclet = db.arts.new({
      setKey: 'NightOfTheSkysUnveiling',
      slotKey: 'circlet',
      level: 20,
      rarity: 5,
      mainStatKey: 'critDMG_',
      location: '',
      lock: false,
      substats: [
        { key: 'critRate_', value: 10.5 },
        { key: 'atk_', value: 11.7 },
        { key: 'eleMas', value: 42 },
        { key: 'hp_', value: 5.8 },
      ],
    })
    const idElectroGoblet = db.arts.new({
      setKey: 'EmblemOfSeveredFate',
      slotKey: 'goblet',
      level: 20,
      rarity: 5,
      mainStatKey: 'electro_dmg_',
      location: '',
      lock: false,
      substats: commonSubs,
    })
    const idAtkGoblet = db.arts.new({
      setKey: 'EmblemOfSeveredFate',
      slotKey: 'goblet',
      level: 20,
      rarity: 5,
      mainStatKey: 'atk_',
      location: '',
      lock: false,
      substats: commonSubs,
    })
    const idHpGoblet = db.arts.new({
      setKey: 'EmblemOfSeveredFate',
      slotKey: 'goblet',
      level: 20,
      rarity: 5,
      mainStatKey: 'hp_',
      location: '',
      lock: false,
      substats: [
        { key: 'critRate_', value: 10.5 },
        { key: 'critDMG_', value: 21.0 },
        { key: 'eleMas', value: 42 },
        { key: 'def_', value: 5.8 },
      ],
    })

    const flinsC6 = {
      key: 'Flins' as const,
      level: 100,
      ascension: 6 as const,
      constellation: 6,
      talent: { auto: 9, skill: 10, burst: 10 },
    }
    const wep: ICachedWeapon = {
      id: 'w_flins_r5',
      key: 'BloodsoakedRuins',
      level: 90,
      ascension: 6,
      refinement: 5,
      location: 'Flins',
      lock: false,
    }
    const teammates = [
      {
        character: { key: 'Columbina' as const, level: 90, ascension: 6 as const, constellation: 6, talent: { auto: 6, skill: 10, burst: 10 } },
        weapon: { key: 'ThrillingTalesOfDragonSlayers' as const, level: 90, ascension: 6 as const, refinement: 5 as const, location: 'Columbina' as const, lock: false },
        statOverrides: { hp: 35000 },
      },
      {
        character: { key: 'Ineffa' as const, level: 100, ascension: 6 as const, constellation: 6, talent: { auto: 6, skill: 10, burst: 10 } },
        weapon: { key: 'EngulfingLightning' as const, level: 90, ascension: 6 as const, refinement: 1 as const, location: 'Ineffa' as const, lock: false },
        statOverrides: { atk: 2500 },
      },
      {
        character: { key: 'Sucrose' as const, level: 90, ascension: 6 as const, constellation: 6, talent: { auto: 6, skill: 9, burst: 9 } },
        weapon: { key: 'SacrificialFragments' as const, level: 90, ascension: 6 as const, refinement: 5 as const, location: 'Sucrose' as const, lock: false },
        set4: 'ViridescentVenerer' as const,
        statOverrides: { eleMas: 1000 },
      },
    ]
    const baseConds = [
      { src: '0' as const, sheet: 'BloodsoakedRuins', name: 'afterBurst', value: 1 },
      { src: '0' as const, sheet: 'BloodsoakedRuins', name: 'afterLc', value: 1 },
      { src: '0' as const, sheet: 'NightOfTheSkysUnveiling', name: '4GleamingMoon', value: 1 },
      { src: '0' as const, sheet: 'Flins', name: 'c2AfterElectro', value: 1 },
      { src: '1' as const, sheet: 'Columbina', name: 'burstDomain', value: 1 },
      { src: '1' as const, sheet: 'Columbina', name: 'c6Lunarcharged', value: 'lunarcharged' },
      { src: '2' as const, sheet: 'Ineffa', name: 'c1AfterShield', value: 1 },
      { src: '3' as const, sheet: 'ViridescentVenerer', name: 'swirlElectro', value: 1 },
    ]

    const base4 = [idFlower, idPlume, idSands, idCirclet].map((id) => db.arts.get(id)! as ICachedArtifact)
    const withElectroGoblet = evaluateLiveTeamSnapshot({
      character: flinsC6,
      weapon: wep,
      artifacts: [...base4, db.arts.get(idElectroGoblet)! as ICachedArtifact],
      targetTag: lunarBurst.tag,
      reaction: 'none',
      teammates,
      conditionals: baseConds,
    })
    const withHpGoblet = evaluateLiveTeamSnapshot({
      character: flinsC6,
      weapon: wep,
      artifacts: [...base4, db.arts.get(idHpGoblet)! as ICachedArtifact],
      targetTag: lunarBurst.tag,
      reaction: 'none',
      teammates,
      conditionals: baseConds,
    })
    const withAtkGoblet = evaluateLiveTeamSnapshot({
      character: flinsC6,
      weapon: wep,
      artifacts: [...base4, db.arts.get(idAtkGoblet)! as ICachedArtifact],
      targetTag: lunarBurst.tag,
      reaction: 'none',
      teammates,
      conditionals: baseConds,
    })

    // A. Base ER with 0 ER substats MUST be 100% (1.0), NOT 0%!
    expect(withAtkGoblet.stats.enerRech_).toBeCloseTo(1.0, 4)

    // B. Electro DMG% goblet MUST contribute STRICTLY ZERO to Lunar-Charged DMG!
    expect(withElectroGoblet.stats.electro_dmg_).toBeCloseTo(0.466, 3)
    expect(withElectroGoblet.targetValue).toBeCloseTo(withHpGoblet.targetValue, 2)

    // C. Custom All DMG% (+100%) MUST ALSO contribute STRICTLY ZERO to Lunar-Charged DMG!
    const withCustomAllDmg = evaluateLiveTeamSnapshot({
      character: flinsC6,
      weapon: wep,
      artifacts: [...base4, db.arts.get(idAtkGoblet)! as ICachedArtifact],
      targetTag: lunarBurst.tag,
      reaction: 'none',
      teammates,
      conditionals: baseConds,
      customBuffs: { dmg_: 100 },
    })
    expect(withCustomAllDmg.targetValue).toBeCloseTo(withAtkGoblet.targetValue, 2)

    // D. ATK% goblet MUST strictly beat Electro DMG% goblet AND DMG must be in the true >1M Lunar range (not ~40k!)
    expect(withAtkGoblet.targetValue).toBeGreaterThan(withElectroGoblet.targetValue * 1.1)
    expect(withAtkGoblet.targetValue).toBeGreaterThan(1_000_000)

    // E. Sucrose non-Moonsign Ascendant buff (+22.5% from 1000 EM) boosts Lunar-Charged DMG cleanly
    const withSucroseMoonsign = evaluateLiveTeamSnapshot({
      character: flinsC6,
      weapon: wep,
      artifacts: [...base4, db.arts.get(idAtkGoblet)! as ICachedArtifact],
      targetTag: lunarBurst.tag,
      reaction: 'none',
      teammates,
      conditionals: [
        ...baseConds,
        { src: '3', sheet: 'moonsign', name: 'moonsignAfterSkillBurst', value: 1 },
      ],
      probeConditionals: [
        { key: 'slot3:moonsign:moonsignAfterSkillBurst', src: '3', sheet: 'moonsign', name: 'moonsignAfterSkillBurst', previewValue: 1 },
      ],
    })
    expect(withSucroseMoonsign.targetValue).toBeGreaterThan(withAtkGoblet.targetValue * 1.04)
    expect(withSucroseMoonsign.buffImpacts['slot3:moonsign:moonsignAfterSkillBurst']!.targetDelta).toBeGreaterThan(0)

    // F. Solver MUST pick ATK% goblet over Electro DMG% goblet!
    const optRes = optimizeArtifactsSync({
      character: flinsC6,
      weapon: wep,
      allArtifacts: db.arts.values as ICachedArtifact[],
      targetTag: lunarBurst.tag,
      reaction: 'none',
      setFilter4: ['NightOfTheSkysUnveiling'],
      allowRainbow: false,
      teammates,
      conditionals: baseConds,
      topN: 5,
    })
    expect(optRes.builds.length).toBe(3)
    expect(optRes.builds[0]!.artifactIds.goblet).toBe(idAtkGoblet)
    expect(optRes.builds[0]!.targetValue).toBeCloseTo(withAtkGoblet.targetValue, 1)

    // G. ER stat filter (`value: 0.3` = +30% bonus ER = 130% total ER) accurately filters out 100% ER builds
    const idErGoblet = db.arts.new({
      setKey: 'EmblemOfSeveredFate',
      slotKey: 'goblet',
      level: 20,
      rarity: 5,
      mainStatKey: 'atk_',
      location: '',
      lock: false,
      substats: [
        { key: 'enerRech_', value: 35.0 },
        { key: 'critRate_', value: 3.5 },
        { key: 'critDMG_', value: 7.0 },
        { key: 'hp_', value: 5.8 },
      ],
    })
    const optErFiltered = optimizeArtifactsSync({
      character: flinsC6,
      weapon: wep,
      allArtifacts: db.arts.values as ICachedArtifact[],
      targetTag: lunarBurst.tag,
      reaction: 'none',
      setFilter4: ['NightOfTheSkysUnveiling'],
      allowRainbow: false,
      teammates,
      conditionals: baseConds,
      statFilters: [{ tag: { qt: 'final', q: 'enerRech_' }, value: 0.3, isMax: false }],
      topN: 5,
    })
    expect(optErFiltered.builds.length).toBe(1)
    expect(optErFiltered.builds[0]!.artifactIds.goblet).toBe(idErGoblet)
    expect(optErFiltered.builds[0]!.stats.enerRech_).toBeGreaterThanOrEqual(1.3)
  })

  test('W8: excludeTeammateArtifacts defaults to true and prevents stealing teammate gear', () => {
    const root = makeTempDir()
    const registry = new DatabaseRegistry(root)
    const { db } = registry.openSlot('default')
    const flinsSkill = listCharacterFormulas('Flins').find((f) => f.id === 'Flins:burst_finalLunarDmg:dmg')!

    const mk = (
      slotKey: ArtifactSlotKey,
      mainStatKey: IArtifact['mainStatKey'],
      location: IArtifact['location'],
      cd: number
    ) =>
      db.arts.new({
        setKey: 'NightOfTheSkysUnveiling',
        slotKey,
        level: 20,
        rarity: 5,
        mainStatKey,
        location,
        lock: false,
        substats: [
          ...(mainStatKey !== 'critDMG_' ? [{ key: 'critDMG_' as const, value: cd }] : [{ key: 'hp_' as const, value: 9.9 }]),
          { key: 'critRate_', value: 7.0 },
          ...(mainStatKey !== 'atk_' ? [{ key: 'atk_' as const, value: 9.9 }] : [{ key: 'enerRech_' as const, value: 11.0 }]),
          { key: 'eleMas', value: 23 },
        ],
      })

    mk('flower', 'hp', 'Flins', 14.0)
    mk('plume', 'atk', 'Flins', 14.0)
    mk('sands', 'atk_', 'Flins', 14.0)
    mk('circlet', 'critDMG_', 'Flins', 0)
    const idFreeGoblet = mk('goblet', 'atk_', '', 14.0)
    const idTeammateGoblet = mk('goblet', 'atk_', 'Ineffa', 35.0)

    const flins = {
      key: 'Flins' as const,
      level: 90,
      ascension: 6 as const,
      constellation: 0,
      talent: { auto: 9, skill: 9, burst: 9 },
    }
    const wep: ICachedWeapon = {
      id: 'w_flins',
      key: 'BloodsoakedRuins',
      level: 90,
      ascension: 6,
      refinement: 1,
      location: 'Flins',
      lock: false,
    }
    const teammates = [
      {
        character: { key: 'Ineffa' as const, level: 90, ascension: 6 as const, constellation: 0, talent: { auto: 6, skill: 9, burst: 9 } },
        weapon: { key: 'FracturedHalo' as const, level: 90, ascension: 6 as const, refinement: 1 as const, location: 'Ineffa' as const, lock: false },
      },
    ]

    // Default (excludeTeammateArtifacts omitted -> true): MUST NOT steal Ineffa's goblet!
    const resDefault = optimizeArtifactsSync({
      character: flins,
      weapon: wep,
      allArtifacts: db.arts.values as ICachedArtifact[],
      targetTag: flinsSkill.tag,
      teammates,
      excludeEquippedByOthers: false,
      setFilter4: ['NightOfTheSkysUnveiling'],
      allowRainbow: false,
      topN: 5,
    })
    expect(resDefault.builds.length).toBe(1)
    expect(resDefault.builds[0]!.artifactIds.goblet).toBe(idFreeGoblet)

    // Explicit excludeTeammateArtifacts: false -> picks Ineffa's stronger goblet
    const resAllow = optimizeArtifactsSync({
      character: flins,
      weapon: wep,
      allArtifacts: db.arts.values as ICachedArtifact[],
      targetTag: flinsSkill.tag,
      teammates,
      excludeEquippedByOthers: false,
      excludeTeammateArtifacts: false,
      setFilter4: ['NightOfTheSkysUnveiling'],
      allowRainbow: false,
      topN: 5,
    })
    expect(resAllow.builds[0]!.artifactIds.goblet).toBe(idTeammateGoblet)
  })

  test('W8: optimizes stat:eleMas:final in both Rainbow and 4pc ViridescentVenerer modes', () => {
    const root = makeTempDir()
    const registry = new DatabaseRegistry(root)
    const { db } = registry.openSlot('default')

    const mk = (setKey: ArtifactSetKey, slotKey: ArtifactSlotKey, mainStatKey: IArtifact['mainStatKey'], emSub: number) =>
      db.arts.new({
        setKey,
        slotKey,
        level: 20,
        rarity: 5,
        mainStatKey,
        location: '',
        lock: false,
        substats: [
          ...(mainStatKey !== 'eleMas' ? [{ key: 'eleMas' as const, value: emSub }] : [{ key: 'enerRech_' as const, value: 11.0 }]),
          ...(mainStatKey !== 'critRate_' ? [{ key: 'critRate_' as const, value: 3.5 }] : [{ key: 'hp' as const, value: 299 }]),
          { key: 'hp_', value: 5.3 },
          { key: 'def_', value: 6.6 },
        ],
      })

    mk('ViridescentVenerer', 'flower', 'hp', 42)
    mk('ViridescentVenerer', 'plume', 'atk', 42)
    mk('ViridescentVenerer', 'sands', 'eleMas', 0)
    mk('ViridescentVenerer', 'goblet', 'eleMas', 0)
    const idVvCircletCrit = mk('ViridescentVenerer', 'circlet', 'critRate_', 65)
    const idOffCircletEm = mk('GildedDreams', 'circlet', 'eleMas', 0)

    const emFormula = listCharacterFormulas('Sucrose').find((f) => f.id === 'stat:eleMas:final')!
    expect(emFormula).toBeDefined()

    const sucrose = {
      key: 'Sucrose' as const,
      level: 90,
      ascension: 6 as const,
      constellation: 6,
      talent: { auto: 6, skill: 9, burst: 9 },
    }
    const ttds: ICachedWeapon = {
      id: 'w_ttds',
      key: 'ThrillingTalesOfDragonSlayers',
      level: 90,
      ascension: 6,
      refinement: 5,
      location: 'Sucrose',
      lock: false,
    }

    const res4vv = optimizeArtifactsSync({
      character: sucrose,
      weapon: ttds,
      allArtifacts: db.arts.values as ICachedArtifact[],
      targetTag: emFormula.tag,
      setFilter4: ['ViridescentVenerer'],
      allowRainbow: false,
      topN: 3,
    })
    expect(res4vv.builds.length).toBeGreaterThanOrEqual(1)
    expect(res4vv.builds[0]!.artifactIds.circlet).toBe(idOffCircletEm)
    expect(res4vv.builds[0]!.stats.eleMas).toBeGreaterThan(600)

    const resRainbow = optimizeArtifactsSync({
      character: sucrose,
      weapon: ttds,
      allArtifacts: db.arts.values as ICachedArtifact[],
      targetTag: emFormula.tag,
      setFilter4: [],
      allowRainbow: true,
      topN: 3,
    })
    expect(resRainbow.builds.length).toBeGreaterThanOrEqual(1)
    expect(resRainbow.builds[0]!.artifactIds.circlet).toBe(idOffCircletEm)
    expect(resRainbow.builds[0]!.stats.eleMas).toBeGreaterThan(640)
  })

  test('W8: exports official bilingual formula_names.json and complete cond_catalog metadata', () => {
    const fnames = getFormulaNames()
    expect(Object.keys(fnames).length).toBeGreaterThanOrEqual(110)
    expect(getLocalizedFormulaName('Flins', 'burst_finalLunarDmg', 'chs')).toBe('最终段月感电伤害')
    expect(getLocalizedFormulaName('Flins', 'burst_thunderDmg', 'chs')).toBe('雷霆交响伤害')
    expect(getLocalizedFormulaName('Sucrose', 'skill', 'chs')).toBeTruthy()
    expect(getLocalizedFormulaName('Columbina', 'skill_lunarchargedDmg', 'chs')).toBeTruthy()
    expect(getLocalizedFormulaName('Ineffa', 'burst', 'en')).toBeTruthy()

    const catalog = getCondCatalog()
    expect(catalog.Ineffa?.a4AfterBurst?.label.chs).toContain('精通')
    expect(catalog.Ineffa?.c1AfterShield?.label.chs).toContain('月感电')
    expect(catalog.Columbina?.c2Lunarcrystallize?.teamBuff).toBe(true)
    expect(catalog.Columbina?.c2Lunarcrystallize?.minConstellation).toBe(2)
    expect(catalog.Columbina?.c6Lunarcrystallize?.teamBuff).toBe(true)
    expect(catalog.Columbina?.c6Lunarcrystallize?.minConstellation).toBe(6)
    expect(catalog.NocturnesCurtainCall?.passive?.affectsTeammateStats).toBe(true)
    expect(catalog.FracturedHalo?.afterSkillBurst?.affectsTeammateStats).toBe(true)
  })

  test('W10: uses exact getMainStatValue (186.5 EM for 5*+20), preserves diff metadata, and evaluates full damage sheet', () => {
    const root = makeTempDir()
    const registry = new DatabaseRegistry(root)
    const { db } = registry.openSlot('default')

    // 1. 3x 5*+20 EM main-stat artifacts must contribute 3 * 186.5 = 559.5 EM (not 3 * 187 = 561)
    const idSands = db.arts.new({
      setKey: 'ViridescentVenerer',
      slotKey: 'sands',
      level: 20,
      rarity: 5,
      mainStatKey: 'eleMas',
      location: 'Sucrose',
      lock: true,
      substats: [{ key: 'enerRech_', value: 11.0 }],
    })
    const idGoblet = db.arts.new({
      setKey: 'ViridescentVenerer',
      slotKey: 'goblet',
      level: 20,
      rarity: 5,
      mainStatKey: 'eleMas',
      location: 'Sucrose',
      lock: true,
      substats: [{ key: 'enerRech_', value: 11.0 }],
    })
    const idCirclet = db.arts.new({
      setKey: 'ViridescentVenerer',
      slotKey: 'circlet',
      level: 20,
      rarity: 5,
      mainStatKey: 'eleMas',
      location: 'Sucrose',
      lock: true,
      substats: [{ key: 'enerRech_', value: 11.0 }],
    })
    const arts = [idSands, idGoblet, idCirclet].map((id) => db.arts.get(id)!)
    const sucrose = {
      key: 'Sucrose' as const,
      level: 90,
      ascension: 6 as const,
      constellation: 6,
      talent: { auto: 6, skill: 9, burst: 9 },
    }
    const ttds = {
      key: 'ThrillingTalesOfDragonSlayers' as const,
      level: 90,
      ascension: 6 as const,
      refinement: 5 as const,
      location: 'Sucrose' as const,
      lock: false,
    }
    const emTarget = listCharacterFormulas('Sucrose').find((f) => f.id === 'stat:eleMas:final')!
    const snap = evaluateLiveTeamSnapshot({
      character: sucrose,
      weapon: ttds,
      artifacts: arts,
      targetTag: emTarget.tag,
    })
    expect(snap.stats.eleMas).toBeCloseTo(559.5, 4)

    // 2. state_changed diff preserves GOOD v3 totalRolls & substat initialValue
    const idPreserve = db.arts.new({
      setKey: 'EmblemOfSeveredFate',
      slotKey: 'flower',
      level: 20,
      rarity: 5,
      mainStatKey: 'hp',
      location: '',
      lock: false,
      totalRolls: 9,
      substats: [
        { key: 'critRate_', value: 10.5, initialValue: 3.5 },
        { key: 'critDMG_', value: 21.0, initialValue: 7.0 },
      ],
    })
    const diff = computeArtifactDiff(db.arts.values, [
      {
        setKey: 'EmblemOfSeveredFate',
        slotKey: 'flower',
        level: 20,
        rarity: 5,
        mainStatKey: 'hp',
        location: 'RaidenShogun',
        lock: true,
        substats: [
          { key: 'critRate_', value: 10.5 },
          { key: 'critDMG_', value: 21.0 },
        ],
      },
    ])
    const stateItem = diff.items.find((x) => x.existingId === idPreserve)
    expect(stateItem?.kind).toBe('state_changed')
    applyArtifactDiff(db, diff, { applyAdded: false, applyUpgraded: false, applyStateChanged: true })
    const updated = db.arts.get(idPreserve)!
    expect(updated.lock).toBe(true)
    expect(updated.location).toBe('RaidenShogun')
    expect(updated.totalRolls).toBe(9)
    expect(updated.substats[0]?.initialValue).toBe(3.5)

    // 3. evaluateFullDamageSheet returns complete formulas, reactions & received team buffs
    const flins = {
      key: 'Flins' as const,
      level: 90,
      ascension: 6 as const,
      constellation: 0,
      talent: { auto: 9, skill: 9, burst: 9 },
    }
    const flinsWep = {
      key: 'BloodsoakedRuins' as const,
      level: 90,
      ascension: 6 as const,
      refinement: 1 as const,
      location: 'Flins' as const,
      lock: true,
    }
    const finalLunar = listCharacterFormulas('Flins').find((f) => f.name === 'burst_finalLunarDmg')!
    const sheet = evaluateFullDamageSheet({
      character: flins,
      weapon: flinsWep,
      artifacts: [],
      targetTag: finalLunar.tag,
      teammates: [{ character: sucrose, weapon: ttds, artifacts: arts }],
      conditionals: [
        { src: '1', sheet: 'Sucrose', name: 'skillHit', value: 1 },
        { src: '1', sheet: 'moonsign', name: 'moonsignAfterSkillBurst', value: 1 },
      ],
    })
    expect(sheet.formulas.length).toBeGreaterThanOrEqual(15)
    expect(sheet.reactions.some((r) => r.key === 'lunarcharged')).toBe(true)
    expect(sheet.receivedTeamBuffs.some((b) => b.stat === 'eleMas' && b.delta > 100)).toBe(true)
    const targetEntry = sheet.formulas.find((f) => f.id === finalLunar.id)
    expect(targetEntry).toBeDefined()
    expect(targetEntry!.value).toBeCloseTo(sheet.targetValue, 1)
  })

  test('covers all 130 characters with enriched metadata, live snapshot, and full damage sheet', () => {
    const names = getGameNames()
    const defaultWeaponByType: Record<string, string> = {
      sword: 'FavoniusSword',
      claymore: 'FavoniusGreatsword',
      polearm: 'FavoniusLance',
      bow: 'FavoniusWarbow',
      catalyst: 'FavoniusCodex',
    }
    for (const missing of [
      'TravelerAnemo',
      'TravelerGeo',
      'TravelerElectro',
      'TravelerDendro',
      'TravelerHydro',
      'TravelerPyro',
      'TravelerCryo',
      'Somnia',
    ]) {
      expect(names.characters[missing]).toBeDefined()
    }

    expect(giLists.characters.length).toBeGreaterThanOrEqual(130)
    for (const charKey of giLists.characters) {
      const meta = names.characters[charKey]
      expect(meta, `Missing game_names entry for ${charKey}`).toBeDefined()
      const weaponKey = defaultWeaponByType[meta!.weaponType] ?? 'DullBlade'
      const formulas = listCharacterFormulas(charKey)
      expect(formulas.length, `No formulas for ${charKey}`).toBeGreaterThan(0)
      const target = formulas[0]!

      const charInput = {
        key: charKey,
        level: 90,
        ascension: 6 as const,
        constellation: 0,
        talent: { auto: 9, skill: 9, burst: 9 },
      }
      const weaponInput = {
        key: weaponKey as any,
        level: 90,
        ascension: 6 as const,
        refinement: 1 as const,
        location: charKeyToLocCharKey(charKey),
        lock: false,
      }

      const snap = evaluateLiveTeamSnapshot({
        character: charInput,
        weapon: weaponInput,
        artifacts: [],
        targetTag: target.tag,
        reaction: 'none',
      })
      expect(Number.isFinite(snap.targetValue), `Non-finite snap for ${charKey}`).toBe(true)

      const sheet = evaluateFullDamageSheet({
        character: charInput,
        weapon: weaponInput,
        artifacts: [],
        targetTag: target.tag,
        frames: [{ id: 'f1', tag: target.tag, multiplier: 1, reaction: 'none' }],
      })
      expect(Number.isFinite(sheet.targetValue), `Non-finite sheet for ${charKey}`).toBe(true)
      expect(sheet.formulas.length, `No sheet formulas for ${charKey}`).toBeGreaterThan(0)
    }
  })

  test('supports all 4 team infusers, non-overridable self-infusion priority, and dynamic reaction filtering', () => {
    const kaeya = {
      key: 'Kaeya' as const,
      level: 90,
      ascension: 6 as const,
      constellation: 0,
      talent: { auto: 9, skill: 9, burst: 9 },
    }
    const kaeyaWep = {
      key: 'DullBlade' as const,
      level: 90,
      ascension: 6 as const,
      refinement: 1 as const,
      location: 'Kaeya' as const,
      lock: false,
    }
    const kaeyaNa = listCharacterFormulas('Kaeya').find((f) => f.group === 'normal')!

    const makeMate = (key: any, constellation = 0, weaponKey: any = 'DullBlade') => ({
      character: { key, level: 90, ascension: 6 as const, constellation, talent: { auto: 6, skill: 9, burst: 9 } },
      weapon: { key: weaponKey, level: 90, ascension: 6 as const, refinement: 1 as const, location: key, lock: false },
    })

    // 1. Bennett C6 Pyro infusion
    const bennettSnap = evaluateLiveTeamSnapshot({
      character: kaeya,
      weapon: kaeyaWep,
      artifacts: [],
      targetTag: kaeyaNa.tag,
      teammates: [makeMate('Bennett', 6)],
      conditionals: [{ src: '1', sheet: 'Bennett', name: 'activeInArea', value: 'activeInArea' }],
    })
    expect(bennettSnap.activeInfusion).toBe('pyro')
    const bennettReacts = getAvailableReactionOptions({
      charElement: 'cryo',
      weaponType: 'sword',
      activeInfusion: bennettSnap.activeInfusion,
    }).map((r) => r.mode)
    expect(bennettReacts).toContain('vaporize')
    expect(bennettReacts).toContain('melt')

    // 2. Chongyun E Cryo infusion
    const chongSnap = evaluateLiveTeamSnapshot({
      character: { ...kaeya, key: 'Bennett' as const },
      weapon: { ...kaeyaWep, location: 'Bennett' as const },
      artifacts: [],
      targetTag: listCharacterFormulas('Bennett').find((f) => f.group === 'normal')!.tag,
      teammates: [makeMate('Chongyun', 0, 'FavoniusGreatsword')],
      conditionals: [{ src: '1', sheet: 'Chongyun', name: 'skill', value: 'activeInArea' }],
    })
    expect(chongSnap.activeInfusion).toBe('cryo')

    // 3. Candace Q Hydro infusion
    const candaceSnap = evaluateLiveTeamSnapshot({
      character: kaeya,
      weapon: kaeyaWep,
      artifacts: [],
      targetTag: kaeyaNa.tag,
      teammates: [makeMate('Candace', 0, 'FavoniusLance')],
      conditionals: [{ src: '1', sheet: 'Candace', name: 'afterBurst', value: 1 }],
    })
    expect(candaceSnap.activeInfusion).toBe('hydro')
    const candaceReacts = getAvailableReactionOptions({
      charElement: 'cryo',
      weaponType: 'sword',
      activeInfusion: candaceSnap.activeInfusion,
    }).map((r) => r.mode)
    expect(candaceReacts).toContain('vaporize')

    // 4. Somnia Electro infusion + catalog coverage
    const somniaTeamConds = getSheetLocalizedConditionals('Somnia', { teamBuffOnly: true }).map((c) => c.name)
    expect(somniaTeamConds).toContain('cycloneActive')
    expect(somniaTeamConds).toContain('multiplication')
    const somniaSnap = evaluateLiveTeamSnapshot({
      character: kaeya,
      weapon: kaeyaWep,
      artifacts: [],
      targetTag: kaeyaNa.tag,
      teammates: [makeMate('Somnia', 0, 'FavoniusCodex')],
      conditionals: [
        { src: '1', sheet: 'Somnia', name: 'cycloneActive', value: 1 },
        { src: '1', sheet: 'Somnia', name: 'multiplication', value: 1 },
      ],
    })
    expect(somniaSnap.activeInfusion).toBe('electro')
    const somniaReacts = getAvailableReactionOptions({
      charElement: 'cryo',
      weaponType: 'sword',
      activeInfusion: somniaSnap.activeInfusion,
    }).map((r) => r.mode)
    expect(somniaReacts).toContain('aggravate')

    // 5. Noelle Q non-overridable Geo infusion beats Bennett C6 Pyro
    const noelleSnap = evaluateLiveTeamSnapshot({
      character: {
        key: 'Noelle' as const,
        level: 90,
        ascension: 6 as const,
        constellation: 6,
        talent: { auto: 9, skill: 9, burst: 9 },
      },
      weapon: {
        key: 'FavoniusGreatsword' as const,
        level: 90,
        ascension: 6 as const,
        refinement: 1 as const,
        location: 'Noelle' as const,
        lock: false,
      },
      artifacts: [],
      targetTag: listCharacterFormulas('Noelle').find((f) => f.group === 'normal')!.tag,
      teammates: [makeMate('Bennett', 6)],
      conditionals: [
        { src: '0', sheet: 'Noelle', name: 'SweepingTime', value: 1 },
        { src: '1', sheet: 'Bennett', name: 'activeInArea', value: 'activeInArea' },
      ],
    })
    expect(noelleSnap.activeInfusion).toBe('geo')
  })

  test('repeated optimizeArtifactsSync with vaporize/none/vaporize remains consistent and Multi-Opt FullDamageSheet works', () => {
    const mualani = {
      key: 'Mualani' as const,
      level: 90,
      ascension: 6 as const,
      constellation: 0,
      talent: { auto: 6, skill: 10, burst: 9 },
    }
    const wep = {
      id: 'w_mualani',
      key: 'FavoniusCodex' as const,
      level: 90,
      ascension: 6 as const,
      refinement: 1 as const,
      location: 'Mualani' as const,
      lock: false,
    }
    const target =
      listCharacterFormulas('Mualani').find((f) => f.id === 'Mualani:burst:dmg') ??
      listCharacterFormulas('Mualani')[0]!

    const makeArt = (slot: ArtifactSlotKey, mainStatKey: any, idx: number): ICachedArtifact => ({
      id: `art_${slot}_${idx}`,
      setKey: 'ObsidianCodex',
      slotKey: slot,
      level: 20,
      rarity: 5,
      mainStatKey,
      mainStatVal: slot === 'flower' ? 4780 : slot === 'plume' ? 311 : 0.466,
      location: '',
      lock: false,
      substats: [
        { key: 'hp_', value: 10, initialValue: 5, rolls: [], efficiency: 0, accurateValue: 10 },
        { key: 'eleMas', value: 40, initialValue: 20, rolls: [], efficiency: 0, accurateValue: 40 },
        { key: 'critRate_', value: 7, initialValue: 3.5, rolls: [], efficiency: 0, accurateValue: 7 },
        { key: 'critDMG_', value: 14, initialValue: 7, rolls: [], efficiency: 0, accurateValue: 14 },
      ],
      unactivatedSubstats: [],
      totalRolls: 8,
    })
    const arts: ICachedArtifact[] = [
      makeArt('flower', 'hp', 1),
      makeArt('plume', 'atk', 1),
      makeArt('sands', 'hp_', 1),
      makeArt('goblet', 'hydro_dmg_', 1),
      makeArt('circlet', 'critDMG_', 1),
    ]

    const run1Vape = optimizeArtifactsSync({
      character: mualani,
      weapon: wep,
      allArtifacts: arts,
      targetTag: target.tag,
      reaction: 'vaporize',
      topN: 3,
    })
    const run2None = optimizeArtifactsSync({
      character: mualani,
      weapon: wep,
      allArtifacts: arts,
      targetTag: target.tag,
      reaction: 'none',
      topN: 3,
    })
    const run3Vape = optimizeArtifactsSync({
      character: mualani,
      weapon: wep,
      allArtifacts: arts,
      targetTag: target.tag,
      reaction: 'vaporize',
      topN: 3,
    })

    expect(run1Vape.builds.length).toBe(1)
    expect(run2None.builds.length).toBe(1)
    expect(run3Vape.builds.length).toBe(1)
    expect(run1Vape.builds[0]!.targetValue).toBeGreaterThan(run2None.builds[0]!.targetValue * 1.8)
    expect(run3Vape.builds[0]!.targetValue).toBeCloseTo(run1Vape.builds[0]!.targetValue, 4)

    const sheet = evaluateFullDamageSheet({
      character: mualani,
      weapon: wep,
      artifacts: arts,
      targetTag: target.tag,
      frames: [
        { id: 'f1', tag: target.tag, multiplier: 1, reaction: 'none' },
        { id: 'f2', tag: target.tag, multiplier: 1, reaction: 'vaporize' },
      ],
    })
    expect(sheet.frameBreakdown.length).toBe(2)
    expect(sheet.frameBreakdown[1]!.singleHit).toBeGreaterThan(sheet.frameBreakdown[0]!.singleHit * 1.8)
    expect(sheet.frameBreakdown[1]!.singleHit).toBeCloseTo(run1Vape.builds[0]!.targetValue, 1)
  })

  test('exports PeakPatrolSong/Xilonen/Rosaria/Hexerei teammate conditionals, applies Nicole C6 DEF ignore, and splits hydro_dmg_ vs all_dmg_', () => {
    const catalog = getCondCatalog()
    expect(catalog.PeakPatrolSong?.odeMaxed?.teamBuff).toBe(true)
    expect(catalog.PeakPatrolSong?.odeStacks?.affectsTeammateStats).toBe(true)
    expect(catalog.Xilonen?.nsBurst?.affectsTeammateStats).toBe(true)
    expect(catalog.Rosaria?.RosariaA1?.affectsTeammateStats).toBe(true)
    expect(catalog.Nicole?.lockHomework?.teamBuff).toBe(true)
    expect(catalog.Lohen?.lockHomework?.teamBuff).toBe(true)
    expect(catalog.Varka?.lockHomework?.teamBuff).toBe(true)

    const xilonenIncluded = getSheetLocalizedConditionals('Xilonen', {
      teamBuffOnly: true,
      includeTeammateStats: true,
    }).map((c) => c.name)
    expect(xilonenIncluded).toContain('nsBurst')

    const c1 = listCharacterFormulas('Mualani').find((f) => f.name === 'c1')!
    const makeChar = (key: any, level: number, constellation: number) => ({
      key,
      level,
      ascension: 6 as const,
      constellation,
      talent: { auto: 1, skill: 10, burst: 10 },
    })
    const makeWep = (key: any, loc: any, refinement = 5) => ({
      key,
      level: 90,
      ascension: 6 as const,
      refinement: refinement as any,
      location: loc,
      lock: false,
    })

    const teammates = [
      {
        character: makeChar('Nicole', 90, 6),
        weapon: makeWep('AngelosHeptades', 'Nicole', 5),
        statOverrides: { atk: 3000 },
      },
      {
        character: makeChar('Xilonen', 100, 6),
        weapon: makeWep('PeakPatrolSong', 'Xilonen', 5),
        set4: 'ScrollOfTheHeroOfCinderCity' as const,
        statOverrides: { def: 3200 },
      },
      {
        character: makeChar('Citlali', 90, 6),
        weapon: makeWep('StarcallersWatch', 'Citlali', 5),
        statOverrides: { eleMas: 1000 },
      },
    ]

    const baseConds = [
      { src: '0' as const, sheet: 'SurfsUp', name: 'stacks', value: 4 },
      { src: '0' as const, sheet: 'ObsidianCodex', name: '2NightsoulBlessing', value: 1 },
      { src: '1' as const, sheet: 'Nicole', name: 'skillGraceActive', value: 1 },
      { src: '1' as const, sheet: 'Nicole', name: 'a1GuidanceActive', value: 1 },
      { src: '1' as const, sheet: 'Nicole', name: 'c4Pathfinder', value: 1 },
      { src: '1' as const, sheet: 'AngelosHeptades', name: 'shield', value: 1 },
      { src: '2' as const, sheet: 'Xilonen', name: 'sourceActive', value: 1 },
      { src: '2' as const, sheet: 'Xilonen', name: 'c4Blooming', value: 1 },
      { src: '2' as const, sheet: 'PeakPatrolSong', name: 'odeStacks', value: 2 },
      { src: '2' as const, sheet: 'PeakPatrolSong', name: 'odeMaxed', value: 1 },
      { src: '2' as const, sheet: 'ScrollOfTheHeroOfCinderCity', name: 'react_hydro', value: 1 },
      { src: '2' as const, sheet: 'ScrollOfTheHeroOfCinderCity', name: 'nightsoul_hydro', value: 1 },
      { src: '3' as const, sheet: 'Citlali', name: 'a1NsFreezeMelt', value: 1 },
      { src: '3' as const, sheet: 'Citlali', name: 'c1BladeConsume', value: 1 },
      { src: '3' as const, sheet: 'Citlali', name: 'c2ShieldEleMas', value: 1 },
      { src: '3' as const, sheet: 'Citlali', name: 'c6NsConsumed', value: 40 },
      { src: '3' as const, sheet: 'StarcallersWatch', name: 'shield', value: 1 },
    ]

    const snapNoA4 = evaluateLiveTeamSnapshot({
      character: makeChar('Mualani', 100, 6),
      weapon: makeWep('SurfsUp', 'Mualani', 5),
      artifacts: [
        {
          id: 'obs1',
          setKey: 'ObsidianCodex',
          slotKey: 'flower',
          level: 20,
          rarity: 5,
          mainStatKey: 'hp',
          mainStatVal: 4780,
          location: 'Mualani',
          lock: false,
          substats: [],
          unactivatedSubstats: [],
          totalRolls: 0,
        },
        {
          id: 'obs2',
          setKey: 'ObsidianCodex',
          slotKey: 'plume',
          level: 20,
          rarity: 5,
          mainStatKey: 'atk',
          mainStatVal: 311,
          location: 'Mualani',
          lock: false,
          substats: [],
          unactivatedSubstats: [],
          totalRolls: 0,
        },
      ],
      targetTag: c1.tag,
      reaction: 'vaporize',
      teammates,
      conditionals: baseConds,
    })

    // Pure Hydro DMG% = 40% (Scroll) + 51.2% (PeakPatrolSong R5) + 60% (Citlali C6) = 151.2%
    expect(snapNoA4.stats.hydro_dmg_).toBeCloseTo(1.512, 3)
    // All DMG% = 15% (Obsidian 2pc) + 56% (Starcaller R5) + AngelosHeptades R5 (premod ATK scaling)
    expect(snapNoA4.stats.all_dmg_ ?? 0).toBeGreaterThan(1.2)
    expect(snapNoA4.stats.all_dmg_ ?? 0).toBeLessThanOrEqual(1.29)

    // Compare with a4NicoleGuidance ALSO ON: Nicole C6 40% DEF ignore must match (no 25% drop!)
    const snapWithA4 = evaluateLiveTeamSnapshot({
      character: makeChar('Mualani', 100, 6),
      weapon: makeWep('SurfsUp', 'Mualani', 5),
      artifacts: [
        {
          id: 'obs1',
          setKey: 'ObsidianCodex',
          slotKey: 'flower',
          level: 20,
          rarity: 5,
          mainStatKey: 'hp',
          mainStatVal: 4780,
          location: 'Mualani',
          lock: false,
          substats: [],
          unactivatedSubstats: [],
          totalRolls: 0,
        },
        {
          id: 'obs2',
          setKey: 'ObsidianCodex',
          slotKey: 'plume',
          level: 20,
          rarity: 5,
          mainStatKey: 'atk',
          mainStatVal: 311,
          location: 'Mualani',
          lock: false,
          substats: [],
          unactivatedSubstats: [],
          totalRolls: 0,
        },
      ],
      targetTag: c1.tag,
      reaction: 'vaporize',
      teammates,
      conditionals: [
        ...baseConds,
        { src: '1' as const, sheet: 'Nicole', name: 'a4NicoleGuidance', value: 1 },
      ],
    })
    // Both have 40% DEF ignore (> 1,000,000 DMG; without 40% DEF ignore it would be ~817k)
    expect(snapNoA4.targetValue).toBeGreaterThan(980000)
    expect(snapWithA4.targetValue).toBeGreaterThan(980000)
    expect(Math.abs(snapNoA4.targetValue - snapWithA4.targetValue) / snapWithA4.targetValue).toBeLessThan(0.02)
  })

  test('optimizeArtifactsSync applies rainbowFilter bucket pruning whenever setFilter4 is non-empty even if allowRainbow is true', () => {
    const formulas = listCharacterFormulas('Mualani')
    const c1 = formulas.find((f) => f.name.toLowerCase().includes('firstsharky')) ?? formulas[0]!
    const mualani: ICharacter = {
      key: 'Mualani',
      level: 90,
      ascension: 6,
      constellation: 0,
      talent: { auto: 1, skill: 10, burst: 10 },
    }
    const weapon: ICachedWeapon = {
      id: 'wep_surfs_up',
      key: 'SurfsUp',
      level: 90,
      ascension: 6,
      refinement: 1,
      location: 'Mualani',
      lock: false,
    }

    const slotMains: Record<ArtifactSlotKey, MainStatKey> = {
      flower: 'hp',
      plume: 'atk',
      sands: 'hp_',
      goblet: 'hydro_dmg_',
      circlet: 'critDMG_',
    }

    const pool: ICachedArtifact[] = []
    for (const slot of allArtifactSlotKeys) {
      for (let i = 0; i < 2; i++) {
        pool.push({
          id: `obs_${slot}_${i}`,
          setKey: 'ObsidianCodex',
          slotKey: slot,
          level: 20,
          rarity: 5,
          mainStatKey: slotMains[slot],
          mainStatVal: getMainStatValue(slotMains[slot], 5, 20),
          location: i === 0 ? 'Mualani' : '',
          lock: false,
          substats: [
            { key: 'critDMG_', value: 14 + i * 7, accurateValue: 14 + i * 7, rolls: [], efficiency: 0 },
            { key: 'hp_', value: 5 + i * 5, accurateValue: 5 + i * 5, rolls: [], efficiency: 0 },
          ],
          unactivatedSubstats: [],
          totalRolls: 0,
        })
      }
      for (let i = 0; i < 3; i++) {
        const slotBonus = slot === 'sands' ? 6 : 0
        pool.push({
          id: `off_${slot}_${i}`,
          setKey: i % 2 === 0 ? 'CrimsonWitchOfFlames' : 'EmblemOfSeveredFate',
          slotKey: slot,
          level: 20,
          rarity: 5,
          mainStatKey: slotMains[slot],
          mainStatVal: getMainStatValue(slotMains[slot], 5, 20),
          location: '',
          lock: false,
          substats: [
            { key: 'critDMG_', value: 21 + i * 3 + slotBonus, accurateValue: 21 + i * 3 + slotBonus, rolls: [], efficiency: 0 },
          ],
          unactivatedSubstats: [],
          totalRolls: 0,
        })
      }
    }

    const baseReq = {
      character: mualani,
      weapon,
      allArtifacts: pool,
      targetTag: c1.tag,
      reaction: 'vaporize' as const,
      setFilter4: ['ObsidianCodex'] as ArtifactSetKey[],
      topN: 5,
    }

    const resAllowTrue = optimizeArtifactsSync({ ...baseReq, allowRainbow: true })
    const resAllowFalse = optimizeArtifactsSync({ ...baseReq, allowRainbow: false })

    expect(resAllowTrue.builds.length).toBeGreaterThan(0)
    expect(resAllowFalse.builds.length).toBeGreaterThan(0)
    expect(resAllowTrue.builds[0]!.targetValue).toBeCloseTo(resAllowFalse.builds[0]!.targetValue, 6)
    expect(resAllowTrue.builds[0]!.artifactIds).toEqual(resAllowFalse.builds[0]!.artifactIds)
    // Naive 5-per-slot Cartesian product is 5^5 = 3125; rainbowFilter prunes to 4+1 buckets (< 3125)
    expect(resAllowTrue.progress.total).toBe(resAllowFalse.progress.total)
    expect(resAllowTrue.progress.total).toBeLessThan(5 ** 5)

    // Missing 4pc set exits immediately with 0 builds and 0 total
    const resMissing = optimizeArtifactsSync({
      ...baseReq,
      setFilter4: ['GladiatorsFinale'],
      allowRainbow: true,
    })
    expect(resMissing.builds).toEqual([])
    expect(resMissing.progress.total).toBe(0)

    // Multi-shard plan split across chunks matches single-threaded optimizeArtifactsSync identically
    const plan = prepareOptimizeShardPlan({ ...baseReq, allowRainbow: false })
    expect(plan.emptyResponse).toBeUndefined()
    expect(plan.works.length).toBeGreaterThanOrEqual(2)
    const half = Math.ceil(plan.works.length / 2)
    const c1Out = runOptimizeWorksChunk({
      nodes: plan.pruned.nodes,
      minimum: plan.pruned.minimum,
      candidates: plan.pruned.candidates,
      works: plan.works.slice(0, half),
      topN: plan.topN,
    })
    const c2Out = runOptimizeWorksChunk({
      nodes: plan.pruned.nodes,
      minimum: plan.pruned.minimum,
      candidates: plan.pruned.candidates,
      works: plan.works.slice(half),
      topN: plan.topN,
    })
    const mergedRes = finalizeOptimizeBuilds(
      { ...baseReq, allowRainbow: false },
      plan,
      [...c1Out.builds, ...c2Out.builds],
      {
        computed: c1Out.computed + c2Out.computed,
        failed: c1Out.failed + c2Out.failed,
        skipped: plan.initialSkipped + c1Out.skipped + c2Out.skipped,
        remaining: 0,
        total: plan.totalUnpruned,
      },
      false
    )
    expect(mergedRes.builds[0]!.targetValue).toBeCloseTo(resAllowFalse.builds[0]!.targetValue, 6)
    expect(mergedRes.builds[0]!.artifactIds).toEqual(resAllowFalse.builds[0]!.artifactIds)
  })

  test('evaluateLiveTeamSnapshot exposes effectiveTalents (C3/C5 + Tartaglia/Skirk/Lohen) and expanded CustomBonusBuffs', () => {
    const huTaoFormulas = listCharacterFormulas('HuTao')
    const n1 = huTaoFormulas.find((f) => f.name === 'normal_0')!
    const snap = evaluateLiveTeamSnapshot({
      character: {
        key: 'HuTao',
        level: 90,
        ascension: 6,
        constellation: 5,
        talent: { auto: 10, skill: 10, burst: 10 },
      },
      weapon: {
        key: 'StaffOfHoma',
        level: 90,
        ascension: 6,
        refinement: 1,
        location: 'HuTao',
        lock: false,
      },
      artifacts: [],
      targetTag: n1.tag,
      teammates: [
        {
          character: {
            key: 'Tartaglia',
            level: 90,
            ascension: 6,
            constellation: 0,
            talent: { auto: 6, skill: 6, burst: 6 },
          },
          weapon: {
            key: 'PolarStar',
            level: 90,
            ascension: 6,
            refinement: 1,
            location: 'Tartaglia',
            lock: false,
          },
        },
      ],
    })
    // HuTao C3 (+3 E), C5 (+3 Q), Tartaglia teammate (+1 A)
    expect(snap.effectiveTalents).toEqual({ auto: 11, skill: 13, burst: 13 })

    // Expanded CustomBonusBuffs (vaporize_dmg_, normal_dmg_, enemyDefIgn_) increase DMG
    const snapBuffed = evaluateLiveTeamSnapshot({
      character: {
        key: 'HuTao',
        level: 90,
        ascension: 6,
        constellation: 0,
        talent: { auto: 10, skill: 10, burst: 10 },
      },
      weapon: {
        key: 'StaffOfHoma',
        level: 90,
        ascension: 6,
        refinement: 1,
        location: 'HuTao',
        lock: false,
      },
      artifacts: [],
      targetTag: n1.tag,
      reaction: 'vaporize',
      customBuffs: {
        normal_dmg_: 25,
        vaporize_dmg_: 15,
        enemyDefIgn_: 20,
      },
    })
    const snapBase = evaluateLiveTeamSnapshot({
      character: {
        key: 'HuTao',
        level: 90,
        ascension: 6,
        constellation: 0,
        talent: { auto: 10, skill: 10, burst: 10 },
      },
      weapon: {
        key: 'StaffOfHoma',
        level: 90,
        ascension: 6,
        refinement: 1,
        location: 'HuTao',
        lock: false,
      },
      artifacts: [],
      targetTag: n1.tag,
      reaction: 'vaporize',
    })
    expect(snapBuffed.targetValue).toBeGreaterThan(snapBase.targetValue * 1.2)
  })

  test('shared addOnce weapons (Elegy/FreedomSworn/Sapwood/ForestRegalia), Vodyanitsa C6 elevation, teammate effectiveTalents, substatPriority, and CondCatalog labels', () => {
    const vesnaFormulas = listCharacterFormulas('Vesna')
    const spiritSwirl = vesnaFormulas.find((f) => f.name === 'burst_spiritStellarswirlDmg')!
    expect(spiritSwirl).toBeDefined()

    const vesnaChar: ICharacter = {
      key: 'Vesna',
      level: 100,
      ascension: 6,
      constellation: 6,
      talent: { auto: 9, skill: 10, burst: 10 },
    }
    const vesnaWep: ICachedWeapon = {
      id: 'w_vesna',
      key: 'MistsplitterReforged',
      level: 90,
      ascension: 6,
      refinement: 5,
      location: 'Vesna',
      lock: false,
    }
    const faruzanMate = {
      character: { key: 'Faruzan' as const, level: 90, ascension: 6 as const, constellation: 6, talent: { auto: 1, skill: 10, burst: 10 } },
      weapon: { key: 'ElegyForTheEnd' as const, level: 90, ascension: 6 as const, refinement: 5 as const, location: 'Faruzan' as const, lock: false },
    }
    const vodyanitsaMate = {
      character: { key: 'Vodyanitsa' as const, level: 100, ascension: 6 as const, constellation: 6, talent: { auto: 1, skill: 10, burst: 10 } },
      weapon: { key: 'FavoniusCodex' as const, level: 90, ascension: 6 as const, refinement: 5 as const, location: 'Vodyanitsa' as const, lock: false },
    }

    // 1. ElegyForTheEnd R5 grants BOTH +200 EM AND +40% ATK
    const baseSnap = evaluateLiveTeamSnapshot({
      character: vesnaChar,
      weapon: vesnaWep,
      artifacts: [],
      targetTag: spiritSwirl.tag,
      teammates: [faruzanMate, vodyanitsaMate],
      conditionals: [
        { src: '0', sheet: 'Vesna', name: 'a0StellarRadiance', value: 'ss' },
      ],
    })
    const elegySnap = evaluateLiveTeamSnapshot({
      character: vesnaChar,
      weapon: vesnaWep,
      artifacts: [],
      targetTag: spiritSwirl.tag,
      teammates: [faruzanMate, vodyanitsaMate],
      conditionals: [
        { src: '0', sheet: 'Vesna', name: 'a0StellarRadiance', value: 'ss' },
        { src: '1', sheet: 'ElegyForTheEnd', name: 'ThePartingRefrain', value: 1 },
      ],
      probeConditionals: [
        { key: '1:ElegyForTheEnd:ThePartingRefrain', src: '1', sheet: 'ElegyForTheEnd', name: 'ThePartingRefrain', previewValue: 1 },
      ],
      includeSubstatPriority: true,
    })

    expect(elegySnap.stats.eleMas - baseSnap.stats.eleMas).toBeCloseTo(200, 1)
    // Elegy R5 +40% ATK on Vesna's Base ATK
    const deltaAtk = elegySnap.stats.atk - baseSnap.stats.atk
    expect(deltaAtk).toBeGreaterThan(350)
    // Buff impact probe surfaces both ATK% (40%) and EM (200)
    const elegyProbe = elegySnap.buffImpacts['1:ElegyForTheEnd:ThePartingRefrain']
    expect(elegyProbe?.statDeltas.some((d) => d.stat === 'atk_' && Math.abs(d.delta - 0.4) < 0.01)).toBe(true)
    expect(elegyProbe?.statDeltas.some((d) => d.stat === 'eleMas' && d.delta > 190)).toBe(true)

    // Non-stacking check: adding FreedomSworn R1 alongside Elegy R5 does NOT add another +20% ATK
    const kazuhaMate = {
      character: { key: 'KaedeharaKazuha' as const, level: 90, ascension: 6 as const, constellation: 0, talent: { auto: 1, skill: 10, burst: 10 } },
      weapon: { key: 'FreedomSworn' as const, level: 90, ascension: 6 as const, refinement: 1 as const, location: 'KaedeharaKazuha' as const, lock: false },
    }
    const elegyWithKazuhaSnap = evaluateLiveTeamSnapshot({
      character: vesnaChar,
      weapon: vesnaWep,
      artifacts: [],
      targetTag: spiritSwirl.tag,
      teammates: [faruzanMate, kazuhaMate],
      conditionals: [
        { src: '0', sheet: 'Vesna', name: 'a0StellarRadiance', value: 'ss' },
        { src: '1', sheet: 'ElegyForTheEnd', name: 'ThePartingRefrain', value: 1 },
      ],
    })
    const stackedSnap = evaluateLiveTeamSnapshot({
      character: vesnaChar,
      weapon: vesnaWep,
      artifacts: [],
      targetTag: spiritSwirl.tag,
      teammates: [faruzanMate, kazuhaMate],
      conditionals: [
        { src: '0', sheet: 'Vesna', name: 'a0StellarRadiance', value: 'ss' },
        { src: '1', sheet: 'ElegyForTheEnd', name: 'ThePartingRefrain', value: 1 },
        { src: '2', sheet: 'FreedomSworn', name: 'MillennialMovement', value: 1 },
      ],
    })
    expect(stackedSnap.stats.atk).toBeCloseTo(elegyWithKazuhaSnap.stats.atk, 1)

    // 2. Teammate effectiveTalents reflects C3/C5 +3
    expect(elegySnap.teammateStats[0]?.effectiveTalents).toEqual({ auto: 1, skill: 13, burst: 13 })
    expect(elegySnap.teammateStats[1]?.effectiveTalents).toEqual({ auto: 1, skill: 13, burst: 13 })

    // 3. SubstatPriority returns all 10 substats sorted descending
    expect(elegySnap.substatPriority).toHaveLength(10)
    expect(elegySnap.substatPriority![0]!.targetDeltaPct).toBeGreaterThan(0)
    for (let i = 1; i < elegySnap.substatPriority!.length; i++) {
      expect(elegySnap.substatPriority![i - 1]!.targetDeltaPct).toBeGreaterThanOrEqual(
        elegySnap.substatPriority![i]!.targetDeltaPct
      )
    }

    // 4. Vodyanitsa C6 stellarswirl_specialDmg_ (+20% independent elevation) multiplies cleanly
    const songSnap = evaluateLiveTeamSnapshot({
      character: vesnaChar,
      weapon: vesnaWep,
      artifacts: [],
      targetTag: spiritSwirl.tag,
      teammates: [faruzanMate, vodyanitsaMate],
      conditionals: [
        { src: '0', sheet: 'Vesna', name: 'a0StellarRadiance', value: 'ss' },
        { src: '2', sheet: 'Vodyanitsa', name: 'skillSong', value: 1 },
      ],
    })
    // Vesna C6 has +20% specialDmg_ (1.2x); Vodyanitsa C6 adds +25% -> 1.45x -> ratio = 1.45 / 1.2
    expect(songSnap.targetValue / baseSnap.targetValue).toBeCloseTo(1.45 / 1.2, 4)

    // 5. CustomBonusBuffs stellarSwirl_baseDmg_ and stellarSwirl_specialDmg_ multiply independently
    const customSpecSnap = evaluateLiveTeamSnapshot({
      character: vesnaChar,
      weapon: vesnaWep,
      artifacts: [],
      targetTag: spiritSwirl.tag,
      teammates: [faruzanMate, vodyanitsaMate],
      conditionals: [
        { src: '0', sheet: 'Vesna', name: 'a0StellarRadiance', value: 'ss' },
      ],
      customBuffs: { stellarSwirl_specialDmg_: 30 },
    })
    // Vesna C6 (1.2x) + 30% custom = 1.5x -> ratio = 1.5 / 1.2 = 1.25
    expect(customSpecSnap.targetValue / baseSnap.targetValue).toBeCloseTo(1.5 / 1.2, 4)

    // 6. SapwoodBlade & ForestRegalia R5 grant +120 EM to active character '0' (non-stacking)
    const sapwoodBase = evaluateLiveTeamSnapshot({
      character: vesnaChar,
      weapon: vesnaWep,
      artifacts: [],
      targetTag: spiritSwirl.tag,
      teammates: [
        {
          character: { key: 'Bennett' as const, level: 90, ascension: 6 as const, constellation: 6, talent: { auto: 1, skill: 10, burst: 10 } },
          weapon: { key: 'SapwoodBlade' as const, level: 90, ascension: 6 as const, refinement: 5 as const, location: 'Bennett' as const, lock: false },
        },
        {
          character: { key: 'Beidou' as const, level: 90, ascension: 6 as const, constellation: 6, talent: { auto: 1, skill: 10, burst: 10 } },
          weapon: { key: 'ForestRegalia' as const, level: 90, ascension: 6 as const, refinement: 5 as const, location: 'Beidou' as const, lock: false },
        },
      ],
    })
    const sapwoodOn = evaluateLiveTeamSnapshot({
      character: vesnaChar,
      weapon: vesnaWep,
      artifacts: [],
      targetTag: spiritSwirl.tag,
      teammates: [
        {
          character: { key: 'Bennett' as const, level: 90, ascension: 6 as const, constellation: 6, talent: { auto: 1, skill: 10, burst: 10 } },
          weapon: { key: 'SapwoodBlade' as const, level: 90, ascension: 6 as const, refinement: 5 as const, location: 'Bennett' as const, lock: false },
        },
        {
          character: { key: 'Beidou' as const, level: 90, ascension: 6 as const, constellation: 6, talent: { auto: 1, skill: 10, burst: 10 } },
          weapon: { key: 'ForestRegalia' as const, level: 90, ascension: 6 as const, refinement: 5 as const, location: 'Beidou' as const, lock: false },
        },
      ],
      conditionals: [{ src: '1', sheet: 'SapwoodBlade', name: 'passive', value: 1 }],
    })
    const regaliaOn = evaluateLiveTeamSnapshot({
      character: vesnaChar,
      weapon: vesnaWep,
      artifacts: [],
      targetTag: spiritSwirl.tag,
      teammates: [
        {
          character: { key: 'Bennett' as const, level: 90, ascension: 6 as const, constellation: 6, talent: { auto: 1, skill: 10, burst: 10 } },
          weapon: { key: 'SapwoodBlade' as const, level: 90, ascension: 6 as const, refinement: 5 as const, location: 'Bennett' as const, lock: false },
        },
        {
          character: { key: 'Beidou' as const, level: 90, ascension: 6 as const, constellation: 6, talent: { auto: 1, skill: 10, burst: 10 } },
          weapon: { key: 'ForestRegalia' as const, level: 90, ascension: 6 as const, refinement: 5 as const, location: 'Beidou' as const, lock: false },
        },
      ],
      conditionals: [{ src: '2', sheet: 'ForestRegalia', name: 'passive', value: 1 }],
    })
    expect(sapwoodOn.stats.eleMas - sapwoodBase.stats.eleMas).toBeCloseTo(120, 1)
    expect(regaliaOn.stats.eleMas - sapwoodBase.stats.eleMas).toBeCloseTo(120, 1)

    // 7. CondCatalog localizes Odette sc/ss options cleanly
    const cat = getCondCatalog()
    expect(cat.Odette?.a0StellarRadiance?.optionLabels?.sc?.chs).toContain('星超导')
    expect(cat.Odette?.a0StellarRadiance?.optionLabels?.ss?.chs).toContain('星扩散')
  })

  test('v0.2.3: Geo & Dendro resonances, Zibai Geo goblet invariance, customConstraints, fun CV, Buff pct/flat split, Chiori formula names', () => {
    // 1. Geo Resonance: +15% DMG (not 20%) and -20% Geo RES shred
    const chioriFormulas = listCharacterFormulas('Chiori')
    const sweep = chioriFormulas.find((f) => f.name === 'sweepDmg')!
    expect(sweep).toBeDefined()
    expect(getLocalizedFormulaName('Chiori', 'turretDmg', 'chs')).toBe('袖伤害')
    expect(getLocalizedFormulaName('Chiori', 'sweepDmg', 'chs')).toBe('上挑攻击伤害')

    const chioriChar: ICharacter = { key: 'Chiori', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 10, burst: 10 } }
    const chioriWep: ICachedWeapon = { id: 'w_chiori', key: 'UrakuMisugiri', level: 90, ascension: 6, refinement: 1, location: 'Chiori', lock: false }
    const xilonenMate = {
      character: { key: 'Xilonen' as const, level: 90, ascension: 6 as const, constellation: 0, talent: { auto: 1, skill: 10, burst: 10 } },
      weapon: { key: 'FavoniusSword' as const, level: 90, ascension: 6 as const, refinement: 1 as const, location: 'Xilonen' as const, lock: false },
    }
    const geoFillers = [
      {
        character: { key: 'Barbara' as const, level: 90, ascension: 6 as const, constellation: 0, talent: { auto: 1, skill: 1, burst: 1 } },
        weapon: { key: 'ThrillingTalesOfDragonSlayers' as const, level: 90, ascension: 6 as const, refinement: 1 as const, location: 'Barbara' as const, lock: false },
      },
      {
        character: { key: 'Lisa' as const, level: 90, ascension: 6 as const, constellation: 0, talent: { auto: 1, skill: 1, burst: 1 } },
        weapon: { key: 'FavoniusCodex' as const, level: 90, ascension: 6 as const, refinement: 1 as const, location: 'Lisa' as const, lock: false },
      },
    ]
    const geoNoShield = evaluateLiveTeamSnapshot({
      character: chioriChar,
      weapon: chioriWep,
      artifacts: [],
      targetTag: sweep.tag,
      teammates: [xilonenMate, ...geoFillers],
      conditionals: [],
    })
    const geoWithShield = evaluateLiveTeamSnapshot({
      character: chioriChar,
      weapon: chioriWep,
      artifacts: [],
      targetTag: sweep.tag,
      teammates: [xilonenMate, ...geoFillers],
      conditionals: [{ src: 'all', sheet: 'static', name: 'hasShield', value: 1 }],
    })
    expect((geoWithShield.stats.all_dmg_ ?? 0) - (geoNoShield.stats.all_dmg_ ?? 0)).toBeCloseTo(0.15, 4)
    // Enemy base RES 10% -> -10% after Geo resonance (-20% shred): postRes ratio = (1 - (-0.10/2)) / (1 - 0.10) = 1.05 / 0.90
    // Combined with +15% DMG (and Uraku +24% skill DMG -> 1.24 -> 1.39):
    const expectedRatio = ((1 + 0.24 + 0.15) / (1 + 0.24)) * (1.05 / 0.9)
    expect(geoWithShield.targetValue / geoNoShield.targetValue).toBeCloseTo(expectedRatio, 3)

    // 2. Dendro Resonance: unconditional +50 EM
    const nahidaChar: ICharacter = { key: 'Nahida', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 10, burst: 10 } }
    const nahidaWep: ICachedWeapon = { id: 'w_nahida', key: 'SacrificialFragments', level: 90, ascension: 6, refinement: 1, location: 'Nahida', lock: false }
    const laumaMate = {
      character: { key: 'Lauma' as const, level: 90, ascension: 6 as const, constellation: 0, talent: { auto: 1, skill: 10, burst: 10 } },
      weapon: { key: 'SacrificialFragments' as const, level: 90, ascension: 6 as const, refinement: 1 as const, location: 'Lauma' as const, lock: false },
    }
    const soloNahida = evaluateLiveTeamSnapshot({
      character: nahidaChar,
      weapon: nahidaWep,
      artifacts: [],
      targetTag: listCharacterFormulas('Nahida').find((f) => f.category === 'character')!.tag,
    })
    const dendroFillers = [
      {
        character: { key: 'Barbara' as const, level: 90, ascension: 6 as const, constellation: 0, talent: { auto: 1, skill: 1, burst: 1 } },
        weapon: { key: 'ThrillingTalesOfDragonSlayers' as const, level: 90, ascension: 6 as const, refinement: 1 as const, location: 'Barbara' as const, lock: false },
      },
      {
        character: { key: 'Lisa' as const, level: 90, ascension: 6 as const, constellation: 0, talent: { auto: 1, skill: 1, burst: 1 } },
        weapon: { key: 'FavoniusCodex' as const, level: 90, ascension: 6 as const, refinement: 1 as const, location: 'Lisa' as const, lock: false },
      },
    ]
    const dendroResoNahida = evaluateLiveTeamSnapshot({
      character: nahidaChar,
      weapon: nahidaWep,
      artifacts: [],
      targetTag: listCharacterFormulas('Nahida').find((f) => f.category === 'character')!.tag,
      teammates: [laumaMate, ...dendroFillers],
    })
    expect(dendroResoNahida.stats.eleMas - soloNahida.stats.eleMas).toBeCloseTo(50, 1)

    // 3. Zibai skill_stride2Dmg strictly ignores Geo DMG% goblet
    const zibaiChar: ICharacter = { key: 'Zibai', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 10, burst: 10 } }
    const zibaiWep: ICachedWeapon = { id: 'w_zibai', key: 'UrakuMisugiri', level: 90, ascension: 6, refinement: 1, location: 'Zibai', lock: false }
    const stride2 = listCharacterFormulas('Zibai').find((f) => f.name === 'skill_stride2Dmg')!
    const mkArt = (id: string, slotKey: ArtifactSlotKey, mainStatKey: MainStatKey, cr = 10, cd = 20): ICachedArtifact => ({
      id,
      setKey: 'HuskOfOpulentDreams',
      slotKey,
      level: 20,
      rarity: 5,
      mainStatKey,
      mainStatVal: 0,
      location: '',
      lock: false,
      unactivatedSubstats: [],
      substats: [
        { key: 'critRate_', value: cr, rolls: [], efficiency: 0, accurateValue: cr },
        { key: 'critDMG_', value: cd, rolls: [], efficiency: 0, accurateValue: cd },
        { key: 'def_', value: 10, rolls: [], efficiency: 0, accurateValue: 10 },
        { key: 'eleMas', value: 20, rolls: [], efficiency: 0, accurateValue: 20 },
      ],
    })
    const zibaiGeoGob = evaluateLiveTeamSnapshot({
      character: zibaiChar,
      weapon: zibaiWep,
      artifacts: [mkArt('z1', 'goblet', 'geo_dmg_')],
      targetTag: stride2.tag,
    })
    const zibaiHpGob = evaluateLiveTeamSnapshot({
      character: zibaiChar,
      weapon: zibaiWep,
      artifacts: [mkArt('z2', 'goblet', 'hp_')],
      targetTag: stride2.tag,
    })
    expect(zibaiGeoGob.targetValue).toBeCloseTo(zibaiHpGob.targetValue, 2)

    // 4. customConstraints + Fun CV target
    const pool: ICachedArtifact[] = [
      mkArt('f1', 'flower', 'hp', 10, 20),
      mkArt('p1', 'plume', 'atk', 10, 20),
      mkArt('s1', 'sands', 'def_', 10, 20),
      mkArt('g_def', 'goblet', 'def_', 3, 10),
      mkArt('g_hp', 'goblet', 'hp_', 15, 30),
      mkArt('c1', 'circlet', 'critRate_', 0, 20),
    ]
    const cvTarget = listCharacterFormulas('Zibai').find((f) => f.id === 'fun:cv_total:val')!
    const crTarget = listCharacterFormulas('Zibai').find((f) => f.category === 'stat' && f.name === 'critRate_')!
    const cvRes = optimizeArtifactsSync({
      character: zibaiChar,
      weapon: zibaiWep,
      allArtifacts: pool,
      targetTag: cvTarget.tag,
      allowRainbow: true,
    })
    expect(cvRes.builds[0]?.artifactIds.goblet).toBe('g_hp')
    // Constrain stride2 >= 5000 while maximizing CR -> must pick high-DEF or high-CR build satisfying floor
    const constrainedRes = optimizeArtifactsSync({
      character: zibaiChar,
      weapon: zibaiWep,
      allArtifacts: pool,
      targetTag: crTarget.tag,
      allowRainbow: true,
      customConstraints: [
        { id: 'c_min_stride2', tag: stride2.tag, value: zibaiGeoGob.targetValue * 0.5, isMax: false },
      ],
    })
    expect(constrainedRes.builds.length).toBeGreaterThan(0)

    // 5. Buff pct vs flat conversion split
    const elegySnap = evaluateLiveTeamSnapshot({
      character: chioriChar,
      weapon: chioriWep,
      artifacts: [],
      targetTag: sweep.tag,
      teammates: [
        {
          character: { key: 'Faruzan', level: 90, ascension: 6, constellation: 0, talent: { auto: 1, skill: 9, burst: 9 } },
          weapon: { key: 'ElegyForTheEnd', level: 90, ascension: 6, refinement: 5, location: 'Faruzan', lock: false },
        },
      ],
      conditionals: [{ src: '1', sheet: 'ElegyForTheEnd', name: 'ThePartingRefrain', value: 1 }],
      probeConditionals: [{ key: '1:ElegyForTheEnd:ThePartingRefrain', src: '1', sheet: 'ElegyForTheEnd', name: 'ThePartingRefrain', previewValue: 1 }],
    })
    const elegyDeltas = elegySnap.buffImpacts['1:ElegyForTheEnd:ThePartingRefrain']?.statDeltas ?? []
    expect(elegyDeltas.some((d) => d.stat === 'atk_' && Math.abs(d.delta - 0.4) < 0.01)).toBe(true)
    expect(elegyDeltas.some((d) => d.stat === 'atk')).toBe(false)
  })

  test('v0.2.4: external beta/pack.cjs loads Danica, Anastasya, 3 weapons, 2 artifact sets, and cleans up cleanly', () => {
    const betaPackPath = path.resolve(__dirname, '../../../../beta/pack.cjs')
    expect(fs.existsSync(betaPackPath)).toBe(true)
    const req = createRequire(import.meta.url)
    const mod = req(betaPackPath)
    const plugin = mod?.default?.default ?? mod?.default ?? mod
    registerBetaPack(plugin)

    try {
      const names = getGameNames()
      expect(names.characters['Danica']?.chs).toBe('达妮卡')
      expect(names.characters['Anastasya']?.chs).toBe('安娜丝塔夏')
      expect(names.weapons['TorrentsOfSpring']?.chs).toBe('春潮')
      expect(names.weapons['Silverdawn']?.chs).toBe('银昼')
      expect(names.weapons['BlazingLionfang']?.chs).toBe('炎烈狮牙')
      expect(names.artifactSets['EpochalAdvent']?.chs).toBe('肇史之遗')
      expect(names.artifactSets['EmpyreanSojourn']?.chs).toBe('遥天奉翠华引')

      // 1. Danica + TorrentsOfSpring: Sweeper Q DMG% + C1 x2.2 + C2 Hymn feather
      const danicaChar: ICharacter = {
        key: 'Danica' as CharacterKey,
        level: 90,
        ascension: 6,
        constellation: 2,
        talent: { auto: 9, skill: 10, burst: 10 },
      }
      const torrentsWep: IWeapon = {
        key: 'TorrentsOfSpring' as WeaponKey,
        level: 90,
        ascension: 6,
        refinement: 1,
        location: 'Danica' as IWeapon['location'],
        lock: false,
      }
      const sweepFormula = listCharacterFormulas('Danica' as CharacterKey).find(
        (f) => f.name === 'skill_sweepStellarDmg'
      )!
      expect(sweepFormula).toBeDefined()

      const danicaBase = evaluateLiveTeamSnapshot({
        character: danicaChar,
        weapon: torrentsWep,
        artifacts: [],
        targetTag: sweepFormula.tag,
        conditionals: [
          { src: '0', sheet: 'Danica', name: 'form', value: 'sweeper' },
          { src: '0', sheet: 'Danica', name: 'qEnhanced', value: 1 },
        ],
      })
      const danicaHymn = evaluateLiveTeamSnapshot({
        character: danicaChar,
        weapon: torrentsWep,
        artifacts: [],
        targetTag: sweepFormula.tag,
        conditionals: [
          { src: '0', sheet: 'Danica', name: 'form', value: 'sweeper' },
          { src: '0', sheet: 'Danica', name: 'qEnhanced', value: 1 },
          { src: '0', sheet: 'Danica', name: 'c2Hymn', value: 1 },
        ],
      })
      expect(danicaHymn.targetValue).toBeGreaterThan(danicaBase.targetValue * 1.5)

      // 2. Anastasya + Silverdawn: A4 Stellar-Swirl x1.1 & C2 Glory x1.3
      const anaChar: ICharacter = {
        key: 'Anastasya' as CharacterKey,
        level: 90,
        ascension: 6,
        constellation: 2,
        talent: { auto: 9, skill: 10, burst: 10 },
      }
      const silverWep: IWeapon = {
        key: 'Silverdawn' as WeaponKey,
        level: 90,
        ascension: 6,
        refinement: 1,
        location: 'Anastasya' as IWeapon['location'],
        lock: false,
      }
      const lanceSs = listCharacterFormulas('Anastasya' as CharacterKey).find(
        (f) => f.name === 'skill_lance1SsDmg'
      )!
      const anaNoGlory = evaluateLiveTeamSnapshot({
        character: anaChar,
        weapon: silverWep,
        artifacts: [],
        targetTag: lanceSs.tag,
        conditionals: [{ src: '0', sheet: 'Anastasya', name: 'blessing', value: 'none' }],
      })
      const anaGlory = evaluateLiveTeamSnapshot({
        character: anaChar,
        weapon: silverWep,
        artifacts: [],
        targetTag: lanceSs.tag,
        conditionals: [{ src: '0', sheet: 'Anastasya', name: 'blessing', value: 'glory' }],
      })
      expect(anaGlory.targetValue).toBeGreaterThan(anaNoGlory.targetValue * 1.3)

      // 3. EpochalAdvent 4pc: +20% CR on Cryo-infused non-Cryo char (Keqing + Chongyun E),
      //    and +40% CR on Cryo Stellar direct DMG (Anastasya), 0% on Electro Stellar (Danica)
      const epochal4pc: ICachedArtifact[] = (['flower', 'plume', 'sands', 'goblet'] as const).map(
        (slotKey, idx) => ({
          id: `ep_${idx}`,
          setKey: 'EpochalAdvent' as ArtifactSetKey,
          slotKey,
          rarity: 5,
          level: 20,
          mainStatKey: slotKey === 'flower' ? 'hp' : slotKey === 'plume' ? 'atk' : 'atk_',
          mainStatVal: 0,
          substats: [],
          unactivatedSubstats: [],
          location: '',
          lock: false,
        })
      )
      const anaCrownSc = listCharacterFormulas('Anastasya' as CharacterKey).find(
        (f) => f.name === 'skill_crownScDmg'
      )!
      const anaEpochalOff = evaluateLiveTeamSnapshot({
        character: { ...anaChar, constellation: 0 },
        weapon: silverWep,
        artifacts: epochal4pc,
        targetTag: anaCrownSc.tag,
        critMode: 'avg',
        conditionals: [],
      })
      const anaEpochalOn = evaluateLiveTeamSnapshot({
        character: { ...anaChar, constellation: 0 },
        weapon: silverWep,
        artifacts: epochal4pc,
        targetTag: anaCrownSc.tag,
        critMode: 'avg',
        conditionals: [{ src: '0', sheet: 'EpochalAdvent', name: 'starfireActive', value: 1 }],
      })
      expect(anaEpochalOn.targetValue).toBeGreaterThan(anaEpochalOff.targetValue)

      // 4. Cleanup when beta/ is removed preserves live artifacts & removes beta overlay/teams
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'giao-beta-clean-'))
      try {
        const reg = new DatabaseRegistry(tmpDir)
        const slotId = reg.getActiveSlotId()
        const { db, storage } = reg.openSlot(slotId)
        const liveArtId = db.arts.new({
          setKey: 'GladiatorsFinale',
          slotKey: 'flower',
          rarity: 5,
          level: 20,
          mainStatKey: 'hp',
          substats: [],
          location: '',
          lock: false,
        })
        reg.saveSlot(slotId, db, storage)
        reg.upsertBetaArtifact(slotId, epochal4pc[0]!)
        reg.setLiveArtBetaLocation(slotId, liveArtId, 'Danica')
        reg.saveTeam({
          name: 'Beta Team',
          charKey: 'Danica',
          charLevel: 90,
          constellation: 0,
          talentAuto: 9,
          talentSkill: 9,
          talentBurst: 9,
          weaponKey: 'TorrentsOfSpring',
          weaponLevel: 90,
          refinement: 1,
          activeMember: '0',
          teammates: [],
          targetMode: 'single',
          selectedFormulaId: 'Danica:skill_sweepStellarDmg:dmg',
          reaction: 'none',
          multiOptFrames: [],
          critMode: 'avg',
          enemyLevel: 100,
          enemyRes: 10,
          condValues: {},
          customBuffs: {},
        })

        reg.cleanupBetaResidueIfNoPack(null)
        expect(reg.getSlotBetaOverlay(slotId).artifacts.length).toBe(0)
        expect(reg.listTeams(slotId).length).toBe(0)
        expect(reg.openSlot(slotId).db.arts.get(liveArtId)).toBeDefined()
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true })
      }
    } finally {
      registerBetaPack(null)
    }
  })

  test('v0.2.4 fixes: Xilonen 3-Geo lock, custom Lunar CR/CD, Odette+EpochalAdvent 4pc, Danica Aggravate/C6 Bennett/MultiOpt preset, receivedTeamBuffs, and compareArtifactSetSwaps', () => {
    // 1. Xilonen 3-Geo team lock blocks sourceActive Pyro/Hydro/Cryo/Electro buffs in engine & UI helper
    expect(getConditionalTeamLockReason('Xilonen', 'sourceActive', ['geo', 'geo', 'geo', 'pyro'], 'chs')).toBeDefined()
    expect(getConditionalTeamLockReason('Xilonen', 'sourceActive', ['geo', 'pyro', 'hydro', 'cryo'], 'chs')).toBeUndefined()
    expect(getConditionalTeamLockReason('Chevreuse', 'a1AfterOverload', ['pyro', 'electro', 'pyro', 'geo'], 'chs')).toBeDefined()
    expect(getConditionalTeamLockReason('Escoffier', 'c1AfterSkillBurst', ['cryo', 'hydro', 'cryo', 'hydro'], 'chs')).toBeUndefined()

    const huTao: ICharacter = { key: 'HuTao', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } }
    const homa: IWeapon = { key: 'StaffOfHoma', level: 90, ascension: 6, refinement: 1, location: 'HuTao', lock: false }
    const xilonenC2: ICharacter = { key: 'Xilonen', level: 90, ascension: 6, constellation: 2, talent: { auto: 1, skill: 10, burst: 9 } }
    const geoMate: ICharacter = { key: 'Zhongli', level: 90, ascension: 6, constellation: 0, talent: { auto: 1, skill: 9, burst: 9 } }
    const geoMate2: ICharacter = { key: 'Chiori', level: 90, ascension: 6, constellation: 0, talent: { auto: 1, skill: 9, burst: 9 } }
    const favSword: IWeapon = { key: 'FavoniusSword', level: 90, ascension: 6, refinement: 1, location: '', lock: false }
    const favLance: IWeapon = { key: 'FavoniusLance', level: 90, ascension: 6, refinement: 1, location: '', lock: false }
    const huTaoCa = listCharacterFormulas('HuTao').find((f) => f.name === 'charged')!

    const threeGeoNoSrc = evaluateLiveTeamSnapshot({
      character: huTao,
      weapon: homa,
      artifacts: [],
      targetTag: huTaoCa.tag,
      teammates: [
        { character: xilonenC2, weapon: { ...favSword, location: 'Xilonen' } },
        { character: geoMate, weapon: { ...favLance, location: 'Zhongli' } },
        { character: geoMate2, weapon: { ...favSword, location: 'Chiori' } },
      ],
      conditionals: [],
    })
    const threeGeoForcedSrc = evaluateLiveTeamSnapshot({
      character: huTao,
      weapon: homa,
      artifacts: [],
      targetTag: huTaoCa.tag,
      teammates: [
        { character: xilonenC2, weapon: { ...favSword, location: 'Xilonen' } },
        { character: geoMate, weapon: { ...favLance, location: 'Zhongli' } },
        { character: geoMate2, weapon: { ...favSword, location: 'Chiori' } },
      ],
      conditionals: [{ src: '1', sheet: 'Xilonen', name: 'sourceActive', value: 1 }],
    })
    expect(threeGeoForcedSrc.targetValue).toBeCloseTo(threeGeoNoSrc.targetValue, 4)

    // 2. Custom Lunar CR/CD buffs apply to Lunar-Charged direct skill
    const flins: ICharacter = { key: 'Flins', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } }
    const flinsBurst = listCharacterFormulas('Flins').find((f) => f.name === 'burst_finalLunarDmg')!
    const flinsBase = evaluateLiveTeamSnapshot({
      character: flins,
      weapon: { ...favLance, location: 'Flins' },
      artifacts: [],
      targetTag: flinsBurst.tag,
      critMode: 'avg',
    })
    const flinsWithCustomLunarCrit = evaluateLiveTeamSnapshot({
      character: flins,
      weapon: { ...favLance, location: 'Flins' },
      artifacts: [],
      targetTag: flinsBurst.tag,
      critMode: 'avg',
      customBuffs: { lunarCharged_critRate_: 20, lunarCharged_critDMG_: 40 },
    })
    expect(flinsWithCustomLunarCrit.targetValue).toBeGreaterThan(flinsBase.targetValue)

    // 3. receivedTeamBuffs in FullDamageSheet excludes user customBuffs
    const huTaoSheet = evaluateFullDamageSheet({
      character: huTao,
      weapon: homa,
      artifacts: [],
      targetTag: huTaoCa.tag,
      teammates: [{ character: geoMate, weapon: { ...favLance, location: 'Zhongli' } }],
      customBuffs: { pyro_dmg_: 25 },
    })
    expect(huTaoSheet.receivedTeamBuffs.some((b) => b.stat === 'pyro_dmg_')).toBe(false)

    // 4. Beta pack: Odette + EpochalAdvent 4pc gets full +40% CR, Danica Aggravate + C6 Bennett infusion + Multi-Opt preset
    const betaPackPath = path.resolve(__dirname, '../../../../beta/pack.cjs')
    const req = createRequire(import.meta.url)
    const mod = req(betaPackPath)
    registerBetaPack(mod?.default?.default ?? mod?.default ?? mod)
    try {
      const epochal4pc: ICachedArtifact[] = (['flower', 'plume', 'sands', 'goblet'] as const).map(
        (slotKey, idx) => ({
          id: `ep_v24_${idx}`,
          setKey: 'EpochalAdvent' as ArtifactSetKey,
          slotKey,
          rarity: 5,
          level: 20,
          mainStatKey: slotKey === 'flower' ? 'hp' : slotKey === 'plume' ? 'atk' : 'atk_',
          mainStatVal: 0,
          substats: [],
          unactivatedSubstats: [],
          location: '',
          lock: false,
        })
      )
      const odette: ICharacter = { key: 'Odette', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 10, burst: 9 } }
      const odetteSc = listCharacterFormulas('Odette').find((f) => f.name === 'skill_codaStellarconductDmg')!
      const odetteOff = evaluateLiveTeamSnapshot({
        character: odette,
        weapon: { key: 'FavoniusWarbow', level: 90, ascension: 6, refinement: 1, location: 'Odette', lock: false },
        artifacts: epochal4pc,
        targetTag: odetteSc.tag,
        critMode: 'avg',
        conditionals: [],
      })
      const odetteOn = evaluateLiveTeamSnapshot({
        character: odette,
        weapon: { key: 'FavoniusWarbow', level: 90, ascension: 6, refinement: 1, location: 'Odette', lock: false },
        artifacts: epochal4pc,
        targetTag: odetteSc.tag,
        critMode: 'avg',
        conditionals: [{ src: '0', sheet: 'EpochalAdvent', name: 'starfireActive', value: 1 }],
      })
      // +40% CR at 50% base CD => 1.425 / 1.025 -> ~39% increase
      expect(odetteOn.targetValue).toBeGreaterThan(odetteOff.targetValue * 1.15)

      // Danica Aggravate + Multi-Opt preset + C6 Bennett infusion
      const danica: ICharacter = { key: 'Danica' as CharacterKey, level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 10, burst: 10 } }
      const danicaWep: IWeapon = { key: 'TorrentsOfSpring' as WeaponKey, level: 90, ascension: 6, refinement: 1, location: 'Danica' as IWeapon['location'], lock: false }
      const danicaE = listCharacterFormulas('Danica' as CharacterKey).find((f) => f.name === 'skill_dmg')!
      const danicaNa = listCharacterFormulas('Danica' as CharacterKey).find((f) => f.name === 'normal_0')!
      const danicaNoAgg = evaluateLiveTeamSnapshot({
        character: danica,
        weapon: danicaWep,
        artifacts: [],
        targetTag: danicaE.tag,
        reaction: 'none',
      })
      const danicaAgg = evaluateLiveTeamSnapshot({
        character: danica,
        weapon: danicaWep,
        artifacts: [],
        targetTag: danicaE.tag,
        reaction: 'aggravate',
      })
      expect(danicaAgg.targetValue).toBeGreaterThan(danicaNoAgg.targetValue)

      const bennettC6: ICharacter = { key: 'Bennett', level: 90, ascension: 6, constellation: 6, talent: { auto: 1, skill: 9, burst: 10 } }
      const danicaNaPhys = evaluateLiveTeamSnapshot({
        character: danica,
        weapon: danicaWep,
        artifacts: [],
        targetTag: danicaNa.tag,
        customBuffs: { pyro_dmg_: 46.6 },
      })
      const danicaNaPyroInf = evaluateLiveTeamSnapshot({
        character: danica,
        weapon: danicaWep,
        artifacts: [],
        targetTag: danicaNa.tag,
        teammates: [{ character: bennettC6, weapon: { ...favSword, location: 'Bennett' } }],
        conditionals: [{ src: '1', sheet: 'Bennett', name: 'activeInArea', value: 1 }],
        customBuffs: { pyro_dmg_: 46.6 },
        reaction: 'vaporize',
      })
      expect(danicaNaPyroInf.targetValue).toBeGreaterThan(danicaNaPhys.targetValue * 1.5)
    } finally {
      registerBetaPack(null)
    }

    // 5. compareArtifactSetSwaps with 1:2 crit rebalancing
    const crimson4: ICachedArtifact[] = (['flower', 'plume', 'sands', 'goblet', 'circlet'] as const).map(
      (slotKey, idx) => {
        const mainStatKey: MainStatKey =
          slotKey === 'flower'
            ? 'hp'
            : slotKey === 'plume'
              ? 'atk'
              : slotKey === 'sands'
                ? 'hp_'
                : slotKey === 'goblet'
                  ? 'pyro_dmg_'
                  : 'critRate_'
        const crVal = slotKey === 'circlet' ? 0 : 10
        return {
          id: `swap_${idx}`,
          setKey: 'CrimsonWitchOfFlames',
          slotKey,
          rarity: 5,
          level: 20,
          mainStatKey,
          mainStatVal: getMainStatValue(mainStatKey, 5, 20),
          substats: [
            { key: 'critDMG_', value: 20, accurateValue: 20, rolls: [], efficiency: 0 },
            { key: 'critRate_', value: crVal, accurateValue: crVal, rolls: [], efficiency: 0 },
          ],
          unactivatedSubstats: [],
          location: '',
          lock: false,
        }
      }
    )
    const swapRes = compareArtifactSetSwaps({
      character: huTao,
      weapon: homa,
      artifacts: crimson4,
      targetTag: huTaoCa.tag,
      reaction: 'vaporize',
      mode: 'custom',
      targetSet4: 'MarechausseeHunter',
      rebalanceCrit: 'match_cr',
    })
    expect(swapRes.entries.length).toBe(1)
    expect(swapRes.entries[0]!.balancedCR).toBeCloseTo(swapRes.baselineCR, 3)
  })

  test('v0.2.5: GildedDreams override fix, multi-candidate SetSwap, inspectFormulaDebug, SavedCharacterBuild, GO Multi-Target JSON, excludeCharKeys, DupModal, and getCondDescription', () => {
    const catalog = getCondCatalog()
    // 1. buildDefaultSetConditionals skips overrideSame / overrideOther on GildedDreams
    const gildedDefaults = buildDefaultSetConditionals('GildedDreams', catalog)
    expect(gildedDefaults.some((c) => c.name.startsWith('override'))).toBe(false)
    expect(gildedDefaults).toEqual([]) // v0.4.2: reaction activation must be selected explicitly

    // 2. Multi-candidate compareArtifactSetSwaps isolates candidate conditionals & computes GildedDreams from real teammates
    const huTao: ICharacter = { key: 'HuTao', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } }
    const homa: IWeapon = { key: 'StaffOfHoma', level: 90, ascension: 6, refinement: 1, location: 'HuTao', lock: false }
    const huTaoCa = listCharacterFormulas('HuTao').find((f) => f.name === 'charged')!
    const baseArts: ICachedArtifact[] = (['flower', 'plume', 'sands', 'goblet', 'circlet'] as const).map(
      (slotKey, idx) => {
        const mainStatKey: MainStatKey =
          slotKey === 'flower'
            ? 'hp'
            : slotKey === 'plume'
              ? 'atk'
              : slotKey === 'sands'
                ? 'hp_'
                : slotKey === 'goblet'
                  ? 'pyro_dmg_'
                  : 'critRate_'
        return {
          id: `v25_${idx}`,
          setKey: 'CrimsonWitchOfFlames',
          slotKey,
          rarity: 5,
          level: 20,
          mainStatKey,
          mainStatVal: getMainStatValue(mainStatKey, 5, 20),
          substats: [
            { key: 'critDMG_', value: 20, accurateValue: 20, rolls: [], efficiency: 0 },
            { key: 'critRate_', value: slotKey === 'circlet' ? 0 : 10, accurateValue: slotKey === 'circlet' ? 0 : 10, rolls: [], efficiency: 0 },
          ],
          unactivatedSubstats: [],
          location: 'HuTao',
          lock: false,
        }
      }
    )

    const candRes = compareArtifactSetSwaps({
      character: huTao,
      weapon: homa,
      artifacts: baseArts,
      targetTag: huTaoCa.tag,
      reaction: 'vaporize',
      mode: 'candidates',
      candidates: [
        { id: 'c_gd', kind: '4pc', set4: 'GildedDreams', conditionals: [{src:'0',sheet:'GildedDreams',name:'passive',value:1}] },
        { id: 'c_2_2', kind: '2+2', set2A: 'CrimsonWitchOfFlames', set2B: 'WanderersTroupe' },
      ],
      rebalanceCrit: 'none',
    })
    expect(candRes.entries.length).toBe(2)

    // 3. inspectFormulaDebug returns pruned tree & breakdown for both damage formula and stat
    const dmgDbg = inspectFormulaDebug({
      character: huTao,
      weapon: homa,
      artifacts: baseArts,
      targetTag: huTaoCa.tag,
      reaction: 'vaporize',
      locale: 'chs',
    })
    expect(dmgDbg.value).toBeGreaterThan(0)
    expect(dmgDbg.root.deps.length).toBeGreaterThan(0)
    expect(dmgDbg.breakdown.length).toBeGreaterThanOrEqual(5)

    const atkDbg = inspectFormulaDebug({
      character: huTao,
      weapon: homa,
      artifacts: baseArts,
      statKey: 'atk',
      locale: 'chs',
    })
    expect(atkDbg.value).toBeGreaterThan(700)
    expect(atkDbg.breakdown[0]?.value).toBeCloseTo(atkDbg.value, 2)

    // 4. SavedCharacterBuild CRUD + snapshot rollback + legacy compatibility
    const tmpDir = makeTempDir()
    const registry = new DatabaseRegistry(tmpDir)
    expect(registry.listBuilds()).toEqual([])
    const buildsAfterSave = registry.saveBuild({
      name: 'HuTao Vape',
      charKey: 'HuTao',
      weaponKey: 'StaffOfHoma',
      weaponLevel: 90,
      refinement: 1,
      artifactIds: {
        flower: 'v25_0',
        plume: 'v25_1',
        sands: 'v25_2',
        goblet: 'v25_3',
        circlet: 'v25_4',
      },
    })
    expect(buildsAfterSave.length).toBe(1)
    const snap = registry.createSnapshot('default', 'before_delete_build')
    registry.deleteBuild(buildsAfterSave[0]!.id)
    expect(registry.listBuilds().length).toBe(0)
    registry.restoreSnapshot('default', snap.id)
    expect(registry.listBuilds().length).toBe(1)

    // 5. GO CustomMultiTarget JSON import/export roundtrip + warning reporting
    const raidenFormulas = listCharacterFormulas('RaidenShogun')
    const imported = importGoCustomMultiTarget(
      JSON.stringify({
        name: 'Raiden Test',
        targets: [
          { weight: 1, path: ['burst', 'dmg'], hitMode: 'critHit', bonusStats: { atk_: 20 }, reaction: 'aggravate' },
          { weight: 2, path: ['nonexistent', 'foo'] },
        ],
      }),
      'RaidenShogun',
      raidenFormulas
    )
    expect(imported.matchedCount).toBe(1)
    expect(imported.unmatchedCount).toBe(1)
    expect(imported.warnings.length).toBeGreaterThanOrEqual(3)
    const exportedJson = exportGoCustomMultiTarget(imported.name, imported.frames, raidenFormulas)
    expect(exportedJson.targets.length).toBe(1)

    // 6. excludeCharKeys excludes specific character's equipped artifacts
    const yelanArt: ICachedArtifact = {
      ...baseArts[0]!,
      id: 'yelan_flower',
      location: 'Yelan',
      substats: [
        { key: 'critDMG_', value: 35, accurateValue: 35, rolls: [], efficiency: 0 },
        { key: 'critRate_', value: 15, accurateValue: 15, rolls: [], efficiency: 0 },
      ],
    }
    const optWithoutExcl = optimizeArtifactsSync({
      character: huTao,
      weapon: { ...homa, id: 'homa_1' },
      allArtifacts: [...baseArts, yelanArt],
      targetTag: huTaoCa.tag,
      excludeEquippedByOthers: false,
      excludeTeammateArtifacts: false,
      excludeCharKeys: ['Yelan'],
    })
    expect(optWithoutExcl.builds.every((b) => b.artifactIds.flower !== 'yelan_flower')).toBe(true)

    // 7. findDuplicateAndUpgradedArtifacts detects exact dup & suspected upgrade (+4 -> +20)
    const dupFlower: ICachedArtifact = { ...baseArts[0]!, id: 'v25_0_dup', location: '' }
    const preUpgradeFlower: ICachedArtifact = {
      ...baseArts[0]!,
      id: 'v25_0_old',
      level: 4,
      location: '',
      substats: [{ key: 'critDMG_', value: 7.0, accurateValue: 7.0, rolls: [], efficiency: 0 }],
    }
    const dupGroups = findDuplicateAndUpgradedArtifacts([...baseArts, dupFlower, preUpgradeFlower])
    expect(dupGroups.some((g) => g.kind === 'duplicate' && g.dropIds.includes('v25_0_dup'))).toBe(true)
    expect(dupGroups.some((g) => g.kind === 'upgraded' && g.dropIds.includes('v25_0_old'))).toBe(true)

    // 8. getCondDescription returns cleaned Chinese text
    const gildedDef = catalog.GildedDreams?.passive
    expect(gildedDef).toBeDefined()
    const desc = getCondDescription(gildedDef!)
    expect(desc?.chs).toContain('元素')
    expect(desc?.chs).not.toMatch(/<color=|<tooltip/)

    // 9. v0.3.0 audit regression assertions
    // v0.4.2: Echoes activation is explicit; missing mode must remain off
    const echoesDefaults = buildDefaultSetConditionals('EchoesOfAnOffering', catalog)
    expect(echoesDefaults).toEqual([])

    // compareArtifactSetSwaps works even with < 4 equipped artifacts
    const twoArtsSwap = compareArtifactSetSwaps({
      character: huTao,
      weapon: homa,
      artifacts: baseArts.slice(0, 2),
      targetTag: huTaoCa.tag,
      mode: 'candidates',
      candidates: [{ id: 'gd_2arts', kind: '4pc', set4: 'GildedDreams', conditionals: [{src:'0',sheet:'GildedDreams',name:'passive',value:1}] }],
      rebalanceCrit: 'none',
    })
    // Uninfused physical CA gets neither CW's Pyro bonus nor Gilded's EM bonus.
    // Missing sands/goblet must not silently add ATK/HP main stats.
    expect(twoArtsSwap.entries[0]!.targetValue).toBeCloseTo(twoArtsSwap.baselineValue, 8)
    const sameElementMate = { character: { ...huTao, key: 'Xiangling' as const }, weapon: { ...homa, key: 'FavoniusLance' as const }, artifacts: [] }
    const activeFourPiece = compareArtifactSetSwaps({
      character: huTao, weapon: homa, artifacts: baseArts.slice(0, 2), targetTag: huTaoCa.tag,
      teammates: [sameElementMate], rebalanceCrit: 'none', mode: 'candidates',
      candidates: [{ id: 'gd_same_element', kind: '4pc', set4: 'GildedDreams', conditionals: [{ src: '0', sheet: 'GildedDreams', name: 'passive', value: 1 }] }],
    })
    expect(activeFourPiece.entries[0]!.targetValue).toBeGreaterThan(activeFourPiece.baselineValue)

    // exportGoCustomMultiTarget preserves group prefix on underscore formula names
    const pressExp = exportGoCustomMultiTarget(
      'Group Check',
      [{ formulaId: 'RaidenShogun:burst:dmg', label: 'Q', multiplier: 1, reaction: 'none' }],
      raidenFormulas
    )
    expect(pressExp.targets[0]?.path[0]).toBe('burst')

    // findDuplicateAndUpgradedArtifacts rejects impossible roll jump (+4 -> +8 with 3 increased substats)
    const plus4: ICachedArtifact = {
      ...baseArts[0]!,
      id: 'imp_4',
      level: 4,
      location: '',
      substats: [
        { key: 'critDMG_', value: 7.0, accurateValue: 7.0, rolls: [], efficiency: 0 },
        { key: 'critRate_', value: 3.5, accurateValue: 3.5, rolls: [], efficiency: 0 },
        { key: 'atk_', value: 5.0, accurateValue: 5.0, rolls: [], efficiency: 0 },
      ],
    }
    const plus8Impossible: ICachedArtifact = {
      ...baseArts[0]!,
      id: 'imp_8',
      level: 8,
      location: '',
      substats: [
        { key: 'critDMG_', value: 14.0, accurateValue: 14.0, rolls: [], efficiency: 0 },
        { key: 'critRate_', value: 7.0, accurateValue: 7.0, rolls: [], efficiency: 0 },
        { key: 'atk_', value: 10.0, accurateValue: 10.0, rolls: [], efficiency: 0 },
      ],
    }
    const impDups = findDuplicateAndUpgradedArtifacts([plus4, plus8Impossible])
    expect(impDups.length).toBe(0)

    // inspectFormulaDebug pyro_dmg_ excludes all_dmg_ (matches stats.pyro_dmg_)
    const pyroDbg = inspectFormulaDebug({
      character: huTao,
      weapon: homa,
      artifacts: baseArts,
      statKey: 'pyro_dmg_',
      customBuffs: { dmg_: 20 },
    })
    expect(pyroDbg.value).toBeCloseTo(0.616, 3)
  })

  test('Batch 1 (B2/B3/B4): discrete roll DP + ambiguous upgrade flagging, safe oldest/corrupted snapshot rollback, and count-based weapon merge', () => {
    // B2: discrete roll reachability & ambiguity handling
    const baseArt = (id: string, cr: number, cd: number, atkPct: number, level = 0): ICachedArtifact => ({
      id,
      setKey: 'EmblemOfSeveredFate',
      slotKey: 'flower',
      rarity: 5,
      level,
      mainStatKey: 'hp',
      mainStatVal: getMainStatValue('hp', 5, level),
      substats: [
        { key: 'critRate_', value: cr, accurateValue: cr, rolls: [], efficiency: 0 },
        { key: 'critDMG_', value: cd, accurateValue: cd, rolls: [], efficiency: 0 },
        { key: 'atk_', value: atkPct, accurateValue: atkPct, rolls: [], efficiency: 0 },
        { key: 'eleMas', value: 19, accurateValue: 19, rolls: [], efficiency: 0 },
      ],
      unactivatedSubstats: [],
      location: '',
      lock: false,
    })

    // 1. Valid 1-roll upgrade (+0 -> +4, CR 3.1 -> 6.6, delta = +3.5 is exact 3rd tier roll)
    const exValid = baseArt('ex_valid', 3.1, 7.0, 5.0, 0)
    const incValid: IArtifact = { ...exValid, level: 4, substats: [{ key: 'critRate_', value: 6.6 }, { key: 'critDMG_', value: 7.0 }, { key: 'atk_', value: 5.0 }, { key: 'eleMas', value: 19 }] }
    const diffValid = computeArtifactDiff([exValid], [incValid])
    expect(diffValid.upgradedCount).toBe(1)
    expect(diffValid.items[0]?.existingId).toBe('ex_valid')

    // 2. Non-reachable delta inside [min, max] (CR 3.1 -> 4.0, delta = +0.9 impossible for 5* CR roll)
    const incImpossible: IArtifact = { ...exValid, level: 4, substats: [{ key: 'critRate_', value: 4.0 }, { key: 'critDMG_', value: 7.0 }, { key: 'atk_', value: 5.0 }, { key: 'eleMas', value: 19 }] }
    const diffImp = computeArtifactDiff([exValid], [incImpossible])
    expect(diffImp.upgradedCount).toBe(0)
    expect(diffImp.addedCount).toBe(1)
    expect(diffImp.items[0]?.ambiguousUpgrade).toBeUndefined()

    // 3. Ambiguous upgrade when two identical +0 artifacts both match +4 incoming
    const exAmb1 = baseArt('ex_amb_1', 3.1, 7.0, 5.0, 0)
    const exAmb2 = baseArt('ex_amb_2', 3.1, 7.0, 5.0, 0)
    const diffAmb = computeArtifactDiff([exAmb1, exAmb2], [incValid])
    expect(diffAmb.upgradedCount).toBe(0)
    expect(diffAmb.ambiguousUpgradeCount).toBe(1)
    const ambItem = diffAmb.items.find((x) => x.ambiguousUpgrade)!
    expect(ambItem.kind).toBe('added')
    expect(ambItem.upgradeCandidates?.length).toBe(2)

    // Explicit user binding updates chosen existingId in-place
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'giao-b1-'))
    tempDirs.push(tmpRoot)
    const reg = new DatabaseRegistry(tmpRoot, { maxSnapshotsPerSlot: 3 })
    const { db: dbB2 } = reg.openSlot('default')
    const id1 = dbB2.arts.new(exAmb1)
    const id2 = dbB2.arts.new(exAmb2)
    const diffAmbLive = computeArtifactDiff(dbB2.arts.values, [incValid])
    const ambLive = diffAmbLive.items.find((x) => x.ambiguousUpgrade)!
    const applyBound = applyArtifactDiff(dbB2, diffAmbLive, {
      upgradeBindingsByDiffId: { [ambLive.diffId]: id2 },
      deleteMissingIds: [id1, id2],
    })
    expect(applyBound.upgraded).toBe(1)
    expect(dbB2.arts.get(id2)?.level).toBe(4)
    expect(dbB2.arts.get(id1)).toBeUndefined() // id1 deleted as requested, id2 preserved!

    // Duplicate binding to same existingId upgrades first and skips second with invalidBindings feedback (no silent overwrite/add)
    const { db: dbDup } = new DatabaseRegistry(path.join(tmpRoot, 'dup')).openSlot('default')
    const dupExId = dbDup.arts.new(exAmb1)
    dbDup.arts.new(exAmb2)
    const unrelatedExId = dbDup.arts.new(baseArt('ex_unrelated', 3.9, 14.0, 5.0, 4))
    const incValid2 = baseArt('inc_valid_2', 3.1, 14.0, 5.0, 4)
    const diffDup = computeArtifactDiff(dbDup.arts.values, [incValid, incValid2])
    const dupAdded = diffDup.items.filter((x) => x.kind === 'added')
    expect(dupAdded.length).toBe(2)

    // Non-candidate binding is rejected/skipped without overwriting or adding
    const applyNonCand = applyArtifactDiff(dbDup, diffDup, {
      excludedDiffIds: [dupAdded[1]!.diffId],
      upgradeBindingsByDiffId: {
        [dupAdded[0]!.diffId]: unrelatedExId,
      },
    })
    expect(applyNonCand.upgraded).toBe(0)
    expect(applyNonCand.added).toBe(0)
    expect(applyNonCand.invalidBindings).toEqual([
      { diffId: dupAdded[0]!.diffId, existingId: unrelatedExId, reason: 'not_candidate' },
    ])
    expect(dbDup.arts.get(unrelatedExId)?.substats[0]?.value).toBe(3.9)
    expect(dbDup.arts.values.length).toBe(3)

    // Duplicate binding to same existingId upgrades first and skips second
    const applyDup = applyArtifactDiff(dbDup, diffDup, {
      upgradeBindingsByDiffId: {
        [dupAdded[0]!.diffId]: dupExId,
        [dupAdded[1]!.diffId]: dupExId,
      },
    })
    expect(applyDup.upgraded).toBe(1)
    expect(applyDup.added).toBe(0)
    expect(applyDup.invalidBindings).toEqual([
      { diffId: dupAdded[1]!.diffId, existingId: dupExId, reason: 'duplicate_target' },
    ])
    expect(dbDup.arts.values.length).toBe(3)

    // B3: maxSnapshotsPerSlot=3 oldest rollback succeeds; corrupted snapshot rejected cleanly
    const regB3 = new DatabaseRegistry(path.join(tmpRoot, 'b3'), { maxSnapshotsPerSlot: 3 })
    const s1 = regB3.openSlot('default')
    s1.db.arts.new(exAmb1)
    regB3.saveSlot('default', s1.db, s1.storage)
    const snapOldest = regB3.createSnapshot('default', 'oldest')
    const s2 = regB3.openSlot('default')
    s2.db.arts.new(exAmb2)
    regB3.saveSlot('default', s2.db, s2.storage)
    regB3.createSnapshot('default', 'second')
    regB3.createSnapshot('default', 'third')
    expect(regB3.listSnapshots('default').length).toBe(3)

    // Corrupt a separate fake snapshot and verify restore throws WITHOUT creating pre_rollback or mutating DB
    const snapDir = path.join(tmpRoot, 'b3', 'snapshots', 'default')
    fs.writeFileSync(path.join(snapDir, 'corrupt_snap.json.gz'), Buffer.from('not-gzip-data'))
    expect(() => regB3.restoreSnapshot('default', 'corrupt_snap')).toThrow()
    expect(regB3.openSlot('default').db.arts.values.length).toBe(2)
    expect(regB3.listSnapshots('default').some((s) => s.reason === 'pre_rollback')).toBe(false)

    // Now restore the oldest snapshot when already at maxSnapshotsPerSlot=3
    const restored = regB3.restoreSnapshot('default', snapOldest.id)
    expect(restored.restoredSlot.artifactCount).toBe(1)
    expect(regB3.openSlot('default').db.arts.values.length).toBe(1)

    // B4: Count-based weapon merge preserves 3 identical weapons and is idempotent on re-import
    const favSword: IWeapon = { key: 'FavoniusSword', level: 90, ascension: 6, refinement: 5, location: '', lock: false }
    const m1 = mergeIncomingWeapons(s1.db, [favSword, favSword, favSword])
    expect(m1).toEqual({ added: 3, skipped: 0 })
    expect(s1.db.weapons.values.length).toBe(3)
    const m2 = mergeIncomingWeapons(s1.db, [favSword, favSword, favSword])
    expect(m2).toEqual({ added: 0, skipped: 3 })
    expect(s1.db.weapons.values.length).toBe(3)
  })

  test('Batch 2 (A2): brute-force oracle matches GO-strict set shape solver across all 7 shapes & 7 preference configs', () => {
    const huTao: ICharacter = { key: 'HuTao', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } }
    const homa: ICachedWeapon = { id: 'homa_a2', key: 'StaffOfHoma', level: 90, ascension: 6, refinement: 1, location: 'HuTao', lock: false }
    const huTaoCa = listCharacterFormulas('HuTao').find((f) => f.name === 'charged')!

    // Small inventory with 5 sets across 5 slots so all 7 shapes (4+1, 5, 2+2+1, 3+2, 2+1+1+1, 3+1+1, 1+1+1+1+1) are reachable
    const sets: ArtifactSetKey[] = [
      'CrimsonWitchOfFlames',
      'GladiatorsFinale',
      'WanderersTroupe',
      'ShimenawasReminiscence',
      'NoblesseOblige',
    ]
    const slots: ArtifactSlotKey[] = ['flower', 'plume', 'sands', 'goblet', 'circlet']
    const mainBySlot: Record<ArtifactSlotKey, MainStatKey> = {
      flower: 'hp',
      plume: 'atk',
      sands: 'hp_',
      goblet: 'pyro_dmg_',
      circlet: 'critRate_',
    }

    const pool: ICachedArtifact[] = []
    // Add 2 pieces per slot (different sets, varying CR/CD/EM) -> 2^5 = 32 base + extra set coverage
    // Use 3 pieces in flower/plume/sands and 2 in goblet/circlet -> 3*3*3*2*2 = 108 total 5-piece combos (fast brute-force!)
    const slotSetChoices: Record<ArtifactSlotKey, ArtifactSetKey[]> = {
      flower: ['CrimsonWitchOfFlames', 'GladiatorsFinale', 'NoblesseOblige'],
      plume: ['CrimsonWitchOfFlames', 'GladiatorsFinale', 'WanderersTroupe'],
      sands: ['CrimsonWitchOfFlames', 'WanderersTroupe', 'ShimenawasReminiscence'],
      goblet: ['CrimsonWitchOfFlames', 'GladiatorsFinale'],
      circlet: ['CrimsonWitchOfFlames', 'ShimenawasReminiscence'],
    }
    for (const slot of slots) {
      const mStat = mainBySlot[slot]
      const slotIdx = slots.indexOf(slot)
      slotSetChoices[slot].forEach((sk, idx) => {
        const w = idx * (1 + slotIdx * 0.37)
        pool.push({
          id: `a2_${slot}_${idx}_${sk}`,
          setKey: sk,
          slotKey: slot,
          rarity: 5,
          level: 20,
          mainStatKey: mStat,
          mainStatVal: getMainStatValue(mStat, 5, 20),
          substats: [
            { key: 'critDMG_', value: 14 + w * 4.5, accurateValue: 14 + w * 4.5, rolls: [], efficiency: 0 },
            ...(slot === 'circlet'
              ? []
              : [{ key: 'critRate_' as const, value: 6.6 + w * 1.5, accurateValue: 6.6 + w * 1.5, rolls: [], efficiency: 0 }]),
            { key: 'eleMas', value: 20 + w * 18, accurateValue: 20 + w * 18, rolls: [], efficiency: 0 },
          ],
          unactivatedSubstats: [],
          location: '',
          lock: false,
        })
      })
    }

    const bySlot = Object.fromEntries(slots.map((s) => [s, pool.filter((a) => a.slotKey === s)])) as Record<
      ArtifactSlotKey,
      ICachedArtifact[]
    >

    const bruteForceTopN = (cfg: Parameters<typeof resolveArtifactSetPrefs>[0], topN = 5) => {
      const prefs = resolveArtifactSetPrefs(cfg)
      const validCombos: Array<{ ids: string[]; value: number }> = []
      for (const f of bySlot.flower) {
        for (const p of bySlot.plume) {
          for (const s of bySlot.sands) {
            for (const g of bySlot.goblet) {
              for (const c of bySlot.circlet) {
                const arts = [f, p, s, g, c]
                if (!isArtifactComboAllowedBySetPrefs(arts.map((a) => a.setKey), prefs)) continue
                const ev = evaluateCharacterBuild({
                  character: huTao,
                  weapon: homa,
                  artifacts: arts,
                  targetTag: huTaoCa.tag,
                  reaction: 'vaporize',
                })
                validCombos.push({ ids: arts.map((a) => a.id), value: ev.targetValue })
              }
            }
          }
        }
      }
      validCombos.sort((a, b) => b.value - a.value)
      return validCombos.slice(0, topN)
    }

    const configs: Array<Partial<OptimizeArtifactsRequest>> = [
      // 1. Default GO mode: 4pc + 2pc allowed, no 3-rainbow/5-rainbow (covers 4+1, 5, 2+2+1, 3+2)
      { allow4pc: true, allow2pc: true, allowRainbow3: false, allowRainbow5: false },
      // 2. 4pc only (covers 4+1 and 5)
      { allow4pc: true, allow2pc: false, allowRainbow3: false, allowRainbow5: false },
      // 3. 2+2 only (covers 2+2+1 and 3+2)
      { allow4pc: false, allow2pc: true, allowRainbow3: false, allowRainbow5: false },
      // 4. 2pc + 3-rainbow (covers 2+2+1, 3+2, 2+1+1+1, 3+1+1)
      { allow4pc: false, allow2pc: true, allowRainbow3: true, allowRainbow5: false },
      // 5. 5-rainbow only (covers 1+1+1+1+1)
      { allow4pc: false, allow2pc: false, allowRainbow3: false, allowRainbow5: true },
      // 6. Multi-select 4pc + multi-select 2pc
      {
        setFilter4: ['CrimsonWitchOfFlames'],
        setFilter2: ['GladiatorsFinale', 'WanderersTroupe'],
        allow4pc: true,
        allow2pc: true,
        allowRainbow3: false,
        allowRainbow5: false,
      },
      // 7. Single 2pc filter (one 2pc fixed, other 2pc any)
      {
        setFilter2: ['GladiatorsFinale'],
        allow4pc: false,
        allow2pc: true,
        allowRainbow3: false,
        allowRainbow5: false,
      },
    ]

    for (let cIdx = 0; cIdx < configs.length; cIdx++) {
      const cfg = configs[cIdx]!
      const expected = bruteForceTopN(cfg, 5)
      const actual = optimizeArtifactsSync({
        character: huTao,
        weapon: homa,
        allArtifacts: pool,
        targetTag: huTaoCa.tag,
        reaction: 'vaporize',
        topN: 5,
        ...cfg,
      })
      expect(actual.builds.length, `config #${cIdx} length`).toBe(expected.length)
      for (let i = 0; i < expected.length; i++) {
        expect(actual.builds[i]!.targetValue, `config #${cIdx} rank #${i}`).toBeCloseTo(expected[i]!.value, 3)
        expect(Object.values(actual.builds[i]!.artifactIds), `config #${cIdx} rank #${i}`).toEqual(expected[i]!.ids)
      }
    }

    // 8. All-off returns empty builds cleanly
    const allOff = optimizeArtifactsSync({
      character: huTao,
      weapon: homa,
      allArtifacts: pool,
      targetTag: huTaoCa.tag,
      allow4pc: false,
      allow2pc: false,
      allowRainbow3: false,
      allowRainbow5: false,
    })
    expect(allOff.builds).toEqual([])
  })

  test('Batch 3 (A4): getEffectiveRosterTalents accurately reflects C3/C5 +3 across auto/skill/burst', () => {
    const names = getGameNames()
    expect(
      getEffectiveRosterTalents('Arlecchino', 6, { auto: 10, skill: 10, burst: 10 }, names)
    ).toMatchObject({ auto: 13, skill: 10, burst: 13 })
    expect(
      getEffectiveRosterTalents('RaidenShogun', 6, { auto: 10, skill: 10, burst: 10 }, names)
    ).toMatchObject({ auto: 10, skill: 13, burst: 13 })
    expect(
      getEffectiveRosterTalents('RaidenShogun', 2, { auto: 10, skill: 10, burst: 10 }, names)
    ).toMatchObject({ auto: 10, skill: 10, burst: 10 })
  })

  test('Buff statDeltas deduplicates inherited critDMG_ and reports move-specific weapon deltas by refinement', () => {
    const chioriFormulas = listCharacterFormulas('Chiori')
    const targetTag = chioriFormulas.find((f) => f.group === 'skill' && f.dim === 'dmg')?.tag ?? chioriFormulas[0]!.tag
    const chiori: ICharacter = {
      key: 'Chiori',
      level: 90,
      ascension: 6,
      constellation: 0,
      talent: { auto: 9, skill: 9, burst: 9 },
    }

    // 1. Uraku Misugiri conditional (teamGeo) scales accurately with refinement R1 vs R5
    const snapR1 = evaluateLiveTeamSnapshot({
      character: chiori,
      weapon: { key: 'UrakuMisugiri', level: 90, ascension: 6, refinement: 1, location: 'Chiori', lock: false },
      artifacts: [],
      targetTag,
      conditionals: [{ src: '0', sheet: 'UrakuMisugiri', name: 'teamGeo', value: 1 }],
      probeConditionals: [{ key: 'wep:teamGeo', src: '0', sheet: 'UrakuMisugiri', name: 'teamGeo', previewValue: 1 }],
    })
    const deltasR1 = snapR1.buffImpacts['wep:teamGeo']?.statDeltas ?? []
    const normalR1 = deltasR1.find((d) => d.stat === 'normal_dmg_')?.delta ?? 0
    const skillR1 = deltasR1.find((d) => d.stat === 'skill_dmg_')?.delta ?? 0
    expect(normalR1).toBeCloseTo(0.16, 4)
    expect(skillR1).toBeCloseTo(0.24, 4)

    const snapR5 = evaluateLiveTeamSnapshot({
      character: chiori,
      weapon: { key: 'UrakuMisugiri', level: 90, ascension: 6, refinement: 5, location: 'Chiori', lock: false },
      artifacts: [],
      targetTag,
      conditionals: [{ src: '0', sheet: 'UrakuMisugiri', name: 'teamGeo', value: 1 }],
      probeConditionals: [{ key: 'wep:teamGeo', src: '0', sheet: 'UrakuMisugiri', name: 'teamGeo', previewValue: 1 }],
    })
    const deltasR5 = snapR5.buffImpacts['wep:teamGeo']?.statDeltas ?? []
    const normalR5 = deltasR5.find((d) => d.stat === 'normal_dmg_')?.delta ?? 0
    const skillR5 = deltasR5.find((d) => d.stat === 'skill_dmg_')?.delta ?? 0
    expect(normalR5).toBeCloseTo(0.32, 4)
    expect(skillR5).toBeCloseTo(0.48, 4)

    // 2. Generic critDMG_ buff (A Thousand Blazing Suns) MUST NOT duplicate into lunar/stellar/move critDMG_ tags
    const mavuikaFormulas = listCharacterFormulas('Mavuika')
    const mavTag = mavuikaFormulas.find((f) => f.group === 'burst' && f.dim === 'dmg')?.tag ?? mavuikaFormulas[0]!.tag
    const snapSun = evaluateLiveTeamSnapshot({
      character: {
        key: 'Mavuika',
        level: 90,
        ascension: 6,
        constellation: 0,
        talent: { auto: 9, skill: 9, burst: 9 },
      },
      weapon: { key: 'AThousandBlazingSuns', level: 90, ascension: 6, refinement: 1, location: 'Mavuika', lock: false },
      artifacts: [],
      targetTag: mavTag,
      conditionals: [{ src: '0', sheet: 'AThousandBlazingSuns', name: 'passive', value: 1 }],
      probeConditionals: [
        { key: 'wep:passive', src: '0', sheet: 'AThousandBlazingSuns', name: 'passive', previewValue: 1 },
      ],
    })
    const sunDeltas = snapSun.buffImpacts['wep:passive']?.statDeltas ?? []
    expect(sunDeltas.find((d) => d.stat === 'critDMG_')?.delta ?? 0).toBeCloseTo(0.2, 4)
    const redundantCritKeys = sunDeltas
      .map((d) => d.stat)
      .filter((s) => s !== 'critDMG_' && s.endsWith('_critDMG_'))
    expect(redundantCritKeys).toEqual([])
  })

  test('cond_catalog.json and formula_names.json have zero untranslated English-only chs entries', () => {
    const isUntranslated = (chs: string, en: string) =>
      (Boolean(chs) && Boolean(en) && chs === en && /[A-Za-z]{3,}/.test(chs)) ||
      (/[A-Za-z]{4,}/.test(chs) && !/[\u4e00-\u9fff]/.test(chs))

    const catalog = getCondCatalog()
    const untranslatedLabels: string[] = []
    const untranslatedOptions: string[] = []
    for (const [sheet, map] of Object.entries(catalog)) {
      for (const [name, def] of Object.entries(map)) {
        if (isUntranslated(def.label?.chs ?? '', def.label?.en ?? '')) {
          untranslatedLabels.push(`${sheet}:${name} => ${def.label?.chs}`)
        }
        if (def.type === 'list' && (def.list?.length ?? 0) > 1 && def.optionLabels) {
          for (const [opt, ov] of Object.entries(def.optionLabels)) {
            if (isUntranslated(ov?.chs ?? '', ov?.en ?? '')) {
              untranslatedOptions.push(`${sheet}:${name}[${opt}] => ${ov?.chs}`)
            }
          }
        }
      }
    }
    expect(untranslatedLabels).toEqual([])
    expect(untranslatedOptions).toEqual([])

    const formulaNames = getFormulaNames()
    const untranslatedFormulas: string[] = []
    for (const [sheet, map] of Object.entries(formulaNames)) {
      for (const [fname, entry] of Object.entries(map)) {
        if (isUntranslated(entry?.chs ?? '', entry?.en ?? '')) {
          untranslatedFormulas.push(`${sheet}:${fname} => ${entry?.chs}`)
        }
      }
    }
    expect(untranslatedFormulas).toEqual([])
  })

  test('Double Cryo resonance (enemyFrozen) adds +15% CRIT Rate in live snapshot, solver results, and minCR filter', () => {
    const ganyuFormulas = listCharacterFormulas('Ganyu')
    const targetTag = ganyuFormulas.find((f) => f.group === 'charged' && f.dim === 'dmg')?.tag ?? ganyuFormulas[0]!.tag
    const ganyu: ICharacter = {
      key: 'Ganyu',
      level: 90,
      ascension: 6,
      constellation: 0,
      talent: { auto: 9, skill: 9, burst: 9 },
    }
    const amos: ICachedWeapon = {
      id: 'w_ganyu_cryo',
      key: 'AmosBow',
      level: 90,
      ascension: 6,
      refinement: 1,
      location: 'Ganyu',
      lock: false,
    }
    const diona = {
      character: { key: 'Diona' as const, level: 90, ascension: 6 as const, constellation: 0, talent: { auto: 6, skill: 9, burst: 9 } },
      weapon: { key: 'FavoniusWarbow' as const, level: 90, ascension: 6 as const, refinement: 1 as const, location: 'Diona' as const, lock: false },
    }
    const mkSub = (key: IArtifact['substats'][number]['key'], value: number) => ({
      key,
      value,
      rolls: [],
      efficiency: 0,
      accurateValue: value,
    })
    const mkArt = (
      id: string,
      slotKey: ArtifactSlotKey,
      mainStatKey: MainStatKey,
      subs: Array<[IArtifact['substats'][number]['key'], number]>
    ): ICachedArtifact => ({
      id,
      setKey: 'WanderersTroupe',
      slotKey,
      level: 20,
      rarity: 5,
      mainStatKey,
      mainStatVal: getMainStatValue(mainStatKey, 5, 20),
      location: '',
      lock: false,
      substats: subs.map(([k, v]) => mkSub(k, v)),
      unactivatedSubstats: [],
    })
    const arts: ICachedArtifact[] = [
      mkArt('cr_f', 'flower', 'hp', [['critRate_', 10], ['critDMG_', 20], ['atk_', 5], ['eleMas', 20]]),
      mkArt('cr_p', 'plume', 'atk', [['critRate_', 10], ['critDMG_', 20], ['atk_', 5], ['eleMas', 20]]),
      mkArt('cr_s', 'sands', 'atk_', [['critRate_', 10], ['critDMG_', 20], ['hp_', 5], ['eleMas', 20]]),
      mkArt('cr_g', 'goblet', 'cryo_dmg_', [['critRate_', 10], ['critDMG_', 20], ['atk_', 5], ['eleMas', 20]]),
      mkArt('cr_c', 'circlet', 'critDMG_', [['critRate_', 10], ['atk_', 10], ['hp_', 5], ['eleMas', 20]]),
    ]
    const condOn = [{ src: 'all' as const, sheet: 'static', name: 'enemyFrozen', value: 1 }]

    const cryoFillers = [
      {
        character: { key: 'Barbara' as const, level: 90, ascension: 6 as const, constellation: 0, talent: { auto: 1, skill: 1, burst: 1 } },
        weapon: { key: 'ThrillingTalesOfDragonSlayers' as const, level: 90, ascension: 6 as const, refinement: 1 as const, location: 'Barbara' as const, lock: false },
      },
      {
        character: { key: 'Lisa' as const, level: 90, ascension: 6 as const, constellation: 0, talent: { auto: 1, skill: 1, burst: 1 } },
        weapon: { key: 'FavoniusCodex' as const, level: 90, ascension: 6 as const, refinement: 1 as const, location: 'Lisa' as const, lock: false },
      },
    ]
    const liveOff = evaluateLiveTeamSnapshot({ character: ganyu, weapon: amos, artifacts: arts, targetTag, teammates: [diona, ...cryoFillers], conditionals: [] })
    const liveOn = evaluateLiveTeamSnapshot({ character: ganyu, weapon: amos, artifacts: arts, targetTag, teammates: [diona, ...cryoFillers], conditionals: condOn })
    const optOn = optimizeArtifactsSync({
      character: ganyu,
      weapon: amos,
      allArtifacts: arts,
      targetTag,
      teammates: [diona, ...cryoFillers],
      conditionals: condOn,
      allowRainbow: true,
      topN: 1,
      statFilters: [{ tag: { qt: 'final', q: 'critRate_' }, value: 0.65, isMax: false }],
    })

    expect(liveOn.stats.critRate_ - liveOff.stats.critRate_).toBeCloseTo(0.15, 4)
    expect(optOn.builds.length).toBe(1)
    expect(optOn.builds[0]!.stats.critRate_).toBeCloseTo(liveOn.stats.critRate_, 4)
    expect(optOn.builds[0]!.targetValue).toBeCloseTo(liveOn.targetValue, 2)

    // Also verify Beta Cryo teammate (Anastasya) + Odette triggers Double Cryo +15% CRIT Rate for Vesna
    const betaPackPath = path.resolve(__dirname, '../../../../beta/pack.cjs')
    if (fs.existsSync(betaPackPath)) {
      const req = createRequire(import.meta.url)
      const mod = req(betaPackPath)
      registerBetaPack(mod?.default?.default ?? mod?.default ?? mod)
      try {
        const vesnaTarget = listCharacterFormulas('Vesna').find((f) => f.dim === 'dmg')!
        const vesna: ICharacter = { key: 'Vesna', level: 90, ascension: 6, constellation: 0, talent: { auto: 9, skill: 9, burst: 9 } }
        const vesnaWep: ICachedWeapon = { id: 'w_vesna_cryo', key: 'MistsplitterReforged', level: 90, ascension: 6, refinement: 1, location: 'Vesna', lock: false }
        const betaMates = [
          {
            character: { key: 'Anastasya' as CharacterKey, level: 90, ascension: 6 as const, constellation: 0, talent: { auto: 6, skill: 9, burst: 9 } },
            weapon: { key: 'Silverdawn' as WeaponKey, level: 90, ascension: 6 as const, refinement: 1 as const, location: 'Anastasya' as IWeapon['location'], lock: false },
          },
          {
            character: { key: 'Odette' as const, level: 90, ascension: 6 as const, constellation: 0, talent: { auto: 6, skill: 9, burst: 9 } },
            weapon: { key: 'MistsplitterReforged' as const, level: 90, ascension: 6 as const, refinement: 1 as const, location: 'Odette' as const, lock: false },
          },
          {
            character: { key: 'Barbara' as const, level: 90, ascension: 6 as const, constellation: 0, talent: { auto: 1, skill: 1, burst: 1 } },
            weapon: { key: 'ThrillingTalesOfDragonSlayers' as const, level: 90, ascension: 6 as const, refinement: 1 as const, location: 'Barbara' as const, lock: false },
          },
        ]
        const betaLiveOff = evaluateLiveTeamSnapshot({ character: vesna, weapon: vesnaWep, artifacts: arts, targetTag: vesnaTarget.tag, teammates: betaMates, conditionals: [] })
        const betaLiveOn = evaluateLiveTeamSnapshot({ character: vesna, weapon: vesnaWep, artifacts: arts, targetTag: vesnaTarget.tag, teammates: betaMates, conditionals: condOn })
        const betaOptOn = optimizeArtifactsSync({ character: vesna, weapon: vesnaWep, allArtifacts: arts, targetTag: vesnaTarget.tag, teammates: betaMates, conditionals: condOn, allowRainbow: true, topN: 1 })
        expect(betaLiveOn.stats.critRate_ - betaLiveOff.stats.critRate_).toBeCloseTo(0.15, 4)
        expect(betaOptOn.builds.length).toBe(1)
        expect(betaOptOn.builds[0]!.stats.critRate_).toBeCloseTo(betaLiveOn.stats.critRate_, 4)
      } finally {
        registerBetaPack(null)
      }
    }
  })
})


describe('v0.3.3: legal weapon inputs, uncapped CR display and target-specific set-swap balancing', () => {
  const char = (key: CharacterKey, constellation = 0): ICharacter => ({
    key, level: 90, ascension: 6, constellation, talent: { auto: 10, skill: 10, burst: 10 },
  })
  const weapon = (key: WeaponKey, location: IWeapon['location'] = ''): ICachedWeapon => ({
    id: `v033_${key}`, key, level: 90, ascension: 6, refinement: 1, location, lock: false,
  })
  const artifacts = (): ICachedArtifact[] => allArtifactSlotKeys.map((slotKey, i) => {
    const mainStatKey: MainStatKey = slotKey === 'flower' ? 'hp' : slotKey === 'plume' ? 'atk' : 'atk_'
    return {
      id: `v033_${slotKey}`, setKey: 'Adventurer', slotKey, level: 20, rarity: 5,
      mainStatKey, mainStatVal: getMainStatValue(mainStatKey, 5, 20), location: '', lock: false,
      unactivatedSubstats: [],
      substats: [
        { key: 'critRate_', value: 3.9, accurateValue: 3.9, rolls: [], efficiency: 0 },
        { key: 'critDMG_', value: 7.8, accurateValue: 7.8, rolls: [], efficiency: 0 },
      ],
    }
  })

  test('all ten 1/2-star weapons at 90/6 evaluate like 70/4 without mutating inputs; teammate and solver stay positive', () => {
    const sandrone = char('Sandrone', 2)
    const targetTag = listCharacterFormulas('Sandrone').find((f) => f.name === 'charged_beamStellarDmg')!.tag
    const lowKeys = Object.entries(getGameNames().weapons).filter(([, meta]) => meta.rarity <= 2).map(([key]) => key as WeaponKey)
    expect(lowKeys).toHaveLength(10)
    for (const key of lowKeys) {
      const invalid = weapon(key, 'Odette')
      const request = {
        character: sandrone, weapon: weapon('ATeaspoonOfTranscendence', 'Sandrone'),
        artifacts: artifacts(), targetTag,
        teammates: [{ character: char('Odette'), weapon: invalid }],
      }
      const live = evaluateLiveTeamSnapshot(request)
      const legal = evaluateCharacterBuild({ ...request, teammates: [{ character: char('Odette'), weapon: { ...invalid, level: 70, ascension: 4 } }] })
      expect(live.targetValue, key).toBeGreaterThan(0)
      expect(live.targetValue, key).toBeCloseTo(legal.targetValue, 5)
      expect(invalid.level).toBe(90)
      expect(invalid.ascension).toBe(6)
    }
    const request = {
      character: sandrone, weapon: weapon('ATeaspoonOfTranscendence', 'Sandrone'),
      targetTag, teammates: [{ character: char('Odette'), weapon: weapon('HuntersBow', 'Odette') }],
    }
    const result = optimizeArtifactsSync({ ...request, allArtifacts: artifacts(), allowRainbow: true, topN: 1 })
    expect(result.builds).toHaveLength(1)
    expect(result.builds[0]!.targetValue).toBeGreaterThan(0)
    const mainInvalid = weapon('ApprenticesNotes', 'Sandrone')
    expect(evaluateCharacterBuild({ ...request, weapon: mainInvalid, artifacts: artifacts() }).targetValue).toBeGreaterThan(0)
  })

  test('full 15% resonance CR remains visible above cap in buff impacts and received buffs; damage still caps', () => {
    const character = char('Ganyu')
    const targetTag = listCharacterFormulas('Ganyu').find((f) => f.name === 'charged_frostflake')!.tag
    const conditionals: Parameters<typeof evaluateCharacterBuild>[0]['conditionals'] = [
      { src: 'all', sheet: 'static', name: 'enemyFrozen', value: 1 },
    ]
    const request = {
      character, weapon: weapon('AmosBow', 'Ganyu'), artifacts: artifacts(), targetTag, conditionals,
      teammates: [
        { character: char('Diona'), weapon: weapon('FavoniusWarbow', 'Diona') },
        { character: char('Barbara'), weapon: weapon('ThrillingTalesOfDragonSlayers', 'Barbara') },
        { character: char('Lisa'), weapon: weapon('FavoniusCodex', 'Lisa') },
      ],
      customBuffs: { critRate_: 100 },
    }
    const live = evaluateLiveTeamSnapshot({
      ...request,
      probeConditionals: [{ key: 'v033_cryo', src: 'all', sheet: 'static', name: 'enemyFrozen', previewValue: 1 }],
    })
    expect(live.stats.critRate_).toBeCloseTo(1, 6)
    expect(live.stats.uncappedCritRate_).toBeGreaterThan(1)
    expect(live.buffImpacts.v033_cryo!.statDeltas.find((d) => d.stat === 'critRate_')!.delta).toBeCloseTo(0.15, 6)
    const sheet = evaluateFullDamageSheet(request)
    expect(sheet.receivedTeamBuffs.find((d) => d.stat === 'critRate_')!.delta).toBeCloseTo(0.15, 6)
    const moreCR = evaluateCharacterBuild({ ...request, customBuffs: { critRate_: 150 } })
    expect(moreCR.targetValue).toBeCloseTo(live.targetValue, 5)
  })

  test('EpochalAdvent conditional 40% target CR converts to 80% CD, supports all balance modes and overflow baseline', () => {
    const req = createRequire(import.meta.url)
    const mod = req(path.resolve(__dirname, '../../../../beta/pack.cjs'))
    registerBetaPack(mod?.default?.default ?? mod?.default ?? mod)
    try {
      const character = char('Odette')
      const targetTag = listCharacterFormulas('Odette').find((f) => f.name === 'skill_codaStellarconductDmg')!.tag
      const base = { character, weapon: weapon('FavoniusWarbow', 'Odette'), artifacts: artifacts(), targetTag }
      const baseStats = evaluateCharacterBuild(base).stats
      const customBuffs = { critRate_: (1 - (baseStats.uncappedCritRate_ ?? baseStats.critRate_)) * 100 }
      const candidate = (enabled: boolean) => ({
        id: 'epochal', kind: '4pc' as const, set4: 'EpochalAdvent' as ArtifactSetKey,
        conditionals: [{ src: '0' as const, sheet: 'EpochalAdvent', name: 'starfireActive', value: enabled ? 1 : 0 }],
      })
      const run = (rebalanceCrit: 'none' | 'match_cr' | 'optimal_1_2', enabled = true, extraCR = 0) =>
        compareArtifactSetSwaps({ ...base, customBuffs: { critRate_: customBuffs.critRate_ + extraCR },
          rebalanceCrit, candidates: [candidate(enabled)] })
      const on = run('match_cr').entries[0]!
      const off = run('match_cr', false).entries[0]!
      expect(on.rawCR - off.rawCR).toBeCloseTo(0.4, 5)
      expect(on.critRateAdjust).toBeCloseTo(-0.4, 5)
      expect(on.critDmgAdjust).toBeCloseTo(0.8, 5)
      expect(on.balancedCR).toBeCloseTo(1, 5)
      expect(on.balancedCD - on.rawCD).toBeCloseTo(0.8, 5)
      const unbalanced = run('none').entries[0]!
      expect(unbalanced.balancedCR).toBeCloseTo(1.4, 5)
      expect(unbalanced.critRateAdjust).toBe(0)
      const overflow = run('match_cr', true, 20)
      expect(overflow.baselineCR).toBeCloseTo(1.2, 5)
      expect(overflow.entries[0]!.balancedCR).toBeCloseTo(1, 5)
      const optimal = run('optimal_1_2').entries[0]!
      expect(optimal.balancedCR).toBeCloseTo(Math.max(0.05, Math.min(1, (2 * optimal.rawCR + optimal.rawCD) / 4)), 5)
      expect(2 * optimal.balancedCR + optimal.balancedCD).toBeCloseTo(2 * optimal.rawCR + optimal.rawCD, 5)
      // Element/variant-limited CR must not leak to Odette's regular physical charged hit.
      const ordinary = listCharacterFormulas('Odette').find((f) => f.name === 'charged')!.tag
      const normal = compareArtifactSetSwaps({ ...base, targetTag: ordinary, customBuffs, rebalanceCrit: 'none', candidates: [candidate(true)] })
      expect(normal.entries[0]!.rawCR).toBeCloseTo(1, 5)
    } finally {
      registerBetaPack(null)
    }
  })
})


describe('v0.3.3 Beta list conditional buff direction', () => {
  test('Anastasya Mercy blessing is active and displays +50% Stellar CD; explicit off states preview positive gains', () => {
    const req = createRequire(import.meta.url)
    const mod = req(path.resolve(__dirname, '../../../../beta/pack.cjs'))
    registerBetaPack(mod?.default?.default ?? mod?.default ?? mod)
    try {
      // The current pack calls 慈爱加护 "mercy" (not "charity"). Use its actual enum contract.
      expect(getCondCatalog().Anastasya!.blessing!.list).toContain('mercy')
      const character: ICharacter = { key: 'Sandrone', level: 90, ascension: 6, constellation: 2, talent: { auto: 10, skill: 9, burst: 10 } }
      const targetTag = listCharacterFormulas('Sandrone').find((f) => f.name === 'charged_beamStellarDmg')!.tag
      const weapon: IWeapon = { key: 'ATeaspoonOfTranscendence', level: 90, ascension: 6, refinement: 1, location: 'Sandrone', lock: false }
      const teammate = {
        character: { key: 'Anastasya' as CharacterKey, level: 90, ascension: 6 as const, constellation: 2, talent: { auto: 9, skill: 9, burst: 10 } },
        weapon: { key: 'Silverdawn' as WeaponKey, level: 90, ascension: 6 as const, refinement: 1 as const, location: 'Anastasya' as IWeapon['location'], lock: false },
      }
      const makeSnapshot = (value: string) => evaluateLiveTeamSnapshot({
        character, weapon, artifacts: [], targetTag, teammates: [teammate],
        conditionals: [
          { src: '1', sheet: 'Anastasya', name: 'blessing', value },
          { src: '1', sheet: 'Anastasya', name: 'qBuffActive', value: 1 },
        ],
        probeConditionals: [{ key: 'v033_blessing', src: '1', sheet: 'Anastasya', name: 'blessing', previewValue: 'none' }],
      })
      const on = makeSnapshot('mercy').buffImpacts.v033_blessing!
      expect(on.active).toBe(true)
      for (const stat of ['stellarconduct_critDMG_', 'stellarswirl_critDMG_']) {
        expect(on.statDeltas.find((d) => d.stat === stat)?.delta).toBeCloseTo(0.5, 6)
      }
      expect(on.statDeltas.find((d) => d.stat === 'stellarconduct_dmg_')!.delta).toBeGreaterThan(0)
      expect(on.targetDelta).toBeGreaterThan(0)
      expect(makeSnapshot('glory').buffImpacts.v033_blessing!.active).toBe(true)
      for (const value of ['none', '0', '']) {
        const off = evaluateLiveTeamSnapshot({
          character, weapon, artifacts: [], targetTag, teammates: [teammate],
          conditionals: [{ src: '1', sheet: 'Anastasya', name: 'blessing', value }],
          probeConditionals: [{ key: 'off', src: '1', sheet: 'Anastasya', name: 'blessing', previewValue: 'mercy' }],
        }).buffImpacts.off!
        expect(off.active).toBe(false)
        expect(off.statDeltas.find((d) => d.stat === 'stellarconduct_critDMG_')?.delta).toBeCloseTo(0.5, 6)
      }
    } finally {
      registerBetaPack(null)
    }
  })
})


describe('v0.4.0 data safety, localization and readable formulas', () => {
  const character = (key: CharacterKey): ICharacter => ({key,level:90,ascension:6,constellation:0,talent:{auto:9,skill:9,burst:9}})
  const weapon = (key: WeaponKey): IWeapon => ({key,level:90,ascension:6,refinement:1,location:'',lock:false})
  test('snapshots round-trip the complete Beta overlay; legacy snapshots preserve it; malformed Beta is rejected before backup', () => {
    const root=makeTempDir(), reg=new DatabaseRegistry(root)
    reg.openSlot('default')
    const overlay={artifacts:[{id:'beta_art',setKey:'beta_set'}],characters:[{key:'Vesna',talent:{auto:6,skill:8,burst:10}}],weapons:[{id:'beta_wep',key:'Silverdawn'}],liveArtLocations:{live_art:'Vesna'}} as any
    reg.saveSlotBetaOverlay('default',overlay)
    const snap=reg.createSnapshot('default','complete')
    reg.saveSlotBetaOverlay('default',{artifacts:[],characters:[],weapons:[],liveArtLocations:{}})
    expect(reg.restoreSnapshot('default',snap.id).betaRestored).toBe(true)
    expect(reg.getSlotBetaOverlay()).toEqual(overlay)
    const dir=path.join(root,'snapshots','default')
    const parsed=JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir,`${snap.id}.json.gz`))).toString())
    delete parsed.beta
    fs.writeFileSync(path.join(dir,'legacy.json.gz'),zlib.gzipSync(JSON.stringify(parsed)))
    expect(reg.restoreSnapshot('default','legacy').betaRestored).toBe(false)
    expect(reg.getSlotBetaOverlay()).toEqual(overlay)
    parsed.beta={...overlay,liveArtLocations:{live_art:123}}
    fs.writeFileSync(path.join(dir,'malformed.json.gz'),zlib.gzipSync(JSON.stringify(parsed)))
    const before=reg.listSnapshots('default').length
    expect(()=>reg.restoreSnapshot('default','malformed')).toThrow()
    expect(reg.listSnapshots('default')).toHaveLength(before)
    expect(reg.getSlotBetaOverlay()).toEqual(overlay)
  })
  test('every runtime formula and every list option, including single options and Beta, has Chinese text', () => {
    const req=createRequire(import.meta.url), mod=req(path.resolve(__dirname,'../../../../beta/pack.cjs'))
    registerBetaPack(mod?.default?.default??mod?.default??mod)
    try {
      const missing:string[]=[]
      for(const key of Object.keys(getGameNames().characters)) for(const f of listCharacterFormulas(key as CharacterKey)) {
        const label=getLocalizedFormulaName(f.sheet,f.name,'chs')
        if(!label || !/[\u4e00-\u9fff]/.test(label))missing.push(`${key}:${f.name}`)
      }
      expect(missing).toEqual([])
      const missingOptions:string[]=[]
      for(const [sheet,defs] of Object.entries(getCondCatalog()))for(const [name,def]of Object.entries(defs))for(const opt of def.list??[]) {
        if(Number.isFinite(Number(opt)))continue
        if(!/[\u4e00-\u9fff]/.test(def.optionLabels?.[opt]?.chs??''))missingOptions.push(`${sheet}:${name}:${opt}`)
      }
      expect(missingOptions).toEqual([])
    } finally {registerBetaPack(null)}
  })
  test('ordinary, vaporize and Beta stellar breakdowns reproduce exact damage and use localized titles', () => {
    const mod=createRequire(import.meta.url)(path.resolve(__dirname,'../../../../beta/pack.cjs'))
    registerBetaPack(mod?.default?.default??mod?.default??mod)
    try {
      const cases=[['Diluc','normal_0','DullBlade','none'],['Diluc','skill_first','DullBlade','vaporize'],['Vesna','skill_sword2SpiritStellarswirlDmg','DullBlade','none']] as const
      for(const [key,name,wep,reaction]of cases){
        const target=listCharacterFormulas(key).find(f=>f.name===name)!
        expect(target,`${key}:${name}`).toBeTruthy()
        const request={character:character(key),weapon:weapon(wep),artifacts:[],targetTag:target.tag,reaction}
        const result=inspectFormulaDebug(request)
        expect(result.title).toMatch(/[\u4e00-\u9fff]/)
        expect(result.title).not.toContain(name)
        expect(result.readable!.steps.length,`${key}:${name}`).toBeGreaterThan(2)
        expect(result.readable!.recomposedValue).toBeCloseTo(result.value,5)
        expect(result.value).toBeCloseTo(evaluateCharacterBuild(request).targetValue,5)
        if(key==='Vesna')expect(result.readable!.steps.some(s=>s.label==='敌人防御')).toBe(false)
      }
    }finally{registerBetaPack(null)}
  })
  test('main one-star weapon solver matches legal level 70 live evaluation', () => {
    const reg=new DatabaseRegistry(makeTempDir()), {db}=reg.openSlot('default')
    for(const slotKey of allArtifactSlotKeys)db.arts.new(sampleArtifact({slotKey,mainStatKey:slotKey==='flower'?'hp':slotKey==='plume'?'atk':'atk_',substats:[{key:'critRate_',value:10.5},{key:'critDMG_',value:21},{key:'enerRech_',value:11.7},{key:'eleMas',value:21}]}))
    const allArtifacts=db.arts.values
    expect(allArtifacts).toHaveLength(5)
    const targetTag=listCharacterFormulas('Diluc').find(f=>f.name==='skill_first')!.tag
    const input={character:character('Diluc'),weapon:{...weapon('DullBlade'),id:'v040_main'},targetTag,allArtifacts,allowRainbow:true,topN:1}
    const result=optimizeArtifactsSync(input)
    expect(result.builds).toHaveLength(1)
    const live=evaluateCharacterBuild({...input,weapon:{...input.weapon,level:70,ascension:4},artifacts:allArtifacts})
    expect(result.builds[0]!.targetValue).toBeCloseTo(live.targetValue,5)
    expect(input.weapon.level).toBe(90)
  })
})


describe('v0.4.0 trigger cards: scoped buffs stay separate from the generic panel', () => {
  const char = (key: CharacterKey, constellation = 0): ICharacter => ({key,level:90,ascension:6,constellation,talent:{auto:9,skill:9,burst:9}})
  const weapon = (key: CharacterKey): IWeapon => ({key:({sword:'DullBlade',claymore:'WasterGreatsword',polearm:'BeginnersProtector',bow:'HuntersBow',catalyst:'ApprenticesNotes'} as const)[getGameNames().characters[key]!.weaponType],level:70,ascension:4,refinement:1,location:'',lock:false})
  type Cond = NonNullable<Parameters<typeof evaluateLiveTeamSnapshot>[0]['conditionals']>[number]
  const cond = (sheet:string,name:string,value:number|string):Cond => ({src:'1',sheet,name,value})
  const cases: Array<{support:CharacterKey; main:CharacterKey; formula:string; constellation:number; name:string; value:number|string; base?:Cond[]; extras?:CharacterKey[]; expected:Record<string,number>}> = [
    {support:'Illuga',main:'Zibai',formula:'skill_stride2Dmg',constellation:6,name:'a1AfterSkillBurst',value:1,expected:{geo_critRate_:0.1,geo_critDMG_:0.3,eleMas:80}},
    {support:'Illuga',main:'Zibai',formula:'skill_stride2Dmg',constellation:0,name:'a1AfterSkillBurst',value:1,expected:{geo_critRate_:0.05,geo_critDMG_:0.1,eleMas:50}},
    {support:'Faruzan',main:'Jean',formula:'skill',constellation:6,name:'c6Crit',value:1,base:[cond('Faruzan','burstBenefit',1)],expected:{anemo_critDMG_:0.4}},
    {support:'Gorou',main:'Zibai',formula:'skill_shift1Dmg',constellation:6,name:'afterSkillBurst',value:'afterSkillBurst',expected:{geo_critDMG_:0.2}},
    {support:'KujouSara',main:'RaidenShogun',formula:'burst',constellation:6,name:'c6',value:'c6',base:[cond('KujouSara','TenguJuuraiAmbush','TenguJuuraiAmbush')],expected:{electro_critDMG_:0.6}},
    {support:'Mika',main:'Eula',formula:'normal_0',constellation:6,name:'c6Crit',value:1,base:[cond('Mika','inSoulwind',1)],expected:{physical_critDMG_:0.6}},
    {support:'Shenhe',main:'Kaeya',formula:'skill',constellation:2,name:'asc1',value:'field',expected:{cryo_critDMG_:0.15,cryo_dmg_:0.15}},
    {support:'Escoffier',main:'Kaeya',formula:'skill',constellation:1,name:'c1AfterSkillBurst',value:1,extras:['Barbara','Xingqiu'],expected:{cryo_critDMG_:0.6}},
    {support:'Columbina',main:'Zibai',formula:'skill_stride2Dmg',constellation:6,name:'c6Lunarcrystallize',value:'lunarcrystallize',expected:{geo_critDMG_:0.8}},
    {support:'YunJin',main:'Kaeya',formula:'normal_0',constellation:6,name:'skill',value:1,expected:{normal_dmgInc:509.0813391358801,normal_dmg_:0.15,atkSPD_:0.12}},
    {support:'Shenhe',main:'Kaeya',formula:'skill',constellation:6,name:'quill',value:'quill',expected:{cryo_dmgInc:575.327067400374}},
    {support:'Illuga',main:'Zibai',formula:'skill_shift1Dmg',constellation:6,name:'burstSong',value:1,expected:{geo_dmgInc:77.952,lunarcrystallize_dmgInc:525.9264}},
    {support:'Jean',main:'Kaeya',formula:'normal_0',constellation:2,name:'c2',value:1,expected:{atkSPD_:0.15,moveSPD_:0.15}},
    {support:'Dahlia',main:'Kaeya',formula:'normal_0',constellation:2,name:'c2BurstConsumed',value:1,expected:{shield_:0.25}},
    {support:'Diona',main:'Kaeya',formula:'normal_0',constellation:6,name:'Constellation6',value:'lower',expected:{incHeal_:0.3}},
    {support:'Candace',main:'Kaeya',formula:'normal_0',constellation:0,name:'afterBurst',value:1,expected:{elemental_normal_dmg_:0.2674244721258}},
  ]
  for(const c of cases) test(`${c.support} C${c.constellation}: ${c.name} shows every applicable scoped effect`,()=>{
    const request={character:char(c.main),weapon:weapon(c.main),artifacts:[],targetTag:listCharacterFormulas(c.main).find(f=>f.name===c.formula&&f.dim==='dmg')!.tag,
      teammates:[{character:char(c.support,c.constellation),weapon:weapon(c.support)},...(c.extras??[]).map(key=>({character:char(key),weapon:weapon(key)}))],
      probeConditionals:[{key:'p',src:'1' as const,sheet:c.support,name:c.name,previewValue:c.value}]}
    const base=c.base??[],active=[...base,cond(c.support,c.name,c.value)]
    const on=evaluateLiveTeamSnapshot({...request,conditionals:active})
    const off=evaluateLiveTeamSnapshot({...request,conditionals:base})
    expect(on.buffImpacts.p!.active).toBe(true)
    expect(off.buffImpacts.p!.active).toBe(false)
    for(const [stat,value] of Object.entries(c.expected)){
      expect(on.buffImpacts.p!.statDeltas.find(d=>d.stat===stat)?.delta,stat).toBeCloseTo(value,5)
      expect(off.buffImpacts.p!.statDeltas.find(d=>d.stat===stat)?.delta,stat+' preview').toBeCloseTo(value,5)
    }
    expect(new Set(on.buffImpacts.p!.statDeltas.map(d=>d.stat)).size).toBe(on.buffImpacts.p!.statDeltas.length)
    expect(on.stats.critRate_).toBeCloseTo(off.stats.critRate_,8)
    expect(on.stats.critDMG_).toBeCloseTo(off.stats.critDMG_,8)
    // Trigger-card collection must not change any calculation or generic panel field.
    const withoutProbes=evaluateLiveTeamSnapshot({...request,conditionals:active,probeConditionals:[]})
    expect(on.stats).toEqual(withoutProbes.stats)
    if(c.support==='Illuga' && c.name==='a1AfterSkillBurst') expect(on.targetValue).toBeCloseTo(c.constellation===6?5927.540530064382:5149.613448283199,5)
    expect(on.targetValue).toBeCloseTo(withoutProbes.targetValue,8)
    expect(on.buffImpacts.p!.statDeltas.filter(d=>d.stat.startsWith('elemental_'))).toHaveLength(c.support==='Candace'?1:0)
    if(c.support==='Candace')expect(on.buffImpacts.p!.statDeltas.filter(d=>d.stat.endsWith('_normal_dmg_'))).toHaveLength(1)
  })
  test('generic and elemental crit bonuses are not repeated as move-specific or compound bonuses',()=>{
    const request={character:char('Zibai'),weapon:weapon('Zibai'),artifacts:[],targetTag:listCharacterFormulas('Zibai').find(f=>f.name==='skill_stride2Dmg')!.tag,
      teammates:[{character:char('Illuga',6),weapon:weapon('Illuga')}],customBuffs:{critRate_:20,critDMG_:40},
      conditionals:[cond('Illuga','a1AfterSkillBurst',1)],probeConditionals:[{key:'p',src:'1' as const,sheet:'Illuga',name:'a1AfterSkillBurst',previewValue:1}]}
    const result=evaluateLiveTeamSnapshot(request)
    expect(result.buffImpacts.p!.statDeltas.map(d=>d.stat).sort()).toEqual(['eleMas','geo_critDMG_','geo_critRate_'])
    expect(result.stats.uncappedCritRate_).toBeCloseTo(0.25,8)
    expect(result.stats.critDMG_).toBeCloseTo(1.284,8)
    // CR/CD from the actual damage ratios include the scoped bonus, while the panel remains generic.
    const vals=(['avg','crit','nonCrit'] as const).map(critMode=>evaluateCharacterBuild({...request,critMode}).targetValue)
    const actualCD=vals[1]!/vals[2]!-1, actualCR=(vals[0]!/vals[2]!-1)/actualCD
    expect(actualCR).toBeCloseTo(0.35,8)
    expect(actualCD).toBeCloseTo(1.584,8)
  })
})


describe('shared character defaults and equipping across teams',()=>{
  const profile:ICharacter={key:'Noelle',level:90,ascension:6,constellation:6,talent:{auto:8,skill:9,burst:10}}
  const member={charKey:'Noelle',level:80,ascension:5 as const,constellation:0,talentAuto:6,talentSkill:6,talentBurst:6,weaponKey:'Whiteblind',weaponLevel:80,refinement:1,set4:'EchoesOfAnOffering',setMode:'manual' as const,useDbEquipment:true,statOverrides:{def:9999}}
  const team=(id:string,updatedAt:string,con=0):SavedTeamPreset=>({id,name:id,updatedAt,charKey:'Noelle',charLevel:80,charAscension:5,constellation:con,talentAuto:6,talentSkill:6,talentBurst:6,weaponKey:'Whiteblind',weaponLevel:80,refinement:1,slot0Set4:'EchoesOfAnOffering',slot0SetMode:'manual',slot0UseDbEquipment:true,slot0StatOverrides:{def:9999},rosterSlots:[{...member,constellation:con},null,null,null],teammates:[{...member,constellation:con}],activeMember:'0',targetMode:'single',selectedFormulaId:'',reaction:'none',multiOptFrames:[],critMode:'avg',enemyLevel:100,enemyRes:10,condValues:{'slot0:Noelle:burst':1},customBuffs:{atk_:10}})
  test('existing character library wins over old teams; missing records use the most recent saved team',()=>{
    const old=team('old','2026-01-01',0),recent=team('recent','2026-02-01',4)
    expect(resolveCharacterDefaults('Noelle',[profile],[old,recent])).toEqual(profile)
    expect(resolveCharacterDefaults('Noelle',[],[old,recent])?.constellation).toBe(4)
    expect(old.constellation).toBe(0)
    const low={...recent,rosterSlots:[{...member,level:20,ascension:undefined}]}
    expect(resolveCharacterDefaults('Noelle',[],[low])?.ascension).toBe(0)
    const traveler={...profile,key:'TravelerAnemo' as CharacterKey}
    expect(resolveCharacterDefaults('TravelerGeo',[traveler],[])).toBeUndefined()
  })
  test('adopts legacy team profiles once with a snapshot, then never lets a newly loaded old team overwrite edits',()=>{
    const reg=new DatabaseRegistry(makeTempDir()),slot='default'
    const {db,storage}=reg.openSlot(slot)
    db.chars.set('Noelle',{...profile,constellation:0})
    reg.saveSlot(slot,db,storage)
    fs.writeFileSync(reg.teamsFilePath(slot),JSON.stringify([team('old','2026-01-01',0),team('recent','2026-02-01',6)]))
    reg.adoptSharedCharacterDefaults(slot,new Set(['Noelle']))
    expect(reg.openSlot(slot).db.chars.get('Noelle')?.constellation).toBe(6)
    expect(reg.listSnapshots(slot).filter(s=>s.reason==='pre_shared_character_defaults')).toHaveLength(1)
    const edited={...profile,level:80,constellation:2,talent:{auto:4,skill:5,burst:6}}
    const opened=reg.openSlot(slot);opened.db.chars.set('Noelle',edited);reg.saveSlot(slot,opened.db,opened.storage)
    reg.syncCharacterTeams(slot,'Noelle',{profile:edited})
    expect(reg.listTeams(slot).every(t=>t.constellation===2&&t.rosterSlots![0]!.talentBurst===6&&t.teammates[0]!.level===80)).toBe(true)
    reg.saveTeam(team('late-old','2026-12-01',0))
    reg.adoptSharedCharacterDefaults(slot,new Set(['Noelle']))
    expect(reg.openSlot(slot).db.chars.get('Noelle')?.constellation).toBe(2)
    expect(reg.listSnapshots(slot).filter(s=>s.reason==='pre_shared_character_defaults')).toHaveLength(1)
  })
  test('equipping clears every old set override while preserving team buffs, profile and saved build history',()=>{
    const reg=new DatabaseRegistry(makeTempDir())
    const first=team('a','2026-01-01'),second=team('b','2026-02-01')
    second.rosterSlots![3]={...member,charKey:'Ganyu',set4:'BlizzardStrayer'}
    reg.saveTeam(first);reg.saveTeam(second)
    const before=JSON.stringify(reg.listTeams())
    reg.saveBuild({id:'history',name:'旧配装',charKey:'Noelle',weaponKey:'Whiteblind',weaponLevel:80,refinement:1,artifactIds:{flower:'old_flower',plume:'old_plume',sands:'old_sands',goblet:'old_goblet',circlet:'old_circlet'}})
    const history=JSON.stringify(reg.listBuilds())
    reg.createSnapshot('default','before_equip')
    reg.syncCharacterTeams('default','Noelle',{equipped:true})
    for(const t of reg.listTeams()){
      expect(t.slot0Set4).toBe('');expect(t.slot0SetMode).toBe('equipped');expect(t.slot0StatOverrides).toBeUndefined()
      expect(t.rosterSlots![0]).toMatchObject({set4:'',setMode:'equipped',useDbEquipment:true,constellation:0})
      expect(t.rosterSlots![0]!.statOverrides).toBeUndefined()
      expect(t.teammates[0]!.set4).toBe('')
      expect(t.condValues).toEqual(first.condValues);expect(t.customBuffs).toEqual(first.customBuffs)
    }
    expect(reg.listTeams().find(t=>t.id==='b')!.rosterSlots![3]!.set4).toBe('BlizzardStrayer')
    expect(JSON.stringify(reg.listBuilds())).toBe(history)
    const snap=reg.listSnapshots('default').find(s=>s.reason==='before_equip')!
    reg.restoreSnapshot('default',snap.id)
    expect(JSON.stringify(reg.listTeams())).toBe(before)
  })
  test('shared profile and equipment changes are isolated by account and preserve unavailable Beta profiles',()=>{
    const reg=new DatabaseRegistry(makeTempDir()),other=reg.createSlot('other')
    reg.saveTeam(team('a','2026-01-01'),'default');reg.saveTeam(team('b','2026-01-01'),other.id)
    reg.syncCharacterTeams('default','Noelle',{profile,equipped:true})
    expect(reg.listTeams(other.id)[0]!.constellation).toBe(0)
    expect(reg.listTeams(other.id)[0]!.slot0Set4).toBe('EchoesOfAnOffering')
    const beta=syncTeamCharacter(team('beta','2026-01-01'),'Noelle',{profile:{...profile,key:'Anastasya' as CharacterKey}})
    beta.charKey='Anastasya';beta.rosterSlots=[];beta.teammates=[];beta.constellation=6
    reg.saveTeam(beta)
    reg.adoptSharedCharacterDefaults('default',new Set(['Noelle']))
    expect(reg.getSlotBetaOverlay().characters).toHaveLength(0)
    reg.adoptSharedCharacterDefaults('default',new Set(['Noelle','Anastasya']))
    expect(reg.getSlotBetaOverlay().characters.find(c=>c.key===('Anastasya' as CharacterKey))?.constellation).toBe(6)
  })
})


describe('v0.4.1 exclusions and weapon comparison',()=>{
  const character:ICharacter={key:'RaidenShogun',level:90,ascension:6,constellation:0,talent:{auto:9,skill:9,burst:9}}
  const weapon:ICachedWeapon={id:'w',key:'EngulfingLightning',level:90,ascension:6,refinement:1,location:'RaidenShogun',lock:false}
  const arts=():ICachedArtifact[]=>allArtifactSlotKeys.map((slotKey,i)=>({id:`wcmp_${slotKey}`,unactivatedSubstats:undefined,slotKey,setKey:'EmblemOfSeveredFate',rarity:5,level:20,mainStatKey:slotKey==='flower'?'hp':slotKey==='plume'?'atk':slotKey==='goblet'?'electro_dmg_':slotKey==='circlet'?'critDMG_':'atk_',mainStatVal:0,location:'RaidenShogun',lock:false,substats:[{key:'critRate_',value:10,accurateValue:10,rolls:[],efficiency:0},...(i===4?[]:[{key:'critDMG_' as const,value:20,accurateValue:20,rolls:[],efficiency:0}]),{key:'hp_',value:5,accurateValue:5,rolls:[],efficiency:0},{key:'eleMas',value:20,accurateValue:20,rolls:[],efficiency:0}]}))
  const base=()=>({character,weapon,artifacts:arts(),targetTag:listCharacterFormulas('RaidenShogun').find(f=>f.name==='burst')!.tag})
  test('single IDs exclude candidates, restore correctly, and never change the equipped baseline',()=>{
    const request=base(),better={...request.artifacts[0]!,id:'better_flower',substats:request.artifacts[0]!.substats.map(s=>s.key==='critDMG_'?{...s,value:40,accurateValue:40}:s),location:'' as const}
    const input={...request,allArtifacts:[...request.artifacts,better],allowRainbow:true,topN:1}
    const first=optimizeArtifactsSync(input)
    expect(first.builds[0]!.artifactIds.flower).toBe(better.id)
    const excluded=optimizeArtifactsSync({...input,excludeArtifactIds:[better.id,'removed_id']})
    expect(excluded.builds[0]!.artifactIds.flower).toBe('wcmp_flower')
    expect(excluded.baselineValue).toBeCloseTo(first.baselineValue!,6)
    expect(optimizeArtifactsSync({...input,excludeArtifactIds:[]}).builds[0]!.artifactIds.flower).toBe(better.id)
    const empty=optimizeArtifactsSync({...input,excludeArtifactIds:['wcmp_flower',better.id]})
    expect(empty.builds).toEqual([]);expect(empty.baselineValue).toBeCloseTo(first.baselineValue!,6)
  })
  test('exclusion IDs round-trip by team and remain account-local',()=>{
    const reg=new DatabaseRegistry(makeTempDir()),other=reg.createSlot('other')
    reg.saveTeam({id:'exclude',name:'exclude',teammates:[],excludeArtifactIds:['a','b']} as any,'default')
    expect(reg.listTeams('default')[0]!.excludeArtifactIds).toEqual(['a','b'])
    expect(reg.listTeams(other.id)).toEqual([])
    const snap=reg.createSnapshot('default','ids');reg.saveTeam({...reg.listTeams('default')[0]!,excludeArtifactIds:[]},'default')
    reg.restoreSnapshot('default',snap.id);expect(reg.listTeams('default')[0]!.excludeArtifactIds).toEqual(['a','b'])
  })
  test('artifact-only balancing preserves each piece CV, main stats, other substats and slot limits',()=>{
    const input=arts(),before=JSON.stringify(input)
    for(const fraction of [0,0.37,1])for(const [i,a]of rebalanceArtifactCrit(input,fraction).entries()){
      const original=input[i]!,cv=(art:ICachedArtifact)=>art.substats.reduce((n,s)=>n+(s.key==='critRate_'?2*s.value:s.key==='critDMG_'?s.value:0),0)
      expect(cv(a)).toBeCloseTo(cv(original),7)
      expect(a.mainStatKey).toBe(original.mainStatKey);expect(a.setKey).toBe(original.setKey)
      expect(a.substats.filter(s=>s.key!=='critRate_'&&s.key!=='critDMG_')).toEqual(original.substats.filter(s=>s.key!=='critRate_'&&s.key!=='critDMG_'))
      expect(a.substats.length).toBeLessThanOrEqual(4)
      expect(a.substats.some(s=>s.key===a.mainStatKey)).toBe(false)
    }
    expect(JSON.stringify(input)).toBe(before)
  })
  test('raw weapon swap matches direct engine evaluation; old weapon conditions are removed and ER requirement is exposed',()=>{
    const input={...base(),conditionals:[{src:'0' as const,sheet:'EngulfingLightning',name:'passive',value:1}]}
    const candidate={id:'catch',weapon:{...weapon,key:'TheCatch' as WeaponKey},conditionals:[]}
    const before=JSON.stringify(input),result=compareWeapons({...input,candidates:[candidate],minimumER:999})
    const direct=evaluateCharacterBuild({...input,weapon:candidate.weapon,conditionals:[]})
    expect(result.entries[0]!.rawValue).toBeCloseTo(direct.targetValue,6)
    expect(result.entries[0]!.balancedValue).toBeGreaterThanOrEqual(result.entries[0]!.rawValue-1e-6)
    expect(result.entries[0]!.meetsER).toBe(false)
    expect(result.baseline.balancedValue).toBeGreaterThanOrEqual(result.baseline.rawValue-1e-6)
    expect(JSON.stringify(input)).toBe(before)
    const entry=result.entries[0]!
    expect(entry.balancedDeltaPct).toBeCloseTo((entry.balancedValue/result.baseline.balancedValue-1)*100,6)
  })
  test('weapon and custom critical stats cannot be converted when no artifact budget exists',()=>{
    const input={...base(),artifacts:[],customBuffs:{critRate_:200,critDMG_:30}}
    const result=compareWeapons({...input,candidates:[{id:'catch',weapon:{...weapon,key:'TheCatch'}}]})
    for(const e of [result.baseline,...result.entries]){
      expect(e.balancedValue).toBeCloseTo(e.rawValue,6)
      expect(e.balancedCR).toBeCloseTo(e.rawCR,6);expect(e.balancedCD).toBeCloseTo(e.rawCD,6)
      expect(e.balancedArtifacts).toEqual([])
    }
  })
  test('weapon comparison preserves weighted rotation frames and reaction settings',()=>{
    const input=base(),tag=input.targetTag
    const frames=[{id:'one',tag,multiplier:2,reaction:'none' as const},{id:'two',tag,multiplier:3,reaction:'aggravate' as const}]
    const candidate={id:'catch',weapon:{...weapon,key:'TheCatch' as WeaponKey}}
    const request={...input,artifacts:[],frames,enemy:{level:100,resistance:0.1},candidates:[candidate]}
    const result=compareWeapons(request)
    const direct=evaluateCharacterBuild({...request,weapon:candidate.weapon})
    expect(result.entries[0]!.rawValue).toBeCloseTo(direct.targetValue,6)
    expect(result.entries[0]!.balancedValue).toBeCloseTo(direct.targetValue,6)
    expect(direct.targetValue).toBeGreaterThan(evaluateCharacterBuild({...input,artifacts:[],weapon:candidate.weapon}).targetValue)
  })
  test('rejects wrong weapon types and respects legal low-star levels',()=>{
    expect(()=>compareWeapons({...base(),candidates:[{id:'wrong',weapon:{...weapon,key:'DullBlade'}}]})).toThrow(/类型/)
    const result=compareWeapons({...base(),candidates:[{id:'low',weapon:{...weapon,key:'BeginnersProtector'}}]})
    expect(result.entries[0]!.weapon.level).toBe(70);expect(result.entries[0]!.weapon.ascension).toBe(4)
  })
})


describe('v0.4.2 explicit artifact activation and magic qualification',()=>{
  const char=(key:CharacterKey):ICharacter=>({key,level:90,ascension:6,constellation:6,talent:{auto:9,skill:9,burst:9}})
  const wep=(key:WeaponKey):IWeapon=>({key,level:90,ascension:6,refinement:1,location:'',lock:false})
  const arts=(setKey:ArtifactSetKey):ICachedArtifact[]=>allArtifactSlotKeys.map((slotKey,i)=>({id:`042_${i}`,setKey,slotKey,rarity:5,level:20,mainStatKey:slotKey==='flower'?'hp':slotKey==='plume'?'atk':'atk_',mainStatVal:0,substats:[],unactivatedSubstats:undefined,location:'',lock:false}))
  test('all catalog sets have manual combat defaults off, including dynamic Beta definitions',()=>{
    const catalog=getCondCatalog()
    for(const setKey of Object.keys(getGameNames().artifactSets)){
      expect(buildDefaultSetConditionals(setKey,catalog)).toEqual([])
      expect(artifactConditionDefs(setKey,catalog).every(d=>d.kind==='art'&&!d.name.startsWith('override'))).toBe(true)
    }
    expect(getCondCatalog().Durin!.lockHomework!.label.chs).toContain('魔女课业')
    expect(getCondCatalog().Durin!.c2Cryo!.label.chs).toContain('融化')
    expect(getCondCatalog().Durin!.a1WhiteGeo!.section).toBe('passive1')
  })
  test('traveler aliases merge by element and preserve different elemental talents',()=>{
    for(const ele of ['Anemo','Geo','Electro','Dendro','Hydro','Pyro','Cryo'])for(const sex of ['M','F']){
      expect(normalizeTravelerKey(`Traveler${ele}${sex}`)).toBe(`Traveler${ele}`)
      expect(isSelectableCharacterKey(`Traveler${ele}${sex}`)).toBe(false)
      expect(isSelectableCharacterKey(`Traveler${ele}`)).toBe(true)
    }
    const old={...char('TravelerGeoM' as CharacterKey),talent:{auto:2,skill:3,burst:4}}
    expect(resolveCharacterDefaults('TravelerGeo',[old],[])?.talent).toEqual(old.talent)
    expect(resolveCharacterDefaults('TravelerAnemo',[old],[])).toBeUndefined()
  })
  test('qualified unique members determine magic status; unopened and removed members do not count',()=>{
    expect(MAGIC_QUALIFICATION_CONDITIONS.Durin).toBe('lockHomework')
    expect(MAGIC_QUALIFICATION_CONDITIONS.Qiqi).toBeUndefined()
    const a={charKey:'Durin',qualificationValue:1},b={charKey:'Fischl',qualificationValue:1}
    expect(getMagicTeamStatus([a,a]).count).toBe(1)
    expect(getMagicTeamStatus([a,{...b,qualificationValue:0}]).active).toBe(false)
    expect(getMagicTeamStatus([a,b]).active).toBe(true)
    expect(getMagicTeamStatus([a]).active).toBe(false)
  })
  test('Sky, Obsidian and Hunter never gain conditional CR without explicit activation',()=>{
    const c=char('RaidenShogun'),weapon=wep('TheCatch'),targetTag=listCharacterFormulas(c.key).find(f=>f.name==='burst')!.tag
    for(const [set,name] of [['NightOfTheSkysUnveiling','4GleamingMoon'],['ObsidianCodex','4NightsoulConsume'],['MarechausseeHunter','stacks']] as const){
      const request={character:c,weapon,artifacts:arts(set),targetTag}
      const inactive=evaluateLiveTeamSnapshot(request)
      expect(inactive.stats.uncappedCritRate_).toBeCloseTo(.05,6)
      // Use the actual numeric stack key from the catalog rather than assume a specific upstream name.
      const def=set==='MarechausseeHunter'?Object.values(getCondCatalog()[set]!).find(d=>d.type==='num')!:getCondCatalog()[set]![name]!
      const active=evaluateLiveTeamSnapshot({...request,conditionals:[{src:'0',sheet:set,name:def.name,value:def.type==='num'?3:1}],teammates:set==='NightOfTheSkysUnveiling'?[{character:char('Columbina'),weapon:wep('FavoniusCodex')},{character:char('Illuga'),weapon:wep('FavoniusLance')}]:undefined})
      expect(active.stats.uncappedCritRate_).toBeGreaterThan(inactive.stats.uncappedCritRate_!)
    }
  })
  test('Scroll reaction selections give only corresponding elements and distinguish Nightsoul tiers',()=>{
    expect(scrollConditionsForReactions([{id:'vaporize',nightsoul:false}],'pyro')).toEqual({react_hydro:1})
    expect(scrollConditionsForReactions([{id:'vaporize',nightsoul:true},{id:'melt',nightsoul:false}],'pyro')).toEqual({react_hydro:1,nightsoul_hydro:1,react_cryo:1})
    expect(scrollConditionsForReactions([{id:'vaporize',nightsoul:true}],'geo')).toEqual({})
    const request={character:char('Diluc'),weapon:wep('FavoniusGreatsword'),artifacts:arts('ScrollOfTheHeroOfCinderCity'),targetTag:listCharacterFormulas('Diluc').find(f=>f.tag.q==='dmg')!.tag}
    const base=evaluateCharacterBuild(request).stats
    for(const [ns,amount] of [[false,.12],[true,.4]] as const){
      const map=scrollConditionsForReactions([{id:'vaporize',nightsoul:ns}],'pyro')
      const stats=evaluateCharacterBuild({...request,conditionals:Object.entries(map).map(([name,value])=>({src:'0' as const,sheet:'ScrollOfTheHeroOfCinderCity',name,value}))}).stats
      expect(stats.pyro_dmg_-base.pyro_dmg_).toBeCloseTo(amount,6)
      expect(stats.hydro_dmg_-base.hydro_dmg_).toBeCloseTo(amount,6)
      expect(stats.cryo_dmg_).toBeCloseTo(base.cryo_dmg_,6)
    }
  })
  test('Celestial Gift upgrades from 20 to 40 percent with two qualified members; skill trigger remains manual',()=>{
    const request={character:char('Klee'),weapon:wep('FavoniusCodex'),artifacts:arts('CelestialGift'),targetTag:listCharacterFormulas('Klee').find(f=>f.tag.q==='dmg')!.tag,teammates:[{character:char('Sucrose'),weapon:wep('FavoniusCodex')}]}
    const evaluate=(conditions:ConditionalInput[])=>evaluateCharacterBuild({...request,conditionals:conditions}).stats
    const base=evaluate([]),one:ConditionalInput[]=[{src:'0',sheet:'Klee',name:'lockHomework',value:1},{src:'0',sheet:'CelestialGift',name:'set4',value:1}]
    expect(evaluate(one).pyro_dmg_-base.pyro_dmg_).toBeCloseTo(.2,6)
    const two=[...one,{src:'1' as const,sheet:'Sucrose',name:'lockHomework',value:1}]
    expect(evaluate(two).pyro_dmg_-base.pyro_dmg_).toBeCloseTo(.4,6)
    expect(evaluate(two.filter(c=>c.sheet!=='CelestialGift')).pyro_dmg_).toBeCloseTo(base.pyro_dmg_,6)
  })
  test('solver ranks real candidate sets exactly like independent exhaustive evaluation with manual conditions and magic tiers',()=>{
    const request={character:char('Klee'),weapon:wep('FavoniusCodex'),targetTag:listCharacterFormulas('Klee').find(f=>f.tag.q==='dmg')!.tag,teammates:[{character:char('Sucrose'),weapon:wep('FavoniusCodex')}]}
    const first=arts('CelestialGift'),second=arts('GladiatorsFinale').map((a,i)=>({...a,id:`other_${i}`,substats:[{key:'critRate_' as const,value:3,accurateValue:3,rolls:[],efficiency:0}]}))
    for(const on of [false,true]){
      const conditionals:ConditionalInput[]=on?[{src:'0',sheet:'Klee',name:'lockHomework',value:1},{src:'1',sheet:'Sucrose',name:'lockHomework',value:1},{src:'0',sheet:'CelestialGift',name:'set4',value:1}]:[]
      let maximum=0
      for(let mask=0;mask<32;mask++)maximum=Math.max(maximum,evaluateCharacterBuild({...request,conditionals,artifacts:first.map((a,i)=>(mask&(1<<i))?second[i]!:a)}).targetValue)
      const result=optimizeArtifactsSync({...request,weapon:{...request.weapon,id:'oracle_weapon'},conditionals,allArtifacts:[...first,...second],allowRainbow:true,topN:1})
      expect(result.builds[0]!.targetValue).toBeCloseTo(maximum,5)
    }
  })
  test('Durin C2 requires selected reaction elements and does not grant all elemental bonuses',()=>{
    const request={character:char('Durin'),weapon:wep('FavoniusGreatsword'),artifacts:[],targetTag:listCharacterFormulas('Durin').find(f=>f.tag.q==='dmg')!.tag}
    const base=evaluateCharacterBuild(request).stats
    const active=evaluateCharacterBuild({...request,conditionals:[{src:'0',sheet:'Durin',name:'c2AfterBurst',value:1},{src:'0',sheet:'Durin',name:'c2Hydro',value:'hydro'}]}).stats
    expect(active.pyro_dmg_-base.pyro_dmg_).toBeCloseTo(.5,6)
    expect(active.hydro_dmg_-base.hydro_dmg_).toBeCloseTo(.5,6)
    expect(active.cryo_dmg_).toBeCloseTo(base.cryo_dmg_,6)
    expect(active.anemo_dmg_).toBeCloseTo(base.anemo_dmg_,6)
  })
})


describe('v0.4.2 Durin C6 listing-local DEF ignore parity',()=>{
 test('C6 matches the manual GO defense multiplier for white and dark Bursts without affecting skills or normals',()=>{
  const character:ICharacter={key:'Durin',level:100,ascension:6,constellation:5,talent:{auto:9,skill:10,burst:10}}
  const weapon:IWeapon={key:'FavoniusGreatsword',level:90,ascension:6,refinement:1,location:'',lock:false}
  const c6=parityStats.char.skillParam.Durin.constellation6
  for(const name of ['burst_purityDmg1','burst_whiteDmg','burst_darkDmg1','burst_decayDmg','skill_darkDmg1','normal_0']){
   const targetTag=listCharacterFormulas('Durin').find(f=>f.name===name)!.tag
   for(const ignore of [0,.4]){
    const req={character,weapon,artifacts:[],targetTag,enemy:{level:100,resistance:.1,defRed_:.2,defIgn_:ignore},conditionals:[{src:'0' as const,sheet:'Durin',name:'burstForm',value:'dark'}]}
    const before=evaluateCharacterBuild(req).targetValue,after=evaluateCharacterBuild({...req,character:{...character,constellation:6}}).targetValue
    const extra=name.startsWith('burst_')?Number(c6[0])+(/darkDmg|decayDmg/.test(name)?Number(c6[3]):0):0
    const expectedRatio=(200+200*.8*(1-ignore))/(200+200*.8*(1-Math.min(1,ignore+extra)))
    expect(after/before).toBeCloseTo(expectedRatio,7)
   }
  }
 })
})


test('Durin screenshot parity fixture records each effective input and corrected burst output',()=>{
 const prepare=(m:any)=>({...m,artifacts:m.artifacts.map((a:any)=>{const meta=parityArtifactMeta(a).artifactMeta.substats;return {...a,mainStatVal:getMainStatValue(a.mainStatKey,a.rarity,a.level),substats:a.substats.map((s:any,i:number)=>({...s,...meta[i]}))}})})
 const request={...prepare(durinParityFixture),teammates:durinParityFixture.teammates.map(prepare),targetTag:listCharacterFormulas('Durin').find(f=>f.name==='burst_decayDmg')!.tag}
 const evaluated=evaluateCharacterBuild(request)
 const debug=inspectFormulaDebug({...request,locale:'chs'})
 const aligned={...request,enemy:{...request.enemy,resistance:request.enemy.resistance-.35},conditionals:request.conditionals.map((c:any)=>c.src==='0'&&c.sheet==='Durin'&&c.name==='burstForm'?{...c,value:'white'}:c)}
 const alignedResult=evaluateCharacterBuild(aligned)
 const report={stats:evaluated.stats,target:evaluated.targetValue,goScreenshotAligned:{target:alignedResult.targetValue,form:'white',extraEnemyResReduction:.35,expectedRounded:3580125},readable:debug.readable,breakdown:debug.breakdown}
 expect(alignedResult.targetValue).toBeCloseTo(3580125,0)
 fs.writeFileSync(path.resolve(process.cwd(),'../../release/local042-durin-parity-report.json'),JSON.stringify(report,null,2))
 expect(evaluated.stats.atk).toBeCloseTo(5223,0)
 expect(evaluated.stats.eleMas).toBeCloseTo(635.76,1)
 expect(evaluated.targetValue).toBeGreaterThan(0)
})


test('Durin dark A1 augments the amplifying-reaction multiplier rather than ordinary damage bonus',()=>{
 const character:ICharacter={key:'Durin',level:90,ascension:6,constellation:0,talent:{auto:9,skill:9,burst:9}}
 const weapon:IWeapon={key:'FavoniusGreatsword',level:90,ascension:6,refinement:1,location:'',lock:false}
 const targetTag=listCharacterFormulas('Durin').find(f=>f.name==='skill_darkDmg1')!.tag
 for(const reaction of ['none','melt','vaporize'] as const){
  const req={character,weapon,targetTag,artifacts:[],customBuffs:{eleMas:200},reaction}
  const before=evaluateCharacterBuild({...req,conditionals:[{src:'0',sheet:'Durin',name:'burstForm',value:'white'}]})
  const after=evaluateCharacterBuild({...req,conditionals:[{src:'0',sheet:'Durin',name:'burstForm',value:'dark'}]})
  const ampBase=1+(25/9)*before.stats.eleMas/(1400+before.stats.eleMas)
  expect(after.targetValue/before.targetValue).toBeCloseTo(reaction==='none'?1:(ampBase+.4)/ampBase,7)
 }
})


test('Durin corrected Burst and mixed-reaction rotation solver matches exhaustive candidate evaluation',()=>{
 const character:ICharacter={key:'Durin',level:100,ascension:6,constellation:6,talent:{auto:9,skill:10,burst:10}}
 const weapon:ICachedWeapon={id:'durin_oracle_weapon',key:'FavoniusGreatsword',level:90,ascension:6,refinement:1,location:'',lock:false}
 const targetTag=listCharacterFormulas('Durin').find(f=>f.name==='burst_decayDmg')!.tag,skill=listCharacterFormulas('Durin').find(f=>f.name==='skill_darkDmg1')!.tag
 const first:ICachedArtifact[]=allArtifactSlotKeys.map((slotKey,i)=>({id:`durin_a_${i}`,slotKey,setKey:'EmblemOfSeveredFate',rarity:5,level:20,mainStatKey:slotKey==='flower'?'hp':slotKey==='plume'?'atk':'atk_',mainStatVal:0,location:'',lock:false,substats:[{key:'critRate_',value:7.8,accurateValue:7.8,rolls:[],efficiency:0},{key:'critDMG_',value:15.5,accurateValue:15.5,rolls:[],efficiency:0},{key:'eleMas',value:40,accurateValue:40,rolls:[],efficiency:0},{key:'def',value:40,accurateValue:40,rolls:[],efficiency:0}],unactivatedSubstats:undefined}))
 const second=first.map((a,i)=>({...a,id:`durin_b_${i}`,setKey:'GladiatorsFinale' as ArtifactSetKey}))
 const request={character,weapon,targetTag,reaction:'melt' as const,conditionals:[{src:'0' as const,sheet:'Durin',name:'burstForm',value:'dark'},{src:'0' as const,sheet:'Durin',name:'a4Stack',value:1}],customBuffs:{eleMas:200}}
 for(const frames of [undefined,[{id:'one',tag:targetTag,multiplier:2,reaction:'melt' as const},{id:'two',tag:skill,multiplier:1,reaction:'vaporize' as const}]]){
  let maximum=0
  for(let mask=0;mask<32;mask++)maximum=Math.max(maximum,evaluateCharacterBuild({...request,frames,artifacts:first.map((a,i)=>mask&(1<<i)?second[i]!:a)}).targetValue)
  const actual=optimizeArtifactsSync({...request,frames,allArtifacts:[...first,...second],allowRainbow:true,topN:1})
  expect(actual.builds[0]!.targetValue).toBeCloseTo(maximum,5)
 }
})


test('latest GO black-dragon Pyro-cup screenshot matches 5599542 with the same saved team conditions',()=>{
 const prepare=(m:any)=>({...m,artifacts:m.artifacts.map((a:any)=>{const meta=parityArtifactMeta(a).artifactMeta.substats;return {...a,mainStatVal:getMainStatValue(a.mainStatKey,a.rarity,a.level),substats:a.substats.map((s:any,i:number)=>({...s,...meta[i]}))}})})
 const req={...prepare(durinDarkPyroCupFixture),teammates:durinDarkPyroCupFixture.teammates.map(prepare),targetTag:listCharacterFormulas('Durin').find(f=>f.name==='burst_decayDmg')!.tag}
 const result=evaluateCharacterBuild(req)
 expect(result.stats.eleMas).toBeCloseTo(449.26,1)
 expect(result.stats.pyro_dmg_*100).toBeCloseTo(287.8,1)
 expect(result.targetValue).toBeCloseTo(5599542,0)
 fs.writeFileSync(path.resolve(process.cwd(),'../../release/local042-durin-dark-parity-report.json'),JSON.stringify({stats:result.stats,target:result.targetValue,expectedRounded:5599542},null,2))
})
