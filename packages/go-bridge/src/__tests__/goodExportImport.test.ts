import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'
import {
  DatabaseRegistry,
  extractGiaoGoodExtension,
  validateIncomingGOOD,
  type SavedTeamPreset,
} from '../index'

const tempDirs: string[] = []
afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

function makeRegistry() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'giao-good-export-'))
  tempDirs.push(dir)
  return new DatabaseRegistry(dir)
}

describe('GOOD v3 export/import with real weapons and teams (T4)', () => {
  test('exportGOOD synthesizes real team weapons (replacing 1-star placeholders) and embeds lossless giao teams/builds', () => {
    const reg = makeRegistry()
    const { db, storage } = reg.openSlot('default')
    db.chars.set('Furina', {
      key: 'Furina',
      level: 100,
      ascension: 6,
      constellation: 6,
      talent: { auto: 10, skill: 10, burst: 10 },
    })
    db.chars.set('Xianyun', {
      key: 'Xianyun',
      level: 90,
      ascension: 6,
      constellation: 2,
      talent: { auto: 9, skill: 9, burst: 10 },
    })
    db.arts.new({
      setKey: 'LongNightsOath',
      slotKey: 'flower',
      level: 20,
      rarity: 5,
      mainStatKey: 'hp',
      location: 'Furina',
      lock: true,
      substats: [
        { key: 'critRate_', value: 10.5 },
        { key: 'critDMG_', value: 20.2 },
        { key: 'hp_', value: 4.7 },
        { key: 'atk', value: 39 },
      ],
    })
    reg.saveSlot('default', db, storage)

    const preset: Omit<SavedTeamPreset, 'id' | 'updatedAt'> = {
      name: '落芙测试队',
      charKey: 'Furina',
      charLevel: 100,
      charAscension: 6,
      constellation: 6,
      talentAuto: 10,
      talentSkill: 10,
      talentBurst: 10,
      weaponKey: 'SplendorOfTranquilWaters',
      weaponLevel: 90,
      refinement: 1,
      rosterSlots: [
        {
          charKey: 'Furina',
          level: 100,
          ascension: 6,
          constellation: 6,
          talentAuto: 10,
          talentSkill: 10,
          talentBurst: 10,
          weaponKey: 'SplendorOfTranquilWaters',
          weaponLevel: 90,
          refinement: 1,
          set4: '',
          setMode: 'equipped',
          useDbEquipment: true,
        },
        {
          charKey: 'Xianyun',
          level: 90,
          ascension: 6,
          constellation: 2,
          talentAuto: 9,
          talentSkill: 9,
          talentBurst: 10,
          weaponKey: 'CranesEchoingCall',
          weaponLevel: 90,
          refinement: 2,
          set4: 'ViridescentVenerer',
          setMode: 'manual',
          useDbEquipment: false,
        },
        null,
        null,
      ],
      activeMember: '0',
      focusedSlot: 0,
      teammates: [null, null, null],
      targetMode: 'single',
      selectedFormulaId: 'Furina:plunging_high:dmg',
      reaction: 'vaporize',
      multiOptFrames: [],
      critMode: 'avg',
      enemyLevel: 103,
      enemyRes: 10,
      condValues: { 'slot0:Furina:burstFanfare': 400, 'slot1:Xianyun:a4HasStacks': 1 },
      customBuffs: {},
    }
    reg.saveTeam(preset, 'default')
    reg.saveBuild(
      {
        name: '满爆暴击头',
        charKey: 'Furina',
        weaponKey: 'SplendorOfTranquilWaters',
        weaponLevel: 90,
        refinement: 1,
        artifactIds: { flower: '', plume: '', sands: '', goblet: '', circlet: '' },
      },
      'default'
    )

    const exported = reg.exportGOOD('default')

    // Standard GOOD v3 validator must still accept the exported document cleanly
    const validated = validateIncomingGOOD(exported)
    expect(validated.valid).toBe(true)

    // Real weapons from teams replaced the 1-star placeholders for Furina & Xianyun
    const furinaWep = exported.weapons?.find((w) => w.location === 'Furina')
    const xianyunWep = exported.weapons?.find((w) => w.location === 'Xianyun')
    expect(furinaWep).toMatchObject({ key: 'SplendorOfTranquilWaters', level: 90, refinement: 1 })
    expect(xianyunWep).toMatchObject({ key: 'CranesEchoingCall', level: 90, refinement: 2 })
    expect(exported.weapons?.some((w) => w.key === 'DullBlade' && w.location === 'Furina')).toBe(false)

    // Lossless GIAO extension preserved full team & build metadata
    const ext = extractGiaoGoodExtension(exported)
    expect(ext?.teams).toHaveLength(1)
    expect(ext?.teams[0]?.name).toBe('落芙测试队')
    expect(ext?.teams[0]?.condValues['slot1:Xianyun:a4HasStacks']).toBe(1)
    expect(ext?.builds).toHaveLength(1)

    // Importing into another registry creates an isolated new slot with everything restored
    const targetReg = makeRegistry()
    const imported = targetReg.importGOODIntoNewSlot(JSON.parse(JSON.stringify(exported)), '朋友测试存档')
    expect(imported.slot.name).toBe('朋友测试存档')
    expect(imported.artifactCount).toBe(1)
    expect(imported.characterCount).toBe(2)
    expect(imported.teamCount).toBe(1)
    expect(imported.buildCount).toBe(1)
    expect(targetReg.getActiveSlotId()).toBe(imported.slot.id)

    const { db: importedDb } = targetReg.openSlot(imported.slot.id)
    expect(importedDb.weapons.values.some((w) => w.key === 'SplendorOfTranquilWaters' && w.location === 'Furina')).toBe(true)
    expect(importedDb.weapons.values.some((w) => w.key === 'CranesEchoingCall' && w.location === 'Xianyun')).toBe(true)
    expect(importedDb.weapons.values.some((w) => w.key === 'DullBlade' && w.location === 'Furina')).toBe(false)
    expect(targetReg.listTeams(imported.slot.id)[0]?.name).toBe('落芙测试队')
    expect(targetReg.listBuilds(imported.slot.id)[0]?.name).toBe('满爆暴击头')
    // Original default slot in targetReg was left completely untouched
    expect(targetReg.listTeams('default')).toHaveLength(0)
  })

  test('importGOODIntoNewSlot gracefully handles standard external GOOD v3 without giao extension', () => {
    const reg = makeRegistry()
    const externalGood = {
      format: 'GOOD',
      version: 3,
      source: 'External Scanner',
      artifacts: [],
      characters: [{ key: 'Furina', level: 90, ascension: 6, constellation: 0, talent: { auto: 8, skill: 9, burst: 9 } }],
      weapons: [{ key: 'FesteringDesire', level: 90, ascension: 6, refinement: 5, location: 'Furina', lock: true }],
    }
    const res = reg.importGOODIntoNewSlot(externalGood, '外部导入')
    expect(res.slot.name).toBe('外部导入')
    expect(res.teamCount).toBe(0)
    expect(res.characterCount).toBe(1)
    const { db } = reg.openSlot(res.slot.id)
    expect(db.weapons.values.some((w) => w.key === 'FesteringDesire' && w.location === 'Furina')).toBe(true)
  })
})
